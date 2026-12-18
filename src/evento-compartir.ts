import { getLang, textos, type Lang } from "./idioma";
import { mandarTexto } from "./ui/mandar";

/**
 * Compartir en la página del evento (docs/ux.md, principio 10): manda el enlace de esta misma página, con una línea que
 * dice qué es. En el celular abre el menú del teléfono, en la compu WhatsApp con el mensaje escrito. Si no salió nada,
 * el mensaje queda a la vista, debajo del botón.
 */

const cad = (lang: Lang, clave: string): string => {
  const v = textos(lang)[clave];
  return typeof v === "string" ? v : clave;
};

/** El mensaje: los sorteos del evento, con su nombre si lo tiene, y el enlace. */
export function mensajeDelEvento(titulo: string, enlace: string, lang: Lang = getLang()): string {
  const t = titulo.trim();
  return (t ? cad(lang, "evCompartirMsg").replace("{titulo}", () => t) : cad(lang, "evCompartirMsgSin")).replace("{enlace}", () => enlace);
}

/** Engancha el botón: al tocarlo manda el enlace de la página, en el mismo gesto. */
export function enlazarCompartir(boton: HTMLButtonElement, titulo: () => string): void {
  boton.addEventListener("click", () => {
    const texto = mensajeDelEvento(titulo(), location.href);
    void mandarTexto(texto).then((r) => {
      if (r !== null) return;
      let caja = boton.parentElement?.querySelector<HTMLTextAreaElement>("textarea.ev-a-mano") ?? null;
      if (!caja) {
        caja = document.createElement("textarea");
        caja.className = "ev-a-mano";
        caja.readOnly = true;
        caja.setAttribute("aria-label", cad(getLang(), "evCompartir"));
        boton.parentElement?.appendChild(caja);
      }
      caja.value = texto;
      caja.select();
    });
  });
}
