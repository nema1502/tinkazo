import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * El 3D ya bajado (`registro.ts`): queda anotado en el navegador por juego y por versión del sitio, así el wifi lento de un
 * evento no deja el show en 2D cuando el juego ya está en el aparato. Cada `pagina()` es una página nueva: el registro se
 * vuelve a cargar y solo queda lo que se guardó en el navegador.
 */
const guardado = new Map<string, string>();
let version = "abc1234";

async function pagina() {
  vi.resetModules();
  vi.stubGlobal("localStorage", {
    getItem: (k: string) => guardado.get(k) ?? null,
    setItem: (k: string, v: string) => void guardado.set(k, v),
  });
  vi.stubGlobal("document", {
    querySelector: (sel: string) => (sel === 'meta[name="version"]' ? { content: `${version} index` } : null),
  });
  return import("./registro");
}

/** Una carga a mano: la prueba decide cuándo termina de bajar y si baja bien. */
function cargaAMano() {
  let terminar: (ok: boolean) => void = () => undefined;
  let llamadas = 0;
  const carga = (): Promise<object> => {
    llamadas++;
    return new Promise((ok, mal) => {
      terminar = (bien) => (bien ? ok({}) : mal(new Error("se cortó")));
    });
  };
  return { carga, terminar: (bien = true) => terminar(bien), llamadas: () => llamadas };
}

beforeEach(() => {
  guardado.clear();
  version = "abc1234";
});
afterEach(() => vi.unstubAllGlobals());

describe("el 3D ya bajado queda anotado en el navegador", () => {
  it("lo que bajó en una página lo sabe la siguiente, sin volver a bajarlo", async () => {
    const antes = await pagina();
    expect(antes.bajado3D("trompo")).toBe(false);
    antes.marcarBajado3D("trompo");
    expect(antes.bajado3D("trompo")).toBe(true);
    const despues = await pagina();
    expect(despues.bajado3D("trompo")).toBe(true);
    expect(despues.bajado3D("sapo")).toBe(false);
  });

  it("una publicación nueva del sitio empieza de cero: sus archivos son otros", async () => {
    (await pagina()).marcarBajado3D("trompo");
    version = "def5678";
    const nueva = await pagina();
    expect(nueva.bajado3D("trompo")).toBe(false);
    nueva.marcarBajado3D("sapo");
    const otra = await pagina();
    expect(otra.bajado3D("sapo")).toBe(true);
    expect(otra.bajado3D("trompo")).toBe(false);
  });

  it("lo guardado que no se entiende no cuenta, y sin almacenamiento no falla", async () => {
    guardado.set("tinkazo.bajado3d", "{roto");
    const r = await pagina();
    expect(r.bajado3D("trompo")).toBe(false);
    vi.stubGlobal("localStorage", {
      getItem: () => { throw new Error("sin permiso"); },
      setItem: () => { throw new Error("lleno"); },
    });
    expect(() => r.marcarBajado3D("trompo")).not.toThrow();
    // En esta página igual se sabe.
    expect(r.bajado3D("trompo")).toBe(true);
  });

  it("precargar3D lo anota al terminar de bajar, no antes, y si no baja no lo anota", async () => {
    const r = await pagina();
    const bien = cargaAMano();
    const espera = r.precargar3D("trompo", { "./trompo-3d.ts": bien.carga });
    expect(r.bajado3D("trompo")).toBe(false);
    bien.terminar();
    await espera;
    expect(r.bajado3D("trompo")).toBe(true);
    const mal = cargaAMano();
    const cortada = r.precargar3D("sapo", { "./sapo-3d.ts": mal.carga });
    mal.terminar(false);
    await expect(cortada).resolves.toBeUndefined();
    expect(r.bajado3D("sapo")).toBe(false);
  });

  it("sin la versión publicada del sitio (un armado local), no se anota en el navegador: vale solo en la página", async () => {
    version = "local";
    const r = await pagina();
    r.marcarBajado3D("trompo");
    expect(r.bajado3D("trompo")).toBe(true);
    expect(guardado.has("tinkazo.bajado3d")).toBe(false);
    // Y lo que hubiera quedado anotado como local de antes, tampoco cuenta.
    guardado.set("tinkazo.bajado3d", JSON.stringify({ v: "local", j: ["sapo"] }));
    const otra = await pagina();
    expect(otra.bajado3D("trompo")).toBe(false);
    expect(otra.bajado3D("sapo")).toBe(false);
  });

  it("lanzador3D también lo anota cuando baja", async () => {
    const r = await pagina();
    const lanzador = await r.lanzador3D("pinata", { "./pinata-3d.ts": async () => ({}) });
    expect(lanzador).toBeNull();
    expect(r.bajado3D("pinata")).toBe(true);
  });
});

describe("con la conexión lenta, el show no espera de más al 3D", () => {
  afterEach(() => vi.useRealTimers());

  it("con tope, si el 3D no llega a tiempo sigue el 2D (null), sin fallar; cuando llega igual queda anotado para el que sigue", async () => {
    vi.useFakeTimers();
    const r = await pagina();
    const c = cargaAMano();
    const lanzado = r.lanzador3D("trompo", { "./trompo-3d.ts": c.carga }, 3000);
    await vi.advanceTimersByTimeAsync(2999);
    let listo = false;
    void lanzado.then(() => (listo = true));
    await vi.advanceTimersByTimeAsync(0);
    expect(listo).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    await expect(lanzado).resolves.toBeNull();
    expect(r.bajado3D("trompo")).toBe(false);
    c.terminar();
    await vi.advanceTimersByTimeAsync(0);
    expect(r.bajado3D("trompo")).toBe(true);
  });

  it("con tope, lo que llega a tiempo se usa", async () => {
    vi.useFakeTimers();
    const r = await pagina();
    const lanzador = async (): Promise<void> => undefined;
    const lanzado = r.lanzador3D("sapo", { "./sapo-3d.ts": async () => ({ lanzador3D: async () => lanzador }) }, 3000);
    await expect(lanzado).resolves.toBe(lanzador);
  });

  it("conTope: sin tope espera lo que haga falta; con tope devuelve lo de reemplazo y no deja el reloj armado", async () => {
    vi.useFakeTimers();
    const r = await pagina();
    await expect(r.conTope(Promise.resolve(7), null, 0)).resolves.toBe(7);
    const nunca = new Promise<number>(() => undefined);
    const vence = r.conTope(nunca, 500, -1);
    await vi.advanceTimersByTimeAsync(500);
    await expect(vence).resolves.toBe(-1);
    await expect(r.conTope(Promise.resolve(3), 500, -1)).resolves.toBe(3);
    expect(vi.getTimerCount()).toBe(0);
  });
});

describe("con la conexión lenta, el 3D se baja cuando la página está quieta", () => {
  it("la página quieta tiene un plazo: si nunca se aquieta, la bajada arranca igual a los tres segundos", async () => {
    const r = await pagina();
    let opciones: { timeout?: number } | undefined;
    vi.stubGlobal("requestIdleCallback", (fn: () => void, o?: { timeout?: number }) => {
      opciones = o;
      fn();
      return 1;
    });
    await expect(r.bajarEnReposo("trompo", async () => ({}))).resolves.toBe(true);
    expect(opciones).toEqual({ timeout: 3000 });
  });

  it("donde no hay requestIdleCallback (Safari), arranca a los tres segundos, el mismo plazo", async () => {
    const r = await pagina();
    vi.stubGlobal("requestIdleCallback", undefined);
    vi.useFakeTimers();
    try {
      const c = cargaAMano();
      const bajada = r.bajarEnReposo("trompo", c.carga);
      await vi.advanceTimersByTimeAsync(2999);
      expect(c.llamadas()).toBe(0);
      await vi.advanceTimersByTimeAsync(1);
      expect(c.llamadas()).toBe(1);
      c.terminar();
      await expect(bajada).resolves.toBe(true);
    } finally {
      vi.useRealTimers();
    }
  });

  it("espera a que la página esté quieta, baja una sola vez aunque se pida dos y lo anota al terminar", async () => {
    const r = await pagina();
    const pendientes: Array<() => void> = [];
    const reposo = (fn: () => void): void => void pendientes.push(fn);
    const c = cargaAMano();
    const primera = r.bajarEnReposo("trompo", c.carga, reposo);
    const segunda = r.bajarEnReposo("trompo", c.carga, reposo);
    expect(c.llamadas()).toBe(0);
    expect(pendientes).toHaveLength(1);
    pendientes[0]!();
    expect(c.llamadas()).toBe(1);
    expect(r.bajado3D("trompo")).toBe(false);
    c.terminar();
    await expect(primera).resolves.toBe(true);
    await expect(segunda).resolves.toBe(true);
    expect(r.bajado3D("trompo")).toBe(true);
    // Ya bajado, no vuelve a pedirlo.
    await expect(r.bajarEnReposo("trompo", c.carga, reposo)).resolves.toBe(true);
    expect(pendientes).toHaveLength(1);
  });

  it("si no baja, no queda anotado y se puede volver a probar", async () => {
    const r = await pagina();
    const c = cargaAMano();
    const ahora = (fn: () => void): void => fn();
    const intento = r.bajarEnReposo("sapo", c.carga, ahora);
    c.terminar(false);
    await expect(intento).resolves.toBe(false);
    expect(r.bajado3D("sapo")).toBe(false);
    const otro = r.bajarEnReposo("sapo", c.carga, ahora);
    c.terminar();
    await expect(otro).resolves.toBe(true);
    expect(c.llamadas()).toBe(2);
  });

  it("un juego sin versión en 3D no baja nada", async () => {
    const r = await pagina();
    await expect(r.bajarEnReposo("ruleta-que-no-existe", undefined, (fn) => fn())).resolves.toBe(false);
  });
});

describe("un nombre de juego que no está en la lista va al camino de siempre, el 2D", () => {
  const RAROS = ["__proto__", "constructor", "toString", "hasOwnProperty", "valueOf", ""];

  it("con los módulos de verdad, un nombre raro no tiene 3D, no baja nada y no falla", async () => {
    const r = await pagina();
    for (const n of RAROS) {
      expect(r.tiene3D(n), n).toBe(false);
      await expect(r.lanzador3D(n), n).resolves.toBeNull();
      await expect(r.precargar3D(n), n).resolves.toBeUndefined();
      await expect(r.bajarEnReposo(n, undefined, (fn) => fn()), n).resolves.toBe(false);
      expect(r.bajado3D(n), n).toBe(false);
    }
  });

  it("solo cuenta lo que la lista tiene como propio: lo heredado no se llama", async () => {
    const r = await pagina();
    const llamada = vi.fn(async () => ({ lanzador3D: async () => ({}) as never }));
    const heredados = Object.create({ "./trompo-3d.ts": llamada }) as Record<string, () => Promise<object>>;
    await expect(r.lanzador3D("trompo", heredados)).resolves.toBeNull();
    await expect(r.precargar3D("trompo", heredados)).resolves.toBeUndefined();
    expect(llamada).not.toHaveBeenCalled();
    expect(r.bajado3D("trompo")).toBe(false);
  });

  it("si lo que está en la lista no es una función, no se llama y el show sigue en 2D sin fallar", async () => {
    const r = await pagina();
    const rota = { "./trompo-3d.ts": "no es una carga" } as unknown as Record<string, () => Promise<object>>;
    await expect(r.lanzador3D("trompo", rota)).resolves.toBeNull();
    await expect(r.precargar3D("trompo", rota)).resolves.toBeUndefined();
    expect(r.bajado3D("trompo")).toBe(false);
  });
});
