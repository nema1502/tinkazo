// @vitest-environment jsdom
import { beforeEach, expect, it, vi } from "vitest";
import { T } from "../i18n";
import { setLang } from "../idioma";
import { montarConfianza } from "./confianza";
import type { EstadoRespuesta, Respuesta } from "../respuestas-confianza";
import type { Ref } from "../../workers/enlaces/src/conteo";
import deployments from "../stellar/deployments.json";

/** La vista de la pregunta con un servicio de mentira: sin red ni almacenamiento, solo lo que muestra y lo que pide. */
const ref = { net: "testnet", contract: deployments.testnet.contractId, id: "278" } as const;
/** `camino`: otra pestaña está mandando y le quedan 1.000 ms de plazo. */
type Marca = "nada" | "saliendo" | "camino" | "1";
function servicioFalso(marca: Marca = "nada") {
  let m = marca;
  let avisar: () => void = () => undefined;
  const enviar = vi.fn<(r: Ref, a: Respuesta, reintento?: boolean) => Promise<EstadoRespuesta>>().mockResolvedValue("recibida");
  const disponible = vi.fn(() => true);
  const servicio = {
    disponible,
    confirmada: () => m === "1",
    enDuda: () => m === "saliendo" || m === "camino",
    enCamino: () => m === "camino" ? 1000 : 0,
    alCambiar: (_r: Ref, fn: () => void) => { avisar = fn; },
    enviar,
  };
  return {
    servicio, enviar, disponible,
    /** Otra pestaña cambia la marca y el aviso llega. */
    otraPestana: (v: Marca) => { m = v; avisar(); },
    /** Otra pestaña cambia la marca y el aviso todavía no llegó a esta. */
    sinAvisoTodavia: (v: Marca) => { m = v; },
  };
}
let box: HTMLElement;
beforeEach(() => {
  document.body.innerHTML = '<aside id="confianza" hidden></aside>';
  box = document.getElementById("confianza") as HTMLElement;
});
const boton = (): HTMLButtonElement => box.querySelector("button") as HTMLButtonElement;
const estado = (): string => box.querySelector("#confianza-estado")?.textContent ?? "";
function responder(valor: Respuesta): void {
  const input = box.querySelector<HTMLInputElement>(`input[value="${valor}"]`) as HTMLInputElement;
  input.checked = true;
  input.dispatchEvent(new Event("change", { bubbles: true }));
  box.querySelector("form")!.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
}
const esperar = (): Promise<void> => new Promise((r) => setTimeout(r, 0));

it("sin marca arranca lista, sin aviso de contar dos veces", () => {
  const { servicio } = servicioFalso();
  montarConfianza(box, ref, servicio);
  expect(box.hidden).toBe(false);
  expect(boton().textContent).toBe(T.es.trustSend);
  expect(estado()).toBe("");
});
it("con un envío sin confirmar de antes de recargar arranca en duda, con el aviso y el reintento", async () => {
  const { servicio, enviar } = servicioFalso("saliendo");
  montarConfianza(box, ref, servicio);
  expect(estado()).toBe(T.es.trustUnknown);
  expect(boton().textContent).toBe(T.es.trustRetry);
  expect(boton().disabled).toBe(false);
  responder("yes");
  await esperar();
  expect(enviar).toHaveBeenCalledExactlyOnceWith(ref, "yes", true);
  expect(estado()).toBe(T.es.trustReceived);
});
it("un rechazo seguro dice que no se guardó, sin la advertencia de contar dos veces", async () => {
  const { servicio, enviar } = servicioFalso();
  enviar.mockResolvedValue("rechazada");
  montarConfianza(box, ref, servicio);
  responder("no");
  await esperar();
  expect(enviar).toHaveBeenCalledExactlyOnceWith(ref, "no", false);
  expect(estado()).toBe(T.es.trustRejected);
  expect(boton().textContent).toBe(T.es.trustSend);
  expect(boton().disabled).toBe(false);
});
it("la duda tras un envío deja el reintento con su advertencia", async () => {
  const { servicio, enviar } = servicioFalso();
  enviar.mockResolvedValue("incierta");
  montarConfianza(box, ref, servicio);
  responder("unsure");
  await esperar();
  expect(estado()).toBe(T.es.trustUnknown);
  expect(boton().textContent).toBe(T.es.trustRetry);
});
it("se entera de lo que pasa en otra pestaña del mismo sorteo", () => {
  const { servicio, otraPestana } = servicioFalso();
  montarConfianza(box, ref, servicio);
  otraPestana("saliendo");
  expect(estado()).toBe(T.es.trustUnknown);
  expect(boton().textContent).toBe(T.es.trustRetry);
  otraPestana("1");
  expect(estado()).toBe(T.es.trustReceived);
  expect(boton().disabled).toBe(true);
});
it("un reintento rechazado después de una duda sigue avisando la duda, no dice que no se guardó", async () => {
  const { servicio, enviar } = servicioFalso("saliendo");
  enviar.mockResolvedValue("rechazada");
  montarConfianza(box, ref, servicio);
  responder("yes");
  await esperar();
  expect(enviar).toHaveBeenCalledExactlyOnceWith(ref, "yes", true);
  expect(estado()).toBe(T.es.trustUnknown);
  expect(boton().textContent).toBe(T.es.trustRetry);
});
it("después de una duda propia, un rechazo tampoco dice que no se guardó, aunque ya no se lea la marca", async () => {
  const { servicio, enviar, otraPestana } = servicioFalso();
  enviar.mockResolvedValue("incierta");
  montarConfianza(box, ref, servicio);
  responder("no");
  await esperar();
  enviar.mockResolvedValue("rechazada");
  responder("no");
  await esperar();
  expect(enviar).toHaveBeenLastCalledWith(ref, "no", true);
  expect(estado()).toBe(T.es.trustUnknown);
  otraPestana("nada");
  expect(estado()).toBe(T.es.trustUnknown);
  expect(boton().textContent).toBe(T.es.trustRetry);
});
it("si la otra pestaña deshace su marca porque se la rechazaron, esta vuelve a estar lista sin aviso", () => {
  const { servicio, otraPestana } = servicioFalso();
  montarConfianza(box, ref, servicio);
  otraPestana("saliendo");
  expect(estado()).toBe(T.es.trustUnknown);
  otraPestana("nada");
  expect(estado()).toBe("");
  expect(boton().textContent).toBe(T.es.trustSend);
  expect(boton().disabled).toBe(false);
});
it("con el botón en Enviar respuesta, si otra pestaña empezó a mandar y el aviso no llegó, no manda y repinta con la duda", async () => {
  const { servicio, enviar, sinAvisoTodavia } = servicioFalso();
  montarConfianza(box, ref, servicio);
  expect(boton().textContent).toBe(T.es.trustSend);
  sinAvisoTodavia("saliendo");
  responder("yes");
  await esperar();
  expect(enviar).not.toHaveBeenCalled();
  expect(estado()).toBe(T.es.trustUnknown);
  expect(boton().textContent).toBe(T.es.trustRetry);
  // Con el aviso a la vista, el siguiente clic sí manda, como reintento.
  responder("yes");
  await esperar();
  expect(enviar).toHaveBeenCalledExactlyOnceWith(ref, "yes", true);
});
it("con el botón en Enviar respuesta, si otra pestaña ya confirmó y el aviso no llegó, no manda y muestra la confirmación", async () => {
  const { servicio, enviar, sinAvisoTodavia } = servicioFalso();
  montarConfianza(box, ref, servicio);
  sinAvisoTodavia("1");
  responder("no");
  await esperar();
  expect(enviar).not.toHaveBeenCalled();
  expect(estado()).toBe(T.es.trustReceived);
  expect(boton().disabled).toBe(true);
});
it("con el aviso a la vista, si la duda se deshizo antes del clic, no manda y vuelve a Enviar respuesta", async () => {
  const { servicio, enviar, sinAvisoTodavia } = servicioFalso("saliendo");
  montarConfianza(box, ref, servicio);
  sinAvisoTodavia("nada");
  responder("yes");
  await esperar();
  expect(enviar).not.toHaveBeenCalled();
  expect(boton().textContent).toBe(T.es.trustSend);
  responder("yes");
  await esperar();
  expect(enviar).toHaveBeenCalledExactlyOnceWith(ref, "yes", false);
});
it("la prueba de guardar se hace una vez al montar, y después la caja no se esconde", async () => {
  const { servicio, enviar, disponible, otraPestana } = servicioFalso();
  enviar.mockResolvedValue("incierta");
  montarConfianza(box, ref, servicio);
  responder("yes");
  await esperar();
  disponible.mockReturnValue(false);
  otraPestana("saliendo");
  expect(disponible).toHaveBeenCalledTimes(1);
  expect(box.hidden).toBe(false);
  expect(estado()).toBe(T.es.trustUnknown);
});
it("si la prueba de guardar falla al montar, la pregunta no se ofrece", () => {
  const { servicio, disponible } = servicioFalso();
  disponible.mockReturnValue(false);
  montarConfianza(box, ref, servicio);
  expect(box.hidden).toBe(true);
  expect(box.innerHTML).toBe("");
});
it("con la respuesta ya confirmada arranca recibida y no deja mandar", () => {
  const { servicio, enviar } = servicioFalso("1");
  montarConfianza(box, ref, servicio);
  expect(estado()).toBe(T.es.trustReceived);
  expect(boton().disabled).toBe(true);
  expect(enviar).not.toHaveBeenCalled();
});
it("mientras otra pestaña manda dice Enviando y no deja mandar, sin el aviso de contar dos veces, hasta que vence su plazo", async () => {
  vi.useFakeTimers();
  try {
    const { servicio, enviar, otraPestana, sinAvisoTodavia } = servicioFalso();
    montarConfianza(box, ref, servicio);
    otraPestana("camino");
    expect(estado()).toBe(T.es.trustSending);
    expect(boton().disabled).toBe(true);
    expect(boton().textContent).toBe(T.es.trustSend);
    responder("yes");
    expect(enviar).not.toHaveBeenCalled();
    // Vence el plazo sin confirmación: la marca queda en duda y la vista se repinta sola.
    sinAvisoTodavia("saliendo");
    vi.advanceTimersByTime(1100);
    expect(estado()).toBe(T.es.trustUnknown);
    expect(boton().textContent).toBe(T.es.trustRetry);
    expect(boton().disabled).toBe(false);
  } finally { vi.useRealTimers(); }
});
it("con un envío en camino de antes de recargar arranca en Enviando", () => {
  const { servicio } = servicioFalso("camino");
  montarConfianza(box, ref, servicio);
  expect(estado()).toBe(T.es.trustSending);
  expect(boton().disabled).toBe(true);
});
it("si el servicio dice que otra pestaña está mandando, esta no queda en Enviando para siempre", async () => {
  const { servicio, enviar, otraPestana } = servicioFalso();
  enviar.mockResolvedValue("pendiente");
  montarConfianza(box, ref, servicio);
  responder("yes");
  await esperar();
  otraPestana("nada");
  expect(estado()).toBe("");
  expect(boton().disabled).toBe(false);
});
it("un rechazo propio con la duda de otra pestaña avisa mientras esa duda sigue, y dice que no se guardó cuando la otra se rechaza", async () => {
  const { servicio, enviar, otraPestana } = servicioFalso("saliendo");
  enviar.mockResolvedValue("otraEnDuda");
  montarConfianza(box, ref, servicio);
  responder("yes");
  await esperar();
  expect(enviar).toHaveBeenCalledExactlyOnceWith(ref, "yes", true);
  expect(estado()).toBe(T.es.trustUnknown);
  expect(boton().textContent).toBe(T.es.trustRetry);
  // La otra pestaña también recibe un rechazo y deshace su marca: no se guardó nada.
  otraPestana("nada");
  expect(estado()).toBe(T.es.trustRejected);
  expect(estado()).not.toMatch(/dos veces/);
  expect(boton().textContent).toBe(T.es.trustSend);
});
it("si el navegador no deja guardar la marca al responder, lo dice sin culpar al servicio", async () => {
  const { servicio, enviar } = servicioFalso();
  enviar.mockResolvedValue("sinGuardar");
  montarConfianza(box, ref, servicio);
  responder("no");
  await esperar();
  expect(estado()).toBe(T.es.trustNoStorage);
  expect(estado()).not.toBe(T.es.trustBlocked);
});
it("el rechazo seguro tiene su texto en los dos idiomas, sin advertir que cuenta dos veces", () => {
  expect(T.es.trustRejected).toBe("No se guardó tu respuesta. Podés probar más tarde.");
  expect(T.en.trustRejected).toBe("Your response was not saved. You can try again later.");
  expect(T.es.trustRejected).not.toMatch(/dos veces/);
  expect(T.en.trustRejected).not.toMatch(/twice/);
});
it("el aviso es el mismo nodo antes y después de enviar, para que el lector de pantalla lo anuncie", async () => {
  const { servicio, enviar } = servicioFalso();
  enviar.mockResolvedValue("rechazada");
  montarConfianza(box, ref, servicio);
  const aviso = box.querySelector("#confianza-estado");
  const formulario = box.querySelector("form");
  expect(aviso).not.toBeNull();
  responder("yes");
  expect(box.querySelector("#confianza-estado")).toBe(aviso);
  expect(aviso?.textContent).toBe(T.es.trustSending);
  await esperar();
  expect(box.querySelector("#confianza-estado")).toBe(aviso);
  expect(box.querySelector("form")).toBe(formulario);
  expect(aviso?.textContent).toBe(T.es.trustRejected);
  expect(aviso?.getAttribute("role")).toBe("status");
});
it("la respuesta elegida sigue marcada después de enviar y de repintar", async () => {
  const { servicio, enviar, otraPestana } = servicioFalso();
  enviar.mockResolvedValue("rechazada");
  montarConfianza(box, ref, servicio);
  responder("unsure");
  await esperar();
  otraPestana("nada");
  expect(box.querySelector<HTMLInputElement>('input[value="unsure"]')?.checked).toBe(true);
  expect(box.querySelectorAll("input:checked")).toHaveLength(1);
});
it("si el botón con el foco queda apagado, el foco pasa al aviso y no se pierde", async () => {
  const { servicio, enviar } = servicioFalso();
  enviar.mockResolvedValue("recibida");
  montarConfianza(box, ref, servicio);
  boton().focus();
  expect(document.activeElement).toBe(boton());
  responder("yes");
  expect(boton().disabled).toBe(true);
  const aviso = box.querySelector("#confianza-estado") as HTMLElement;
  expect(document.activeElement).toBe(aviso);
  expect(aviso.getAttribute("tabindex")).toBe("-1");
  await esperar();
  expect(document.activeElement).toBe(aviso);
  expect(aviso.textContent).toBe(T.es.trustReceived);
});
it("un repintado no mueve el foco de quien está en otro lugar", () => {
  const { servicio, enviar, otraPestana } = servicioFalso();
  montarConfianza(box, ref, servicio);
  const otro = document.createElement("button");
  document.body.append(otro);
  otro.focus();
  otraPestana("saliendo");
  expect(document.activeElement).toBe(otro);
  expect(enviar).not.toHaveBeenCalled();
});
it("al cambiar de idioma se cambian los textos sin armar de nuevo el formulario", () => {
  const { servicio } = servicioFalso();
  montarConfianza(box, ref, servicio);
  const aviso = box.querySelector("#confianza-estado");
  const boton0 = boton();
  try {
    setLang("en");
    expect(box.querySelector("legend")?.textContent).toBe(T.en.trustQuestion);
    expect(boton().textContent).toBe(T.en.trustSend);
    expect(box.querySelector("#confianza-nota")?.textContent).toBe(T.en.trustOptional);
    expect(box.querySelector('input[value="yes"]')?.closest("label")?.textContent?.trim()).toBe(T.en.trustYes);
    expect(box.querySelector("#confianza-estado")).toBe(aviso);
    expect(boton()).toBe(boton0);
  } finally { setLang("es"); }
});
