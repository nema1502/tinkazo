import "./confianza.css";
import { esc } from "../dom";
import { texto as t, onLangChange } from "../idioma";
import { respuestasConfianza, type Respuesta, type EstadoRespuesta } from "../respuestas-confianza";
import type { Ref } from "../../workers/enlaces/src/conteo";

type Servicio = Pick<typeof respuestasConfianza, "disponible" | "confirmada" | "enDuda" | "enCamino" | "alCambiar" | "enviar">;
const MENSAJE: Record<EstadoRespuesta | "lista", string> = {
  lista: "", pendiente: "trustSending", recibida: "trustReceived", incierta: "trustUnknown", otraEnDuda: "trustUnknown",
  rechazada: "trustRejected", bloqueada: "trustBlocked", sinGuardar: "trustNoStorage",
};
/**
 * Al montar o al cambiar otra pestaña: confirmada, en camino (otra pestaña está mandando y no pasó su plazo), en duda
 * (un envío salió sin confirmar) o lista.
 */
function desdeLaMarca(servicio: Servicio, ref: Ref): EstadoRespuesta | "lista" {
  if (servicio.confirmada(ref)) return "recibida";
  if (servicio.enCamino(ref) > 0) return "pendiente";
  return servicio.enDuda(ref) ? "incierta" : "lista";
}
/**
 * Montar una vez; repintar nunca registra listeners ni envía nada. Que el navegador deja guardar la marca se prueba
 * solo aquí: si falla, la pregunta no se ofrece, y una vez ofrecida no se esconde ni pierde su aviso.
 */
export function montarConfianza(box: HTMLElement, ref: Ref, servicio: Servicio = respuestasConfianza): void {
  if (box.dataset.montada || !servicio.disponible(ref)) return;
  box.dataset.montada = "1";
  /** Lo que devolvió el último envío de esta pestaña (o `lista` si no mandó nada). */
  let estado: EstadoRespuesta | "lista" = "lista";
  /** Un envío de esta pestaña pudo haberse sumado: el aviso queda aunque después no se pueda leer la marca. */
  let dudaPropia = false;
  let seleccion: Respuesta | undefined;
  /** Lo que se pintó la última vez: la marca que se vio y si el botón avisaba que podría contar dos veces. */
  let marcaPintada: EstadoRespuesta | "lista" = "lista";
  let avisoPintado = false;
  /** Mientras otra pestaña está mandando, el repintado para cuando venza su plazo. */
  let reloj: ReturnType<typeof setTimeout> | undefined;
  /**
   * Lo que se muestra. Nunca dice que no se guardó si un envío de este sorteo pudo haberse guardado: la duda (de esta
   * pestaña o de otra) gana sobre un rechazo. Mientras otra pestaña está mandando dice Enviando y no deja mandar. Si
   * otra pestaña deshace su marca, esta vuelve a lo suyo.
   */
  function aMostrar(marca: EstadoRespuesta | "lista"): EstadoRespuesta | "lista" {
    if (estado === "pendiente") return "pendiente";
    if (estado === "recibida" || marca === "recibida") return "recibida";
    if (marca === "pendiente") return "pendiente";
    if (marca === "incierta" || dudaPropia) return "incierta";
    return estado === "incierta" ? "lista" : estado;
  }
  function pintar(): void {
    box.hidden = false;
    marcaPintada = desdeLaMarca(servicio, ref);
    clearTimeout(reloj);
    if (marcaPintada === "pendiente") reloj = setTimeout(pintar, servicio.enCamino(ref) + 50);
    const visto = aMostrar(marcaPintada);
    const bloqueada = visto === "pendiente" || visto === "recibida";
    avisoPintado = visto === "incierta";
    box.innerHTML = `<form class="confianza-form"><fieldset ${bloqueada ? "disabled" : ""} aria-describedby="confianza-nota confianza-estado">
      <legend>${esc(t("trustQuestion"))}</legend>
      <p class="note" id="confianza-nota">${esc(t("trustOptional"))}</p>
      <div class="confianza-opciones">${([["yes", "trustYes"], ["no", "trustNo"], ["unsure", "trustUnsure"]] as const).map(([v, k]) =>
        `<label><input type="radio" name="trust" value="${v}" required ${seleccion === v ? "checked" : ""}> ${esc(t(k))}</label>`).join("")}</div>
      <button type="submit" class="ghost" ${bloqueada ? "disabled" : ""}>${esc(t(avisoPintado ? "trustRetry" : "trustSend"))}</button>
      </fieldset><p class="note" id="confianza-estado" role="status" aria-live="polite">${esc(MENSAJE[visto] ? t(MENSAJE[visto]) : "")}</p></form>`;
  }
  box.addEventListener("change", (e) => {
    const input = e.target;
    if (input instanceof HTMLInputElement && input.name === "trust") seleccion = input.value as Respuesta;
  });
  box.addEventListener("submit", (e) => {
    e.preventDefault();
    if (!seleccion || estado === "pendiente" || estado === "recibida") return;
    // Se decide por lo que se mostró. Si la marca cambió desde el último repintado (otra pestaña todavía no avisó),
    // no se manda nada en este clic: se repinta con lo que corresponde.
    if (desdeLaMarca(servicio, ref) !== marcaPintada) { pintar(); return; }
    const visto = aMostrar(marcaPintada);
    if (visto === "recibida" || visto === "pendiente") return;
    const reintento = avisoPintado;
    estado = "pendiente";
    pintar();
    void servicio.enviar(ref, seleccion, reintento).then((s) => {
      // `pendiente` es que otra pestaña está mandando y esta no mandó nada: lo dice la marca. `otraEnDuda` es que este
      // envío no se sumó: la duda que queda es de otro envío y la muestra la marca mientras siga ahí.
      estado = s === "pendiente" ? "lista" : s === "otraEnDuda" ? "rechazada" : s;
      // Solo la duda de un envío de esta pestaña queda aunque la marca cambie.
      if (s === "incierta") dudaPropia = true;
      if (s === "recibida") dudaPropia = false;
      pintar();
    });
  });
  // Otra pestaña del mismo sorteo respondió, está mandando o le rechazaron el envío: esta se repinta sin recargar.
  servicio.alCambiar(ref, () => {
    if (estado !== "pendiente") pintar();
  });
  onLangChange(pintar);
  pintar();
}
