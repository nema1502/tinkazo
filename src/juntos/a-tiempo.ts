import { seTocoSellar } from "../ui/logo-a-tiempo";
import { sorteoEnMarcha } from "../ui/sorteo-en-marcha";
import { laSalaMira } from "../ui/tapa-la-sala";
import { hayToqueQueEspera } from "../ui/toque-que-espera";

/**
 * Lo que se pide con un toque y baja aparte (la pantalla que se proyecta, la invitación, la lista en grande) puede llegar cuando la
 * persona ya tocó Sellar o Sortear. Desde ese toque no se abre nada (docs/ux.md, principio 9).
 */

/** Se tocó Sellar o Sortear y el show todavía no salió: también mientras se sella, cuando la página no muestra nada todavía. */
export const yaSeTocoSortear = (): boolean => seTocoSellar() || hayToqueQueEspera() || sorteoEnMarcha();

const saleElJuego = (): boolean => document.querySelector(".game-card, .cortina") !== null || document.getElementById("stadium")?.style.display === "block";

/**
 * Se llama con el toque, y lo que devuelve dice si lo pedido todavía se puede abrir. Lo que ya estaba a la vista al tocar no cuenta:
 * desde el resultado en grande también se invita a mirar.
 */
export function siguePudiendo(): () => boolean {
  const tapada = laSalaMira(), conJuego = saleElJuego();
  return () => !yaSeTocoSortear() && (tapada || !laSalaMira()) && (conJuego || !saleElJuego());
}
