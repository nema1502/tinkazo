import { getLang } from "../../i18n";
import type { Clave } from "../../personajes/clave";
import { figuraSvg } from "../../personajes/svg";
import { TONOS_DE_LA_PAGINA, TONOS_DE_LA_PAGINA_GANA } from "../../personajes/tonos";
import { cualPremio } from "../../premios-vivos/cual";
import { premioSvg } from "../../premios-vivos/svg";
import { dibujar, nodo } from "../mundo/piezas";
import { ts } from "./textos";

/**
 * Todos juntos (#773): cada quien con su premio, bailando, y si reemplazó a alguien, a quién. En un orden de turnos, en fila y con
 * su número, sin premio y sin el amarillo, que es de quien gana.
 */
export interface Ganador {
  readonly nombre: string;
  readonly clave: Clave | null;
  readonly premio: string;
  /** Su lugar, contando desde cero. */
  readonly lugar: number;
  /** A quién reemplaza. */
  readonly enLugarDe?: string;
  /** Su puesto en la lista de este show. */
  readonly persona?: number;
}

/** El número que separa a dos que se llaman igual no queda solo en otro renglón: va con su última palabra. */
export function conSuNumero(nombre: string): (string | HTMLElement)[] {
  const partes = nombre.split(" ");
  if (partes.length < 3 || !/^\(?\d+\)?$/.test(partes[partes.length - 1] as string)) return [nombre];
  return [`${partes.slice(0, -2).join(" ")} `, nodo("i", "sg-junto", partes.slice(-2).join(" "))];
}

export function tablaDeGanadores(ganadores: readonly Ganador[], op: { turnos?: boolean; noEsta?: ((k: number) => HTMLElement | null) | null } = {}): HTMLOListElement {
  const lista = nodo("ol", `sg-tabla${op.turnos ? " sg-turnos" : ""}`);
  // El orden importa: el lector dice el número de cada renglón.
  lista.setAttribute("role", "list");
  for (const [i, g] of ganadores.entries()) {
    const li = nodo("li"), figura = nodo("span", "sg-quien"), dice = nodo("div", "sg-dice");
    li.style.setProperty("--i", String(Math.min(i, 24)));
    dibujar(figura, figuraSvg(g.clave, "chico", undefined, op.turnos ? TONOS_DE_LA_PAGINA : TONOS_DE_LA_PAGINA_GANA));
    if (op.turnos) {
      const n = nodo("span", "sg-n", String(g.lugar + 1));
      n.setAttribute("aria-hidden", "true");
      li.append(n, figura);
      dice.append(nodo("span", "sr-only", ts("turno", { n: g.lugar + 1 })));
    } else {
      li.append(figura);
      if (g.premio) {
        const cosa = nodo("span", "sg-cosa");
        dibujar(cosa, premioSvg(cualPremio(g.premio, getLang())));
        li.append(cosa);
      }
    }
    // La clase de siempre: con ella los controles y la sala leen quiénes salieron.
    const suyo = nodo("b", "pantalla-nombre");
    suyo.append(...conSuNumero(g.nombre));
    dice.append(suyo);
    if (g.premio && !op.turnos) dice.append(nodo("span", "sg-premio", g.premio));
    if (g.enLugarDe) dice.append(nodo("em", "", ts("enLugarDe", { nombre: g.enLugarDe })));
    li.append(dice);
    const falta = op.noEsta?.(g.lugar);
    if (falta) li.append(falta);
    lista.append(li);
  }
  return lista;
}

/**
 * La letra más grande con que la tabla entra entera en su lugar, entre `piso` y `tope`. `cabe` prueba una letra. Si ni con el piso
 * entra, la tabla se recorre con el dedo.
 */
export function letraDeLaTabla(tope: number, piso: number, cabe: (px: number) => boolean): number {
  if (cabe(tope)) return tope;
  let a = piso, b = tope;
  while (b - a > 1) {
    const m = Math.floor((a + b) / 2);
    if (cabe(m)) a = m;
    else b = m;
  }
  return a;
}
