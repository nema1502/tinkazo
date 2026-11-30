import "./confianza.css";
import { esc } from "../dom";
import { texto as t, onLangChange } from "../idioma";
import { respuestasConfianza, type Respuesta, type EstadoRespuesta } from "../respuestas-confianza";
import type { Ref } from "../../workers/enlaces/src/conteo";

type Servicio = Pick<typeof respuestasConfianza, "disponible" | "confirmada" | "enDuda" | "alCambiar" | "enviar">;
const MENSAJE: Record<EstadoRespuesta | "lista", string> = {
  lista: "", pendiente: "trustSending", recibida: "trustReceived", incierta: "trustUnknown",
  rechazada: "trustRejected", bloqueada: "trustBlocked",
};
/** Al montar o al cambiar otra pestaña: confirmada, en duda (un envío salió sin confirmar) o lista. */
function desdeLaMarca(servicio: Servicio, ref: Ref): EstadoRespuesta | "lista" {
  return servicio.confirmada(ref) ? "recibida" : servicio.enDuda(ref) ? "incierta" : "lista";
}
/** Montar una vez; repintar nunca registra listeners ni envía nada. */
export function montarConfianza(box: HTMLElement, ref: Ref, servicio: Servicio = respuestasConfianza): void {
  if (box.dataset.montada || !servicio.disponible(ref)) return;
  box.dataset.montada = "1";
  let estado: EstadoRespuesta | "lista" = desdeLaMarca(servicio, ref);
  let seleccion: Respuesta | undefined;
  /** El botón avisa que podría contar dos veces mientras haya un envío sin confirmar. */
  const avisa = (): boolean => estado === "incierta" || servicio.enDuda(ref);
  function pintar(): void {
    box.hidden = !servicio.disponible(ref);
    if (box.hidden) return;
    const bloqueada = estado === "pendiente" || estado === "recibida";
    box.innerHTML = `<form class="confianza-form"><fieldset ${bloqueada ? "disabled" : ""} aria-describedby="confianza-nota confianza-estado">
      <legend>${esc(t("trustQuestion"))}</legend>
      <p class="note" id="confianza-nota">${esc(t("trustOptional"))}</p>
      <div class="confianza-opciones">${([["yes", "trustYes"], ["no", "trustNo"], ["unsure", "trustUnsure"]] as const).map(([v, k]) =>
        `<label><input type="radio" name="trust" value="${v}" required ${seleccion === v ? "checked" : ""}> ${esc(t(k))}</label>`).join("")}</div>
      <button type="submit" class="ghost" ${bloqueada ? "disabled" : ""}>${esc(t(avisa() && !bloqueada ? "trustRetry" : "trustSend"))}</button>
      </fieldset><p class="note" id="confianza-estado" role="status" aria-live="polite">${esc(MENSAJE[estado] ? t(MENSAJE[estado]) : "")}</p></form>`;
  }
  box.addEventListener("change", (e) => {
    const input = e.target;
    if (input instanceof HTMLInputElement && input.name === "trust") seleccion = input.value as Respuesta;
  });
  box.addEventListener("submit", (e) => {
    e.preventDefault();
    if (!seleccion || estado === "pendiente" || estado === "recibida") return;
    const reintento = avisa();
    estado = "pendiente";
    pintar();
    void servicio.enviar(ref, seleccion, reintento).then((s) => { estado = s; pintar(); });
  });
  // Otra pestaña del mismo sorteo respondió o está mandando: esta se entera sin recargar.
  servicio.alCambiar(ref, () => {
    if (estado === "pendiente") return;
    const nuevo = desdeLaMarca(servicio, ref);
    if (nuevo !== "lista") estado = nuevo;
    pintar();
  });
  onLangChange(pintar);
  pintar();
}
