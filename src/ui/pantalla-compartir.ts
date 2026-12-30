import "../iconos.css";
import "./pantalla-compartir.css";
import "../compartir.css";
import { esc } from "../dom";
import { getLang, textos, type Lang } from "../idioma";
import { copiarTexto } from "./copiar-texto";
import { cerrarAlTocarElFondo } from "./fondo";
import { abrirWhatsapp, esCelular } from "./mandar";
import type { NombreDelEvento } from "../nombre/en-compartir";
import { conSalida } from "../carga-con-salida";

/**
 * La pantalla de compartir: la foto, un botón y tres íconos. Es una sola para el resultado, los turnos, los equipos, un evento, Mis
 * sorteos, el celular de quien mira, la verificación y la campaña de una empresa: cada uno le pasa su mensaje y sus fotos.
 *
 * - Mandar el enlace (`soloEnlace`), en un sorteo o un evento: el mensaje solo, por la hoja de compartir del teléfono o, en la compu,
 *   por WhatsApp Web. La foto dice quién ganó, y eso se descubre en el show: queda a la vista de quien organiza y sale con los otros
 *   botones.
 * - Mandar, en lo demás (un orden de turnos, la foto que manda quien ganó, la campaña): en el celular, la cuadrada con el mensaje por la
 *   hoja. En la compu va directo a WhatsApp Web, sin la hoja del sistema, que muchas veces no lo trae: copia la foto, abre WhatsApp
 *   con el texto escrito y dice que falta pegarla. Si no la puede copiar, baja la que no lleva QR: el mensaje ya trae el enlace, y lo
 *   que queda en la carpeta de descargas es lo que se puede publicar.
 * - Copiar enlace: el enlace solo, sin foto. No está si no hay enlace.
 * - Historia: la vertical, que se ve mientras se abre la hoja: nadie manda algo que no vio. En la compu se baja.
 * - Bajar la foto: la cuadrada sin QR, que se ve en el recuadro mientras dice que se bajó.
 *
 * La que se manda y la que se baja no se llaman igual: la del chat lleva el QR que abre la lista, y en la carpeta de descargas
 * tiene que distinguirse de la que se puede publicar.
 *
 * Una sola línea fija, arriba del botón: cuántos nombres muestra el enlace, si muestra alguno. Se lee antes de tocar y no pide
 * nada: cada botón hace lo suyo con el primer toque, siempre. Lo demás que hay que saber sale cuando pasa.
 *
 * No sabe de sorteos ni importa `i18n.ts`: la usan páginas que no traen el diccionario entero. Las claves van entre comillas en este
 * archivo para que el armado las sume a cada página.
 */

/** Las tres fotos: la que viaja con el mensaje, la que se baja y la vertical. Null la que el navegador no pudo dibujar. */
export interface Fotos {
  mandar: Blob | null;
  bajar: Blob | null;
  historia: Blob | null;
}

/** Las mismas tres, cada una a su tiempo: Mandar se prende apenas está la suya. */
export type FotosEnCamino = { [Cual in keyof Fotos]: Promise<Blob | null> };

/** Por dónde salió lo que se compartió. */
export type Canal = "native" | "whatsapp" | "copy";

export interface ParaCompartir {
  tarjetas?: { rotulo: string; preparar: () => ParaCompartir }[];
  /** La línea y, si hay, el enlace en el renglón de abajo. */
  mensaje: string;
  /** Lo que copia Copiar enlace: el enlace, o los de las partes de un evento. Vacío si no hay ninguno. */
  enlace: string;
  /** Mandar lleva el mensaje solo, sin la foto: dice quién ganó. */
  soloEnlace?: true;
  /** Lo que se manda es la foto: sin ella, el mensaje solo no lleva a ningún lado. */
  soloFoto?: true;
  /** El nombre de los archivos, sin la extensión. */
  archivo: string;
  fotos: () => Promise<Fotos> | FotosEnCamino;
  /** Cuando llegan los premios que en la foto salieron en silueta, mientras `lugar` siga en la página. Dice si había alguno. */
  tarde?: (lugar: Node) => Promise<boolean>;
  /** Qué se ve en la foto, para quien no la ve. Sin él, la línea del mensaje. */
  alt?: string;
  /** Cuántos nombres abre ese enlace. Sin este dato, o con 0, no hay nada que decir. */
  nombres?: number;
  /** El enlace que va en un QR para comprobarlo. Vacío si no hay uno solo que lo abra entero. */
  qr?: string;
  /** Para ponerle un nombre al enlace de un evento, y el enlace sin él. Baja aparte (`nombre/en-compartir.ts`). */
  nombre?: NombreDelEvento;
  corto?: string;
  /** Se está mandando o copiando el enlace, en el mismo toque. */
  alMandar?: () => void;
}

/** Lo que recibe el video del mismo sorteo para montarse en esta pantalla (`video/panel.ts`). */
export interface PuenteDelVideo {
  dlg: HTMLDialogElement;
  caja: HTMLElement;
  lang: Lang;
  /** Lo que se comparte, cuando esté. Null si no se pudo preparar. */
  listo: Promise<ParaCompartir | null>;
  /** Se abrió para el video. */
  enVideo: boolean;
  alCompartir: (canal: Canal) => void;
  /** Lo dice sobre la foto, hasta la próxima acción. */
  decir: (texto: string) => void;
  /** Vuelve a abrir esta misma pantalla en el video. */
  reabrir: () => void;
  /** Este sorteo no va a tener video: se suelta el lugar de Foto o Video. */
  sinVideo: () => void;
}

export interface Paquete {
  /** Para el lector de pantalla: qué se está compartiendo. */
  titulo: string;
  /**
   * Con `"mandar"`, al quedar lista hace lo del botón que la abrió, sin otro toque: en un celular que comparte abre la hoja con la
   * cuadrada, y si no la baja. Lo usa la campaña: su botón compartía o bajaba la foto con un toque, y sigue así. La pantalla queda
   * abierta detrás, con la historia y lo demás.
   */
  alAbrir?: "mandar" | "video";
  /** Suma Foto o Video (#748), si este sorteo tiene video y el aparato lo puede armar. Sin él, la pantalla es la de siempre. */
  video?: Promise<((puente: PuenteDelVideo) => void) | null> | null;
  /** Arma lo que se comparte. Puede tardar unos segundos: la pantalla ya está abierta. */
  preparar: () => Promise<ParaCompartir>;
  alCompartir?: (canal: Canal) => void;
  /** Suma lo suyo a la pantalla, cada vez que se abre: también cuando vuelve a abrirse para el video (`compartir-mas.ts`). */
  alMostrar?: ((dlg: HTMLDialogElement) => void) | undefined;
}

/** Lo más que se espera a que se dibujen las fotos. Sin ellas se puede mandar el mensaje igual. */
export const PLAZO_DE_LAS_FOTOS = 60_000;
/** Lo más que la foto espera al video, si la pantalla se abrió para él. */
export const PLAZO_DEL_VIDEO = 15_000;
/** Hay teléfonos donde la hoja de compartir no avisa que se cerró: a este tiempo, o al volver a la página, el botón se suelta. */
export const PLAZO_DE_LA_HOJA = 20_000;
/** Lo que dura en la pantalla lo que acaba de pasar: copiado, bajada, la vertical en la compu. */
export const LO_QUE_DURA_EL_AVISO = 1_800;
/** Cuánto se queda la persona en una tarjeta antes de que se hagan sus fotos. */
export const HASTA_QUEDARSE = 250;
/**
 * Lo que se lee Pegá la foto antes de que WhatsApp Web tape la página, contado desde el toque. Menos de un segundo a propósito: Safari deja abrir otra
 * pestaña solo hasta un segundo después del toque, y con más se queda sin WhatsApp. El cartel sigue puesto al volver, con la foto
 * marcada, hasta el próximo toque.
 */
export const ANTES_DE_ABRIR_WHATSAPP = 700;

/** El texto de una clave en el idioma pedido. Si falta, la clave misma. */
function cad(lang: Lang, clave: string): string {
  const v = textos(lang)[clave];
  return typeof v === "string" ? v : clave;
}

/** Baja un archivo, como enlace temporal. */
export function descargar(f: File): void {
  const enlace = document.createElement("a");
  enlace.href = URL.createObjectURL(f);
  enlace.download = f.name;
  document.body.appendChild(enlace);
  enlace.click();
  enlace.remove();
  setTimeout(() => URL.revokeObjectURL(enlace.href), 30_000);
}

export const sePuedeCompartir = (datos: ShareData): boolean => {
  try {
    return typeof navigator.share === "function" && typeof navigator.canShare === "function" && navigator.canShare(datos);
  } catch {
    return false;
  }
};

/** Cómo terminó la hoja de compartir: salió, la cerraron, ya había otra abierta, o el navegador no dejó. */
export async function porLaHoja(datos: ShareData): Promise<"salio" | "cerrada" | "otra-abierta" | "no-dejo"> {
  try {
    await navigator.share(datos);
    return "salio";
  } catch (e) {
    const nombre = e instanceof DOMException ? e.name : "";
    return nombre === "AbortError" ? "cerrada" : nombre === "InvalidStateError" ? "otra-abierta" : "no-dejo";
  }
}

/**
 * Abre la hoja con un plazo: `alSoltar` corre una sola vez, cuando termina, al volver a la página o cuando pasa `PLAZO_DE_LA_HOJA`,
 * porque hay teléfonos que no avisan que se cerró. `fin` dice cómo terminó, aunque llegue tarde.
 */
export function hojaConPlazo(datos: ShareData, alSoltar: () => void): { fin: ReturnType<typeof porLaHoja>; soltar: () => void } {
  let suelta = false;
  const alVolver = (): void => {
    if (document.visibilityState === "visible") soltar();
  };
  const soltar = (): void => {
    if (suelta) return;
    suelta = true;
    clearTimeout(reloj);
    document.removeEventListener("visibilitychange", alVolver);
    alSoltar();
  };
  const reloj = setTimeout(soltar, PLAZO_DE_LA_HOJA);
  document.addEventListener("visibilitychange", alVolver);
  return { fin: porLaHoja(datos).finally(soltar), soltar };
}

const esperar = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));

/** Copia la foto al portapapeles, si el navegador deja. */
async function copiarFoto(foto: File): Promise<boolean> {
  if (typeof ClipboardItem !== "function" || !navigator.clipboard?.write) return false;
  try {
    await navigator.clipboard.write([new ClipboardItem({ "image/png": foto })]);
    return true;
  } catch {
    return false;
  }
}

let abierto: HTMLDialogElement | null = null;

const opcion = (dato: string, icono: string, rotulo: string): string =>
  `<button class="pco-op" type="button" ${dato} disabled><i data-ico="${icono}" aria-hidden="true"></i><span>${esc(rotulo)}</span></button>`;

/** La pantalla tiene guardado el lugar de Foto o Video. */
const CON_VIDEO = "pco-con-video";

/** Abre la pantalla de compartir y prepara las fotos y el mensaje. Reemplaza a la que estuviera abierta. */
export function abrirPantallaDeCompartir(p: Paquete, lang: Lang = getLang()): void {
  abierto?.close();
  const dlg = document.createElement("dialog");
  dlg.className = "cmp-dlg";
  dlg.setAttribute("aria-labelledby", "cmp-t");
  dlg.innerHTML =
    `<div class="pco-caja">` +
    `<h2 id="cmp-t" class="sr-only">${esc(p.titulo)}</h2>` +
    `<button class="pco-x" type="button" data-cerrar data-ico="cerrar" aria-label="${esc(cad(lang, "salaCerrar"))}"></button>` +
    `<div class="pco-foto" aria-busy="true"><div class="pco-espera"><div class="cortina-puntos" aria-hidden="true"><i></i><i></i><i></i></div>` +
    `<span class="sr-only">${esc(cad(lang, "cmpPreparando"))}</span></div></div>` +
    `<div class="pco-lado">` +
    `<p class="pco-ve" id="pco-ve" data-ico="ver" hidden></p>` +
    `<div class="pco-acciones">` +
    `<button class="primary pco-mandar" type="button" data-mandar data-ico="compartir" disabled><span>${esc(cad(lang, "cmpMandar"))}</span></button>` +
    `<div class="pco-tres">` +
    opcion("data-copiar", "enlace", cad(lang, "cmpCopiarEnlace")) +
    opcion("data-historia", "historia", cad(lang, "cmpHistoria")) +
    opcion("data-bajar", "descargar", cad(lang, "cmpBajarFoto")) +
    `</div></div>` +
    `<input class="pco-a-mano" type="text" readonly hidden aria-label="${esc(cad(lang, "cmpCopiarEnlace"))}" />` +
    `</div>` +
    `<div class="pco-aviso" role="status"></div>` +
    `</div>`;

  const q = <T extends HTMLElement>(sel: string): T => dlg.querySelector(sel) as T;
  const caja = q<HTMLElement>(".pco-foto");
  const mandarB = q<HTMLButtonElement>("[data-mandar]");
  const copiarB = q<HTMLButtonElement>("[data-copiar]");
  const historiaB = q<HTMLButtonElement>("[data-historia]");
  const bajarB = q<HTMLButtonElement>("[data-bajar]");
  const ve = q<HTMLElement>(".pco-ve");
  const aMano = q<HTMLInputElement>(".pco-a-mano");
  const aviso = q<HTMLElement>(".pco-aviso");

  let selector: HTMLSelectElement | undefined;
  let version = 0;
  const direcciones: string[] = [];
  let mandar: File | null = null;
  let paraBajar: File | null = null;
  let vertical: File | null = null;
  let mensaje = "";
  let enlace = "";
  let alt = "";
  let sinLaFoto = false;
  let saleElEnlace: () => void = () => undefined;
  /** La que se baja, cuando termine de dibujarse. */
  let laDeBajar: Promise<File | null> = Promise.resolve(null);

  /** Lo que acaba de pasar. `aLaVista`: sobre la foto, hasta la próxima acción. Si no, solo para el lector de pantalla: el botón ya lo muestra. */
  const decir = (texto: string, aLaVista = false): void => {
    aviso.replaceChildren();
    if (!texto) return;
    const linea = document.createElement("span");
    linea.className = aLaVista ? "pco-cartel" : "sr-only";
    if (aLaVista) linea.dataset.ico = "imagen";
    linea.textContent = texto;
    aviso.appendChild(linea);
  };

  const marcas = new Set<() => void>();
  /** Un ícono que ya hizo lo suyo lo muestra un momento, en su lugar. */
  const marcarHecho = (b: HTMLButtonElement, rotulo: string): void => {
    const icono = b.querySelector("i") as HTMLElement, texto = b.querySelector("span") as HTMLElement;
    if (b.dataset.hecho) return;
    const antes = { icono: icono.dataset.ico ?? "", texto: texto.textContent ?? "" };
    b.dataset.hecho = "1";
    icono.dataset.ico = "listo";
    texto.textContent = rotulo;
    decir(rotulo);
    const quitar = (): void => {
      if (!marcas.delete(quitar)) return;
      delete b.dataset.hecho;
      icono.dataset.ico = antes.icono;
      texto.textContent = antes.texto;
    };
    marcas.add(quitar);
    setTimeout(quitar, LO_QUE_DURA_EL_AVISO);
  };

  /** Una foto para la pantalla. */
  const imagenDeLaFoto = (f: File, clase: string): HTMLImageElement => {
    const img = document.createElement("img");
    const url = URL.createObjectURL(f);
    direcciones.push(url);
    img.src = url;
    img.className = clase;
    img.alt = alt || cad(lang, "cmpFotoAlt").replace("{m}", () => mensaje.split("\n")[0] ?? "");
    return img;
  };
  /** Las tres a la vez, para que cambiar de una a la otra sea en el acto. */
  const ponerFoto = (f: File, clase: string): void => void caja.appendChild(imagenDeLaFoto(f, clase));

  /** La vertical a la vista en el lugar de la cuadrada, o al revés. */
  const verVertical = (si: boolean): void => {
    dlg.classList.toggle("pco-vertical-a-la-vista", si && !!vertical);
  };
  /** La que se baja, sin QR, a la vista en el lugar de la que se manda. */
  const verLaBajada = (si: boolean): void => {
    dlg.classList.toggle("pco-bajar-a-la-vista", si && !!paraBajar);
  };

  /* Un segundo toque mientras la hoja está abierta haría fallar al primero: se espera a que termine, o a que el plazo la dé por ida. */
  let ocupada = false;
  const ocupar = (si: boolean): void => {
    ocupada = si;
    if (selector) selector.disabled = si;
  };
  let intento = 0;
  let soltar: () => void = () => undefined;

  /**
   * Abre la hoja con estos datos. Devuelve si hay que seguir por el otro camino: `false` si salió, si la cerraron o si ya hay un
   * intento más nuevo, así lo que falla tarde no baja ni abre nada por su cuenta.
   */
  const intentarLaHoja = async (datos: ShareData): Promise<boolean> => {
    const este = ++intento;
    ocupar(true);
    const hoja = hojaConPlazo(datos, () => {
      if (intento !== este) return;
      ocupar(false);
      verVertical(false);
    });
    soltar = hoja.soltar;
    const fin = await hoja.fin;
    if (intento !== este) return false;
    if (fin === "salio") p.alCompartir?.("native");
    return fin === "no-dejo" && dlg.isConnected;
  };

  /** Lo que dice el botón principal: lo que de verdad manda. */
  const rotularMandar = (): void => {
    mandarB.dataset.ico = frenado ? "mensaje" : "compartir";
    (mandarB.querySelector("span") as HTMLElement).textContent = cad(lang, frenado ? "tellWhatsapp" : sinLaFoto ? "cmpMandarEnlace" : "cmpMandar");
  };

  /** El navegador no dejó abrir WhatsApp: la foto, si va, ya está copiada o bajada, y el botón pasa a ser WhatsApp, que abre en el acto. */
  let frenado: { pegar: boolean } | null = null;
  const alAbrirWhatsapp = (abrio: boolean, pegar: boolean): void => {
    frenado = abrio ? null : { pegar };
    rotularMandar();
    if (abrio) p.alCompartir?.("whatsapp");
  };
  /** La foto que hay que pegar o adjuntar queda a la vista y marcada. */
  const pedirLaFoto = (pegar: boolean): void => {
    verLaBajada(!pegar);
    dlg.classList.add("pco-pegar");
    decir(cad(lang, pegar ? "cmpPega" : "cmpAdjunta"), true);
  };

  const mandarPorLaWeb = async (): Promise<void> => {
    if (sinLaFoto) {
      alAbrirWhatsapp(abrirWhatsapp(mensaje), false);
      if (frenado) return;
      // Un toque doble abre una sola pestaña.
      ocupar(true);
      await esperar(ANTES_DE_ABRIR_WHATSAPP);
      return ocupar(false);
    }
    if (frenado) {
      const { pegar } = frenado;
      if (mandar) pedirLaFoto(pegar);
      return alAbrirWhatsapp(abrirWhatsapp(mensaje), pegar);
    }
    ocupar(true);
    const desde = Date.now();
    try {
      const copiada = !!mandar && !esCelular() && (await copiarFoto(mandar));
      // Si no se pudo copiar, se baja la que no lleva QR: el mensaje ya trae el enlace, y la que queda en descargas se puede publicar.
      const adjunta = copiada ? null : (paraBajar ?? (await laDeBajar));
      if (adjunta) descargar(adjunta);
      if (copiada || adjunta) {
        pedirLaFoto(copiada);
        // El plazo corre desde el toque: lo que tardó en copiarse ya se descuenta.
        const queda = ANTES_DE_ABRIR_WHATSAPP - (Date.now() - desde);
        if (queda > 0) await esperar(queda);
      }
      alAbrirWhatsapp(abrirWhatsapp(mensaje), copiada);
    } finally {
      ocupar(false);
    }
  };

  const alMandar = async (): Promise<void> => {
    saleElEnlace();
    const datos: ShareData = mandar && !sinLaFoto ? { files: [mandar], text: mensaje } : { text: mensaje };
    if (frenado || !esCelular() || !sePuedeCompartir(datos)) return mandarPorLaWeb();
    if (await intentarLaHoja(datos)) await mandarPorLaWeb();
  };

  const alCopiar = async (): Promise<void> => {
    const actual = version;
    aMano.hidden = true;
    saleElEnlace();
    // Adentro del diálogo: lo de afuera no se puede seleccionar mientras está abierto.
    const ok = await copiarTexto(enlace, dlg);
    if (actual !== version) return;
    if (ok) {
      marcarHecho(copiarB, cad(lang, "copied"));
      p.alCompartir?.("copy");
      return;
    }
    // Sin portapapeles: el enlace queda a la vista, ya elegido, para copiarlo a mano.
    aMano.value = enlace;
    aMano.hidden = false;
    aMano.select();
  };

  const alHacerHistoria = async (): Promise<void> => {
    if (!vertical) return;
    verVertical(true);
    const datos: ShareData = { files: [vertical] };
    if (esCelular() && sePuedeCompartir(datos) && !(await intentarLaHoja(datos))) return;
    descargar(vertical);
    marcarHecho(historiaB, cad(lang, "cmpBajada"));
    verVertical(true);
    const este = intento;
    await esperar(LO_QUE_DURA_EL_AVISO);
    if (este === intento) verVertical(false);
  };

  /** Cada toque empieza de cero: lo que decía el anterior se va, y mientras hay una hoja abierta no hace nada. */
  const alTocar = (b: HTMLButtonElement, hacer: () => void): void =>
    b.addEventListener("click", () => {
      if (ocupada) return;
      intento++;
      decir("");
      dlg.classList.remove("pco-pegar");
      verVertical(false);
      verLaBajada(false);
      hacer();
    });

  alTocar(mandarB, () => void alMandar());
  alTocar(copiarB, () => void alCopiar());
  alTocar(historiaB, () => void alHacerHistoria());
  const alBajar = (): void => {
    if (!paraBajar) return;
    descargar(paraBajar);
    marcarHecho(bajarB, cad(lang, "cmpBajada"));
    verLaBajada(true);
    const este = intento;
    setTimeout(() => {
      if (este === intento) verLaBajada(false);
    }, LO_QUE_DURA_EL_AVISO);
  };
  alTocar(bajarB, alBajar);
  q<HTMLButtonElement>("[data-cerrar]").addEventListener("click", () => dlg.close());
  // Un clic en el fondo, fuera de la caja, cierra.
  cerrarAlTocarElFondo(dlg, () => dlg.close());
  dlg.addEventListener("close", () => {
    soltar();
    intento++;
    dlg.remove();
    for (const url of direcciones) URL.revokeObjectURL(url);
    if (abierto === dlg) abierto = null;
  });

  /** Sin foto, un ícono y no una frase: el botón de Mandar sigue y manda el mensaje solo. */
  const sinFoto = (): void => {
    caja.innerHTML = `<div class="pco-espera pco-sin-foto"><i data-ico="sinfoto" aria-hidden="true"></i><span class="sr-only">${esc(cad(lang, "cmpSinFoto"))}</span></div>`;
  };

  const preparado = p.preparar();
  // El lugar de Foto o Video se guarda desde el principio. Si al final no hay video se suelta, pero nunca con los botones ya prendidos:
  // se correrían abajo del dedo.
  dlg.classList.toggle(CON_VIDEO, !!p.video);
  const sinVideo = (): void => {
    if (caja.hasAttribute("aria-busy")) dlg.classList.remove(CON_VIDEO);
  };
  const montado = p.video?.then((montar) => {
    if (!dlg.isConnected) return;
    if (!montar) return sinVideo();
    montar({
      sinVideo,
      dlg, caja: q(".pco-caja"), lang, listo: preparado.catch(() => null), enVideo: p.alAbrir === "video",
      alCompartir: (canal) => p.alCompartir?.(canal), decir: (texto) => decir(texto, true), reabrir: () => abrirPantallaDeCompartir({ ...p, alAbrir: "video" }, lang),
    });
  }, sinVideo);
  const espera = caja.innerHTML;
  void (async () => {
    let listo: ParaCompartir;
    try {
      listo = await preparado;
    } catch {
      // Sin nada que compartir: los botones quedan apagados y se dice.
      if (dlg.isConnected) {
        caja.removeAttribute("aria-busy");
        sinFoto();
      }
      return;
    }
    if (!dlg.isConnected) return;
    const tarjetas = listo.tarjetas;
    if (tarjetas?.length) {
      const elegir = selector = document.createElement("select");
      elegir.className = "pco-a-mano";
      elegir.setAttribute("aria-label", cad(lang, "cmpElegirFoto"));
      elegir.add(new Option(cad(lang, "cmpGrupo")));
      for (const t of tarjetas) elegir.add(new Option(t.rotulo));
      ve.before(elegir);
      elegir.addEventListener("change", () => {
        const tarjeta = tarjetas[elegir.selectedIndex - 1];
        intento++;
        for (const quitar of marcas) quitar();
        decir("");
        dlg.classList.remove("pco-pegar");
        verVertical(false);
        verLaBajada(false);
        frenado = null;
        sinLaFoto = !!listo.soloEnlace;
        rotularMandar();
        mandar = paraBajar = vertical = null;
        mandarB.disabled = bajarB.disabled = historiaB.disabled = copiarB.disabled = true;
        ve.hidden = aMano.hidden = true;
        aMano.value = "";
        for (const x of [mandarB, copiarB]) x.removeAttribute("aria-describedby");
        caja.setAttribute("aria-busy", "true");
        caja.innerHTML = espera;
        for (const url of direcciones.splice(0)) URL.revokeObjectURL(url);
        // Con las flechas se pasa por varias: las fotos, que son tres, se hacen cuando se queda en una.
        const esta = ++version;
        setTimeout(() => {
          if (esta === version && dlg.isConnected) void mostrar(tarjeta?.preparar() ?? listo, !!tarjeta);
        }, HASTA_QUEDARSE);
      });
    }
    await mostrar(listo, false);
  })();

  async function mostrar(listo: ParaCompartir, individual: boolean): Promise<void> {
    const actual = ++version, inicio = intento;
    const vigente = (): boolean => actual === version && dlg.isConnected;
    dlg.classList.toggle("pco-individual", individual);
    ({ mensaje, enlace, alt = "", alMandar: saleElEnlace = () => undefined } = listo);
    sinLaFoto = !!listo.soloEnlace;
    rotularMandar();
    const pedirLasTres = () => {
      const pedidas = listo.fotos();
      const plazo = esperar(PLAZO_DE_LAS_FOTOS).then(() => null);
      const cual = (de: keyof Fotos, fin = ""): Promise<File | null> =>
        Promise.race([pedidas instanceof Promise ? pedidas.then((f) => f[de]) : pedidas[de], plazo])
          .catch(() => null)
          .then((png) => (png ? new File([png], `${listo.archivo}${fin}.png`, { type: "image/png" }) : null));
      return [cual("mandar", "-chat"), cual("bajar"), cual("historia", "-historia")] as const;
    };
    const primeras = pedirLasTres(), [laDeMandar, , laVertical] = primeras;
    laDeBajar = primeras[1];
    // Las otras dos llegan después, sin frenar a nadie: cada botón se prende con la suya. Si no salió la del chat, la que no lleva QR
    // es la que se ve y la que se manda: el mensaje ya trae el enlace.
    const primera = (await laDeMandar) ?? (await primeras[1]);
    // Tocaron Ver el video: hasta que esté su pantalla se sigue esperando. Con la foto y su Mandar, mandarían la foto creyendo que es el video.
    if (p.alAbrir === "video") await Promise.race([montado, esperar(PLAZO_DEL_VIDEO)]);
    // Otra elección o una ventana cerrada dejan sin efecto todas las fotos en camino.
    if (!vigente()) return;
    mandar = primera;
    caja.innerHTML = "";
    caja.removeAttribute("aria-busy");
    if (mandar) ponerFoto(mandar, "pco-png");
    else sinFoto();
    const queBaja = laDeBajar.then((f) => {
      if (!f || !vigente()) return;
      paraBajar = f;
      if (mandar) ponerFoto(f, "pco-png pco-png-bajar");
      bajarB.disabled = false;
    });
    void laVertical.then((f) => {
      if (!f || !vigente()) return;
      vertical = f;
      ponerFoto(f, "pco-png pco-png-vertical");
      historiaB.disabled = false;
    });
    // Un premio que salió en silueta llegó con la pantalla todavía abierta: las tres se hacen de nuevo, una sola vez, y entran juntas. Si ya se
    // tocó algún botón no se cambian: la que se ve es la que se mandó. Si algo falla, queda la que ya estaba.
    void (async () => {
      if (!(await Promise.all(primeras)).every(Boolean) || !vigente() || !(await listo.tarde?.(dlg)) || inicio !== intento) return;
      const nuevas = (await Promise.all(pedirLasTres())).filter((f) => f !== null), [m, b, v] = nuevas;
      // Con la ventana ya cerrada no se crean direcciones nuevas: nadie las soltaría.
      if (!m || !b || !v || inicio !== intento || !vigente()) return;
      const imagenes = nuevas.map((f, i) => imagenDeLaFoto(f, ["pco-png", "pco-png pco-png-bajar", "pco-png pco-png-vertical"][i] as string));
      await Promise.allSettled(imagenes.map(async (img) => img.decode()));
      if (inicio !== intento || !vigente()) return;
      [mandar, paraBajar, vertical] = [m, b, v];
      caja.replaceChildren(...imagenes);
    })().catch(() => undefined);
    // En la campaña y en la foto que manda quien ganó no hay otra cosa que mandar: sin la foto, una línea suelta por WhatsApp no lleva a
    // ningún lado. Se dice con palabras y Mandar queda apagado. Cerrar y volver a tocar la pide de nuevo.
    const soloLaFoto = (p.alAbrir === "mandar" || !!listo.soloFoto) && !enlace;
    mandarB.disabled = soloLaFoto && !mandar;
    if (mandarB.disabled) decir(cad(lang, "cmpSinFoto"), true);
    copiarB.disabled = !enlace;
    // Sin enlace no hay qué copiar: quedan dos íconos, y no uno que no hace nada.
    copiarB.hidden = !enlace;
    // Lo que abre el enlace se lee antes de tocar, y el lector de pantalla lo dice con los dos botones que lo mandan.
    const nombres = enlace ? (listo.nombres ?? 0) : 0;
    if (nombres) {
      ve.textContent = cad(lang, nombres === 1 ? "cmpVeListaUno" : "cmpVeLista").replace("{n}", String(nombres));
      ve.hidden = false;
      for (const x of [mandarB, copiarB]) x.setAttribute("aria-describedby", ve.id);
    }
    const { nombre, corto = enlace } = listo;
    if (nombre) {
      void conSalida(import("../nombre/en-compartir"), (m) => {
        if (!dlg.isConnected) return;
        const quitar = m.ponerEnCompartir(q(".pco-lado"), nombre, (clave) => cad(lang, clave), (url) => {
          mensaje = mensaje.split(enlace).join(url ?? corto);
          enlace = url ?? corto;
        });
        dlg.addEventListener("close", quitar);
      }, () => undefined);
    }
    // Si nadie movió el foco, va a la acción principal. En el video no está a la vista: el foco lo lleva su panel.
    const a = document.activeElement;
    if (!dlg.classList.contains("pco-en-video") && (a === dlg || a === q("[data-cerrar]") || a === document.body)) mandarB.focus({ preventScroll: true });
    // Lo del botón que la abrió, sin otro toque: la hoja en un celular que comparte, y si no, la foto se baja. Si la hoja no deja (el
    // permiso del toque puede vencer mientras se dibujan las fotos), también se baja: el toque nunca se queda sin respuesta.
    if (p.alAbrir === "mandar" && mandar) {
      const datos: ShareData = { files: [mandar], text: mensaje };
      if (!esCelular() || !sePuedeCompartir(datos) || (await intentarLaHoja(datos))) {
        await queBaja;
        alBajar();
      }
    }
  }

  document.body.appendChild(dlg);
  abierto = dlg;
  dlg.showModal();
  p.alMostrar?.(dlg);
}
