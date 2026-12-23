import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * El sitio sube sin saber qué portero tiene delante. Solo el portero que devuelve el sorteo de un sello que entró tarde
 * lo dice en `/cupo` (`devuelve: true`), y la pantalla promete esa devolución solo si lo vio. Un portero de antes no
 * manda el campo: con él, la pantalla no promete nada.
 */

const URL = "https://p.ejemplo";
const G = "GAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAWHF";
const CUPO = { prendido: true, rige: "portero", sellos: { usados: 0, max: 20, quedan: 20 }, sorteos: { usados: 0, max: 40, quedan: 40 }, liberaEn: Date.UTC(2026, 11, 1) };

const contesta = (estado: number, cuerpo: unknown) => vi.fn(async () => new Response(JSON.stringify(cuerpo), { status: estado, headers: { "Content-Type": "application/json" } }));

let p: typeof import("./patrocinador");
beforeEach(async () => {
  vi.resetModules();
  p = await import("./patrocinador");
});

describe("lo que el portero dice de la devolución", () => {
  it("antes de preguntar, no se sabe: no se promete", () => {
    expect(p.porteroDevuelveLosSellosTardios(G)).toBe(false);
  });

  it("el portero nuevo lo dice en /cupo y se recuerda", async () => {
    await p.estadoDelPatrocinio(G, { url: URL, fetch: contesta(200, { ...CUPO, devuelve: true }) });
    expect(p.porteroDevuelveLosSellosTardios(G)).toBe(true);
  });

  it("el portero de antes no manda el campo: no se promete", async () => {
    await p.estadoDelPatrocinio(G, { url: URL, fetch: contesta(200, CUPO) });
    expect(p.porteroDevuelveLosSellosTardios(G)).toBe(false);
  });

  it("si después contesta un portero sin el campo (se volvió atrás), deja de prometerse", async () => {
    await p.estadoDelPatrocinio(G, { url: URL, fetch: contesta(200, { ...CUPO, devuelve: true }) });
    await p.estadoDelPatrocinio(G, { url: URL, fetch: contesta(200, CUPO), forzar: true });
    expect(p.porteroDevuelveLosSellosTardios(G)).toBe(false);
  });

  it("el portero nuevo con el tope del día lleno manda devuelve:false: deja de prometerse", async () => {
    await p.estadoDelPatrocinio(G, { url: URL, fetch: contesta(200, { ...CUPO, devuelve: true }) });
    await p.estadoDelPatrocinio(G, { url: URL, fetch: contesta(200, { ...CUPO, devuelve: false }), forzar: true });
    expect(p.porteroDevuelveLosSellosTardios(G)).toBe(false);
  });

  it("solo vale el sí: un texto, un número o un error del portero no cuentan", async () => {
    for (const devuelve of ["true", 1, "si", null]) {
      await p.estadoDelPatrocinio(G, { url: URL, fetch: contesta(200, { ...CUPO, devuelve }), forzar: true });
      expect(p.porteroDevuelveLosSellosTardios(G), String(devuelve)).toBe(false);
    }
    await p.estadoDelPatrocinio(G, { url: URL, fetch: contesta(503, { motivo: "apagado", devuelve: true }), forzar: true });
    expect(p.porteroDevuelveLosSellosTardios(G)).toBe(false);
  });

  it("un no del portero (o una respuesta que no se entiende) borra lo que se sabía: no queda la bandera vieja", async () => {
    await p.estadoDelPatrocinio(G, { url: URL, fetch: contesta(200, { ...CUPO, devuelve: true }) });
    expect(p.porteroDevuelveLosSellosTardios(G)).toBe(true);
    await p.estadoDelPatrocinio(G, { url: URL, fetch: contesta(503, { motivo: "apagado" }), forzar: true });
    expect(p.porteroDevuelveLosSellosTardios(G)).toBe(false);
    await p.estadoDelPatrocinio(G, { url: URL, fetch: contesta(200, { ...CUPO, devuelve: true }), forzar: true });
    await p.estadoDelPatrocinio(G, { url: URL, fetch: vi.fn(async () => new Response("no es json", { status: 200 })), forzar: true });
    expect(p.porteroDevuelveLosSellosTardios(G)).toBe(false);
  });

  it("es de una cuenta: lo que se supo de otra no vale, y preguntar por otra borra la anterior", async () => {
    const OTRA = "GBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBGHH";
    await p.estadoDelPatrocinio(G, { url: URL, fetch: contesta(200, { ...CUPO, devuelve: true }) });
    expect(p.porteroDevuelveLosSellosTardios(OTRA)).toBe(false);
    await p.estadoDelPatrocinio(OTRA, { url: URL, fetch: contesta(200, { ...CUPO, devuelve: false }) });
    expect(p.porteroDevuelveLosSellosTardios(G)).toBe(false);
    expect(p.porteroDevuelveLosSellosTardios(OTRA)).toBe(false);
  });

  it("una lectura vieja no vale: pasados 10 minutos ya no se promete", async () => {
    vi.useFakeTimers();
    try {
      await p.estadoDelPatrocinio(G, { url: URL, fetch: contesta(200, { ...CUPO, devuelve: true }) });
      vi.advanceTimersByTime(9 * 60_000);
      expect(p.porteroDevuelveLosSellosTardios(G)).toBe(true);
      vi.advanceTimersByTime(2 * 60_000);
      expect(p.porteroDevuelveLosSellosTardios(G)).toBe(false);
    } finally {
      vi.useRealTimers();
    }
  });

  it("con `desde`, solo vale una lectura hecha después del fallo: un sí de antes no promete, ni en el mismo milisegundo", async () => {
    vi.useFakeTimers();
    try {
      const { marcaDeTiempo } = await import("./marca-de-tiempo");
      const antesDeLeer = marcaDeTiempo();
      await p.estadoDelPatrocinio(G, { url: URL, fetch: contesta(200, { ...CUPO, devuelve: true }) });
      expect(p.porteroDevuelveLosSellosTardios(G, antesDeLeer)).toBe(true);
      // El fallo, sin que pase ni un milisegundo desde la lectura: la lectura es anterior.
      const fallo = marcaDeTiempo();
      expect(p.porteroDevuelveLosSellosTardios(G, fallo)).toBe(false);
      vi.advanceTimersByTime(5_000);
      expect(p.porteroDevuelveLosSellosTardios(G, fallo)).toBe(false);
      // Una lectura de después del fallo sí.
      await p.estadoDelPatrocinio(G, { url: URL, fetch: contesta(200, { ...CUPO, devuelve: true }), forzar: true });
      expect(p.porteroDevuelveLosSellosTardios(G, fallo)).toBe(true);
    } finally {
      vi.useRealTimers();
    }
  });

  it("un portero que no contesta (un corte) no cambia lo que ya se sabía", async () => {
    await p.estadoDelPatrocinio(G, { url: URL, fetch: contesta(200, { ...CUPO, devuelve: true }) });
    const caido = vi.fn(async () => {
      throw new TypeError("Failed to fetch");
    });
    await p.estadoDelPatrocinio(G, { url: URL, fetch: caido, forzar: true });
    expect(caido).toHaveBeenCalled();
    expect(p.porteroDevuelveLosSellosTardios(G)).toBe(true);
  });
});

describe("lo que el portero dice del sello que falló (devolucionDeEsteIntento)", () => {
  const HASH = "ab".repeat(32);

  it("pregunta sin la caché y con el hash del intento, y devuelve lo que dice el portero", async () => {
    const f = contesta(200, { ...CUPO, devuelve: false, devuelto: true });
    const r = await p.devolucionDeEsteIntento(G, HASH, { url: URL, fetch: f });
    expect(r).toEqual({ devuelto: true, devuelve: false, quedan: 20 });
    expect(String((f.mock.calls[0] as unknown[] | undefined)?.[0])).toBe(`${URL}/v1/patrocinio/cupo?cuenta=${G}&hash=${HASH}`);
    expect(p.porteroDevuelveLosSellosTardios(G)).toBe(false);
  });

  it("el no devuelto del portero es un no, y la promesa se lee de la misma respuesta", async () => {
    const r = await p.devolucionDeEsteIntento(G, HASH, { url: URL, fetch: contesta(200, { ...CUPO, devuelve: true, devuelto: false }) });
    expect(r).toMatchObject({ devuelto: false, devuelve: true });
    expect(p.porteroDevuelveLosSellosTardios(G)).toBe(true);
  });

  it("un portero de antes ignora el hash y no manda devuelto: nunca se dice que volvió", async () => {
    const r = await p.devolucionDeEsteIntento(G, HASH, { url: URL, fetch: contesta(200, { ...CUPO, devuelve: true }) });
    expect(r).toMatchObject({ devuelto: false, devuelve: true });
  });

  it("solo vale el sí: un texto, un número o nada no cuentan", async () => {
    for (const devuelto of ["true", 1, "si", null]) {
      const r = await p.devolucionDeEsteIntento(G, HASH, { url: URL, fetch: contesta(200, { ...CUPO, devuelto }) });
      expect(r?.devuelto, String(devuelto)).toBe(false);
    }
  });

  it("contando por evento, el que no había gastado nada también está resuelto, y contando sorteos nunca se dice que volvió uno", async () => {
    const f = () => contesta(200, { ...CUPO, devuelve: true, devuelto: false, sinNadaQueDevolver: true });
    const { ponerPorEvento } = await import("../evento-cuenta");
    expect((await p.devolucionDeEsteIntento(G, HASH, { url: URL, fetch: f() }))?.devuelto).toBe(false);
    ponerPorEvento(true);
    try {
      expect((await p.devolucionDeEsteIntento(G, HASH, { url: URL, fetch: f() }))?.devuelto).toBe(true);
    } finally {
      ponerPorEvento(false);
    }
  });

  it("si no llega o llega un no (429, 500, 503, un cuerpo ilegible), es null y queda la promesa de antes de esa cuenta", async () => {
    await p.estadoDelPatrocinio(G, { url: URL, fetch: contesta(200, { ...CUPO, devuelve: true }) });
    const caido = vi.fn(async () => {
      throw new TypeError("Failed to fetch");
    });
    expect(await p.devolucionDeEsteIntento(G, HASH, { url: URL, fetch: caido })).toBeNull();
    for (const estado of [429, 500, 503]) {
      expect(await p.devolucionDeEsteIntento(G, HASH, { url: URL, fetch: contesta(estado, { motivo: "cupo-ip", devuelto: true }) }), String(estado)).toBeNull();
      expect(p.porteroDevuelveLosSellosTardios(G), String(estado)).toBe(true);
    }
    const ilegible = vi.fn(async () => new Response("no es json", { status: 200 }));
    expect(await p.devolucionDeEsteIntento(G, HASH, { url: URL, fetch: ilegible })).toBeNull();
    expect(p.porteroDevuelveLosSellosTardios(G)).toBe(true);
  });

  it("no espera más de 3 segundos", async () => {
    vi.useFakeTimers();
    try {
      const colgado = vi.fn((_u: unknown, init?: RequestInit) => new Promise<Response>((_ok, no) => init?.signal?.addEventListener("abort", () => no(new DOMException("abort", "AbortError")))));
      const espera = p.devolucionDeEsteIntento(G, HASH, { url: URL, fetch: colgado });
      vi.advanceTimersByTime(p.TOPE_CUPO_DEL_INTENTO_MS);
      expect(await espera).toBeNull();
      expect(p.TOPE_CUPO_DEL_INTENTO_MS).toBe(3_000);
    } finally {
      vi.useRealTimers();
    }
  });

  it("sin dirección del portero, sin cuenta o con un hash que no es un hash, no pregunta nada", async () => {
    const f = contesta(200, { ...CUPO, devuelto: true });
    expect(await p.devolucionDeEsteIntento(G, HASH, { url: null, fetch: f })).toBeNull();
    expect(await p.devolucionDeEsteIntento("", HASH, { url: URL, fetch: f })).toBeNull();
    expect(await p.devolucionDeEsteIntento(G, "no-es-un-hash", { url: URL, fetch: f })).toBeNull();
    expect(f).not.toHaveBeenCalled();
  });
});
