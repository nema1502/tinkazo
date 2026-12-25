/**
 * El paso del correo en la ventana de entrar (#854). Para una cuenta nueva, un correo de Google tiene un solo camino, el botón de Google: así
 * nadie queda con dos cuentas. Quien ya había entrado con el código de su correo de Google lo sigue pidiendo (`tambienGoogle`): su cuenta, con
 * su dirección y sus dólares, está ahí y no detrás del botón.
 */
import { mailOk } from "../../ui/proteger-cuenta";

/** Un correo de Google, con las mayúsculas y los espacios que ponga el teclado del celular. */
export const esGmail = (correo: string): boolean => /@(gmail|googlemail)\.com$/i.test(correo.trim());

export type QueHacer = "falta" | "google" | "mandar";
export const queHacerCon = (correo: string, tambienGoogle = false): QueHacer => (esGmail(correo) && !tambienGoogle ? "google" : mailOk(correo.trim()) ? "mandar" : "falta");
