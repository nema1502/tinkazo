import { topeDeGanadores } from "../../stellar/config";
import { fijoPorCampana, ganadoresPedidos } from "../ganadores";
import { escribirLosRenglones, filasDeLoEscrito, renglonesDeLosLugares, topeDeFilas, totalDe, type Renglon } from "../momentos/premios-filas";
import { premiosDeLaReserva } from "../premios";

/**
 * Los premios, leídos y escritos donde viven (#773): el primero en `#prize`, los demás en su lugar y cuántos ganan en `#nw`. La
 * ventana no guarda una copia: cada vez los lee de acá y acá los escribe, con los mismos avisos que un renglón de la mesa, que se
 * vuelve a leer solo. Así el sello, el borrador, el resumen y los avisos de siempre siguen valiendo.
 */
export type Premio = Pick<Renglon, "premio" | "cuantos">;

const campo = (id: string): HTMLInputElement | null => {
  const el = document.getElementById(id);
  return el instanceof HTMLInputElement ? el : null;
};

/** Lo elegido, del mayor al último. Sin nada escrito y con un solo ganador no hay premios. */
export function leerPremios(): Premio[] {
  const todos = renglonesDeLosLugares(filasDeLoEscrito(campo("prize")?.value ?? "", premiosDeLaReserva(), ganadoresPedidos()));
  return todos.length === 1 && todos[0]?.premio.trim() === "" && todos[0].cuantos === 1 ? [] : todos;
}

/** Los premios los puso una campaña, o se está sellando: se miran y no se tocan. */
export const premiosFijos = (): boolean => fijoPorCampana() || campo("prize")?.disabled !== false || campo("nw")?.disabled !== false;

/** Cuántos ganadores entran: uno por persona y nunca más de los que se sortean juntos. Sin lista todavía, solo lo segundo. */
export const cuantosEntran = (personas: number): number => (personas >= 2 ? topeDeFilas(personas, topeDeGanadores()) : topeDeGanadores());

export function escribirPremios(premios: readonly Premio[]): boolean {
  const prize = campo("prize"), nw = campo("nw");
  if (!prize || !nw || premiosFijos()) return false;
  escribirLosRenglones(premios, prize, nw);
  return true;
}

const igual = (a: string, b: string): boolean => a.trim().toLocaleLowerCase() === b.trim().toLocaleLowerCase();

/** Un toque suma el premio, y otro toque a lo mismo suma otro. `null` si no entra ninguno más. */
export function conUnoMas(premios: readonly Premio[], nombre: string, tope: number): { premios: Premio[]; lugar: number; nuevo: boolean } | null {
  const ya = premios.findIndex((p) => igual(p.premio, nombre));
  // Un renglón que todavía no tiene nombre se llena antes de abrir otro. No suma a nadie: también vale con el tope lleno.
  const vacio = ya < 0 ? premios.findIndex((p) => p.premio.trim() === "") : -1;
  if (vacio >= 0) return { premios: premios.map((p, i) => (i === vacio ? { ...p, premio: nombre } : p)), lugar: vacio, nuevo: true };
  if (totalDe(premios) + 1 > tope && premios.length > 0) return null;
  if (ya >= 0) return { premios: premios.map((p, i) => (i === ya ? { ...p, cuantos: p.cuantos + 1 } : p)), lugar: ya, nuevo: false };
  return { premios: [...premios, { premio: nombre, cuantos: 1 }], lugar: premios.length, nuevo: true };
}

export { totalDe };
