import { nombresActivo } from "../nombre/bandera";

/**
 * La marca con que el servicio cuenta a este celular una sola vez, sin saber de quién es: doce letras al azar, distintas para cada noche.
 * Queda en este navegador hasta la noche que sigue, así que recargar o escanear el QR otra vez no suma otro. Con la bandera apagada no hay marca y la lectura es la de siempre.
 */
const GUARDADA = "tinkazo.juntos.marca";
const LETRAS = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz";

export function marcaDe(noche: string): string {
  if (!nombresActivo()) return "";
  try {
    const [de, marca] = (localStorage.getItem(GUARDADA) ?? "").split(" ");
    if (de === noche && marca && /^[0-9A-Za-z]{12}$/.test(marca)) return marca;
  } catch {
    /* sin almacenamiento, dura lo que la página */
  }
  const marca = Array.from(crypto.getRandomValues(new Uint8Array(12)), (b) => LETRAS[b % 62]).join("");
  try {
    localStorage.setItem(GUARDADA, `${noche} ${marca}`);
  } catch {
    /* igual */
  }
  return marca;
}
