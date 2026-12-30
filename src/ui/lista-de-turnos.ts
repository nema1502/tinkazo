import { esc } from "../dom";
import { texto as t } from "../idioma";
import { turnOrder, turnOrderDisplayNames, turnOrderLines } from "../modos/turnos";
import { copiarYa } from "./copiar-texto";
import { esCelular, mandarTexto } from "./mandar";

/**
 * La lista de un orden de turnos: «Turno 1 ... Turno N» desde el primero, sin tarjeta grande, sin «Se lleva» y sin «No está»,
 * y el botón «Mandar el orden». La usan la página del resultado (`resultado-ganadores.ts`) y la de verificación
 * (`verify.ts`): es la misma lista, así que lo que se ve al sortear es lo que ve quien comprueba.
 *
 * Vive aparte y sin `i18n.ts` a propósito: la página de verificación no carga el diccionario entero, y todo lo que
 * importa estáticamente usa `idioma.ts` (`vite.config.ts`, «textos por página»). Las claves están escritas completas en
 * este archivo para que el plugin las encuentre.
 *
 * Los nombres salen de `turnOrder`, el mismo orden de los ganadores del sorteo: lo que se ve y lo que se copia son el mismo
 * arreglo, y nada lo reordena.
 */

export interface OpcionesDeTurnos {
  /** El título «El orden de los turnos» arriba de la lista. La verificación lo pone en su encabezado y no lo repite. */
  titulo?: boolean;
  /**
   * Un «Avisarle» al lado de cada persona, para mandarle su turno («Te tocó el turno 3 de 12»). Solo en la página del
   * resultado, que es de quien organiza. Nacen escondidos: quien arma el enlace (`draw.ts`, `setNotifyLinks`) los muestra
   * cuando el comprobante ya existe, porque el aviso lleva su enlace.
   */
  avisar?: boolean;
  /** Huella y ronda del resultado, sin los nombres. */
  clave?: string;
  /**
   * El resultado de un orden repartido muestra el nombre de la persona, sin el sufijo «(2/3)» de la línea sellada.
   * La lista sellada de la comprobación no lo pide: ahí cada línea se ve tal como se selló.
   */
  sinSufijos?: boolean;
  /**
   * Otro «Mandar el orden» arriba de la lista, además del de abajo: con un orden largo, quien ya encontró su
   * turno no tiene que bajar hasta el final para mandarlo. Solo lo pide el resultado; la comprobación no.
   */
  copiarArriba?: boolean;
}

/** El HTML de la lista de turnos. `names` es la lista sellada y `winners`, los índices del sorteo, en su orden. */
export function htmlDeTurnos(names: readonly string[], winners: readonly number[], op: OpcionesDeTurnos = {}): string {
  const orden = op.sinSufijos ? turnOrderDisplayNames(names, winners) : turnOrder(names, winners);
  // Con «Avisarle», el nombre y el botón van juntos al lado del número (styles.css, `.turno-resto`): en el celular
  // «Avisarle» baja debajo del nombre cuando no entra, pero el nombre nunca baja debajo del número.
  const nombre = (name: string, k: number): string => `<span class="winner-name" id="wn-${k}">${esc(name)}</span>`;
  const enviados = new Set(op.clave ? avisados()[op.clave] : []);
  const rotuloAviso = (k: number) => enviados.has(k) ? "amigoEnviado" : "turnsNotify";
  const avisos = op.clave ? ` data-avisos="${esc(op.clave)}"` : "";
  const filas = orden
    .map(
      (name, k) => `<li class="winner-fila" value="${k + 1}"${avisos}>
        <span class="winner-num"><span data-i="turnsWord">${esc(t("turnsWord"))}</span> ${k + 1}</span>
        ${
          op.avisar
            ? `<span class="turno-resto">${nombre(name, k)}<a class="ghost mini turno-avisar" data-turno="${k}" aria-describedby="wn-${k}" target="_blank" rel="noopener" hidden data-i="${rotuloAviso(k)}">${esc(t(rotuloAviso(k)))}</a></span>`
            : nombre(name, k)
        }
      </li>`,
    )
    .join("");
  const titulo = op.titulo === false ? "" : `<h3 class="winner-lista-t" id="winner-lista-t" data-i="turnsResultTitle">${esc(t("turnsResultTitle"))}</h3>`;
  const rotulo = op.titulo === false ? "" : ` aria-labelledby="winner-lista-t"`;
  const copiar = `<button class="ghost turnos-copiar" type="button" data-copiar-orden data-orden="${esc(turnOrderLines(orden))}" data-i="turnsSend">${esc(t("turnsSend"))}</button>`;
  const copiarArriba = `<button class="ghost turnos-copiar turnos-copiar-arriba" type="button" data-copiar-orden data-orden="${esc(turnOrderLines(orden))}" data-i="turnsSend">${esc(t("turnsSend"))}</button>`;
  return titulo + (op.copiarArriba ? copiarArriba : "") + `<ol class="winner-lista winner-turnos"${rotulo}>${filas}</ol>` + copiar;
}

const AVISOS = "tinkazo.turnosAvisados";
function avisados(): Record<string, number[]> {
  try {
    const datos = JSON.parse(localStorage.getItem(AVISOS) ?? "{}");
    return Object.fromEntries(Object.entries(datos).filter((par): par is [string, number[]] => Array.isArray(par[1]) && par[1].every(Number.isInteger)));
  } catch {
    return {};
  }
}

/** Lo dice en el mismo botón y vuelve a su nombre. Si otra pestaña quedó delante (WhatsApp), espera a que la persona vuelva. */
function decirUnRato(b: HTMLElement, dice: string): void {
  b.textContent = dice;
  const contar = (): void => void setTimeout(volver, 1600);
  const volver = (): void => {
    if (document.hidden) document.addEventListener("visibilitychange", contar, { once: true });
    else if (b.dataset.i) b.textContent = t(b.dataset.i);
  };
  contar();
}

/** Si no se pudo abrir ni copiar, el texto queda a la vista debajo de `despuesDe`, ya elegido. Uno solo, aunque se toque de nuevo. */
function dejarALaVista(despuesDe: Element, texto: string, dice: string): void {
  let caja = despuesDe.nextElementSibling;
  if (!(caja instanceof HTMLTextAreaElement)) {
    caja = document.createElement("textarea");
    caja.className = "turnos-texto";
    despuesDe.after(caja);
  }
  const campo = caja as HTMLTextAreaElement;
  campo.readOnly = true;
  campo.value = texto;
  campo.setAttribute("aria-label", dice);
  campo.focus();
  campo.select();
}

function avisar(a: HTMLAnchorElement, mensaje: string): void {
  const clave = a.closest<HTMLElement>("[data-avisos]")?.dataset.avisos;
  const turno = Number(a.dataset.turno);
  void mandarTexto(mensaje).then((salida) => {
    if (salida === "cancelado") return;
    if (salida === null) return dejarALaVista(a.closest(".turno-resto") ?? a, mensaje, t("turnsNotify"));
    if (salida === "copy") return decirUnRato(a, t("copied"));
    a.dataset.i = "amigoEnviado";
    a.textContent = t("amigoEnviado");
    if (!clave) return;
    const datos = avisados();
    const filas = new Set(datos[clave]);
    filas.add(turno);
    delete datos[clave];
    datos[clave] = [...filas];
    try {
      localStorage.setItem(AVISOS, JSON.stringify(Object.fromEntries(Object.entries(datos).slice(-30))));
    } catch {
      // Sin espacio o permiso, la marca queda en pantalla.
    }
  });
}

/**
 * Un toque en «Mandar el orden»: lo manda al grupo, un turno por renglón. En la compu abre WhatsApp y además queda copiado, para la hoja
 * de cálculo o el chat de la reunión, y el botón lo dice. Se copia antes de abrir. Devuelve si el toque era de ese botón o de «Avisarle».
 */
export function alCopiarOrden(e: Event): boolean {
  const a = (e.target as HTMLElement | null)?.closest<HTMLAnchorElement>("a[data-turno][href]");
  if (a) {
    const mensaje = new URL(a.href).searchParams.get("text");
    if (!mensaje) return false;
    e.preventDefault();
    avisar(a, mensaje);
    return true;
  }
  const b = (e.target as HTMLElement | null)?.closest<HTMLButtonElement>("button[data-copiar-orden]");
  if (!b) return false;
  const texto = b.dataset.orden ?? "";
  const copiado = !esCelular() && copiarYa(texto);
  void mandarTexto(texto).then((salida) => {
    if (copiado || salida === "copy") decirUnRato(b, t("copied"));
    else if (salida === null) dejarALaVista(b, texto, t("turnsResultTitle"));
  });
  return true;
}
