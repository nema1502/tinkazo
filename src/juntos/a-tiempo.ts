import { app } from "../state";
import { alCambiarElToqueDeSellar, seTocoSellar } from "../ui/logo-a-tiempo";
import { sorteoEnMarcha } from "../ui/sorteo-en-marcha";
import { cuidarElMomento, SE_TOCO_SELLAR } from "../ui/qr-tocar";
import { laSalaMira } from "../ui/tapa-la-sala";
import { alCambiarLaEsperaDelToque, hayToqueQueEspera } from "../ui/toque-que-espera";

/**
 * Lo que se pide con un toque y baja aparte (la pantalla que se proyecta, la invitación, la lista en grande) puede llegar cuando la
 * persona ya tocó Sellar o Sortear. Desde ese toque no se abre nada (docs/ux.md, principio 9).
 */

/** Se tocó Sellar o Sortear y el show todavía no salió: también mientras se sella, cuando la página no muestra nada todavía. */
export const yaSeTocoSortear = (): boolean => seTocoSellar() || hayToqueQueEspera() || sorteoEnMarcha();

/** Cuántas veces se tocó Sellar: con el sello ya listo, o fallado, el toque dejó de estar en curso y nada más lo recuerda. */
let toques = 0;
const contarElToque = (): void => {
  if (!seTocoSellar() && !hayToqueQueEspera()) return;
  toques++;
  if (typeof document !== "undefined") document.dispatchEvent(new Event(SE_TOCO_SELLAR));
};
alCambiarElToqueDeSellar(contarElToque);
alCambiarLaEsperaDelToque(contarElToque);

/** Si desde el pedido nada se movió: no se tocó Sellar, el sello es el que había y no salió quien gana. */
export function mismoSorteo(): () => boolean {
  const sello = app.frozen, salio = app.drawn !== null, tocado = toques, enPleno = seTocoSellar() || hayToqueQueEspera();
  return () => !enPleno && !yaSeTocoSortear() && toques === tocado && app.frozen === sello && (app.drawn !== null) === salio;
}

const saleElJuego = (): boolean => document.querySelector(".game-card, .cortina") !== null || document.getElementById("stadium")?.style.display === "block";

/**
 * Se llama con el toque, y lo que devuelve dice si lo pedido todavía se puede abrir. Lo que ya estaba a la vista al tocar no cuenta:
 * desde el resultado en grande también se invita a mirar.
 */
export function siguePudiendo(): () => boolean {
  const tapada = laSalaMira(), conJuego = saleElJuego(), igual = mismoSorteo();
  return () => igual() && (tapada || !laSalaMira()) && (conJuego || !saleElJuego());
}
// Un código que se toca para agrandarlo también baja aparte.
cuidarElMomento(siguePudiendo);
