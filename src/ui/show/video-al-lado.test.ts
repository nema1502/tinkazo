// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/** Video, al lado de Compartir, en la escena de quien ganó: solo cuando ya se vio todo y el aparato puede armarlo. */

const h = vi.hoisted(() => ({ puede: true, videos: [{}] as unknown[], shareProof: vi.fn() }));
vi.mock("../qr", () => ({ pintarQrDelComprobante: async () => true }));
vi.mock("../../enlace-corto", async (de) => ({ ...(await de<object>()), acortar: async () => null }));
vi.mock("../draw", () => ({ videosDeAhora: () => h.videos, shareProof: h.shareProof }));
vi.mock("../video/puerta", () => ({
  hayVideo: () => true,
  bajarElVideo: async () => ({
    sePuede: async () => h.puede,
    botonDelVideo: (alTocar: () => void) => Object.assign(document.createElement("button"), { id: "btn-video", onclick: alTocar }),
  }),
}));

import { app } from "../../state";
import { pantallaDelShow, type ResultadoParaVer } from "./enganche";
import { montarElShow } from "./show";

const $ = (id: string): HTMLElement | null => document.getElementById(id);
const NOMBRES = ["Ana Paz", "Beto Ríos", "Carla Soto"];

/** Abre la escena de quien ganó y espera a que termine todo lo que se pidió. */
async function abrir(): Promise<void> {
  const s = { nombres: NOMBRES, ganadores: [1], premio: "Termo", vistos: [], total: 1, turnos: false, stand: false };
  const r: ResultadoParaVer = { enlace: Promise.resolve(""), corto: false, volverA: $("btn-proof") as HTMLButtonElement, vistos: [0], recien: 0, noEsta: null };
  pantallaDelShow()?.resultado(s, r);
  await vi.dynamicImportSettled();
  await new Promise((ok) => setTimeout(ok, 0));
}

beforeEach(() => {
  vi.stubEnv("VITE_VIDEO_DESCARGA", "1");
  h.puede = true;
  h.videos = [{}];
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

describe("Video en la escena de quien ganó", () => {
  it("va al lado de Compartir, abre el video y se va con la escena", async () => {
    await abrir();
    expect($("btn-proof")?.nextElementSibling?.id).toBe("btn-video");
    $("btn-video")?.click();
    expect(h.shareProof).toHaveBeenCalledWith("video");
    document.querySelector<HTMLButtonElement>(".sg-x")?.click();
    expect($("btn-video")).toBeNull();
    expect($("again-acciones")?.children).toHaveLength(2);
  });

  it("con todo bajado sale en el mismo paso que los otros botones: no los corre después", async () => {
    await vi.dynamicImportSettled();
    await new Promise((ok) => setTimeout(ok, 0));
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

  it("no aparece si el aparato no puede, si este sorteo no tiene video o si faltan premios por ver", async () => {
    h.puede = false;
    montarElShow();
    await vi.dynamicImportSettled();
    await new Promise((ok) => setTimeout(ok, 0));
    await abrir();
    expect($("btn-video")).toBeNull();
    document.querySelector<HTMLButtonElement>(".sg-x")?.click();
    [h.puede, h.videos] = [true, []];
    await abrir();
    expect($("btn-video")).toBeNull();
    document.querySelector<HTMLButtonElement>(".sg-x")?.click();
    h.videos = [{}];
    ($("btn-proof") as HTMLElement).style.display = "none";
    await abrir();
    expect($("btn-video")).toBeNull();
  });
});

it("con todos juntos en el celular hay una columna para cada botón: con Video y con No está, Más no cae a otro renglón", () => {
  const reglas = [...readFileSync("src/ui/video/video.css", "utf8").matchAll(/^ {2}(\.sg-todos \.sg-abajo[^{]*) \{ grid-template-columns: repeat\((\d)/gm)];
  const columnas = (falta: string): number => {
    document.body.innerHTML = `<div class="sg-todos"><div class="sg-abajo"><div id="again-acciones"><button class="primary" id="btn-proof"></button><button class="ghost" id="btn-again-sin"></button><button id="btn-video"></button></div>${falta}<details id="mas-resultado"></details></div></div>`;
    const abajo = document.querySelector(".sg-abajo") as HTMLElement;
    return Number(reglas.filter(([, cual = ""]) => abajo.matches(cual)).at(-1)?.[2]);
  };
  expect(columnas("")).toBe(3);
  expect(columnas('<div class="sg-falta"></div>')).toBe(4);
});
