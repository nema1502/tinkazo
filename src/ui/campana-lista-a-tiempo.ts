/**
 * Lo que quien pagó su evento tiene que saber antes de la noche, arriba del panel de su campaña: que puede cerrar la lista una sola vez
 * más, o que falta algo de nuestro lado para su sorteo. Sale de lo que contesta el servicio de su cuenta (`EventoDeHoy.empresa`), que lo
 * dice solo si aparta lo de quien pagó: si no, este renglón no existe.
 *
 * Se dice al abrir el panel y con la página quieta, nunca desde el toque de Sellar o Sortear hasta que se cierra el resultado: mientras
 * tanto queda como estaba, y se pone al día al armar la lista que sigue. Con una sola salvedad: ya sellada, se saca lo del último cierre, que
 * se acaba de usar.
 */
import { getLang, type Lang, onLangChange } from "../idioma";
import { app } from "../state";
import { cobroPorUso } from "../stellar/cobro-oficial";
import { type EventoDeEmpresa, eventoDeEmpresa } from "../stellar/evento-pagado";
import { estadoDelPatrocinio, ultimoEstado } from "../stellar/patrocinador";
import { alCambiarElToqueDeSellar, seTocoSellar } from "./logo-a-tiempo";
import { enPlenoSorteo } from "./show/en-pleno-sorteo";
import { currentSession } from "./wallet-ui";
import { irAPagina } from "../se-va";

const ESCRIBIR_A = "hola@tinkazo.app";
const ID = "cpo-a-tiempo";

export const TEXTOS_A_TIEMPO: Readonly<Record<Lang, Readonly<Record<"ultimo" | "falta" | "escribir" | "asunto", string>>>> = {
  es: {
    ultimo: "Podés cerrar la lista una vez más en este evento. Esperá a que estén todos.",
    falta: "Falta algo de nuestro lado para tu sorteo. Escribinos ahora a hola@tinkazo.app y lo dejamos listo.",
    escribir: "Escribir a Tinkazo",
    asunto: "Falta algo para el sorteo de mi evento",
  },
  en: {
    ultimo: "You can close the list one more time in this event. Wait until everyone is in.",
    falta: "Something is missing on our side for your draw. Write to us now at hola@tinkazo.app and we will get it ready.",
    escribir: "Write to Tinkazo",
    asunto: "Something is missing for my event's draw",
  },
};

/** Qué se le dice de su evento pagado, o null si no hay nada que decir. Lo que falta de nuestro lado va primero: es lo que se arregla con tiempo. */
export function queDecir(empresa: EventoDeEmpresa | null): "falta" | "ultimo" | null {
  if (!empresa) return null;
  return empresa.falta ? "falta" : empresa.cierres === 1 ? "ultimo" : null;
}

/** Desde el toque hasta que se cierra el resultado. */
const enElMomento = (): boolean => app.frozen !== null || seTocoSellar() || enPlenoSorteo();

/** Pone el renglón en el panel ya montado y lo mantiene al día. Devuelve cómo dejar de hacerlo. */
export function decirATiempo(panel: HTMLElement): () => void {
  const pintar = (): void => {
    let lugar = panel.querySelector<HTMLElement>(`#${ID}`);
    if (enElMomento()) {
      if (app.frozen !== null && !seTocoSellar() && lugar?.dataset.dice?.startsWith("ultimo")) lugar.remove();
      return;
    }
    const cuenta = currentSession()?.address ?? null;
    const que = cuenta && cobroPorUso() ? queDecir(eventoDeEmpresa(ultimoEstado(cuenta))) : null;
    if (!que) {
      lugar?.remove();
      return;
    }
    const tx = TEXTOS_A_TIEMPO[getLang()];
    if (lugar?.dataset.dice === `${que}-${getLang()}`) return;
    if (!lugar) {
      lugar = document.createElement("div");
      lugar.id = ID;
      lugar.setAttribute("role", "status");
      // Aire hasta la acción principal del panel, que va justo abajo.
      lugar.style.marginBottom = "12px";
      (panel.querySelector("#cpo-cab") ?? panel).append(lugar);
    }
    lugar.dataset.dice = `${que}-${getLang()}`;
    const frase = document.createElement("p");
    frase.className = "cpo-nota";
    frase.textContent = tx[que];
    lugar.replaceChildren(frase);
    if (que !== "falta") return;
    const escribir = document.createElement("button");
    escribir.type = "button";
    escribir.className = "ghost";
    escribir.textContent = tx.escribir;
    escribir.addEventListener("click", () => irAPagina(`mailto:${ESCRIBIR_A}?subject=${encodeURIComponent(tx.asunto)}`));
    lugar.append(escribir);
  };
  /** Al abrir el panel y al entrar con otra cuenta se pregunta, así se sabe con tiempo. En el momento del sorteo, nada. */
  const preguntar = (): void => {
    const cuenta = currentSession()?.address;
    if (cuenta?.startsWith("G") && cobroPorUso() && !enElMomento()) void estadoDelPatrocinio(cuenta).catch(() => undefined);
    pintar();
  };
  const avisos = ["tinkazo:patrocinio", "tinkazo:momento"] as const;
  for (const a of avisos) document.addEventListener(a, pintar);
  document.addEventListener("tinkazo:sesion", preguntar);
  const dejarElToque = alCambiarElToqueDeSellar(pintar);
  onLangChange(pintar);
  preguntar();
  return () => {
    dejarElToque();
    for (const a of avisos) document.removeEventListener(a, pintar);
    document.removeEventListener("tinkazo:sesion", preguntar);
  };
}
