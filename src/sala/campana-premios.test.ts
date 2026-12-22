import { Keypair } from "@stellar/stellar-sdk";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { listHash } from "../protocol/canonical";
import { huellaDeLlave, huellaDePersona, listaDeLaCampana, salDeCampana } from "../../workers/sala/src/campana";
import { lineaDePersona } from "../../workers/sala/src/linea-persona";
import { VIDA_DE_UN_PAGO_MS } from "../../workers/sala/src/premios";
import type { Ejecutar, ValorSql } from "../../workers/sala/src/registro";
import { miPremio } from "../campana/cuenta-del-premio";
import { VIDA_MAXIMA_DEL_PAGO_S } from "../stellar/pagos-regla";
import { type Apartado, anotarPremio, apartarPremio, descartarCuenta, leerPremios, premioMandado, premioQueFallo, soltarPremio } from "./campana-premios";
import type { Sala } from "./cliente";
import { campanaDePrueba, firmarParaLaPrueba, montarMundo, type MundoDeSala, type SalaDeCampana } from "./mundo-sala";

vi.mock("cloudflare:workers", async () => await import("./cloudflare-falso"));

/** Lo que el Worker lee del contrato: lo cambia cada prueba. */
const lectura = vi.hoisted(() => ({ valor: null as unknown }));
vi.mock("../../workers/sala/src/cadena", () => ({ leerSorteoEnLaRed: async () => lectura.valor }));

/**
 * Los premios en dólares de una campaña de personas (issue 584), con la sala de verdad en memoria y los clientes de verdad de cada
 * lado. La sala es la única que decide si un premio ya salió: libre, apartado para un solo pago, o mandado.
 */
const AHORA = Date.UTC(2026, 11, 21, 15, 0, 0);
const CLIENTE = "cliente-de-prueba.apps.example.org";
const RONDA = 40_000_000;
const SORTEO = "123456789";
const SERVICIO = "http://127.0.0.1:8792";
const DOLARES = { identidad: "persona", premios: ["50000000", "30000000"] };
const llaveDe = (n: number): string => `celular${n}`.padEnd(22, "x");
const cuentaNueva = (): string => Keypair.random().publicKey();
const T1 = "a1".repeat(32);
const T2 = "b2".repeat(32);
/** Dos ventanas de Mandar. */
const V1 = "11".repeat(16);
const V2 = "22".repeat(16);

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(AHORA);
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

/** Una sala de personas con premios en dólares y tres personas anotadas. `sortear` la deja sorteada: ganan el tercer y el primer lugar. */
async function montar(cambios: Record<string, unknown> = DOLARES, variables: Record<string, string> = { CUENTA_DEL_PREMIO: "1" }) {
  const mundo: MundoDeSala = await montarMundo({ DIFERIDA: "1", GOOGLE_CLIENT_ID: CLIENTE, ...variables });
  const creada = await mundo.pedir("/v1/campana", { cuerpo: firmarParaLaPrueba(mundo.llavePrivada, campanaDePrueba(AHORA, cambios)) });
  expect(creada.status).toBe(201);
  const sala = (await creada.json()) as SalaDeCampana;
  const ruta = (resto: string): string => `/v1/sala/${sala.id}${resto}`;
  const auth = { Authorization: `Bearer ${sala.token}` };
  const poner = (fase: string, cuerpo: Record<string, unknown> = {}) =>
    mundo.pedir(ruta("/campana/fase"), { metodo: "PUT", cuerpo: { fase, ...cuerpo }, cabeceras: auth });
  expect((await poner("abierta")).status).toBe(204);
  const sql = ((consulta: string, ...parametros: ValorSql[]) => mundo.ejecutar(`sala:${sala.id}`, consulta, ...parametros)) as unknown as Ejecutar;
  const sal = salDeCampana(sql);
  const lineas: string[] = [];
  for (let n = 1; n <= 3; n++) {
    const linea = await lineaDePersona(sal, `google:usuario${n}`);
    lineas.push(linea);
    mundo.ejecutar(`sala:${sala.id}`, "INSERT INTO equipos (cuenta, d, estado, v, llave) VALUES (?, 'x', 'aceptado', ?, ?)", linea, n, await huellaDeLlave(llaveDe(n)));
    mundo.ejecutar(`sala:${sala.id}`, "INSERT INTO personas (persona, cuenta) VALUES (?, ?)", await huellaDePersona(sql, `google:usuario${n}`), linea);
  }
  const orden = listaDeLaCampana(lineas);
  const sello = { listHash: Buffer.from(listHash(orden)).toString("hex"), count: 3, numWinners: 2, sorteado: false, organizador: null, ronda: RONDA };
  async function sortear(): Promise<string[]> {
    expect((await poner("cerrada")).status).toBe(204);
    lectura.valor = { sello, ganadores: null };
    expect((await poner("sellada", { sorteo: SORTEO })).status).toBe(204);
    lectura.valor = { sello: { ...sello, sorteado: true }, ganadores: [2, 0] };
    const guardo = await mundo.pedir(ruta("/campana/resultado"), { metodo: "PUT", cuerpo: { sorteo: SORTEO, comprobante: "/verificar.html?x=1" }, cabeceras: auth });
    expect(guardo.status).toBe(204);
    await mundo.esperarSegundoPlano();
    return [orden[2] as string, orden[0] as string];
  }

  /** El `fetch` del navegador, llevado a la sala. */
  const fetchDeLaSala: typeof fetch = async (url, init) => {
    const u = new URL(String(url));
    const cuerpo = typeof init?.body === "string" ? init.body : undefined;
    const cabeceras = Object.fromEntries(new Headers(init?.headers).entries());
    return mundo.pedir(`${u.pathname}${u.search}`, {
      metodo: init?.method ?? "GET",
      ...(cuerpo === undefined ? {} : { cuerpo: JSON.parse(cuerpo) as unknown }),
      cabeceras,
      base: u.origin,
    });
  };
  const dep = { fetch: fetchDeLaSala };
  const delPanel: Sala = { id: sala.id, token: sala.token, clave: "C".repeat(22), vence: AHORA + 3_600_000, servicio: SERVICIO };
  const llaveDeLinea = (linea: string): string => llaveDe(lineas.indexOf(linea) + 1);
  /** Quien ganó, o cualquiera, deja una cuenta con la llave de su celular. */
  const mirar = (linea: string, cuenta: string | null = null) => miPremio(SERVICIO, sala.id, llaveDeLinea(linea), cuenta, fetchDeLaSala);
  /** Solo cómo terminó. */
  const dejar = async (linea: string, cuenta: string): Promise<string> => {
    const r = await mirar(linea, cuenta);
    return typeof r === "string" ? r : "ok";
  };
  const pedir = (resto: string, cuerpo?: unknown, cabeceras: Record<string, string> = auth) =>
    mundo.pedir(ruta(resto), { ...(cuerpo === undefined ? {} : { cuerpo }), cabeceras });
  return { mundo, sala, lineas, sortear, dep, delPanel, dejar, mirar, pedir, fetchDeLaSala };
}

/** Los premios sin la hora ni las letras, que son otras en cada cambio. */
async function leidos(s: Sala, dep: { fetch: typeof fetch }): Promise<object[]> {
  const r = await leerPremios(s, dep);
  if (typeof r === "string") throw new Error(r);
  return r.map(({ dejada: _d, letras: _l, ...resto }) => resto);
}

describe("quien ganó deja su cuenta y le llega a quien organiza en su fila", () => {
  it("con dos ganadoras, cada cuenta queda en la fila de su puesto y cada premio sale hacia ella", async () => {
    const { sortear, delPanel, dep, dejar } = await montar();
    const [una, otra] = (await sortear()) as [string, string];
    const deUna = cuentaNueva();
    const deOtra = cuentaNueva();
    expect(await leerPremios(delPanel, dep)).toEqual([{}, {}]);
    expect(await dejar(otra, deOtra)).toBe("ok");
    expect(await leidos(delPanel, dep)).toEqual([{}, { cuenta: deOtra }]);
    expect(await dejar(una, deUna)).toBe("ok");
    expect(await leidos(delPanel, dep)).toEqual([{ cuenta: deUna }, { cuenta: deOtra }]);
  });

  it("libre, la puede cambiar: vale la última, con otra hora y otras letras, y la misma otra vez no cambia nada", async () => {
    const { sortear, delPanel, dep, dejar } = await montar();
    const [una] = (await sortear()) as [string];
    const la = async () => ((await leerPremios(delPanel, dep)) as { cuenta?: string; dejada?: number; letras?: string }[])[0];
    const suya = cuentaNueva();
    expect(await dejar(una, suya)).toBe("ok");
    const primera = await la();
    expect(primera).toEqual({ cuenta: suya, dejada: AHORA, letras: expect.stringMatching(/^[BCDFGHJKLMPQRTXY]{4}$/) });
    vi.setSystemTime(AHORA + 60_000);
    expect(await dejar(una, suya)).toBe("ok");
    expect(await la()).toEqual(primera);
    // Las letras son al azar: en varios cambios seguidos no salen siempre las mismas.
    const vistas = new Set<string>();
    for (let i = 0; i < 6; i++) {
      const nueva = cuentaNueva();
      expect(await dejar(una, nueva)).toBe("ok");
      const ahora = await la();
      expect(ahora).toMatchObject({ cuenta: nueva, dejada: AHORA + 60_000 });
      vistas.add(ahora?.letras ?? "");
    }
    expect(vistas.size).toBeGreaterThan(1);
  });

  it("su celular ve lo mismo que quien organiza, con su nombre cifrado y sin la huella del pago, y mirar no escribe nada", async () => {
    const { sortear, delPanel, dep, mirar } = await montar();
    const [una, otra] = (await sortear()) as [string, string];
    expect(await mirar(una)).toEqual({ d: "x" });
    expect(await leerPremios(delPanel, dep)).toEqual([{}, {}]);
    const suya = cuentaNueva();
    const dejo = await mirar(una, suya);
    const fila = ((await leerPremios(delPanel, dep)) as { letras?: string }[])[0];
    expect(dejo).toEqual({ ...fila, d: "x" });
    expect(await mirar(una)).toEqual(dejo);
    // La llave de una no muestra nada de la otra.
    expect(await mirar(otra)).toEqual({ d: "x" });
    expect(await apartarPremio(delPanel, 0, { destino: suya, tx: T1, quien: V1, cuenta: suya }, dep)).toBe("ok");
    expect(await mirar(una)).toEqual({ ...fila, d: "x", estado: "apartado", destino: suya });
  });

  it("antes del sorteo, sin haber ganado o con una llave de nadie no se deja nada", async () => {
    const { sortear, lineas, delPanel, dep, dejar, fetchDeLaSala, sala } = await montar();
    expect(await dejar(lineas[0] as string, cuentaNueva())).toBe("red");
    const ganadoras = await sortear();
    const perdedora = lineas.find((l) => !ganadoras.includes(l)) as string;
    expect(await dejar(perdedora, cuentaNueva())).toBe("no-llega");
    expect(await miPremio(SERVICIO, sala.id, llaveDe(99), cuentaNueva(), fetchDeLaSala)).toBe("no-llega");
    expect(await miPremio(SERVICIO, sala.id, llaveDe(99), null, fetchDeLaSala)).toBe("no-llega");
    expect(await leerPremios(delPanel, dep)).toEqual([{}, {}]);
  });

  it("una cuenta con una letra cambiada, o un pedido de otro sitio, no entra", async () => {
    const { sortear, pedir, mundo, sala } = await montar();
    await sortear();
    const buena = cuentaNueva();
    const cambiada = `${buena.slice(0, 10)}${buena[10] === "A" ? "B" : "A"}${buena.slice(11)}`;
    expect((await pedir("/campana/cuenta", { llave: llaveDe(1), cuenta: cambiada }, {})).status).toBe(400);
    const deOtro = await mundo.pedir(`/v1/sala/${sala.id}/campana/cuenta`, { cuerpo: { llave: llaveDe(1), cuenta: buena }, cabeceras: { Origin: "https://otro.example.org" } });
    expect(deOtro.status).toBe(403);
  });
});

describe("quien organiza descarta la cuenta que está viendo", () => {
  it("con el premio libre la saca, y quien ganó puede dejar otra desde su celular", async () => {
    const { sortear, delPanel, dep, dejar } = await montar();
    const [una] = (await sortear()) as [string];
    const ajena = cuentaNueva();
    expect(await dejar(una, ajena)).toBe("ok");
    expect(await descartarCuenta(delPanel, 0, ajena, dep)).toBe("ok");
    expect(await leerPremios(delPanel, dep)).toEqual([{}, {}]);
    // Repetido porque se perdió la respuesta.
    expect(await descartarCuenta(delPanel, 0, ajena, dep)).toBe("ok");
    const suya = cuentaNueva();
    expect(await dejar(una, suya)).toBe("ok");
    expect((await leidos(delPanel, dep))[0]).toEqual({ cuenta: suya });
  });

  it("si quien ganó la cambió mientras tanto, la nueva no se toca", async () => {
    const { sortear, delPanel, dep, dejar } = await montar();
    const [una] = (await sortear()) as [string];
    const vieja = cuentaNueva();
    const nueva = cuentaNueva();
    await dejar(una, vieja);
    await dejar(una, nueva);
    expect(await descartarCuenta(delPanel, 0, vieja, dep)).toBe("cambio");
    expect((await leidos(delPanel, dep))[0]).toEqual({ cuenta: nueva });
  });

  it("con el premio en camino o mandado ya no se descarta", async () => {
    const { sortear, delPanel, dep, dejar } = await montar();
    const [una] = (await sortear()) as [string];
    const suya = cuentaNueva();
    await dejar(una, suya);
    expect(await apartarPremio(delPanel, 0, { destino: suya, tx: T1, quien: V1, cuenta: suya }, dep)).toBe("ok");
    expect(await descartarCuenta(delPanel, 0, suya, dep)).toBe("en-camino");
    expect(await premioMandado(delPanel, 0, T1, dep)).toBe(true);
    expect(await descartarCuenta(delPanel, 0, suya, dep)).toBe("mandado");
    expect((await leidos(delPanel, dep))[0]).toEqual({ cuenta: suya, estado: "mandado", destino: suya, tx: T1 });
  });
});

describe("el interruptor de la sala para dejar la cuenta", () => {
  it("sin el 1 exacto nadie deja una cuenta, y a quien ganó se le ofrece mandar su dirección", async () => {
    for (const variables of [{}, { CUENTA_DEL_PREMIO: "0" }, { CUENTA_DEL_PREMIO: "true" }] as Record<string, string>[]) {
      const { sortear, delPanel, dep, dejar } = await montar(DOLARES, variables);
      const [una] = (await sortear()) as [string];
      expect(await dejar(una, cuentaNueva()), JSON.stringify(variables)).toBe("no-llega");
      expect(await leerPremios(delPanel, dep)).toEqual([{}, {}]);
    }
  });

  it("apagado, los premios de una campaña en curso se siguen decidiendo en la sala", async () => {
    const { sortear, delPanel, dep } = await montar(DOLARES, { CUENTA_DEL_PREMIO: "0" });
    await sortear();
    expect(await apartarPremio(delPanel, 0, { destino: cuentaNueva(), tx: T1, quien: V1, cuenta: null }, dep)).toBe("ok");
    expect(await premioMandado(delPanel, 0, T1, dep)).toBe(true);
  });
});

describe("un solo lugar decide si un premio ya salió", () => {
  const destino = cuentaNueva();

  it("dos aparatos a la vez: uno solo lo aparta, y el otro no firma", async () => {
    const { sortear, delPanel, dep } = await montar();
    await sortear();
    const r = await Promise.all([apartarPremio(delPanel, 0, { destino, tx: T1, quien: V1, cuenta: null }, dep), apartarPremio(delPanel, 0, { destino, tx: T2, quien: V2, cuenta: null }, dep)]);
    expect([...r].sort()).toEqual(["en-camino", "ok"]);
    const [p, q] = (await leerPremios(delPanel, dep)) as object[];
    expect(p).toEqual({ estado: "apartado", destino, tx: r[0] === "ok" ? T1 : T2 });
    // El premio de la otra sigue libre.
    expect(q).toEqual({});
  });

  /** Todo lo que se le puede pedir a un premio, desde cada estado, y dónde lo deja. Lo que no está acá no existe. */
  const pasos = {
    "apartar el mismo pago": { paso: "apartar", tx: T1, destino, quien: V1, cuenta: null },
    "apartar el mismo pago desde otra ventana": { paso: "apartar", tx: T1, destino, quien: V2, cuenta: null },
    "apartar otro pago": { paso: "apartar", tx: T2, destino, quien: V1, cuenta: null },
    "anotar ese pago": { paso: "anotar", tx: T1, destino },
    "anotar otro pago": { paso: "anotar", tx: T2, destino },
    "anotar sin saber cuál": { paso: "anotar", tx: null, destino: null },
    "descartar la cuenta": { paso: "descartar", cuenta: destino },
    "mandado ese pago": { paso: "mandado", tx: T1 },
    "mandado otro pago": { paso: "mandado", tx: T2 },
    "soltar ese pago": { paso: "soltar", tx: T1, quien: V1 },
    "soltar ese pago desde otra ventana": { paso: "soltar", tx: T1, quien: V2 },
    "soltar otro pago": { paso: "soltar", tx: T2, quien: V1 },
    "falló ese pago": { paso: "fallo", tx: T1 },
    "falló otro pago": { paso: "fallo", tx: T2 },
  } as const;
  const TABLA: Record<"libre" | "apartado" | "mandado", Record<keyof typeof pasos, [number, string]>> = {
    libre: {
      "apartar el mismo pago": [204, "apartado"],
      "apartar el mismo pago desde otra ventana": [204, "apartado"],
      "apartar otro pago": [204, "apartado"],
      "anotar ese pago": [204, "mandado"],
      "anotar otro pago": [204, "mandado"],
      "anotar sin saber cuál": [204, "mandado"],
      "descartar la cuenta": [204, "libre"],
      "mandado ese pago": [409, "libre"],
      "mandado otro pago": [409, "libre"],
      "soltar ese pago": [409, "libre"],
      "soltar ese pago desde otra ventana": [409, "libre"],
      "soltar otro pago": [409, "libre"],
      "falló ese pago": [409, "libre"],
      "falló otro pago": [409, "libre"],
    },
    apartado: {
      "apartar el mismo pago": [204, "apartado"],
      "apartar el mismo pago desde otra ventana": [409, "apartado"],
      "apartar otro pago": [409, "apartado"],
      "anotar ese pago": [409, "apartado"],
      "anotar otro pago": [409, "apartado"],
      "anotar sin saber cuál": [409, "apartado"],
      "descartar la cuenta": [409, "apartado"],
      "mandado ese pago": [204, "mandado"],
      "mandado otro pago": [409, "apartado"],
      "soltar ese pago": [204, "libre"],
      "soltar ese pago desde otra ventana": [409, "apartado"],
      "soltar otro pago": [409, "apartado"],
      "falló ese pago": [204, "libre"],
      "falló otro pago": [409, "apartado"],
    },
    mandado: {
      "apartar el mismo pago": [409, "mandado"],
      "apartar el mismo pago desde otra ventana": [409, "mandado"],
      "apartar otro pago": [409, "mandado"],
      "anotar ese pago": [204, "mandado"],
      "anotar otro pago": [409, "mandado"],
      "anotar sin saber cuál": [409, "mandado"],
      "descartar la cuenta": [409, "mandado"],
      "mandado ese pago": [204, "mandado"],
      "mandado otro pago": [409, "mandado"],
      "soltar ese pago": [409, "mandado"],
      "soltar ese pago desde otra ventana": [409, "mandado"],
      "soltar otro pago": [409, "mandado"],
      "falló ese pago": [409, "mandado"],
      "falló otro pago": [409, "mandado"],
    },
  };
  for (const desde of ["libre", "apartado", "mandado"] as const) {
    it(`desde ${desde}, cada paso termina donde dice la tabla`, async () => {
      const { sortear, delPanel, dep, pedir, mundo, sala } = await montar();
      await sortear();
      const como = async (): Promise<string> => ((await leerPremios(delPanel, dep)) as { estado?: string }[])[0]?.estado ?? "libre";
      for (const [nombre, cuerpo] of Object.entries(pasos) as [keyof typeof pasos, object][]) {
        // Cada paso parte de cero.
        await leerPremios(delPanel, dep);
        mundo.ejecutar(`sala:${sala.id}`, "DELETE FROM campana_premios");
        if (desde !== "libre") expect(await apartarPremio(delPanel, 0, { destino, tx: T1, quien: V1, cuenta: null }, dep)).toBe("ok");
        if (desde === "mandado") expect(await premioMandado(delPanel, 0, T1, dep)).toBe(true);
        expect(await como()).toBe(desde);
        const [estado, queda] = TABLA[desde][nombre];
        expect((await pedir("/campana/premios", { puesto: 0, ...cuerpo })).status, nombre).toBe(estado);
        expect(await como(), nombre).toBe(queda);
      }
    });
  }

  it("el tiempo no suelta nada: un premio apartado sigue apartado horas después", async () => {
    const { sortear, delPanel, dep } = await montar();
    await sortear();
    expect(await apartarPremio(delPanel, 0, { destino, tx: T1, quien: V1, cuenta: null }, dep)).toBe("ok");
    vi.setSystemTime(AHORA + 3 * 3_600_000);
    expect(await apartarPremio(delPanel, 0, { destino, tx: T2, quien: V2, cuenta: null }, dep)).toBe("en-camino");
  });

  it("apartado, quien ganó ya no deja una cuenta, y suelto la puede dejar", async () => {
    const { sortear, delPanel, dep, dejar } = await montar();
    const [una] = (await sortear()) as [string];
    expect(await apartarPremio(delPanel, 0, { destino, tx: T1, quien: V1, cuenta: null }, dep)).toBe("ok");
    expect(await dejar(una, cuentaNueva())).toBe("en-camino");
    expect(await soltarPremio(delPanel, 0, { tx: T1, quien: V1 }, dep)).toBe(true);
    const suya = cuentaNueva();
    expect(await dejar(una, suya)).toBe("ok");
    expect((await leidos(delPanel, dep))[0]).toEqual({ cuenta: suya });
  });

  it("si la cuenta cambió entre que se abrió la ventana y se tocó Mandar, no se aparta: ni con la de antes, ni con una pegada, ni con una descartada", async () => {
    const { sortear, delPanel, dep, dejar } = await montar();
    const [una] = (await sortear()) as [string];
    const vieja = cuentaNueva();
    const nueva = cuentaNueva();
    // La ventana se abrió sin ninguna cuenta y quien organiza pegó una dirección. Mientras tanto, quien ganó dejó la suya.
    await dejar(una, vieja);
    expect(await apartarPremio(delPanel, 0, { destino, tx: T1, quien: V1, cuenta: null }, dep)).toBe("cambio");
    // La ventana mostraba una y quien ganó la cambió.
    await dejar(una, nueva);
    expect(await apartarPremio(delPanel, 0, { destino: vieja, tx: T1, quien: V1, cuenta: vieja }, dep)).toBe("cambio");
    expect((await leidos(delPanel, dep))[0]).toEqual({ cuenta: nueva });
    // Otra compu la descartó.
    await descartarCuenta(delPanel, 0, nueva, dep);
    expect(await apartarPremio(delPanel, 0, { destino: nueva, tx: T1, quien: V1, cuenta: nueva }, dep)).toBe("cambio");
    expect(await leidos(delPanel, dep)).toEqual([{}, {}]);
    // Con la que hay ahora a la vista, sí, también si quien organiza eligió otra dirección a propósito.
    await dejar(una, nueva);
    expect(await apartarPremio(delPanel, 0, { destino, tx: T1, quien: V1, cuenta: nueva }, dep)).toBe("ok");
  });

  it("dos aparatos con premios distintos a la vez: se aparta uno solo, y el otro sigue libre para probar de nuevo", async () => {
    const { sortear, delPanel, dep } = await montar();
    await sortear();
    // Los dos pagos se armaron con la misma secuencia: la red acepta uno solo.
    const r = await Promise.all([
      apartarPremio(delPanel, 0, { destino, tx: T1, quien: V1, cuenta: null }, dep),
      apartarPremio(delPanel, 1, { destino, tx: T2, quien: V2, cuenta: null }, dep),
    ]);
    expect([...r].sort()).toEqual(["ocupada", "ok"]);
    const [gano, espera] = r[0] === "ok" ? ([0, 1] as const) : ([1, 0] as const);
    expect(((await leerPremios(delPanel, dep)) as object[])[espera]).toEqual({});
    // Apenas se sabe que salió, el otro se puede.
    expect(await premioMandado(delPanel, gano, gano === 0 ? T1 : T2, dep)).toBe(true);
    expect(await apartarPremio(delPanel, espera, { destino, tx: gano === 0 ? T2 : T1, quien: V2, cuenta: null }, dep)).toBe("ok");
  });

  it("si no se llega a saber, los demás premios esperan solo hasta que ese pago ya no pueda entrar, y ese no se suelta", async () => {
    const { sortear, delPanel, dep } = await montar();
    await sortear();
    const otro = () => apartarPremio(delPanel, 1, { destino, tx: T2, quien: V2, cuenta: null }, dep);
    expect(await apartarPremio(delPanel, 0, { destino, tx: T1, quien: V1, cuenta: null }, dep)).toBe("ok");
    vi.setSystemTime(AHORA + VIDA_DE_UN_PAGO_MS - 1);
    expect(await otro()).toBe("ocupada");
    vi.setSystemTime(AHORA + VIDA_DE_UN_PAGO_MS);
    expect(await otro()).toBe("ok");
    expect(((await leerPremios(delPanel, dep)) as object[])[0]).toEqual({ estado: "apartado", destino, tx: T1 });
  });

  it("esa espera cubre lo más que vive un pago de premio, con un minuto de reloj corrido", () => {
    expect(VIDA_DE_UN_PAGO_MS).toBeGreaterThanOrEqual((VIDA_MAXIMA_DEL_PAGO_S + 60) * 1000);
  });

  it("lo que quien organiza dice que ya pagó queda mandado, con su pago o sin saber cuál, aunque otro premio esté saliendo", async () => {
    const { sortear, delPanel, dep } = await montar();
    await sortear();
    expect(await apartarPremio(delPanel, 1, { destino, tx: T1, quien: V1, cuenta: null }, dep)).toBe("ok");
    // Un pago es de un solo premio, también al anotarlo.
    expect(await anotarPremio(delPanel, 0, { destino, tx: T1 }, dep)).toBe("de-otro");
    expect(await anotarPremio(delPanel, 0, null, dep)).toBe("ok");
    expect(await anotarPremio(delPanel, 0, null, dep)).toBe("ok");
    expect(((await leerPremios(delPanel, dep)) as object[])[0]).toEqual({ estado: "mandado" });
    expect(await apartarPremio(delPanel, 0, { destino, tx: T2, quien: V2, cuenta: null }, dep)).toBe("mandado");
  });

  it("dos ventanas que armaron el mismo pago: la que no lo apartó no firma, y no puede soltar el de la otra", async () => {
    const { sortear, delPanel, dep } = await montar();
    await sortear();
    expect(await apartarPremio(delPanel, 0, { destino, tx: T1, quien: V1, cuenta: null }, dep)).toBe("ok");
    expect(await apartarPremio(delPanel, 0, { destino, tx: T1, quien: V2, cuenta: null }, dep)).toBe("en-camino");
    expect(await soltarPremio(delPanel, 0, { tx: T1, quien: V2 }, dep)).toBe(false);
    expect(((await leerPremios(delPanel, dep)) as object[])[0]).toEqual({ estado: "apartado", destino, tx: T1 });
  });

  it("si la red muestra que ese pago falló, el premio vuelve a estar libre y se puede mandar otro", async () => {
    const { sortear, delPanel, dep } = await montar();
    await sortear();
    expect(await apartarPremio(delPanel, 0, { destino, tx: T1, quien: V1, cuenta: null }, dep)).toBe("ok");
    expect(await premioQueFallo(delPanel, 0, T2, dep)).toBe(false);
    expect(await premioQueFallo(delPanel, 0, T1, dep)).toBe(true);
    expect(await apartarPremio(delPanel, 0, { destino, tx: T2, quien: V2, cuenta: null }, dep)).toBe("ok");
  });

  it("si su premio salió a otra dirección, a quien ganó no se le dice que va a la cuenta que dejó", async () => {
    const { sortear, delPanel, dep, dejar } = await montar();
    const [una, otra] = (await sortear()) as [string, string];
    const suya = cuentaNueva();
    expect(await dejar(una, suya)).toBe("ok");
    expect(await apartarPremio(delPanel, 0, { destino, tx: T1, quien: V1, cuenta: suya }, dep)).toBe("ok");
    expect(await dejar(una, suya)).toBe("en-camino");
    expect(await premioMandado(delPanel, 0, T1, dep)).toBe(true);
    expect(await dejar(una, suya)).toBe("en-camino");
    // Con el premio en camino a la suya, sí.
    expect(await dejar(otra, suya)).toBe("ok");
    expect(await apartarPremio(delPanel, 1, { destino: suya, tx: T2, quien: V2, cuenta: suya }, dep)).toBe("ok");
    expect(await dejar(otra, suya)).toBe("ok");
    // Y ya no la cambia por otra.
    expect(await dejar(otra, cuentaNueva())).toBe("en-camino");
  });

  it("si su premio ya va a la cuenta que deja recién ahora, se le dice que sí y la fila no se toca", async () => {
    const { sortear, delPanel, dep, dejar } = await montar();
    const [una, otra] = (await sortear()) as [string, string];
    const suya = cuentaNueva();
    expect(await apartarPremio(delPanel, 0, { destino: suya, tx: T1, quien: V1, cuenta: null }, dep)).toBe("ok");
    expect(await dejar(una, suya)).toBe("ok");
    expect((await leerPremios(delPanel, dep))[0]).toEqual({ estado: "apartado", destino: suya, tx: T1 });
    // Suelto, tampoco aparece una cuenta que nadie dejó con el premio libre.
    expect(await soltarPremio(delPanel, 0, { tx: T1, quien: V1 }, dep)).toBe(true);
    expect((await leerPremios(delPanel, dep))[0]).toEqual({});
    expect(await apartarPremio(delPanel, 0, { destino: suya, tx: T1, quien: V1, cuenta: null }, dep)).toBe("ok");
    // Mandado, lo mismo. Y ninguna otra cuenta entra.
    expect(await premioMandado(delPanel, 0, T1, dep)).toBe(true);
    expect(await apartarPremio(delPanel, 1, { destino: suya, tx: T2, quien: V1, cuenta: null }, dep)).toBe("ok");
    expect(await premioMandado(delPanel, 1, T2, dep)).toBe(true);
    expect(await dejar(otra, cuentaNueva())).toBe("en-camino");
    expect(await dejar(otra, suya)).toBe("ok");
    expect((await leerPremios(delPanel, dep))[1]).toEqual({ estado: "mandado", destino: suya, tx: T2 });
  });

  it("un pago es de un solo premio: con el mismo no se aparta otro, ni en camino ni ya mandado", async () => {
    const { sortear, delPanel, dep } = await montar();
    await sortear();
    const libre = async (): Promise<void> => expect(((await leerPremios(delPanel, dep)) as object[])[1]).toEqual({});
    expect(await apartarPremio(delPanel, 0, { destino, tx: T1, quien: V1, cuenta: null }, dep)).toBe("ok");
    expect(await apartarPremio(delPanel, 1, { destino, tx: T1, quien: V2, cuenta: null }, dep)).toBe("de-otro");
    await libre();
    expect(await premioMandado(delPanel, 0, T1, dep)).toBe(true);
    expect(await apartarPremio(delPanel, 1, { destino, tx: T1, quien: V2, cuenta: null }, dep)).toBe("de-otro");
    await libre();
    // Con su propio pago, sí.
    expect(await apartarPremio(delPanel, 1, { destino, tx: T2, quien: V2, cuenta: null }, dep)).toBe("ok");
  });

  it("un pago que se soltó ya no es de ningún premio", async () => {
    const { sortear, delPanel, dep } = await montar();
    await sortear();
    expect(await apartarPremio(delPanel, 0, { destino, tx: T1, quien: V1, cuenta: null }, dep)).toBe("ok");
    expect(await soltarPremio(delPanel, 0, { tx: T1, quien: V1 }, dep)).toBe(true);
    expect(await apartarPremio(delPanel, 1, { destino, tx: T1, quien: V2, cuenta: null }, dep)).toBe("ok");
  });

  it("un estado que no se entiende no es un premio libre: ni se aparta, ni se suelta, ni se deja una cuenta", async () => {
    const { sortear, delPanel, dep, dejar, mundo, sala } = await montar();
    const [una] = (await sortear()) as [string];
    expect(await apartarPremio(delPanel, 0, { destino, tx: T1, quien: V1, cuenta: null }, dep)).toBe("ok");
    mundo.ejecutar(`sala:${sala.id}`, "UPDATE campana_premios SET estado = 'otro'");
    expect(((await leerPremios(delPanel, dep)) as object[])[0]).toEqual({ estado: "apartado", destino, tx: T1 });
    expect(await apartarPremio(delPanel, 0, { destino, tx: T1, quien: V1, cuenta: null }, dep)).toBe("en-camino");
    expect(await soltarPremio(delPanel, 0, { tx: T1, quien: V1 }, dep)).toBe(false);
    expect(await premioQueFallo(delPanel, 0, T1, dep)).toBe(false);
    expect(await dejar(una, cuentaNueva())).toBe("en-camino");
  });

  it("sin el token, con otro token o antes del sorteo no se lee ni se mueve nada", async () => {
    const { sortear, pedir } = await montar();
    const cuerpo = { puesto: 0, paso: "apartar", destino, tx: T1, quien: V1, cuenta: null };
    expect((await pedir("/campana/premios", cuerpo)).status).toBe(409);
    await sortear();
    for (const cabeceras of [{} as Record<string, string>, { Authorization: "Bearer no-es" }]) {
      expect((await pedir("/campana/premios", undefined, cabeceras)).status).toBe(403);
      expect((await pedir("/campana/premios", cuerpo, cabeceras)).status).toBe(403);
    }
    for (const mal of [{ ...cuerpo, puesto: 2 }, { ...cuerpo, puesto: -1 }, { ...cuerpo, tx: "x" }, { ...cuerpo, destino: "G" }, { ...cuerpo, paso: "otra-vez" }, { ...cuerpo, quien: undefined }, { ...cuerpo, quien: "x" }, { ...cuerpo, cuenta: undefined }, { ...cuerpo, cuenta: "G" }, { puesto: 0, paso: "anotar" }, { puesto: 0, paso: "anotar", tx: T1, destino: null }, { puesto: 0, paso: "descartar" }, { puesto: 0, paso: "soltar", tx: T1 }, {}]) {
      expect((await pedir("/campana/premios", mal)).status, JSON.stringify(mal)).toBe(400);
    }
    expect((await pedir("/campana/premios")).headers.get("Cache-Control")).toBe("no-store");
  });
});

describe("cuando la conexión se corta", () => {
  const destino = cuentaNueva();

  it("si se pierde la respuesta de apartar, el reintento con el mismo pago dice que sí", async () => {
    const { sortear, delPanel, dep } = await montar();
    await sortear();
    let n = 0;
    const cortada: typeof fetch = async (url, init) => {
      const r = await dep.fetch(url, init);
      if (n++ === 0) throw new Error("se cortó la vuelta");
      return r;
    };
    expect(await apartarPremio(delPanel, 0, { destino, tx: T1, quien: V1, cuenta: null }, { fetch: cortada })).toBe("ok");
    expect(await leerPremios(delPanel, dep)).toEqual([{ estado: "apartado", destino, tx: T1 }, {}]);
  });

  it("si no se llega a saber, no se firma y el premio se suelta apenas se puede", async () => {
    const { sortear, delPanel, dep } = await montar();
    await sortear();
    const sinVuelta: typeof fetch = async (url, init) => {
      const r = await dep.fetch(url, init);
      if (typeof init?.body === "string" && init.body.includes("apartar")) throw new Error("se cortó la vuelta");
      return r;
    };
    const r: Apartado = await apartarPremio(delPanel, 0, { destino, tx: T1, quien: V1, cuenta: null }, { fetch: sinVuelta });
    expect(r).toBe("red");
    expect(await leerPremios(delPanel, dep)).toEqual([{}, {}]);
  });

  it("una sala de antes se distingue de no saber, y con una respuesta que no se entiende no se aparta ni se ofrece nada", async () => {
    const sala: Sala = { id: "AbCd1234", token: "t".repeat(22), clave: "C".repeat(22), vence: AHORA + 1, servicio: SERVICIO };
    const vieja: typeof fetch = async () => new Response(JSON.stringify({ error: "no-existe" }), { status: 404 });
    expect(await leerPremios(sala, { fetch: vieja })).toBe("sin-ruta");
    expect(await leerPremios(sala, { fetch: async () => new Response("no está", { status: 404 }) })).toBe("red");
    expect(await apartarPremio(sala, 0, { destino, tx: T1, quien: V1, cuenta: null }, { fetch: vieja })).toBe("red");
    for (const premios of [undefined, "x", [{ estado: "otro" }], [{ tx: "x" }], [{ letras: "ab" }], [{ dejada: "hoy" }], [null]]) {
      expect(await leerPremios(sala, { fetch: async () => new Response(JSON.stringify({ premios })) }), JSON.stringify(premios)).toBe("red");
    }
  });
});
