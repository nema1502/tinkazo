/**
 * Entrar desde Precios, Juegos, las guías y las demás páginas (#557). Ahí Entrar es un enlace que abre la herramienta, y el toque se pierde en
 * el camino: la huella se pide acá, y después se abre. Nada de esto baja antes del toque, porque esas páginas las abre mucha gente que no va a
 * entrar. Con un no, la herramienta se abre con su ventana de entrar, como siempre.
 */
import { MARCA_INGRESAR } from "../ui/cuenta-estado";
import { dejarElPaso } from "./paso";
import { pedirLaHuella } from "./pedir";

export async function entrarDesdeUnaPagina(toque: number): Promise<void> {
  const d = await pedirLaHuella({ terminando: () => undefined, alTarde: () => undefined }, toque);
  // Ya entró: la herramienta no tiene que abrir su ventana.
  if (d.tipo === "entro" && dejarElPaso(d)) sessionStorage.removeItem(MARCA_INGRESAR);
}
