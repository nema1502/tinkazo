import { describe, expect, it } from "vitest";
import { comoLoVe, contraste, distancia, luz, numero } from "../ayuda-de-pruebas-color";
import { clave, type Clave } from "./clave";
import { colorDePersona, COLORES } from "./color";
import { armar, elegir, grilla, PIEZAS, type Eleccion, type Nivel } from "./figuras";
import { clavesDeLista } from "./lista";
import { armarConPartes, celdas, LLEVA, type Expresion } from "./motor";
import { paleta, paletaDeCuerpoEntero, TINTA } from "./paleta";
import { tintaDe, tonoDe } from "./partes";
import { dibujoDe } from "./piezas";
import { posar, posarConPartes } from "./poses";
import { LINEA, TONOS, TONOS_GANA } from "./tonos";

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
  /** Los fondos donde se para la gente: el cielo, los paneles y los renglones de cada tema. */
  const FONDOS = { oscuro: ["#171126", "#221a33", "#2a2040", "#322843", "#3a2438"], claro: ["#fff6e9", "#fffaf2", "#f1e6d3", "#ffffff", "#ecd9c0"] } as const;

  it("el contorno se separa del fondo en los dos temas", () => {
    for (const tema of ["oscuro", "claro"] as const) for (const fondo of FONDOS[tema]) expect(contraste(numero(TONOS[tema].borde), numero(fondo)), `${tema} ${fondo}`).toBeGreaterThanOrEqual(3);
  });

  it("de noche el pelo más oscuro no se pierde contra el contorno", () => {
    for (const k of GENTE) expect(contraste(numero(TONOS.oscuro.borde), suya(k)[TINTA.pelo] as number)).toBeGreaterThan(paletaOscura(k) ? 2 : 1);
  });
  const paletaOscura = (k: Clave): boolean => luz(suya(k)[TINTA.pelo] as number) < 0.1;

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
    for (const nivel of NIVELES) expect(new Set(sala.map((k) => JSON.stringify(grilla(k, nivel)))).size).toBe(40);
  });
});

describe("de qué parte es cada celda", () => {
  const una = <T>(lista: readonly T[]): T => lista[0] as T;
  const BASE: Eleccion = { cabeza: una(PIEZAS.cabezas), pelo: una(PIEZAS.pelos), suelto: "nada", tonoPelo: "claro", cara: una(PIEZAS.caras), cuerpo: una(PIEZAS.cuerpos), tonoCuerpo: "claro", detalle: "nada", pose: "quieta", lado: "izquierda" };
  const TODAS: readonly Partial<Eleccion>[] = [
    ...PIEZAS.cabezas.map((cabeza) => ({ cabeza })), ...PIEZAS.caras.map((cara) => ({ cara })),
    ...PIEZAS.pelos.flatMap((pelo) => (["nada", "suelto", "largo"] as const).map((suelto) => ({ pelo, suelto }))),
    ...PIEZAS.cuerpos.flatMap((cuerpo) => (LLEVA[cuerpo] ?? ["nada"]).map((detalle) => ({ cuerpo, detalle }))),
  ];
  const EXPRESIONES: readonly (Expresion | undefined)[] = [undefined, "saluda", "rie", "sorpresa"];

  it("todo lo que no es una línea tiene su color, y las líneas ninguno", () => {
    const mal: string[] = [];
    for (const nivel of NIVELES) for (const pieza of TODAS) for (const tonoPelo of PIEZAS.tonos) for (const tonoCuerpo of PIEZAS.tonos) {
      const e = { ...BASE, ...pieza, tonoPelo, tonoCuerpo }, grillas = [...EXPRESIONES.map((x) => armarConPartes(e, nivel, x)), posarConPartes(e, nivel, { sube: 1 })];
      for (const v of grillas.flat(2)) if (v && (tonoDe(v) === 2 ? tintaDe(v) !== 0 : !(tintaDe(v) > 0 && tintaDe(v) < TINTA.rubor))) mal.push(`${nivel} ${JSON.stringify(pieza)} ${v}`);
    }
    expect([...new Set(mal)].slice(0, 5)).toEqual([]);
  });

  it("el cuello del buzo es piel con su sombra hasta la línea, y no se le mete ni una celda de la ropa", () => {
    const g = armarConPartes({ ...BASE, cuerpo: "buzo" }, "grande").map((fila) => fila.map(tintaDe));
    for (const y of [34, 35, 36, 37, 38]) {
      const fila = g[y] as number[], desde = fila.indexOf(TINTA.piel), hasta = fila.indexOf(TINTA.tinta, desde);
      expect(new Set(fila.slice(desde, hasta)), `fila ${y}`).toEqual(new Set([TINTA.piel, TINTA.pielSombra]));
      expect(fila.slice(hasta).filter(Boolean).every((t) => t === TINTA.ropa2), `fila ${y}, la capucha`).toBe(true);
    }
    // Y más abajo empieza la tela.
    expect(g[43]).toContain(TINTA.ropa);
  });

  it("saber la parte no cambia ninguna celda", () => {
    for (const nivel of NIVELES) for (const pieza of TODAS) {
      const e = { ...BASE, ...pieza };
      expect(armarConPartes(e, nivel).map((f) => f.map(tonoDe))).toEqual(armar(e, nivel));
      expect(posarConPartes(e, nivel, { sube: 0.5 }).map((f) => f.map(tonoDe))).toEqual(posar(e, nivel, { sube: 0.5 }));
    }
  });

  it("cada cosa va de lo suyo: la ropa, el gorro, el pelo, los dientes y lo que lleva", () => {
    const tintas = (e: Partial<Eleccion>, nivel: Nivel = "grande"): Set<number> => new Set(armarConPartes({ ...BASE, ...e }, nivel).flat().map(tintaDe));
    const lleva = (e: Partial<Eleccion>, si: readonly number[], no: readonly number[] = []): void => {
      const hay = tintas(e);
      for (const t of si) expect(hay, JSON.stringify(e)).toContain(t);
      for (const t of no) expect(hay, JSON.stringify(e)).not.toContain(t);
    };
    for (const pelo of ["raya", "jopo", "rulos", "alto"]) lleva({ pelo }, [TINTA.pelo, TINTA.peloClaro, TINTA.peloSombra], [TINTA.gorro, TINTA.gorro2]);
    for (const pelo of ["gorra", "sombrero", "boina", "chulo", "lana", "auriculares"]) lleva({ pelo, suelto: "suelto" }, [TINTA.gorro, TINTA.gorro2, TINTA.pelo], [TINTA.peloClaro]);
    lleva({ pelo: "reves", suelto: "suelto" }, [TINTA.gorro, TINTA.pelo], [TINTA.gorro2, TINTA.peloClaro]);
    lleva({ pelo: "vincha" }, [TINTA.pelo, TINTA.peloClaro, TINTA.gorro, TINTA.gorro2]);
    lleva({ pelo: "trenzas" }, [TINTA.pelo, TINTA.gorro]);
    // Las rayas, los cuadros y las guardas se ven con su segundo color.
    for (const cuerpo of PIEZAS.cuerpos) for (const nivel of NIVELES) expect(tintas({ cuerpo }, nivel), `${cuerpo} ${nivel}`).toContain(TINTA.ropa);
    for (const cuerpo of PIEZAS.cuerpos) lleva({ cuerpo }, [TINTA.ropa, TINTA.ropa2, TINTA.ropaSombra]);
    for (const cuerpo of ["poncho", "tejido"]) lleva({ cuerpo }, [TINTA.ropa3]);
    lleva({ cuerpo: "saco" }, [TINTA.blanco]);
    lleva({ cara: "radiante" }, [TINTA.blanco]);
    lleva({ cara: "risa" }, [TINTA.lengua]);
    for (const detalle of ["camara", "mochila"]) lleva({ cuerpo: "campera", detalle }, [TINTA.cosa]);
    lleva({ cuerpo: "buzo", detalle: "credencial" }, [TINTA.cosa2, TINTA.blanco]);
  });

  it("un dibujo que se repite va entero de un color: ninguna guarda queda partida por la mitad", () => {
    const partidas: string[] = [];
    for (const W of [16, 48]) for (const cuerpo of PIEZAS.cuerpos) {
      const segunda = dibujoDe("cuerpos", cuerpo, W), son = celdas(W, "cuerpos", cuerpo);
      // La letra b del dibujo es el segundo color. Dos celdas que se tocan, también en diagonal, son del mismo motivo.
      segunda.forEach((v, p) => {
        if (v === 2) for (const q of [p + 1, p + W - 1, p + W, p + W + 1]) if (segunda[q] === 2 && Math.abs((q % W) - (p % W)) < 2 && tintaDe(son.get(p) ?? 0) !== tintaDe(son.get(q) ?? 0)) partidas.push(`${cuerpo} ${W}, fila ${(p / W) | 0}`);
      });
    }
    expect([...new Set(partidas)]).toEqual([]);
  });

  it.each([
    ["el poncho", "poncho", { grande: { 41: "ropa2", 42: "ropa2", 44: "ropa2", 45: "ropa2", 48: "ropa3", 50: "ropa2", 51: "ropa2" }, chico: { 15: "ropa2", 16: "ropa2" } }],
    ["el tejido", "tejido", { grande: { 42: "ropa2", 45: "ropa2", 49: "ropa2", 51: "ropa3" }, chico: { 14: "ropa2", 15: "ropa2", 17: "ropa2" } }],
  ] as const)("%s lleva la guarda y las franjas del segundo color, y el tercero solo en un renglón fino", (_que, cuerpo, filas) => {
    for (const nivel of NIVELES) for (const [fila, tinta] of Object.entries(filas[nivel])) {
      const W = nivel === "grande" ? 48 : 16, dibujo = dibujoDe("cuerpos", cuerpo, W), suyas = [...celdas(W, "cuerpos", cuerpo)].filter(([p]) => ((p / W) | 0) === +fila && dibujo[p] === 2);
      expect([...new Set(suyas.map(([, v]) => tintaDe(v)))], `${nivel} fila ${fila}`).toEqual([TINTA[tinta]]);
    }
  });

  // De qué parte es la celda de esa columna y esa fila. La sombra de un gorro es la de la ropa.
  it.each([
    ["el pelo que asoma arriba de la vincha brilla como pelo, la cinta es de un color y las colas del otro", "vincha", { grande: [[14, 3, "peloClaro"], [21, 2, "peloClaro"], [14, 5, "pelo"], [20, 9, "gorro2"], [39, 13, "gorro"]], chico: [[5, 1, "pelo"], [5, 2, "gorro2"], [13, 5, "ropaSombra"]] }],
    ["la boina es lisa y lleva su cinta en el borde", "boina", { grande: [[15, 3, "gorro"], [20, 5, "gorro"], [20, 9, "gorro2"], [20, 10, "gorro2"], [9, 13, "pelo"]], chico: [[5, 1, "gorro"], [5, 3, "gorro2"], [2, 4, "pelo"]] }],
    ["la copa del sombrero es lisa, y la cinta va donde se junta con el ala", "sombrero", { grande: [[16, 2, "gorro"], [15, 7, "gorro2"], [20, 9, "gorro"], [9, 13, "pelo"]], chico: [[6, 1, "gorro"], [6, 2, "gorro2"], [5, 3, "gorro"]] }],
    ["la gorra lleva el paño de la llama de un color, y la visera y la red del otro", "gorra", { grande: [[10, 3, "gorro2"], [10, 10, "gorro"], [36, 5, "gorro"], [9, 13, "pelo"]], chico: [[4, 1, "gorro2"], [4, 3, "gorro"], [2, 4, "pelo"]] }],
    ["la gorra al revés es lisa y deja ver el pelo por la ventana", "reves", { grande: [[13, 2, "gorro"], [15, 3, "gorro"], [19, 6, "pelo"]], chico: [[5, 1, "gorro"], [6, 2, "pelo"]] }],
  ] as const)("%s", (_que, pelo, donde) => {
    for (const nivel of NIVELES) {
      const g = armarConPartes({ ...BASE, pelo }, nivel);
      for (const [x, y, tinta] of donde[nivel]) expect(tintaDe(g[y]?.[x] ?? 0), `${nivel} ${x},${y} ${tinta}`).toBe(TINTA[tinta]);
    }
  });
});
