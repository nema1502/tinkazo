// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { Revision } from "../protocol/verificacion";
import { ContextoFalso } from "../sonidos/audio-falso";

const motor = vi.hoisted(() => ({ pixi: vi.fn(), mundo: true }));
vi.mock("../music", async (de) => ({ ...(await de<object>()), startMusic: () => undefined }));
vi.mock("../games/engine", async (de) => ({ ...(await de<object>()), usePixi: () => true }));
vi.mock("../games/pixi", () => ({ playPixi: motor.pixi }));
vi.mock("./hoja-de-la-herramienta", () => ({ traerLaHojaDeLaHerramienta: async () => ({ poner: () => undefined, sacar: () => undefined }) }));
vi.mock("./gamecard", async (de) => ({ ...(await de<object>()), showGameCard: () => null }));
vi.mock("./mundo/bandera", async (de) => ({ ...(await de<object>()), mundoActivo: () => motor.mundo }));
vi.mock("./show/cuadritos", () => ({ pasarEnCuadritos: async (hacer: () => void) => hacer() }));
vi.mock("./show/enganche", async (de) => ({
  ...(await de<object>()), vieneUnShow: () => undefined, esperarElShow: async () => undefined, esperarALaGente: async () => undefined, pantallaDelShow: () => null,
}));

const r = { nombres: ["Ana", "Beto"], ganadores: [1], ronda: 42, firma: "ab".repeat(48), semilla: "cd".repeat(32) } as Revision;
const sorteo = { r, plan: [{ juego: "wheel" as const, puestos: [0] }], premio: "Termo" };

/** Un audio que el navegador no deja sonar hasta el primer toque. */
function frenado() {
  const ctx = new ContextoFalso(), telefono = { deja: false };
  const cambiar = (estado: string): void => {
    ctx.state = estado;
    for (const f of [...(ctx.escuchas.statechange ?? [])]) f();
  };
  ctx.state = "suspended";
  ctx.resume = () => {
    if (!telefono.deja) return Promise.reject(new Error("NotAllowedError"));
    if (ctx.state !== "running") cambiar("running");
    return Promise.resolve();
  };
  return { ctx: Object.assign(ctx, { close: async () => undefined }) as unknown as AudioContext, deja: () => void (telefono.deja = true) };
}
const boton = () => document.getElementById("st-sound") as HTMLElement, guardado = () => localStorage.getItem("tinkazo.muted");
const tocar = (en: HTMLElement, avisos = ["pointerdown", "touchend", "click"]): void => avisos.forEach((e) => void en.dispatchEvent(new MouseEvent(e, { bubbles: true, cancelable: true, detail: 1 })));

/** Lo que mira la página sigue mirando después de cada prueba: se suelta a mano. */
const miran: MutationObserver[] = [], Original = globalThis.MutationObserver;
class Anotado extends Original {
  constructor(fn: MutationCallback) {
    super(fn);
    miran.push(this);
  }
}

/** `solo`: nadie tocó para verlo, arranca con la página. */
async function abrir(ctx: AudioContext, solo: boolean) {
  vi.stubGlobal("AudioContext", function () { return ctx; });
  const { reproducir } = await import("./reproducir-show");
  const funcion = { alAbrir: () => undefined, alAchicar: () => document.querySelector("main") as HTMLElement, alVolver: () => undefined };
  const fin = reproducir([sorteo], ctx, undefined, solo ? funcion : null);
  await vi.waitFor(() => expect(motor.pixi).toHaveBeenCalledTimes(1));
  return { fin, cerrar: () => {
    // Con quien ganó a la vista la equis lo cierra de verdad, haya arrancado solo o no.
    (document.getElementById("race-canvas") as HTMLElement).dataset.corona = "1";
    (document.querySelector(".rep-x") as HTMLElement).click();
  } };
}

beforeEach(() => {
  vi.resetModules();
  motor.mundo = true;
  motor.pixi.mockReset().mockReturnValue(true);
  localStorage.clear();
  document.documentElement.lang = "es";
  document.body.innerHTML = "<main></main>";
  vi.stubGlobal("scrollTo", vi.fn());
  vi.stubGlobal("MutationObserver", Anotado);
});
afterEach(() => {
  for (const m of miran.splice(0)) m.disconnect();
  vi.unstubAllGlobals();
});

it("el show que arranca solo dice que no suena, y tocar el botón lo prende sin apagar el sonido del sitio", async () => {
  const { ctx, deja } = frenado(), { fin, cerrar } = await abrir(ctx, true);
  expect([boton().getAttribute("aria-pressed"), boton().textContent, boton().title]).toEqual(["false", "No", "Prender el sonido"]);
  deja();
  tocar(boton());
  expect(ctx.state).toBe("running");
  expect(guardado()).toBeNull();
  expect([boton().getAttribute("aria-pressed"), boton().textContent]).toEqual(["true", "Sí"]);
  // Ya suena: desde acá es el botón de siempre.
  tocar(boton());
  expect([guardado(), boton().textContent]).toEqual(["1", "No"]);
  cerrar();
  await fin;
});

it("con un lector de pantalla llega solo el clic, y alcanza", async () => {
  const { ctx, deja } = frenado(), { fin, cerrar } = await abrir(ctx, true);
  deja();
  tocar(boton(), ["click"]);
  expect([ctx.state, guardado(), boton().textContent]).toEqual(["running", null, "Sí"]);
  cerrar();
  await fin;
});

it("un toque en otro lado también lo prende, y el botón se entera", async () => {
  const { ctx, deja } = frenado(), { fin, cerrar } = await abrir(ctx, true);
  deja();
  tocar(document.querySelector("#stadium") as HTMLElement, ["pointerdown"]);
  expect([ctx.state, boton().textContent]).toEqual(["running", "Sí"]);
  tocar(boton());
  expect(guardado()).toBe("1");
  cerrar();
  await fin;
});

it("a quien tenía apagado el sonido del sitio, un toque se lo prende como siempre", async () => {
  localStorage.setItem("tinkazo.muted", "1");
  const { ctx } = frenado(), { fin, cerrar } = await abrir(ctx, true);
  expect(boton().textContent).toBe("No");
  tocar(boton());
  expect([guardado(), boton().textContent]).toEqual(["0", "Sí"]);
  cerrar();
  await fin;
});

it("el que se abre con un toque no cambia: el botón dice lo que la persona eligió", async () => {
  const { ctx } = frenado(), { fin, cerrar } = await abrir(ctx, false);
  expect(boton().textContent).toBe("Sí");
  cerrar();
  await fin;
});

it("con la cara de siempre también dice que no suena", async () => {
  motor.mundo = false;
  const { ctx, deja } = frenado(), { fin, cerrar } = await abrir(ctx, true);
  expect(boton().textContent).toBe("SONIDO: NO");
  deja();
  tocar(boton());
  expect([guardado(), boton().textContent]).toEqual([null, "SONIDO: SÍ"]);
  cerrar();
  await fin;
});
