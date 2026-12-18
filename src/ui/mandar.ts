/**
 * Mandar un texto a otra persona, en un toque (docs/ux.md, principio 10): lo que es para otra persona se manda, no se
 * copia. En el celular abre el menú de compartir del teléfono (WhatsApp, Telegram, lo que use). En la compu abre WhatsApp
 * Web con el mensaje ya escrito, sin pasar por la ventana de compartir del sistema, que muchas veces no trae WhatsApp.
 * Copiar queda de respaldo, y nunca un prompt del navegador: si tampoco se puede copiar, devuelve null y quien llama deja
 * el texto a la vista, ya elegido.
 *
 * Vive aparte de `compartir.ts` (que lo usa para la foto del resultado y lo vuelve a exportar) para que lo puedan usar
 * el resultado, Mis sorteos, la lista del celular y la página del evento sin cargar la foto ni el enlace corto.
 *
 * Hay que llamarlo dentro del toque y sin un `await` antes: el teléfono solo abre su menú, y el navegador solo abre una
 * pestaña, durante el gesto de la persona.
 */

/** Cómo salió: el menú del teléfono, WhatsApp, copiado, la persona cerró el menú, o nada (null). */
export type Mandado = "native" | "whatsapp" | "copy" | "cancelado" | null;

/** Un aparato táctil: el celular o la tableta. Ahí el menú de compartir del teléfono trae las apps que la persona usa. */
export const esCelular = (): boolean => typeof matchMedia === "function" && matchMedia("(pointer: coarse)").matches;

/** WhatsApp con el mensaje escrito: la app en el celular, WhatsApp Web en la compu. */
export function enlaceDeWhatsapp(texto: string, celular = esCelular()): string {
  const t = encodeURIComponent(texto);
  return celular ? `https://wa.me/?text=${t}` : `https://web.whatsapp.com/send?text=${t}`;
}

/**
 * El nombre de la pestaña de WhatsApp: con diez personas en un Amigo secreto, cada Mandar vuelve a la misma pestaña en
 * vez de abrir diez de WhatsApp Web, que deja una sola sesión activa y en las otras pide usarla ahí.
 */
const PESTANA_DE_WHATSAPP = "tinkazo-whatsapp";

/**
 * Abre WhatsApp con el mensaje en su pestaña, o en una nueva. Devuelve false si el navegador no la dejó abrir. Sin
 * `noopener` en la llamada, que siempre devuelve null y no deja saberlo: la pestaña nueva se suelta de esta enseguida.
 */
export function abrirWhatsapp(texto: string, celular = esCelular()): boolean {
  let w: Window | null = null;
  try {
    w = window.open(enlaceDeWhatsapp(texto, celular), PESTANA_DE_WHATSAPP);
  } catch {
    w = null;
  }
  if (!w) return false;
  try {
    w.opener = null;
  } catch {
    /* ya está suelta */
  }
  return true;
}

/** Copia el texto. False si el navegador no deja. */
export async function copiarTexto(texto: string): Promise<boolean> {
  try {
    if (!navigator.clipboard?.writeText) return false;
    await navigator.clipboard.writeText(texto);
    return true;
  } catch {
    return false;
  }
}

/** Manda el texto: el menú del teléfono en el celular, WhatsApp en la compu, y si no, lo copia. */
export async function mandarTexto(texto: string): Promise<Mandado> {
  const celular = esCelular();
  if (celular && typeof navigator.share === "function") {
    const datos: ShareData = { text: texto };
    if (typeof navigator.canShare !== "function" || navigator.canShare(datos)) {
      try {
        await navigator.share(datos);
        return "native";
      } catch (e) {
        // La persona cerró el menú: no se abre otra cosa encima.
        if (e instanceof DOMException && e.name === "AbortError") return "cancelado";
        // El teléfono no dejó (por ejemplo, se venció el toque): sigue con WhatsApp.
      }
    }
  }
  if (abrirWhatsapp(texto, celular)) return "whatsapp";
  return (await copiarTexto(texto)) ? "copy" : null;
}
