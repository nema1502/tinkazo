import "./qr-grande.css";
import { type Lang, getLang } from "../idioma";
import { mandarTexto } from "./mandar";
import { ocultarPunteroQuieto } from "./puntero";
import { pintarQr, pintarQrDelComprobante } from "./qr";
import { loQueDice } from "./qr-dicho";
import { type LoQueDiceElCodigo, type ParaQueEs, comoSeDice, darleElTeclado, loMarcado, SE_TOCO_SELLAR } from "./qr-tocar";
import { AVISO_EN_MARCHA, sorteoEnMarcha } from "./sorteo-en-marcha";

/**
 * Un código a pantalla completa (#854): blanco, con su margen, la frase de para qué es, Mandar y Cerrar. Lo abre `qr-tocar.ts` con el
 * toque de la persona. Con un sorteo en marcha no se abre, y si arranca uno se cierra: ese momento es de la sala. También se cierra si el
 * chico deja de ofrecerse (el pago llegó, el pase venció): nadie escanea un código que ya no vale.
 */

const TEXTOS: Record<Lang, { frase: Record<LoQueDiceElCodigo, string>; manda: Partial<Record<ParaQueEs, string>>; mandar: string; cerrar: string; copiado: string; noSalio: string }> = {
  es: {
    frase: {
      comprobar: "Escaneá y comprobá el sorteo",
      seguir: "Escaneá y seguí el sorteo",
      lista: "Escaneá y buscá tu nombre",
      anotarse: "Escaneá y anotate",
      pagar: "Escaneá y pagá con tu billetera",
      banco: "Escaneá y pagá con tu banco",
      cuenta: "Escaneá para mandar a esta cuenta",
      ejemplo: "Escaneá y mirá un sorteo",
    },
    manda: {
      comprobar: "Comprobá el sorteo acá: {enlace}",
      seguir: "Seguí el sorteo desde acá: {enlace}",
      lista: "Buscá tu nombre en la lista: {enlace}",
      anotarse: "Anotate acá: {enlace}",
      cuenta: "Esta es mi cuenta: {enlace}",
      ejemplo: "Mirá cómo es un sorteo: {enlace}",
    },
    mandar: "Mandar",
    cerrar: "Cerrar",
    copiado: "Copiado. Pegalo donde quieras",
    noSalio: "No salió. Probá otra vez",
  },
  en: {
    frase: {
      comprobar: "Scan it and check the draw",
      seguir: "Scan it and follow the draw",
      lista: "Scan it and find your name",
      anotarse: "Scan it and sign up",
      pagar: "Scan it and pay with your wallet",
      banco: "Scan it and pay with your bank",
      cuenta: "Scan it to send to this account",
      ejemplo: "Scan it and watch a draw",
    },
    manda: {
      comprobar: "Check the draw here: {enlace}",
      seguir: "Follow the draw here: {enlace}",
      lista: "Find your name on the list: {enlace}",
      anotarse: "Sign up here: {enlace}",
      cuenta: "This is my account: {enlace}",
      ejemplo: "See what a draw looks like: {enlace}",
    },
    mandar: "Send",
    cerrar: "Close",
    copiado: "Copied. Paste it anywhere",
    noSalio: "It did not go out. Try again",
  },
};

/** El de la portada, que también se lee en portugués (`src/idiomas/portada.ts`): el resto del sitio está en español y en inglés. */
const EN_PORTUGUES: (typeof TEXTOS)["es"] = {
  frase: { ...TEXTOS.es.frase, ejemplo: "Escaneie e veja um sorteio" },
  manda: { ejemplo: "Veja como é um sorteio: {enlace}" },
  mandar: "Enviar",
  cerrar: "Fechar",
  copiado: "Copiado. Cole onde quiser",
  noSalio: "Não deu certo. Tente de novo",
};

/** El lado del dibujo: lo más grande que entra con la frase y los botones. Acostado, van al lado. Con el zoom al doble, se desliza. */
export function ladoDelGrande(ancho: number, alto: number): number {
  const acostado = ancho > alto && alto < 620;
  const lado = acostado ? Math.min(alto - 32, ancho * 0.55) : Math.min(ancho - 32, alto - 232);
  return Math.round(Math.max(180, Math.min(900, lado)));
}

export interface LoQueSeAgranda {
  readonly desde: HTMLElement;
  readonly para: ParaQueEs;
  readonly dibujo: Element;
  readonly enlace: string;
}

/** Lo que se espera antes de cerrarse porque el chico se fue: a veces la página solo lo está volviendo a armar. */
export const POR_SI_VUELVE_MS = 400;

/** La página lo sacó o lo escondió. Lo que esconde la hoja de estilos no cuenta: al girar el celular, el chico puede no entrar. */
function seFue(e: Element): boolean {
  if (!e.isConnected) return true;
  for (let x: Element | null = e; x; x = x.parentElement) {
    if (x instanceof HTMLElement && (x.hidden || x.style.display === "none")) return true;
    if (x.tagName === "DIALOG" && !x.hasAttribute("open")) return true;
  }
  return false;
}

function boton(clase: string, marca: string, ico: string, dice: string): HTMLButtonElement {
  const b = document.createElement("button");
  b.type = "button";
  b.className = clase;
  b.dataset[marca] = "";
  b.dataset.ico = ico;
  b.textContent = dice;
  return b;
}

export function abrirEnGrande({ desde: tocado, para, dibujo: suyo, enlace: primero }: LoQueSeAgranda): void {
  let desde = tocado, dibujo = suyo;
  if (sorteoEnMarcha() || !desde.isConnected || document.querySelector("dialog.qr-grande")) return;
  const enPortugues = para === "ejemplo" && document.documentElement.lang.startsWith("pt"), tx = enPortugues ? EN_PORTUGUES : TEXTOS[getLang()];
  const d = document.createElement("dialog"), manda = tx.manda[para];
  d.className = "qr-grande";
  if (enPortugues) d.lang = "pt-BR";
  d.setAttribute("aria-labelledby", "qr-grande-t");
  const cuadro = document.createElement("div"), img = document.createElement("img"), lado = document.createElement("div"), h2 = document.createElement("h2"), botones = document.createElement("div"), estado = document.createElement("p");
  cuadro.className = "qr-grande-cuadro";
  img.alt = "";
  cuadro.append(img);
  h2.id = "qr-grande-t";
  /** Uno puede traer su propia frase (`data-qr-dice`): la de pagar no alcanza cuando además importa por dónde y cuánto. */
  const decir = (): void => void (h2.textContent = desde.dataset.qrDice ?? tx.frase[comoSeDice(para)]);
  decir();
  botones.className = "qr-grande-botones";
  const cerrar = boton("ghost", "cerrar", "cerrar", tx.cerrar), mandar = manda ? boton("primary", "mandar", "compartir", tx.mandar) : null;
  if (mandar) botones.append(mandar);
  botones.append(cerrar);
  estado.setAttribute("role", "status");
  lado.className = "qr-grande-lado";
  lado.append(h2, botones, estado);
  d.append(cuadro, lado);

  let enlace = primero;
  const pintar = (): void => {
    if (para === "banco") {
      // Su enlace es la imagen, ya hecha por quien cobra: se muestra tal cual, más grande.
      img.style.imageRendering = "auto";
      img.style.width = img.style.height = `${ladoDelGrande(innerWidth, innerHeight)}px`;
      img.src = enlace;
      return;
    }
    const cual = para === "comprobar" ? pintarQrDelComprobante : pintarQr;
    void cual(img, enlace, ladoDelGrande(innerWidth, innerHeight));
  };
  /** Dónde estaba, de adentro hacia afuera: si el chico ya no está, el teclado sigue en lo más cercano que quede. */
  const alrededor: Element[] = [];
  for (let x = desde.parentElement; x; x = x.parentElement) alrededor.push(x);
  // Un celular viejo no sabe de diálogos: se abre igual, encima de todo, y se cierra con el mismo botón.
  const sabe = typeof d.showModal === "function";
  const irse = (): void => void (sabe ? d.close() : d.dispatchEvent(new Event("close")));
  let porSiVuelve = 0;
  const mira = new MutationObserver(() => {
    // El enlace corto puede llegar con el grande abierto: el chico se vuelve a dibujar, y este también.
    const otro = loQueDice.get(dibujo);
    if (otro && otro !== enlace) {
      enlace = otro;
      pintar();
    }
    if (porSiVuelve || !seFue(desde)) return;
    porSiVuelve = window.setTimeout(() => {
      porSiVuelve = 0;
      if (!seFue(desde)) return;
      // La página se volvió a pintar y puso otro igual en su lugar: es el mismo código.
      const igual = [...document.querySelectorAll<HTMLElement>("[data-qr-tocar]")].find((e) => {
        const m = loMarcado(e);
        return m?.para === para && (m.enlace ?? loQueDice.get(m.dibujo)) === enlace && !seFue(e);
      });
      if (!igual) return irse();
      desde = igual;
      dibujo = loMarcado(igual)?.dibujo ?? igual;
      decir();
    }, POR_SI_VUELVE_MS);
  });
  const soltar = new AbortController(), en = { signal: soltar.signal }, soltarPuntero = ocultarPunteroQuieto(d);
  d.addEventListener("close", () => {
    soltar.abort();
    soltarPuntero();
    mira.disconnect();
    clearTimeout(porSiVuelve);
    darleElTeclado(null);
    d.remove();
    if (!seFue(desde)) return desde.focus({ preventScroll: true });
    const cerca = alrededor.filter((x) => !seFue(x)).flatMap((x) => [...x.querySelectorAll<HTMLElement>("button:not([disabled]), a[href]")]);
    cerca.find((b) => !seFue(b))?.focus({ preventScroll: true });
  }, { once: true });
  cerrar.addEventListener("click", irse);
  mandar?.addEventListener("click", () => {
    // Sin esperar nada antes: el teléfono abre su menú solo adentro del toque.
    void mandarTexto((manda ?? "").replace("{enlace}", () => enlace)).then((r) => {
      estado.textContent = r === "copy" ? tx.copiado : r === null ? tx.noSalio : "";
    });
  });
  // Se tocó Sellar, o el sorteo arranca: este momento es de la sala.
  document.addEventListener(SE_TOCO_SELLAR, irse, en);
  document.addEventListener(AVISO_EN_MARCHA, irse, en);
  document.addEventListener("tinkazo:show", irse, en);
  // En pantalla completa el navegador se queda con Escape: salir de ella cierra este, y lo de abajo sigue abierto.
  document.addEventListener("fullscreenchange", () => { if (!document.fullscreenElement) irse(); }, en);
  addEventListener("resize", pintar, en);
  mira.observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ["src", "hidden", "style", "open"] });
  darleElTeclado((e) => {
    // Recargar no es de esta ventana: con un sorteo en camino lo frena quien cuida el momento (`teclas-de-presentacion.ts`).
    if (e.key === "F5") return;
    e.stopImmediatePropagation();
    if (e.key !== "Escape") return;
    e.preventDefault();
    irse();
  });
  document.body.append(d);
  if (sabe) d.showModal();
  else d.setAttribute("open", "");
  pintar();
  cerrar.focus({ preventScroll: true });
}
