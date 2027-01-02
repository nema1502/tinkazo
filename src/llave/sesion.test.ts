// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { aBase64url, type RespuestaEstado } from "./contrato-portero";
import { claveDe, type AlmacenLocal } from "./estado";
import type { ClientePortero, RespuestaDelPortero } from "./portero-llave";
import { MARGEN_DE_LA_SESION_MS, cierreDeAhora, estadoConSesion, guardarSesion, olvidarSesion, olvidarSesiones, recordarSesion, sesionGuardada } from "./sesion";

/**
 * La sesión del portero vive solo en el almacén de la pestaña, por red, con su vencimiento y la cuenta de Google que la
 * abrió. Nunca en `localStorage`.
 */

const T0 = 1_800_000_000_000;
const HORA = 3_600_000;
const sesionDe = (n: string): string => `tk1.${aBase64url(new TextEncoder().encode(`{"v":1,"n":"${n}"}`))}.${"m".repeat(43)}`;
const SESION = sesionDe("a");
const OTRA = sesionDe("b");
const SUJETO_ANA = "a".repeat(64);
const SUJETO_BRUNO = "b".repeat(64);

function almacen(): AlmacenLocal & { datos: Map<string, string> } {
  const datos = new Map<string, string>();
  return { datos, getItem: (k) => datos.get(k) ?? null, setItem: (k, v) => void datos.set(k, v), removeItem: (k) => void datos.delete(k) };
}

beforeEach(() => {
  sessionStorage.clear();
  localStorage.clear();
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("dónde vive la sesión", () => {
  it("sin almacén dicho, en el de la pestaña y nunca en localStorage", () => {
    const escrituras: Array<{ local: boolean; clave: string }> = [];
    const original = Storage.prototype.setItem;
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(function (this: Storage, clave: string, valor: string) {
      escrituras.push({ local: this === localStorage, clave });
      original.call(this, clave, valor);
    });
    expect(guardarSesion("mainnet", { sesion: SESION, vence: T0 + 12 * HORA }, SUJETO_ANA, cierreDeAhora())).toBe(true);
    expect(recordarSesion("testnet", { sesion: OTRA, vence: T0 + HORA }, SUJETO_ANA, cierreDeAhora())).toBe(true);
    expect(escrituras.length).toBeGreaterThan(0);
    expect(escrituras.filter((e) => e.local)).toEqual([]);
    expect(localStorage.length).toBe(0);
    expect(JSON.parse(sessionStorage.getItem(claveDe("mainnet", "sesion")) ?? "null")).toEqual({ sesion: SESION, vence: T0 + 12 * HORA, sujeto: SUJETO_ANA });
    expect(sesionGuardada("mainnet", T0)).toEqual({ sesion: SESION, vence: T0 + 12 * HORA, sujeto: SUJETO_ANA });
  });

  it("el archivo no nombra localStorage en el código", () => {
    const codigo = readFileSync("src/llave/sesion.ts", "utf8").replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|\s)\/\/.*$/gm, "$1");
    expect(codigo).not.toMatch(/localStorage/);
  });

  it("una sesión guardada en localStorage por otro lado no se lee", () => {
    localStorage.setItem(claveDe("mainnet", "sesion"), JSON.stringify({ sesion: SESION, vence: T0 + HORA, sujeto: null }));
    expect(sesionGuardada("mainnet", T0)).toBeNull();
  });
});

describe("guardar y leer", () => {
  it("una por red: la de una red no pisa ni se lee en la otra", () => {
    const a = almacen();
    guardarSesion("mainnet", { sesion: SESION, vence: T0 + HORA }, SUJETO_ANA, cierreDeAhora(), a);
    expect(sesionGuardada("testnet", T0, undefined, a)).toBeNull();
    guardarSesion("testnet", { sesion: OTRA, vence: T0 + HORA }, SUJETO_BRUNO, cierreDeAhora(), a);
    expect(sesionGuardada("mainnet", T0, undefined, a)?.sesion).toBe(SESION);
    expect(sesionGuardada("testnet", T0, undefined, a)?.sesion).toBe(OTRA);
  });

  it("la nueva reemplaza a la anterior", () => {
    const a = almacen();
    guardarSesion("mainnet", { sesion: SESION, vence: T0 + HORA }, SUJETO_ANA, cierreDeAhora(), a);
    guardarSesion("mainnet", { sesion: OTRA, vence: T0 + 2 * HORA }, SUJETO_ANA, cierreDeAhora(), a);
    expect(sesionGuardada("mainnet", T0, undefined, a)).toEqual({ sesion: OTRA, vence: T0 + 2 * HORA, sujeto: SUJETO_ANA });
  });

  it("lo que no tiene la forma no se guarda", () => {
    const a = almacen();
    for (const mala of ["", "tk2.a.b", "Bearer tk1.a.b", `${SESION}x`, "eyJ.a.b"]) expect(guardarSesion("mainnet", { sesion: mala, vence: T0 + HORA }, null, cierreDeAhora(), a), mala).toBe(false);
    for (const vence of [-1, 1.5, Number.NaN, Number.POSITIVE_INFINITY]) expect(guardarSesion("mainnet", { sesion: SESION, vence }, null, cierreDeAhora(), a), String(vence)).toBe(false);
    expect(guardarSesion("mainnet", { sesion: SESION, vence: T0 + HORA }, "no-es-un-resumen", cierreDeAhora(), a)).toBe(false);
    expect(a.datos.size).toBe(0);
  });

  it("lo escrito sin la forma se ignora y no tumba nada", () => {
    const a = almacen();
    const clave = claveDe("mainnet", "sesion");
    for (const roto of ["no es json", "[]", "null", "7", JSON.stringify({ sesion: SESION }), JSON.stringify({ sesion: SESION, vence: "mañana", sujeto: null }), JSON.stringify({ sesion: "x", vence: T0 + HORA, sujeto: null }), JSON.stringify({ sesion: SESION, vence: T0 + HORA, sujeto: 3 })]) {
      a.datos.set(clave, roto);
      expect(sesionGuardada("mainnet", T0, undefined, a), roto).toBeNull();
    }
  });

  it("recordarSesion guarda solo la que trae su vencimiento", () => {
    const a = almacen();
    expect(recordarSesion("mainnet", undefined, SUJETO_ANA, cierreDeAhora(), a)).toBe(false);
    expect(recordarSesion("mainnet", { sesion: SESION, vence: null }, SUJETO_ANA, cierreDeAhora(), a)).toBe(false);
    expect(a.datos.size).toBe(0);
    expect(recordarSesion("mainnet", { sesion: SESION, vence: T0 + HORA }, SUJETO_ANA, cierreDeAhora(), a)).toBe(true);
    expect(sesionGuardada("mainnet", T0, SUJETO_ANA, a)?.sesion).toBe(SESION);
  });

  it("con el almacén bloqueado no guarda, no lee y no lanza", () => {
    const bloqueado: AlmacenLocal = {
      getItem: () => {
        throw new Error("bloqueado");
      },
      setItem: () => {
        throw new Error("lleno");
      },
      removeItem: () => {
        throw new Error("bloqueado");
      },
    };
    expect(guardarSesion("mainnet", { sesion: SESION, vence: T0 + HORA }, null, cierreDeAhora(), bloqueado)).toBe(false);
    expect(sesionGuardada("mainnet", T0, undefined, bloqueado)).toBeNull();
    expect(() => olvidarSesion("mainnet", bloqueado)).not.toThrow();
    expect(guardarSesion("mainnet", { sesion: SESION, vence: T0 + HORA }, null, cierreDeAhora(), null)).toBe(false);
    expect(sesionGuardada("mainnet", T0, undefined, null)).toBeNull();
  });
});

describe("cuándo deja de servir", () => {
  it("vencida, o con menos de un minuto, no sirve y se borra", () => {
    const a = almacen();
    guardarSesion("mainnet", { sesion: SESION, vence: T0 + 10 * MARGEN_DE_LA_SESION_MS }, null, cierreDeAhora(), a);
    expect(sesionGuardada("mainnet", T0, undefined, a)).not.toBeNull();
    expect(sesionGuardada("mainnet", T0 + 9 * MARGEN_DE_LA_SESION_MS - 1, undefined, a)).not.toBeNull();
    expect(sesionGuardada("mainnet", T0 + 9 * MARGEN_DE_LA_SESION_MS, undefined, a)).toBeNull();
    expect(a.datos.has(claveDe("mainnet", "sesion"))).toBe(false);
  });

  it("de otra cuenta de Google, o sin saber de cuál, no sirve a quien pregunta con la suya y se borra", () => {
    const a = almacen();
    guardarSesion("mainnet", { sesion: SESION, vence: T0 + HORA }, SUJETO_ANA, cierreDeAhora(), a);
    expect(sesionGuardada("mainnet", T0, SUJETO_ANA, a)?.sesion).toBe(SESION);
    expect(sesionGuardada("mainnet", T0, SUJETO_BRUNO, a)).toBeNull();
    expect(sesionGuardada("mainnet", T0, undefined, a)).toBeNull();
    guardarSesion("mainnet", { sesion: SESION, vence: T0 + HORA }, null, cierreDeAhora(), a);
    expect(sesionGuardada("mainnet", T0, SUJETO_ANA, a)).toBeNull();
    guardarSesion("mainnet", { sesion: SESION, vence: T0 + HORA }, SUJETO_ANA, cierreDeAhora(), a);
    expect(sesionGuardada("mainnet", T0, null, a)).toBeNull();
  });

  it("lo que empezó antes de cerrar la sesión del sitio no se guarda al llegar, y lo que empieza después sí", () => {
    const a = almacen();
    const desde = cierreDeAhora();
    olvidarSesiones(a);
    expect(cierreDeAhora()).toBe(desde + 1);
    expect(guardarSesion("mainnet", { sesion: SESION, vence: T0 + HORA }, null, desde, a)).toBe(false);
    expect(recordarSesion("mainnet", { sesion: SESION, vence: T0 + HORA }, null, desde, a)).toBe(false);
    expect(a.datos.size).toBe(0);
    expect(guardarSesion("mainnet", { sesion: SESION, vence: T0 + HORA }, null, cierreDeAhora(), a)).toBe(true);
    // Olvidar la de una red (vencida o rechazada) no es cerrar la sesión del sitio: no corta lo que está en camino.
    const otra = cierreDeAhora();
    olvidarSesion("mainnet", a);
    expect(guardarSesion("mainnet", { sesion: OTRA, vence: T0 + HORA }, null, otra, a)).toBe(true);
  });

  it("olvidarSesiones borra las dos redes", () => {
    const a = almacen();
    guardarSesion("mainnet", { sesion: SESION, vence: T0 + HORA }, null, cierreDeAhora(), a);
    guardarSesion("testnet", { sesion: OTRA, vence: T0 + HORA }, null, cierreDeAhora(), a);
    olvidarSesiones(a);
    expect(a.datos.size).toBe(0);
  });
});

describe("el estado con la sesión guardada", () => {
  const ESTADO: RespuestaEstado = {
    llaves: [],
    sorteos: { quedan: 3, venceProximo: null },
    cupoMes: { sellos: 0, max: 20, liberaEn: T0 },
    regalo: { estado: "dado" },
    topes: { activas: 0, maxActivas: 4, puedeCrear: true, proximaEn: null },
  };
  const fila = { estado: 401, reintentable: false, pudoSalir: false, salida: "entrar" } as const;
  function cliente(respuestas: Array<RespuestaDelPortero<"estado">>, alPedir?: () => void) {
    const pedidas: string[] = [];
    const c: Pick<ClientePortero, "estado"> = {
      estado: async (sesion) => {
        pedidas.push(sesion);
        alPedir?.();
        return respuestas.shift() ?? { tipo: "sin-respuesta", detalle: "corte" };
      },
    };
    return { c, pedidas };
  }

  it("sin sesión, o vencida, pide entrar sin preguntar nada", async () => {
    const a = almacen();
    const { c, pedidas } = cliente([]);
    expect(await estadoConSesion(c, "mainnet", T0, undefined, a)).toEqual({ tipo: "entrar" });
    guardarSesion("mainnet", { sesion: SESION, vence: T0 }, null, cierreDeAhora(), a);
    expect(await estadoConSesion(c, "mainnet", T0, undefined, a)).toEqual({ tipo: "entrar" });
    expect(pedidas).toEqual([]);
  });

  it("con sesión, el estado y la sesión con que se pidió", async () => {
    const a = almacen();
    guardarSesion("mainnet", { sesion: SESION, vence: T0 + HORA }, SUJETO_ANA, cierreDeAhora(), a);
    const { c, pedidas } = cliente([{ tipo: "ok", estado: 200, cuerpo: ESTADO }]);
    expect(await estadoConSesion(c, "mainnet", T0, SUJETO_ANA, a)).toEqual({ tipo: "estado", estado: ESTADO, sesion: { sesion: SESION, vence: T0 + HORA, sujeto: SUJETO_ANA } });
    expect(pedidas).toEqual([SESION]);
  });

  it("si el portero dice que venció o se cortó, la olvida y pide entrar", async () => {
    for (const razon of ["vencida", "cortada", "forma"]) {
      const a = almacen();
      guardarSesion("mainnet", { sesion: SESION, vence: T0 + HORA }, null, cierreDeAhora(), a);
      const { c } = cliente([{ tipo: "error", estado: 401, motivo: "sesion", cuerpo: { motivo: "sesion", razon }, fila, pudoSalir: false }]);
      expect(await estadoConSesion(c, "mainnet", T0, undefined, a), razon).toEqual({ tipo: "entrar", ...(razon === "cortada" ? { cortada: T0 + HORA } : {}) });
      expect(a.datos.has(claveDe("mainnet", "sesion")), razon).toBe(false);
    }
  });

  it("si mientras preguntaba se guardó otra, no la borra", async () => {
    const a = almacen();
    guardarSesion("mainnet", { sesion: SESION, vence: T0 + HORA }, null, cierreDeAhora(), a);
    const { c } = cliente([{ tipo: "error", estado: 401, motivo: "sesion", cuerpo: { motivo: "sesion", razon: "vencida" }, fila, pudoSalir: false }], () =>
      guardarSesion("mainnet", { sesion: OTRA, vence: T0 + 2 * HORA }, null, cierreDeAhora(), a),
    );
    expect(await estadoConSesion(c, "mainnet", T0, undefined, a)).toEqual({ tipo: "entrar" });
    expect(sesionGuardada("mainnet", T0, undefined, a)?.sesion).toBe(OTRA);
  });

  it("sin respuesta, la sesión queda como estaba", async () => {
    const a = almacen();
    guardarSesion("mainnet", { sesion: SESION, vence: T0 + HORA }, null, cierreDeAhora(), a);
    const { c } = cliente([{ tipo: "sin-respuesta", detalle: "corte" }]);
    expect(await estadoConSesion(c, "mainnet", T0, undefined, a)).toEqual({ tipo: "sin-respuesta" });
    expect(sesionGuardada("mainnet", T0, undefined, a)?.sesion).toBe(SESION);
  });
});
