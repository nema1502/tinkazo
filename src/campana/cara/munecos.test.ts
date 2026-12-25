// @vitest-environment jsdom
/** Los muñecos de quien participa: la figura dibujada va solo donde no hay WebGL, y si algo falla queda la silueta. */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { clave, type Clave } from "../../personajes/clave";

let placa = true, seDejo = false, contesta: (claves: readonly (Clave | null)[], op: Record<string, unknown>) => (HTMLCanvasElement | null)[];
const pedidos: { claves: readonly (Clave | null)[]; op: Record<string, unknown> }[] = [];
vi.mock("../../games/webgl", () => ({ hasWebGL: () => placa }));
vi.mock("../../personajes/retrato", () => ({
  cuandoSePuede: () => undefined,
  retratoListo: () => null,
  seDejaron: () => seDejo,
  pedirRetratos: async (claves: readonly (Clave | null)[], op: Record<string, unknown> = {}) => {
    pedidos.push({ claves, op });
    return contesta(claves, op);
  },
}));
HTMLCanvasElement.prototype.getContext = (() => ({ drawImage() {} })) as never;
HTMLCanvasElement.prototype.toDataURL = () => "data:image/webp;base64,AAAA";
// Sin nada que comprimir, contesta que no pudo.
HTMLCanvasElement.prototype.toBlob = (listo) => listo(null);

const ANA = clave("Ana Vargas") as Clave, BETO = clave("Beto Rojas") as Clave;
const retrato = (): HTMLCanvasElement => document.createElement("canvas");
const lugar = (): HTMLElement => {
  const el = document.createElement("span");
  document.body.append(el);
  return el;
};
let m: typeof import("./munecos");

beforeEach(async () => {
  placa = true;
  seDejo = false;
  pedidos.length = 0;
  contesta = (claves) => claves.map(retrato);
  document.body.replaceChildren();
  vi.useFakeTimers();
  vi.resetModules();
  m = await import("./munecos");
  return () => vi.useRealTimers();
});

describe("la persona de cuerpo entero", () => {
  it("saluda con su ropa, y en dorado va solo quien ganó, que no espera turno", async () => {
    expect(await m.traerAQuien("Ana Vargas", "saluda", () => true)).toBe("data:image/webp;base64,AAAA");
    expect(await m.traerAQuien("Ana Vargas", "gana", () => true)).toBe("data:image/webp;base64,AAAA");
    expect(pedidos.map(({ claves, op }) => [claves, op.vista, op.pose, op.oro, op.ya])).toEqual([[[ANA], "entero", "saluda", false, false], [[ANA], "entero", "gana", true, true]]);
  });

  it("su imagen se comprime aparte: hacerlo en el acto frenaba el saludo en un celular lento", async () => {
    vi.useRealTimers();
    const enElActo = vi.spyOn(HTMLCanvasElement.prototype, "toDataURL"), aparte = vi.spyOn(HTMLCanvasElement.prototype, "toBlob").mockImplementation((listo) => void setTimeout(() => listo(new Blob(["hola"], { type: "image/webp" }))));
    expect(await m.traerAQuien("Ana Vargas", "saluda", () => true)).toBe(`data:image/webp;base64,${btoa("hola")}`);
    expect(aparte.mock.calls[0]?.slice(1)).toEqual(["image/webp", 0.92]);
    expect(enElActo).not.toHaveBeenCalled();
    for (const x of [enElActo, aparte]) x.mockRestore();
  });

  it("si no llega se insiste un rato, y la figura dibujada no aparece nunca", async () => {
    contesta = (claves) => claves.map(() => null);
    const espera = m.traerAQuien("Ana Vargas", "saluda", () => true);
    await vi.runAllTimersAsync();
    expect(await espera).toBeNull();
    expect(pedidos).toHaveLength(20);
  });

  it("si la pantalla cambió, se deja de pedir", async () => {
    contesta = (claves) => claves.map(() => null);
    let sigue = true;
    const espera = m.traerAQuien("Ana Vargas", "saluda", () => sigue);
    await vi.advanceTimersByTimeAsync(500);
    sigue = false;
    await vi.runAllTimersAsync();
    expect(await espera).toBeNull();
    expect(pedidos).toHaveLength(1);
  });

  it("en un aparato lento tampoco se la dibuja mientras escribe, y a quien ganó sí", async () => {
    seDejo = true;
    let escribe = true;
    m.prepararMunecos(() => escribe);
    const espera = m.traerAQuien("Ana Vargas", "saluda", () => true);
    await vi.advanceTimersByTimeAsync(5_000);
    expect(pedidos).toHaveLength(0);
    expect(await m.traerAQuien("Ana Vargas", "gana", () => true)).toBe("data:image/webp;base64,AAAA");
    escribe = false;
    await vi.runAllTimersAsync();
    expect(await espera).toBe("data:image/webp;base64,AAAA");
    expect(pedidos.map(({ op }) => op.pose)).toEqual(["gana", "saluda"]);
  });

  it("sin WebGL va la figura dibujada, después de mirar más de una vez", async () => {
    placa = false;
    const espera = m.traerAQuien("Ana Vargas", "saluda", () => true);
    await vi.runAllTimersAsync();
    expect(await espera).toMatch(/^data:image\/svg\+xml,/);
    expect(pedidos).toEqual([]);
    // Un no de un momento no cuenta.
    const otra = m.traerAQuien("Ana Vargas", "saluda", () => true);
    await vi.advanceTimersByTimeAsync(900);
    placa = true;
    await vi.runAllTimersAsync();
    expect(await otra).toBe("data:image/webp;base64,AAAA");
  });
});

describe("la lista", () => {
  it("quien está por verse pide su muñeco, y al alejarse vuelve la silueta", async () => {
    const ana = lugar(), beto = lugar();
    m.acercar(ana, ANA);
    m.acercar(beto, BETO);
    await vi.runAllTimersAsync();
    expect(ana.querySelectorAll("canvas")).toHaveLength(1);
    expect(beto.querySelectorAll("canvas")).toHaveLength(1);
    m.alejar(ana);
    expect(ana.querySelector("canvas")).toBeNull();
    expect(ana.querySelectorAll("svg path")).toHaveLength(1);
  });

  it("si el aparato es lento se hacen igual, de a menos: nadie queda dibujado", async () => {
    let veces = 0;
    contesta = (claves, op) => {
      // La primera pasada dice que va lento, y desde ahí van solo los que se piden ya.
      if (veces++ === 0) seDejo = true;
      return claves.map(() => (op.ya ? retrato() : null));
    };
    const cajas = [ANA, BETO, clave("Nora Paz") as Clave].map((k) => {
      const c = lugar();
      m.acercar(c, k);
      return c;
    });
    await vi.runAllTimersAsync();
    expect(cajas.map((c) => c.querySelectorAll("canvas").length)).toEqual([1, 1, 1]);
    expect(pedidos.slice(1).every((p) => p.claves.length <= 2 && p.op.ya === true)).toBe(true);
  });

  it("la figura dibujada va solo donde no hay WebGL", async () => {
    placa = false;
    const ana = lugar();
    m.acercar(ana, ANA);
    await vi.runAllTimersAsync();
    expect(ana.querySelectorAll("svg path").length).toBeGreaterThan(1);
    expect(pedidos).toEqual([]);
  });
});
