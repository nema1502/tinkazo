// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/** El campo donde quien organiza escribe el código que le muestra quien ganó (issue 848), solo: qué comprueba, qué dice y cuándo está. */

import { TEXTOS_SALA_CAMPANA } from "../campana/textos-sala";
import type { CodigoProbado } from "../sala/campana-premios";
import { rellenar } from "./campana-grande";
import { type CodigoEscrito, QUEDA_EL_BUENO_MS, crearCodigoEscrito, festejarLaFila } from "./campana-codigo-escrito";

let campo: CodigoEscrito;
let probados: string[];
let respuestas: (CodigoProbado | Promise<CodigoProbado>)[];
let abiertos: number[];
let enElShow: boolean;
let relojes: { f: () => void; ms: number; activo: boolean }[];
let cambios: number;
let alAbrirse: () => void;

const entrada = (): HTMLInputElement => campo.el.querySelector("input") as HTMLInputElement;
const dice = (): string => campo.el.querySelector("#cpo-codigo-dice")?.textContent ?? "";
const casillas = (): string => [...campo.el.querySelectorAll(".cpo-codigo-casilla")].map((c) => c.textContent || "_").join("");
const suelta = async (): Promise<void> => {
  for (let i = 0; i < 4; i++) await Promise.resolve();
};
/** Escribe como el teclado: cada tecla suma al final. */
async function teclear(cifras: string): Promise<void> {
  for (const c of cifras) {
    if (entrada().readOnly) continue;
    entrada().value += c;
    entrada().dispatchEvent(new InputEvent("input", { inputType: "insertText", data: c, bubbles: true }));
  }
  await suelta();
}
/** Pasa ese tiempo: corre lo que se esperaba con ese plazo. */
const pasan = (ms: number): void => {
  for (const r of relojes.filter((x) => x.activo && x.ms === ms)) {
    r.activo = false;
    r.f();
  }
};

beforeEach(() => {
  document.body.innerHTML = "";
  probados = [];
  respuestas = [];
  abiertos = [];
  relojes = [];
  enElShow = false;
  cambios = 0;
  alAbrirse = () => undefined;
  const tx = (clave: string): string => TEXTOS_SALA_CAMPANA.es[clave] ?? clave;
  campo = crearCodigoEscrito({
    tx,
    fmt: (clave, valores) => rellenar(tx(clave), valores),
    esperar: (f, ms) => {
      const r = { f, ms, activo: true };
      relojes.push(r);
      return () => void (r.activo = false);
    },
    probar: async (codigo) => {
      probados.push(codigo);
      return respuestas.shift() ?? "no-es";
    },
    alAbrir: (puesto) => {
      abiertos.push(puesto);
      alAbrirse();
      return "Es Ana, lugar 1.";
    },
    enPlenoSorteo: () => enElShow,
    alCambiar: () => void cambios++,
  });
  document.body.append(campo.el);
});
afterEach(() => {
  campo.detener();
  vi.unstubAllGlobals();
});

describe("el campo del código", () => {
  it("aparece con su nombre, el teclado de números y el cursor puesto", () => {
    campo.pintar(true);
    expect(campo.el.hidden).toBe(false);
    expect(campo.el.querySelector("label")?.textContent).toBe("Escribí el código que te muestra quien ganó");
    expect(entrada().labels?.[0]).toBe(campo.el.querySelector("label"));
    expect(entrada().inputMode).toBe("numeric");
    expect(document.activeElement).toBe(entrada());
  });

  it("durante el show no está, y al terminar aparece solo", () => {
    enElShow = true;
    campo.pintar(true);
    expect(campo.el.hidden).toBe(true);
    expect(document.activeElement).not.toBe(entrada());
    pasan(400);
    expect(cambios).toBe(0);
    enElShow = false;
    pasan(400);
    expect(cambios).toBe(1);
    campo.pintar(true);
    expect(campo.el.hidden).toBe(false);
  });

  it("no le saca el cursor a quien está escribiendo en otro lado", () => {
    const otro = document.createElement("input");
    document.body.append(otro);
    otro.focus();
    campo.pintar(true);
    expect(document.activeElement).toBe(otro);
  });

  it("una ventana guardada en la página no cuenta, y con una a la vista el cursor llega cuando se cierra", () => {
    const ventana = document.createElement("div");
    ventana.setAttribute("aria-modal", "true");
    let aLaVista = true;
    ventana.getClientRects = () => (aLaVista ? [{}] : []) as unknown as DOMRectList;
    document.body.append(ventana);
    campo.pintar(true);
    expect(document.activeElement).not.toBe(entrada());
    aLaVista = false;
    campo.pintar(true);
    expect(document.activeElement).toBe(entrada());
  });

  it("si mientras tanto la persona tocó otra cosa, el cursor pendiente se deja", () => {
    const ventana = document.createElement("div");
    ventana.setAttribute("aria-modal", "true");
    ventana.getClientRects = () => [{}] as unknown as DOMRectList;
    document.body.append(ventana);
    campo.pintar(true);
    document.body.dispatchEvent(new Event("pointerdown", { bubbles: true }));
    ventana.remove();
    campo.pintar(true);
    expect(document.activeElement).not.toBe(entrada());
  });

  it("con la cuarta cifra se comprueba solo, una vez, y lo que no es una cifra no entra", async () => {
    campo.pintar(true);
    await teclear("0a4 2");
    expect(probados).toEqual([]);
    expect(casillas()).toBe("042_");
    respuestas = [{ puesto: 1 }];
    await teclear("1");
    expect(probados).toEqual(["0421"]);
    expect(abiertos).toEqual([1]);
    expect(dice()).toBe("Es Ana, lugar 1.");
    pasan(QUEDA_EL_BUENO_MS);
    expect(casillas()).toBe("____");
    expect(dice()).toBe("Es Ana, lugar 1.");
  });

  it("con un solo ganador, el código bueno se queda en verde un momento y recién después se va", async () => {
    respuestas = [{ puesto: 0 }];
    campo.pintar(true);
    // Al abrirse la fila el panel se vuelve a dibujar y ya no pide ningún código.
    alAbrirse = () => {
      campo.pintar(false);
      expect(campo.enfocar()).toBe(false);
    };
    await teclear("0421");
    expect(campo.el.hidden).toBe(false);
    expect(campo.el.dataset.estado).toBe("bien");
    expect(casillas()).toBe("0421");
    expect(dice()).toBe("Es Ana, lugar 1.");
    expect(entrada().readOnly).toBe(true);
    const antes = cambios;
    pasan(QUEDA_EL_BUENO_MS);
    expect(cambios).toBe(antes + 1);
    campo.pintar(false);
    expect(campo.el.hidden).toBe(true);
    expect(dice()).toBe("");
  });

  it("si no es, lo dice, y la cifra que sigue empieza otro código sin borrar nada", async () => {
    campo.pintar(true);
    await teclear("1111");
    expect(dice()).toBe("Ese código no es. Miralo de nuevo en su celular.");
    expect(entrada().getAttribute("aria-invalid")).toBe("true");
    await teclear("1");
    expect(casillas()).toBe("1___");
    expect(dice()).toBe("");
    expect(entrada().hasAttribute("aria-invalid")).toBe(false);
  });

  it("con el freno de la sala dice cuánto falta, no prueba nada y al rato vuelve", async () => {
    campo.pintar(true);
    respuestas = [{ esperaS: 42 }];
    await teclear("1111");
    expect(dice()).toContain("42");
    expect(entrada().readOnly).toBe(true);
    await teclear("2222");
    expect(probados).toEqual(["1111"]);
    pasan(42_000);
    expect(entrada().readOnly).toBe(false);
    expect(casillas()).toBe("____");
    expect(document.activeElement).toBe(entrada());
  });

  it("sin conexión deja probar el mismo código con un toque", async () => {
    campo.pintar(true);
    respuestas = ["red", { puesto: 0 }];
    await teclear("0421");
    const boton = campo.el.querySelector("button") as HTMLButtonElement;
    expect(boton.hidden).toBe(false);
    boton.click();
    await suelta();
    expect(probados).toEqual(["0421", "0421"]);
    expect(abiertos).toEqual([0]);
  });

  it("con un toque en medio de las casillas se sigue escribiendo al final", async () => {
    campo.pintar(true);
    await teclear("12");
    for (const que of ["click", "focus", "select"]) {
      entrada().setSelectionRange(1, 1);
      entrada().dispatchEvent(new Event(que));
      expect([entrada().selectionStart, entrada().selectionEnd], que).toEqual([2, 2]);
    }
  });

  it("si el código ya no abre nada en esta campaña, no se queda diciendo que falta la conexión", async () => {
    respuestas = ["sin-ruta"];
    campo.pintar(true);
    await teclear("1234");
    expect(dice()).toBe("");
    expect(entrada().value).toBe("");
    expect(campo.el.querySelector("button")?.hidden).toBe(true);
  });

  it("la respuesta de otra campaña no abre nada en esta", async () => {
    campo.pintar(true);
    let contestar: (r: CodigoProbado) => void = () => undefined;
    respuestas = [new Promise((r) => (contestar = r))];
    await teclear("0421");
    campo.olvidar();
    contestar({ puesto: 0 });
    await suelta();
    expect(abiertos).toEqual([]);
    expect(casillas()).toBe("____");
  });
});

describe("el festejo de la fila", () => {
  it("es un dibujo que el lector de pantalla no ve, y con el movimiento reducido no está", () => {
    festejarLaFila(campo.el);
    expect(document.querySelector(".cpo-fiesta")?.getAttribute("aria-hidden")).toBe("true");
    document.querySelector(".cpo-fiesta")?.remove();
    vi.stubGlobal("matchMedia", () => ({ matches: true }));
    festejarLaFila(campo.el);
    expect(document.querySelector(".cpo-fiesta")).toBeNull();
  });
});
