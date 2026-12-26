import { conLargo } from "../../dom";
import { nombresDeLosEquipos } from "../../equipos/etiquetas";
import { nombresCortosDe } from "../../games/formas-de-nombre";
import { getLang, t } from "../../i18n";
import { cualPremio } from "../../premios-vivos/cual";
import { premioSvg } from "../../premios-vivos/svg";
import { app } from "../../state";
import { dichoDe } from "../quien-no-esta";
import { sorteoEnMarcha } from "../sorteo-en-marcha";
import { laSalaMira } from "../tapa-la-sala";
import { lasQueEntran, loQueSale, type Salida } from "./noche";
import { conSuPremio, montarPersona, type Persona } from "./persona";
import { animar, boton, decir, dibujar, enDosPartes, nodo, REBOTE } from "./piezas";
import { tx } from "./textos";
import type { Ventana } from "./ventana";

/**
 * La fila de quienes ya salieron (#773), arriba del escenario: cada premio con a quién le tocó, y los que faltan. Un toque abre a esa
 * persona (`persona.ts`). Baja aparte (`al-llegar.ts`). Si no llegó, quién ganó se ve igual: en el anuncio, y en Ver a todos.
 */
export interface Salieron {
  ventana: Ventana;
  /** La pinta y dice cuántos premios muestra. `ya`: el resultado se vio. */
  pintar(ya: boolean): number;
  soltar(): void;
}

export interface OpDeSalieron {
  hoja: HTMLElement;
  repisa: HTMLElement;
  clase: () => string;
  mandar: () => void;
  festejar: () => void;
  /** En el stand no hay premios: qué dice debajo de quien salió. */
  enVezDelPremio: () => string | undefined;
}

/** Hasta cuántos premios cada quien va en grande, arriba del escenario. */
const POCOS = 3;
/** Y hasta cuántos se los ve a todos juntos, sin correr la repisa. */
const VARIOS = 8;
/** Y hasta cuántas entran en la compu en dos filas. */
const EN_DOS_FILAS = 14;
/** Los que entran en la repisa. A todos se los ve en Ver a todos. */
const TOPE_DE_LA_REPISA = 30;
/** Quien ganó ese premio no está (`../quien-no-esta.ts`). Los de un sorteo de antes ya no se tocan. */
const falta = (s: Salida): boolean => !s.anterior && dichoDe(s.lugar) !== "";

export function montarSalieron(op: OpDeSalieron): Salieron {
  const salieron = nodo("div", "mu-repisa mu-salieron");
  salieron.id = "mundo-salieron";
  salieron.setAttribute("role", "group");
  decir(salieron, "yaSalieron", "aria");
  op.repisa.before(salieron);
  const persona: Persona = montarPersona(op.hoja, { mandar: op.mandar });
  let salidas: Salida[] = [], corto = nombresCortosDe([], []), pintadas = "", eran = -1, llegan = 0;

  function item(s: Salida, i: number): HTMLElement {
    // Lo que falta salir no lleva a ningún lado: se ve y se oye, y no es un botón.
    // En el stand nadie gana nada: se ve quién salió, y tampoco lleva a ningún lado.
    const enVez = op.enVezDelPremio(), b = s.quien && !enVez ? boton("mu-premio mu-salio") : nodo("span", s.quien ? "mu-premio mu-salio" : "mu-premio"), premio = s.premio.trim() || t("momMasPremio"), letrero = nodo("span", "mu-letrero"), varios = salidas.length > POCOS;
    b.dataset.i = String(i);
    b.style.setProperty("--pv-pausa", `${-((i * 1.3) % 4)}s`);
    if (s.quien) {
      if (!enVez) b.setAttribute("aria-label", (falta(s) ? `${t("ausenteBtnCorto")}. ` : "") + tx("yaSalio", { premio, nombre: s.quien.nombre }));
      // El número que separa a dos que se llaman igual va pegado a su apellido, nunca solo en otro renglón.
      letrero.append(conLargo(nodo("span", "mu-n", corto(s.quien.nombre).replace(/(\S \S+) (?=\(?\d+\)?$)/, "$1\u00a0"))), enDosPartes("mu-de-que", enVez ?? premio, varios));
      // Al lado de su nombre: su premio se sortea de nuevo al final.
      if (falta(s)) letrero.append(conLargo(nodo("span", "mu-de-que mu-falta", t("ausenteBtnCorto"))));
      b.append(conSuPremio(s, varios ? "chico" : "grande", "mu-levanta"), letrero);
    } else {
      b.setAttribute("role", "img");
      b.setAttribute("aria-label", tx("faltaSalir", { premio }));
      const cosa = nodo("span", "mu-cosa");
      cosa.setAttribute("aria-hidden", "true");
      dibujar(cosa, premioSvg(s.premio.trim() ? cualPremio(s.premio, getLang()) : "sorpresa"));
      b.append(cosa, enDosPartes("mu-n", premio, varios));
    }
    return b;
  }
  function pintarLoQueSalio(ya: boolean): void {
    // En un Amigo secreto el orden es el reparto, y en un orden de turnos no hay premios: su lista es la de siempre, en grande.
    const clase = op.clase(), todas = clase === "amigo" || clase === "turnos" ? [] : loQueSale(ya);
    salidas = lasQueEntran(todas, TOPE_DE_LA_REPISA);
    const ahora = JSON.stringify([getLang(), app.frozen !== null, salidas.map((s) => [s.lugar, falta(s), s.premio, s.anterior, s.quien?.nombre, s.quien?.clave, s.va])]);
    if (ahora === pintadas) return llegar();
    pintadas = ahora;
    const foco = salieron.contains(document.activeElement) ? (document.activeElement as HTMLElement).dataset.i : undefined, conQuien = todas.filter((s) => s.quien).length;
    // Con quienes ya salieron: después de un reemplazo no están en la lista, y salían con el nombre entero y cortado.
    corto = nombresCortosDe([...(app.frozen?.names ?? []), ...salidas.flatMap((s) => s.quien?.nombre ?? [])], nombresDeLosEquipos());
    salieron.replaceChildren(...salidas.map(item));
    salieron.classList.toggle("mu-pocos", salidas.length <= POCOS);
    salieron.classList.toggle("mu-varios", salidas.length > POCOS && salidas.length <= VARIOS);
    salieron.classList.toggle("mu-en-dos", salidas.length > VARIOS && salidas.length <= EN_DOS_FILAS);
    salieron.style.setProperty("--son", String(Math.max(1, salidas.length)));
    if (foco !== undefined) salieron.querySelector<HTMLElement>(`[data-i="${foco}"]`)?.focus({ preventScroll: true });
    if (conQuien !== eran) llegan = eran >= 0 && ya ? Math.max(0, conQuien - eran) : 0;
    eran = conQuien;
    llegar();
  }
  /**
   * Quien acaba de ganar llega a su lugar de un salto, y queda a la vista. Si salieron varios de una vez, el primero: la fila empieza por
   * él, y nadie queda cortado a su izquierda. Con el show encima se espera a que se cierre: nadie lo vería,
   * y medir la página en ese momento trababa la fiesta de quien ganó.
   */
  function llegar(): void {
    if (!llegan || laSalaMira()) return;
    const deAhora = salidas.flatMap((s, j) => (s.quien && !s.anterior ? [j] : [])), nuevo = salieron.children[deAhora[Math.max(0, deAhora.length - llegan)] ?? 0];
    llegan = 0;
    void animar(nuevo, [{ transform: "translateY(-70px) scale(.5)", opacity: 0 }, { transform: "none", opacity: 1 }], 460, { easing: REBOTE });
    nuevo?.scrollIntoView?.({ block: "nearest", inline: "center" });
    op.festejar();
  }
  salieron.addEventListener("click", (e) => {
    const b = (e.target as Element).closest<HTMLElement>("button"), s = salidas[Number(b?.dataset.i)];
    if (b && s) persona.abrir(s);
  });

  return {
    ventana: persona.ventana,
    pintar(ya) {
      pintarLoQueSalio(ya);
      // Lo que está arriba tampoco se abre desde el toque de sortear hasta el juego.
      salieron.toggleAttribute("inert", sorteoEnMarcha());
      salieron.hidden = salidas.length === 0;
      if (!laSalaMira()) persona.pintar(salidas);
      return salidas.length;
    },
    soltar() {
      persona.soltar();
      salieron.remove();
    },
  };
}
