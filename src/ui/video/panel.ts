import "../../premios-vivos/premios-vivos.css";
import "./video.css";
import { textos } from "../../idioma";
import { figuraSvg } from "../../personajes/svg";
import { cualPremio } from "../../premios-vivos/cual";
import { premioSvg } from "../../premios-vivos/svg";
import { nombresCortos } from "../../video/letra";
import type { Forma } from "../../video/tipos";
import { abrirWhatsapp, esCelular } from "../mandar";
import { ponerEntero, ponerPersona } from "../mundo/retratos";
import { ANTES_DE_ABRIR_WHATSAPP, descargar, hojaConPlazo, LO_QUE_DURA_EL_AVISO, sePuedeCompartir, type ParaCompartir, type PuenteDelVideo } from "../pantalla-compartir";
import { ponerBurbuja, sacarBurbuja } from "./burbuja";
import type { Festeja, VideoPosible } from "./datos";
import { CUADROS_DE_LA_TIRA, fabrica, type Estado, type Fabrica, type Pedido } from "./fabrica";
import { abrirEnElToque, soltarElSonido } from "./sonido-del-toque";
import { tv, type ClaveDelTexto } from "./textos";

/**
 * El video en la pantalla de compartir (#748): arriba, Foto o Video. Con un toque se arma y con otro se manda.
 *
 * Mientras se arma se ven los cuadros que van saliendo, con quien ganó festejando al lado y una tira que se va llenando: nunca una
 * barra. Se puede cancelar, o cerrar y seguir en la página: queda una burbuja que avisa. Cuando está, se reproduce ahí mismo.
 *
 * - Mandar: en el celular, la hoja de compartir del teléfono con el video y el mensaje. En la compu lo baja, abre WhatsApp Web con el
 *   mensaje escrito y dice que falta adjuntarlo.
 * - Si no sale, el enlace se manda con un toque.
 * - Con el video de este sorteo ya hecho, la pantalla se abre en él: es lo que acompaña al mensaje, y no cuenta quién ganó hasta el final.
 */

/** Lo más largo que puede ser el enlace para que un teléfono lea su QR en el video. El corto mide unos sesenta. */
const ENTRA_EN_EL_QR = 160;
/** Lo más que se espera al enlace, que va en el QR del video. Si llega después, el video se arma igual. */
export const PLAZO_DEL_ENLACE = 15_000;
/** Parado en el celular, acostado en la compu. */
const formaDeEntrada = (): Forma => (esCelular() ? "vertical" : "horizontal");
/** La forma que la persona eligió vale para los que siguen, mientras la página esté abierta. */
let elegida: Forma | null = null;
/** La clave del último video que se eligió: al volver a la pantalla sigue ahí, y no corta el que se estaba armando para pedir otro. */
let elegido = "";

const nodo = <K extends keyof HTMLElementTagNameMap>(que: K, clase = "", texto = ""): HTMLElementTagNameMap[K] => {
  const el = document.createElement(que);
  if (clase) el.className = clase;
  if (texto) el.textContent = texto;
  return el;
};
/** Un botón con su dibujo y su palabra. */
const boton = (clase: string, ico: string, dice: string): HTMLButtonElement => {
  const b = nodo("button", clase);
  b.type = "button";
  if (ico) b.dataset.ico = ico;
  b.append(nodo("span", "", dice));
  return b;
};
const rotular = (b: HTMLButtonElement, ico: string, dice: string): void => {
  b.dataset.ico = ico;
  (b.querySelector("span") as HTMLElement).textContent = dice;
};
/** Dibujos hechos por el sitio, con números y rutas: ningún texto de una persona entra acá. */
const dibujar = (el: HTMLElement, svg: string): HTMLElement => {
  const hecho = new DOMParser().parseFromString(svg, "image/svg+xml").documentElement;
  el.replaceChildren(document.importNode(hecho, true));
  return el;
};

/** Quien ganó, con los brazos en alto y su premio. Primero su figura y, apenas está, su muñeco: el resultado ya se vio. */
export function festejante(q: Festeja, clase: string, idioma: "es" | "en"): HTMLElement {
  const caja = nodo("span", clase);
  caja.setAttribute("aria-hidden", "true");
  const figura = dibujar(nodo("i", "vd-fig"), figuraSvg(q.clave, "grande", "gana"));
  ponerEntero(figura, q.clave, { pose: "gana", lado: 256, oro: true, ya: true });
  caja.append(figura);
  if (q.premio) caja.append(dibujar(nodo("i", "vd-cosa"), premioSvg(cualPremio(q.premio, idioma))));
  return caja;
}

/** Suma Foto o Video a la pantalla de compartir. `posibles`: los videos de este sorteo, el de todos primero. */
export function montarElVideo(p: PuenteDelVideo, posibles: readonly VideoPosible[], f: Fabrica = fabrica(), plazo = PLAZO_DEL_ENLACE): void {
  const [primero] = posibles;
  if (!primero) return;
  const { dlg, caja, lang } = p;
  /** No hay un enlace que entre en el QR: el sorteo no se podría comprobar desde el video. */
  let sinEnlace = false;
  /** Lo que se comparte se pudo preparar: la foto está, o está saliendo. */
  let hayFoto = false;
  let cerrada = false, reloj = 0;
  /** Se cierra para volver a abrirse en el video: el sonido que abrió ese toque es para la que viene. */
  let vuelve = false;
  /** En esta pantalla ya se pasó por Video. Quien la abrió para mandar la foto no toca lo que se arma por atrás. */
  let pasoPorVideo = false;
  /** La última vez que se tocó Mandar: lo que una hoja contesta tarde ya no baja ni abre nada. */
  let intento = 0;
  let cual = posibles.find((v) => v.clave === elegido) ?? primero, forma = elegida ?? formaDeEntrada(), listo: ParaCompartir | null = null, enVideo = false, url = "", ocupado = false, frenado = false;

  const que = nodo("div", "vd-que"), bFoto = boton("", "imagen", tv("foto")), bVideo = boton("", "video", tv("video"));
  que.setAttribute("role", "group");
  que.setAttribute("aria-label", tv("que"));
  que.append(bFoto, bVideo);

  const panel = nodo("section", "vd-panel"), escena = nodo("div", "vd-escena"), rayos = nodo("i", "vd-rayos"), quienes = nodo("div", "vd-quienes"), cine = nodo("div", "vd-cine");
  const tira = nodo("div", "vd-tira"), mandos = nodo("div", "vd-mandos"), dice = nodo("p", "vd-dice"), elige = nodo("div", "vd-elige"), cuales = nodo("div", "vd-cuales"), formas = nodo("div", "vd-formas"), ve = nodo("p", "pco-ve"), acciones = nodo("div", "vd-acciones");
  panel.setAttribute("aria-label", tv("video"));
  panel.hidden = true;
  rayos.setAttribute("aria-hidden", "true");
  tira.setAttribute("role", "progressbar");
  tira.setAttribute("aria-label", tv("armando"));
  tira.setAttribute("aria-valuemin", "0");
  tira.setAttribute("aria-valuemax", "100");
  tira.append(...f.tira);
  for (const c of [...f.tira, f.vista]) c.setAttribute("aria-hidden", "true");
  dice.setAttribute("role", "status");
  ve.dataset.ico = "ver";
  ve.hidden = true;
  escena.append(rayos, quienes, cine);
  elige.append(cuales, formas);
  mandos.append(dice, elige, ve, acciones);
  panel.append(escena, tira, mandos);

  /* ------------------------------------------------------- qué video y cómo */
  const grupo = <T,>(donde: HTMLElement, rotulo: ClaveDelTexto, opciones: readonly { valor: T; b: HTMLButtonElement }[], ahora: () => T, elegir: (v: T) => void): (() => void) => {
    donde.setAttribute("role", "group");
    donde.setAttribute("aria-label", tv(rotulo));
    const pintar = (): void => {
      for (const { valor, b } of opciones) b.setAttribute("aria-pressed", String(valor === ahora()));
    };
    for (const { valor, b } of opciones) {
      b.addEventListener("click", () => {
        if (valor === ahora() || ocupado) return;
        abrirEnElToque();
        elegir(valor);
        pintar();
        pedir();
      });
      donde.append(b);
    }
    pintar();
    return pintar;
  };
  grupo<Forma>(formas, "formas", (["vertical", "horizontal"] as const).map((v) => ({ valor: v, b: boton(`vd-forma vd-forma-${v}`, "", tv(v)) })), () => forma, (v) => (forma = elegida = v));
  if (posibles.length > 1) {
    // El mismo nombre corto con que sale en el video, que distingue a dos que se llaman igual. En un evento cada sorteo tiene su lista:
    // se acortan entre la gente de todas, que es la del primero.
    const todos = primero.sorteo.participantes, deTodos = nombresCortos(todos);
    const cortos = posibles.map((v) => (v.todos ? "" : (deTodos[todos.indexOf(v.quienes[0]?.nombre ?? "")] ?? v.quienes[0]?.nombre ?? "")));
    grupo(cuales, "cuales", posibles.map((v, i) => {
      const [quien] = v.quienes, corto = cortos[i] ?? "", otraVezElla = corto !== "" && cortos.indexOf(corto) !== cortos.lastIndexOf(corto);
      // Quien ganó dos premios tiene dos botones: los distingue el premio.
      const b = boton("vd-cual", v.todos ? "equipos" : "", v.todos ? tv("todos") : otraVezElla && quien?.premio ? `${corto}, ${quien.premio}` : corto);
      if (!v.todos && quien) {
        const cara = nodo("i", "vd-cara");
        cara.setAttribute("aria-hidden", "true");
        ponerPersona(cara, quien.clave, { lado: 34 });
        b.prepend(cara);
        if (quien.premio) b.setAttribute("aria-label", `${quien.nombre}, ${quien.premio}`);
      }
      return { valor: v, b };
    }), () => cual, (v) => {
      cual = v;
      elegido = v.clave;
    });
  } else cuales.hidden = true;

  /* ------------------------------------------------------------ armarlo */
  const claveDeAhora = (): string => `${cual.clave}|${forma}|${lang}`;
  /** Lo que está haciendo la fábrica es el video que se mira acá, y no otro que quedó de antes. */
  const esElDeAhora = (e: Estado): boolean => e.como !== "nada" && e.pedido.clave === claveDeAhora();
  /** Arranca el de ahora, o lo muestra si ya estaba. Espera al enlace, que va en el QR del video. */
  const pedir = (): void => {
    frenado = false;
    if (!listo && !sinEnlace) reloj ||= window.setTimeout(() => {
      sinEnlace = true;
      if (enVideo) pintar();
    }, plazo);
    pintar();
    if (!listo || sinEnlace) return;
    // Desde acá se mira en esta pantalla.
    sacarBurbuja();
    const pedido: Pedido = { clave: claveDeAhora(), forma, conJuego: cual.conJuego, sorteo: { ...cual.sorteo, idioma: lang, enlace: listo.qr ?? "" } };
    f.pedir(pedido);
  };

  /* --------------------------------------------------------- lo que se ve */
  const soltarUrl = (): void => {
    if (url) URL.revokeObjectURL(url);
    url = "";
  };
  const accion = (clase: string, ico: string, clave: ClaveDelTexto, alTocar: (b: HTMLButtonElement) => void): HTMLButtonElement => {
    const b = boton(clase, ico, tv(clave));
    b.addEventListener("click", () => alTocar(b));
    return b;
  };
  /** Con varios videos, el de cada premio lleva su número: en la carpeta de descargas se tienen que distinguir. */
  const numero = (): string => (posibles.indexOf(cual) > 0 ? `-${posibles.indexOf(cual)}` : "");
  const archivoDe = (blob: Blob): File => new File([blob], `${listo?.archivo ?? "tinkazo"}-video${numero()}${forma === "horizontal" ? "-horizontal" : ""}.mp4`, { type: "video/mp4" });

  const alMandar = async (blob: Blob, b: HTMLButtonElement): Promise<void> => {
    if (ocupado || !listo) return;
    const archivo = archivoDe(blob), { mensaje } = listo, datos: ShareData = { files: [archivo], text: mensaje }, este = ++intento;
    ocupado = true;
    try {
      if (!frenado && esCelular() && sePuedeCompartir(datos)) {
        const fin = await hojaConPlazo(datos, () => (ocupado = false)).fin;
        if (fin === "salio") p.alCompartir("native");
        if (fin !== "no-dejo" || este !== intento || cerrada) return;
        ocupado = true;
      }
      if (!frenado) {
        descargar(archivo);
        decir("adjunta");
        await new Promise((r) => setTimeout(r, ANTES_DE_ABRIR_WHATSAPP));
      }
      // Si el navegador no dejó abrir la pestaña, el video ya bajó y el botón pasa a ser WhatsApp.
      frenado = !abrirWhatsapp(mensaje);
      if (!frenado) p.alCompartir("whatsapp");
      if (b.isConnected) rotular(b, frenado ? "mensaje" : "compartir", tv(frenado ? "whatsapp" : "mandar"));
    } finally {
      if (este === intento) ocupado = false;
    }
  };

  const reproducir = (blob: Blob): void => {
    soltarUrl();
    url = URL.createObjectURL(blob);
    const v = nodo("video"), quieto = matchMedia("(prefers-reduced-motion: reduce)").matches;
    v.muted = true;
    v.loop = true;
    v.playsInline = true;
    v.autoplay = !quieto;
    v.src = url;
    v.setAttribute("aria-label", listo?.alt || tv("video"));
    // Sonido se prende y se apaga: el nombre no cambia, y si está prendido se ve y se dice.
    const voz = boton("vd-control vd-voz", "mudo", tv("sonido")), pausa = boton("vd-control vd-solo", "", "");
    voz.setAttribute("aria-label", tv("sonido"));
    voz.setAttribute("aria-pressed", "false");
    voz.addEventListener("click", () => {
      v.muted = !v.muted;
      voz.dataset.ico = v.muted ? "mudo" : "volumen";
      voz.setAttribute("aria-pressed", String(!v.muted));
      if (!v.muted && v.paused) void v.play().catch(() => undefined);
    });
    const alCambiar = (): void => {
      pausa.dataset.ico = v.paused ? "ver-video" : "pausa";
      pausa.setAttribute("aria-label", tv(v.paused ? "ver" : "pausa"));
    };
    const alternar = (): void => void (v.paused ? v.play().catch(() => undefined) : v.pause());
    pausa.addEventListener("click", alternar);
    v.addEventListener("click", alternar);
    v.addEventListener("play", alCambiar);
    v.addEventListener("pause", alCambiar);
    alCambiar();
    const controles = nodo("div", "vd-controles");
    controles.append(pausa, voz);
    // Si el navegador no lo reproduce acá, queda quien ganó festejando y se manda igual.
    v.addEventListener("error", () => {
      if (!v.isConnected) return;
      cine.replaceChildren();
      panel.dataset.como = "sin-verlo";
    });
    cine.replaceChildren(v, controles);
  };

  /** Lo que acaba de pasar, en el renglón de siempre. Vuelve solo a lo de antes si es de un momento. */
  const decir = (clave: ClaveDelTexto): void => {
    if (dice.textContent !== tv(clave)) dice.textContent = tv(clave);
    dice.classList.toggle("vd-cartel", clave === "adjunta");
  };

  const avanzar = (): void => {
    // Mientras se espera el enlace no hay avance que contar: la tira queda quieta y no se anuncia.
    const e = f.estado(), mio = esElDeAhora(e), k = !mio ? 0 : e.como === "armando" ? e.avance : e.como === "listo" ? 1 : 0, van = !mio ? -1 : e.como === "listo" ? CUADROS_DE_LA_TIRA : f.van();
    tira.toggleAttribute("inert", !mio);
    tira.setAttribute("aria-valuenow", String(Math.round(k * 100)));
    f.tira.forEach((c, i) => {
      c.classList.toggle("vd-salio", i < van);
      c.classList.toggle("vd-sigue", i === van);
    });
    escena.classList.toggle("vd-con-cuadros", van > 0);
  };

  let pintado = "";
  function pintar(): void {
    const e = f.estado(), mio = esElDeAhora(e), como = sinEnlace ? "fallo" : mio ? e.como : listo ? "armando" : "preparando", clave = `${como}|${claveDeAhora()}|${listo !== null}|${hayFoto}`;
    avanzar();
    if (clave === pintado) return;
    pintado = clave;
    const teniaFoco = acciones.contains(document.activeElement);
    panel.dataset.como = como;
    panel.dataset.forma = forma;
    quienes.dataset.van = String(Math.min(3, cual.quienes.length));
    quienes.replaceChildren(...cual.quienes.slice(0, 3).map((q) => festejante(q, "vd-gana", lang)));
    decir(como === "nada" ? "armando" : como === "fallo" && sinEnlace ? "sinEnlace" : como);
    if (como === "listo" && e.como === "listo") {
      reproducir(e.archivo);
      const mandar = accion("primary pco-mandar", "compartir", "mandar", (b) => void alMandar(e.archivo, b));
      // El mensaje lleva el enlace, que puede tardar más que un video ya hecho: hasta que llega no hay qué mandar.
      mandar.disabled = !listo;
      const bajar = accion("vd-tono", "descargar", "bajar", (b) => {
        descargar(archivoDe(e.archivo));
        rotular(b, "listo", tv("bajado"));
        setTimeout(() => rotular(b, "descargar", tv("bajar")), LO_QUE_DURA_EL_AVISO);
      });
      if (!ve.hidden) mandar.setAttribute("aria-describedby", ve.id);
      acciones.replaceChildren(mandar, bajar);
    } else {
      soltarUrl();
      cine.replaceChildren(f.vista);
      acciones.replaceChildren(
        ...(como === "fallo"
          ? hayFoto
            ? [accion("primary pco-mandar", "compartir", "elEnlace", mandarElEnlace), accion("vd-tono", "volver", "otraVez", otraVez)]
            : [accion("primary pco-mandar", "volver", "otraVez", otraVez)]
          : [
              // Sin el enlace todavía no se arma nada: no hay qué dejar andando por atrás.
              ...(como === "preparando" ? [] : [accion("vd-tono", "atras", "mientras", () => dlg.close())]),
              accion("vd-tono vd-cancelar", "cerrar", "cancelar", () => mostrar(false, true)),
            ]),
      );
    }
    // Con el video listo, a Mandar también va el foco de quien se quedó esperando en Video.
    if (teniaFoco || (como === "listo" && (document.activeElement === bVideo || document.activeElement === document.body))) acciones.querySelector("button")?.focus({ preventScroll: true });
  }

  /** Pasa a Foto o a Video. `dejar`: además se deja de armar. */
  const mostrar = (video: boolean, dejar = false): void => {
    const estaba = enVideo;
    // Cancelar mientras se prepara el enlace no toca otro video que venía de antes.
    if (dejar && esElDeAhora(f.estado())) f.dejar();
    enVideo = video;
    pasoPorVideo ||= video;
    dlg.classList.toggle("pco-en-video", video);
    panel.hidden = !video;
    bFoto.setAttribute("aria-pressed", String(!video));
    bVideo.setAttribute("aria-pressed", String(video));
    if (video) pedir();
    else if (estaba) {
      soltarUrl();
      cine.replaceChildren(f.vista);
      pintado = "";
      if (panel.contains(document.activeElement) || document.activeElement === document.body) bFoto.focus({ preventScroll: true });
    }
  };
  /** Sin el enlace se abre de nuevo, que lo vuelve a pedir. */
  const otraVez = (): void => {
    abrirEnElToque();
    if (!sinEnlace) return pedir();
    vuelve = true;
    p.reabrir();
  };
  /** El enlace sale con este mismo toque. Si la pantalla todavía se está preparando, queda a la vista con su Mandar. */
  const mandarElEnlace = (): void => {
    mostrar(false);
    const mandar = dlg.querySelector<HTMLButtonElement>("[data-mandar]");
    if (!mandar || mandar.disabled) return;
    mandar.focus({ preventScroll: true });
    mandar.click();
  };
  bFoto.addEventListener("click", () => mostrar(false));
  bVideo.addEventListener("click", () => {
    if (enVideo) return;
    abrirEnElToque();
    mostrar(true);
  });

  const dejarDeOir = f.oir((que) => {
    if (!enVideo) return;
    if (que === "cuadro") avanzar();
    // Se dejó desde afuera, porque arrancó otro sorteo: acá ya no se arma nada.
    else if (f.estado().como === "nada") mostrar(false);
    else pintar();
  });
  dlg.addEventListener("close", () => {
    cerrada = true;
    clearTimeout(reloj);
    dejarDeOir();
    soltarUrl();
    if (!vuelve) soltarElSonido();
    const e = f.estado();
    if (e.como !== "armando" || !esElDeAhora(e) || !pasoPorVideo) return;
    // Se cerró con el video a medias: sigue por atrás, y una burbuja lo cuenta. Quien lo miró y volvió a la foto no lo espera: se deja.
    // Quien abrió y cerró la foto sin pasar por Video deja todo como estaba, con su burbuja.
    if (enVideo) ponerBurbuja(f, cual.quienes[0] ?? null, p.reabrir);
    else f.dejar();
  });

  // Foto o Video se ve arriba de la foto, y en ese orden se recorre con el teclado y se lee en voz alta.
  caja.insertBefore(que, caja.querySelector(".pco-foto"));
  caja.append(panel);
  // Con los botones de la foto ya prendidos no se cambia la pantalla debajo del dedo.
  const yaEsta = f.estado().como === "listo" && esElDeAhora(f.estado()) && caja.querySelector(".pco-foto[aria-busy]") !== null, abreEnVideo = p.enVideo || yaEsta;
  mostrar(abreEnVideo);
  // Se abrió para el video: el foco va ahí, y no a Cerrar ni al Mandar de la foto, que quedó tapado. Si alguien ya lo movió, no.
  const foco = document.activeElement;
  if (abreEnVideo && (!foco || foco === document.body || foco === dlg || foco.matches("[data-cerrar], .pco-lado *"))) bVideo.focus({ preventScroll: true });
  void p.listo.then((l) => {
    if (cerrada) return;
    clearTimeout(reloj);
    hayFoto = l !== null;
    // Sin un enlace que entre en el QR no hay video: el sorteo no se podría comprobar desde ahí. Queda la foto. Si lo estaban
    // esperando se dice, y probar otra vez vuelve a pedir el enlace corto.
    if (!l?.qr || l.qr.length > ENTRA_EN_EL_QR) {
      if (enVideo) {
        sinEnlace = true;
        return pintar();
      }
      que.remove();
      panel.remove();
      return p.sinVideo();
    }
    // Si se había dejado de esperar y llegó igual, el video se arma.
    sinEnlace = false;
    listo = l;
    if (l.nombres) {
      const frase = textos(lang)[l.nombres === 1 ? "cmpVeListaUno" : "cmpVeLista"];
      ve.id = "vd-ve";
      ve.textContent = (typeof frase === "string" ? frase : "").replace("{n}", String(l.nombres));
      ve.hidden = false;
    }
    if (enVideo) pedir();
  });
}
