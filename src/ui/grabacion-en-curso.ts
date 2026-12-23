import { network } from "../stellar/config";

/**
 * Las grabaciones de sorteos que están en curso en esta página, una por sorteo. Las piden el show (`draw.ts`) y Guardarlo
 * ahora de Mis sorteos (`history.ts`), las dos por `grabar-sorteo.ts`, que pasa por acá. Mientras un sorteo se está
 * grabando, otro pedido del mismo sorteo espera ese y recibe cómo terminó, en vez de mandar otro.
 *
 * Hasta el 16 de noviembre de 2026 la guarda vivía en `draw.ts` y era por sello, así que Mis sorteos no la veía. Con la
 * billetera propia, el show pedía la grabación al terminar (desde el 18 de diciembre de 2026 la pide el toque de Guardar
 * el sorteo, después del anuncio), y en ese momento Mis sorteos ofrecía Guardarlo ahora para el mismo sorteo: eran dos
 * ventanas para aprobar y, aprobadas las dos, la segunda fallaba en la cadena y su comisión se pagaba igual. El ganador no
 * cambiaba (el contrato acepta un solo sorteo por sello). Sigue igual con el toque: dos pedidos del mismo sorteo, una
 * sola grabación.
 *
 * Vive aparte para que Mis sorteos pregunte si un sorteo se está grabando sin bajar lo que graba.
 */

const enCurso = new Map<string, Promise<unknown>>();

/**
 * Lo más que una grabación, o un sorteo que espera guardarse, retiene la cuenta de quien ya salió en otra pestaña (#718). Se cuenta desde
 * el último intento: entre un reintento solo y el siguiente pasa un minuto, y el intento más largo espera 10. Los reintentos solos
 * tienen su propio tope (`VUELTAS_SOLAS`, en `draw.ts`), así que después del último la cuenta sale en 15 minutos como mucho.
 */
export const TOPE_POR_GUARDAR_MS = 15 * 60_000;

/**
 * Empezó o terminó algo por guardar: lo oyen `wallet-ui.ts`, para la marca de la pestaña y para soltar la cuenta, y `freeze.ts`, para
 * lo que dice la tecla con la cuenta de quien ya salió.
 */
export const AVISO_POR_GUARDAR = "tinkazo:por-guardar";

/** Desde cuándo se graba cada sorteo de `enCurso`. */
const desdeCuando = new Map<string, number>();
/**
 * Los sorteos que `draw.ts` todavía no terminó de guardar, con la hora de su último intento y la cuenta que los hizo. `noPudo`: ese intento
 * terminó sin guardarlo, y lo que hay que hacer si la persona sigue sin él (dejar de probarlo solo cada minuto).
 */
const porGuardar = new Map<string, { desde: number; cuenta?: string; noPudo?: () => void }>();

const avisar = (): void => {
  if (typeof document !== "undefined") document.dispatchEvent(new Event(AVISO_POR_GUARDAR));
};

/** El sorteo en esta red y en este contrato: los números arrancan en 1 en cada contrato. */
const clave = (id: string | bigint): string => `${network.name}|${network.contractId ?? ""}|${String(id)}`;

/** Hay una grabación de este sorteo en curso en esta página. */
export function seEstaGrabando(id: string | bigint): boolean {
  return enCurso.has(clave(id));
}

/** Se está grabando algún sorteo en este momento. */
export const seGrabaAlgo = (): boolean => enCurso.size > 0;

/**
 * Este sorteo se va a guardar: vale desde antes de la firma y entre un reintento y el siguiente, hasta `yaNoEsperaGuardarse` o su tope.
 * `cuenta`: la que lo hizo, que es la única que lo guarda.
 */
export function esperaGuardarse(id: string | bigint, cuenta?: string): void {
  porGuardar.set(clave(id), { desde: Date.now(), ...(cuenta ? { cuenta } : {}) });
  avisar();
}

/**
 * Este sorteo ya quedó guardado, desde donde sea (el show, su aviso o Mis sorteos), o ya no hay nada que la cuenta de esta página pueda
 * hacer por él.
 */
export function yaNoEsperaGuardarse(id: string | bigint): void {
  if (porGuardar.delete(clave(id))) avisar();
}

/**
 * El último intento de guardar este sorteo terminó sin guardarlo. Sigue esperando guardarse, a pedido de la persona o en el reintento solo
 * de cada minuto. `alSeguirSinEl`: la persona eligió seguir sin guardarlo.
 */
export function noSePudoGuardar(id: string | bigint, alSeguirSinEl: () => void = () => undefined): void {
  const p = porGuardar.get(clave(id));
  if (!p) return;
  p.noPudo = alSeguirSinEl;
  avisar();
}

let elBotonQueGuarda: () => HTMLElement | null = () => null;

/** `draw.ts` dice cuál es el botón que guarda un sorteo de antes de la cuenta de la página (`botonQueGuarda`). */
export function ponerBotonQueGuarda(f: () => HTMLElement | null): void {
  elBotonQueGuarda = f;
}

/** El botón del aviso del sorteo de antes que guarda uno de la cuenta de la página, a la vista. Sin ninguno que se pueda guardar, `null`. */
export const botonQueGuarda = (): HTMLElement | null => elBotonQueGuarda();

const vigente = (desde: number): boolean => Date.now() - desde < TOPE_POR_GUARDAR_MS;
/** Los que esperan guardarse y retienen esa cuenta, o cualquiera sin `cuenta`. */
const queRetienen = (cuenta?: string): Array<[string, { noPudo?: () => void }]> =>
  [...porGuardar].filter(([, p]) => vigente(p.desde) && (!cuenta || !p.cuenta || p.cuenta === cuenta));

/**
 * Lo único que retiene esa cuenta son sorteos que no se pudieron guardar, sin ninguno grabándose en este momento: la persona puede seguir
 * sin ellos (`tecla-cerrada.ts`), también si se iban a probar solos. Quedan en Mis sorteos de quien los hizo.
 */
export function sePuedeSeguirSinGuardar(cuenta?: string): boolean {
  const quedan = queRetienen(cuenta);
  return enCurso.size === 0 && quedan.length > 0 && quedan.every(([, p]) => p.noPudo !== undefined);
}

/** La persona eligió seguir sin guardarlos: dejan de retener la cuenta y de probarse solos. */
export function seguirSinGuardar(cuenta?: string): void {
  if (!sePuedeSeguirSinGuardar(cuenta)) return;
  for (const [k, p] of queRetienen(cuenta)) {
    porGuardar.delete(k);
    p.noPudo?.();
  }
  avisar();
}

/**
 * ¿Hay algo grabándose o esperando guardarse en esta página? Es la única pregunta para no soltar la cuenta de quien ya salió, sea la
 * propia o la del proveedor. Nunca dice que sí más allá de `TOPE_POR_GUARDAR_MS`, aunque una grabación no termine nunca.
 *
 * Con `cuenta` (la que la página tiene abierta), lo que espera guardarse cuenta solo si es suyo: el sorteo que otra persona dejó sin
 * guardar en esta misma pestaña no lo puede guardar ella, y retenerla no sirve. Sin `cuenta`, cuenta lo de cualquiera.
 */
export function hayAlgoPorGuardar(cuenta?: string): boolean {
  return [...desdeCuando.values()].some(vigente) || queRetienen(cuenta).length > 0;
}

/** Se cumple cuando termina la grabación en curso de este sorteo, haya terminado como haya terminado. Sin ninguna, enseguida. */
export async function alTerminarDeGrabar(id: string | bigint): Promise<void> {
  await enCurso.get(clave(id))?.catch(() => undefined);
}

/** Graba este sorteo con `grabar`, salvo que ya se esté grabando: entonces devuelve esa misma grabación. */
export function unaGrabacionALaVez<T>(id: string | bigint, grabar: () => Promise<T>): Promise<T> {
  const k = clave(id);
  const ya = enCurso.get(k);
  if (ya) return ya as Promise<T>;
  const p: Promise<T> = grabar().finally(() => {
    if (enCurso.get(k) !== p) return;
    enCurso.delete(k);
    desdeCuando.delete(k);
    avisar();
  });
  enCurso.set(k, p);
  desdeCuando.set(k, Date.now());
  avisar();
  return p;
}
