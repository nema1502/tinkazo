import { copiarTexto, mandarTexto } from "./mandar";
import { conSalida } from "../carga-con-salida";
import { nombresActivo } from "../nombre/bandera";
import type { NombreDeCampana } from "../nombre/en-campana";

/** Lo que lleva el QR en este momento y lo que hace falta para mandárselo a alguien. */
export interface EnlaceParaMandar {
  /** El mismo enlace que recibió el QR. */
  url: string;
  empresa: string;
  /** La hora desde la que ese enlace ya no anota a nadie, escrita. */
  hora: string;
  /** Lo que falta para esa hora, en ms. */
  queda?: number;
}

export interface DepsDelEnlace {
  tx: (clave: string) => string;
  esperar: (f: () => void, ms: number) => () => void;
  /** El enlace de este instante, o `null` si no hay ninguno que sirva. Se vuelve a mirar en cada toque. */
  vigente: () => EnlaceParaMandar | null;
  /** Dónde va el bloque. Se llama solo cuando hay enlace: sin él no queda nada en la página. */
  poner: (bloque: HTMLElement) => void;
  /** Se abrió otra pestaña desde acá (WhatsApp o el mismo enlace). */
  alSalir?: () => void;
  /** Se le puede poner un nombre acá (`nombre/en-campana.ts`): en el panel sí, en la pantalla que mira la sala no. */
  conNombre?: boolean;
}

/** Escribe solo lo que cambió: escribir lo mismo lo vuelve a anunciar y suelta lo que la persona tenga elegido. */
function escribir(el: HTMLElement, texto: string): void {
  if (el.textContent !== texto) el.textContent = texto;
}

/** Cuánto se queda el Copiado antes de volver a Copiar. */
const COPIADO_MS = 2_000;

/**
 * El enlace del QR para quien no puede escanear, en el panel y en la pantalla grande. Mandar va primero (docs/ux.md,
 * principio 10): el menú del teléfono, o WhatsApp con el mensaje escrito. Copiar queda al lado. El enlace vence, así que
 * la hora se dice en pantalla y también en el mensaje, que muchas veces se lee tarde. Nada de esto pide un pase nuevo.
 */
export function crearEnlaceDelQr({ tx, esperar, vigente: sinNombre, poner, alSalir, conNombre }: DepsDelEnlace) {
  let nombre: NombreDeCampana | null = null;
  /** El de este instante, con la dirección que se puede leer en voz alta si tiene nombre y ese nombre abre por un buen rato, con su hora. */
  const deCara = (e: EnlaceParaMandar | null): EnlaceParaMandar | null => (e ? { ...e, ...nombre?.vigente() } : null);
  const bloque = document.createElement("div");
  bloque.className = "cpo-enlace-qr";
  bloque.hidden = true;
  const enlace = document.createElement("a");
  enlace.target = "_blank";
  enlace.rel = "noopener noreferrer";
  const mandar = document.createElement("button");
  mandar.type = "button";
  mandar.className = "ghost cpo-enlace-mandar";
  const copiar = document.createElement("button");
  copiar.type = "button";
  copiar.className = "ghost";
  const vence = document.createElement("span");
  // Lo que pasó al tocar se anuncia desde acá: un botón que cambia de texto con el foco puesto muchas veces no se lee.
  const estado = document.createElement("span");
  estado.setAttribute("role", "status");
  bloque.append(enlace, mandar, copiar, vence, estado);

  let actual: string | null = null;
  /** El enlace entero al que corresponde lo que se lee: con nombre o sin él, abre lo mismo. */
  let entero: string | null = null;
  let quitarConfirmacion: (() => void) | null = null;
  let aMano = false;

  function rotular(): void {
    const copiado = quitarConfirmacion !== null;
    escribir(mandar, tx("cpoEnlaceMandar"));
    escribir(copiar, tx(copiado ? "acctCopied" : "acctCopy"));
    bloque.classList.toggle("a-mano", aMano);
    // El Copiado ya se ve en el botón: acá es solo para quien escucha la pantalla.
    estado.className = aMano ? "cpo-enlace-estado" : "sr-only";
    escribir(estado, aMano ? tx("cpoEnlaceAMano") : copiado ? tx("acctCopied") : "");
  }
  function restablecer(): void {
    quitarConfirmacion?.();
    quitarConfirmacion = null;
    aMano = false;
  }
  let pedido = false;
  function pintar(crudo: EnlaceParaMandar | null): void {
    const e = deCara(crudo);
    const url = e?.url ?? null;
    // Solo pasó del enlace entero al nombre, o al revés: lo que se acaba de copiar, o está elegido para copiarlo a mano, sigue a la vista.
    const esElMismo = crudo !== null && crudo.url === entero;
    if (actual !== url && !(esElMismo && (quitarConfirmacion || aMano))) {
      actual = url;
      if (!esElMismo) restablecer();
      bloque.hidden = url === null;
      enlace.textContent = url;
      if (url === null) {
        enlace.removeAttribute("href");
        bloque.remove();
      }
    }
    entero = crudo?.url ?? null;
    if (!e || !crudo) return;
    // Con nombre, lo que se lee es el nombre y lo que se abre es el enlace entero, que lleva el pase de ahora.
    if (enlace.href !== crudo.url) enlace.href = crudo.url;
    nombre?.mirar();
    if (!bloque.parentNode) poner(bloque);
    if (conNombre && !pedido && nombresActivo()) {
      pedido = true;
      void conSalida(import("../nombre/en-campana"), (m) => (nombre = m.ponerEnCampana(bloque, tx, sinNombre, () => pintar(sinNombre()))), () => (pedido = false));
    }
    escribir(vence, tx("cpoEnlaceVence").replace("{hora}", () => (actual === e.url ? e : crudo).hora));
    rotular();
  }

  /** El enlace del toque. Si venció o se renovó recién, el bloque se pone al día y se usa el de ahora, nunca uno muerto. */
  function delToque(): EnlaceParaMandar | null {
    const crudo = sinNombre();
    const e = deCara(crudo);
    if (crudo) nombre?.alMandar(crudo);
    if (e?.url !== actual) pintar(crudo);
    return e;
  }
  /** Cómo salió la copia. Si el navegador no deja, el enlace queda entero, elegido y con lo que hay que hacer. */
  function terminar(url: string, de: string | null, copiado: boolean): void {
    if (actual !== url) {
      // El nombre llegó antes que la respuesta del portapapeles: queda a la vista lo que se copió. Si el enlace ya es otro, no hay nada que decir.
      if (entero !== de) return;
      enlace.textContent = actual = url;
    }
    restablecer();
    if (copiado) {
      quitarConfirmacion = esperar(() => {
        quitarConfirmacion = null;
        pintar(sinNombre());
        rotular();
      }, COPIADO_MS);
    } else aMano = true;
    rotular();
    if (!copiado) getSelection()?.selectAllChildren(enlace);
  }

  // Los dos arrancan dentro del toque, sin esperar nada antes: el teléfono solo abre su menú durante el gesto.
  mandar.addEventListener("click", () => {
    const e = delToque();
    if (!e) return;
    const de = entero;
    const huecos: Record<string, string> = { empresa: e.empresa, hora: e.hora, enlace: e.url };
    void mandarTexto(tx("cpoEnlaceMensaje").replace(/\{([a-z]+)\}/gu, (hueco, clave: string) => huecos[clave] ?? hueco)).then((r) => {
      if (r === "whatsapp") alSalir?.();
      // Ni el menú ni WhatsApp se abrieron: quedó copiado, o hay que copiarlo a mano.
      else if (r === "copy" || r === null) terminar(e.url, de, r === "copy");
    });
  });
  copiar.addEventListener("click", () => {
    const e = delToque();
    const de = entero;
    if (e) void copiarTexto(e.url).then((ok) => terminar(e.url, de, ok));
  });
  enlace.addEventListener("click", () => alSalir?.());

  return { pintar, controles: () => (bloque.hidden ? [] : [enlace, mandar, copiar]) };
}
