import { type EmpresaDelSorteo, entradaDeLaLista, esListaDeCampana } from "../campana/en-curso";
import { logoParaSellar, usarEnUnSorteo } from "../logo-guardado";

/** Lo que un sorteo se lleva de su marca al sellarse. Vive en este navegador: no entra en lo sellado ni en el comprobante. */
export interface MarcaDelSello {
  /** La huella del logo (`Frozen.logo`, `Entry.logo`). */
  logo?: string;
  /** La empresa, si es el sorteo de su campaña (`Entry.empresa`). */
  empresa?: EmpresaDelSorteo;
}

/**
 * Qué logo va en el sorteo de esta lista (`hash`, su huella). La de una campaña lleva el de su empresa o ninguno: nunca el que quedó
 * puesto en este navegador, que puede ser de otra. Las demás, el puesto. `quien` es la cuenta que selló, si ahora hay otra entrada.
 * Se llama con la lista ya sellada: si algo falla, el sorteo sigue sin logo.
 */
export function marcaDelSello(hash: string, quien?: string): MarcaDelSello {
  const de = [hash, undefined, undefined, quien] as const;
  if (!esListaDeCampana(...de)) {
    const logo = logoParaSellar();
    return logo ? { logo } : {};
  }
  try {
    const e = entradaDeLaLista(...de), logo = usarEnUnSorteo(e?.logo);
    return { ...(logo ? { logo } : {}), ...(e?.empresa ? { empresa: e.empresa } : {}) };
  } catch {
    return {};
  }
}
