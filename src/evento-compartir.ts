import { getLang, textos, type Lang } from "./idioma";
import { porDondeEntro } from "./evento-de-ahora";
import { sinLaNoche } from "./noche-bandera";
import { copiarTexto, mandarTexto } from "./ui/mandar";

/**
 * Compartir en la página del evento (docs/ux.md, principio 10): manda el enlace de esta misma página, con una línea que
 * dice qué es. En el celular abre el menú del teléfono, en la compu WhatsApp con el mensaje escrito. Si solo se pudo
 * copiar, lo dice debajo de los botones. Si no salió nada, el mensaje queda a la vista, debajo del botón. Copiar enlace,
 * al lado, copia el enlace solo, para quien usa otra app. Los dos van sin `?noche=0`: quien los recibe ve la noche completa.
 */

const cad = (lang: Lang, clave: string): string => {
  const v = textos(lang)[clave];
  return typeof v === "string" ? v : clave;
};

/** El mensaje: los sorteos del evento, con su nombre si lo tiene, y el enlace. */
export function mensajeDelEvento(titulo: string, enlace: string, lang: Lang = getLang()): string {
  const t = titulo.trim();
  const base = t ? cad(lang, "evCompartirMsg") : cad(lang, "evCompartirMsgSin");
  // Las dos marcas en una sola pasada: un título que diga {enlace} no vuelve a reemplazarse.
  return base.replace(/\{(titulo|enlace)\}/g, (_marca, clave: string) => (clave === "titulo" ? t : enlace));
}

/** Lo que se manda: por donde se entró, si fue por una dirección con nombre, que abre siempre los últimos sorteos. Si no, esta página. */
const loQueSeManda = (): string => {
  const dir = porDondeEntro();
  return dir ? `${location.origin}/${encodeURIComponent(dir)}` : sinLaNoche(location.href);
};

/** Engancha el botón: al tocarlo manda el enlace de la página, en el mismo gesto. */
export function enlazarCompartir(boton: HTMLButtonElement, titulo: () => string): void {
  boton.addEventListener("click", () => {
    const texto = mensajeDelEvento(titulo(), loQueSeManda());
    void mandarTexto(texto).then((r) => {
      if (r === "copy") avisar(boton, cad(getLang(), "evCopiado"));
      else if (r === null) aMano(boton, texto);
    });
  });
}

/** Engancha Copiar enlace: copia el enlace de la página, en el mismo gesto, y lo dice. Si no puede, el enlace queda a la vista. */
export function enlazarCopiar(boton: HTMLButtonElement): void {
  boton.addEventListener("click", () => {
    const enlace = loQueSeManda();
    void copiarTexto(enlace).then((ok) => {
      if (ok) avisar(boton, cad(getLang(), "evCopiado"));
      else aMano(boton, enlace);
    });
  });
}

/** Una línea debajo de los botones, que el lector de pantalla anuncia: una sola, aunque se toque de nuevo. */
function avisar(boton: HTMLButtonElement, texto: string): void {
  const donde = boton.parentElement;
  if (!donde) return;
  let linea = donde.querySelector<HTMLElement>(".ev-aviso");
  if (!linea) {
    linea = document.createElement("p");
    linea.className = "note ev-aviso";
    linea.setAttribute("role", "status");
    donde.appendChild(linea);
  }
  linea.textContent = texto;
}

/** El texto en un cuadro debajo de los botones, ya elegido, para copiarlo a mano: uno solo. */
function aMano(boton: HTMLButtonElement, texto: string): void {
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
}
