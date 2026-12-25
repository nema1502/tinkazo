import { Keypair } from "@stellar/stellar-sdk";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { codigosDeEntrega, crearCampanaEnSala } from "./campana-org";
import { abrirConCodigo, anotarPremio, apartarPremio, leerPremios } from "./campana-premios";
import { miCodigoVisto, miEstadoDePersona } from "./celular-persona";
import { DOLARES, SERVICIO, montarPremios } from "./mundo-premios";

vi.mock("cloudflare:workers", async () => await import("./cloudflare-falso"));

/** Lo que el Worker lee del contrato: lo cambia cada prueba. */
const lectura = vi.hoisted(() => ({ valor: null as unknown }));
vi.mock("../../workers/sala/src/cadena", () => ({ leerSorteoEnLaRed: async () => lectura.valor }));

/**
 * El código que muestra quien ganó abre su premio (issue 848), con la sala de verdad en memoria y los clientes de verdad de cada lado.
 * Quien organiza no recibe ningún código: lo escribe, la sala contesta de qué puesto es, y sin eso no se aparta nada.
 */
const AHORA = Date.UTC(2026, 11, 23, 15, 0, 0);
const cuentaNueva = (): string => Keypair.random().publicKey();
const T1 = "a1".repeat(32);
const V1 = "11".repeat(16);
const PRENDIDA = { CUENTA_DEL_PREMIO: "1", CODIGO_ABRE: "1", PERFILES: "1", PREMIO_DE_LA_PERSONA: "1" };
const MANO = { identidad: "persona", premio_en_mano: { es: "Auriculares", en: "Headphones" }, premios: ["0", "0"] };

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(AHORA);
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

const montar = (cambios: Record<string, unknown> = DOLARES, variables: Record<string, string> = PRENDIDA, delSitio: Record<string, unknown> = { codigo: true }) =>
  montarPremios(AHORA, lectura, cambios, variables, delSitio);

type Mundo = Awaited<ReturnType<typeof montar>>;

/** Lo que ve el celular de esa persona. */
async function suCelular(m: Mundo, linea: string) {
  const r = await miEstadoDePersona(SERVICIO, m.sala.id, m.llaveDeLinea(linea), { fetch: m.fetchDeLaSala });
  if (typeof r === "string") throw new Error(r);
  return r;
}
/** Lo que contesta la sala cuando ese celular pregunta si ya escribieron su código. */
const visto = (m: Mundo, linea: string) => miCodigoVisto(SERVICIO, m.sala.id, m.llaveDeLinea(linea), { fetch: m.fetchDeLaSala });

/** Sorteada, con el código que cada ganadora lee en su celular y uno que no es de ninguna. */
async function sorteada(m: Mundo) {
  const ganadoras = await m.sortear();
  const codigos: string[] = [];
  for (const linea of ganadoras) codigos.push((await suCelular(m, linea)).codigo as string);
  let otro = 0;
  while (codigos.includes(String(otro).padStart(4, "0"))) otro++;
  return { ganadoras, codigos, malo: String(otro).padStart(4, "0") };
}
const pago = (destino: string, cuenta: string | null = null) => ({ destino, tx: T1, quien: V1, cuenta });

describe("el código abre su premio", () => {
  it("abre solo la fila de quien lo muestra, queda guardado y repetirlo contesta lo mismo", async () => {
    const m = await montar();
    const { codigos } = await sorteada(m);
    expect(await leerPremios(m.delPanel, m.dep)).toEqual([{ abierta: false }, { abierta: false }]);
    expect(await abrirConCodigo(m.delPanel, codigos[1] as string, m.dep)).toEqual({ puesto: 1 });
    expect(await leerPremios(m.delPanel, m.dep)).toEqual([{ abierta: false }, { abierta: true }]);
    expect(await abrirConCodigo(m.delPanel, codigos[1] as string, m.dep)).toEqual({ puesto: 1 });
    expect(await abrirConCodigo(m.delPanel, codigos[0] as string, m.dep)).toEqual({ puesto: 0 });
    expect(await leerPremios(m.delPanel, m.dep)).toEqual([{ abierta: true }, { abierta: true }]);
  });

  it("con la fila cerrada no se aparta ni se anota nada, tampoco llamando directo a la sala, y con su código sí", async () => {
    const m = await montar();
    const { codigos } = await sorteada(m);
    const destino = cuentaNueva();
    expect(await apartarPremio(m.delPanel, 0, pago(destino), m.dep)).toBe("falta-codigo");
    expect(await anotarPremio(m.delPanel, 0, null, m.dep)).toBe("falta-codigo");
    const directo = await m.pedir("/campana/premios", { puesto: 0, paso: "apartar", ...pago(destino) });
    expect(directo.status).toBe(409);
    expect(await directo.json()).toEqual({ error: "falta-codigo" });
    // El código de otra persona no abre esta fila.
    expect(await abrirConCodigo(m.delPanel, codigos[1] as string, m.dep)).toEqual({ puesto: 1 });
    expect(await apartarPremio(m.delPanel, 0, pago(destino), m.dep)).toBe("falta-codigo");
    expect(await leerPremios(m.delPanel, m.dep)).toEqual([{ abierta: false }, { abierta: true }]);
    expect(await abrirConCodigo(m.delPanel, codigos[0] as string, m.dep)).toEqual({ puesto: 0 });
    expect(await apartarPremio(m.delPanel, 0, pago(destino), m.dep)).toBe("ok");
  });

  it("la cuenta que dejó quien ganó llega igual, sin cuatro letras: queda un solo código", async () => {
    const m = await montar();
    const { ganadoras, codigos } = await sorteada(m);
    const cuenta = cuentaNueva();
    expect(await m.dejar(ganadoras[0] as string, cuenta)).toBe("ok");
    const [premio] = (await leerPremios(m.delPanel, m.dep)) as object[];
    expect(premio).toMatchObject({ cuenta, abierta: false });
    expect(premio).not.toHaveProperty("letras");
    expect(await m.mirar(ganadoras[0] as string)).not.toHaveProperty("letras");
    await abrirConCodigo(m.delPanel, codigos[0] as string, m.dep);
    // Cambiar la cuenta después no cierra la fila: quien está adelante es la misma persona.
    const otra = cuentaNueva();
    expect(await m.dejar(ganadoras[0] as string, otra)).toBe("ok");
    expect(((await leerPremios(m.delPanel, m.dep)) as object[])[0]).toMatchObject({ cuenta: otra, abierta: true });
  });
});

describe("cinco códigos mal seguidos frenan un minuto", () => {
  it("lo cuenta la sala: con otra pestaña sigue frenado, tampoco pasa el código bueno, y al minuto sí", async () => {
    const m = await montar();
    const { codigos, malo } = await sorteada(m);
    for (let i = 0; i < 4; i++) expect(await abrirConCodigo(m.delPanel, malo, m.dep)).toBe("no-es");
    expect(await abrirConCodigo(m.delPanel, malo, m.dep)).toEqual({ esperaS: 60 });
    vi.setSystemTime(AHORA + 20_000);
    const otraPestana = { ...m.delPanel };
    expect(await abrirConCodigo(otraPestana, codigos[0] as string, m.dep)).toEqual({ esperaS: 40 });
    expect(await leerPremios(otraPestana, m.dep)).toEqual([{ abierta: false }, { abierta: false }]);
    vi.setSystemTime(AHORA + 60_000);
    expect(await abrirConCodigo(m.delPanel, codigos[0] as string, m.dep)).toEqual({ puesto: 0 });
  });

  it("abrir una fila los pone en cero, y repetir una ya abierta no", async () => {
    const m = await montar();
    const { codigos, malo } = await sorteada(m);
    for (let i = 0; i < 4; i++) expect(await abrirConCodigo(m.delPanel, malo, m.dep)).toBe("no-es");
    expect(await abrirConCodigo(m.delPanel, codigos[0] as string, m.dep)).toEqual({ puesto: 0 });
    for (let i = 0; i < 4; i++) expect(await abrirConCodigo(m.delPanel, malo, m.dep)).toBe("no-es");
    expect(await abrirConCodigo(m.delPanel, codigos[0] as string, m.dep)).toEqual({ puesto: 0 });
    expect(await abrirConCodigo(m.delPanel, malo, m.dep)).toEqual({ esperaS: 60 });
  });

  it("después del minuto se cuentan otra vez desde cero", async () => {
    const m = await montar();
    const { malo } = await sorteada(m);
    for (let i = 0; i < 5; i++) await abrirConCodigo(m.delPanel, malo, m.dep);
    vi.setSystemTime(AHORA + 61_000);
    expect(await abrirConCodigo(m.delPanel, malo, m.dep)).toBe("no-es");
  });
});

describe("quién sabe cada código", () => {
  it("quien organiza no recibe ninguno: ni al pedirlos, ni en los premios, ni en un error, ni en el registro", async () => {
    const dicho: string[] = [];
    for (const que of ["log", "info", "warn", "error"] as const) vi.spyOn(console, que).mockImplementation((...x: unknown[]) => void dicho.push(JSON.stringify(x)));
    const m = await montar();
    const { codigos, malo } = await sorteada(m);
    expect(await codigosDeEntrega(m.delPanel, m.dep)).toBe("se-escribe");
    const respuestas = [await m.pedir("/campana/entrega"), await m.pedir("/campana/premios"), await m.pedir("/campana/premios", { paso: "codigo", codigo: malo })];
    respuestas.push(await m.pedir("/campana/premios", { paso: "codigo", codigo: codigos[0] }), await m.pedir("/campana/premios"));
    const todo = [...(await Promise.all(respuestas.map((r) => r.text()))), ...dicho].join("\n");
    // Sin las horas, que son números más largos: cualquiera puede tener esas cuatro cifras adentro.
    for (const c of [...codigos, malo]) expect(todo.replace(/\d{5,}/g, "")).not.toContain(c);
  });

  it("el celular de quien ganó se entera cuando se escribió el suyo, y no antes ni por el de otra persona", async () => {
    const m = await montar();
    const { ganadoras, codigos } = await sorteada(m);
    const [una, otra] = ganadoras as [string, string];
    expect(await visto(m, una)).toBe(false);
    await abrirConCodigo(m.delPanel, codigos[1] as string, m.dep);
    expect(await visto(m, una)).toBe(false);
    expect(await visto(m, otra)).toBe(true);
    expect(await visto(m, m.lineas.find((l) => !ganadoras.includes(l)) as string)).toBeNull();
  });

  it("sin el token no se prueba ningún código, y lo que no son cuatro cifras no cuenta como intento", async () => {
    const m = await montar();
    const { codigos } = await sorteada(m);
    const sin = await m.pedir("/campana/premios", { paso: "codigo", codigo: codigos[0] }, { Authorization: `Bearer ${"z".repeat(22)}` });
    expect(sin.status).toBe(403);
    for (const codigo of ["12", "12345", "12a4", 1234, null, undefined]) {
      expect((await m.pedir("/campana/premios", { paso: "codigo", codigo })).status).toBe(400);
    }
    expect(await leerPremios(m.delPanel, m.dep)).toEqual([{ abierta: false }, { abierta: false }]);
    expect(await abrirConCodigo(m.delPanel, codigos[0] as string, m.dep)).toEqual({ puesto: 0 });
  });
});

describe("una campaña que no pidió el código termina con el camino de siempre", () => {
  const casos: [string, Record<string, unknown>, Record<string, string>, Record<string, unknown>][] = [
    ["la abrió una página de antes", DOLARES, PRENDIDA, {}],
    ["la variable está apagada", DOLARES, { CUENTA_DEL_PREMIO: "1", CODIGO_ABRE: "0" }, { codigo: true }],
    ["la variable no está", DOLARES, { CUENTA_DEL_PREMIO: "1" }, { codigo: true }],
    ["el pedido no trae el valor exacto", DOLARES, PRENDIDA, { codigo: "1" }],
    // Sin poder volver a entrar con su Google, quien pierde el celular pierde el código: ahí el código no abre nada.
    ["quien ganó no puede volver a entrar", DOLARES, { ...PRENDIDA, PREMIO_DE_LA_PERSONA: "0" }, { codigo: true }],
    ["los perfiles están apagados", DOLARES, { ...PRENDIDA, PERFILES: "0" }, { codigo: true }],
    ["sus bases dicen que el correo no se guarda", { ...DOLARES, bases: { es: "Tinkazo no guarda tu correo.", en: "Tinkazo does not keep your email." } }, PRENDIDA, { codigo: true }],
  ];
  it.each(casos)("%s", async (_por, cambios, variables, delSitio) => {
    const m = await montar(cambios, variables, delSitio);
    const { ganadoras, codigos } = await sorteada(m);
    expect(await codigosDeEntrega(m.delPanel, m.dep)).toEqual(codigos);
    expect(await leerPremios(m.delPanel, m.dep)).toEqual([{}, {}]);
    expect(await visto(m, ganadoras[0] as string)).toBeNull();
    expect(await abrirConCodigo(m.delPanel, codigos[0] as string, m.dep)).toBe("sin-ruta");
    const cuenta = cuentaNueva();
    await m.dejar(ganadoras[0] as string, cuenta);
    expect(((await leerPremios(m.delPanel, m.dep)) as object[])[0]).toHaveProperty("letras");
    expect(await apartarPremio(m.delPanel, 0, pago(cuenta, cuenta), m.dep)).toBe("ok");
  });

  it("con premio en mano los códigos siguen llegando al panel", async () => {
    const m = await montar(MANO);
    const { ganadoras, codigos } = await sorteada(m);
    expect(await codigosDeEntrega(m.delPanel, m.dep)).toEqual(codigos);
    expect(await visto(m, ganadoras[0] as string)).toBeNull();
  });

  it("apagar cualquiera de las dos variables con la campaña andando la deja terminar como siempre, y prenderla la vuelve a cerrar", async () => {
    for (const variable of ["CODIGO_ABRE", "PREMIO_DE_LA_PERSONA"] as const) {
      const m = await montar();
      const { ganadoras, codigos } = await sorteada(m);
      const destino = cuentaNueva();
      expect(await apartarPremio(m.delPanel, 0, pago(destino), m.dep)).toBe("falta-codigo");
      m.mundo.env[variable] = "0";
      expect(await codigosDeEntrega(m.delPanel, m.dep)).toEqual(codigos);
      expect(await leerPremios(m.delPanel, m.dep)).toEqual([{}, {}]);
      expect(await visto(m, ganadoras[0] as string)).toBeNull();
      expect(await apartarPremio(m.delPanel, 0, pago(destino), m.dep)).toBe("ok");
      m.mundo.env[variable] = "1";
      expect(await codigosDeEntrega(m.delPanel, m.dep)).toBe("se-escribe");
      expect(await anotarPremio(m.delPanel, 1, null, m.dep)).toBe("falta-codigo");
    }
  });
});

it("el sitio pide el código al crear la sala", async () => {
  const cuerpos: unknown[] = [];
  const pedir: typeof fetch = async (_u, init) => {
    cuerpos.push(JSON.parse(String(init?.body)));
    return new Response("{}", { status: 503 });
  };
  await crearCampanaEnSala({ texto: "{}", firma: "f" }, { evento: "uno", red: "testnet", intento: "t".repeat(22) }, { fetch: pedir }, SERVICIO);
  expect(cuerpos).toEqual([{ texto: "{}", firma: "f", codigo: true, intento: "t".repeat(22) }]);
});
