import { FICHA_MOMENTOS } from "./bandera";

/**
 * ¿Está armada la mesa por momentos (#626)? Es la pregunta que hacen las piezas de siempre (el sello, el modo, la llave, los
 * sorteos que quedan) para no abrir nada nuevo en el toque de Sellar: con la mesa a la vista, el modo está en su ficha junto a la
 * tecla y lo que falta lo dice la tecla antes del toque (docs/ux.md, principio 9). Sin la bandera, o con la ficha de siempre a la
 * vista (el stand, el registro de equipos, una campaña), la respuesta es no: el toque de Sellar y sus avisos son los de siempre.
 *
 * `conLaBandera` pregunta solo por la bandera, y la usan cuatro piezas que tienen que contestar igual antes de armar la mesa: la imagen
 * del juego, el dibujo de cada persona en Participaciones, y guardar y reponer el borrador (el juego, el Amigo secreto y los
 * premios recortados). Con la bandera, esas cuatro son las nuevas también con la ficha de siempre a la vista. Sin ella, nada cambia.
 *
 * También guarda lo que la mesa lee de la cuenta. Lo pone `main.ts` al armarla, así este archivo no importa la billetera y se
 * prueba solo. Nada de esto decide quién gana.
 */
export const conLaBandera = (): boolean => typeof document !== "undefined" && document.body?.dataset.ficha === FICHA_MOMENTOS;

export const laMesaManda = (): boolean => conLaBandera() && document.getElementById("momento-mesa") !== null;

/** Lo que la mesa lee y pide de la página: la cuenta de adentro, si su billetera está en la otra red y guardar lo que se arma. */
export interface PaginaDeLaMesa {
  cuenta: () => { address: string; label: string } | null;
  otraRed: () => boolean;
  /** Guarda la lista, los premios, el modo y el juego en la pestaña, antes de una recarga. */
  guardar: () => void;
}

const SIN_PAGINA: PaginaDeLaMesa = { cuenta: () => null, otraRed: () => false, guardar: () => undefined };
let pagina: PaginaDeLaMesa = SIN_PAGINA;

export function ponerPaginaDeLaMesa(p: Partial<PaginaDeLaMesa> | null): void {
  pagina = p === null ? SIN_PAGINA : { ...SIN_PAGINA, ...p };
}

export const paginaDeLaMesa = (): PaginaDeLaMesa => pagina;
