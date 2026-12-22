import { t } from "../i18n";
import { copiarTexto } from "./copiar-texto";

/**
 * La dirección de una cuenta, entera y con su botón para copiarla: la caja de fondos (`wallet-ui.ts`) y la caja de la red cuando a
 * la cuenta le falta saldo (`red.ts`). Con `seAnuncia`, la caja se lee sola al aparecer: la dirección queda afuera de esa lectura,
 * que la deletrearía entera, y se copia con el botón.
 */
export function filaDeDireccion(direccion: string, seAnuncia = false): HTMLElement {
  const fila = document.createElement("div");
  fila.className = "fund-addr";
  const texto = document.createElement("code");
  texto.textContent = direccion;
  if (seAnuncia) texto.setAttribute("aria-hidden", "true");
  const copiar = document.createElement("button");
  copiar.type = "button";
  copiar.className = "mini";
  copiar.textContent = t("fundCopy");
  copiar.addEventListener("click", () => {
    void copiarTexto(direccion, fila).then((copiada) => {
      if (copiada) copiar.textContent = t("copied");
      // Sin portapapeles queda seleccionada, para copiarla a mano.
      else getSelection()?.selectAllChildren(texto);
    });
  });
  fila.append(texto, copiar);
  return fila;
}
