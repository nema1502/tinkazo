// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { QUIETO_MS, TECLAS_DEL_PRESENTADOR, TECLAS_EN_LA_PAGINA, botonDelPresentador, escucharTeclasDePresentacion } from "./teclas-de-presentacion";

/**
 * Siguiente premio con el control de presentación (issue #714): la flecha derecha y Avance de página tocan Siguiente premio
 * solo con el botón entero a la vista y prendido, con lugares por mostrar, pasados `QUIETO_MS` del cartel quieto, una vez por
 * pulsación, y nunca con un campo enfocado, una ventana o la ayuda encima o el show en marcha. En la página, que se desplaza, solo
 * la flecha derecha: Avance de página sigue bajándola. El reloj es de la prueba: nada espera tiempo de verdad.
 */

const reloj = { t: 0 };
let quitar: () => void = () => undefined;
let toques: string[] = [];

const PAGINA =
  '<div class="stadium" id="stadium"></div>' +
  '<section id="sec-draw"><div class="winner-box" id="winner-box" style="display:block"><div id="again-row">' +
  '<div class="row" id="again-acciones"><button class="primary" id="btn-again-sin" type="button">Siguiente premio</button>' +
  '<button class="ghost" id="btn-proof" type="button" style="display:none">Compartir el resultado</button></div></div></div></section>' +
  '<input id="campo" /><textarea id="texto"></textarea><select id="elegir"><option>a</option></select><div id="editable" contenteditable="true"></div>' +
  '<div role="tablist" id="pestanas"><button role="tab" id="pestana" type="button">Una</button></div>' +
  '<div class="siguiente" id="siguiente" inert><button class="primary" id="sig-btn" type="button"></button></div>' +
  '<section class="como-panel" id="como-panel" hidden><button id="como-sig" type="button">Siguiente</button></section>';

/** Un rectángulo de mentira: jsdom no dibuja, así que cada botón dice dónde está. */
function ubicar(el: Element, arriba = 300): void {
  Object.defineProperty(el, "getBoundingClientRect", {
    configurable: true,
    value: () => ({ x: 100, y: arriba, top: arriba, left: 100, width: 220, height: 48, bottom: arriba + 48, right: 320, toJSON: () => ({}) }),
  });
}

const sin = (): HTMLButtonElement => document.getElementById("btn-again-sin") as HTMLButtonElement;

function apretar(key: string, init: KeyboardEventInit = {}, en?: Element | null): KeyboardEvent {
  const e = new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true, ...init });
  (en ?? document.activeElement ?? document.body).dispatchEvent(e);
  return e;
}

/**
 * Deja que la página anote lo que cambió con el reloj de ese momento (los observadores avisan en una vuelta aparte), después
 * pasa el reloj y aprieta.
 */
async function apretarEn(t: number, key = "ArrowRight", init: KeyboardEventInit = {}, en?: Element | null): Promise<KeyboardEvent> {
  await new Promise((r) => setTimeout(r, 0));
  reloj.t = t;
  return apretar(key, init, en);
}

/** La pantalla grande, como la arma `pantalla.ts`: con lugares por mostrar, Siguiente premio es su principal. */
function abrirLaGrande(principal = true): HTMLElement {
  const back = document.createElement("div");
  back.className = "sala pantalla";
  back.setAttribute("role", "dialog");
  back.setAttribute("aria-modal", "true");
  back.tabIndex = -1;
  back.innerHTML =
    `<div class="sala-top"><button class="${principal ? "primary pantalla-sig" : "ghost"}" type="button" data-siguiente>Siguiente premio</button>` +
    '<button class="ghost" type="button" data-cerrar>Cerrar</button></div>';
  document.body.append(back);
  for (const b of back.querySelectorAll("button")) ubicar(b, 20);
  // Como el de verdad: cierra la pantalla grande y arranca el show del premio que sigue, que marca el cuerpo.
  back.querySelector("[data-siguiente]")?.addEventListener("click", () => {
    toques.push("grande");
    back.remove();
    document.body.setAttribute("data-show", "");
  });
  back.focus();
  return back;
}

beforeEach(() => {
  reloj.t = 0;
  toques = [];
  document.body.innerHTML = PAGINA;
  for (const m of ["data-sala-en-camino", "data-show"]) document.body.removeAttribute(m);
  ubicar(sin());
  sin().addEventListener("click", () => toques.push("pagina"));
  quitar = escucharTeclasDePresentacion({ ahora: () => reloj.t });
});

afterEach(() => {
  quitar();
  document.body.innerHTML = "";
  for (const m of ["data-sala-en-camino", "data-show"]) document.body.removeAttribute(m);
});

describe("las teclas del control de presentación en la página", () => {
  it("son la flecha derecha y Avance de página, y esperan dos segundos de cartel quieto", async () => {
    expect([...TECLAS_DEL_PRESENTADOR]).toEqual(["ArrowRight", "PageDown"]);
    expect(QUIETO_MS).toBe(2_000);
    expect((await apretarEn(QUIETO_MS - 1)).defaultPrevented).toBe(false);
    expect(toques).toEqual([]);
    const e = await apretarEn(QUIETO_MS);
    expect(toques).toEqual(["pagina"]);
    expect(e.defaultPrevented).toBe(true);
  });

  it("en la página, Avance de página baja la página como siempre: no toca nada ni se queda con la tecla", async () => {
    expect([...TECLAS_EN_LA_PAGINA]).toEqual(["ArrowRight"]);
    expect((await apretarEn(QUIETO_MS, "PageDown")).defaultPrevented).toBe(false);
    // Tampoco con la barra de lo que sigue puesta y el botón fuera de la pantalla: la persona está leyendo la lista.
    ubicar(sin(), 3_000);
    const barra = document.getElementById("siguiente") as HTMLElement;
    barra.classList.add("on");
    barra.removeAttribute("inert");
    expect((await apretarEn(QUIETO_MS * 3, "PageDown")).defaultPrevented).toBe(false);
    expect(toques).toEqual([]);
  });

  it("una pulsación es un paso: dos seguidas o la tecla apretada no saltan dos premios", async () => {
    // El toque arranca el show en el momento, como `siguientePremio`: el cuerpo queda marcado mientras corre.
    sin().addEventListener("click", () => document.body.setAttribute("data-show", ""));
    await apretarEn(QUIETO_MS);
    await apretarEn(QUIETO_MS + 1, "ArrowRight", { repeat: true });
    await apretarEn(QUIETO_MS + 50);
    await apretarEn(QUIETO_MS * 10);
    expect(toques).toEqual(["pagina"]);
    // El show que sigue: las teclas no hacen nada mientras corre.
    reloj.t = 30_000;
    document.getElementById("stadium")!.style.display = "block";
    await apretarEn(60_000);
    expect(toques).toEqual(["pagina"]);
    // Termina el show y el resultado se vuelve a pintar: recién a los dos segundos vale otra vez.
    reloj.t = 60_000;
    document.getElementById("stadium")!.style.display = "none";
    document.body.removeAttribute("data-show");
    sin().className = "primary";
    await apretarEn(60_000 + QUIETO_MS - 1);
    expect(toques).toEqual(["pagina"]);
    await apretarEn(60_000 + QUIETO_MS);
    expect(toques).toEqual(["pagina", "pagina"]);
  });

  it("con un show que se saltea, el resultado nuevo vuelve a armar las teclas", async () => {
    // Con el movimiento reducido el juego no corre: el toque pinta el resultado nuevo en el momento.
    sin().addEventListener("click", () => {
      sin().className = "primary";
    });
    await apretarEn(QUIETO_MS);
    await apretarEn(QUIETO_MS * 2 - 1);
    expect(toques).toEqual(["pagina"]);
    await apretarEn(QUIETO_MS * 2);
    expect(toques).toEqual(["pagina", "pagina"]);
  });

  it("si el toque no arrancó nada, las teclas vuelven a servir dos segundos después y no quedan muertas", async () => {
    await apretarEn(QUIETO_MS);
    expect(toques).toEqual(["pagina"]);
    await apretarEn(QUIETO_MS * 2 - 1);
    expect(toques).toEqual(["pagina"]);
    await apretarEn(QUIETO_MS * 2);
    expect(toques).toEqual(["pagina", "pagina"]);
  });

  it("la tecla que se queda apretada no cuenta, ni con otra tecla al lado", async () => {
    for (const init of [{ repeat: true }, { shiftKey: true }, { ctrlKey: true }, { altKey: true }, { metaKey: true }]) await apretarEn(QUIETO_MS, "ArrowRight", init);
    expect(toques).toEqual([]);
  });

  it("las demás teclas hacen lo de siempre", async () => {
    for (const k of ["ArrowLeft", "ArrowDown", "ArrowUp", "PageUp", "Enter", " ", "Space", "n", "Escape"]) {
      expect((await apretarEn(QUIETO_MS, k)).defaultPrevented).toBe(false);
    }
    expect(toques).toEqual([]);
  });

  it("con un campo de texto o un control que usa las flechas enfocado, las teclas son suyas", async () => {
    for (const id of ["campo", "texto", "elegir", "editable", "pestana"]) {
      const el = document.getElementById(id) as HTMLElement;
      el.focus();
      expect((await apretarEn(QUIETO_MS, "ArrowRight", {}, el)).defaultPrevented).toBe(false);
      expect((await apretarEn(QUIETO_MS, "PageDown", {}, el)).defaultPrevented).toBe(false);
    }
    expect(toques).toEqual([]);
  });

  it("si otro ya usó la tecla, no hace nada", async () => {
    const usada = new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true, cancelable: true });
    usada.preventDefault();
    reloj.t = QUIETO_MS;
    document.body.dispatchEvent(usada);
    expect(toques).toEqual([]);
  });

  it("con una ventana abierta encima, nada; al cerrarla, dos segundos después", async () => {
    const v = document.createElement("div");
    v.className = "modal-back";
    v.innerHTML = '<div role="dialog" aria-modal="true"><button type="button">Cerrar</button></div>';
    document.body.append(v);
    await apretarEn(QUIETO_MS * 5);
    expect(toques).toEqual([]);
    reloj.t = QUIETO_MS * 5;
    v.remove();
    await apretarEn(QUIETO_MS * 6 - 1);
    expect(toques).toEqual([]);
    await apretarEn(QUIETO_MS * 6);
    expect(toques).toEqual(["pagina"]);
  });

  it("durante el show, la espera en grande, la cortina o con el resultado en grande en camino, nada", async () => {
    const capas: Array<[() => void, () => void]> = [
      [() => (document.getElementById("stadium")!.style.display = "block"), () => (document.getElementById("stadium")!.style.display = "none")],
      [() => document.body.setAttribute("data-sala-en-camino", ""), () => document.body.removeAttribute("data-sala-en-camino")],
      // El show ya marcado y el estadio todavía sin mostrar (el juego baja): tampoco.
      [() => document.body.setAttribute("data-show", ""), () => document.body.removeAttribute("data-show")],
    ];
    for (const clase of ["espera", "game-card", "cortina", "sala lista-en-grande"]) {
      const el = document.createElement("div");
      el.className = clase;
      capas.push([() => document.body.append(el), () => el.remove()]);
    }
    let t = 0;
    for (const [poner, sacar] of capas) {
      t += 100_000;
      reloj.t = t;
      poner();
      await apretarEn(t + QUIETO_MS * 3);
      await apretarEn(t + QUIETO_MS * 4, "PageDown");
      reloj.t = t + QUIETO_MS * 5;
      sacar();
    }
    expect(toques).toEqual([]);
    expect(botonDelPresentador()).toBe(sin());
  });

  it("sin lugares por mostrar el botón es Otro premio, que es otro sorteo: las teclas no lo tocan", async () => {
    sin().className = "ghost";
    sin().textContent = "Otro premio";
    await apretarEn(QUIETO_MS * 3);
    expect(toques).toEqual([]);
  });

  it("escondido, apagado, fuera de la pantalla o asomado a medias, nada, aunque la barra de lo que sigue esté puesta", async () => {
    const fila = document.getElementById("again-row") as HTMLElement;
    fila.style.display = "none";
    await apretarEn(QUIETO_MS * 3);
    fila.style.display = "";
    sin().disabled = true;
    await apretarEn(QUIETO_MS * 6);
    sin().disabled = false;
    sin().setAttribute("aria-disabled", "true");
    await apretarEn(QUIETO_MS * 9);
    sin().removeAttribute("aria-disabled");
    ubicar(sin(), 3_000);
    await apretarEn(QUIETO_MS * 12);
    // Asomado bajo el borde de abajo: la mitad afuera.
    ubicar(sin(), innerHeight - 24);
    await apretarEn(QUIETO_MS * 15);
    expect(toques).toEqual([]);
    // La barra de lo que sigue trae la acción a la vista, pero la persona está leyendo la página: la tecla es suya.
    const barra = document.getElementById("siguiente") as HTMLElement;
    barra.classList.add("on");
    barra.removeAttribute("inert");
    expect((await apretarEn(QUIETO_MS * 18)).defaultPrevented).toBe(false);
    expect(toques).toEqual([]);
    // Entero a la vista otra vez: vale.
    ubicar(sin(), innerHeight - 48);
    await apretarEn(QUIETO_MS * 21);
    expect(toques).toEqual(["pagina"]);
  });

  it("con la ayuda abierta, la flecha pasa de tarjeta y no toca Siguiente premio", async () => {
    const ayuda = document.getElementById("como-panel") as HTMLElement;
    ayuda.hidden = false;
    const tarjeta = document.getElementById("como-sig") as HTMLElement;
    tarjeta.focus();
    expect((await apretarEn(QUIETO_MS * 3, "ArrowRight", {}, tarjeta)).defaultPrevented).toBe(false);
    expect(toques).toEqual([]);
    expect(botonDelPresentador()).toBeNull();
    ayuda.hidden = true;
    expect(botonDelPresentador()).toBe(sin());
  });

  it("al dejar de escuchar, las teclas vuelven a lo de siempre", async () => {
    quitar();
    expect((await apretarEn(QUIETO_MS * 3)).defaultPrevented).toBe(false);
    expect(toques).toEqual([]);
  });

  it("escuchar dos veces deja una sola escucha", async () => {
    quitar = escucharTeclasDePresentacion({ ahora: () => reloj.t });
    await apretarEn(QUIETO_MS);
    expect(toques).toEqual(["pagina"]);
  });
});

describe("las teclas del control de presentación en el resultado en grande", () => {
  it("tocan Siguiente premio de la pantalla grande, recién a los dos segundos de abierta, y no el de la página", async () => {
    reloj.t = 10_000;
    abrirLaGrande();
    await apretarEn(10_000 + QUIETO_MS - 1);
    expect(toques).toEqual([]);
    const e = await apretarEn(10_000 + QUIETO_MS, "PageDown");
    expect(toques).toEqual(["grande"]);
    expect(e.defaultPrevented).toBe(true);
    await apretarEn(10_000 + QUIETO_MS * 5);
    expect(toques).toEqual(["grande"]);
  });

  it("con todos los lugares a la vista, su botón es Otro premio y las teclas no lo tocan", async () => {
    reloj.t = 10_000;
    abrirLaGrande(false);
    await apretarEn(10_000 + QUIETO_MS * 3);
    expect(toques).toEqual([]);
  });

  it("con otra ventana encima del resultado en grande, nada", async () => {
    reloj.t = 10_000;
    abrirLaGrande();
    const qr = document.createElement("div");
    qr.setAttribute("role", "dialog");
    qr.setAttribute("aria-modal", "true");
    qr.className = "sala-qr";
    document.body.append(qr);
    await apretarEn(10_000 + QUIETO_MS * 3);
    expect(toques).toEqual([]);
  });
});
