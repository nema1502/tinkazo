import { canonicalList, listHash } from "../protocol/canonical";

/**
 * La lista de ejemplo que se sella: la misma del sitio (`SAMPLE` en `src/state.ts`), nombres de muestra y nada de personas
 * reales. Se copia y no se importa porque `state.ts` lee la dirección de la página al cargarse. `lista.test.ts` comprueba
 * que sigan iguales.
 *
 * Tiene que ser esa. Cada corrida de la prueba sella la lista con una cuenta nueva en el contrato compartido de la red de
 * prueba, y el verificador avisa cuando la misma lista la selló otra cuenta: con una lista propia, el comprobante salía
 * con ese aviso cada vez que la búsqueda de sellos terminaba a tiempo. La lista de ejemplo del sitio la sella cualquiera
 * que prueba el sitio, y el verificador ya la reconoce como de ejemplo.
 */
export const LISTA_DE_EJEMPLO: readonly string[] = [
  "María Quispe", "Jorge Mamani", "Lucía Flores", "Carlos Choque", "Ana Vargas", "Diego Rojas",
  "Elena Condori", "Pablo Gutiérrez", "Sofía Aguilar", "Rodrigo Peña", "Valeria Torrez", "Miguel Arce",
  "Camila Suárez", "Andrés Villca", "Paola Mendoza", "Franco Ibáñez", "Daniela Cruz", "Óscar Limachi",
];

/** Cuántas personas ganan en la prueba. */
export const GANADORES = 1;

export interface DatosDeLaLista {
  nombres: string[];
  /** La huella de la lista (SHA-256 de la lista canónica), la que se sella. */
  huella: Uint8Array;
  cantidad: number;
}

/** La lista de ejemplo ya canónica, con su huella. */
export function datosDeLaLista(): DatosDeLaLista {
  const nombres = canonicalList(LISTA_DE_EJEMPLO.join("\n"));
  return { nombres, huella: listHash(nombres), cantidad: nombres.length };
}
