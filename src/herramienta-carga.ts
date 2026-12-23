/**
 * Las hojas de la herramienta (`herramienta-estilos.ts`) bajan cuando se abre: así la portada y el celular de quien mira el show
 * no descargan lo que solo usa quien organiza. Mientras bajan, la herramienta no se ve a medio vestir (styles.css, con
 * `data-estilos`), y si tardan de más o no llegan se muestra igual. Se adelantan al pasar el mouse o el foco por un botón que
 * abre la herramienta, así el toque casi nunca las espera.
 */

import { abreLaHerramienta } from "./modos/bandera";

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
 * (`version-nueva.ts`), y la herramienta se muestra igual. Un fallo no queda para siempre: el próximo pedido vuelve a
 * bajarlas, y cuando vuelve la conexión se piden solas.
 */
export function cargarEstilosDeLaHerramienta(cargar: Cargar = cargarDeVerdad): Promise<void> {
  if (pedida) return pedida;
  const tope = setTimeout(mostrar, TOPE_DE_ESPERA_MS);
  const esta: Promise<void> = cargar()
    .then(() => undefined)
    .catch((e: unknown) => {
      if (pedida === esta) pedida = null;
      // El aviso de versión nueva ya salió con este fallo: el reintento no lo repite.
      if (typeof addEventListener === "function") {
        addEventListener("online", () => void cargarEstilosDeLaHerramienta(cargar).catch(() => undefined), { once: true });
      }
      throw e;
    })
    .finally(() => {
      clearTimeout(tope);
      mostrar();
    });
  pedida = esta;
  return esta;
}

/**
 * Quien llega directo a la herramienta: la demostración, la escena fija, los enlaces de un modo o de equipos, y las direcciones
 * que la abren (`initVistas` en main.ts). Para esa persona las hojas se piden al cargar el módulo, sin esperar a que se armen las
 * vistas.
 */
export function entraDirecto(search: string, hash: string): boolean {
  const p = new URLSearchParams(search);
  if (["demo", "pose", "instant", "equipos", "stand"].some((k) => p.has(k)) || abreLaHerramienta(search)) return true;
  return /^#(sortear|ta|mis-sorteos|como-se-usa|como-se-usa-fin)$/.test(hash);
}

if (typeof location !== "undefined" && entraDirecto(location.search, location.hash)) void cargarEstilosDeLaHerramienta();

/** Al pasar el mouse o el foco por algo que abre la herramienta, las hojas empiezan a bajar, y con ellas lo que pida `ademas`. */
export function adelantarLaCarga(cargar: Cargar = cargarDeVerdad, ademas: () => void = () => undefined): void {
  const mirar = (e: Event): void => {
    if (!(e.target instanceof Element) || !e.target.closest(ABRE_LA_HERRAMIENTA)) return;
    document.removeEventListener("pointerover", mirar);
    document.removeEventListener("focusin", mirar);
    // Si no llegan, es que se publicó otra versión: el aviso sale igual, desde la portada.
    void cargarEstilosDeLaHerramienta(cargar);
    ademas();
  };
  document.addEventListener("pointerover", mirar, { passive: true });
  document.addEventListener("focusin", mirar);
}
