/**
 * Cómo se le pregunta a un servidor de una red. Las dos redes hablan el mismo idioma (JSON-RPC 2.0), así que las dos usan
 * esto. Ningún texto de un servidor sale de acá: los errores son palabras fijas.
 */
import { SinRespuesta } from "./puertos";

export type Pedir = (url: string, init?: RequestInit) => Promise<Response>;

const TOPE_MS = 8_000;

/** Lo que contestó un servidor: un resultado, o que no quiso. */
export type Contestacion = { bien: true; resultado: unknown } | { bien: false; codigo: number; texto: string };

/** Una pregunta a un servidor. Lanza `SinRespuesta` si no contestó, tardó de más o contestó cualquier cosa. */
export async function preguntar(pedir: Pedir, url: string, metodo: string, parametros: unknown, topeMs = TOPE_MS): Promise<Contestacion> {
  let j: unknown;
  try {
    const r = await pedir(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: metodo, params: parametros }),
      redirect: "manual",
      signal: AbortSignal.timeout(topeMs),
    });
    // Algunos servidores mandan un error de la red con un 400 o un 500 y el motivo adentro.
    if (r.status === 429 || (r.status >= 300 && r.status < 400)) throw new SinRespuesta("rpc");
    j = await r.json();
  } catch {
    throw new SinRespuesta("rpc");
  }
  if (!j || typeof j !== "object") throw new SinRespuesta("rpc");
  const { result, error } = j as { result?: unknown; error?: { code?: unknown; message?: unknown } | null };
  if (error) return { bien: false, codigo: typeof error.code === "number" ? error.code : 0, texto: typeof error.message === "string" ? error.message : "" };
  if (result === undefined) throw new SinRespuesta("rpc");
  return { bien: true, resultado: result };
}

/** La misma pregunta a todos, a la vez. Devuelve lo que contestaron, en el orden de la lista. Lanza si no contestó ninguno. */
export async function preguntarATodos(pedir: Pedir, urls: readonly string[], metodo: string, parametros: unknown, topeMs?: number): Promise<Contestacion[]> {
  const todas = await Promise.allSettled(urls.map((u) => preguntar(pedir, u, metodo, parametros, topeMs)));
  const buenas = todas.flatMap((r) => (r.status === "fulfilled" ? [r.value] : []));
  if (!buenas.length) throw new SinRespuesta("rpc");
  return buenas;
}

/** A uno por vez, en orden: el primero que dé un resultado. Con todos en error lanza. */
export async function preguntarAlguno(pedir: Pedir, urls: readonly string[], metodo: string, parametros: unknown, topeMs?: number): Promise<unknown> {
  for (const u of urls) {
    try {
      const r = await preguntar(pedir, u, metodo, parametros, topeMs);
      if (r.bien) return r.resultado;
    } catch {
      // El siguiente.
    }
  }
  throw new SinRespuesta("rpc");
}
