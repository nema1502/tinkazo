import { t } from "../i18n";
import { app } from "../state";

/**
 * El ejemplo (`?demo=`) se sella solo. Mientras se prepara, la tecla lo dice y queda apagada: sin cuenta ofrecía entrar, que para mirarlo
 * no hace falta, y la ventana quedaba abierta encima del juego. Al sellar, la tecla pasa a ser del sello. Lo que devuelve la suelta si
 * no se llegó a sellar.
 */
export function laTeclaSePrepara(): (pintar: () => void) => void {
  const tecla = document.getElementById("btn-freeze") as HTMLButtonElement | null;
  if (tecla) {
    tecla.disabled = true;
    tecla.dataset.i = "demoPreparando";
    tecla.textContent = t("demoPreparando");
  }
  return (pintar) => {
    if (!tecla || app.frozen) return;
    tecla.disabled = false;
    pintar();
  };
}
