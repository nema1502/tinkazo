// @vitest-environment jsdom
import { Container, Graphics } from "pixi.js";
import { expect, it, vi } from "vitest";
import type { QuienesSiguen } from "../mundo/siguen";
import { Camera } from "./camera";
import { bolillasPixi } from "./bolillas";

/** Bolillas entero, con un estadio que no dibuja: lo que se ve con el cartel puesto en un celular. */
const estadio = vi.hoisted(() => {
  // Pixi mira qué puede el lienzo al importarse: acá no se dibuja nada.
  HTMLCanvasElement.prototype.getContext = vi.fn(() => null) as unknown as HTMLCanvasElement["getContext"];
  return { S: {} as Record<string, unknown> };
});
vi.mock("./stage", async (original) => ({ ...await original<typeof import("./stage")>(), mountPixi: async () => estadio.S }));

const NOMBRES = ["Ana", "Beto", "Nora", "Luz", "Leo", "Eva", "Mia", "Teo"];

/** Corre el show hasta `espera` segundos después del cartel, y devuelve de quién es cada nombre que se ve entero. */
async function verEnElCelular(ganadores: number[], espera: number): Promise<{ seVen: string[]; siguen: ReturnType<QuienesSiguen> | undefined }> {
  let cuadro: (dt: number, ahora: number) => void = () => undefined, siguen: QuienesSiguen | undefined, desde = -1, t = 0;
  const raiz = new Container(), scene = new Container(), hud = new Container(), deQuienesGanan = new Container(), chips: { de: string; c: Container }[] = [];
  raiz.addChild(scene, hud, deQuienesGanan);
  const bloque = (): Container => Object.assign(new Container(), { text: "", style: {}, anchor: { set: () => undefined } });
  estadio.S = {
    rng: () => 0.5, cam: new Camera(), scene, bg: new Container(), hud, deQuienesGanan, dark: true, compartir: false, view: document.createElement("canvas"),
    sw: () => 390, sh: () => 844, u: () => 0.93, letra: () => 16, top: () => 100, bottom: () => 118, portrait: () => true, placaBajo: () => 300, cartelBajo: () => (desde < 0 ? null : 300), piso: () => 700, reservarContador: vi.fn(),
    text: bloque, color: () => 0xe93d9c, mark: vi.fn(), breath: vi.fn(), say: vi.fn(), anunciarLector: vi.fn(), ganadorEn: vi.fn(), decisivoEn: vi.fn(), onResize: vi.fn(), onCleanup: vi.fn(), cleanup: vi.fn(),
    siguen: (fn: QuienesSiguen) => (siguen = fn),
    chip: (_corto: string, _escala: number, de: string) => {
      const c = new Container();
      c.addChild(new Graphics().rect(0, 0, 70, 24).fill(0xffffff));
      chips.push({ de, c });
      return c;
    },
    // Como el estadio: cuando entra el cartel, en un celular la capa del contador se apaga.
    crown: () => ({ at: () => { if (desde < 0) desde = t; hud.alpha = 0; } }),
    palabra: { decir: vi.fn(), cuadro: vi.fn(), viva: () => false, caja: () => null },
    run: (fn: typeof cuadro) => (cuadro = fn),
  };
  await bolillasPixi([...NOMBRES], ganadores, { round: 1, signature: "00".repeat(96), randomness: "3b".repeat(32) }, () => undefined);
  while (t < 90 && (desde < 0 || t < desde + espera)) {
    t += 1 / 20;
    cuadro(1 / 20, t * 1000);
  }
  expect(desde).toBeGreaterThan(0);
  const seVe = (c: Container): boolean => {
    let alfa = 1;
    for (let x: Container | null = c; x; x = x.parent) {
      if (!x.visible) return false;
      alfa *= x.alpha;
      if (x === raiz) return alfa > 0.99;
    }
    return false;
  };
  return { seVen: chips.filter((x) => seVe(x.c)).map((x) => x.de).sort(), siguen: siguen?.() };
}

it("con varios premios, el nombre de cada quien que gana sigue a la vista con el cartel puesto", async () => {
  // También el del primero: con varios, cada quien lleva el suyo.
  expect((await verEnElCelular([2, 5, 0], 2)).seVen).toEqual(["Ana", "Eva", "Nora"]);
});

it("le dice al mundo sin WebGL de qué color es cada quien", async () => {
  const { siguen } = await verEnElCelular([2], 0.5);
  const colores = NOMBRES.map((_, i) => siguen?.pinta?.(i) ?? "");
  expect(colores.every((c) => /^#[0-9a-f]{6}$/.test(c))).toBe(true);
  expect(new Set(colores).size).toBe(NOMBRES.length);
});
