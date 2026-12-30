/**
 * La caja de Tu cuenta (#849): invita, dice cómo va o muestra que ya está. Mientras no se sabe, su lugar queda guardado y vacío, así nada
 * se corre cuando llega. Si a los tres segundos no se supo, el lugar se cierra y no se dice nada: nadie vino a Tu cuenta por esto.
 *
 * El hueco del prendedor en el pecho de tu personaje sale de la hoja de estilos, según `data-pin`.
 */
import "./tarjeta.css";
import { enPlenoMomento } from "../ingreso/resultado-cerrado";
import { AVISO_MOMENTO } from "../ingreso/tecla";
import { esFinal, loQueSigue, seSigueDeAhi, tarjetaDe, type Tarjeta, type Visto } from "./estado";
import { alAbrirElJuego } from "./enganche";
import { losQueSeAbren } from "./juegos";
import { onLangChange } from "../i18n";
import { decirAhoraNo, marcasDe } from "./marcas";
import type { Pantalla } from "./pantalla";
import { AVISO, estaApagado, estaFrenado, loUltimo, mirarLaLista, preguntar } from "./seguir";
import type { Quien } from "./servicio";
import { idioma, mesYAno, tx, type Clave } from "./textos";
import prendedor from "./prendedor.webp";

export const ESPERA_MS = 3_000;

const nodo = (etiqueta: string, clase = "", ...adentro: (Node | string)[]): HTMLElement => {
  const x = document.createElement(etiqueta);
  if (clase) x.className = clase;
  x.append(...adentro);
  return x;
};
const imagen = (src: string, className = ""): HTMLElement => Object.assign(document.createElement("img"), { className, src, alt: "" });
const pin = (): HTMLElement => imagen(prendedor, "cf-pin");
const dibujo = (medio: boolean): HTMLElement => nodo("div", medio ? "cf-medio" : "", pin());
const boton = (clase: string, texto: string | (string | Node)[], alTocar: () => void): HTMLElement => {
  const b = nodo("button", clase, ...[texto].flat()) as HTMLButtonElement;
  b.type = "button";
  b.addEventListener("click", alTocar);
  return b;
};

/**
 * La caja de la última vez que se abrió Tu cuenta. Se pinta también mientras está fuera de la página: Mis dólares y Mis aparatos la sacan
 * por un rato, y al volver tiene que decir lo de ahora. Los avisos se oyen una sola vez, porque el del idioma no se puede soltar.
 */
let alDia: (() => void) | null = null, oyendo = false;
function oir(): void {
  if (oyendo) return;
  oyendo = true;
  for (const a of [AVISO, AVISO_MOMENTO]) document.addEventListener(a, () => alDia?.());
  onLangChange(() => alDia?.());
}

/** Llena la caja de quien está mirando su cuenta, y la mantiene al día mientras siga en la página. */
export function montar(caja: HTMLElement, q: Quien): void {
  let pintada = "", cerrado = false;
  caja.tabIndex = -1;

  const abrir = (p?: Pantalla): void => {
    if (enPlenoMomento()) return pintar();
    // Con lo de quien ya la verificó también abajo, la ventana no se abre vacía.
    void Promise.all([import("./ventana"), loUltimo(q.persona)?.estado === "lista" ? import("./hecha") : null]).then(([m]) => (p ? m.abrirVentana(q, p) : m.abrirLoQueToca(q))).catch(() => undefined);
  };
  const continuar = (): void => void import("./ventana").then((m) => m.continuar(q)).catch(() => undefined);
  const ahoraNo = (): void => {
    decirAhoraNo(q.persona);
    pintar();
  };
  const conPin = (t: string, p: string, medio: boolean, izquierda = true): HTMLElement => {
    const dice = nodo("div", "", nodo("h3", "", t), nodo("p", "", p));
    return nodo("div", izquierda ? "cf-arriba cf-izq" : "cf-arriba", ...(izquierda ? [dibujo(medio), dice] : [dice, dibujo(medio)]));
  };
  const chicos = (...b: HTMLElement[]): HTMLElement => nodo("div", "cf-chicos", ...b);
  const chata = (que: Clave, p: Pantalla): HTMLElement => boton("cf-chata", tx(que), () => abrir(p));

  function vista(t: Tarjeta, v: Visto): HTMLElement[] {
    if (t === "chico") return [chicos(boton("cf-chata", [pin(), tx("t")], () => abrir()))];
    if (t === "sinhacer") return [nodo("section", "cf-tarjeta", conPin(tx("t"), tx("p"), false, false), boton("cf-tecla", tx("vamos"), () => abrir()), boton("cf-suelto", tx("no"), ahoraNo))];
    if (t === "mitad") return [nodo("section", "cf-tarjeta", conPin(tx("mitad"), tx(seSigueDeAhi(v) ? "mitadp" : "mitad2p"), true), boton("cf-tecla", tx("seguir"), continuar), boton("cf-suelto", tx("no"), ahoraNo))];
    if (t === "volver") {
      const s = loQueSigue(v), otra = s?.estado === "volver" && s.falta === "comparar";
      return [nodo("section", "cf-tarjeta cf-hecha", conPin(tx(otra ? "volver2" : "volver"), tx(otra ? "volver2p" : "volverp"), true), boton("cf-tecla", tx("seguir"), () => abrir("volver")))];
    }
    if (t === "espera") {
      const s = nodo("section", "cf-tarjeta cf-hecha", conPin(tx("casi"), tx("casip"), true));
      s.setAttribute("role", "status");
      // Quizá volvió antes de terminar allá: con su enlace todavía bueno, puede seguir.
      return seSigueDeAhi(v) ? [s, chicos(boton("cf-chata", tx("sigo"), continuar))] : [s];
    }
    const dia = v.estado === "lista" ? mesYAno(v.dia) : "", abre = alAbrirElJuego();
    if (t === "sinnombre") return [nodo("section", "cf-tarjeta cf-hecha", conPin(tx("sinNombre"), dia, false)), chicos(chata("poner", "que"), chata("borrarTodo", "borrar"))];
    const juegos = losQueSeAbren().map((j) => boton("cf-carrera", [imagen(j.tarjeta), nodo("b", "", j.nombre[idioma()])], () => {
      if (enPlenoMomento()) return pintar();
      caja.closest(".modal-card")?.querySelector<HTMLElement>(".acct-x")?.click();
      abre?.(j.id);
    }));
    return [nodo("section", "cf-tarjeta cf-hecha", conPin(tx("conf"), dia, false)), chicos(chata("cambiar", "mostrar")), ...(abre && juegos.length ? [nodo("div", `cf-par${juegos.length === 1 ? " cf-una" : ""}`, ...juegos)] : [])];
  }

  function pintar(): void {
    const v = loUltimo(q.persona);
    // En pleno sorteo no se ofrece nada. El lugar que se cerró no se vuelve a abrir en la cara de quien mira.
    if (estaApagado(q.persona) || cerrado || enPlenoMomento()) {
      if (caja.contains(document.activeElement)) caja.closest<HTMLElement>(".modal-card")?.focus({ preventScroll: true });
      caja.hidden = true;
      return;
    }
    if (!v) return;
    const { ahoraNo: no, volvio } = marcasDe(q.persona), t = tarjetaDe(v, { ahoraNo: no === true, volvio: volvio === true, frenado: estaFrenado(q.persona) }), ahora = JSON.stringify([t, v, idioma(), alAbrirElJuego() !== null]);
    caja.hidden = false;
    if (ahora === pintada) return;
    pintada = ahora;
    const teniaElFoco = caja.contains(document.activeElement);
    caja.dataset.esta = t;
    // Lo que tu personaje lleva en el pecho.
    caja.dataset.pin = v.estado === "lista" ? "puesto" : "hueco";
    // Primero la imagen, y en su lugar el que va tejido en su pecho, si este aparato puede.
    void import("./tejido").then((m) => m.alDia(caja)).catch(() => undefined);
    caja.style.minHeight = "";
    caja.replaceChildren(...vista(t, v));
    if (teniaElFoco) (caja.querySelector("button") ?? caja).focus({ preventScroll: true });
  }

  /** Volvió de la página de Didit y el resultado llegó, o llega, con Tu cuenta abierta. */
  function loQueFalta(): void {
    const v = loUltimo(q.persona);
    if (!v || enPlenoMomento()) return;
    const { volvio, fiesta } = marcasDe(q.persona);
    if (v.estado === "lista" && v.nombre && v.mostrar === null && !fiesta) abrir("momento");
    else if (volvio && !esFinal(v)) void import("./ventana").then((m) => m.esperarElResultado(q)).catch(() => undefined);
    else if (volvio) abrir();
  }

  mirarLaLista();
  oir();
  alDia = pintar;
  pintar();
  if (caja.hidden) return;
  const tope = setTimeout(() => {
    if (loUltimo(q.persona)) return;
    cerrado = true;
    pintar();
  }, ESPERA_MS);
  void preguntar(q).then((r) => {
    clearTimeout(tope);
    if (cerrado) return;
    if (r.tipo !== "visto" && !loUltimo(q.persona)) cerrado = true;
    pintar();
    if (caja.isConnected && !cerrado) loQueFalta();
  });
}
