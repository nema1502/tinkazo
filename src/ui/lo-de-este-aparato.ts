/** Lo que se guarda en este aparato para poder seguir (#744), que baja aparte. Acá se llega a eso sin volver a pedirlo ni nombrar lo que trae. */
type Parte = typeof import("./en-este-aparato");
let traer: (() => Promise<Parte>) | null = null, parte: Parte | null = null, alLlegar: (parte: Parte) => void = () => undefined;

/** Quién la trae: `main.ts`, que ya lleva la lista de lo que baja con ella. */
export const conQueSeTrae = (como: () => Promise<Parte>): void => void (traer = como);
/** Lo que se hace apenas llega, una sola vez y la pida quien la pida: si no bajó al abrir y llega recién con Salir, también oye que hay que borrar. */
export const cuandoLlegue = (hacer: (parte: Parte) => void): void => void (alLlegar = hacer);
/** La parte, si ya bajó. */
export const enEsteAparato = (): Parte | null => parte;
/** Espera a que baje. `null` si no llegó: la próxima vez se pide de nuevo. */
export async function loDeEsteAparato(): Promise<Parte | null> {
  const llego = parte ?? (await traer?.().catch(() => null)) ?? null;
  if (llego && !parte) alLlegar((parte = llego));
  return parte;
}

/** Salir sin que haya llegado: lo guardado antes se borra igual, y queda anotado para las otras pestañas (`cambio-de-cuenta.ts`). */
export function salirSinEllo(): string[] {
  try {
    for (const k of ["tinkazo.lista-un-dia", "tinkazo.nombres-por-ver", "tinkazo.cuentas-cambiadas"]) localStorage.removeItem(k);
    localStorage.setItem("tinkazo.ultimo-salir", String(Date.now()));
  } catch {
    /* sin almacenamiento no había nada */
  }
  return [];
}
