import { iniciarFeedback, origenDelResultado } from "../feedback";
import { enEnsayo } from "../ensayo-modo";
import { app } from "../state";
import { iniciarLaMarcaSiHay } from "../marca-de-empresa/traer";
import { initOrganizadorInteractivo } from "../sala/organizador";
import { iniciarControlesDelEstadio } from "./estadio-controles";
import { iniciarLogoEnElEstadio } from "./logo-sorteo";
import { montarAvisoDePlata } from "./premio-plata";
import { initLumaAyuda } from "./luma-ayuda";
import { billeteraEnOtraRed, currentSession } from "./wallet-ui";
import { guardarBorrador } from "./participants";
import { elegirJuegoSinMas, queHariaElSello, setGame, soltarElElegido } from "./freeze";
import { conectarVitrina, iniciarFicha } from "./ficha";
import { ponerPaginaDeLaMesa } from "./momentos/en-la-mesa";
import { montarMomentos } from "./momentos/momentos";

/**
 * Lo visual que se suma a la herramienta ya armada (#1000, segunda parte): la marca, el logo del estadio, el aviso de
 * premio en plata, los juegos interactivos, el pie de feedback y la ayuda de Luma.
 * No es lo que hace falta para responder un toque, así que corre en su propia etapa,
 * cuando el navegador ya atendió los botones. Se guarda el mismo orden de siempre entre ellas.
 */
export function armarLoVisual(): void {
  iniciarControlesDelEstadio();
  iniciarLaMarcaSiHay();
  iniciarLogoEnElEstadio();
  montarAvisoDePlata();
  initOrganizadorInteractivo();
  iniciarFeedback(
    () => app.game,
    () => origenDelResultado(new URLSearchParams(location.search).has("demo"), enEnsayo()),
  );
  initLumaAyuda();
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
