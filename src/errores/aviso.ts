/**
 * El aviso de que algo falló (issue 525): la parte que bajan todas las páginas, lo más chica posible. Anota y baja aparte
 * `avisar.ts`, que busca el código, limpia el error y lo manda. Sin un error, ese módulo no se baja nunca.
 *
 * Nadie espera nada de acá: no devuelve nada, no lanza, y si el módulo no llega a bajar, la página sigue igual. La bajada
 * va por `cargaOpcional`, así que su propio fallo no despierta otro aviso ni la cinta de versión nueva.
 */
import { cargaOpcional } from "../carga-opcional";

/** La clave del texto que se mostró (o un código), el paso, el error y dónde se lee el mensaje: el elemento o cómo buscarlo. */
export type Pendiente = [clave: string, paso?: string, error?: unknown, donde?: Element | string | null];

const cola: Pendiente[] = [];

function bajar(): void {
  void cargaOpcional(import("./avisar")).then((m) => {
    if (m) m.vaciar(cola);
    else addEventListener("online", bajar, { once: true });
  });
}

export function avisarError(...p: Pendiente): void {
  if (cola.length > 7) return;
  cola.push(p);
  bajar();
}
