/**
 * Qué sorteo es una lista cerrada: si está sellada, con qué contrato y cuál es su clave (issue 763).
 *
 * Conviven dos contratos. En la v2 cada sorteo es un número (`raffleId`). En la v3 es una tanda de un evento: lo identifican el
 * número del evento y el de la tanda, y `raffleId` queda siempre vacío. Preguntar solo por `raffleId` toma a una tanda por un
 * sorteo sin sello, y usar la sala como si fuera ese número leería o grabaría el sorteo de otra persona. Por eso la pregunta se
 * hace acá y en ningún otro lado.
 *
 * Los tipos son lo único que se importa: lo usan la página, la capa que habla con la cadena y sus pruebas.
 */

/** Una tanda del contrato v3, como la lleva la lista cerrada (`Frozen.v3` en `state.ts`). */
export interface TandaSellada {
  /** El número del evento, en hexadecimal. */
  evento: string;
  tanda: number;
  /** El Sorteo #N. Falta hasta que la red contesta, y no sirve para leer ni grabar nada. */
  sala?: bigint;
}

/** Lo que hace falta de una lista cerrada para saber de qué contrato es. */
export interface ConClave {
  raffleId?: bigint | undefined;
  v3?: TandaSellada | undefined;
}

/** `texto` es distinto para cada sorteo de una red y un contrato: sirve de clave en un mapa o en el navegador. */
export type ClaveDelSorteo =
  | { readonly contrato: "v2"; readonly texto: string; readonly numero: bigint }
  | { readonly contrato: "v3"; readonly texto: string; readonly evento: string; readonly tanda: number };

/** La clave del sorteo, o null si la lista no está sellada en ningún contrato. Con las dos, manda la v3. */
export function claveDelSorteo(f: ConClave | null | undefined): ClaveDelSorteo | null {
  if (f?.v3) return { contrato: "v3", texto: `${f.v3.evento}:${f.v3.tanda}`, evento: f.v3.evento, tanda: f.v3.tanda };
  if (f?.raffleId !== undefined) return { contrato: "v2", texto: String(f.raffleId), numero: f.raffleId };
  return null;
}

/** La lista está sellada en Stellar, con cualquiera de los dos contratos. */
export const estaSellado = (f: ConClave | null | undefined): boolean => !!f?.v3 || f?.raffleId !== undefined;

/** Es una tanda de un evento del contrato v3. */
export const esDeUnEvento = (f: ConClave | null | undefined): boolean => !!f?.v3;

/** El número para leer, grabar o anotar en la v2. Sin sello, o con uno de la v3, no hay. */
export const numeroEnLaV2 = (f: ConClave | null | undefined): bigint | undefined => (f?.v3 ? undefined : f?.raffleId);

/** El Sorteo #N que se lee en la pantalla: el número de la v2, o la sala de la v3. Solo para mostrarlo. */
export const numeroALaVista = (f: ConClave | null | undefined): bigint | undefined => (f?.v3 ? f.v3.sala : f?.raffleId);

/* ------------------------------------------------------------------ la guarda */

/** La lista cerrada que está en la pantalla, con la huella que se selló. */
type ListaEnPantalla = ConClave & { listHash?: string };

let leerLaPantalla: () => ListaEnPantalla | null = () => null;

/** `state.ts` dice de dónde se lee la lista cerrada que está en la pantalla. Sin página, no hay ninguna. */
export function laListaDeLaPantallaEs(leer: () => ListaEnPantalla | null): void {
  leerLaPantalla = leer;
}

/** Lo que está en la pantalla es de un evento del contrato v3. */
export const hayUnEventoEnPantalla = (): boolean => esDeUnEvento(leerLaPantalla());

/** Lo que se le pide a la v2: sellar o mirar una lista, por su huella, o un sorteo, por su número. */
export interface PedidoALaV2 {
  huella?: string | undefined;
  numero?: bigint | undefined;
}

/**
 * Lo que se le pide a la v2 es la tanda de la v3 que está en la pantalla: su huella, o su sala tomada por un número de la v2. Se
 * mira el pedido y no solo la pantalla: con un evento a la vista, un sorteo anterior de la v2 se termina de sellar y de guardar
 * igual. Las salas de la v3 empiezan muy por encima de los números de la v2 (docs/deployments.md), así que no se confunden.
 */
export function esLaTandaDeLaPantalla({ huella, numero }: PedidoALaV2): boolean {
  const f = leerLaPantalla();
  if (!f?.v3) return false;
  return (huella !== undefined && huella === f.listHash) || (numero !== undefined && (numero === f.v3.sala || numero === f.raffleId));
}

/**
 * Se le pidió al contrato v2 una tanda de un evento de la v3. Se corta antes de mandar nada: `entregado` se lo dice a quien graba
 * (`pudoQuedarEnElAire`). Volver a probar da lo mismo (`grabar-sorteo.ts`), y tiene su propio texto (`anchor.ts`).
 */
export class ElSorteoEsDeUnEvento extends Error {
  readonly entregado = false;
  constructor() {
    super("el sorteo es de un evento del contrato v3");
    this.name = "ElSorteoEsDeUnEvento";
  }
}
