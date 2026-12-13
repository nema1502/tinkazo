// @vitest-environment jsdom
import { expect, it, vi } from "vitest";
import { CUENTA, SESION, prepararCelular, propio } from "./celular-falso";

vi.mock("./comprobar", () => { throw new Error("sin conexión al bajar el verificador"); });

it("si falla la descarga, solo un nuevo toque intenta comprobar sin recargar el premio", async () => {
  const terminar = vi.fn();
  const enviar = vi.fn();
  const recargar = vi.fn();
  class Hilo {
    terminate = terminar;
    onmessage?: (e: MessageEvent) => void;
    postMessage(datos: unknown) {
      enviar(datos);
      queueMicrotask(() => this.onmessage?.(new MessageEvent("message", { data: "coincide" })));
    }
  }
  vi.stubGlobal("Worker", Hilo);
  const { raiz, vista } = await prepararCelular({
    recargar, sesion: async () => SESION,
    yo: async () => ({ ...propio("sorteada"), sorteo: "7", ronda: 22, gano: true, codigo: "4821" }),
    resultado: async () => ({ sorteo: "7", comprobante: "/verificar.html#rabc", ganadoras: [CUENTA] }),
  });
  try {
    const premio = raiz.querySelector(".cmp-gano .primary");
    expect(premio).not.toBeNull();
    const tocar = () => raiz.querySelector<HTMLButtonElement>(".cmp-comprobar button")!.click();
    tocar();
    await vi.dynamicImportSettled();
    expect(raiz.textContent).toContain("Reintentar");
    expect(enviar).not.toHaveBeenCalled();
    tocar();
    await vi.dynamicImportSettled();
    expect(enviar).toHaveBeenCalledTimes(1);
    expect(JSON.stringify(enviar.mock.calls, (_, v) => typeof v === "bigint" ? String(v) : v)).not.toContain("4821");
    expect(terminar).toHaveBeenCalledTimes(1);
    expect(raiz.textContent).toContain("El resultado coincide");
    expect(raiz.querySelector(".cmp-gano .primary")).toBe(premio);
    expect(recargar).not.toHaveBeenCalled();
  } finally {
    vista.desmontar();
    vi.unstubAllGlobals();
  }
});
