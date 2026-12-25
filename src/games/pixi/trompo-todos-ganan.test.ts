// @vitest-environment jsdom
import { Container, Graphics, type Rectangle } from "pixi.js";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Beacon } from "../../state";
import type { EntradaTrompo } from "../tres/trompo-3d";
import { trompoPixi } from "./trompo";

/**
 * El trompo entero, con su física y sin pantalla, cuando ganan todas las personas que juegan: pasa con los premios que faltaban si quedan
 * tantas personas como premios, y con el mismo premio para todas. Nadie se cae: a quien gana no se lo ve perder antes del cartel.
 */

const casa = vi.hoisted(() => {
  HTMLCanvasElement.prototype.getContext = (() => null) as never;
  return { estadio: {} as Record<string, unknown>, dicho: [] as string[] };
});
vi.mock("./stage", () => ({
  mountPixi: async () => casa.estadio, medidasContador: () => ({ fuente: 20, alto: 30, aire: 20 }), contorno: () => ({}), hash: (i: number, k: number) => Math.abs(Math.sin(i * 12.9898 + k * 78.233) * 43758.5453) % 1,
  CREAM: 0xfff6d8, INK: 0x221a33, MONO: "monospace", YELLOW: 0xffc629,
}));
vi.mock("../../state", async (original) => ({ ...await original<typeof import("../../state")>(), paceFactor: () => 1, setGameLength: vi.fn() }));
vi.mock("../../sound", async (original) => ({ ...await original<typeof import("../../sound")>(), beep: vi.fn(), beepFor: vi.fn(), fanfare: vi.fn(), hum: vi.fn(), wind: vi.fn(), note: (g: number) => g }));
vi.mock("./nino", () => ({ exponerNino: vi.fn() }));

const NOMBRES = ["Ana", "Nora", "Beto", "Luz", "Sol", "Mar"];

interface Pantalla {
  /** Dónde ve la cámara el trompo de cada quien. Sin esto, en ningún lado. */
  donde?: (persona: number) => { x: number; y: number; alto: number };
  /** Lo que ocupa el relator. */
  abajo?: number;
  /** Lo que se ve después de cada cuadro: los nombres con su caja, la del contador y si ya se sabe quién gana. */
  mirar?: (nombres: { nombre: string; caja: Rectangle }[], contador: Rectangle | null, seSabe: boolean) => void;
}

/** Juega de punta a punta y devuelve a quiénes se les fue el trompo, y el cuadro del cartel. */
async function jugar(n: number, ganan: readonly number[], { donde, abajo = 50, mirar }: Pantalla = {}): Promise<{ salieron: Set<number>; cartel: EntradaTrompo }> {
  const chips: { nombre: string; chip: Graphics }[] = [], hud = new Container();
  casa.dicho.length = 0;
  let semilla = 7;
  const azar = (): number => (semilla = (semilla * 16807) % 2147483647) / 2147483647;
  const texto = (): Graphics => Object.assign(new Graphics().rect(0, 0, 80, 25).fill(0), { text: "", style: { fontSize: 20, fill: 0 }, anchor: { set: () => undefined, x: 0, y: 0 } }) as never;
  const cam = { zoom: 1, cut: vi.fn(), lookAt: vi.fn(), update: vi.fn(), apply: vi.fn(), proteger: vi.fn(), golpe: () => 0, punch() { return this; }, shake() { return this; }, toScreen: (x: number, y: number) => ({ x, y }) };
  let tic: (dt: number, ahora: number) => void = () => { throw new Error("el show no arrancó"); }, termino = false;
  casa.estadio = {
    rng: azar, cam, scene: new Container(), bg: new Container(), hud, tags: vi.fn(), batch: () => [], dark: true, view: document.createElement("canvas"),
    sw: () => 1366, sh: () => 768, u: () => 1, top: () => 0, bottom: () => abajo, portrait: () => false, placaBajo: () => 80, cartelBajo: () => null, piso: () => 700, deQuienesGanan: new Container(), text: texto, chip: (nombre: string) => { const chip = texto(); chips.push({ nombre, chip }); return chip; }, color: () => 0xe93d9c,
    mark: vi.fn(), say: (s: string) => void casa.dicho.push(s), crown: () => ({ at: vi.fn(), enfocar: vi.fn() }), onResize: vi.fn(), onCleanup: vi.fn(), cleanup: () => void (termino = true), decisivoEn: vi.fn(),
    palabra: { decir: vi.fn(), cuadro: vi.fn(), viva: () => false, caja: () => null }, breath: vi.fn(), ganadorEn: vi.fn(), run: (fn: typeof tic) => { tic = fn; },
  };
  const salieron = new Set<number>();
  let cartel: EntradaTrompo | undefined, seSabe = false;
  const vista = {
    frame(e: EntradaTrompo) {
      for (const x of e.trompos) if (x.sale) salieron.add(x.id);
      if (e.golpe >= 0) cartel ??= e;
      seSabe = e.suben.length > 0;
    },
    destruir: vi.fn(), pantallaDe: (i: number) => donde?.(i) ?? null,
  };
  await trompoPixi(Array.from({ length: n }, (_, i) => NOMBRES[i] ?? `Persona ${i + 1}`), ganan, { round: 1, randomness: "ab".repeat(32), signature: "" } as Beacon, vi.fn(), () => vista);
  for (let i = 1; i <= 4000 && !termino; i++) {
    tic(1 / 60, (i * 1000) / 60);
    if (!mirar || termino) continue;
    // El contador tiene dos partes, la cifra y la fila de marcas, y va corrido del borde: así no se lo confunde con la capa de los nombres cuando hay dos.
    const contador = hud.children.find((c) => c.children.length === 2 && c.x > 0 && c.visible);
    mirar(chips.filter((c) => c.chip.visible && c.chip.parent).map((c) => ({ nombre: c.nombre, caja: c.chip.getBounds().rectangle })), contador?.getBounds().rectangle ?? null, seSabe);
  }
  expect(termino).toBe(true);
  return { salieron, cartel: cartel as EntradaTrompo };
}

describe("el trompo cuando ganan todas las personas que juegan", () => {
  beforeEach(() => void vi.clearAllMocks());

  it.each([[2, [1, 0]], [3, [2, 0, 1]], [6, [4, 1, 5, 0, 3, 2]]] as const)("con %i, nadie se cae y suben todos los trompos", async (n, ganan) => {
    const { salieron, cartel } = await jugar(n, ganan);
    expect([...salieron]).toEqual([]);
    expect([...cartel.finalistas].sort()).toEqual([...ganan].sort());
    expect(cartel.suben.map((x) => x.id)).toEqual([...ganan]);
    for (const x of cartel.suben) expect(x.hace).toBeGreaterThan(0);
    // Cabecean todos antes de que se sepa, como siempre.
    expect(casa.dicho.join(" ")).toMatch(/Cabecean|wobbling/);
  });

  it("con una persona de más, esa sola vuelve a su mano en el final, como antes", async () => {
    const { salieron, cartel } = await jugar(4, [2, 0, 3]);
    expect([...salieron]).toEqual([1]);
    expect(cartel.suben.map((x) => x.id)).toEqual([2, 0, 3]);
  });

  it("con un solo premio se van todos menos quien gana", async () => {
    const { salieron } = await jugar(5, [3]);
    expect([...salieron].sort()).toEqual([0, 1, 2, 4]);
  });
});

describe("el contador del trompo", () => {
  it("con 24 personas, su fila de marcas queda en la esquina y no llega a media pantalla", async () => {
    let ancho = 0;
    await jugar(24, [3], { mirar: (_nombres, contador) => void (ancho = Math.max(ancho, contador?.width ?? 0)) });
    expect(ancho).toBeGreaterThan(1366 * 0.15);
    expect(ancho).toBeLessThan(1366 * 0.28);
  });
});

describe("los nombres del trompo", () => {
  it("en la toma final no queda el de nadie que perdió: hasta ahí se ve quién sale", async () => {
    const antes = new Set<string>(), final = new Set<string>();
    await jugar(5, [3], { donde: (i) => ({ x: 200 + 240 * i, y: 300, alto: 60 }), mirar: (nombres, _, seSabe) => nombres.forEach((x) => (seSabe ? final : antes).add(x.nombre)) });
    expect([...antes].sort()).toEqual(["Ana", "Beto", "Luz", "Nora", "Sol"]);
    expect([...final].filter((x) => x !== "Luz")).toEqual([]);
  });

  it("si para un nombre no hay lugar sin tapar el contador, ese nombre no se ve", async () => {
    // Los trompos en la esquina del contador y el relator hasta arriba: todos los lugares caen encima de él.
    let cuadros = 0;
    const tapan = new Set<string>();
    await jugar(5, [3], {
      donde: () => ({ x: 60, y: 5, alto: 20 }), abajo: 740,
      mirar(nombres, contador) {
        if (!contador) return;
        cuadros++;
        for (const { nombre, caja: a } of nombres) {
          const pisa = Math.max(0, Math.min(a.right, contador.right) - Math.max(a.left, contador.left)) * Math.max(0, Math.min(a.bottom, contador.bottom) - Math.max(a.top, contador.top));
          if (pisa > 0.05 * a.width * a.height) tapan.add(nombre);
        }
      },
    });
    expect(cuadros).toBeGreaterThan(100);
    expect([...tapan]).toEqual([]);
  });
});
