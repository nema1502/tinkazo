// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { clave } from "../../personajes/clave";

/** Los retratos que ya están hechos, y cuántas veces se pidió uno nuevo. */
const banco = vi.hoisted(() => ({ hechos: new Map<string, HTMLCanvasElement>(), pedidos: 0, preparan: [] as string[][] }));
vi.mock("../../personajes/retrato", async (de) => ({
  ...(await de<object>()),
  retratoNitido: (k: string | null) => (k === null ? null : (banco.hechos.get(k) ?? null)),
  copiaDelRetrato: (k: string | null) => {
    const r = banco.hechos.get(k ?? "");
    if (!r) return null;
    const c = document.createElement("canvas");
    c.getContext("2d")?.drawImage(r, 0, 0);
    return c;
  },
  retratoListo: (k: string | null) => (k === null ? null : (banco.hechos.get(k) ?? null)),
  pedirRetratos: () => void banco.pedidos++,
  prepararRetratosDe: (claves: string[]) => (banco.preparan.push(claves), () => true),
}));
/** Si el juego va en 3D en este aparato. */
const juego = vi.hoisted(() => ({ en3D: false }));
vi.mock("../../games/engine", async (de) => ({ ...(await de<object>()), usa3D: () => juego.en3D }));
vi.mock("../../personajes/lienzo", async (de) => {
  const m = await de<typeof import("../../personajes/lienzo")>();
  return { ...m, lienzoDeFigura: vi.fn(m.lienzoDeFigura) };
});
import { colorDePersona } from "../../personajes/color";
import { lienzoDeFigura } from "../../personajes/lienzo";
import { caraDelShow } from "../../games/cara";
import { pantallaDelShow } from "./enganche";
import { crearGentio, fondoDelRetrato } from "./gentio";
import { contornoDe, munecoEnSuColor, vanLosMunecos } from "./muneco";
import { montarElShow } from "./show";
import { bajarLoDeVarios } from "./varios";

await bajarLoDeVarios();

const ana = clave("Ana Quispe"), beto = clave("Beto Rojas"), nora = clave("Nora Flores");
const hecho = (k: string | null): HTMLCanvasElement => {
  const c = Object.assign(document.createElement("canvas"), { width: 128, height: 128 });
  banco.hechos.set(k as string, c);
  return c;
};
let pinta: Record<string, unknown> & { drawImage: ReturnType<typeof vi.fn>; fillStyle: string };

beforeEach(() => {
  banco.hechos.clear();
  banco.pedidos = 0;
  juego.en3D = false;
  pinta = { drawImage: vi.fn(), fillStyle: "", beginPath: vi.fn(), fill: vi.fn(), clip: vi.fn(), arc: vi.fn(), roundRect: vi.fn() };
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(pinta as never);
});
afterEach(() => vi.restoreAllMocks());

describe("los muñecos de un show", () => {
  it("van todos o ninguno: a nadie se lo reconoce por ser el único distinto", () => {
    hecho(ana);
    hecho(beto);
    expect(vanLosMunecos([ana, beto, nora])).toBe(false);
    hecho(nora);
    expect(vanLosMunecos([ana, beto, nora])).toBe(true);
    // Quien no tiene dibujo propio no frena a los demás, y sin nadie no hay nada que mostrar.
    expect(vanLosMunecos([ana, null])).toBe(true);
    expect(vanLosMunecos([null])).toBe(false);
    expect(vanLosMunecos([])).toBe(false);
  });

  it("no pide ninguno: al empezar un juego los cuadros son suyos", () => {
    vanLosMunecos([ana, beto]);
    expect(munecoEnSuColor(ana, 256)).toBeNull();
    expect(banco.pedidos).toBe(0);
  });
});

describe("el muñeco sobre su color", () => {
  it("lleva el mismo fondo que su figura, que nunca es el amarillo de quien ganó", () => {
    const suyo = hecho(ana), c = munecoEnSuColor(ana, 256);
    expect([c?.width, c?.height]).toEqual([256, 256]);
    expect(pinta.drawImage.mock.calls.map(([que]) => que)).toEqual([suyo]);
    expect(pinta.fillStyle).toBe(fondoDelRetrato(ana));
    expect(pinta.fillStyle).not.toBe("#ffc629");
  });

  it("puede ir en un lienzo ya hecho: la rueda usa uno solo para todos sus gajos", () => {
    hecho(ana);
    const uno = document.createElement("canvas");
    expect(munecoEnSuColor(ana, 256, uno)).toBe(uno);
  });
});

describe("sin su retrato, en un juego en 3D", () => {
  it("va el contorno de un muñeco en su color, nunca en el amarillo de quien ganó", () => {
    const c = contornoDe(ana, 76, false);
    expect([c?.width, c?.height]).toEqual([76, 76]);
    expect(pinta.fillStyle).toBe(colorDePersona(ana));
    expect(pinta.fillStyle).not.toBe("#ffc629");
    expect(pinta.clip).not.toHaveBeenCalled();
    // Donde el juego dibuja su cara, sobre su color en claro y en el lienzo que ya tiene.
    const uno = document.createElement("canvas");
    expect(contornoDe(ana, 256, true, uno)).toBe(uno);
    expect(uno.width).toBe(256);
    expect(pinta.clip).toHaveBeenCalledTimes(1);
  });
});

describe("en el show", () => {
  const NOMBRES = ["Ana Quispe", "Beto Rojas", "Nora Flores"];
  /** En una lista cada quien puede llevar otra clave que solo, para que dos no salgan iguales. */
  const [uno = null, dos = null, tres = null] = crearGentio(NOMBRES).todos.map((q) => q.clave);
  const empezar = (): void => pantallaDelShow()?.empieza({ nombres: NOMBRES, ganadores: [1], premio: "Termo", vistos: [], total: 1, turnos: false, stand: false });
  /** Los retratos que se copiaron para los nombres y para los gajos del juego. */
  const copiados = (): unknown[] => {
    pinta.drawImage.mockClear();
    for (const n of NOMBRES) for (const que of ["figura", "retrato"] as const) caraDelShow()?.[que](n, 76);
    return [...new Set(pinta.drawImage.mock.calls.map(([que]) => que).filter((c) => [...banco.hechos.values()].includes(c as HTMLCanvasElement)))];
  };

  beforeEach(() => {
    document.body.dataset.mundo = "1";
    for (const que of ["fillRect", "clearRect", "save", "restore", "translate", "scale", "moveTo", "lineTo", "closePath", "stroke", "rect", "putImageData"]) pinta[que] = vi.fn();
    montarElShow();
  });
  afterEach(() => pantallaDelShow()?.termina());

  it("al lado de cada nombre va el mismo muñeco que se ve jugando, si estaban todos", () => {
    const todos = [uno, dos, tres].map(hecho);
    empezar();
    expect(copiados()).toEqual(todos);
    expect(banco.pedidos).toBe(0);
  });

  it("si a uno le falta, van todos con su figura hasta el final: nadie cambia de cara a mitad del juego", () => {
    hecho(uno);
    hecho(dos);
    empezar();
    hecho(tres);
    expect(copiados()).toEqual([]);
  });

  it("y si el juego va en 3D, van todos con su contorno: ninguna figura de cuadritos al lado de un muñeco", () => {
    juego.en3D = true;
    hecho(uno);
    hecho(dos);
    empezar();
    vi.mocked(lienzoDeFigura).mockClear();
    expect(copiados()).toEqual([]);
    expect(lienzoDeFigura).not.toHaveBeenCalled();
    expect(pinta.arc).toHaveBeenCalledTimes(2 * NOMBRES.length);
    // En un juego sin 3D todos son figuras, y van las de siempre.
    juego.en3D = false;
    copiados();
    expect(lienzoDeFigura).toHaveBeenCalled();
  });

  it("cuando se sabe entre quiénes es, se preparan los de toda la lista en su orden, y por persona", () => {
    banco.preparan = [];
    expect(pantallaDelShow()?.gente(NOMBRES)()).toBe(true);
    expect(banco.preparan).toEqual([crearGentio(NOMBRES).todos.map((q) => q.clave)]);
  });
});
