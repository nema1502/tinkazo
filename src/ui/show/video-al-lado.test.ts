// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/** Video, al lado de Compartir, en la escena de quien ganó: solo cuando ya se vio todo y el aparato puede armarlo. */

const h = vi.hoisted(() => ({ puede: false, hay: true, shareProof: vi.fn(), pedida: vi.fn(), baja: true }));
vi.mock("../qr", () => ({ pintarQrDelComprobante: async () => true }));
vi.mock("../../enlace-corto", () => ({ acortar: async () => null, enlaceParaElQr: async (enlace: string) => ({ ahora: enlace, despues: null }) }));
vi.mock("../draw", () => ({ hayVideoDeAhora: () => h.hay, shareProof: h.shareProof }));
vi.mock("../video/se-puede", () => ({ sePuede: async () => h.puede }));
vi.mock("../video/puerta", () => ({
  hayVideo: () => true,
  bajarElVideo: (...x: unknown[]) => (h.pedida(...x), h.baja ? Promise.resolve({}) : Promise.reject(new Error("se cortó"))),
}));

import { app } from "../../state";
import { pantallaDelShow, type ResultadoParaVer } from "./enganche";
import { montarElShow } from "./show";
import { ofrecerEnElShow } from "../video/en-el-show";
import { bajarLoDeVarios } from "./varios";

await bajarLoDeVarios();

const $ = (id: string): HTMLElement | null => document.getElementById(id);
const NOMBRES = ["Ana Paz", "Beto Ríos", "Carla Soto"];

/** Espera a que termine todo lo que se pidió. */
async function bajado(): Promise<void> {
  await vi.dynamicImportSettled();
  await new Promise((ok) => setTimeout(ok, 0));
}

/** Abre la escena de quien ganó y espera a que termine todo lo que se pidió. */
async function abrir(): Promise<void> {
  const s = { nombres: NOMBRES, ganadores: [1], premio: "Termo", vistos: [], total: 1, turnos: false, stand: false };
  const r: ResultadoParaVer = { enlace: Promise.resolve(""), corto: false, volverA: $("btn-proof") as HTMLButtonElement, vistos: [0], recien: 0, noEsta: null };
  pantallaDelShow()?.resultado(s, r);
  await bajado();
}

beforeEach(() => {
  vi.stubEnv("VITE_VIDEO_DESCARGA", "1");
  h.hay = h.baja = true;
  h.pedida.mockClear();
  document.body.innerHTML = `<div class="row" id="again-acciones"><button class="primary" id="btn-proof">Compartir</button><button class="ghost" id="btn-again-sin">Otro sorteo</button></div><details id="mas-resultado"><summary>Más</summary><div class="row"></div></details>`;
  document.body.dataset.mundo = "1";
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(null);
  app.frozen = { names: NOMBRES, listHash: "ab", ts: 0, at: "-", prize: "Termo", round: 7 } as unknown as typeof app.frozen;
  app.drawn = { beacon: { round: 7, randomness: "ab".repeat(32), signature: "" }, winners: [1] } as typeof app.drawn;
  montarElShow();
});
afterEach(() => {
  document.querySelector<HTMLButtonElement>(".sg-x")?.click();
  app.frozen = app.drawn = null;
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

it("donde el aparato no puede no aparece nada", async () => {
  await abrir();
  expect($("btn-video")).toBeNull();
});

describe("Video en la escena de quien ganó", () => {
  // De acá en más oye al show, como en la página.
  it("si termina de bajar con el resultado ya a la vista no corre los botones: sale en el que sigue", async () => {
    await abrir();
    h.puede = true;
    await ofrecerEnElShow();
    // Lo oye una sola vez, aunque la página lo pida de nuevo.
    await ofrecerEnElShow();
    // Tampoco con el toque de lo que sigue, que es justo cuando el dedo está ahí.
    document.dispatchEvent(new CustomEvent("tinkazo:show", { detail: { momento: "sigue" } }));
    expect($("btn-video")).toBeNull();
    await abrir();
    expect($("btn-proof")?.nextElementSibling?.id).toBe("btn-video");
  });

  it("va al lado de Compartir, abre el video y se va con la escena", async () => {
    await abrir();
    expect($("btn-proof")?.nextElementSibling?.id).toBe("btn-video");
    $("btn-video")?.click();
    expect(h.shareProof).toHaveBeenCalledWith("video");
    document.querySelector<HTMLButtonElement>(".sg-x")?.click();
    expect($("btn-video")).toBeNull();
    expect($("again-acciones")?.children).toHaveLength(2);
  });

  it("la pantalla del video no baja hasta que alguien se acerca al botón, y una sola vez", async () => {
    for (const momento of ["entra", "corre", "golpe"]) document.dispatchEvent(new CustomEvent("tinkazo:show", { detail: { momento } }));
    await abrir();
    expect(h.pedida).not.toHaveBeenCalled();
    h.baja = false;
    $("btn-video")?.dispatchEvent(new Event("pointerenter"));
    await bajado();
    // Falló, y no se vuelve a pedir sola: solo si alguien se acerca de nuevo.
    expect(h.pedida.mock.calls).toEqual([[false]]);
    h.baja = true;
    for (const como of ["pointerdown", "focus", "pointerenter"]) $("btn-video")?.dispatchEvent(new Event(como));
    await bajado();
    expect(h.pedida).toHaveBeenCalledTimes(2);
  });

  it("sale una sola vez cuando la escena pasa de uno a todos", async () => {
    await abrir();
    await abrir();
    expect(document.querySelectorAll("#btn-video")).toHaveLength(1);
    expect($("btn-proof")?.nextElementSibling?.id).toBe("btn-video");
  });

  it("con todo bajado sale en el mismo paso que los otros botones: no los corre después", async () => {
    await bajado();
    const abierto = abrir();
    expect($("btn-proof")?.nextElementSibling?.id).toBe("btn-video");
    await abierto;
    expect(document.querySelectorAll("#btn-video")).toHaveLength(1);
  });

  it("el aviso de Compartir sale encima de los botones, sin sacarle el lugar a ninguno", () => {
    const regla = readFileSync("src/ui/show/despues.css", "utf8").split("\n").find((r) => r.startsWith(".sg-abajo #compartir-aviso {"));
    expect(regla).toContain("position: absolute");
    expect(regla).toContain("bottom: calc(100% + ");
  });

  it("el aviso de Compartir se va solo del nombre de quien ganó, también con el movimiento reducido", () => {
    const css = readFileSync("src/ui/show/despues.css", "utf8"), quieto = css.slice(css.indexOf("@media (prefers-reduced-motion: reduce)"));
    expect(css).toMatch(/@keyframes sg-avisa \{.*visibility: hidden/);
    expect(quieto).toMatch(/\.sg-abajo #compartir-aviso:not\(:empty\) \{ animation: sg-avisa 9s linear both !important; \}/);
  });

  it("no aparece si este sorteo no tiene video o si faltan premios por ver", async () => {
    h.hay = false;
    await abrir();
    expect($("btn-video")).toBeNull();
    document.querySelector<HTMLButtonElement>(".sg-x")?.click();
    h.hay = true;
    ($("btn-proof") as HTMLElement).style.display = "none";
    await abrir();
    expect($("btn-video")).toBeNull();
  });
});

it("con todos juntos en el celular hay una columna para cada botón: con Video y con No está, Más no cae a otro renglón", () => {
  const reglas = [...readFileSync("src/ui/video/en-el-show.css", "utf8").matchAll(/^ {2}(\.sg-todos \.sg-abajo[^{]*) \{ grid-template-columns: repeat\((\d)/gm)];
  const columnas = (falta: string): number => {
    document.body.innerHTML = `<div class="sg-todos"><div class="sg-abajo"><div id="again-acciones"><button class="primary" id="btn-proof"></button><button class="ghost" id="btn-again-sin"></button><button id="btn-video"></button></div>${falta}<details id="mas-resultado"></details></div></div>`;
    const abajo = document.querySelector(".sg-abajo") as HTMLElement;
    return Number(reglas.filter(([, cual = ""]) => abajo.matches(cual)).at(-1)?.[2]);
  };
  expect(columnas("")).toBe(3);
  expect(columnas('<div class="sg-falta"></div>')).toBe(4);
});

describe("la fila de botones con Ver el video entra entera", () => {
  const css = readFileSync("src/ui/video/en-el-show.css", "utf8").replaceAll("\r\n", "\n");
  const fila = (clases: string, sigue: boolean, ausente: boolean): HTMLElement => {
    document.body.innerHTML = `<div class="sg ${clases}"><div class="sg-abajo"><div id="again-acciones"><button class="primary" id="btn-proof"></button><button id="btn-video" class="ghost" data-ico="video"></button><button class="ghost" id="btn-again-sin"${sigue ? "" : " data-fuera"}></button></div>${ausente ? '<div class="sg-ausente"><button></button></div>' : ""}<details id="mas-resultado"><summary></summary><div class="row"></div></details></div></div>`;
    return document.querySelector(".sg-abajo") as HTMLElement;
  };
  /** Cuántas columnas dice la última regla del video que le toca a la fila. Sin ninguna, las tres de siempre. */
  const columnas = (abajo: HTMLElement): number => Number([...css.matchAll(/^(\.sg-retrato [^{]*) \{ grid-template-columns: repeat\((\d)/gm)].filter(([, cual = ""]) => abajo.matches(cual)).at(-1)?.[2] ?? 3);

  it("en el celular parado son dos renglones, con o sin alguien más para sortear", () => {
    // Compartir ocupa un renglón entero. En el otro van Ver el video, Más y, si están, Otro sorteo y No está.
    for (const [sigue, ausente] of [[true, true], [true, false], [false, true], [false, false]] as const) {
      expect(columnas(fila("sg-gano sg-retrato", sigue, ausente)), `sigue ${sigue}, ausente ${ausente}`).toBe(2 + Number(sigue) + Number(ausente));
    }
    // Con Otro sorteo de principal, el que baja al segundo renglón es Compartir: son los mismos lugares.
    for (const ausente of [true, false]) {
      const abajo = fila("sg-gano sg-retrato", true, ausente);
      (abajo.querySelector("#btn-proof") as HTMLElement).className = "ghost";
      (abajo.querySelector("#btn-again-sin") as HTMLElement).className = "primary otro-sorteo";
      expect(columnas(abajo), `Otro sorteo, ausente ${ausente}`).toBe(3 + Number(ausente));
    }
    const suelto = /^(:is\(\.sg-retrato, \.sg-todos\)[^{]*#mas-resultado) \{ grid-column: auto; \}/m.exec(css)?.[1] ?? "";
    for (const c of ["sg-gano sg-retrato", "sg-todos"]) expect(fila(c, false, false).querySelector(suelto)?.id).toBe("mas-resultado");
  });

  it("en un celular corto, con los cuatro, van más juntos: dos renglones de letra se salían por abajo", () => {
    const corto = /@media \(max-width: 699px\) and \(max-height: 700px\) \{\n {2}body\[data-mundo\] :is\((.*), #_#_#_\) \{ gap: 2px; padding: 4px 1px; line-height: 1; \}/.exec(css)?.[1] ?? "nada";
    const van = (abajo: HTMLElement): string[] => [...abajo.querySelectorAll(corto)].map((b) => b.id || b.tagName);
    expect(van(fila("sg-gano sg-retrato", true, true))).toEqual(["btn-video", "btn-again-sin", "BUTTON", "SUMMARY"]);
    expect(van(fila("sg-gano sg-retrato", true, false))).toEqual([]);
    // Con 360 px la palabra más larga, Compartir, tiene la columna más ancha.
    const angosto = /@media \(max-width: 399px\) \{\n {2}(.*) \{ grid-template-columns: minmax\(0, 1\.25fr\)/.exec(css)?.[1] ?? "nada";
    expect([true, false].map((ausente) => fila("sg-gano sg-retrato", true, ausente).matches(angosto))).toEqual([true, false]);
  });

  it("acostado, lo que dicen puede ir en dos renglones, y con muy poco ancho el video queda adentro de Compartir", () => {
    const parte = /^body\[data-mundo\] :is\((\.sg:not\(\.sg-retrato\).*), #_#_#_\) \{ white-space: normal;/m.exec(css)?.[1] ?? "";
    for (const c of ["sg-gano", "sg-todos"]) expect([...fila(c, true, true).querySelectorAll("button")].filter((b) => document.body.querySelector(".sg") && b.matches(parte)).map((b) => b.id)).toEqual(["btn-video", "btn-again-sin"]);
    expect(fila("sg-gano sg-retrato", true, true).querySelector(parte)).toBeNull();
    // Con todos juntos, Más tampoco cae a otra fila: le sacaba lugar a los nombres.
    expect(css).toMatch(/@media \(min-width: 700px\) and \(max-height: 520px\) \{\n {2}\.sg-todos \.sg-abajo:has\(#btn-video\) \{ flex-wrap: nowrap; \}/);
    expect(css).toMatch(/@media \(max-width: 479px\) \{\n {2}\.sg-gano:not\(\.sg-retrato\) \.sg-abajo #btn-video \{ display: none !important; \}/);
  });
});
