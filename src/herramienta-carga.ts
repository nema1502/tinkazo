/**
 * Las hojas de la herramienta (`herramienta-estilos.ts`) bajan cuando se abre: así la portada y el celular de quien mira el show
 * no descargan lo que solo usa quien organiza. Mientras bajan, la herramienta no se ve a medio vestir (styles.css, con
 * `data-estilos`), y si tardan de más o no llegan se muestra igual. Se adelantan al pasar el mouse o el foco por un botón que
 * abre la herramienta, así el toque casi nunca las espera.
 */

/** Lo más que la herramienta queda sin verse esperando sus hojas. */
export const TOPE_DE_ESPERA_MS = 4000;

/** Los enlaces que abren la herramienta (main.ts, `porHash`). */
const ABRE_LA_HERRAMIENTA = 'a[href*="#sortear"], a[href*="#mis-sorteos"], a[href*="#como-se-usa"], a[href*="#ta"]';

type Cargar = () => Promise<unknown>;
const cargarDeVerdad: Cargar = () => import("./herramienta-estilos");

let pedida: Promise<void> | null = null;

function mostrar(): void {
  document.body.dataset.estilos = "1";
}

/**
 * Pide las hojas una sola vez. La promesa falla si no llegan: el fallo sigue su camino al aviso de versión nueva
 * (`version-nueva.ts`), y la herramienta se muestra igual.
 */
export function cargarEstilosDeLaHerramienta(cargar: Cargar = cargarDeVerdad): Promise<void> {
  if (pedida) return pedida;
  const tope = setTimeout(mostrar, TOPE_DE_ESPERA_MS);
  pedida = cargar()
    .then(() => undefined)
    .finally(() => {
      clearTimeout(tope);
      mostrar();
    });
  return pedida;
}

/** Al pasar el mouse o el foco por algo que abre la herramienta, las hojas empiezan a bajar. */
export function adelantarLaCarga(cargar: Cargar = cargarDeVerdad): void {
  const mirar = (e: Event): void => {
    if (!(e.target instanceof Element) || !e.target.closest(ABRE_LA_HERRAMIENTA)) return;
    document.removeEventListener("pointerover", mirar);
    document.removeEventListener("focusin", mirar);
    // Si no llegan, es que se publicó otra versión: el aviso sale igual, desde la portada.
    void cargarEstilosDeLaHerramienta(cargar);
  };
  document.addEventListener("pointerover", mirar, { passive: true });
  document.addEventListener("focusin", mirar);
}
