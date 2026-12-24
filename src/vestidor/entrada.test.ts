// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { app } from "../state";

const abrirVestidor = vi.fn(async () => true);
vi.mock("./ventana", () => ({ abrirVestidor }));
const { ponerLaEntrada } = await import("./entrada");

const ANA = { address: "GANA", name: "Ana Quispe" };
let card: HTMLElement;
const boton = (): HTMLButtonElement | null => card.querySelector(".vst-entrada");
beforeEach(() => {
  document.body.innerHTML = '<div class="modal-card"><div class="vn-escena"><svg></svg></div><p>Hola</p></div>';
  card = document.querySelector<HTMLElement>(".modal-card")!;
  abrirVestidor.mockClear();
});
afterEach(() => {
  Object.assign(app, { frozen: null, drawn: null });
  document.body.removeAttribute("data-show");
});

describe("por dónde se entra al vestidor", () => {
  it("es un botón con su nombre, justo debajo del personaje, y uno solo aunque la ventana se vuelva a pintar", () => {
    for (let i = 0; i < 3; i++) ponerLaEntrada(card, () => ANA);
    expect(card.querySelectorAll(".vst-entrada")).toHaveLength(1);
    expect(boton()!.previousElementSibling!.className).toBe("vn-escena");
    expect(boton()!.textContent).toMatch(/personaje|character/);
  });

  it("se abre con el botón o tocando el dibujo, una vez por toque", async () => {
    ponerLaEntrada(card, () => ANA);
    boton()!.click();
    await vi.waitFor(() => expect(abrirVestidor).toHaveBeenCalledTimes(1));
    await vi.waitFor(() => expect(boton()!.hasAttribute("aria-busy")).toBe(false));
    // La ventana se volvió a pintar, con otro dibujo y otro botón.
    boton()!.remove();
    ponerLaEntrada(card, () => ANA);
    card.querySelector("svg")!.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    await vi.waitFor(() => expect(abrirVestidor).toHaveBeenCalledTimes(2));
    expect(abrirVestidor).toHaveBeenLastCalledWith(ANA);
  });

  it("dos toques seguidos no abren dos", async () => {
    ponerLaEntrada(card, () => ANA);
    boton()!.click();
    boton()!.click();
    await vi.waitFor(() => expect(boton()!.hasAttribute("aria-busy")).toBe(false));
    expect(abrirVestidor).toHaveBeenCalledTimes(1);
  });

  it("sin cuenta, con la lista sellada o con un sorteo a la vista no se ofrece", () => {
    ponerLaEntrada(card, () => null);
    expect(boton()).toBeNull();
    app.frozen = { names: ["Ana Quispe", "Nora Paz"] } as unknown as typeof app.frozen;
    ponerLaEntrada(card, () => ANA);
    expect(boton()).toBeNull();
    app.frozen = null;
    document.body.dataset.show = "juego";
    ponerLaEntrada(card, () => ANA);
    expect(boton()).toBeNull();
  });

  it("si se selló con la ventana abierta, el toque no lleva a ningún lado raro: no abre", async () => {
    ponerLaEntrada(card, () => ANA);
    app.frozen = { names: ["Ana Quispe", "Nora Paz"] } as unknown as typeof app.frozen;
    boton()!.click();
    await new Promise((r) => setTimeout(r, 10));
    expect(abrirVestidor).not.toHaveBeenCalled();
  });

  it("si no se puede abrir lo dice en el mismo botón, y se puede probar otra vez", async () => {
    const aviso = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    ponerLaEntrada(card, () => ANA);
    const antes = boton()!.textContent;
    abrirVestidor.mockRejectedValueOnce(new Error("sin red"));
    boton()!.click();
    await vi.waitFor(() => expect(boton()!.textContent).not.toBe(antes));
    boton()!.click();
    await vi.waitFor(() => expect(abrirVestidor).toHaveBeenCalledTimes(2));
    await vi.waitFor(() => expect(boton()!.textContent).toBe(antes));
    aviso.mockRestore();
  });
});
