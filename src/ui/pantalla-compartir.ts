import "../iconos.css";
import "./pantalla-compartir.css";
import { esc } from "../dom";
import { getLang, textos, type Lang } from "../idioma";
import { copiarTexto } from "./copiar-texto";

/**
 * La pantalla de compartir: la foto, un botón y tres íconos. Es una sola para el resultado, los turnos, los equipos, un evento, Mis
 * sorteos, el celular de quien mira, la verificación y la campaña de una empresa: cada uno le pasa su mensaje y sus fotos.
 *
 * - Mandar: la cuadrada con el mensaje, por la hoja de compartir del aparato. Sin hoja, en la compu, copia la foto, abre WhatsApp
 *   Web con el texto escrito y dice que falta pegarla.
 * - Copiar enlace: el enlace solo, sin foto. No está si no hay enlace.
 * - Historia: la vertical, que se ve mientras se abre la hoja: nadie manda algo que no vio. En la compu se baja.
 * - Bajar la foto: la cuadrada sin QR, que se ve en el recuadro mientras dice que se bajó.
 *
 * La que se manda y la que se baja no se llaman igual: la del chat lleva el QR que abre la lista, y en la carpeta de descargas
 * tiene que distinguirse de la que se puede publicar.
 *
 * No hay ninguna frase fija. Lo que hay que saber sale cuando pasa: la primera vez que desde este equipo sale el enlace de cada
 * lista con nombres, antes de mandarlo la pantalla dice cuántos nombres muestra y pide el mismo toque otra vez. Una lista nueva,
 * como la de otra clase, lo vuelve a decir.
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

/** Por dónde salió lo que se compartió. */
export type Canal = "native" | "whatsapp" | "copy";

export interface ParaCompartir {
  /** La línea y, si hay, el enlace en el renglón de abajo. */
  mensaje: string;
  /** Lo que copia Copiar enlace: el enlace, o los de las partes de un evento. Vacío si no hay ninguno. */
  enlace: string;
  /** El nombre de los archivos, sin la extensión. */
  archivo: string;
  fotos: () => Promise<Fotos>;
  /** Cuántos nombres abre ese enlace. Sin este dato, o con 0, no hay nada que avisar. */
  nombres?: number;
}

export interface Paquete {
  /** Para el lector de pantalla: qué se está compartiendo. */
  titulo: string;
  /** Arma lo que se comparte. Puede tardar unos segundos: la pantalla ya está abierta. */
  preparar: () => Promise<ParaCompartir>;
  alCompartir?: (canal: Canal) => void;
}

/** Lo más que se espera a que se dibujen las fotos. Sin ellas se puede mandar el mensaje igual. */
export const PLAZO_DE_LAS_FOTOS = 60_000;
/** Hay teléfonos donde la hoja de compartir no avisa que se cerró: a este tiempo, o al volver a la página, el botón se suelta. */
export const PLAZO_DE_LA_HOJA = 20_000;
/** Lo que dura en la pantalla lo que acaba de pasar: copiado, bajada, la vertical en la compu. */
export const LO_QUE_DURA_EL_AVISO = 1_800;
/** Lo que se lee Pegá la foto antes de que WhatsApp Web tape la página. Menos de un segundo, para que el navegador lo deje abrir. */
export const ANTES_DE_ABRIR_WHATSAPP = 700;

/**
 * Donde queda anotado de qué enlaces ya se dijo que muestran la lista. Se guarda una huella corta de cada uno, nunca el enlace:
 * así cada lista nueva vuelve a avisar, y lo anotado no abre nada.
 */
const YA_SE_DIJO = "tinkazo.compartir.listas";
/** Cuántas huellas se recuerdan: las más viejas se van. */
const HUELLAS = 200;
const dichasEnEstaPagina = new Set<string>();

/** Una huella de 32 bits del enlace (FNV-1a): alcanza para reconocerlo en este equipo, no para rehacerlo. */
function huella(texto: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < texto.length; i++) h = Math.imul(h ^ texto.charCodeAt(i), 0x01000193) >>> 0;
  return h.toString(36);
}

function anotadas(): string[] {
  try {
    const v = JSON.parse(localStorage.getItem(YA_SE_DIJO) ?? "[]") as unknown;
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : [];
  } catch {
    return [];
  }
}

function yaSeDijo(enlace: string): boolean {
  const h = huella(enlace);
  return dichasEnEstaPagina.has(h) || anotadas().includes(h);
}

function anotarQueSeDijo(enlace: string): void {
  const h = huella(enlace);
  dichasEnEstaPagina.add(h);
  try {
    localStorage.setItem(YA_SE_DIJO, JSON.stringify([...anotadas().filter((x) => x !== h), h].slice(-HUELLAS)));
  } catch {
    /* sin memoria en este navegador: vale para esta visita */
  }
}

/** Para las pruebas: como un equipo que todavía no compartió nada. */
export function olvidarLoDicho(): void {
  dichasEnEstaPagina.clear();
}

/** El texto de una clave en el idioma pedido. Si falta, la clave misma. */
function cad(lang: Lang, clave: string): string {
  const v = textos(lang)[clave];
  return typeof v === "string" ? v : clave;
}

/** Baja un archivo, como enlace temporal. */
function descargar(f: File): void {
  const enlace = document.createElement("a");
  enlace.href = URL.createObjectURL(f);
  enlace.download = f.name;
  document.body.appendChild(enlace);
  enlace.click();
  enlace.remove();
  setTimeout(() => URL.revokeObjectURL(enlace.href), 30_000);
}

const esTactil = (): boolean => matchMedia("(pointer: coarse)").matches;

const sePuedeCompartir = (datos: ShareData): boolean => {
  try {
    return typeof navigator.share === "function" && typeof navigator.canShare === "function" && navigator.canShare(datos);
  } catch {
    return false;
  }
};

/** Cómo terminó la hoja de compartir: salió, la cerraron, ya había otra abierta, o el navegador no dejó. */
async function porLaHoja(datos: ShareData): Promise<"salio" | "cerrada" | "otra-abierta" | "no-dejo"> {
  try {
    await navigator.share(datos);
    return "salio";
  } catch (e) {
    const nombre = e instanceof DOMException ? e.name : "";
    return nombre === "AbortError" ? "cerrada" : nombre === "InvalidStateError" ? "otra-abierta" : "no-dejo";
  }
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
    `<div class="pco-acciones">` +
    `<button class="primary pco-mandar" type="button" data-mandar data-ico="compartir" disabled><span>${esc(cad(lang, "cmpMandar"))}</span></button>` +
    `<div class="pco-tres">` +
    opcion("data-copiar", "enlace", cad(lang, "cmpCopiarEnlace")) +
    opcion("data-historia", "historia", cad(lang, "cmpHistoria")) +
    opcion("data-bajar", "descargar", cad(lang, "cmpBajarFoto")) +
    `</div></div>` +
    `<div class="pco-paso" role="group" aria-labelledby="pco-ve" hidden>` +
    `<p class="pco-ve" id="pco-ve" data-ico="ver"></p>` +
    `<div class="pco-paso-fila"><button class="pco-volver" type="button" data-volver data-ico="volver" aria-label="${esc(cad(lang, "cmpVolver"))}"></button>` +
    `<button class="primary pco-mandar" type="button" data-seguir></button></div></div>` +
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
  const acciones = q<HTMLElement>(".pco-acciones");
  const paso = q<HTMLElement>(".pco-paso");
  const seguir = q<HTMLButtonElement>("[data-seguir]");
  const aMano = q<HTMLInputElement>(".pco-a-mano");
  const aviso = q<HTMLElement>(".pco-aviso");

  const direcciones: string[] = [];
  let mandar: File | null = null;
  let paraBajar: File | null = null;
  let vertical: File | null = null;
  let mensaje = "";
  let enlace = "";
  let nombres = 0;

  /** Lo que acaba de pasar. `aLaVista`: sobre la foto, hasta la próxima acción. Si no, solo para el lector de pantalla: el botón ya lo muestra. */
  const decir = (texto: string, aLaVista = false): void => {
    aviso.innerHTML = texto ? `<span class="${aLaVista ? "pco-cartel" : "sr-only"}"${aLaVista ? ' data-ico="imagen"' : ""}>${esc(texto)}</span>` : "";
  };

  /** Un ícono que ya hizo lo suyo lo muestra un momento, en su lugar. */
  const marcarHecho = (b: HTMLButtonElement, rotulo: string): void => {
    const icono = b.querySelector("i") as HTMLElement, texto = b.querySelector("span") as HTMLElement;
    if (b.dataset.hecho) return;
    const antes = { icono: icono.dataset.ico ?? "", texto: texto.textContent ?? "" };
    b.dataset.hecho = "1";
    icono.dataset.ico = "listo";
    texto.textContent = rotulo;
    decir(rotulo);
    setTimeout(() => {
      delete b.dataset.hecho;
      icono.dataset.ico = antes.icono;
      texto.textContent = antes.texto;
    }, LO_QUE_DURA_EL_AVISO);
  };

  /** Pone una foto en su lugar, ya decodificada para que cambiar de una a la otra sea en el acto. */
  const ponerFoto = (f: File, clase: string): HTMLImageElement => {
    const img = document.createElement("img");
    const url = URL.createObjectURL(f);
    direcciones.push(url);
    img.src = url;
    img.className = clase;
    img.alt = cad(lang, "cmpFotoAlt").replace("{m}", () => mensaje.split("\n")[0] ?? "");
    caja.appendChild(img);
    return img;
  };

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
  let intento = 0;
  let soltar: () => void = () => undefined;
  const alVolver = (): void => {
    if (document.visibilityState === "visible") soltar();
  };

  /**
   * Abre la hoja con estos datos. Devuelve si hay que seguir por el otro camino: `false` si salió, si la cerraron o si ya hay un
   * intento más nuevo, así lo que falla tarde no baja ni abre nada por su cuenta.
   */
  const intentarLaHoja = async (datos: ShareData, alCerrarla?: () => void): Promise<boolean> => {
    const este = ++intento;
    ocupada = true;
    const reloj = setTimeout(() => soltar(), PLAZO_DE_LA_HOJA);
    soltar = () => {
      if (intento !== este) return;
      ocupada = false;
      verVertical(false);
      clearTimeout(reloj);
      document.removeEventListener("visibilitychange", alVolver);
    };
    document.addEventListener("visibilitychange", alVolver);
    const fin = await porLaHoja(datos);
    if (intento !== este) return false;
    soltar();
    if (fin === "salio") p.alCompartir?.("native");
    if (fin === "cerrada") alCerrarla?.();
    return fin === "no-dejo" && dlg.isConnected;
  };

  /** En la compu la hoja puede no tener WhatsApp: si la cerraron sin mandar, el botón pasa a ser WhatsApp y va por la web. */
  let porLaWeb = false;

  const mandarPorLaWeb = async (): Promise<void> => {
    ocupada = true;
    try {
      const tactil = esTactil();
      const copiada = !!mandar && !tactil && (await copiarFoto(mandar));
      if (mandar && !copiada) descargar(mandar);
      const texto = encodeURIComponent(mensaje);
      if (mandar) {
        decir(cad(lang, copiada ? "cmpPega" : "cmpAdjunta"), true);
        await esperar(ANTES_DE_ABRIR_WHATSAPP);
      }
      window.open(tactil ? `https://wa.me/?text=${texto}` : `https://web.whatsapp.com/send?text=${texto}`, "_blank", "noopener");
      p.alCompartir?.("whatsapp");
    } finally {
      ocupada = false;
    }
  };

  const alMandar = async (): Promise<void> => {
    const datos: ShareData = mandar ? { files: [mandar], text: mensaje } : { text: mensaje };
    if (porLaWeb || !sePuedeCompartir(datos)) return mandarPorLaWeb();
    const otroCamino = await intentarLaHoja(datos, () => {
      if (esTactil()) return;
      porLaWeb = true;
      mandarB.dataset.ico = "mensaje";
      (mandarB.querySelector("span") as HTMLElement).textContent = cad(lang, "tellWhatsapp");
    });
    if (otroCamino) await mandarPorLaWeb();
  };

  const alCopiar = async (): Promise<void> => {
    aMano.hidden = true;
    // Adentro del diálogo: lo de afuera no se puede seleccionar mientras está abierto.
    if (await copiarTexto(enlace, dlg)) {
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
    if (esTactil() && sePuedeCompartir(datos) && !(await intentarLaHoja(datos))) return;
    descargar(vertical);
    marcarHecho(historiaB, cad(lang, "cmpBajada"));
    verVertical(true);
    const este = intento;
    await esperar(LO_QUE_DURA_EL_AVISO);
    if (este === intento) verVertical(false);
  };

  /**
   * El paso de antes, la primera vez que sale el enlace de esta lista desde este equipo: cuántos nombres muestra, con el mismo
   * botón que se tocó. Volver le devuelve el foco a ese botón.
   */
  let pendiente: (() => void) | null = null;
  let origen: HTMLButtonElement = mandarB;
  const conLaListaAvisada = (boton: HTMLButtonElement, hacer: () => void): void => {
    if (!nombres || yaSeDijo(enlace)) return hacer();
    pendiente = hacer;
    origen = boton;
    q<HTMLElement>(".pco-ve").textContent = cad(lang, "cmpVeLista").replace("{n}", String(nombres));
    seguir.textContent = boton.querySelector("span")?.textContent ?? "";
    acciones.hidden = true;
    paso.hidden = false;
    seguir.focus({ preventScroll: true });
  };
  const cerrarElPaso = (foco: HTMLElement): void => {
    paso.hidden = true;
    acciones.hidden = false;
    pendiente = null;
    foco.focus({ preventScroll: true });
  };

  /** Cada toque empieza de cero: lo que decía el anterior se va, y mientras hay una hoja abierta no hace nada. */
  const alTocar = (b: HTMLButtonElement, hacer: () => void): void =>
    b.addEventListener("click", () => {
      if (ocupada) return;
      intento++;
      decir("");
      verVertical(false);
      verLaBajada(false);
      hacer();
    });

  alTocar(mandarB, () => conLaListaAvisada(mandarB, () => void alMandar()));
  alTocar(copiarB, () => conLaListaAvisada(copiarB, () => void alCopiar()));
  alTocar(historiaB, () => void alHacerHistoria());
  alTocar(bajarB, () => {
    if (!paraBajar) return;
    descargar(paraBajar);
    marcarHecho(bajarB, cad(lang, "cmpBajada"));
    verLaBajada(true);
    const este = intento;
    setTimeout(() => {
      if (este === intento) verLaBajada(false);
    }, LO_QUE_DURA_EL_AVISO);
  });
  seguir.addEventListener("click", () => {
    const hacer = pendiente;
    anotarQueSeDijo(enlace);
    cerrarElPaso(origen);
    hacer?.();
  });
  q<HTMLButtonElement>("[data-volver]").addEventListener("click", () => cerrarElPaso(origen));
  q<HTMLButtonElement>("[data-cerrar]").addEventListener("click", () => dlg.close());
  // Un clic en el fondo, fuera de la caja, cierra.
  dlg.addEventListener("click", (e) => {
    if (e.target === dlg) dlg.close();
  });
  dlg.addEventListener("close", () => {
    soltar();
    intento++;
    dlg.remove();
    for (const url of direcciones) URL.revokeObjectURL(url);
    if (abierto === dlg) abierto = null;
  });

  const sinFoto = (): void => {
    caja.innerHTML = `<p class="pco-espera">${esc(cad(lang, "cmpSinFoto"))}</p>`;
  };

  void (async () => {
    let listo: ParaCompartir;
    try {
      listo = await p.preparar();
    } catch {
      // Sin nada que compartir: los botones quedan apagados y se dice.
      if (dlg.isConnected) {
        caja.removeAttribute("aria-busy");
        sinFoto();
      }
      return;
    }
    const nada: Fotos = { mandar: null, bajar: null, historia: null };
    const fotos = await Promise.race([listo.fotos().catch(() => nada), esperar(PLAZO_DE_LAS_FOTOS).then(() => nada)]);
    // Si se cerró mientras tanto, no hay nada que pintar.
    if (!dlg.isConnected) return;
    ({ mensaje, enlace } = listo);
    nombres = listo.nombres ?? 0;
    const archivo = (png: Blob | null, fin = ""): File | null => (png ? new File([png], `${listo.archivo}${fin}.png`, { type: "image/png" }) : null);
    mandar = archivo(fotos.mandar, "-chat");
    paraBajar = archivo(fotos.bajar);
    vertical = archivo(fotos.historia, "-historia");
    caja.innerHTML = "";
    caja.removeAttribute("aria-busy");
    if (mandar) ponerFoto(mandar, "pco-png");
    else sinFoto();
    if (paraBajar && mandar) ponerFoto(paraBajar, "pco-png pco-png-bajar");
    if (vertical) ponerFoto(vertical, "pco-png pco-png-vertical");
    mandarB.disabled = false;
    bajarB.disabled = !paraBajar;
    historiaB.disabled = !vertical;
    copiarB.disabled = !enlace;
    // Sin enlace no hay qué copiar: quedan dos íconos, y no uno que no hace nada.
    copiarB.hidden = !enlace;
    // Si nadie movió el foco, va a la acción principal.
    const a = document.activeElement;
    if (a === dlg || a === q("[data-cerrar]") || a === document.body) mandarB.focus({ preventScroll: true });
  })();

  document.body.appendChild(dlg);
  abierto = dlg;
  dlg.showModal();
}
