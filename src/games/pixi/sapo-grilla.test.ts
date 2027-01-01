// @vitest-environment jsdom
import { Container, Graphics } from "pixi.js";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Beacon } from "../../state";
import { sapoPixi } from "./sapo";

type Tic = (dt: number, ahora: number) => void;
const casa = vi.hoisted(() => {
  HTMLCanvasElement.prototype.getContext = (() => null) as never;
  return { estadio: {} as Record<string, unknown>, tic: (() => undefined) as Tic };
});
vi.mock("./stage", async (original) => ({ ...await original<typeof import("./stage")>(), mountPixi: async () => casa.estadio }));
vi.mock("../../state", async (original) => ({ ...await original<typeof import("../../state")>(), paceFactor: () => 1, setGameLength: vi.fn() }));
vi.mock("../../sound", async (original) => ({ ...await original<typeof import("../../sound")>(), beep: vi.fn(), fanfare: vi.fn(), hum: vi.fn(), wind: vi.fn() }));
vi.mock("./nino", () => ({ exponerNino: vi.fn() }));

const nada = (): void => undefined;
interface Ficha { readonly c: Container; readonly dice: string; readonly de: string; readonly cara: boolean }
let fichas: Ficha[] = [];
let textos: (Graphics & { text: string })[] = [];
const seVen = (): Ficha[] => fichas.filter(({ c }) => !c.destroyed && c.visible && c.parent);
const NOMBRES = Array.from({ length: 24 }, (_, i) => `${["Ana", "Beto", "Carla", "Dario", "Elena", "Franco", "Gina", "Hugo"][i % 8]} ${["Rojas", "Mamani", "Choque"][Math.floor(i / 8)]}`);

async function abrir(ancho: number, alto: number, personas = NOMBRES, ronda = "ab".repeat(32)): Promise<void> {
  fichas = [];
  let semilla = 7;
  const u = Math.min(ancho, alto) < 500 ? 0.65 : 1;
  textos = [];
  const texto = (): Graphics => {
    const g = Object.assign(new Graphics().rect(-40, -12, 80, 25).fill(0), { text: "", style: { fontSize: 20, fill: 0 }, anchor: { set: nada, x: 0, y: 0 } });
    textos.push(g);
    return g;
  };
  // Mide como la del estadio: la letra, y el lugar de la cara si la lleva.
  const chip = (dice: string, escala = 1, de = dice, _textura: unknown = null, cara = true): Container => {
    const k = 1.6 * u * escala, c = new Container();
    c.addChild(new Graphics().rect(0, 0, (7 * dice.length + (cara ? 32 : 14)) * k, 25 * k).fill(0));
    c.pivot.set(0, 11 * k);
    fichas.push({ c, dice, de, cara });
    return c;
  };
  const cam = { zoom: 1, x: 0, y: 0, noBlur: nada, tension: nada, cut: nada, lookAt: nada, update: nada, apply: nada, proteger: nada, golpe: () => 0, punch() { return this; }, shake() { return this; }, toScreen: (x: number, y: number) => ({ x, y }) };
  casa.estadio = {
    rng: () => (semilla = (semilla * 16807) % 2147483647) / 2147483647, cam, scene: new Container(), bg: new Container(), hud: new Container(), dark: true, view: document.createElement("canvas"),
    sw: () => ancho, sh: () => alto, u: () => u, top: () => 0, bottom: () => 50, portrait: () => alto > ancho, placaBajo: () => 80, cartelBajo: () => null, piso: () => alto - 60, deQuienesGanan: new Container(),
    text: texto, chip, color: () => 0xe93d9c, ellipse: nada, batch: () => [], tags: nada, avisa: nada, clear: 0, despejarGanador: nada,
    mark: nada, say: nada, crown: () => ({ at: nada, enfocar: nada }), onResize: nada, onCleanup: nada, cleanup: nada, decisivoEn: nada,
    palabra: { decir: nada, cuadro: nada, viva: () => false, caja: () => null }, breath: nada, ganadorEn: nada, run: (f: Tic) => void (casa.tic = f),
  };
  await sapoPixi(personas, [1], { round: 1, randomness: ronda, signature: "" } as Beacon, nada);
}
beforeEach(() => vi.clearAllMocks());

describe("la lista del principio del sapo en un celular", () => {
  it("cada nombre va con la inicial y con la cara de color de su persona, para buscarse", async () => {
    await abrir(390, 844);
    casa.tic(1, 0);
    const van = seVen();
    expect(van.map((f) => f.de).sort()).toEqual([...NOMBRES].sort());
    for (const f of van) {
      expect(f.cara, f.de).toBe(true);
      expect(f.dice, f.de).toBe(f.de.replace(/ (.).*$/, " $1."));
    }
  });

  it("al sentarse en la mesa el nombre se queda sin la cara, que ya la lleva su ranita, y nunca hay dos de la misma persona", async () => {
    await abrir(390, 844);
    let sentados = 0;
    for (let t = 0; t < 9; t += 0.1) {
      casa.tic(0.1, 0);
      const van = seVen();
      expect(new Set(van.map((f) => f.de)).size, `a los ${t.toFixed(1)} s`).toBe(van.length);
      sentados = Math.max(sentados, van.filter((f) => !f.cara).length);
    }
    expect(sentados).toBeGreaterThanOrEqual(8);
  });

  it("en una pantalla ancha sigue como siempre: el nombre entero con su cara", async () => {
    await abrir(1366, 768);
    casa.tic(1, 0);
    const van = seVen();
    expect(van).toHaveLength(24);
    for (const f of van) expect([f.cara, f.dice], f.de).toEqual([true, f.de]);
  });
});

describe("«¡Casi!» en la mesa del sapo", () => {
  it("cuando la argolla baila en el agujero del fondo, al medio, el nombre que va sobre esa ranita se sigue leyendo", async () => {
    let miradas = 0;
    for (let r = 1; r <= 24 && miradas < 5; r++) {
      await abrir(390, 844, NOMBRES.slice(0, 12), (r * 11).toString(16).padStart(2, "0").repeat(32));
      for (let t = 0; t < 26; t += 0.1) {
        casa.tic(0.1, 0);
        const casi = textos.find((x) => /casi|close|almost/i.test(x.text) && x.parent && x.parent.alpha > 0.5)?.parent;
        if (!casi) continue;
        const c = casi.getBounds(), medio = c.x + c.width / 2;
        for (const { c: ficha, dice } of seVen()) {
          const f = ficha.getBounds();
          // El que va sobre su cabeza está centrado con ella; los demás van a un costado.
          if (Math.abs(f.x + f.width / 2 - medio) > 3 || ficha.alpha < 0.5) continue;
          miradas++;
          expect(Math.min(c.y + c.height, f.y + f.height) - Math.max(c.y, f.y), `ronda ${r}, a los ${t.toFixed(1)} s, ${dice}`).toBeLessThanOrEqual(0);
        }
      }
    }
    expect(miradas).toBeGreaterThanOrEqual(5);
  });
});
