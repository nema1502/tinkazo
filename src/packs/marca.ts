/**
 * Lo que este navegador recuerda de la compra de un pack que todavía no terminó: con eso, quien cerró, recargó o se fue a su banco la
 * encuentra al volver sin tocar nada. Nada de esto decide si se pagó: eso lo dice siempre el servicio. En otro aparato no hay marca, y la
 * compra aparece igual al abrir Sumar eventos.
 */
export const CLAVE_DE_LA_COMPRA = "tinkazo.packs.compra";
/** El servicio mira ocho días una compra vencida, por si se pagó tarde. Pasado eso, ya no hay nada que contar. */
export const VIDA_DE_LA_MARCA_MS = 9 * 24 * 60 * 60 * 1000;

export interface MarcaDeLaCompra {
  orden: string;
  /** La clave de quien compra: con otra persona adentro, la marca no se usa ni se borra. */
  persona: string;
  desde: number;
  /** La persona cerró la ventana: la próxima vez se abre sola recién cuando haya algo que contarle. */
  cerrada: boolean;
  /** Lo último que vio de una compra que espera algo: que se está mirando a mano, que le falta un toque, que el precio se movió, o que se devolvió. Si después pasa a lo otro, se le cuenta. */
  vio: "mirando" | "toque" | "firmar" | "devuelta" | null;
}

/** Solo si el navegador no dejó guardar: vale mientras la página siga abierta. */
let enMemoria: MarcaDeLaCompra | null = null;

function borrar(): void {
  enMemoria = null;
  try {
    localStorage.removeItem(CLAVE_DE_LA_COMPRA);
  } catch {
    /* no había nada guardado */
  }
}

export function leerMarca(persona: string, ahora = Date.now()): MarcaDeLaCompra | null {
  let m: Partial<MarcaDeLaCompra> | null = enMemoria;
  try {
    m ??= JSON.parse(localStorage.getItem(CLAVE_DE_LA_COMPRA) ?? "null") as Partial<MarcaDeLaCompra> | null;
  } catch {
    /* rota o sin almacén: no hay marca */
  }
  if (typeof m !== "object" || m === null || m.persona !== persona) return null;
  const { orden, desde } = m;
  if (typeof orden !== "string" || !/^[0-9A-Z]{8}$/.test(orden) || typeof desde !== "number" || desde > ahora + 60_000) return null;
  if (ahora - desde > VIDA_DE_LA_MARCA_MS) {
    borrar();
    return null;
  }
  return { orden, persona, desde, cerrada: m.cerrada === true, vio: m.vio === "mirando" || m.vio === "toque" || m.vio === "firmar" || m.vio === "devuelta" ? m.vio : null };
}

export function guardarMarca(m: MarcaDeLaCompra): void {
  try {
    localStorage.setItem(CLAVE_DE_LA_COMPRA, JSON.stringify(m));
    enMemoria = null;
  } catch {
    enMemoria = m;
  }
}

/** Anota la compra, o sigue con la que ya estaba anotada. */
export function anotarLaCompra(orden: string, persona: string, cambios: Partial<Pick<MarcaDeLaCompra, "cerrada" | "vio">> = {}, ahora = Date.now()): void {
  const hoy = leerMarca(persona, ahora);
  guardarMarca({ ...(hoy?.orden === orden ? hoy : { orden, persona, desde: ahora, cerrada: false, vio: null }), ...cambios });
}

/** Borra la de esa compra. La de otra queda. */
export function olvidarMarca(orden: string, persona: string): void {
  if (leerMarca(persona)?.orden === orden) borrar();
}

/** Lo que esa persona se está mandando a otra cuenta: cuando sale, Tu cuenta se lo dice una vez. */
const CLAVE_DEL_ENVIO = "tinkazo.packs.envio";
export function anotarElEnvio(id: string): void {
  try {
    localStorage.setItem(CLAVE_DEL_ENVIO, id);
  } catch {
    /* sin almacén no se le cuenta que llegó: el envío sale igual */
  }
}
/** Si ese es el que esperaba, y todavía no se le dijo. */
export function esperabaElEnvio(id: string): boolean {
  try {
    return localStorage.getItem(CLAVE_DEL_ENVIO) === id;
  } catch {
    return false;
  }
}
export function olvidarElEnvio(): void {
  try {
    localStorage.removeItem(CLAVE_DEL_ENVIO);
  } catch {
    /* no había nada guardado */
  }
}
