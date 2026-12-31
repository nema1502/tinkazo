import { iniciarControlesDelEstadio } from "./estadio-controles";
import { iniciarLogoEnElEstadio } from "./logo-sorteo";
import { billeteraEnOtraRed, currentSession } from "./wallet-ui";
import { guardarBorrador } from "./participants";
import { elegirJuegoSinMas, queHariaElSello, setGame, soltarElElegido } from "./freeze";
import { conectarVitrina, iniciarFicha } from "./ficha";
import { ponerPaginaDeLaMesa } from "./momentos/en-la-mesa";
import { montarMomentos } from "./momentos/momentos";

/** Solo el estadio, todavía oculto: los controles de la herramienta ya escuchan desde el primer turno. */
export function armarLoVisual(): void {
  iniciarControlesDelEstadio();
  iniciarLogoEnElEstadio();
}

/**
 * La vitrina, la ficha y la herramienta por momentos (#626): mover las piezas de siempre a su lugar. Va en la última
 * etapa porque con la pantalla del mundo la mesa todavía no se ve (el mundo espera a que esté armada), y en la mesa sin
 * mundo se sigue armando en el primer turno, como siempre.
 */
export function armarLosMomentos(): void {
  conectarVitrina({ elegir: elegirJuegoSinMas, poner: setGame, alSellar: queHariaElSello, soltar: soltarElElegido });
  iniciarFicha();
  ponerPaginaDeLaMesa({ cuenta: currentSession, otraRed: billeteraEnOtraRed, guardar: guardarBorrador });
  montarMomentos();
}
