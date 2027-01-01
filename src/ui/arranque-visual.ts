import { iniciarControlesDelEstadio } from "./estadio-controles";
import { iniciarLogoEnElEstadio } from "./logo-sorteo";
import { billeteraEnOtraRed, currentSession } from "./wallet-ui";
import { guardarBorrador } from "./participants";
import { elegirJuegoSinMas, queHariaElSello, setGame, soltarElElegido } from "./freeze";
import { conectarVitrina, iniciarFicha } from "./ficha";
import { ponerPaginaDeLaMesa } from "./momentos/en-la-mesa";
import { montarMomentos } from "./momentos/momentos";

/**
 * El estadio, todavía oculto, y después la vitrina, la ficha y la herramienta por momentos (#626): mover las piezas de siempre a su
 * lugar. Los controles de la herramienta ya escuchan desde el primer turno. Va todo junto: el estadio solo no pesa nada, y en un turno
 * aparte el navegador volvía a acomodar la página una vez más.
 */
export function armarLaMesa(): void {
  iniciarControlesDelEstadio();
  iniciarLogoEnElEstadio();
  conectarVitrina({ elegir: elegirJuegoSinMas, poner: setGame, alSellar: queHariaElSello, soltar: soltarElElegido });
  iniciarFicha();
  ponerPaginaDeLaMesa({ cuenta: currentSession, otraRed: billeteraEnOtraRed, guardar: guardarBorrador });
  montarMomentos();
}
