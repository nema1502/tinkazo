/** Carga una campaña desde su sala y traduce las respuestas del servicio a estados de la pantalla. */

import { leerCampana, type Campana } from "./modelo";
import type { EstadoDeCarga } from "./previa";

/** Resultado de una carga, sin tocar el DOM. */
export type ResultadoDeCarga =
  | { ok: true; campana: Campana }
  /**
   * `fijo`: la sala contestó bien y lo que guarda no sirve para esta página (otra red, otro evento o una campaña que no se lee).
   * Pedirla de nuevo traería lo mismo: quien la muestra ofrece recargar la página, por si la que está guardada es vieja. Sin `fijo`,
   * un mal es una respuesta rota, que puede cambiar.
   */
  | { ok: false; estado: Exclude<EstadoDeCarga, "cerrada">; fijo?: true };

/** Reloj mínimo que necesita el cargador para poder cancelar la espera. */
export interface RelojDeCarga {
  setTimeout: (handler: () => void, timeout: number) => ReturnType<typeof setTimeout>;
  clearTimeout: (id: ReturnType<typeof setTimeout>) => void;
}

/**
 * El reloj del navegador, envuelto. En un navegador, `setTimeout` y `clearTimeout` llamados como método de otro objeto
 * tiran `Illegal invocation`: guardarlos sueltos en un objeto rompía la página del celular apenas cargaba. Node no lo exige,
 * así que solo se ve en un navegador de verdad.
 */
export const RELOJ_DEL_NAVEGADOR: RelojDeCarga = {
  setTimeout: (handler, timeout) => setTimeout(handler, timeout),
  clearTimeout: (id) => clearTimeout(id),
};

/**
 * Pide la campaña a su sala con un límite de ocho segundos y valida su cuerpo. La sala la guarda como la firmó quien la
 * creó: el cuerpo es `{ texto, firma }` y el texto es el JSON de la campaña. El celular no verifica la firma, porque la
 * sala ya lo hizo antes de guardarla. Si la campaña es de otro evento que el del enlace, es `mal`.
 */
export async function cargarCampana(
  fetchServicio: typeof fetch,
  servicio: string,
  sala: string,
  evento: string,
  reloj: RelojDeCarga = RELOJ_DEL_NAVEGADOR,
): Promise<ResultadoDeCarga> {
  const controlador = new AbortController();
  const tiempo = reloj.setTimeout(() => controlador.abort(), 8000);
  try {
    const respuesta = await fetchServicio(
      `${servicio}/v1/sala/${encodeURIComponent(sala)}/campana`,
      { signal: controlador.signal, cache: "no-store" },
    );
    if (respuesta.status === 404) return { ok: false, estado: "no-esta" };
    if (!respuesta.ok) return { ok: false, estado: "sin-red" };
    // Un cuerpo que no es JSON, sin texto o con un texto que no es JSON es una respuesta rota: `mal`, y probar de nuevo puede
    // traer otra. Todos llegan como SyntaxError: un texto que falta o que no es texto (null, un
    // número) se lee como vacío, y no pasa por una campaña mala con `fijo`. Lo que no es SyntaxError es la red.
    // Va en una sola lectura porque esto vive en la entrada de la página del celular, que está al borde de su tope de peso.
    let campana: unknown;
    try {
      const texto = ((await respuesta.json()) as { texto?: unknown } | null)?.texto;
      campana = JSON.parse(typeof texto === "string" ? texto : "");
    } catch (error) {
      return { ok: false, estado: error instanceof SyntaxError ? "mal" : "sin-red" };
    }
    const lectura = leerCampana(campana);
    if (!lectura.ok || lectura.campana.evento !== evento) return { ok: false, estado: "mal", fijo: true };
    return lectura;
  } catch {
    return { ok: false, estado: "sin-red" };
  } finally {
    reloj.clearTimeout(tiempo);
  }
}
