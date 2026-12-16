import { afterEach, describe, expect, it, vi } from "vitest";
import { aBase64url } from "./contrato-portero";
import { claveDe, type AlmacenLocal } from "./estado";
import { crearClientePortero } from "./portero-llave";
import { avisoDelRegalo, pedirElRegalo, regaloParaPedir } from "./regalo";
import { cierreDeAhora, guardarSesion } from "./sesion";

/**
 * Pedir los sorteos gratis con la llave: una sola acción que contesta lo mismo que Recibirlos de la cuenta de Google, y que nunca
 * mira el reloj del aparato para saber si están para pedir.
 */

const T = 1_800_000_000_000;
const SESION = `tk1.${aBase64url(new TextEncoder().encode('{"v":1}'))}.${"m".repeat(43)}`;
const ANA = "GBZQHWXF4I4ERXBLLHLQOENNXIJMHDGIYMFDYZVNX5KZM4OXTY4BDSQY";

function almacen(): AlmacenLocal & { datos: Map<string, string> } {
  const datos = new Map<string, string>();
  return { datos, getItem: (k) => datos.get(k) ?? null, setItem: (k, v) => void datos.set(k, v), removeItem: (k) => void datos.delete(k) };
}

/** Un portero que contesta `regalo` con lo que se le dice, y en el estado, cuántos quedan. */
function montar(regalo: { estado: number; cuerpo: unknown } | "corte", o: { quedan?: number; estadoCaido?: boolean; sinSesion?: boolean; ahora?: number } = {}) {
  const pedidos: string[] = [];
  const fetch = (async (url: RequestInfo | URL) => {
    const ruta = new URL(String(url)).pathname.split("/").at(-1) as string;
    pedidos.push(ruta);
    if (ruta === "regalo") {
      if (regalo === "corte") throw new TypeError("fetch failed");
      return new Response(JSON.stringify(regalo.cuerpo), { status: regalo.estado });
    }
    if (o.estadoCaido) throw new TypeError("fetch failed");
    const cuerpo = { llaves: [], sorteos: { quedan: o.quedan ?? 0, venceProximo: null }, cupoMes: { sellos: 0, max: 20, liberaEn: T }, regalo: { estado: "dado" }, topes: { activas: 0, maxActivas: 4, puedeCrear: true, proximaEn: null } };
    return new Response(JSON.stringify(cuerpo), { status: 200 });
  }) as typeof globalThis.fetch;
  const pestana = almacen();
  if (!o.sinSesion) guardarSesion("mainnet", { sesion: SESION, vence: T + 43_200_000 }, null, cierreDeAhora(), pestana, ANA);
  const pedir = () => pedirElRegalo({ cliente: crearClientePortero({ base: "http://127.0.0.1:8793", fetch }), red: "mainnet", ahora: () => o.ahora ?? T, pestana, persona: ANA });
  return { pedir, pedidos, pestana };
}

afterEach(() => vi.unstubAllEnvs());

describe("pedir los sorteos gratis con la llave", () => {
  it("llegaron: dado, con cuántos, en un solo pedido", async () => {
    const m = montar({ estado: 200, cuerpo: { dado: true, sorteos: 5, vence: T + 1 } });
    expect(await m.pedir()).toEqual({ recibo: "dado", sumados: 5 });
    expect(m.pedidos).toEqual(["regalo"]);
  });

  it.each([
    ["ya los recibió", { estado: 200, cuerpo: { dado: false, motivo: "ya" } }, "ya"],
    ["cerrado", { estado: 200, cuerpo: { dado: false, motivo: "cerrado" } }, "lleno"],
    ["el tope del mes", { estado: 429, cuerpo: { motivo: "freno", que: "mes" } }, "lleno"],
    ["el freno de la hora", { estado: 429, cuerpo: { motivo: "freno", que: "hora" } }, "lleno"],
  ] as const)("%s: %j es %s, y con sorteos en la cuenta lo dice aparte", async (_nombre, r, recibo) => {
    expect(await montar(r).pedir()).toEqual({ recibo, sumados: 0 });
    expect(await montar(r, { quedan: 2 }).pedir()).toEqual({ recibo: `${recibo}-con-sorteos`, sumados: 0 });
    // Si no se pudo saber cuántos quedan, no se promete que puede sellar.
    expect(await montar(r, { estadoCaido: true }).pedir()).toEqual({ recibo, sumados: 0 });
  });

  it("los recibió con otra cuenta (otro camino): no es un ahora no hay, y lo dice aparte", async () => {
    const r = { estado: 200, cuerpo: { dado: false, motivo: "otro-camino" } } as const;
    expect(await montar(r).pedir()).toEqual({ recibo: "lleno", sumados: 0, otroCamino: true });
    expect(await montar(r, { quedan: 2 }).pedir()).toEqual({ recibo: "lleno-con-sorteos", sumados: 0, otroCamino: true });
  });

  it("sin red, con el servicio caído o con una respuesta que no se entiende: error, y la sesión queda", async () => {
    for (const r of ["corte", { estado: 500, cuerpo: { motivo: "interno" } }, { estado: 200, cuerpo: { dado: "si" } }] as const) {
      const m = montar(r);
      expect(await m.pedir()).toEqual({ recibo: "error", sumados: 0 });
      expect(m.pestana.datos.has(claveDe("mainnet", "sesion"))).toBe(true);
    }
  });

  it("sin sesión no pide nada, y una que el servicio ya no acepta se olvida", async () => {
    const sin = montar({ estado: 200, cuerpo: { dado: true, sorteos: 5, vence: T } }, { sinSesion: true });
    expect(await sin.pedir()).toEqual({ recibo: "error", sumados: 0 });
    expect(sin.pedidos).toEqual([]);
    const cortada = montar({ estado: 401, cuerpo: { motivo: "sesion", razon: "cortada" } });
    expect(await cortada.pedir()).toEqual({ recibo: "error", sumados: 0 });
    expect(cortada.pestana.datos.has(claveDe("mainnet", "sesion"))).toBe(false);
  });
});

describe("lo que se le dice si no llegaron", () => {
  it("cada respuesta con su aviso, y el de ya recibidos habla del mes solo con el gratis por mes en el sitio", () => {
    expect(avisoDelRegalo({ recibo: "dado", sumados: 5 })).toBeNull();
    expect(avisoDelRegalo({ recibo: "error", sumados: 0 })).toBe("error");
    expect(avisoDelRegalo({ recibo: "lleno", sumados: 0 })).toBe("lleno");
    expect(avisoDelRegalo({ recibo: "lleno-con-sorteos", sumados: 0 })).toBe("lleno");
    expect(avisoDelRegalo({ recibo: "lleno", sumados: 0, otroCamino: true })).toBe("otro");
    expect(avisoDelRegalo({ recibo: "ya", sumados: 0 })).toBe("ya-uno");
    expect(avisoDelRegalo({ recibo: "ya-con-sorteos", sumados: 0 })).toBe("ya-uno");
    vi.stubEnv("VITE_GRATIS_MES", "1");
    vi.stubEnv("VITE_GRATIS_MES_SORTEOS", "5");
    expect(avisoDelRegalo({ recibo: "ya", sumados: 0 })).toBe("ya");
    // Con el gratis por mes, el de otra cuenta dice que los de cada mes se piden por esa cuenta.
    expect(avisoDelRegalo({ recibo: "lleno", sumados: 0, otroCamino: true })).toBe("otro-mes");
    expect(avisoDelRegalo({ recibo: "lleno-con-sorteos", sumados: 0, otroCamino: true })).toBe("otro-mes");
  });
});

describe("si están para pedir", () => {
  const prender = () => {
    vi.stubEnv("VITE_GRATIS_MES", "1");
    vi.stubEnv("VITE_GRATIS_MES_SORTEOS", "5");
  };

  it("los primeros, siempre; los de un mes siguiente, solo con el gratis por mes en el sitio", () => {
    expect(regaloParaPedir({ regalo: { estado: "disponible" } })).toBe(true);
    expect(regaloParaPedir({ regalo: { estado: "disponible", renovacion: true } })).toBe(false);
    prender();
    expect(regaloParaPedir({ regalo: { estado: "disponible", renovacion: true } })).toBe(true);
    for (const estado of ["dado", "otro-camino", "freno", "cerrado"] as const) expect(regaloParaPedir({ regalo: { estado, renovacion: true } }), estado).toBe(false);
  });

  it("lo dice el servicio y no el reloj del aparato: con la hora en otro mes no cambia nada", () => {
    prender();
    vi.useFakeTimers({ toFake: ["Date"] });
    try {
      for (const hora of ["2026-12-31T03:59:59.999Z", "2027-01-01T04:00:00.000Z", "2027-03-15T12:00:00.000Z"]) {
        vi.setSystemTime(Date.parse(hora));
        expect(regaloParaPedir({ regalo: { estado: "disponible", renovacion: true } }), hora).toBe(true);
        expect(regaloParaPedir({ regalo: { estado: "dado" } }), hora).toBe(false);
      }
    } finally {
      vi.useRealTimers();
    }
  });
});
