// @vitest-environment node
import { afterEach, describe, expect, it, vi } from "vitest";
import { elegirMuneco, traerLasDe } from "../games/tres/gente/a-medida";
import { crearGente, posar, type Gente } from "../games/tres/gente/gente";
import { postura, sinPestanear } from "../games/tres/gente/poses";
import { crearRegalo } from "../games/tres/gente/utileria";
import { clave, claveSola, VESTIDOR } from "../personajes/clave";
import { CATALOGO, enchufe, escribir, NADA } from "./codigo";
import { EN_LA_FOTO, marcoDe } from "./escena";
import { fotoSinPlaca } from "./sin-placa";

const LADO = 64, vivos: Gente[] = [];
afterEach(() => { for (const g of vivos.splice(0)) g.destruir(); });
const foto = (nombre: string, giro = 0.2): Uint8ClampedArray => {
  const g = crearGente([clave(nombre)!], { distancia: "lejos" });
  vivos.push(g);
  g.poner(0, 0, 0, 0, giro);
  posar(g, "quieto", 0.7);
  g.fin();
  return fotoSinPlaca(g, marcoDe([70, -3, 40], 1), LADO, LADO);
};
const cubre = (f: Uint8ClampedArray): number => f.filter((_, i) => i % 4 === 3 && f[i]! > 0).length / LADO ** 2;

describe("la foto del muñeco sin el 3D", () => {
  it("sale la persona entera, con color, y siempre la misma", () => {
    const f = foto("Beto Rojas");
    expect(cubre(f)).toBeGreaterThan(0.12);
    expect(cubre(f)).toBeLessThan(0.6);
    // Hay alguien en el medio, y no hay nadie en las esquinas.
    expect(f[4 * (32 * LADO + 32) + 3]).toBe(255);
    for (const px of [0, LADO - 1, LADO * (LADO - 1), LADO * LADO - 1]) expect(f[4 * px + 3]).toBe(0);
    const tonos = new Set<string>();
    for (let i = 0; i < f.length; i += 4) if (f[i + 3]) tonos.add(`${f[i]! >> 5} ${f[i + 1]! >> 5} ${f[i + 2]! >> 5}`);
    expect(tonos.size).toBeGreaterThan(12);
    expect(foto("Beto Rojas")).toEqual(f);
  });

  it("de espaldas y con otro nombre es otra foto", () => {
    expect(foto("Beto Rojas", 3)).not.toEqual(foto("Beto Rojas"));
    expect(foto("Nora Paz")).not.toEqual(foto("Beto Rojas"));
  });
});

describe("una foto que queda para siempre", () => {
  it("quien justo pestañea sale con los ojos abiertos", () => {
    const pestanea = postura("quieto", 0.7, Array.from({ length: 1000 }, (_, i) => i / 1000).find((s) => postura("quieto", 0.7, s).ojos === 1)!);
    expect(pestanea.ojos).toBe(1);
    sinPestanear(pestanea);
    expect(pestanea.ojos).toBe(0);
  });

  it("los festejos se distinguen de un vistazo, uno del otro", () => {
    const L = 88, foto = (festejo: string): Uint8ClampedArray => {
      const g = crearGente([clave("Beto Rojas")!], { distancia: "lejos" }), arregla = EN_LA_FOTO[festejo];
      vivos.push(g);
      g.poner(0, 0, 0, 0, 0.2);
      posar(g, "gana", 0.7, 0, { lado: 1, ...(arregla ? { arregla } : {}) });
      g.fin();
      return fotoSinPlaca(g, marcoDe([78, -4, 78], 1), L, L);
    };
    const van = CATALOGO.festejo.map((f) => [f, foto(f)] as const);
    for (const [a, x] of van) for (const [b, y] of van) if (a < b) {
      // Qué parte de lo que ocupa cambia de lugar: antes era menos de una décima.
      let cambia = 0, ocupa = 0;
      for (let i = 3; i < x.length; i += 4) { ocupa += +(x[i]! > 0 || y[i]! > 0); cambia += +(x[i]! > 0 !== y[i]! > 0); }
      expect(cambia / ocupa, `${a} y ${b}`).toBeGreaterThan(0.15);
    }
  });
});

describe("lo que lleva en las manos, sin el 3D", () => {
  it("quien gana sale con su premio en alto, con su color y en su lugar", () => {
    const g = crearGente([clave("Beto Rojas")!], { distancia: "lejos" }), regalo = crearRegalo(6.4, 8.4), celeste = (f: Uint8ClampedArray): number[] => Array.from({ length: LADO * LADO }, (_, px) => px).filter((px) => f[4 * px + 3]! && f[4 * px + 1]! > 150 && f[4 * px + 1]! > f[4 * px]! + 60);
    vivos.push(g);
    g.poner(0, 0, 0, 0, 0);
    posar(g, "gana", 0.7, 0, { lado: 1 });
    g.fin();
    const saca = (): Uint8ClampedArray => fotoSinPlaca(g, marcoDe([78, -4, 78], 1), LADO, LADO), sin = saca();
    g.sostener(0, regalo.malla, "manos");
    posar(g, "gana", 0.7, 0, { lado: 1 });
    g.fin();
    const con = saca(), cinta = celeste(con).filter((px) => !celeste(sin).includes(px));
    expect(cinta.length).toBeGreaterThan(5);
    // Va en alto: en la mitad de arriba de la foto.
    for (const px of cinta) expect(Math.floor(px / LADO)).toBeLessThan(LADO / 2);
    expect(saca()).toEqual(con);
    regalo.destruir();
  });
});

describe("el logo de Stellar en la foto sin el 3D", () => {
  it("sale en el pecho, del derecho, con su blanco y su negro, y de espaldas no se ve", async () => {
    // Un dibujo de mentira de 640 por 256: negro, con la mitad izquierda blanca, para saber de qué lado cae cada punto.
    const W = 640, H = 256, puntos = new Uint8ClampedArray(W * H * 4).map((_, i) => (i % 4 === 3 ? 255 : (i >> 2) % W < W / 2 ? 255 : 17));
    vi.stubGlobal("Image", class { src = ""; decode = async (): Promise<void> => undefined; });
    vi.stubGlobal("document", { createElement: () => ({ getContext: () => ({ fillRect: () => undefined, drawImage: () => undefined, getImageData: () => ({ data: puntos }) }) }) });
    const sola = claveSola("Beto Rojas")!, n = (c: "ropa" | "gorro" | "colorRopa", id: string): number => CATALOGO[c].indexOf(id) + 1;
    try {
      Object.assign(VESTIDOR, enchufe(sola, escribir({ ...NADA, ropa: n("ropa", "remera stellar"), gorro: 1 })));
      expect(await traerLasDe([elegirMuneco(clave("Beto Rojas")!)])).toBe(true);
      const grises = (giro: number): [claros: number, oscuros: number, oscurosALaIzquierda: number] => {
        const f = foto("Beto Rojas", giro), van: [number, number, number] = [0, 0, 0], claro = (x: number, y: number): boolean => f[4 * (y * LADO + x)]! > 190 && Math.abs(f[4 * (y * LADO + x)]! - f[4 * (y * LADO + x) + 2]!) < 40;
        // El pecho: del cuello a la cintura, en el medio de la foto.
        for (let y = 36; y < 46; y++) for (let x = 26; x < 38; x++) if (claro(x, y)) { van[0]++; if (x < 32) van[2]++; } else van[1]++;
        return van;
      };
      const [claros, , aLaIzquierda] = grises(0);
      expect(claros).toBeGreaterThan(3);
      expect(aLaIzquierda / claros).toBeGreaterThan(0.8);
      expect(grises(Math.PI)[0]).toBeLessThan(claros / 2);
    } finally {
      vi.unstubAllGlobals();
      Object.assign(VESTIDOR, { viste: (x: unknown) => x, lista: undefined });
    }
  });
});

describe("el marco", () => {
  it("en un lienzo angosto se aleja y nada queda cortado de los costados", () => {
    expect(marcoDe([70, -3, 40], 2)).toEqual({ izquierda: -70, abajo: -3, ancho: 140, alto: 70 });
    const m = marcoDe([46, 17, 50], 0.5);
    expect([m.ancho, m.alto]).toEqual([50, 100]);
  });
});
