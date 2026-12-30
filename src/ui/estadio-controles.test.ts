/**
 * @vitest-environment jsdom
 */
import { readFileSync } from "node:fs";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { iniciarControlesDelEstadio, VISIBLES_MS } from "./estadio-controles";

const st = (): HTMLElement => document.getElementById("stadium") as HTMLElement;
const saltar = (): HTMLButtonElement => document.getElementById("st-skip") as HTMLButtonElement;
let saltos = 0;

const lienzo = (): Element => st().querySelector("canvas") as Element;

/**
 * Un toque como lo manda el navegador: el dedo baja, los botones se despiertan y el clic llega a lo que está debajo. Con los botones
 * escondidos el dedo `cae` en lo de atrás, porque el estilo les saca los eventos, y el clic ya les llega a ellos.
 */
const tocar = (el: Element, pointerType = "touch", cae: Element = el): void => {
  const baja = new MouseEvent("pointerdown", { bubbles: true });
  Object.defineProperty(baja, "pointerType", { value: pointerType });
  cae.dispatchEvent(baja);
  el.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, detail: 1 }));
};

beforeEach(async () => {
  vi.useFakeTimers();
  saltos = 0;
  document.body.innerHTML = `<div class="stadium" id="stadium" style="display:none"><canvas></canvas><div class="st-top"><div class="st-actions"><button id="st-skip">Saltar</button></div></div></div>`;
  saltar().addEventListener("click", () => saltos++);
  iniciarControlesDelEstadio();
  st().style.display = "block";
  await vi.advanceTimersByTimeAsync(0);
});

describe("los botones del estadio", () => {
  /** Las reglas que esconden el puntero, tal como las lee el navegador. */
  const escondenElPuntero = (): string[] => {
    const hoja = document.createElement("style");
    hoja.textContent = readFileSync("src/styles.css", "utf8");
    document.head.append(hoja);
    const reglas = (de: CSSRuleList): CSSRule[] => [...de].flatMap((r) => ("cssRules" in r ? [r, ...reglas((r as CSSMediaRule).cssRules)] : [r]));
    const todas = reglas((hoja.sheet as CSSStyleSheet).cssRules).filter((r): r is CSSStyleRule => r instanceof CSSStyleRule && r.style.cursor === "none");
    hoja.remove();
    return todas.map((r) => r.selectorText);
  };

  it("el puntero del mouse sigue a los botones, incluso encima del lienzo", async () => {
    const reglas = escondenElPuntero(), escondido = (): boolean => reglas.some((s) => lienzo().matches(s));
    expect(reglas.length).toBeGreaterThan(0);
    expect(escondido()).toBe(false);
    await vi.advanceTimersByTimeAsync(4000);
    expect(escondido()).toBe(true);
    lienzo().dispatchEvent(new MouseEvent("pointermove", { bubbles: true }));
    expect(escondido()).toBe(false);
  });

  it("donde nadie inició los controles, como en la página de quien mira, el puntero no se esconde", () => {
    const reglas = escondenElPuntero();
    document.body.innerHTML = '<div class="stadium" id="stadium" style="display:block"><canvas id="race-canvas"></canvas></div>';
    expect(reglas.some((s) => st().matches(s) || lienzo().matches(s))).toBe(false);
  });

  it("se ven al abrirse, se esconden solos y un toque los vuelve a mostrar", async () => {
    expect(st().classList.contains("st-vivo")).toBe(true);
    await vi.advanceTimersByTimeAsync(VISIBLES_MS + 10);
    expect(st().classList.contains("st-vivo")).toBe(false);
    tocar(lienzo());
    expect(st().classList.contains("st-vivo")).toBe(true);
  });

  it("el toque a ciegas que los despierta no salta el juego, y el siguiente sí", async () => {
    await vi.advanceTimersByTimeAsync(VISIBLES_MS + 10);
    tocar(saltar(), "touch", lienzo());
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

  it("quien los usa con ayuda siempre puede saltar", async () => {
    // Un lector de pantalla manda el toque al botón mismo, aunque esté escondido, y puede tardar entre uno y otro.
    await vi.advanceTimersByTimeAsync(VISIBLES_MS + 10);
    tocar(saltar());
    expect(saltos, "el toque directo al botón").toBe(1);
    // Arrastrar el dedo no termina en clic: el Enter que viene después no se pierde.
    await vi.advanceTimersByTimeAsync(VISIBLES_MS + 10);
    const baja = new MouseEvent("pointerdown", { bubbles: true });
    Object.defineProperty(baja, "pointerType", { value: "touch" });
    lienzo().dispatchEvent(baja);
    saltar().click();
    expect(saltos, "Enter después de arrastrar").toBe(2);
  });
});
