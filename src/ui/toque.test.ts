// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * El toque (#626, el movimiento, etapa 1): lo que se toca se hunde con el atributo `data-toca`, no con una clase (la barra de
 * lo que sigue mira `class` y `style`, y un atributo propio no la despierta). Llega con `pointerdown`, y con el dedo dentro de
 * una zona que se desplaza a los 60 ms o al soltar. Se va en el acto con `pointercancel`, `lostpointercapture` y `blur`, queda
 * 60 ms después de soltar, nunca pasa de 600 ms y no toca lo apagado. Enter y Espacio hacen lo mismo. Sin la bandera, nada.
 */
type Mov = typeof import("./movimiento");
let m: Mov;
let ahora = 0;

/** Un `PointerEvent` de jsdom no existe en todas las versiones: alcanza con un `MouseEvent` con su tipo de puntero. */
function puntero(tipo: string, el: Element, pointerType = "mouse"): void {
  const e = new MouseEvent(tipo, { bubbles: true, cancelable: true, button: 0 });
  Object.defineProperty(e, "pointerType", { value: pointerType });
  el.dispatchEvent(e);
}

function tecla(tipo: "keydown" | "keyup", el: Element, key: string): void {
  el.dispatchEvent(new KeyboardEvent(tipo, { key, bubbles: true }));
}

beforeEach(async () => {
  vi.useFakeTimers();
  ahora = 0;
  vi.resetModules();
  document.body.innerHTML = `
    <main><section id="sec-participants">
      <div class="lista"><button type="button" id="sec">Traer más</button><button type="button" id="apagado" disabled>Nada</button></div>
      <div class="tecla"><button type="button" class="primary" id="btn-freeze">Sellar</button></div>
    </section></main>`;
  document.body.dataset.ficha = "momentos";
  m = await import("./movimiento");
  m.iniciarMovimiento({ reloj: () => ahora });
});

afterEach(() => {
  m.reiniciarMovimiento();
  vi.useRealTimers();
  delete document.body.dataset.ficha;
  document.body.innerHTML = "";
});

const $ = (id: string): HTMLElement => document.getElementById(id) as HTMLElement;
const pasar = (ms: number): void => {
  ahora += ms;
  vi.advanceTimersByTime(ms);
};

describe("data-toca", () => {
  it("llega con pointerdown y se queda 60 ms después de soltar", () => {
    puntero("pointerdown", $("sec"));
    expect($("sec").hasAttribute("data-toca")).toBe(true);
    pasar(10);
    puntero("pointerup", $("sec"));
    expect($("sec").hasAttribute("data-toca")).toBe(true);
    pasar(49);
    expect($("sec").hasAttribute("data-toca")).toBe(true);
    pasar(1);
    expect($("sec").hasAttribute("data-toca")).toBe(false);
  });

  it("con un toque largo, al soltar se va en el acto: ya estuvo a la vista", () => {
    puntero("pointerdown", $("sec"));
    pasar(200);
    puntero("pointerup", $("sec"));
    pasar(0);
    expect($("sec").hasAttribute("data-toca")).toBe(false);
  });

  it("se va en el acto con pointercancel, lostpointercapture y blur", () => {
    for (const tipo of ["pointercancel", "lostpointercapture"]) {
      puntero("pointerdown", $("sec"));
      expect($("sec").hasAttribute("data-toca"), tipo).toBe(true);
      puntero(tipo, $("sec"));
      expect($("sec").hasAttribute("data-toca"), tipo).toBe(false);
    }
    puntero("pointerdown", $("sec"));
    $("sec").dispatchEvent(new FocusEvent("focusout", { bubbles: true }));
    expect($("sec").hasAttribute("data-toca")).toBe(false);
  });

  it("con el dedo, el lostpointercapture que llega justo después de soltar no corta el mínimo a la vista", () => {
    for (const id of ["btn-freeze", "sec"]) {
      puntero("pointerdown", $(id), "touch");
      pasar(10);
      puntero("pointerup", $(id), "touch");
      puntero("lostpointercapture", $(id), "touch");
      expect($(id).hasAttribute("data-toca"), id).toBe(true);
      pasar(60);
      expect($(id).hasAttribute("data-toca"), id).toBe(false);
    }
  });

  it("nunca pasa de 600 ms, aunque no llegue el soltar", () => {
    puntero("pointerdown", $("sec"));
    pasar(599);
    expect($("sec").hasAttribute("data-toca")).toBe(true);
    pasar(1);
    expect($("sec").hasAttribute("data-toca")).toBe(false);
  });

  it("no toca lo apagado", () => {
    puntero("pointerdown", $("apagado"));
    expect($("apagado").hasAttribute("data-toca")).toBe(false);
    $("sec").setAttribute("aria-disabled", "true");
    puntero("pointerdown", $("sec"));
    expect($("sec").hasAttribute("data-toca")).toBe(false);
  });

  it("con el dedo, en una zona que se desplaza, se hunde a los 60 ms o al soltar; la tecla pegada abajo, en el acto", () => {
    puntero("pointerdown", $("sec"), "touch");
    expect($("sec").hasAttribute("data-toca")).toBe(false);
    pasar(60);
    expect($("sec").hasAttribute("data-toca")).toBe(true);
    puntero("pointerup", $("sec"), "touch");
    pasar(60);
    expect($("sec").hasAttribute("data-toca")).toBe(false);
    // Un toque corto: se suelta antes de los 60 ms y se hunde igual, el mínimo a la vista.
    puntero("pointerdown", $("sec"), "touch");
    pasar(20);
    puntero("pointerup", $("sec"), "touch");
    expect($("sec").hasAttribute("data-toca")).toBe(true);
    pasar(60);
    expect($("sec").hasAttribute("data-toca")).toBe(false);
    puntero("pointerdown", $("btn-freeze"), "touch");
    expect($("btn-freeze").hasAttribute("data-toca")).toBe(true);
  });

  it("Enter y Espacio hacen lo mismo", () => {
    for (const key of ["Enter", " "]) {
      $("sec").focus();
      tecla("keydown", $("sec"), key);
      expect($("sec").hasAttribute("data-toca"), key).toBe(true);
      tecla("keyup", $("sec"), key);
      pasar(60);
      expect($("sec").hasAttribute("data-toca"), key).toBe(false);
    }
  });

  it("es un atributo y no una clase: la clase del botón no cambia", () => {
    const antes = $("btn-freeze").className;
    puntero("pointerdown", $("btn-freeze"));
    expect($("btn-freeze").className).toBe(antes);
  });

  it("sin la bandera no se pone nada", () => {
    delete document.body.dataset.ficha;
    puntero("pointerdown", $("sec"));
    tecla("keydown", $("sec"), "Enter");
    expect($("sec").hasAttribute("data-toca")).toBe(false);
  });
});
