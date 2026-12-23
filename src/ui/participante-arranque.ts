import { t } from "../i18n";
import type { DatosParticipante } from "../sala/participante";

/**
 * La entrada de quien juega en la sala desde su celular (`#participante=`), con la pantalla del mundo prendida. La página se corre apenas
 * arranca el guion, así no se ve otra cosa mientras baja lo suyo (`participante-vestido.ts`), y con mala señal se lee que está entrando. Sin el mundo nada de esto corre: abre la
 * vista de siempre (`espectador.ts`).
 */
const SOLO_LO_SUYO = `body[data-participa] > :is(header, main, footer, .siguiente, .cp-pie) { display: none !important; }
body[data-participa] { background: #171126 url("/juegos/portada/race-360.webp${import.meta.env.VITE_FOTOS ?? ""}") center / cover no-repeat; overflow: hidden; }
body[data-participa] > .pv-viene { position: fixed; top: 42%; left: 50%; width: max-content; max-width: calc(100% - 36px); margin: 0; padding: 12px 22px 15px; border-radius: 18px; background: rgba(23, 17, 38, .86); color: #f6efe2; font-size: 24px; font-weight: 900; line-height: 1.15; text-align: center; transform: translateX(-50%); }
body[data-participa] > .espera { gap: 22px; background: rgba(23, 17, 38, .82); color: #f6efe2; }
body[data-participa] > .espera .espera-motivo { font-size: 26px; font-weight: 900; }
body[data-participa] > .espera button.espera-accion { padding: 8px 28px; border: 0; border-radius: 18px; background: #ff5cb3; color: #191919; box-shadow: 0 7px 0 #a4326f; font-size: 22px; text-transform: none; transform: none; }
body[data-participa] > .espera button.espera-accion:focus-visible { outline: 3px solid #f6efe2; outline-offset: 4px; }`;

export function correrLaPagina(): void {
  document.body.dataset.participa = "";
  const hoja = document.createElement("style");
  hoja.textContent = SOLO_LO_SUYO;
  document.head.append(hoja);
  const dice = document.createElement("p");
  dice.className = "pv-viene";
  dice.setAttribute("role", "status");
  dice.textContent = t("jiPEstadoEntra");
  document.body.append(dice);
}
/** Ya hay otra cosa para leer. */
const yaVino = (): void => document.querySelector(".pv-viene")?.remove();

/** Lo que se lee si no baja: nunca una pantalla vacía. */
function noBajo(): void {
  yaVino();
  const caja = document.createElement("div"), dice = document.createElement("p"), otra = document.createElement("button");
  caja.className = "espera";
  caja.setAttribute("role", "alert");
  dice.className = "espera-motivo";
  dice.textContent = t("jiPErrRed");
  otra.className = "primary espera-accion";
  otra.type = "button";
  otra.textContent = t("espProbar");
  otra.addEventListener("click", () => location.reload());
  caja.append(dice, otra);
  document.body.append(caja);
  otra.focus();
}

/** Abre su pantalla. Si no baja se prueba una vez más, porque con mala señal suele alcanzar, y después se dice y se ofrece volver a cargar. */
export async function abrirAlParticipante(leer: () => Promise<DatosParticipante | null>): Promise<void> {
  const abrir = async (): Promise<void> => {
    const [m, datos] = await Promise.all([import("./participante-vestido"), leer()]);
    m.abrirParticipanteVestido(datos);
    yaVino();
  };
  await abrir().catch(() => new Promise((r) => setTimeout(r, 1_500)).then(abrir)).catch(noBajo);
}
