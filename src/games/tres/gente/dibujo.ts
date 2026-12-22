/** Las celdas de una pieza grande de la lista, cada una con su tono: 1 y 3 los de la pieza, 2 una línea y 4 la piel. */
import { celdas } from "../../../personajes/motor";
import { tonoDe } from "../../../personajes/partes";

export const dibujoDeLaLista = (grupo: string, cual: string): Map<number, number> => new Map([...celdas(48, grupo, cual)].map(([i, v]) => [i, tonoDe(v)]));
