/**
 * Si la línea de quienes ya ganaron (`#ya-ganaron`, issue 624) se vio de verdad, con la herramienta por momentos (issue 644).
 *
 * La línea vive en la lista, y Sellar en Todo listo, que esconde la lista. Pintada no es vista: el toque de Sellar no puede
 * sellar sin que se haya visto (`participants.ts`, `faltaDecirQuienesYaGanaron`). Cuenta como vista la que estuvo a la vista
 * un momento (`VISTA_MS`) antes de que la lista se escondiera, o la que el toque de Sellar llevó a la vista. Así quien la leyó
 * en la lista y decidió dejar a esa persona sella al primer toque, y la que apareció en el mismo gesto que salió de la lista
 * (al salir del cuadro con el toque de Seguir) no cuenta.
 *
 * A la vista quiere decir dentro de la pantalla: en el celular, con una lista larga o la tecla pegada abajo, la línea puede
 * estar pintada y quedar fuera. Lo dice el navegador (`IntersectionObserver`). Sin él, cuenta lo pintado.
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

/** La mitad de la línea dentro de la pantalla: menos, no se llega a leer. */
const EN_PANTALLA = 0.5;
/** Si la línea cae dentro de la pantalla, según el navegador. Sin `IntersectionObserver`, siempre. */
let enPantalla = true;
/** La línea que mira el observador, y el observador. */
let mirada: Element | null = null;
let observador: IntersectionObserver | null = null;

/** Empieza a mirar si la línea cae dentro de la pantalla. Hasta que el navegador lo diga, no cuenta como a la vista. */
function observar(c: HTMLElement): void {
  if (mirada === c || typeof IntersectionObserver !== "function") return;
  observador?.disconnect();
  mirada = c;
  enPantalla = false;
  observador = new IntersectionObserver(
    (entradas) => {
      const ultima = entradas[entradas.length - 1];
      if (!ultima) return;
      enPantalla = ultima.isIntersecting && ultima.intersectionRatio >= EN_PANTALLA;
      mirarLaLinea();
    },
    { threshold: [0, EN_PANTALLA] },
  );
  observador.observe(c);
}

function caja(): HTMLElement | null {
  return typeof document === "undefined" ? null : document.getElementById("ya-ganaron");
}

const texto = (): string => document.getElementById("ya-ganaron-texto")?.textContent ?? "";
const pintada = (c: HTMLElement): boolean => c.style.display !== "none" && texto() !== "";

/** El texto de la línea si se ve ahora: pintada, sin una parte escondida alrededor y dentro de la pantalla. Vacío si no. */
function aLaVista(): string {
  const c = caja();
  return c && pintada(c) && c.closest("[hidden]") === null && enPantalla ? texto() : "";
}

/** Mira cómo está la línea. Va cada vez que se pinta y cada vez que cambia el momento a la vista. */
export function mirarLaLinea(): void {
  const c = caja();
  if (!c) return;
  observar(c);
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
