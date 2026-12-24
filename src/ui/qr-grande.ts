import "./qr-grande.css";
import { type Lang, getLang } from "../idioma";
import { mandarTexto } from "./mandar";
import { pintarQr, pintarQrDelComprobante } from "./qr";
import { loQueDice } from "./qr-dicho";
import { type ParaQueEs, darleElTeclado } from "./qr-tocar";
import { AVISO_EN_MARCHA, sorteoEnMarcha } from "./sorteo-en-marcha";

/**
 * Un código a pantalla completa (#854): blanco, con su margen, la frase de para qué es, Mandar y Cerrar. Lo abre `qr-tocar.ts` con el
 * toque de la persona. Con un sorteo en marcha no se abre, y si arranca uno se cierra: ese momento es de la sala.
 */

const TEXTOS: Record<Lang, { frase: Record<ParaQueEs, string>; manda: Partial<Record<ParaQueEs, string>>; mandar: string; cerrar: string; copiado: string; noSalio: string }> = {
  es: {
    frase: {
      comprobar: "Escaneá y comprobá el sorteo",
      seguir: "Escaneá y seguí el sorteo",
      lista: "Escaneá y buscá tu nombre",
      anotarse: "Escaneá y anotate",
      pagar: "Escaneá y pagá con tu billetera",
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

function boton(clase: string, marca: string, ico: string, dice: string): HTMLButtonElement {
  const b = document.createElement("button");
  b.type = "button";
  b.className = clase;
  b.dataset[marca] = "";
  b.dataset.ico = ico;
  b.textContent = dice;
  return b;
}

export function abrirEnGrande({ desde, para, dibujo, enlace: primero }: LoQueSeAgranda): void {
  if (sorteoEnMarcha() || !desde.isConnected || document.querySelector("dialog.qr-grande")) return;
  const tx = TEXTOS[getLang()], d = document.createElement("dialog"), manda = tx.manda[para];
  d.className = "qr-grande";
  d.setAttribute("aria-labelledby", "qr-grande-t");
  const cuadro = document.createElement("div"), img = document.createElement("img"), lado = document.createElement("div"), h2 = document.createElement("h2"), botones = document.createElement("div"), estado = document.createElement("p");
  cuadro.className = "qr-grande-cuadro";
  img.alt = "";
  cuadro.append(img);
  h2.id = "qr-grande-t";
  h2.textContent = tx.frase[para];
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
    const cual = para === "comprobar" ? pintarQrDelComprobante : pintarQr;
    void cual(img, enlace, ladoDelGrande(innerWidth, innerHeight));
  };
  // El enlace corto puede llegar con el grande abierto: el chico se vuelve a dibujar, y este también.
  const mira = new MutationObserver(() => {
    const otro = loQueDice.get(dibujo);
    if (!otro || otro === enlace) return;
    enlace = otro;
    pintar();
  });
  const soltar = new AbortController(), en = { signal: soltar.signal };
  const irse = (): void => d.close();
  d.addEventListener("close", () => {
    soltar.abort();
    mira.disconnect();
    darleElTeclado(null);
    d.remove();
    if (desde.isConnected) desde.focus({ preventScroll: true });
  }, { once: true });
  cerrar.addEventListener("click", irse);
  mandar?.addEventListener("click", () => {
    // Sin esperar nada antes: el teléfono abre su menú solo adentro del toque.
    void mandarTexto((manda ?? "").replace("{enlace}", () => enlace)).then((r) => {
      estado.textContent = r === "copy" ? tx.copiado : r === null ? tx.noSalio : "";
    });
  });
  // El sorteo arranca: este momento es de la sala.
  document.addEventListener(AVISO_EN_MARCHA, irse, en);
  document.addEventListener("tinkazo:show", irse, en);
  addEventListener("resize", pintar, en);
  if (dibujo instanceof HTMLImageElement) mira.observe(dibujo, { attributes: true, attributeFilter: ["src"] });
  darleElTeclado((e) => {
    e.stopImmediatePropagation();
    if (e.key !== "Escape") return;
    e.preventDefault();
    irse();
  });
  document.body.append(d);
  d.showModal();
  pintar();
  cerrar.focus({ preventScroll: true });
}
