import { nombresActivo } from "../nombre/bandera";

/**
 * La marca con que el servicio cuenta a este celular una sola vez, sin saber de quién es: doce letras al azar, distintas para cada noche.
 * Vive en la pestaña, así que recargar no suma otro. Con la bandera apagada no hay marca y la lectura es la de siempre.
 */
const GUARDADA = "tinkazo.juntos.marca";
const LETRAS = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz";

export function marcaDe(noche: string): string {
  if (!nombresActivo()) return "";
  try {
    const [de, marca] = (sessionStorage.getItem(GUARDADA) ?? "").split(" ");
    if (de === noche && marca && /^[0-9A-Za-z]{12}$/.test(marca)) return marca;
  } catch {
    /* sin almacenamiento, dura lo que la página */
  }
  const marca = Array.from(crypto.getRandomValues(new Uint8Array(12)), (b) => LETRAS[b % 62]).join("");
  try {
    sessionStorage.setItem(GUARDADA, `${noche} ${marca}`);
  } catch {
    /* igual */
  }
  return marca;
}
