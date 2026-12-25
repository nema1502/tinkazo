import type { Clave } from "../../personajes/clave";
import { copiaDelRetrato } from "../../personajes/retrato";
import { nodo } from "../mundo/piezas";
import { vanLosMunecos } from "./muneco";
import { munecosEnLaTabla } from "./munecos-del-final";

/** La cara de cada persona en la lista del Amigo secreto, que es la de la página. Baja con lo de después del resultado: sin ella la lista se lee y se usa igual. */
export function carasDelAmigo(c: { soltar: Array<() => void> }, tarjetas: HTMLElement, claves: readonly (Clave | null)[]): void {
  const van = vanLosMunecos(claves);
  tarjetas.querySelectorAll(".amigo-lista > li").forEach((li, i) => {
    const cara = nodo("span", "sg-quien"), muneco = van ? copiaDelRetrato(claves[i] ?? null) : null;
    if (muneco) cara.append(muneco);
    else cara.classList.add("sg-vacio");
    li.prepend(cara);
  });
  c.soltar.push(munecosEnLaTabla(tarjetas, claves, 0, false));
}
