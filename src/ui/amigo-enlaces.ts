import { esc } from "../dom";
import { onLangChange, t } from "../i18n";
import { reparto } from "../modos/amigo";
import { amigoUrl } from "../protocol/proof";
import { mandarTexto } from "./mandar";

/**
 * Los enlaces personales de un Amigo secreto, cómo se mandan y cómo se copian. Los usan el resultado (`draw.ts`,
 * `pintarAmigo`) y Mis sorteos (`history.ts`), que los vuelve a armar si la pestaña se cerró o se recargó mientras se
 * mandaban. Cada fila manda el enlace de su persona en un toque (`mandar.ts`: el menú del teléfono en el celular,
 * WhatsApp Web en la compu), y Copiar queda de segunda. Lo enviado queda marcado y se recuerda en este navegador. Lo
 * que solo se copió dice Copiado y no se recuerda como enviado: la marca dice a quién le falta, y un enlace copiado
 * todavía no le llegó a nadie.
 */

/**
 * El enlace de cada persona, por su posición en la lista sellada. El enlace k del reparto es el de quien salió en el
 * lugar k, o sea la persona `winners[k]`: indexar por la posición sellada hace que nadie que mire el mapa (o el DOM que
 * se arma con él) vea el orden sorteado.
 */
export function enlacesDelReparto(
  names: readonly string[],
  winners: readonly number[],
  round: number,
  prize: string,
): Map<number, Promise<string>> {
  return new Map(
    reparto(names, winners).map((a, k) => [winners[k] ?? -1, amigoUrl({ round, from: a.from, to: a.to, ...(prize ? { prize } : {}) })]),
  );
}

/**
 * Copia un texto en el mismo gesto del toque: Safari en el iPhone no deja escribir el portapapeles después de un `await`.
 * Sin permiso para el portapapeles, el texto queda en un cuadro debajo de `donde`, ya elegido, para copiarlo a mano: uno
 * solo por lugar, aunque se toque de nuevo. `rotulo` nombra ese cuadro para el lector de pantalla. `alCopiar`, si se
 * copió: Mis sorteos lo anota para que la fila siga en Copiado aunque la lista se vuelva a pintar.
 */
export function copiarEnElGesto(texto: string, boton: HTMLButtonElement, donde: HTMLElement, rotulo: string, alCopiar?: () => void): void {
  const listo = (): void => {
    ponerCopiado(boton, donde);
    alCopiar?.();
  };
  const aMano = (): void => dejarAMano(texto, donde, rotulo);
  try {
    void navigator.clipboard.writeText(texto).then(listo, aMano);
  } catch {
    aMano();
  }
}

/**
 * El botón queda en «Copiado», con la clave puesta: el cambio de idioma lo sigue, y con 20 personas se ve qué ya se
 * copió. En una fila del Amigo secreto, el lector oye lo mismo que se ve: «Copiado: enlace de Ana».
 */
function ponerCopiado(boton: HTMLButtonElement, donde: HTMLElement): void {
  boton.dataset.i = "copied";
  boton.textContent = t("copied");
  donde.classList.add("copiado");
  const nombre = donde.classList.contains("amigo-fila") ? donde.querySelector(".winner-name")?.textContent : null;
  if (nombre != null) boton.setAttribute("aria-label", rotuloCopiado(nombre));
}

/** El texto en un cuadro debajo de `donde`, ya elegido, para copiarlo a mano: uno solo por lugar. */
function dejarAMano(texto: string, donde: HTMLElement, rotulo: string): void {
  let caja = donde.querySelector<HTMLTextAreaElement>("textarea.amigo-a-mano");
  if (!caja) {
    caja = document.createElement("textarea");
    caja.className = "turnos-texto amigo-a-mano";
    caja.readOnly = true;
    donde.appendChild(caja);
  }
  caja.value = texto;
  caja.setAttribute("aria-label", rotulo);
  caja.select();
}

/* --------------------------------------------------------------- mandar y marcar */

/**
 * El mensaje para una persona, en el idioma de la página: a quién va, que el enlace es solo suyo, y el enlace al final.
 * Nunca dice a quién le regala: eso lo dice el enlace, solo a esa persona.
 */
export const mensajeDeAmigo = (nombre: string, enlace: string): string =>
  // Las dos marcas en una sola pasada: un nombre que diga {enlace} no vuelve a reemplazarse.
  t("amigoEnlaceMsg").replace(/\{(nombre|enlace)\}/g, (_marca, clave: string) => (clave === "nombre" ? nombre : enlace));

/** Los rótulos del lector de pantalla de una fila, con el nombre completo: «Mandar su enlace a Ana Quispe». */
const rotuloMandar = (nombre: string): string => t("amigoMandarAria").replace("{nombre}", () => nombre);
const rotuloCopiar = (nombre: string): string => t("amigoCopiarAria").replace("{nombre}", () => nombre);
/** Ya copiado, el rótulo empieza con lo que dice el botón: «Copiado: enlace de Ana Quispe». */
const rotuloCopiado = (nombre: string): string => t("amigoCopiadoAria").replace("{nombre}", () => nombre);
/** El cuadro de copiar a mano, cuando nada salió: «Mensaje para Ana Quispe, para copiarlo». */
export const rotuloDelMensaje = (nombre: string): string => t("amigoMensajeAria").replace("{nombre}", () => nombre);

/**
 * Una fila de la lista: el nombre y la marca de enviado arriba, y debajo, en su renglón, Mandar con el ícono de compartir
 * y Copiar enlace de segunda.
 * `copiar` es el atributo del botón de copiar, que cada pantalla escucha a su manera (`data-amigo-enlace` en el
 * resultado, `data-amigo-copiar` en Mis sorteos). Va en `k`, la posición en la lista pegada: nunca el orden sorteado.
 */
export function filaDeAmigo(
  nombre: string,
  k: number,
  op: { copiar: "data-amigo-enlace" | "data-amigo-copiar"; enviado?: boolean; copiado?: boolean; apagado?: boolean },
): string {
  const apagado = op.apagado ? " disabled" : "";
  const rotulo = op.copiado ? "copied" : "amigoCopiar";
  const clases = `winner-fila amigo-fila${op.enviado ? " enviado" : ""}${op.copiado ? " copiado" : ""}`;
  return (
    `<li class="${clases}"><span class="winner-name">${esc(nombre)}</span>` +
    `<span class="amigo-marca" data-ico="listo" data-i="amigoEnviado"${op.enviado ? "" : " hidden"}>${esc(t("amigoEnviado"))}</span>` +
    `<span class="amigo-botones"><button class="ghost mini amigo-mandar" type="button" data-amigo-mandar="${k}" data-ico="compartir" data-i="amigoMandar" aria-label="${esc(rotuloMandar(nombre))}"${apagado}>${esc(t("amigoMandar"))}</button>` +
    `<button class="ghost mini amigo-copiar" type="button" ${op.copiar}="${k}" data-ico="copiar" data-i="${rotulo}" aria-label="${esc(op.copiado ? rotuloCopiado(nombre) : rotuloCopiar(nombre))}"${apagado}>${esc(t(rotulo))}</button></span></li>`
  );
}

/** Al cambiar de idioma, los rótulos del lector de cada fila a la vista (el texto de los botones lo sigue su `data-i`). */
function rotularFilas(): void {
  for (const fila of document.querySelectorAll<HTMLElement>(".amigo-fila")) {
    const nombre = fila.querySelector(".winner-name")?.textContent ?? "";
    fila.querySelector("[data-amigo-mandar]")?.setAttribute("aria-label", rotuloMandar(nombre));
    const copiar = fila.querySelector<HTMLElement>(":is([data-amigo-enlace], [data-amigo-copiar])");
    copiar?.setAttribute("aria-label", copiar.dataset.i === "copied" ? rotuloCopiado(nombre) : rotuloCopiar(nombre));
    fila.querySelector("textarea.amigo-a-mano")?.setAttribute("aria-label", rotuloDelMensaje(nombre));
  }
}
onLangChange(rotularFilas);

/** La fila queda marcada: se ve a quién le falta. */
export function marcarFila(fila: HTMLElement): void {
  fila.classList.add("enviado");
  const marca = fila.querySelector<HTMLElement>(".amigo-marca");
  if (marca) marca.hidden = false;
}

/**
 * Manda el enlace a su persona, en el mismo gesto del toque (el teléfono solo abre su menú durante el gesto). Si salió
 * por el menú del teléfono o por WhatsApp, la fila queda marcada y `alMandar` lo recuerda. Si el navegador no abrió nada
 * y solo se pudo copiar, no se marca como enviado: el botón Copiar de la fila dice Copiado, como si se hubiera tocado, y
 * `alCopiar` lo anota. Si la persona cerró el menú, no pasa nada. Si no salió nada (ni WhatsApp ni el portapapeles), el
 * mensaje queda a la vista, ya elegido, para copiarlo a mano.
 */
export function mandarEnElGesto(nombre: string, enlace: string, fila: HTMLElement, alMandar: () => void, alCopiar?: () => void): void {
  const texto = mensajeDeAmigo(nombre, enlace);
  void mandarTexto(texto).then((r) => {
    if (r === "cancelado") return;
    if (r === null) {
      dejarAMano(texto, fila, rotuloDelMensaje(nombre));
      return;
    }
    if (r === "copy") {
      const copiar = fila.querySelector<HTMLButtonElement>(":is([data-amigo-enlace], [data-amigo-copiar])");
      if (copiar) ponerCopiado(copiar, fila);
      alCopiar?.();
      return;
    }
    marcarFila(fila);
    alMandar();
  });
}

/**
 * A quiénes ya se les mandó su enlace, por sorteo (`clave`: la huella de la lista y la ronda), guardado en este
 * navegador para que la marca sobreviva a una recarga y se vea igual en el resultado y en Mis sorteos. Guarda solo
 * posiciones de la lista pegada: ni nombres ni el reparto. Recuerda los últimos sorteos y olvida los más viejos.
 */
const ENVIADOS = "tinkazo.amigoEnviados";
const ENVIADOS_TOPE = 30;

function leerEnviados(): Record<string, number[]> {
  try {
    const v: unknown = JSON.parse(localStorage.getItem(ENVIADOS) ?? "{}");
    return v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, number[]>) : {};
  } catch {
    return {};
  }
}

/** Las posiciones ya enviadas de un sorteo. */
export function enviadosDe(clave: string): Set<number> {
  const lista = leerEnviados()[clave];
  return new Set(Array.isArray(lista) ? lista.filter((k) => Number.isInteger(k)) : []);
}

/** Anota que a la persona `k` de ese sorteo ya se le mandó su enlace. */
export function marcarEnviado(clave: string, k: number): void {
  if (!clave) return;
  const todo = leerEnviados();
  const antes = Array.isArray(todo[clave]) ? todo[clave] : [];
  // Al final del objeto: el último sorteo tocado es el más nuevo, y el tope olvida desde el principio.
  delete todo[clave];
  todo[clave] = antes.includes(k) ? antes : [...antes, k];
  const claves = Object.keys(todo);
  for (const vieja of claves.slice(0, Math.max(0, claves.length - ENVIADOS_TOPE))) delete todo[vieja];
  try {
    localStorage.setItem(ENVIADOS, JSON.stringify(todo));
  } catch {
    /* sin lugar o sin permiso: la marca queda en la pantalla, sin recordarse */
  }
}
