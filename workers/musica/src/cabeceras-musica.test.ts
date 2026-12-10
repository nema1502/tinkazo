import { describe, expect, it, vi } from "vitest";
import { CABECERAS_DE_SEGURIDAD, POLITICA_DE_JSON } from "../../cabeceras";
import index, { type Env } from "./index";
import { type Fuente, type ObjetoR2 } from "./logica";

const BYTES = new Uint8Array(Array.from({ length: 100 }, (_, i) => i));

/** Una R2 de mentira con un solo archivo: `clave`, de 100 bytes. */
function falsaR2(clave = "race.mp3"): Fuente {
  const objeto = (offset = 0, length = BYTES.length, conRango = false): ObjetoR2 => ({
    size: BYTES.length,
    httpEtag: '"abc"',
    body: new Response(BYTES.slice(offset, offset + length)).body,
    ...(conRango ? { range: { offset, length } } : {}),
  });
  return {
    async get(key, opciones) {
      if (key !== clave) return null;
      const r = opciones?.range;
      if (!r) return objeto();
      if ("suffix" in r) return objeto(BYTES.length - r.suffix, r.suffix, true);
      const largo = Math.min(r.length ?? BYTES.length - r.offset, BYTES.length - r.offset);
      return objeto(r.offset, largo, true);
    },
    async head(key) {
      return key === clave ? { size: BYTES.length, httpEtag: '"abc"' } : null;
    },
  };
}

const pedir = (ruta: string, init: RequestInit = {}, origen: string | null = "https://tinkazo.app"): Request => {
  const h = new Headers(init.headers);
  if (origen) h.set("Origin", origen);
  return new Request(`https://m.tinkazo.app${ruta}`, { ...init, headers: h });
};

const deSeguridad = (r: Response): Record<string, string | null> =>
  Object.fromEntries(Object.keys(CABECERAS_DE_SEGURIDAD).map((n) => [n, r.headers.get(n)]));

describe("las cabeceras de seguridad de la música (issue 269)", () => {
  it("una pista (200) lleva las tres y conserva su caché, sus tramos y su Vary", async () => {
    const r = await index.fetch(pedir("/race.mp3"), { MUSICA: falsaR2() });
    expect(r.status).toBe(200);
    expect(deSeguridad(r)).toEqual(CABECERAS_DE_SEGURIDAD);
    expect(r.headers.get("Content-Security-Policy")).toBeNull();
    expect(r.headers.get("Content-Type")).toBe("audio/mpeg");
    expect(r.headers.get("Cache-Control")).toBe("public, max-age=31536000, immutable");
    expect(r.headers.get("Accept-Ranges")).toBe("bytes");
    expect(r.headers.get("Vary")).toBe("Origin");
    expect(r.headers.get("Access-Control-Expose-Headers")).toBe("Content-Length, Content-Range, Accept-Ranges, ETag");
    expect(new Uint8Array(await r.arrayBuffer())).toEqual(BYTES);
  });

  it("un tramo (206) lleva las tres y conserva su Content-Range", async () => {
    const r = await index.fetch(pedir("/race.mp3", { headers: { Range: "bytes=10-19" } }), { MUSICA: falsaR2() });
    expect(r.status).toBe(206);
    expect(deSeguridad(r)).toEqual(CABECERAS_DE_SEGURIDAD);
    expect(r.headers.get("Content-Security-Policy")).toBeNull();
    expect(r.headers.get("Content-Range")).toBe("bytes 10-19/100");
    expect(r.headers.get("Content-Length")).toBe("10");
    expect(r.headers.get("Accept-Ranges")).toBe("bytes");
    expect(new Uint8Array(await r.arrayBuffer())).toEqual(BYTES.slice(10, 20));
  });

  it("un HEAD lleva las tres, sin cuerpo y con su tamaño", async () => {
    const r = await index.fetch(pedir("/race.mp3", { method: "HEAD" }), { MUSICA: falsaR2() });
    expect(r.status).toBe(200);
    expect(deSeguridad(r)).toEqual(CABECERAS_DE_SEGURIDAD);
    expect(r.headers.get("Content-Security-Policy")).toBeNull();
    expect(r.headers.get("Content-Length")).toBe("100");
    expect(await r.text()).toBe("");
  });

  it("un origen que no va (403), un archivo que no está (404) y el servicio sin configurar (500) llevan las tres", async () => {
    const deOtroOrigen = await index.fetch(pedir("/race.mp3", {}, "https://otra.com"), { MUSICA: falsaR2() });
    expect(deOtroOrigen.status).toBe(403);
    expect(deSeguridad(deOtroOrigen)).toEqual(CABECERAS_DE_SEGURIDAD);
    expect(deOtroOrigen.headers.get("Content-Security-Policy")).toBeNull();
    expect(deOtroOrigen.headers.get("Access-Control-Allow-Origin")).toBeNull();

    const queNoEsta = await index.fetch(pedir("/sapo.mp3"), { MUSICA: falsaR2() });
    expect(queNoEsta.status).toBe(404);
    expect(deSeguridad(queNoEsta)).toEqual(CABECERAS_DE_SEGURIDAD);
    expect(queNoEsta.headers.get("Content-Security-Policy")).toBeNull();

    const sinFuente = await index.fetch(pedir("/race.mp3"), {});
    expect(sinFuente.status).toBe(500);
    expect(deSeguridad(sinFuente)).toEqual(CABECERAS_DE_SEGURIDAD);
    expect(sinFuente.headers.get("Content-Security-Policy")).toBeNull();
    expect(sinFuente.headers.get("Cache-Control")).toBe("no-store");
    expect(sinFuente.headers.get("Access-Control-Allow-Origin")).toBeNull();
  });

  it("el kit lleva las tres y no pone política en un video", async () => {
    const r = await index.fetch(pedir("/kit/a.mp4", {}, null), { KIT: falsaR2("a.mp4") });
    expect(r.status).toBe(200);
    expect(deSeguridad(r)).toEqual(CABECERAS_DE_SEGURIDAD);
    expect(r.headers.get("Content-Security-Policy")).toBeNull();
    expect(r.headers.get("Content-Type")).toBe("video/mp4");
    expect(r.headers.get("Cache-Control")).toBe("public, max-age=3600");
  });

  it("un archivo JSON del kit sí lleva la política", async () => {
    const r = await index.fetch(pedir("/kit/lista.json", {}, null), { KIT: falsaR2("lista.json") });
    expect(r.status).toBe(200);
    expect(deSeguridad(r)).toEqual(CABECERAS_DE_SEGURIDAD);
    expect(r.headers.get("Content-Type")).toBe("application/json; charset=utf-8");
    expect(r.headers.get("Content-Security-Policy")).toBe(POLITICA_DE_JSON);
  });

  // Cada rama que devuelve una respuesta sale por `conSeguridad`: ninguna se queda sin las tres.
  const sinCabeceraDeRango = { Range: "bytes=500-" };
  const deAssets: Env = {
    ASSETS: {
      fetch: async (req) => {
        const ruta = new URL(req.url).pathname.slice(1);
        return ruta === "race.mp3" || ruta === "kit/a.mp4" ? new Response(BYTES, { status: 200 }) : new Response("no", { status: 404 });
      },
    },
  };
  const casos: Array<[string, string, RequestInit, string | null, Env, number]> = [
    ["POST a la música (405)", "/race.mp3", { method: "POST" }, "https://tinkazo.app", { MUSICA: falsaR2() }, 405],
    ["OPTIONS a la música (405)", "/race.mp3", { method: "OPTIONS" }, "https://tinkazo.app", { MUSICA: falsaR2() }, 405],
    ["POST al kit (405)", "/kit/a.mp4", { method: "POST" }, null, { KIT: falsaR2("a.mp4") }, 405],
    ["OPTIONS al kit (405)", "/kit/a.mp4", { method: "OPTIONS" }, null, { KIT: falsaR2("a.mp4") }, 405],
    ["una ruta de música que no cumple RUTA (404)", "/Race.mp3", {}, "https://tinkazo.app", { MUSICA: falsaR2() }, 404],
    ["una ruta del kit que no cumple RUTA (404)", "/kit/A.MP4", {}, null, { KIT: falsaR2("a.mp4") }, 404],
    ["un Range sin ningún número, bytes=- (416)", "/race.mp3", { headers: { Range: "bytes=-" } }, "https://tinkazo.app", { MUSICA: falsaR2() }, 416],
    ["un Range al revés, bytes=20-10 (416)", "/race.mp3", { headers: { Range: "bytes=20-10" } }, "https://tinkazo.app", { MUSICA: falsaR2() }, 416],
    ["un Range pasado del final de la música, bytes=500- (416)", "/race.mp3", { headers: sinCabeceraDeRango }, "https://tinkazo.app", { MUSICA: falsaR2() }, 416],
    ["un Range pasado del final del kit, bytes=500- (416)", "/kit/a.mp4", { headers: sinCabeceraDeRango }, null, { KIT: falsaR2("a.mp4") }, 416],
    ["un Range al revés en el kit, bytes=20-10 (416)", "/kit/a.mp4", { headers: { Range: "bytes=20-10" } }, null, { KIT: falsaR2("a.mp4") }, 416],
    ["un Range de otra forma, bytes=abc-, se sirve entero (200)", "/race.mp3", { headers: { Range: "bytes=abc-" } }, "https://tinkazo.app", { MUSICA: falsaR2() }, 200],
    ["un archivo del kit que no existe (404)", "/kit/no-existe.mp4", {}, null, { KIT: falsaR2("a.mp4") }, 404],
    ["un HEAD de un archivo del kit que no existe (404)", "/kit/no-existe.mp4", { method: "HEAD" }, null, { KIT: falsaR2("a.mp4") }, 404],
    ["el kit sin configurar (500)", "/kit/a.mp4", {}, null, {}, 500],
    ["la música desde ASSETS (200)", "/race.mp3", {}, "https://tinkazo.app", deAssets, 200],
    ["un tramo de la música desde ASSETS (206)", "/race.mp3", { headers: { Range: "bytes=10-19" } }, "https://tinkazo.app", deAssets, 206],
    ["el kit desde ASSETS (200)", "/kit/a.mp4", {}, null, deAssets, 200],
    ["un archivo que no está en ASSETS (404)", "/kit/b.mp4", {}, null, deAssets, 404],
  ];

  it.each(casos)("%s lleva las tres y no pone política fuera de los JSON", async (_nombre, ruta, init, origen, env, estado) => {
    const r = await index.fetch(pedir(ruta, init, origen), env);
    expect(r.status).toBe(estado);
    expect(deSeguridad(r)).toEqual(CABECERAS_DE_SEGURIDAD);
    expect(r.headers.get("Content-Security-Policy")).toBeNull();
  });

  it("una excepción sin atrapar sale como 500 con las cabeceras y sin las de CORS", async () => {
    const rota: Fuente = {
      get: async () => {
        throw new Error("fuente caída");
      },
      head: async () => {
        throw new Error("fuente caída");
      },
    };
    const registro = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      const r = await index.fetch(pedir("/race.mp3"), { MUSICA: rota });
      expect(r.status).toBe(500);
      expect(await r.json()).toEqual({ error: "interno" });
      expect(deSeguridad(r)).toEqual(CABECERAS_DE_SEGURIDAD);
      expect(r.headers.get("Content-Security-Policy")).toBe(POLITICA_DE_JSON);
      expect(r.headers.get("Access-Control-Allow-Origin")).toBeNull();
      expect(registro).toHaveBeenCalledTimes(1);
    } finally {
      registro.mockRestore();
    }
  });
});
