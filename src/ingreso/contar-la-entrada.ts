/**
 * Lo que se cuenta al entrar, sin ningún dato de nadie (`src/contar.ts`): en cuántas pestañas se tocó Entrar, desde dónde, y en cuántas
 * alguien entró. La resta es la gente que se fue con la ventana de entrar abierta. Cada cosa, una vez por pestaña, para que se puedan
 * comparar. Renovar la sesión no es entrar, y retomarla tampoco: no pasan por acá.
 */
import { contarUnaVez } from "../contar";
import { contarEntradaConRed, type Red } from "../ui/contadores";

/**
 * Alguien tocó Entrar: en la tecla de sortear, en la portada o en otro lugar (la cabecera de la herramienta). Solo con `VITE_PERMISO`: el
 * servicio de conteo tiene que conocer `entry_open` antes de que el sitio lo mande, y lo que rechaza se pierde y gasta de su tope del día.
 */
export function contarQueAbrio(desdeLaTecla: boolean): void {
  if (import.meta.env.VITE_PERMISO !== "1") return;
  contarUnaVez("entry_open", "entry_open", { from: desdeLaTecla ? "tecla" : document.body.dataset.vista === "app" ? "otra" : "portada" });
}

/** Alguien entró, con qué y en qué modo. */
export const contarQueEntro = (con: "google" | "email", red: Red): void => void contarEntradaConRed(con, red);
