import { describe, expect, it } from "vitest";
import { comoLoVe, contraste, distancia, luz, numero } from "../ayuda-de-pruebas-color";
import { clave, type Clave } from "./clave";
import { colorDePersona, COLORES } from "./color";
import { elegir, grilla, PIEZAS, type Eleccion, type Nivel } from "./figuras";
import { clavesDeLista } from "./lista";
import { paleta, paletaDeCuerpoEntero, TINTA } from "./paleta";
import { LINEA, TONOS, TONOS_GANA } from "./tonos";
import { dibujar, SOMBRA } from "./trazos";

const NIVELES: readonly Nivel[] = ["chico", "grande"];
const de = (nombre: string): Clave => clave(nombre) as Clave;
const GENTE = Array.from({ length: 1_500 }, (_, i) => de(`Persona ${i}`));
const suya = (k: Clave, gana = false): number[] => paleta(k, elegir(k), gana).map(numero);

describe("la paleta de una persona", () => {
  it("es la misma para el mismo nombre, y en cualquier lista su color no cambia", () => {
    expect(suya(de("MARÍA  Peña"))).toEqual(suya(de("maria pena")));
    for (const k of clavesDeLista(Array.from({ length: 8 }, () => "Ana Quispe")) as Clave[]) {
      expect(colorDePersona(k)).toBe(colorDePersona(de("Ana Quispe")));
      expect(paleta(k, { tonoPelo: "claro", tonoCuerpo: "claro", detalle: "nada" })).toEqual(paleta(de("Ana Quispe"), { tonoPelo: "claro", tonoCuerpo: "claro", detalle: "nada" }));
    }
  });

  it("la piel es una sola para todos", () => {
    expect(new Set(GENTE.map((k) => `${suya(k)[TINTA.piel]} ${suya(k)[TINTA.pielSombra]}`)).size).toBe(1);
  });

  it("la ropa y el gorro son de su color, y los otros dos nunca lo repiten", () => {
    for (const k of GENTE) {
      const p = suya(k), oscura = paleta(k, { tonoPelo: "oscuro", tonoCuerpo: "oscuro", detalle: "nada" });
      expect(oscura[TINTA.ropa]).toBe(colorDePersona(k));
      expect(oscura[TINTA.gorro]).toBe(colorDePersona(k));
      expect(new Set([p[TINTA.ropa], p[TINTA.ropa2], p[TINTA.ropa3]]).size).toBe(3);
      expect(p[TINTA.gorro]).not.toBe(p[TINTA.gorro2]);
    }
    expect(new Set(GENTE.map((k) => suya(k)[TINTA.ropa])).size).toBe(2 * COLORES.length);
  });

  it("la piel, también en sombra, no se confunde con la ropa que toca, ni la ropa con su dibujo", () => {
    const pares = new Map<string, number>();
    for (const k of GENTE) {
      const p = suya(k), mide = (a: keyof typeof TINTA, b: keyof typeof TINTA): void => { pares.set(`${a} y ${b}: ${[a, b].map((t) => `#${p[TINTA[t]]?.toString(16)}`).join(" y ")}`, distancia(p[TINTA[a]] as number, p[TINTA[b]] as number)); };
      for (const tela of ["ropa", "ropa2", "gorro", "gorro2"] as const) for (const piel of ["piel", "pielSombra"] as const) mide(piel, tela);
      mide("ropa", "ropa2");
      mide("gorro", "gorro2");
    }
    // Desde 10 se nota de un vistazo. Lo que más se acerca es la piel en sombra con el naranja claro.
    for (const [cuales, cuanto] of pares) expect(cuanto, cuales).toBeGreaterThan(10);
  });

  it("nadie lleva nada que se confunda con el dorado de quien ganó", () => {
    const usados = new Set(GENTE.flatMap((k) => [...suya(k), ...paletaDeCuerpoEntero(k).map(numero)])), telas = new Set(GENTE.flatMap((k) => [suya(k)[TINTA.ropa], suya(k)[TINTA.gorro]] as number[]));
    // La ropa dorada, y el amarillo de la marca. Los umbrales son lo medido: la piel queda a 19,7 y la tela que más se acerca, a 28,9.
    for (const oro of [suya(GENTE[0] as Clave, true)[TINTA.ropa] as number, 0xffd24d]) {
      for (const c of usados) expect(distancia(c, oro), `#${c.toString(16)}`).toBeGreaterThan(19);
      for (const c of telas) expect(distancia(c, oro), `#${c.toString(16)}`).toBeGreaterThan(28);
    }
  });

  it("para quien no distingue el rojo del verde, la ropa de nadie se confunde con la de quien ganó", () => {
    const oro = suya(GENTE[0] as Clave, true)[TINTA.ropa] as number, telas = new Set(GENTE.flatMap((k) => [suya(k)[TINTA.ropa], suya(k)[TINTA.gorro]] as number[]));
    // Desde 10 se nota de un vistazo. Lo que más se acerca es el naranja: 11,6 sin los conos del verde y 17,9 sin los del rojo.
    for (const quien of ["protan", "deutan"] as const) for (const c of telas) expect(distancia(comoLoVe(quien, c), comoLoVe(quien, oro)), `${quien} #${c.toString(16)}`).toBeGreaterThan(11);
    // Y los simulados son de verdad otros colores: el rojo y el verde de siempre quedan mucho más cerca que a simple vista.
    expect(distancia(comoLoVe("deutan", 0xd04030), comoLoVe("deutan", 0x608020))).toBeLessThan(distancia(0xd04030, 0x608020) / 2);
  });

  it("quien ganó va todo en dorado, con los mismos ojos y la misma boca", () => {
    for (const k of GENTE.slice(0, 200)) {
      const p = suya(k), oro = suya(k, true);
      expect(oro).toHaveLength(p.length);
      for (const [que, i] of Object.entries(TINTA)) if (i < p.length) (["tinta", "blanco", "lengua", "destello"].includes(que) ? expect(oro[i], que) : expect(oro[i], que).not).toBe(p[i]);
    }
    expect(new Set(GENTE.map((k) => suya(k, true).slice(0, TINTA.blanco).join())).size).toBe(1);
  });

  it("el dorado no es una mancha lisa: lo que se toca va en dos tonos que se distinguen", () => {
    const oro = suya(GENTE[0] as Clave, true);
    for (const [a, b] of [
      ["piel", "ropa"], ["piel", "gorro"], ["piel", "pelo"], ["piel", "pielSombra"], ["piel", "ropa2"], ["piel", "gorro2"], ["pelo", "peloSombra"], ["pelo", "peloClaro"],
      ["pelo", "ropa"], ["pelo", "ropaSombra"], ["pelo", "gorro"], ["pelo", "gorro2"], ["ropa", "ropaSombra"], ["ropa", "ropa2"], ["ropa2", "ropa3"], ["gorro", "gorro2"], ["cosa", "cosa2"],
    ] as const) expect(contraste(oro[TINTA[a]] as number, oro[TINTA[b]] as number), `${a} y ${b}`).toBeGreaterThanOrEqual(1.3);
  });

  it("lo que se ve de cuerpo entero sigue en el lugar que le toca, y el pantalón no repite la tela", () => {
    for (const k of GENTE) {
      expect(suya(k)).toHaveLength(TINTA.rubor);
      expect(paletaDeCuerpoEntero(k)).toHaveLength(Object.keys(TINTA).length - TINTA.rubor);
      expect(distancia(numero(paletaDeCuerpoEntero(k)[TINTA.pantalon - TINTA.rubor]), numero(colorDePersona(k)))).toBeGreaterThan(15);
    }
  });
});

describe("se lee bien", () => {
  it("la cara se lee: las líneas contrastan con la piel, y también en dorado", () => {
    const k = GENTE[0] as Clave, linea = numero(LINEA);
    for (const tema of ["oscuro", "claro"] as const) {
      expect(contraste(suya(k)[TINTA.piel] as number, linea)).toBeGreaterThanOrEqual(7);
      expect(contraste(suya(k)[TINTA.pielSombra] as number, linea)).toBeGreaterThanOrEqual(4.5);
      for (const t of [TINTA.piel, TINTA.pielSombra, TINTA.ropa]) expect(contraste(suya(k, true)[t] as number, linea)).toBeGreaterThanOrEqual(7);
      expect(contraste(suya(k, true)[TINTA.pelo] as number, linea)).toBeGreaterThanOrEqual(4.5);
      expect([TONOS[tema].oro, TONOS[tema].brillo]).toEqual([undefined, undefined]);
      expect(TONOS_GANA[tema].brillo).toHaveLength(2);
    }
  });

  it("sin distinguir los colores, cada persona de una sala sigue siendo otra: la separa la forma", () => {
    const sala = clavesDeLista(Array.from({ length: 40 }, (_, i) => `Persona ${i}`));
    for (const nivel of NIVELES) expect(new Set(sala.map((k) => JSON.stringify(grilla(k, nivel).trazos))).size).toBe(40);
  });
});

describe("de qué color va cada parte", () => {
  const una = <T>(lista: readonly T[]): T => lista[0] as T;
  const BASE: Eleccion = { cabeza: una(PIEZAS.cabezas), pelo: una(PIEZAS.pelos), suelto: "nada", tonoPelo: "claro", cara: una(PIEZAS.caras), cuerpo: una(PIEZAS.cuerpos), tonoCuerpo: "claro", detalle: "nada", pose: "quieta", lado: "izquierda" };
  /** Las tintas de una figura, tengan la luz que tengan. */
  const tintas = (e: Partial<Eleccion>, nivel: Nivel = "grande"): Set<number> => new Set(dibujar({ p: { ...BASE, ...e }, paso: 0 }, nivel).trazos.map((t) => t.tinta % SOMBRA));
  const lleva = (e: Partial<Eleccion>, si: readonly number[], no: readonly number[] = []): void => {
    for (const nivel of NIVELES) {
      const hay = tintas(e, nivel);
      for (const t of si) expect(hay, `${nivel} ${JSON.stringify(e)}`).toContain(t);
      for (const t of no) expect(hay, `${nivel} ${JSON.stringify(e)}`).not.toContain(t);
    }
  };

  it("el pelo va de pelo, y lo que se pone encima, de sus dos colores", () => {
    for (const pelo of ["raya", "jopo", "rulos", "alto", "puntas", "revuelto"]) lleva({ pelo }, [TINTA.pelo], [TINTA.gorro, TINTA.gorro2]);
    for (const pelo of ["gorra", "sombrero", "boina", "chulo", "lana", "auriculares"]) lleva({ pelo, suelto: "suelto" }, [TINTA.gorro, TINTA.gorro2, TINTA.pelo]);
    lleva({ pelo: "reves", suelto: "suelto" }, [TINTA.gorro, TINTA.pelo]);
    lleva({ pelo: "vincha" }, [TINTA.pelo, TINTA.gorro, TINTA.gorro2]);
    lleva({ pelo: "trenzas" }, [TINTA.pelo, TINTA.gorro2]);
  });

  it("la ropa lleva sus colores, y lo que cuelga, los suyos", () => {
    for (const cuerpo of PIEZAS.cuerpos) lleva({ cuerpo }, [TINTA.ropa, TINTA.ropa2]);
    for (const cuerpo of ["poncho", "tejido", "chalina"]) lleva({ cuerpo }, [TINTA.ropa3]);
    lleva({ cuerpo: "saco" }, [TINTA.blanco]);
    lleva({ cara: "risa" }, [TINTA.lengua]);
    for (const detalle of ["camara", "mochila"]) lleva({ cuerpo: "campera", detalle }, [TINTA.cosa]);
    lleva({ cuerpo: "buzo", detalle: "credencial" }, [TINTA.cosa2, TINTA.blanco]);
  });
});
