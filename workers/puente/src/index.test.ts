// El Worker y su objeto, sin Cloudflare: la alarma que no se pierde, las rutas, las claves y las cabeceras.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { sqlDePrueba } from "../../patrocinio/src/sqlite-prueba";
import type { EntornoDelPuente } from "./config";
import { CLAVE_LEER, CLAVE_OPERAR, T0, entornoDePrueba } from "./mundo-falso";
import { RECORDAR_MS, RESPALDO_MS, olvidar } from "./recuerdo";

vi.mock("cloudflare:workers", () => ({
  DurableObject: class {
    constructor(
      public ctx: unknown,
      public env: unknown,
    ) {}
  },
}));
const entrada = await import("./index");
const { default: trabajador, Puente } = entrada;

const registro: string[] = [];
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: T0 });
  // Ninguna red contesta: lo que hace con ellas está en las pruebas de la máquina.
  vi.stubGlobal("fetch", async () => {
    throw new TypeError("fetch failed");
  });
  registro.length = 0;
  for (const m of ["log", "error"] as const) vi.spyOn(console, m).mockImplementation((l: string) => void registro.push(l));
  olvidar();
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

function montar(cambios: Partial<EntornoDelPuente> = {}, sql = sqlDePrueba()) {
  const m = { alarma: null as number | null, puestas: [] as number[], pedidos: 0 };
  const ctx = {
    storage: {
      sql: { exec: (consulta: string, ...enlaces: unknown[]) => sql.exec(consulta, ...enlaces) },
      transactionSync: <T>(fn: () => T): T => sql.transaccion(fn),
      getAlarm: async () => m.alarma,
      setAlarm: async (ms: number) => {
        m.alarma = ms;
        m.puestas.push(ms);
      },
    },
  };
  const env = { ...entornoDePrueba(cambios) } as Record<string, unknown>;
  const objeto = new Puente(ctx as never, env as never);
  env.PUENTE_OBJETO = { idFromName: (n: string) => n, get: () => (m.pedidos++, objeto) };
  const pedir = (ruta: string, o: { metodo?: string; clave?: string; cuerpo?: string } = {}) =>
    trabajador.fetch(new Request(`https://puente.example${ruta}`, { method: o.metodo ?? "GET", headers: o.clave ? { Authorization: `Bearer ${o.clave}` } : {}, ...(o.cuerpo ? { body: o.cuerpo } : {}) }), env as never);
  return { m, env, objeto, sql, pedir, reloj: () => trabajador.scheduled({ scheduledTime: T0, cron: "" }, env as never) };
}

it("el archivo de entrada exporta solo el Worker y su objeto: con cualquier otra cosa Cloudflare no lo arranca", () => {
  expect(Object.keys(entrada).sort()).toEqual(["Puente", "default"]);
});

describe("la alarma", () => {
  it("deja puesta la siguiente antes de trabajar, y al terminar la que corresponde", async () => {
    const { m, objeto } = montar();
    await objeto.alarm();
    expect(m.puestas).toEqual([T0 + RESPALDO_MS, T0 + 60_000]);
  });

  it("si la vuelta se rompe no sale ningún error, queda la de respaldo y la hora pública no avanza", async () => {
    const { m, objeto, sql } = montar();
    sql.db.exec("DROP TABLE notas");
    await expect(objeto.alarm()).resolves.toBeUndefined();
    expect(m.alarma).toBe(T0 + RESPALDO_MS);
    expect(registro.join()).toContain("error-vuelta");
    expect((await objeto.publico()).ultimaVuelta).toBeNull();
  });

  it("el reloj la prende si se perdió o si se pasó de largo, y no la toca si está puesta", async () => {
    const { m, reloj } = montar();
    await reloj();
    expect(m.alarma).toBe(T0);
    m.alarma = T0 + 5_000;
    await reloj();
    expect(m.alarma).toBe(T0 + 5_000);
    m.alarma = T0 - RESPALDO_MS - 1;
    await reloj();
    expect(m.alarma).toBe(T0);
  });

  it("lo que pide una persona mientras la alarma trabaja no espera diez minutos", async () => {
    const { m, objeto } = montar({ PUENTE: "0" });
    const trabajando = objeto.alarm();
    await objeto.operar("pausar");
    await trabajando;
    expect(m.alarma).toBe(T0);
  });

  it("apagado y sin configurar da vueltas cada diez minutos sin romperse", async () => {
    const { m, objeto } = montar({ PUENTE: "0", PUENTE_LLAVE_ORIGEN: "" });
    await objeto.alarm();
    expect(m.alarma).toBe(T0 + 10 * 60_000);
    expect(registro).toEqual([]);
  });
});

describe("las rutas", () => {
  it("la pública contesta sin clave, se recuerda un rato y no llega al objeto cada vez", async () => {
    const { m, pedir } = montar();
    for (let i = 0; i < 5; i++) expect(await (await pedir("/")).json()).toEqual({ servicio: "puente", ultimaVuelta: null, cobrar: true });
    expect(m.pedidos).toBe(1);
    vi.setSystemTime(T0 + RECORDAR_MS);
    await pedir("/");
    expect(m.pedidos).toBe(2);
  });

  it("el estado pide la clave de leer o la de operar, y operar solo la de operar", async () => {
    const { pedir } = montar();
    for (const clave of [undefined, "x", `${CLAVE_LEER}x`, CLAVE_LEER.slice(1)]) expect((await pedir("/v1/estado", { clave })).status, String(clave)).toBe(401);
    for (const clave of [CLAVE_LEER, CLAVE_OPERAR]) expect((await pedir("/v1/estado", { clave })).status).toBe(200);
    expect((await pedir("/v1/operar/pausar", { metodo: "POST" })).status).toBe(401);
    expect((await pedir("/v1/operar/pausar", { metodo: "POST", clave: CLAVE_LEER })).status).toBe(403);
    const r = await pedir("/v1/operar/pausar", { metodo: "POST", clave: CLAVE_OPERAR });
    expect([r.status, await r.json()]).toMatchObject([200, { ok: true, dice: "en-pausa" }]);
    expect(registro).toEqual([JSON.stringify({ evento: "operar", accion: "pausar", ok: true, dice: "en-pausa" })]);
  });

  it("sin claves cargadas, cortas o iguales, nadie opera", async () => {
    for (const [cambios, clave] of [
      [{ PUENTE_CLAVE_OPERAR: "" }, ""],
      [{ PUENTE_CLAVE_OPERAR: undefined }, "undefined"],
      [{ PUENTE_CLAVE_OPERAR: "corta" }, "corta"],
      [{ PUENTE_CLAVE_OPERAR: CLAVE_LEER }, CLAVE_LEER],
    ] as const) {
      const { pedir, objeto } = montar(cambios);
      expect([401, 403]).toContain((await pedir("/v1/operar/cortar", { metodo: "POST", clave })).status);
      expect((await objeto.estado()).como).not.toBe("cortado");
    }
  });

  it("no acepta ningún dato: el cuerpo y lo que venga en la dirección no cambian nada", async () => {
    const { pedir, objeto } = montar();
    const limpio = await (await pedir("/v1/operar/pasar", { metodo: "POST", clave: CLAVE_OPERAR })).json();
    const cargado = await (await pedir("/v1/operar/pasar?destino=GABC&monto=1", { metodo: "POST", clave: CLAVE_OPERAR, cuerpo: JSON.stringify({ destino: "GABC", monto: "999", llave: "07" }) })).json();
    expect(cargado).toEqual(limpio);
    expect(JSON.stringify(await objeto.estado())).not.toContain("GABC");
    for (const ruta of ["/v1/operar", "/v1/operar/", "/v1/operar/mandar", "/v1/operar/pasar/100", "/v1/operar/toString", "/estado"]) expect((await pedir(ruta, { metodo: "POST", clave: CLAVE_OPERAR })).status, ruta).toBe(404);
  });

  it("un método que no corresponde es un 405, y toda respuesta lleva las cabeceras de seguridad, no se guarda y no se indexa", async () => {
    const { pedir, env } = montar();
    const respuestas = [await pedir("/"), await pedir("/", { metodo: "POST" }), await pedir("/v1/estado", { metodo: "POST", clave: CLAVE_OPERAR }), await pedir("/v1/operar/pasar", { clave: CLAVE_OPERAR }), await pedir("/nada"), await pedir("/v1/estado")];
    expect(respuestas.map((r) => r.status)).toEqual([200, 405, 405, 405, 404, 401]);
    env.PUENTE_OBJETO = {};
    respuestas.push(await pedir("/v1/estado", { clave: CLAVE_LEER }));
    expect(respuestas.at(-1)?.status).toBe(500);
    for (const r of respuestas) {
      expect(r.headers.get("Strict-Transport-Security")).toContain("max-age");
      expect(r.headers.get("X-Content-Type-Options")).toBe("nosniff");
      expect(r.headers.get("Content-Security-Policy")).toContain("default-src 'none'");
      expect(r.headers.get("Cache-Control")).toBe("no-store");
      expect(r.headers.get("X-Robots-Tag")).toBe("noindex");
      expect(r.headers.get("Access-Control-Allow-Origin")).toBeNull();
    }
  });

  it("lo mal escrito se anota al arrancar con el nombre de la variable y nunca con su valor", () => {
    montar({ PUENTE_LLAVE_ORIGEN: "valor-secreto-mal-pegado" });
    expect(registro).toEqual([JSON.stringify({ evento: "error-config", mal: "PUENTE_LLAVE_ORIGEN", falta: "" })]);
  });
});
