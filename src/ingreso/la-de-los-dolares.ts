/**
 * De quién es una cuenta de dólares (#725). Quien está adentro con la sesión propia tiene sus dólares en su cuenta de Google de siempre, y
 * al abrirla se puede elegir otra: en una compu compartida, la de otra persona. Con una que no es suya no se paga, no se carga y no se
 * muestra ningún saldo ni ninguna dirección.
 */
import { loDeAntes } from "./las-de-antes";

/** Cuánto se espera el correo de una cuenta recién abierta que no figura entre las suyas. */
export const TOPE_DEL_CORREO_MS = 4_000;

/** La cuenta que cada persona abrió en esta página y resultó suya por el correo. El servicio lista solo las unidas. */
const confirmadas = new Map<string, string>();

/** Esta cuenta es de `persona`: ya se comprobó (`deQuienEs`). Vale lo que vive la página. */
export function anotarLaConfirmada(persona: string, cuenta: string): void {
  confirmadas.set(persona, cuenta);
}

/** Para las pruebas: nadie confirmó ninguna. */
export const olvidarLasConfirmadas = (): void => confirmadas.clear();

/** Las cuentas de dólares que se saben de `persona`: las que dice el servicio y la que confirmó acá. */
export function cuentasDeLosDolares(persona: string | null): readonly string[] {
  const suyas = loDeAntes(persona).cuentas;
  const c = persona === null ? undefined : confirmadas.get(persona);
  return c && !suyas.includes(c) ? [...suyas, c] : suyas;
}

const mismoCorreo = (a: string, b: string): boolean => a.trim() !== "" && a.trim().toLowerCase() === b.trim().toLowerCase();

/** De quién es una cuenta recién abierta. `no-se-sabe`: su correo no llegó, que no es lo mismo que ser de otra persona. */
export type DeQuienEs = "suya" | "de-otra" | "no-se-sabe";

/**
 * Si la cuenta recién abierta es de la persona: una de las suyas, o la del mismo correo con que entró. `suCorreo` lee el correo de la cuenta
 * abierta, que llega del proveedor un momento después que su dirección: `null` mientras no llegó. De otra se dice solo con el correo leído.
 */
export async function deQuienEs(o: { cuenta: string; cuentas: () => readonly string[]; correo: string; suCorreo: () => string | null; pausa: (ms: number) => Promise<void> }): Promise<DeQuienEs> {
  for (let espera = 0; ; espera += 250) {
    if (o.cuentas().includes(o.cuenta)) return "suya";
    const suyo = o.suCorreo();
    // Quien entró con la huella no trae su correo (#557): sin con qué comparar no se dice que es de otra persona.
    if (suyo !== null && !((import.meta.env.VITE_HUELLA_ENTRA === "1" || import.meta.env.VITE_HUELLA_ENTRA === "piloto") && o.correo.trim() === "")) return mismoCorreo(suyo, o.correo) ? "suya" : "de-otra";
    if (espera >= TOPE_DEL_CORREO_MS) return "no-se-sabe";
    await o.pausa(250);
  }
}
