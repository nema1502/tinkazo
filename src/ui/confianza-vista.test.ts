// @vitest-environment jsdom
import { beforeEach, expect, it, vi } from "vitest";
import { T } from "../i18n";
import { montarConfianza } from "./confianza";
import type { EstadoRespuesta, Respuesta } from "../respuestas-confianza";
import type { Ref } from "../../workers/enlaces/src/conteo";
import deployments from "../stellar/deployments.json";

/** La vista de la pregunta con un servicio de mentira: sin red ni almacenamiento, solo lo que muestra y lo que pide. */
const ref = { net: "testnet", contract: deployments.testnet.contractId, id: "278" } as const;
type Marca = "nada" | "saliendo" | "1";
function servicioFalso(marca: Marca = "nada") {
  let m = marca;
  let avisar: () => void = () => undefined;
  const enviar = vi.fn<(r: Ref, a: Respuesta, reintento?: boolean) => Promise<EstadoRespuesta>>().mockResolvedValue("recibida");
  const servicio = {
    disponible: () => true,
    confirmada: () => m === "1",
    enDuda: () => m === "saliendo",
    alCambiar: (_r: Ref, fn: () => void) => { avisar = fn; },
    enviar,
  };
  return { servicio, enviar, otraPestana: (v: Marca) => { m = v; avisar(); } };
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
it("con la respuesta ya confirmada arranca recibida y no deja mandar", () => {
  const { servicio, enviar } = servicioFalso("1");
  montarConfianza(box, ref, servicio);
  expect(estado()).toBe(T.es.trustReceived);
  expect(boton().disabled).toBe(true);
  expect(enviar).not.toHaveBeenCalled();
});
it("el rechazo seguro tiene su texto en los dos idiomas, sin advertir que cuenta dos veces", () => {
  expect(T.es.trustRejected).toBe("No se guardó tu respuesta. Podés probar más tarde.");
  expect(T.en.trustRejected).toBe("Your response was not saved. You can try again later.");
  expect(T.es.trustRejected).not.toMatch(/dos veces/);
  expect(T.en.trustRejected).not.toMatch(/twice/);
});
