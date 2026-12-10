import { createHash } from "node:crypto";
import { DatabaseSync } from "node:sqlite";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  FichasVerificadas,
  RECHAZOS_POR_CONEXION,
  RECHAZOS_POR_FICHA,
  FALLAS_DEL_PROVEEDOR_POR_CUENTA,
  VENTANA_CAMPANA_MS,
  VERIFICACIONES_TARDIAS_POR_CUENTA,
  anotarPersona,
  antesDeVerificar,
  contarRechazo,
  crearTablasDeCampana,
  devolverVerificacionTardia,
  pasoLaHora,
  prealtaDeCampana,
  quitarPersona,
  reingresoDeCampana,
  siYaEsta,
  type AltaDePersona,
} from "../../workers/sala/src/campana";
import type { Ejecutar, ValorSql } from "../../workers/sala/src/registro";
import {
  altaDe,
  campanaAbierta,
  montarMundo,
  personaDePrueba,
  sesionDePrueba,
  type MundoDeSala,
  type PersonaDePrueba,
  type SalaDeCampana,
} from "./mundo-sala";

vi.mock("cloudflare:workers", async () => await import("./cloudflare-falso"));

/**
 * Pasada la hora de cierre, con la lista todavía abierta (issue #284). Quien ya estaba anotada y abre el enlace desde otro
 * celular vuelve a su lugar. Una persona nueva recibe `cerrada` sin que la sala le pregunte nada al proveedor de cuentas: el
 * celular dice qué cuenta tiene y la sala solo verifica la sesión si esa cuenta ya está en la lista. Lo cuenta el proveedor de
 * mentira del mundo de la sala, que anota cada llamada.
 */
const AHORA = Date.UTC(2026, 11, 9, 15, 0, 0);
/** La hora de cierre de `campanaDePrueba`: una hora después de crearla. */
const CIERRA = AHORA + 3_600_000;
const TARDE = CIERRA + 5 * 60_000;
const VERIFY = "/v3/tokens/verify";
const USERS = "/v3/users";
const llaveN = (n: number): string => `otro-celular-${n}`.padEnd(22, "x");

describe("pasada la hora de cierre, con la lista todavía abierta, en una campaña de cuentas", () => {
  let mundo: MundoDeSala;
  let sala: SalaDeCampana;
  let ana: PersonaDePrueba;

  /** Arma la sala, anota a Ana a tiempo, deja el contador del proveedor en cero y pasa la hora de cierre. */
  async function montar(extra: Record<string, string> = {}, pase?: () => Promise<string>): Promise<void> {
    vi.setSystemTime(AHORA);
    mundo = await montarMundo(extra);
    sala = await campanaAbierta(mundo, AHORA);
    ana = personaDePrueba(mundo, 1);
    const p = pase ? { p: await pase() } : {};
    expect((await altaDe(mundo, sala.id, ana, { cuerpo: p })).status).toBe(201);
    mundo.proveedor.llamadas = {};
    vi.setSystemTime(TARDE);
  }

  beforeEach(async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    await montar();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  /** Alguien de la lista desde otro celular: otra sesión del proveedor (otro token) de la misma persona, y la llave de ese celular. */
  function enOtroCelular(persona: PersonaDePrueba, n: number): PersonaDePrueba {
    const token = sesionDePrueba(`${persona.usuario}-celular${n}`);
    mundo.proveedor.sesiones.set(token, { usuario: persona.usuario, contenido: { wallet: persona.cuenta } });
    return { ...persona, token, llave: llaveN(n) };
  }
  const anaEnOtroCelular = (n: number): PersonaDePrueba => enOtroCelular(ana, n);

  /** Anota a Beto a tiempo, antes de la hora de cierre, y vuelve a la hora de la prueba sin contar sus llamadas. */
  async function anotarABeto(): Promise<PersonaDePrueba> {
    vi.setSystemTime(AHORA + 60_000);
    const beto = personaDePrueba(mundo, 2);
    expect((await altaDe(mundo, sala.id, beto)).status).toBe(201);
    mundo.proveedor.llamadas = {};
    vi.setSystemTime(TARDE);
    return beto;
  }

  /** Lo que falta de la ventana de diez minutos a la hora de la prueba, en segundos, como lo dice `Retry-After`. */
  const restoDeLaVentana = String(Math.ceil((VENTANA_CAMPANA_MS - (TARDE % VENTANA_CAMPANA_MS)) / 1000));

  /** Seis sesiones falsas, cada una desde su conexión, que nombran la cuenta de Ana: gastan todo su tope de la ventana. */
  async function gastarElTopeDeAna(): Promise<void> {
    for (let i = 0; i < VERIFICACIONES_TARDIAS_POR_CUENTA; i++) {
      const falsa = { ...ana, token: sesionDePrueba(`gasta-${i}`), llave: llaveN(300 + i) };
      expect((await altaDe(mundo, sala.id, falsa, { cuerpo: { cuenta: ana.cuenta }, ip: `203.${i}.1.1` })).status).toBe(409);
    }
  }

  const auth = (): Record<string, string> => ({ Authorization: `Bearer ${sala.token}` });

  const filaDe = (cuenta: string): Record<string, ValorSql> | undefined =>
    mundo.ejecutar(`sala:${sala.id}`, "SELECT n, d, llave, estado FROM equipos WHERE cuenta = ?", cuenta)[0];

  async function total(): Promise<number> {
    const r = await mundo.pedir(`/v1/sala/${sala.id}/campana/estado`);
    return ((await r.json()) as { total: number }).total;
  }

  async function anotadaCon(cuenta: string, llave: string): Promise<boolean> {
    const r = await mundo.pedir(`/v1/sala/${sala.id}/campana/yo`, { cuerpo: { cuenta, llave } });
    return ((await r.json()) as { anotada: boolean }).anotada;
  }

  async function paseDeLaPantalla(): Promise<string> {
    const r = await mundo.pedir(`/v1/sala/${sala.id}/campana/pase`, { cabeceras: auth() });
    return ((await r.json()) as { p: string }).p;
  }

  it("quien ya estaba vuelve a su lugar desde otro celular: una sola verificación y ninguna búsqueda de cuenta", async () => {
    const antes = filaDe(ana.cuenta);
    const r = await altaDe(mundo, sala.id, anaEnOtroCelular(2), { cuerpo: { cuenta: ana.cuenta, d: "B".repeat(60) } });
    expect(r.status).toBe(200);
    expect(await r.json()).toEqual({ cuenta: ana.cuenta, ya: true });
    // El celular nuevo pasa a ser el suyo.
    expect(await anotadaCon(ana.cuenta, llaveN(2))).toBe(true);
    expect(await anotadaCon(ana.cuenta, ana.llave)).toBe(false);
    // Ni su nombre ni su lugar cambian, aunque el alta traiga otro nombre, y nadie más entró.
    const despues = filaDe(ana.cuenta);
    expect({ n: despues?.n, d: despues?.d, estado: despues?.estado }).toEqual({ n: antes?.n, d: antes?.d, estado: antes?.estado });
    expect(await total()).toBe(1);
    expect(mundo.proveedor.llamadas).toEqual({ [VERIFY]: 1 });
  });

  it("repetir el toque en el mismo minuto no vuelve a llamar al proveedor", async () => {
    const otro = anaEnOtroCelular(2);
    expect((await altaDe(mundo, sala.id, otro, { cuerpo: { cuenta: ana.cuenta } })).status).toBe(200);
    vi.setSystemTime(TARDE + 30_000);
    const r = await altaDe(mundo, sala.id, otro, { cuerpo: { cuenta: ana.cuenta } });
    expect(r.status).toBe(200);
    expect(await r.json()).toEqual({ cuenta: ana.cuenta, ya: true });
    expect(mundo.proveedor.llamadas).toEqual({ [VERIFY]: 1 });
  });

  it("una persona nueva recibe cerrada sin ninguna llamada al proveedor: diga su cuenta o no, y la tenga o no", async () => {
    const conCuenta = personaDePrueba(mundo, 2);
    const sinCuenta = personaDePrueba(mundo, 3, { wallet: null });
    mundo.proveedor.billeteras.set(sinCuenta.usuario, null);
    const respuestas = [
      await altaDe(mundo, sala.id, conCuenta, { cuerpo: { cuenta: conCuenta.cuenta } }),
      // Un celular con la página de antes no manda la cuenta.
      await altaDe(mundo, sala.id, conCuenta),
      await altaDe(mundo, sala.id, sinCuenta, { cuerpo: { cuenta: sinCuenta.cuenta } }),
      await altaDe(mundo, sala.id, sinCuenta),
      // Lo que no tiene forma de cuenta es como si no viniera.
      await altaDe(mundo, sala.id, conCuenta, { cuerpo: { cuenta: "G123" } }),
      await altaDe(mundo, sala.id, conCuenta, { cuerpo: { cuenta: 5 } }),
    ];
    for (const r of respuestas) {
      expect(r.status).toBe(409);
      expect(await r.json()).toEqual({ error: "cerrada" });
    }
    expect(mundo.proveedor.llamadas).toEqual({});
    expect(await total()).toBe(1);
  });

  it("quien dice la cuenta de otra persona no entra ni toca su fila, y recibe lo mismo que con una cuenta que no está", async () => {
    const antes = filaDe(ana.cuenta);
    const intrusa = personaDePrueba(mundo, 4);
    const respuestas = [
      // Una sesión buena, de otra persona.
      await altaDe(mundo, sala.id, intrusa, { cuerpo: { cuenta: ana.cuenta } }),
      // Una sesión que el proveedor no conoce.
      await altaDe(mundo, sala.id, { ...intrusa, token: sesionDePrueba("nadie") }, { cuerpo: { cuenta: ana.cuenta } }),
      // Una sesión de correo, que antes de la hora daría solo-google.
      await altaDe(mundo, sala.id, personaDePrueba(mundo, 5, { authProvider: "email" }), { cuerpo: { cuenta: ana.cuenta } }),
      // Y una cuenta que no está.
      await altaDe(mundo, sala.id, { ...intrusa, token: sesionDePrueba("nadie-2") }, { cuerpo: { cuenta: intrusa.cuenta } }),
    ];
    for (const r of respuestas) {
      expect(r.status).toBe(409);
      expect(await r.json()).toEqual({ error: "cerrada" });
    }
    expect(filaDe(ana.cuenta)).toEqual(antes);
    expect(await total()).toBe(1);
    expect(mundo.proveedor.llamadas[USERS] ?? 0).toBe(0);
    // La misma sesión otra vez ya no llama a nadie: la sala recuerda esa ficha.
    const llamadas = { ...mundo.proveedor.llamadas };
    expect((await altaDe(mundo, sala.id, intrusa, { cuerpo: { cuenta: ana.cuenta } })).status).toBe(409);
    expect(mundo.proveedor.llamadas).toEqual(llamadas);
  });

  it("el tope es de cada cuenta: 75 conexiones con sesiones falsas que nombran a Ana gastan 6 verificaciones y no frenan a Beto", async () => {
    expect(VERIFICACIONES_TARDIAS_POR_CUENTA).toBe(6);
    const beto = await anotarABeto();
    for (let i = 0; i < 75; i++) {
      const falsa = { ...ana, token: sesionDePrueba(`falsa-${i}`), llave: llaveN(100 + i) };
      const r = await altaDe(mundo, sala.id, falsa, { cuerpo: { cuenta: ana.cuenta }, ip: `200.${i}.1.1` });
      // Las seis primeras llegan al proveedor y dan cerrada. Las demás esperan la ventana siguiente, sin llamar a nadie.
      expect(r.status, `pedido ${i}`).toBe(i < VERIFICACIONES_TARDIAS_POR_CUENTA ? 409 : 429);
    }
    expect(mundo.proveedor.llamadas).toEqual({ [VERIFY]: VERIFICACIONES_TARDIAS_POR_CUENTA });
    // Beto vuelve desde otro celular: el tope de Ana no lo toca.
    const deBeto = await altaDe(mundo, sala.id, enOtroCelular(beto, 2), { cuerpo: { cuenta: beto.cuenta }, ip: "201.1.1.1" });
    expect(deBeto.status).toBe(200);
    expect(await deBeto.json()).toEqual({ cuenta: beto.cuenta, ya: true });
    // Ana espera lo que falta de la ventana, y en la siguiente vuelve a su lugar.
    const deAna = await altaDe(mundo, sala.id, anaEnOtroCelular(3), { cuerpo: { cuenta: ana.cuenta }, ip: "201.1.1.2" });
    expect(deAna.status).toBe(429);
    expect(await deAna.json()).toEqual({ error: "rechazos" });
    vi.setSystemTime(TARDE + VENTANA_CAMPANA_MS);
    const vuelve = await altaDe(mundo, sala.id, anaEnOtroCelular(4), { cuerpo: { cuenta: ana.cuenta }, ip: "201.1.1.2" });
    expect(vuelve.status).toBe(200);
    expect(await vuelve.json()).toEqual({ cuenta: ana.cuenta, ya: true });
  });

  it("con el tope de Ana lleno, cualquier sesión que la nombre recibe lo mismo: esperar lo que falta de la ventana, sin llamar a nadie", async () => {
    await gastarElTopeDeAna();
    const llamadas = { ...mundo.proveedor.llamadas };
    const intrusa = personaDePrueba(mundo, 4);
    const sesiones = [
      // Ana de verdad, desde otro celular.
      anaEnOtroCelular(2),
      // Una sesión buena de otra persona, una que el proveedor no conoce y una de correo.
      intrusa,
      { ...intrusa, token: sesionDePrueba("nadie") },
      personaDePrueba(mundo, 5, { authProvider: "email" }),
    ];
    for (const [i, sesion] of sesiones.entries()) {
      const r = await altaDe(mundo, sala.id, sesion, { cuerpo: { cuenta: ana.cuenta }, ip: `202.${i}.1.1` });
      expect(r.status).toBe(429);
      expect(await r.json()).toEqual({ error: "rechazos" });
      expect(r.headers.get("Retry-After")).toBe(restoDeLaVentana);
    }
    expect(mundo.proveedor.llamadas).toEqual(llamadas);
  });

  it("con el proveedor caído, veinte reintentos de Ana no gastan sus seis, se cuentan aparte, y cuando el proveedor vuelve, entra", async () => {
    mundo.proveedor.caido = true;
    const otro = anaEnOtroCelular(2);
    for (let i = 0; i < 20; i++) {
      const r = await altaDe(mundo, sala.id, otro, { cuerpo: { cuenta: ana.cuenta } });
      expect(r.status).toBe(502);
      expect(await r.json()).toEqual({ error: "pollar" });
    }
    expect(contadores()).toEqual([
      { grupo: `cuenta:${ana.cuenta}`, n: 0 },
      { grupo: `fallas:${ana.cuenta}`, n: 20 },
    ]);
    mundo.proveedor.caido = false;
    const r = await altaDe(mundo, sala.id, otro, { cuerpo: { cuenta: ana.cuenta } });
    expect(r.status).toBe(200);
    expect(await r.json()).toEqual({ cuenta: ana.cuenta, ya: true });
  });

  it("sin el proveedor configurado, el alta tardía tampoco gasta las seis de la cuenta: cuenta como falla", async () => {
    vi.setSystemTime(AHORA);
    mundo = await montarMundo({ POLLAR_SECRETO: "" });
    sala = await campanaAbierta(mundo, AHORA);
    // Sin proveedor nadie entra por el alta: la fila de Ana se escribe a mano, como si se hubiera anotado antes.
    mundo.ejecutar(`sala:${sala.id}`, "INSERT INTO equipos (cuenta, d, estado, v, llave) VALUES (?, ?, 'aceptado', 1, 'llave-de-ana')", ana.cuenta, "A".repeat(60));
    vi.setSystemTime(TARDE);
    for (let i = 0; i < 10; i++) {
      const r = await altaDe(mundo, sala.id, anaEnOtroCelular(2), { cuerpo: { cuenta: ana.cuenta } });
      expect(r.status).toBe(503);
      expect(await r.json()).toEqual({ error: "sin-pollar" });
    }
    expect(contadores()).toEqual([
      { grupo: `cuenta:${ana.cuenta}`, n: 0 },
      { grupo: `fallas:${ana.cuenta}`, n: 10 },
    ]);
  });

  /** Los dos contadores de cada cuenta nombrada: sus verificaciones tardías y las fallas del proveedor en ellas. */
  const contadores = (): unknown =>
    mundo.ejecutar(`sala:${sala.id}`, "SELECT grupo, n FROM campana_rechazos WHERE grupo LIKE 'cuenta:%' OR grupo LIKE 'fallas:%' ORDER BY grupo");

  it("con el proveedor caído, las fallas de la cuenta tienen tope: después de treinta, la sala contesta esperar sin llamar a nadie", async () => {
    mundo.proveedor.caido = true;
    const otro = anaEnOtroCelular(2);
    for (let i = 0; i < FALLAS_DEL_PROVEEDOR_POR_CUENTA; i++) {
      expect((await altaDe(mundo, sala.id, otro, { cuerpo: { cuenta: ana.cuenta } })).status).toBe(502);
    }
    const llamadas = { ...mundo.proveedor.llamadas };
    expect(llamadas).toEqual({ [VERIFY]: FALLAS_DEL_PROVEEDOR_POR_CUENTA });
    // Lleno, la misma respuesta que con las seis gastadas, para cualquier sesión que nombre a Ana.
    for (const sesion of [otro, personaDePrueba(mundo, 4)]) {
      const r = await altaDe(mundo, sala.id, sesion, { cuerpo: { cuenta: ana.cuenta } });
      expect(r.status).toBe(429);
      expect(await r.json()).toEqual({ error: "rechazos" });
      expect(r.headers.get("Retry-After")).toBe(restoDeLaVentana);
    }
    expect(mundo.proveedor.llamadas).toEqual(llamadas);
    expect(contadores()).toEqual([
      { grupo: `cuenta:${ana.cuenta}`, n: 0 },
      { grupo: `fallas:${ana.cuenta}`, n: FALLAS_DEL_PROVEEDOR_POR_CUENTA },
    ]);
    // En la ventana siguiente, con el proveedor de vuelta, Ana entra.
    mundo.proveedor.caido = false;
    vi.setSystemTime(TARDE + VENTANA_CAMPANA_MS);
    expect((await altaDe(mundo, sala.id, otro, { cuerpo: { cuenta: ana.cuenta } })).status).toBe(200);
  });

  it("si el proveedor no da la billetera, la reserva tardía también se devuelve y cuenta como una falla", async () => {
    // Para llegar a buscar la billetera con una reserva tardía, quien organiza corre la hora de cierre mientras se verifica la
    // sesión: la sala reservó antes y, al volver, la lista ya recibe altas. La sesión no trae cuenta y el proveedor no tiene su fila.
    const sinBilletera = personaDePrueba(mundo, 6, { wallet: null });
    const delMundo = globalThis.fetch;
    vi.stubGlobal("fetch", async (url: string, init?: RequestInit): Promise<Response> => {
      if (new URL(url).pathname === VERIFY) mundo.ejecutar(`sala:${sala.id}`, "UPDATE sala SET v = ? WHERE k = 'cierra'", String(TARDE + 3_600_000));
      return delMundo(url, init);
    });
    const r = await altaDe(mundo, sala.id, sinBilletera, { cuerpo: { cuenta: ana.cuenta } });
    expect(r.status).toBe(502);
    expect(await r.json()).toEqual({ error: "pollar" });
    expect(mundo.proveedor.llamadas).toEqual({ [VERIFY]: 1, [USERS]: 1 });
    expect(contadores()).toEqual([
      { grupo: `cuenta:${ana.cuenta}`, n: 0 },
      { grupo: `fallas:${ana.cuenta}`, n: 1 },
    ]);
  });

  it("si la devolución no llega a la sala, el celular recibe igual el 502 que se reintenta, y la reserva queda gastada", async () => {
    mundo.proveedor.caido = true;
    const espacio = mundo.env.SALA as { idFromName(nombre: string): string; get(id: string): object };
    mundo.env.SALA = {
      idFromName: (nombre: string) => espacio.idFromName(nombre),
      get: (id: string) =>
        new Proxy(espacio.get(id), {
          get: (destino, propiedad) => {
            if (propiedad === "devolverVerificacionTardia") {
              return async () => {
                throw new Error("corte de prueba");
              };
            }
            const valor: unknown = Reflect.get(destino, propiedad);
            return typeof valor === "function" ? valor.bind(destino) : valor;
          },
        }),
    };
    const r = await altaDe(mundo, sala.id, anaEnOtroCelular(2), { cuerpo: { cuenta: ana.cuenta } });
    expect(r.status).toBe(502);
    expect(await r.json()).toEqual({ error: "pollar" });
    expect(contadores()).toEqual([{ grupo: `cuenta:${ana.cuenta}`, n: 1 }]);
  });

  it("antes de la hora no hay tope por cuenta: diez sesiones falsas que nombran a Ana dan sesion, y Ana vuelve igual", async () => {
    vi.setSystemTime(AHORA + 60_000);
    for (let i = 0; i < 10; i++) {
      const falsa = { ...ana, token: sesionDePrueba(`falsa-${i}`), llave: llaveN(100 + i) };
      const r = await altaDe(mundo, sala.id, falsa, { cuerpo: { cuenta: ana.cuenta }, ip: `200.${i}.1.1` });
      expect(r.status).toBe(401);
      expect(await r.json()).toEqual({ error: "sesion" });
    }
    expect(mundo.proveedor.llamadas).toEqual({ [VERIFY]: 10 });
    expect(contadores()).toEqual([]);
    expect((await altaDe(mundo, sala.id, anaEnOtroCelular(2), { cuerpo: { cuenta: ana.cuenta } })).status).toBe(200);
  });

  it("la fase cerrada a mano cierra igual que antes: ni quien ya estaba vuelve, y no se llama a nadie", async () => {
    const cerrar = await mundo.pedir(`/v1/sala/${sala.id}/campana/fase`, { metodo: "PUT", cuerpo: { fase: "cerrada" }, cabeceras: auth() });
    expect(cerrar.status).toBe(204);
    const r = await altaDe(mundo, sala.id, anaEnOtroCelular(2), { cuerpo: { cuenta: ana.cuenta } });
    expect(r.status).toBe(409);
    expect(await r.json()).toEqual({ error: "cerrada" });
    expect(mundo.proveedor.llamadas).toEqual({});
    expect(await anotadaCon(ana.cuenta, ana.llave)).toBe(true);
  });

  it("quien fue quitada recibe quitada desde otro celular, no cerrada, y no vuelve a la lista", async () => {
    const quitar = await mundo.pedir(`/v1/sala/${sala.id}/campana/quitar`, { cuerpo: { n: 1, motivo: "evento" }, cabeceras: auth() });
    expect(quitar.status).toBe(204);
    const r = await altaDe(mundo, sala.id, anaEnOtroCelular(2), { cuerpo: { cuenta: ana.cuenta } });
    expect(r.status).toBe(409);
    expect(await r.json()).toEqual({ error: "quitada" });
    expect(await total()).toBe(0);
    expect(mundo.proveedor.llamadas[USERS] ?? 0).toBe(0);
  });

  it("con el pase del QR prendido, un pase que no vale da cerrada como a cualquiera, y con el de la pantalla vuelve", async () => {
    await montar({ PASE: "1" }, paseDeLaPantalla);
    const vencido = await altaDe(mundo, sala.id, anaEnOtroCelular(2), { cuerpo: { cuenta: ana.cuenta, p: "AAAAAAAAAAAA" } });
    expect(vencido.status).toBe(409);
    expect(await vencido.json()).toEqual({ error: "cerrada" });
    expect(mundo.proveedor.llamadas).toEqual({});
    const r = await altaDe(mundo, sala.id, anaEnOtroCelular(3), { cuerpo: { cuenta: ana.cuenta, p: await paseDeLaPantalla() } });
    expect(r.status).toBe(200);
    expect(await r.json()).toEqual({ cuenta: ana.cuenta, ya: true });
  });
});

describe("antes de la hora de cierre la cuenta que dice el celular no cambia nada", () => {
  let mundo: MundoDeSala;
  let sala: SalaDeCampana;
  let ana: PersonaDePrueba;

  beforeEach(async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(AHORA);
    mundo = await montarMundo();
    sala = await campanaAbierta(mundo, AHORA);
    ana = personaDePrueba(mundo, 1);
    expect((await altaDe(mundo, sala.id, ana)).status).toBe(201);
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("una persona nueva que dice la cuenta de otra se anota con la suya, la que da el proveedor, y la fila de la otra no cambia", async () => {
    const filaDeAna = (): unknown => mundo.ejecutar(`sala:${sala.id}`, "SELECT n, cuenta, d, llave FROM equipos WHERE cuenta = ?", ana.cuenta);
    const antes = filaDeAna();
    // Una sesión de Beto con la cuenta de Ana en el cuerpo.
    const beto = personaDePrueba(mundo, 2);
    const r = await altaDe(mundo, sala.id, beto, { cuerpo: { cuenta: ana.cuenta } });
    expect(r.status).toBe(201);
    expect(await r.json()).toEqual({ cuenta: beto.cuenta });
    expect(filaDeAna()).toEqual(antes);
    expect(mundo.ejecutar(`sala:${sala.id}`, "SELECT cuenta FROM equipos ORDER BY n")).toEqual([{ cuenta: ana.cuenta }, { cuenta: beto.cuenta }]);
  });

  it("una sesión que no sirve sigue dando sesion, con la cuenta que sea", async () => {
    const r = await altaDe(mundo, sala.id, { ...ana, token: sesionDePrueba("nadie") }, { cuerpo: { cuenta: ana.cuenta } });
    expect(r.status).toBe(401);
    expect(await r.json()).toEqual({ error: "sesion" });
  });

  it("el reingreso desde otro celular sigue trayendo el nombre nuevo mientras la lista recibe altas", async () => {
    const token = sesionDePrueba("usuario1-celular2");
    mundo.proveedor.sesiones.set(token, { usuario: ana.usuario, contenido: { wallet: ana.cuenta } });
    const r = await altaDe(mundo, sala.id, { ...ana, token, llave: llaveN(2) }, { cuerpo: { cuenta: ana.cuenta, d: "B".repeat(60) } });
    expect(r.status).toBe(200);
    expect(mundo.ejecutar(`sala:${sala.id}`, "SELECT d FROM equipos")).toEqual([{ d: "B".repeat(60) }]);
  });
});

describe("las reglas de la sala pasada la hora de cierre, sin el Worker", () => {
  const T0 = 1_000 * VENTANA_CAMPANA_MS;
  const HORA = 3_600_000;
  const TARDE_PURA = T0 + HORA + 60_000;
  /** La ventana de diez minutos de `TARDE_PURA`, y lo que contesta la comprobación previa cuando reserva una verificación en ella. */
  const VENTANA_TARDE = Math.floor(TARDE_PURA / VENTANA_CAMPANA_MS);
  const RESERVADA = { ok: true, tarde: true, reserva: VENTANA_TARDE };
  const huella = (s: string): string => createHash("sha256").update(s).digest("hex");
  const cuentaN = (i: number): string => `G${String(i).padStart(55, "B")}`;
  const siempre = (): boolean => true;

  function nuevaSala(personas = false): Ejecutar {
    const db = new DatabaseSync(":memory:");
    const sql: Ejecutar = <T,>(consulta: string, ...p: ValorSql[]): T[] => db.prepare(consulta).all(...p) as unknown as T[];
    crearTablasDeCampana(sql);
    sql("INSERT INTO sala (k, v) VALUES ('fase', 'abierta'), ('cierra', ?)", String(T0 + HORA));
    if (personas) sql("INSERT INTO sala (k, v) VALUES ('identidad', 'persona')");
    return sql;
  }

  const alta = (i: number): AltaDePersona => ({
    persona: huella(`persona-${i}`),
    cuenta: cuentaN(i),
    d: "nombre-de-antes",
    llave: huella(`llave-${i}-0`),
    grupo: "conexion-1",
    ahora: T0,
    via: "google",
  });

  const previa = (o: { ficha?: string; cuenta?: string | null; paseVale?: boolean; k?: number; ahora?: number } = {}) => ({
    grupo: "conexion-1",
    ficha: o.ficha ?? "ficha-1",
    llave: huella(`llave-1-${o.k ?? 1}`),
    paseVale: o.paseVale ?? true,
    ahora: o.ahora ?? TARDE_PURA,
    d: "nombre-nuevo",
    ...(o.cuenta !== undefined ? { cuenta: o.cuenta } : {}),
  });

  const filas = (sql: Ejecutar, tabla: string): unknown[] => sql(`SELECT * FROM ${tabla}`);

  it("la hora de cierre cuenta desde su milisegundo, no antes", () => {
    const sql = nuevaSala();
    expect(pasoLaHora(sql, T0 + HORA - 1)).toBe(false);
    expect(pasoLaHora(sql, T0 + HORA)).toBe(true);
  });

  it("sin cuenta, o con una que no está, da cerrada sin escribir nada", () => {
    const sql = nuevaSala();
    anotarPersona(sql, alta(1), siempre);
    for (const cuenta of [undefined, null, cuentaN(9)]) {
      const r = antesDeVerificar(sql, { grupo: "conexion-1", ficha: "f", paseVale: true, ahora: TARDE_PURA, ...(cuenta === undefined ? {} : { cuenta }) });
      expect(r).toEqual({ ok: false, motivo: "cerrada" });
    }
    expect(filas(sql, "campana_rechazos")).toEqual([]);
    expect(filas(sql, "campana_rechazos_ficha")).toEqual([]);
  });

  it("con la cuenta de alguien de la lista, o de quien salió, sigue a la verificación y avisa que es tarde", () => {
    const sql = nuevaSala();
    anotarPersona(sql, alta(1), siempre);
    anotarPersona(sql, alta(2), siempre);
    expect(quitarPersona(sql, 2, "otro").ok).toBe(true);
    for (const cuenta of [cuentaN(1), cuentaN(2)]) {
      expect(antesDeVerificar(sql, { grupo: "conexion-1", ficha: "f", paseVale: true, ahora: TARDE_PURA, cuenta })).toEqual(RESERVADA);
    }
    // Antes de la hora no se avisa nada: la respuesta es la de siempre.
    expect(antesDeVerificar(sql, { grupo: "conexion-1", ficha: "f", paseVale: true, ahora: T0, cuenta: cuentaN(9) })).toEqual({ ok: true });
  });

  it("en una campaña de personas sigue a la verificación sin cuenta: el token se verifica sin el proveedor", () => {
    const sql = nuevaSala(true);
    expect(antesDeVerificar(sql, { grupo: "conexion-1", ficha: "f", paseVale: true, ahora: TARDE_PURA })).toEqual({ ok: true, tarde: true });
  });

  it("un pase que no vale y los topes agotados también dan cerrada, la misma respuesta de una cuenta que no está", () => {
    const sql = nuevaSala();
    anotarPersona(sql, alta(1), siempre);
    const datos = { grupo: "conexion-1", ficha: "f", paseVale: true, ahora: TARDE_PURA, cuenta: cuentaN(1) };
    expect(antesDeVerificar(sql, { ...datos, paseVale: false })).toEqual({ ok: false, motivo: "cerrada" });
    for (let i = 0; i < RECHAZOS_POR_FICHA; i++) contarRechazo(sql, "conexion-1", "f", TARDE_PURA);
    expect(antesDeVerificar(sql, datos)).toEqual({ ok: false, motivo: "cerrada" });
    for (let i = 0; i < RECHAZOS_POR_CONEXION; i++) contarRechazo(sql, "conexion-1", `mala-${i}`, TARDE_PURA);
    expect(antesDeVerificar(sql, { ...datos, ficha: "otra" })).toEqual({ ok: false, motivo: "cerrada" });
    // Una ficha reconocida no llamará al proveedor: no la frena el tope de la conexión.
    expect(antesDeVerificar(sql, { ...datos, ficha: "otra", reconocida: true })).toEqual({ ok: true, tarde: true });
  });

  it("cada cuenta nombrada tiene seis verificaciones tardías por ventana: después espera lo que falta, y las demás cuentas siguen", () => {
    const sql = nuevaSala();
    anotarPersona(sql, alta(1), siempre);
    anotarPersona(sql, alta(2), siempre);
    const datos = (i: number, cuenta = cuentaN(1), ahora = TARDE_PURA) => ({ grupo: `conexion-${i}`, ficha: `ficha-${i}`, paseVale: true, ahora, cuenta });
    for (let i = 0; i < VERIFICACIONES_TARDIAS_POR_CUENTA; i++) expect(antesDeVerificar(sql, datos(i))).toEqual(RESERVADA);
    const espera = { ok: false, motivo: "rechazos", esperaS: Math.ceil((VENTANA_CAMPANA_MS - (TARDE_PURA % VENTANA_CAMPANA_MS)) / 1000) };
    expect(antesDeVerificar(sql, datos(100))).toEqual(espera);
    // Otra cuenta de la lista no se entera.
    expect(antesDeVerificar(sql, datos(101, cuentaN(2)))).toEqual(RESERVADA);
    // Una ficha reconocida no llama al proveedor: no la frena y no reserva nada.
    expect(antesDeVerificar(sql, { ...datos(102), reconocida: true })).toEqual({ ok: true, tarde: true });
    // Una cuenta que no está sigue recibiendo cerrada.
    expect(antesDeVerificar(sql, datos(103, cuentaN(9)))).toEqual({ ok: false, motivo: "cerrada" });
    expect(sql("SELECT grupo, n FROM campana_rechazos ORDER BY grupo")).toEqual([
      { grupo: `cuenta:${cuentaN(1)}`, n: VERIFICACIONES_TARDIAS_POR_CUENTA },
      { grupo: `cuenta:${cuentaN(2)}`, n: 1 },
    ]);
    // La ventana siguiente empieza de cero.
    expect(antesDeVerificar(sql, datos(104, cuentaN(1), TARDE_PURA + VENTANA_CAMPANA_MS))).toEqual({ ...RESERVADA, reserva: VENTANA_TARDE + 1 });
  });

  it("lo devuelto vuelve a estar: veinte fallas del proveedor no gastan las seis, se cuentan aparte, y devolver de más no baja de cero", () => {
    const sql = nuevaSala();
    anotarPersona(sql, alta(1), siempre);
    const datos = (i: number) => ({ grupo: `conexion-${i}`, ficha: `ficha-${i}`, paseVale: true, ahora: TARDE_PURA, cuenta: cuentaN(1) });
    for (let i = 0; i < 20; i++) {
      expect(antesDeVerificar(sql, datos(i))).toEqual(RESERVADA);
      devolverVerificacionTardia(sql, cuentaN(1), VENTANA_TARDE, TARDE_PURA);
    }
    expect(sql("SELECT grupo, n FROM campana_rechazos ORDER BY grupo")).toEqual([
      { grupo: `cuenta:${cuentaN(1)}`, n: 0 },
      { grupo: `fallas:${cuentaN(1)}`, n: 20 },
    ]);
    for (let i = 0; i < VERIFICACIONES_TARDIAS_POR_CUENTA; i++) expect(antesDeVerificar(sql, datos(100 + i))).toEqual(RESERVADA);
    expect(antesDeVerificar(sql, datos(200)).ok).toBe(false);
  });

  it("las fallas del proveedor tienen su tope: con treinta, la cuenta espera lo que falta de la ventana aunque le queden verificaciones", () => {
    expect(FALLAS_DEL_PROVEEDOR_POR_CUENTA).toBe(30);
    const sql = nuevaSala();
    anotarPersona(sql, alta(1), siempre);
    anotarPersona(sql, alta(2), siempre);
    const datos = (i: number, cuenta = cuentaN(1)) => ({ grupo: `conexion-${i}`, ficha: `ficha-${i}`, paseVale: true, ahora: TARDE_PURA, cuenta });
    for (let i = 0; i < FALLAS_DEL_PROVEEDOR_POR_CUENTA; i++) {
      expect(antesDeVerificar(sql, datos(i))).toEqual(RESERVADA);
      devolverVerificacionTardia(sql, cuentaN(1), VENTANA_TARDE, TARDE_PURA);
    }
    const espera = { ok: false, motivo: "rechazos", esperaS: Math.ceil((VENTANA_CAMPANA_MS - (TARDE_PURA % VENTANA_CAMPANA_MS)) / 1000) };
    expect(antesDeVerificar(sql, datos(100))).toEqual(espera);
    // Las fallas son de cada cuenta: otra de la lista sigue.
    expect(antesDeVerificar(sql, datos(101, cuentaN(2)))).toEqual(RESERVADA);
    // En la ventana siguiente vuelven a estar.
    expect(antesDeVerificar(sql, { ...datos(102), ahora: TARDE_PURA + VENTANA_CAMPANA_MS })).toEqual({ ...RESERVADA, reserva: VENTANA_TARDE + 1 });
  });

  it("la devolución es en la ventana de la reserva: si esa ventana ya pasó, no toca la nueva ni cuenta una falla", () => {
    const sql = nuevaSala();
    anotarPersona(sql, alta(1), siempre);
    const datos = (i: number, ahora: number) => ({ grupo: `conexion-${i}`, ficha: `ficha-${i}`, paseVale: true, ahora, cuenta: cuentaN(1) });
    // Una reserva en la ventana de la prueba, que vuelve recién en la siguiente, donde ya hay otra reserva de otro pedido.
    expect(antesDeVerificar(sql, datos(1, TARDE_PURA))).toEqual(RESERVADA);
    const siguiente = TARDE_PURA + VENTANA_CAMPANA_MS;
    expect(antesDeVerificar(sql, datos(2, siguiente))).toEqual({ ...RESERVADA, reserva: VENTANA_TARDE + 1 });
    devolverVerificacionTardia(sql, cuentaN(1), VENTANA_TARDE, siguiente);
    expect(sql("SELECT grupo, ventana, n FROM campana_rechazos ORDER BY grupo")).toEqual([
      { grupo: `cuenta:${cuentaN(1)}`, ventana: VENTANA_TARDE + 1, n: 1 },
    ]);
    // Una ventana que no es un número entero no toca nada.
    devolverVerificacionTardia(sql, cuentaN(1), Number.NaN, siguiente);
    expect(sql("SELECT n FROM campana_rechazos")).toEqual([{ n: 1 }]);
  });

  it("el tope de cada cuenta es solo de las campañas de cuentas, y antes de la hora no cuenta nada", () => {
    const personas = nuevaSala(true);
    for (let i = 0; i < VERIFICACIONES_TARDIAS_POR_CUENTA + 10; i++) {
      expect(antesDeVerificar(personas, { grupo: `conexion-${i}`, ficha: `ficha-${i}`, paseVale: true, ahora: TARDE_PURA })).toEqual({ ok: true, tarde: true });
    }
    expect(filas(personas, "campana_rechazos")).toEqual([]);
    const cuentas = nuevaSala();
    anotarPersona(cuentas, alta(1), siempre);
    for (let i = 0; i < VERIFICACIONES_TARDIAS_POR_CUENTA + 10; i++) {
      expect(antesDeVerificar(cuentas, { grupo: `conexion-${i}`, ficha: `ficha-${i}`, paseVale: true, ahora: T0, cuenta: cuentaN(1) })).toEqual({ ok: true });
    }
    expect(filas(cuentas, "campana_rechazos")).toEqual([]);
  });

  it("con la ficha reconocida vuelve a su lugar sin llamar a nadie: cambia la llave y deja el nombre", () => {
    const sql = nuevaSala();
    anotarPersona(sql, alta(1), siempre);
    const fichas = new FichasVerificadas();
    fichas.recordar("f1", huella("persona-1"), TARDE_PURA - 1_000, TARDE_PURA + HORA);
    expect(prealtaDeCampana(sql, fichas, previa({ ficha: "f1", k: 2 }))).toEqual({ ok: true, cuenta: cuentaN(1) });
    expect(sql("SELECT d, llave FROM equipos")).toEqual([{ d: "nombre-de-antes", llave: huella("llave-1-2") }]);
  });

  it("con la ficha reconocida de quien salió da quitada, y de quien no está da cerrada", () => {
    const sql = nuevaSala();
    anotarPersona(sql, alta(1), siempre);
    expect(quitarPersona(sql, 1, "otro").ok).toBe(true);
    const fichas = new FichasVerificadas();
    fichas.recordar("f1", huella("persona-1"), TARDE_PURA - 1_000, TARDE_PURA + HORA);
    fichas.recordar("f9", huella("persona-9"), TARDE_PURA - 1_000, TARDE_PURA + HORA);
    expect(prealtaDeCampana(sql, fichas, previa({ ficha: "f1" }))).toEqual({ ok: false, motivo: "quitada" });
    expect(prealtaDeCampana(sql, fichas, previa({ ficha: "f9" }))).toEqual({ ok: false, motivo: "cerrada" });
  });

  it("sin ficha reconocida, con la cuenta de la lista, sigue a la verificación avisando que es tarde", () => {
    const sql = nuevaSala();
    anotarPersona(sql, alta(1), siempre);
    expect(prealtaDeCampana(sql, new FichasVerificadas(), previa({ cuenta: cuentaN(1) }))).toEqual({ ok: true, cuenta: null, tarde: true, reserva: VENTANA_TARDE });
    expect(prealtaDeCampana(sql, new FichasVerificadas(), previa({ cuenta: cuentaN(9) }))).toEqual({ ok: false, motivo: "cerrada" });
  });

  it("después de verificar: quien estaba vuelve, quien salió lee quitada y el resto cerrada, con un rechazo contado", () => {
    const sql = nuevaSala();
    anotarPersona(sql, alta(1), siempre);
    anotarPersona(sql, alta(2), siempre);
    expect(quitarPersona(sql, 2, "otro").ok).toBe(true);
    const fichas = new FichasVerificadas();
    const verificada = (i: number, ficha: string) => ({
      persona: huella(`persona-${i}`),
      llave: huella(`llave-${i}-5`),
      grupo: "conexion-1",
      ahora: TARDE_PURA,
      d: "nombre-nuevo",
      ficha,
      vence: TARDE_PURA + HORA,
    });
    expect(reingresoDeCampana(sql, fichas, verificada(1, "f1"))).toEqual({ ok: true, cuenta: cuentaN(1) });
    expect(sql("SELECT d FROM equipos")).toEqual([{ d: "nombre-de-antes" }]);
    expect(reingresoDeCampana(sql, fichas, verificada(2, "f2"))).toEqual({ ok: false, motivo: "quitada" });
    expect(filas(sql, "campana_rechazos")).toEqual([]);
    expect(reingresoDeCampana(sql, fichas, verificada(9, "f9"))).toEqual({ ok: false, motivo: "cerrada" });
    expect(sql("SELECT n FROM campana_rechazos")).toEqual([{ n: 1 }]);
    expect(sql("SELECT n FROM campana_rechazos_ficha WHERE ficha = 'f9'")).toEqual([{ n: 1 }]);
    // Las tres quedan recordadas: repetir el alta con esa sesión se contesta sin llamar al proveedor.
    expect(fichas.personaDe("f9", TARDE_PURA + 1)).toBe(huella("persona-9"));
    expect(sql("SELECT COUNT(*) AS c FROM equipos")).toEqual([{ c: 1 }]);
  });

  it("después de verificar, antes de la hora o con la fase cerrada a mano, sigue el alta de siempre", () => {
    const sql = nuevaSala();
    const datos = { persona: huella("persona-9"), llave: huella("llave-9-1"), grupo: "conexion-1", ficha: "f9", vence: T0 + 2 * HORA };
    expect(reingresoDeCampana(sql, new FichasVerificadas(), { ...datos, ahora: T0 })).toBeNull();
    sql("UPDATE sala SET v = 'cerrada' WHERE k = 'fase'");
    expect(reingresoDeCampana(sql, new FichasVerificadas(), { ...datos, ahora: TARDE_PURA })).toBeNull();
    expect(filas(sql, "campana_rechazos")).toEqual([]);
  });

  it("en una campaña de personas, quien no está recibe cerrada sin contar un rechazo: no costó ninguna llamada", () => {
    const sql = nuevaSala(true);
    const r = reingresoDeCampana(sql, new FichasVerificadas(), {
      persona: huella("persona-9"),
      llave: huella("llave-9-1"),
      grupo: "conexion-1",
      ahora: TARDE_PURA,
      ficha: "f9",
      vence: TARDE_PURA + HORA,
    });
    expect(r).toEqual({ ok: false, motivo: "cerrada" });
    expect(filas(sql, "campana_rechazos")).toEqual([]);
    expect(filas(sql, "campana_rechazos_ficha")).toEqual([]);
  });

  it("el reingreso con la fase abierta y pasada la hora cambia la llave y deja el nombre", () => {
    const sql = nuevaSala();
    anotarPersona(sql, alta(1), siempre);
    const r = siYaEsta(sql, { persona: huella("persona-1"), llave: huella("llave-1-2"), grupo: "conexion-1", ahora: TARDE_PURA, d: "nombre-nuevo" });
    expect(r).toEqual({ ok: true, cuenta: cuentaN(1) });
    expect(sql("SELECT d, llave FROM equipos")).toEqual([{ d: "nombre-de-antes", llave: huella("llave-1-2") }]);
  });
});
