// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/** El botón Jugar en celulares trae su panel recién cuando se lo pide: el toque nunca queda mudo ni abre algo en pleno sorteo. */

const avisos = vi.hoisted(() => ({ noCargo: vi.fn() }));
vi.mock("../ui/aviso-no-cargo", () => ({ avisarQueNoCargo: avisos.noCargo }));
vi.mock("../ui/qr", () => ({ pintarQr: async () => true, precargarQr: async () => undefined }));

/** El panel de verdad, que tiene su botón para mostrar el QR, y la ventana que dice que está abriendo. */
const paneles = () => document.querySelectorAll(".ji-capa:has(.ji-abrir)");
const espera = () => document.querySelector<HTMLElement>(".ji-capa:not(:has(.ji-abrir))");
const equis = (de: Element | null | undefined) => de?.querySelector<HTMLButtonElement>(".ji-panel-cerrar");
/** El panel tarda en bajar: se suelta cuando la prueba quiere. */
function tarda(): () => Promise<void> {
  let suelta = (): void => undefined;
  const llega = new Promise<void>((r) => (suelta = r));
  vi.doMock("./organizador", async (orig) => (await llega, await orig()));
  return async () => {
    suelta();
    await vi.dynamicImportSettled();
  };
}
const boton = () => document.getElementById("btn-interactivos") as HTMLButtonElement;

async function poner(enPlenoSorteo: () => boolean = () => false) {
  const m = await import("./organizador-boton");
  m.ponerElBotonDeLosCelulares(enPlenoSorteo);
  return m;
}

beforeEach(() => {
  vi.resetModules();
  avisos.noCargo.mockClear();
  document.body.innerHTML = '<button id="con-qr">Con QR</button><button id="btn-interactivos">Jugar en celulares</button>';
});
afterEach(() => {
  vi.doUnmock("./organizador");
  document.body.innerHTML = "";
  delete document.body.dataset.stand;
});

describe("el botón Jugar en celulares", () => {
  it("abre su panel al primer toque, una sola vez aunque se toque de nuevo mientras baja", async () => {
    await poner();
    boton().click();
    boton().click();
    await vi.waitFor(() => expect(document.activeElement?.className).toContain("ji-abrir"));
    expect(paneles()).toHaveLength(1);
    // Cerrado, se vuelve a abrir en el acto.
    equis(paneles()[0])?.click();
    boton().click();
    expect(document.activeElement?.className).toContain("ji-abrir");
    expect(paneles()).toHaveLength(1);
  });

  it("mientras baja dice que está abriendo, en el mismo toque, y al cerrar el panel el foco vuelve adonde estaba", async () => {
    const llega = tarda();
    await poner();
    const conQr = document.getElementById("con-qr") as HTMLButtonElement;
    conQr.focus();
    boton().click();
    expect([espera()?.querySelector("h2")?.textContent, espera()?.querySelector("p")?.textContent]).toEqual(["Jugar en celulares", "Abriendo…"]);
    expect([document.activeElement === equis(espera()), espera()?.getAttribute("aria-describedby")]).toEqual([true, espera()?.querySelector("p")?.id]);
    await llega();
    await vi.waitFor(() => expect(paneles()).toHaveLength(1));
    expect(espera()).toBeNull();
    equis(paneles()[0])?.click();
    expect(document.activeElement).toBe(conQr);
  });

  it.each(["la equis", "Escape"])("si la cerró con %s mientras bajaba, el panel no se abre después encima de otra cosa", async (como) => {
    const llega = tarda();
    await poner();
    const conQr = document.getElementById("con-qr") as HTMLButtonElement;
    conQr.focus();
    boton().click();
    if (como === "Escape") window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
    else equis(espera())?.click();
    expect([espera(), document.activeElement]).toEqual([null, conQr]);
    await llega();
    await vi.waitFor(() => expect(paneles()).toHaveLength(0));
    // El que sigue lo abre en el acto.
    await vi.waitFor(() => {
      boton().click();
      expect(paneles()).toHaveLength(1);
    });
    expect(espera()).toBeNull();
  });

  it("si mientras bajaba entró al stand, no se abre encima", async () => {
    const llega = tarda();
    await poner();
    boton().click();
    document.body.dataset.stand = "1";
    await llega();
    await vi.waitFor(() => expect(espera()).toBeNull());
    expect(paneles()).toHaveLength(0);
  });

  it("si no se pudo bajar lo dice, y otro toque lo vuelve a pedir", async () => {
    vi.doMock("./organizador", () => {
      throw new Error("sin internet");
    });
    await poner();
    boton().click();
    await vi.waitFor(() => expect(avisos.noCargo).toHaveBeenCalledOnce());
    expect(espera()).toBeNull();
    boton().click();
    await vi.waitFor(() => expect(avisos.noCargo).toHaveBeenCalledTimes(2));
  });

  it("si mientras bajaba empezó un sorteo no abre nada, y después sí", async () => {
    let sorteando = true;
    const pregunta = vi.fn(() => sorteando);
    await poner(pregunta);
    boton().click();
    await vi.waitFor(() => expect(pregunta).toHaveBeenCalled());
    expect(paneles()).toHaveLength(0);
    sorteando = false;
    boton().click();
    await vi.waitFor(() => expect(paneles()).toHaveLength(1));
  });

  it("al abrirse Con QR el panel se trae, sin abrirse", async () => {
    const bajo = vi.fn();
    vi.doMock("./organizador", () => {
      bajo();
      return { initOrganizadorInteractivo: vi.fn() };
    });
    const { SE_ABRIO_CON_QR } = await poner();
    expect([bajo.mock.calls.length, espera()]).toEqual([0, null]);
    document.dispatchEvent(new Event(SE_ABRIO_CON_QR));
    await vi.waitFor(() => expect(bajo).toHaveBeenCalledOnce());
    expect(paneles()).toHaveLength(0);
  });
});
