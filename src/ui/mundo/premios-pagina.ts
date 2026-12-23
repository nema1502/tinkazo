import { topeDeGanadores } from "../../stellar/config";
import { fijoPorCampana, ganadoresPedidos } from "../ganadores";
import { escribirLosRenglones, filasDeLoEscrito, renglonesDeLosLugares, lugaresDe, planDeLasFilas, topeDeFilas, totalDe, type Renglon } from "../momentos/premios-filas";
import { anotarRecorte, loRecortado } from "../momentos/recorte";
import { premiosDeLaReserva, reponerLugares } from "../premios";

/**
 * Los premios, leídos y escritos donde viven (#773): el primero en `#prize`, los demás en su lugar y cuántos ganan en `#nw`. Acá van
 * en el orden en que salen: el de arriba es el 1 y es el primero que se sortea. En la página y en lo sellado el lugar 1 es el que
 * sale al final (`../orden-de-premios.ts`), así que se leen y se escriben dados vuelta. La
 * ventana no guarda una copia: cada vez los lee de acá y acá los escribe, con los mismos avisos que un renglón de la mesa, que se
 * vuelve a leer solo. Así el sello, el borrador, el resumen y los avisos de siempre siguen valiendo.
 */
export type Premio = Pick<Renglon, "premio" | "cuantos">;

const campo = (id: string): HTMLInputElement | null => {
  const el = document.getElementById(id);
  return el instanceof HTMLInputElement ? el : null;
};

/** Lo elegido, del primero que sale al último. Sin nada escrito y con un solo ganador no hay premios. */
export function leerPremios(): Premio[] {
  const todos = renglonesDeLosLugares(filasDeLoEscrito(campo("prize")?.value ?? "", premiosDeLaReserva(), ganadoresPedidos()));
  return todos.length === 1 && todos[0]?.premio.trim() === "" && todos[0].cuantos === 1 ? [] : todos.reverse();
}

/** Los premios los puso una campaña, o se está sellando: se miran y no se tocan. */
export const premiosFijos = (): boolean => fijoPorCampana() || campo("prize")?.disabled !== false || campo("nw")?.disabled !== false;

/** Cuántos ganadores entran: uno por persona y nunca más de los que se sortean juntos. Sin lista todavía, solo lo segundo. */
export const cuantosEntran = (personas: number): number => (personas >= 2 ? topeDeFilas(personas, topeDeGanadores()) : topeDeGanadores());

export function escribirPremios(premios: readonly Premio[]): boolean {
  const prize = campo("prize"), nw = campo("nw");
  if (!prize || !nw || premiosFijos()) return false;
  const recorte = loRecortado(), guardados = premiosDeLaReserva(), antes = prize.value;
  const escondidos = recorte ? Array.from({ length: Math.max(0, recorte.pedidos - recorte.puestos) }, (_, i) => guardados[recorte.puestos - 1 + i] ?? "") : [];
  // Con todos los lugares vacíos, cada uno se llevaba el del primero: los que esperan gente también, y se anota antes de que cambie.
  const eranIguales = recorte !== null && guardados.slice(0, recorte.pedidos - 1).every((l) => l.trim() === "");
  const visibles = lugaresDe([...premios].reverse());
  escribirLosRenglones([...premios].reverse(), prize, nw);
  // Los que esperan gente no estaban a la vista: cambiar los que sí se ven no los pierde.
  if (escondidos.length) {
    const esperan = eranIguales ? escondidos.map(() => antes.trim() || prize.value) : escondidos;
    reponerLugares(planDeLasFilas([...visibles, ...esperan]).lugares);
    anotarRecorte({ pedidos: visibles.length + esperan.length, puestos: visibles.length });
  }
  return true;
}

/** Los que esperan gente, en el orden en que salen: son los primeros, antes que los que se ven. Uno por ganador. */
export function losQueEsperan(): string[] {
  const recorte = loRecortado();
  if (!recorte || recorte.puestos !== ganadoresPedidos()) return [];
  return filasDeLoEscrito(campo("prize")?.value ?? "", premiosDeLaReserva(), recorte.pedidos).slice(recorte.puestos).reverse();
}

/** Los que esperan gente ya no van: quedan solo los que se ven. */
export function sacarLosQueEsperan(): void {
  const quedan = leerPremios();
  anotarRecorte(null);
  escribirPremios(quedan.length ? quedan : [{ premio: "", cuantos: 1 }]);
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
