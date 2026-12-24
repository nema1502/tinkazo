/**
 * @vitest-environment jsdom
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { iniciarControlesDelEstadio, VISIBLES_MS } from "./estadio-controles";

const st = (): HTMLElement => document.getElementById("stadium") as HTMLElement;
const saltar = (): HTMLButtonElement => document.getElementById("st-skip") as HTMLButtonElement;
let saltos = 0;

/** Un toque como lo manda el navegador: el dedo baja, los botones se despiertan y el clic llega a lo que está debajo. */
const tocar = (el: Element, pointerType = "touch"): void => {
  const baja = new MouseEvent("pointerdown", { bubbles: true });
  Object.defineProperty(baja, "pointerType", { value: pointerType });
  el.dispatchEvent(baja);
  el.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
};

beforeEach(async () => {
  vi.useFakeTimers();
  saltos = 0;
  document.body.innerHTML = `<div id="stadium" style="display:none"><canvas></canvas><div class="st-top"><div class="st-actions"><button id="st-skip">Saltar</button></div></div></div>`;
  saltar().addEventListener("click", () => saltos++);
  iniciarControlesDelEstadio();
  st().style.display = "block";
  await vi.advanceTimersByTimeAsync(0);
});

describe("los botones del estadio", () => {
  it("se ven al abrirse, se esconden solos y un toque los vuelve a mostrar", async () => {
    expect(st().classList.contains("st-vivo")).toBe(true);
    await vi.advanceTimersByTimeAsync(VISIBLES_MS + 10);
    expect(st().classList.contains("st-vivo")).toBe(false);
    tocar(st().querySelector("canvas") as Element);
    expect(st().classList.contains("st-vivo")).toBe(true);
  });

  it("el toque a ciegas que los despierta no salta el juego, y el siguiente sí", async () => {
    await vi.advanceTimersByTimeAsync(VISIBLES_MS + 10);
    tocar(saltar());
    expect(saltos, "con los botones escondidos").toBe(0);
    expect(st().classList.contains("st-vivo")).toBe(true);
    tocar(saltar());
    expect(saltos, "ya a la vista").toBe(1);
  });

  it("a la vista responden al primer toque, y con el teclado y el mouse siempre", async () => {
    tocar(saltar());
    expect(saltos).toBe(1);
    await vi.advanceTimersByTimeAsync(VISIBLES_MS + 10);
    saltar().click();
    expect(saltos, "Enter sobre el botón").toBe(2);
    await vi.advanceTimersByTimeAsync(VISIBLES_MS + 10);
    tocar(saltar(), "mouse");
    expect(saltos, "mouse").toBe(3);
  });
});
