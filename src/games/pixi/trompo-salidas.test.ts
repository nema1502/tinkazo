// @vitest-environment jsdom
import { Container, Graphics } from "pixi.js";
import { describe, expect, it, vi } from "vitest";
import type { Beacon } from "../../state";
import type { EntradaTrompo } from "../tres/trompo-3d";
import type { Caja } from "./encuadre";
import type { CuadroDeSalidas } from "./salida-vista";
import { momentoDe } from "./salida";
import { trompoPixi } from "./trompo";
import { losQueLlegan } from "./trompo-historia";

/** El trompo entero, con su física y sin pantalla: cuántos nombres grandes hay a la vez, y qué pasa mientras tanto con los demás. */
const casa = vi.hoisted(() => {
  HTMLCanvasElement.prototype.getContext = (() => null) as never;
  return { estadio: {} as Record<string, unknown>, pide: null as CuadroDeSalidas | null };
});
vi.mock("./stage", () => ({
  mountPixi: async () => casa.estadio, medidasContador: () => ({ fuente: 20, alto: 30, aire: 20 }), contorno: () => ({}), hash: (i: number, k: number) => Math.abs(Math.sin(i * 12.9898 + k * 78.233) * 43758.5453) % 1,
  CREAM: 0xfff6d8, INK: 0x221a33, MONO: "monospace", YELLOW: 0xffc629,
}));
vi.mock("../../state", async (original) => ({ ...await original<typeof import("../../state")>(), paceFactor: () => 1, setGameLength: vi.fn() }));
vi.mock("../../sound", async (original) => ({ ...await original<typeof import("../../sound")>(), beep: vi.fn(), beepFor: vi.fn(), fanfare: vi.fn(), hum: vi.fn(), wind: vi.fn(), note: (g: number) => g }));
vi.mock("./nino", () => ({ exponerNino: vi.fn() }));
const conLuz = (c: CuadroDeSalidas): number[] => c.salen.filter((s) => c.conFicha.has(s.quien) && momentoDe(c.t - s.at, s).luz > 0).map((s) => s.quien);
/** Las fichas grandes van en una esquina: ningún nombre queda debajo. */
vi.mock("./salida-vista", () => ({
  crearSalidas: () => ({
    cuadro(c: CuadroDeSalidas) {
      casa.pide = c;
      return new Map<number, Caja>(conLuz(c).map((i) => [i, { x: 1340, y: 5, w: 20, h: 8 }]));
    },
  }),
}));

interface Vista { pide: CuadroDeSalidas; nombres: Map<string, number>; entrada: EntradaTrompo }
async function jugar(n: number, ganan: readonly number[], azarDe: number, parada: boolean, mirar: (v: Vista) => void): Promise<void> {
  const chips: { nombre: string; chip: Graphics }[] = [], nada = (): void => undefined;
  let semilla = azarDe, tic: (dt: number, ahora: number) => void = nada, termino = false, entrada: EntradaTrompo | null = null;
  const texto = (): Graphics => Object.assign(new Graphics().rect(0, 0, 80, 25).fill(0), { text: "", style: { fontSize: 20, fill: 0 }, anchor: { set: nada, x: 0, y: 0 } }) as never;
  const cam = { zoom: 1, cut: nada, lookAt: nada, update: nada, apply: nada, proteger: nada, golpe: () => 0, punch() { return this; }, shake() { return this; }, toScreen: (x: number, y: number) => ({ x, y }) };
  casa.pide = null;
  casa.estadio = {
    rng: () => (semilla = (semilla * 16807) % 2147483647) / 2147483647, cam, scene: new Container(), bg: new Container(), hud: new Container(), tags: nada, batch: () => [], dark: true, view: document.createElement("canvas"),
    sw: () => (parada ? 390 : 1366), sh: () => (parada ? 844 : 768), u: () => 1, top: () => 0, bottom: () => 50, portrait: () => parada, placaBajo: () => 80, cartelBajo: () => null, piso: () => 700, deQuienesGanan: new Container(),
    text: texto, chip: (nombre: string) => { const chip = texto(); chips.push({ nombre, chip }); return chip; }, color: () => 0xe93d9c,
    mark: nada, say: nada, crown: () => ({ at: nada, enfocar: nada }), onResize: nada, onCleanup: nada, cleanup: () => void (termino = true), decisivoEn: nada,
    palabra: { decir: nada, cuadro: nada, viva: () => false, caja: () => null }, breath: nada, ganadorEn: nada, run: (f: typeof tic) => void (tic = f),
  };
  const vista = { frame: (e: EntradaTrompo) => void (entrada = e), destruir: nada, pantallaDe: (i: number) => (i < 0 ? { x: 60 + 90 * (-1 - i), y: 640, alto: 20 } : { x: 100 + 100 * i, y: 300, alto: 40 }) };
  await trompoPixi(Array.from({ length: n }, (_, i) => `P${i}`), ganan, { round: 1, randomness: "ab".repeat(32), signature: "" } as Beacon, nada, () => vista);
  for (let i = 1; i <= 4000 && !termino; i++) {
    tic(1 / 60, (i * 1000) / 60);
    if (casa.pide && entrada) mirar({ pide: casa.pide, entrada, nombres: new Map(chips.filter((c) => c.chip.visible && c.chip.parent).map((c) => [c.nombre, c.chip.alpha])) });
  }
  expect(termino).toBe(true);
}

describe("las salidas del trompo", () => {
  it("nunca hay más nombres grandes que los que entran: tres a lo ancho y dos en un celular", async () => {
    for (const semilla of [7, 99, 4242]) for (const parada of [false, true]) {
      let mas = 0;
      await jugar(40, [3], semilla, parada, ({ pide }) => { mas = Math.max(mas, conLuz(pide).length); });
      expect(mas, `${semilla} ${parada}`).toBeGreaterThan(0);
      expect(mas, `${semilla} ${parada}`).toBeLessThanOrEqual(parada ? 2 : 3);
    }
  });

  it("mientras a alguien le toca, los nombres de quienes bailan se siguen leyendo", async () => {
    let cuadros = 0, menos = 1;
    await jugar(10, [3], 7, false, ({ pide, nombres, entrada }) => {
      const luz = conLuz(pide);
      if (!luz.length) return;
      const siguen = entrada.trompos.filter((x) => !x.sale && !luz.includes(x.id) && nombres.has(`P${x.id}`));
      if (siguen.length) cuadros++;
      for (const x of siguen) menos = Math.min(menos, nombres.get(`P${x.id}`) ?? 0);
    });
    expect(cuadros).toBeGreaterThan(40);
    expect(menos).toBeGreaterThanOrEqual(0.6);
  });

  it("al 3D le llega quién tiene premio, así nadie que gana pone cara de perder", async () => {
    let premios: number[] = [];
    await jugar(10, [3, 6], 7, false, ({ entrada }) => { premios = entrada.trompos.filter((x) => x.premio).map((x) => x.id); });
    expect(premios).toEqual([3, 6]);
  });

  it("si alguien con premio sale antes del final, todas las salidas se ven igual: ninguna dice quién ganó hasta el cartel", async () => {
    const n = 70, ganan = Array.from({ length: 55 }, (_, i) => i), igual = new Set<string>();
    let conPremio = 0, fin: number[] = [];
    expect(losQueLlegan(ganan, n).length).toBeLessThan(ganan.length);
    await jugar(n, ganan, 7, false, ({ pide, entrada }) => {
      if (entrada.golpe < 0) {
        const fuera = entrada.trompos.filter((x) => x.sale && entrada.cabecean < 0);
        for (const x of fuera) igual.add(`premio ${x.premio}`);
        for (const s of pide.salen) if (!s.casi && !s.callada) {
          if (ganan.includes(s.quien)) conPremio++;
          const m = momentoDe(2, s);
          igual.add(`farol ${m.farol} ${m.estalla}`);
        }
      } else fin = pide.salen.filter((s) => momentoDe(pide.t - s.at, s).farol > 0.9).map((s) => s.quien);
    });
    expect(conPremio).toBeGreaterThan(0);
    expect([...igual].sort()).toEqual(["farol 0 -1", "premio true"]);
    // Con el cartel, el farolito de quienes no ganaron. De todas esas personas y de nadie más.
    expect(fin.sort((a, b) => a - b)).toEqual(Array.from({ length: n - ganan.length }, (_, i) => ganan.length + i));
  });
});
