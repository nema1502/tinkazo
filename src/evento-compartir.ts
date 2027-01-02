import { getLang, textos, type Lang } from "./idioma";
import { acortar, cortoGuardado } from "./enlace-corto";
import { porDondeEntro } from "./evento-de-ahora";
import { sinLaNoche } from "./noche-bandera";
import { copiarTexto } from "./ui/copiar-texto";
import { mandarTexto } from "./ui/mandar";

/**
 * Compartir en la página del evento (docs/ux.md, principio 10): manda el enlace del evento, el corto si lo hay, con una línea que
 * dice qué es. En el celular abre el menú del teléfono, en la compu WhatsApp con el mensaje escrito. Si solo se pudo
 * copiar, lo dice debajo de los botones. Si no salió nada, el mensaje queda a la vista, debajo del botón. Copiar enlace,
 * al lado, copia el enlace solo, para quien usa otra app. Los dos van sin `?noche=0`: quien los recibe ve la noche completa.
 */

const cad = (lang: Lang, clave: string): string => {
  const v = textos(lang)[clave];
  return typeof v === "string" ? v : clave;
};

/** Cuántos sorteos tiene el evento, y cuántos no quedaron guardados. */
export interface CuantosSinGuardar {
  de: number;
  sin: number;
}

/** El mensaje: los sorteos del evento, con su nombre si lo tiene, cuántos van sin guardar si hay alguno, y el enlace. */
export function mensajeDelEvento(titulo: string, enlace: string, lang: Lang = getLang(), { de, sin }: CuantosSinGuardar = { de: 0, sin: 0 }): string {
  const t = titulo.trim();
  const cuantos = sin === 0 ? "" : sin === de ? cad(lang, "msgEvSinSello") : cad(lang, "msgEvAlgunosSin").replace("{s}", String(sin));
  const base = cad(lang, t ? "evCompartirMsg" : "evCompartirMsgSin").replace(": {enlace}", `${cuantos && `, ${cuantos}`}: {enlace}`);
  // Las dos marcas en una sola pasada: un título que diga {enlace} no vuelve a reemplazarse.
  return base.replace(/\{(titulo|enlace)\}/g, (_marca, clave: string) => (clave === "titulo" ? t : enlace));
}

/**
 * Lo que se manda: el enlace corto si este aparato lo tiene, y si no, el de la página, con los sorteos que se están viendo y sus
 * comprobantes. Si se entró por una dirección con nombre (#854) la lleva anotada, y quien lo recibe tiene el botón que va a ver si hay
 * más. La dirección sola no: puede abrir otra cosa mañana, o nada. En el mismo gesto, sin esperar a nadie.
 */
function loQueSeManda(): string {
  const corto = cortoGuardado(location.href)?.corto, nombre = porDondeEntro();
  if (!corto) return sinLaNoche(location.href);
  return nombre ? corto.replace("#", `?n=${encodeURIComponent(nombre)}#`) : corto;
}

/**
 * El corto, para la próxima vez. Quien abrió el corto ya lo tiene, y no se pide nada. A quien abrió el largo se le arma recién cuando toca
 * Mandar o Copiar enlace: la copia lleva la lista entera, y los términos dicen que se guarda al compartir, no al mirar la página ni al
 * pasar por el botón. El primer toque manda el largo, que abre lo mismo, y los siguientes el corto: el teléfono solo abre su menú durante
 * el toque, y esperar al corto lo dejaría sin menú. Si no sale, lo que se mandó sirve igual: no hay nada que avisar.
 */
const dejarElCorto = (): void => void acortar(location.href, { callado: true });

/** Engancha el botón: al tocarlo manda el enlace del evento, en el mismo gesto. */
export function enlazarCompartir(boton: HTMLButtonElement, titulo: () => string, cuantos?: () => CuantosSinGuardar): void {
  avisar(boton, "");
  boton.addEventListener("click", () => {
    const texto = mensajeDelEvento(titulo(), loQueSeManda(), getLang(), cuantos?.());
    void mandarTexto(texto).then((r) => {
      if (r === "copy") avisar(boton, cad(getLang(), "evCopiado"));
      else if (r === null) aMano(boton, texto);
    });
    dejarElCorto();
  });
}

/** Engancha Copiar enlace: copia el enlace del evento, en el mismo gesto, y lo dice. Si no puede, el enlace queda a la vista. */
export function enlazarCopiar(boton: HTMLButtonElement): void {
  avisar(boton, "");
  boton.addEventListener("click", () => {
    const enlace = loQueSeManda();
    void copiarTexto(enlace).then((ok) => {
      if (ok) avisar(boton, cad(getLang(), "evCopiado"));
      else aMano(boton, enlace);
    });
    dejarElCorto();
  });
}

/** Una línea debajo de los botones, que el lector de pantalla anuncia: una sola, aunque se toque de nuevo. */
function avisar(boton: HTMLButtonElement, texto: string): void {
  const donde = boton.parentElement;
  if (!donde) return;
  let linea = donde.querySelector<HTMLElement>(".ev-aviso");
  if (!linea) {
    linea = document.createElement("p");
    linea.className = "note ev-aviso sr-only";
    linea.setAttribute("role", "status");
    donde.appendChild(linea);
  }
  if (texto) {
    linea.classList.remove("sr-only");
    linea.textContent = texto;
  }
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
