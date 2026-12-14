/**
 * La música de los juegos, solo para el sitio, y el kit para creadores, público. La lógica está en
 * `logica.ts` (la música) y `kit.ts` (el kit); se prueban sin Cloudflare. Acá solo se elige de dónde
 * salen los bytes. Ver README.md.
 *
 * Dos caminos, el mismo Worker:
 *  - `MUSICA` y `KIT`: buckets de R2 (`wrangler.r2.toml`).
 *  - `ASSETS`: los archivos propios del Worker, carpeta `camas/` (`wrangler.toml`); el kit va en `camas/kit/`.
 */
import { conSeguridad } from "../../cabeceras";
import { esDelKit, servirKit } from "./kit";
import { type Fetcher, type Fuente, fuenteDeAssets, servir } from "./logica";

export interface Env {
  MUSICA?: Fuente;
  KIT?: Fuente;
  ASSETS?: Fetcher;
}

/** El 500 de una excepción sin atrapar, en JSON: `conSeguridad` le agrega la política de los JSON. */
function errorInterno(): Response {
  return new Response(JSON.stringify({ error: "interno" }), {
    status: 500,
    headers: { "Content-Type": "application/json; charset=utf-8" },
  });
}

/** Las rutas del servicio, sin las cabeceras de seguridad: las pone el `fetch` que exporta el Worker. */
async function atender(req: Request, env: Env): Promise<Response> {
  if (esDelKit(req.url)) {
    // Con R2, el kit tiene su propio bucket (sus claves son el nombre del archivo, sin carpeta); si no, es la carpeta camas/kit/.
    const kit = env.KIT ?? (env.ASSETS ? fuenteDeAssets(env.ASSETS) : null);
    if (!kit) return new Response("El kit no está configurado.\n", { status: 500, headers: { "Cache-Control": "no-store" } });
    return servirKit(req, kit, env.KIT ? "" : "kit/");
  }
  const fuente = env.MUSICA ?? (env.ASSETS ? fuenteDeAssets(env.ASSETS) : null);
  if (!fuente) return new Response("La música no está configurada.\n", { status: 500, headers: { "Cache-Control": "no-store" } });
  return servir(req, fuente);
}

/**
 * Toda respuesta sale con las cabeceras de seguridad de los servicios (`workers/cabeceras.ts`).
 * Si algo falla sin que el servicio lo espere, contesta un 500 con las cabeceras de seguridad, sin las de CORS.
 */
export default {
  async fetch(req: Request, env: Env): Promise<Response> {
    try {
      return conSeguridad(await atender(req, env));
    } catch (e) {
      console.error("musica: excepción sin atrapar", e);
      return conSeguridad(errorInterno());
    }
  },
};
