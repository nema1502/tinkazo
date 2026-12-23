/** La cara del Amigo secreto: cuando su código escribe a quién le toca, aparece dibujado con su regalo. No decide ni lee nada del enlace. */
import { conSalida } from "../carga-con-salida";
import "../ui/imagen-caida";
import "./movimiento";

const hacia = document.getElementById("c-hacia"), lugar = document.getElementById("s-quien");
let dibujado = "";
function dibujar(): void {
  const nombre = hacia?.textContent?.trim() ?? "";
  if (!lugar || !nombre || nombre === dibujado) return;
  dibujado = nombre;
  // Todo lo que se escribe acá sale de la casa: el nombre solo elige el dibujo.
  const sigue = (): boolean => nombre === dibujado;
  void conSalida(import("./figuras"), (f) => (sigue() ? f.ponerConSuRegalo(lugar, nombre, sigue) : undefined), () => undefined);
}
if (hacia) new MutationObserver(dibujar).observe(hacia, { childList: true, characterData: true, subtree: true });
dibujar();
