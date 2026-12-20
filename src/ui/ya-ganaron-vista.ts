/**
 * Si la línea de quienes ya ganaron (`#ya-ganaron`, issue 624) se vio de verdad, con la herramienta por momentos (issue 644).
 *
 * La línea vive en la lista, y Sellar en Todo listo, que esconde la lista. Pintada no es vista: el toque de Sellar no puede
 * sellar sin que se haya visto (`participants.ts`, `faltaDecirQuienesYaGanaron`). Cuenta como vista la que estuvo a la vista
 * un momento (`VISTA_MS`) antes de que la lista se escondiera, o la que el toque de Sellar llevó a la vista. Así quien la leyó
 * en la lista y decidió dejar a esa persona sella al primer toque, y la que apareció en el mismo gesto que salió de la lista
 * (al salir del cuadro con el toque de Seguir) no cuenta.
 *
 * Lo visto se olvida cuando la línea se va (sacaron a la persona, la lista se selló o se cerró): si vuelve, se tiene que volver
 * a ver.
 */

/** Lo que tiene que estar a la vista la línea para contar como vista: menos es el mismo gesto que salió de la lista. */
export const VISTA_MS = 1000;

/** El texto de la línea que se vio. */
let vista = "";
/** La línea a la vista ahora y desde cuándo, o null si no se ve. */
let desde: { texto: string; t: number } | null = null;

function caja(): HTMLElement | null {
  return typeof document === "undefined" ? null : document.getElementById("ya-ganaron");
}

const texto = (): string => document.getElementById("ya-ganaron-texto")?.textContent ?? "";
const pintada = (c: HTMLElement): boolean => c.style.display !== "none" && texto() !== "";

/** El texto de la línea si se ve ahora: pintada y sin una parte escondida alrededor. Vacío si no. */
function aLaVista(): string {
  const c = caja();
  return c && pintada(c) && c.closest("[hidden]") === null ? texto() : "";
}

/** Mira cómo está la línea. Va cada vez que se pinta y cada vez que cambia el momento a la vista. */
export function mirarLaLinea(): void {
  const c = caja();
  if (!c) return;
  const ahora = aLaVista();
  if (desde && desde.texto === ahora) return;
  if (desde && Date.now() - desde.t >= VISTA_MS) vista = desde.texto;
  if (!pintada(c)) vista = "";
  desde = ahora ? { texto: ahora, t: Date.now() } : null;
}

/** Si la línea con este texto ya se vio. */
export function seVioLaLinea(dice: string): boolean {
  mirarLaLinea();
  if (!dice) return false;
  return vista === dice || (desde !== null && desde.texto === dice && Date.now() - desde.t >= VISTA_MS);
}

/** El toque de Sellar llevó la línea a la vista: el toque que sigue, con la misma línea, sella. */
export function darPorVista(dice: string): void {
  vista = dice;
}

/** Al sellar, lo visto se olvida: el sorteo que sigue tiene su propia lista. */
function olvidar(): void {
  vista = "";
  desde = null;
}

if (typeof document !== "undefined") {
  document.addEventListener("tinkazo:momento", mirarLaLinea);
  document.addEventListener("tinkazo:sellado", olvidar);
}
