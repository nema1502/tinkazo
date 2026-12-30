// @vitest-environment jsdom
import { beforeEach, expect, it, vi } from "vitest";
import type { Revision } from "../protocol/verificacion";

const h = vi.hoisted(() => ({ bajo: Promise.resolve(), reproducir: vi.fn(), cerrar: vi.fn() }));
vi.mock("./reproducir-show", async () => (await h.bajo, { reproducir: h.reproducir }));
vi.mock("../video-camino", () => ({ abrirElSonido: () => null, cerrarElSonido: h.cerrar }));

const sorteo = { r: { ronda: 42, huella: "ab" } as Revision, plan: [], premio: "" };
const botones = (): HTMLButtonElement[] => [...document.querySelectorAll<HTMLButtonElement>("button[data-repeticion]")];

beforeEach(() => {
  vi.resetModules();
  h.reproducir.mockReset();
  h.cerrar.mockReset();
  document.body.innerHTML = '<div id="lugar"></div>';
});

it("si la lista se escribe de nuevo mientras baja, el show sale igual, el botón nuevo lo dice y el foco vuelve a él", async () => {
  let llega = (): void => undefined, termina = (): void => undefined;
  h.bajo = new Promise<void>((r) => (llega = r));
  h.reproducir.mockImplementation(() => new Promise<void>((r) => (termina = r)));
  const { ponerVerElShow } = await import("./ofrecer-repeticion"), lugar = document.getElementById("lugar") as HTMLElement;
  ponerVerElShow(lugar, [sorteo]);
  const tocado = botones()[0] as HTMLButtonElement;
  tocado.click();
  expect(tocado.textContent).toBe("Preparando el show");
  lugar.replaceChildren();
  ponerVerElShow(lugar, [sorteo]);
  ponerVerElShow(lugar, [{ ...sorteo, r: { ronda: 43, huella: "cd" } as Revision }]);
  const [otro, nuevo] = botones();
  expect([nuevo?.textContent, nuevo?.getAttribute("aria-busy"), otro?.textContent]).toEqual(["Preparando el show", "true", "Ver el show"]);
  llega();
  await vi.waitFor(() => expect(h.reproducir).toHaveBeenCalledTimes(1));
  termina();
  await vi.waitFor(() => expect(nuevo?.textContent).toBe("Ver el show"));
  expect(nuevo?.hasAttribute("aria-busy")).toBe(false);
  await vi.waitFor(() => expect(document.activeElement).toBe(nuevo));
});

it("si no bajó, el sonido que abrió ese toque se cierra. Si bajó, es del show", async () => {
  vi.doMock("./reproducir-show", () => { throw new Error("sin red"); });
  let { ponerVerElShow } = await import("./ofrecer-repeticion");
  const lugar = document.getElementById("lugar") as HTMLElement;
  ponerVerElShow(lugar, [sorteo]);
  botones()[0]?.click();
  await vi.waitFor(() => expect(botones()[0]?.textContent).toBe("No se abrió. Tocá otra vez"));
  expect(h.cerrar).toHaveBeenCalledTimes(1);
  vi.doMock("./reproducir-show", () => ({ reproducir: h.reproducir }));
  h.reproducir.mockRejectedValueOnce(new Error("sin red"));
  vi.resetModules();
  ({ ponerVerElShow } = await import("./ofrecer-repeticion"));
  lugar.replaceChildren();
  ponerVerElShow(lugar, [sorteo]);
  botones()[0]?.click();
  await vi.waitFor(() => expect(botones()[0]?.textContent).toBe("No se abrió. Tocá otra vez"));
  expect(h.reproducir).toHaveBeenCalledTimes(1);
  expect(h.cerrar).toHaveBeenCalledTimes(1);
});

it("si no se abrió lo dice, y otro toque lo vuelve a pedir", async () => {
  h.reproducir.mockRejectedValueOnce(new Error("sin red")).mockResolvedValueOnce(undefined);
  const { ponerVerElShow } = await import("./ofrecer-repeticion");
  ponerVerElShow(document.getElementById("lugar") as HTMLElement, [sorteo]);
  const [b] = botones();
  b?.click();
  await vi.waitFor(() => expect(b?.textContent).toBe("No se abrió. Tocá otra vez"));
  await vi.waitFor(() => {
    b?.click();
    expect(h.reproducir).toHaveBeenCalledTimes(2);
  });
  await vi.waitFor(() => expect(b?.textContent).toBe("Ver el show"));
});
