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

/** Esta cuenta es de `persona`: ya se comprobó (`esDeLaPersona`). Vale lo que vive la página. */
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

/**
 * Si la cuenta recién abierta es de la persona: una de las suyas, o la del mismo correo con que entró. `suCorreo` lee el correo de la cuenta
 * abierta, que puede tardar un momento en llegar. Sin correo, no.
 */
export async function esDeLaPersona(o: { cuenta: string; cuentas: readonly string[]; correo: string; suCorreo: () => string; pausa: (ms: number) => Promise<void> }): Promise<boolean> {
  if (o.cuentas.includes(o.cuenta)) return true;
  for (let espera = 0; ; espera += 250) {
    const suyo = o.suCorreo();
    if (suyo !== "" || espera >= TOPE_DEL_CORREO_MS) return mismoCorreo(suyo, o.correo);
    await o.pausa(250);
  }
}
