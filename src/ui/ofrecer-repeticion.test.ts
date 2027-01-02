// @vitest-environment jsdom
import { beforeEach, expect, it, vi } from "vitest";
import type { Revision } from "../protocol/verificacion";
import { roundAt } from "../protocol/quicknet";
import { revisionGuardada } from "../revision-de-prueba";
import { CORTE_SIN_GUARDAR } from "../sin-guardar";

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

it.each([[2, 1], [14, 1], [14, 3], [30, 30], [300, 1], [300, 40], [2000, 12]])("con %i personas y %i premios, un enlace sin juego tiene su show, y siempre el mismo", async (n, k) => {
  const { elShowDeLaCasa } = await import("./ofrecer-repeticion"), { playableGame } = await import("../state");
  const uno = revisionGuardada(Array.from({ length: n }, (_, i) => `Persona ${i}`), Array.from({ length: k }, (_, i) => i));
  const juegos = Array.from({ length: 24 }, (_, i) => {
    const r = { ...uno, huella: `${(i * 0x1234567).toString(16).padStart(8, "0")}${"0".repeat(56)}` }, show = elShowDeLaCasa(r, "Termo");
    expect(show).toMatchObject({ elegido: true, plan: [{ puestos: uno.ganadores }] });
    expect(elShowDeLaCasa(r, "Termo")).toEqual(show);
    const juego = show!.plan[0]!.juego;
    expect(playableGame(juego, n, undefined, uno.ganadores)).toBe(juego);
    return juego;
  });
  expect(new Set(juegos).size).toBeGreaterThan(1);
});

it("el show de uno de Prueba lleva su rótulo, el de uno sin guardar el aviso, y el de Oficial nada. Uno sin guardar de después del corte no tiene show", async () => {
  const { elShowDe } = await import("./ofrecer-repeticion");
  const oficial = revisionGuardada(["Ana", "Beto", "Nora"], [1]), { ancla } = oficial;
  if (ancla.tipo !== "oficial") throw new Error("sin ancla");
  const sinGuardar = (ronda: number): Revision => ({ ...oficial, veredicto: "libre", ancla: { tipo: "libre" }, registro: null, ronda }), corte = roundAt(CORTE_SIN_GUARDAR);
  const es = (r: Revision): unknown => { const show = elShowDe(r, "1:race.0", "Termo"); return show && (show.es ?? "nada"); };
  expect([es(oficial), es({ ...oficial, ancla: { ...ancla, contrato: { ...ancla.contrato, red: "testnet" } } }), es(sinGuardar(corte - 1)), es(sinGuardar(corte + 1))]).toEqual(["nada", "prueba", "sin-guardar", null]);
});
