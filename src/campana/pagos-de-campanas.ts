/**
 * Los pagos de premios que este navegador vio en cada campaña (issue 848). Mientras una campaña sorteada espera a un costado, la empresa hace
 * otra, y la misma persona puede ganar el mismo monto en las dos. Antes de mandar un premio la página busca si ya se pagó por fuera, y el de
 * una campaña parecería el de la otra: con estas huellas se sabe que ya tiene dueño. Se anotan al leer los premios de cada sala, y no hay nada
 * de ninguna persona: una huella de pago es pública.
 */
const CLAVE = "tinkazo.campana.pagos";
/** Las últimas salas que se recuerdan: las que esperan a un costado son bastantes menos. */
const MAX_SALAS = 30;

type Almacen = Pick<Storage, "getItem" | "setItem">;
interface PagosDeUna {
  sala: string;
  pagos: string[];
}

function leer(a: Almacen | null): PagosDeUna[] {
  try {
    const x: unknown = JSON.parse(a?.getItem(CLAVE) ?? "[]");
    return (Array.isArray(x) ? (x as Partial<PagosDeUna>[]) : []).filter((u): u is PagosDeUna => typeof u?.sala === "string" && Array.isArray(u.pagos));
  } catch {
    return [];
  }
}

/** Los pagos que esa sala tiene anotados ahora. Sin ninguno, o sin cambios, no escribe nada. */
export function anotarPagos(a: Almacen | null, sala: string, pagos: readonly string[]): void {
  const todas = leer(a);
  const antes = todas.find((u) => u.sala === sala)?.pagos ?? [];
  if (JSON.stringify(antes) === JSON.stringify(pagos)) return;
  try {
    a?.setItem(CLAVE, JSON.stringify([...todas.filter((u) => u.sala !== sala), { sala, pagos: [...pagos] }].slice(-MAX_SALAS)));
  } catch {
    /* sin lugar, la pregunta de si era este premio puede ofrecer el de otra campaña, como siempre */
  }
}

/** Los pagos de las demás campañas que este navegador recuerda. */
export const pagosDeOtras = (a: Almacen | null, sala: string): string[] => leer(a).flatMap((u) => (u.sala === sala ? [] : u.pagos));
