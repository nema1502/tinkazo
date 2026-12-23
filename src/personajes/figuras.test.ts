import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { cajaDe, puntosDe } from "../ayuda-de-pruebas-figura";
import { clave, type Clave } from "./clave";
import { CARAS } from "./dibujos";
import { elegir, grilla, LADO, LADO_DE_POSE, medidas, nivelPara, PIEZAS, type Eleccion, type Grilla, type Momento, type Nivel } from "./figuras";
import { leerNombre } from "./genero";
import { GORRO, NO_VAN, SE_LEE, seVe } from "./motor";
import vectores from "./vectores.json";

const NIVELES: readonly Nivel[] = ["chico", "grande"];
const GESTOS: readonly (Momento | undefined)[] = [undefined, "saluda", "gana", "parpadea", { sube: 0.4, cara: "sorpresa" }];

/** Los nombres con las piezas que tienen anotadas. */
const NOMBRES = vectores.nombres.map(([nombre = "", piezas]) => ({ nombre, piezas }));

const texto = (g: Grilla): string => JSON.stringify([g.lado, g.trazos, g.persona?.colores]);
const huella = (t: string): string => createHash("sha256").update(t).digest("hex").slice(0, 16);
const de = (nombre: string): Clave => {
  const c = clave(nombre);
  if (c === null) throw new Error(`sin clave: ${nombre}`);
  return c;
};

describe("la figura de un nombre", () => {
  it("es la misma con y sin tildes, mayúsculas, espacios de más e invisibles", () => {
    for (const nivel of NIVELES) {
      const una = texto(grilla(de("María Elena Gutiérrez"), nivel));
      for (const otra of ["maria elena gutierrez", "  MARÍA   ELENA GUTIÉRREZ ", "Mari\u0301a Elena\u200B Gutie\u0301rrez", "María\u00A0Elena Gutiérrez"]) expect(texto(grilla(de(otra), nivel)), otra).toBe(una);
      expect(texto(grilla(de("María Elena Gutierres"), nivel))).not.toBe(una);
    }
  });

  it("sale con cualquier nombre, siempre en su cuadrado y con curvas bien escritas", () => {
    const raros = ["李雷", "Иван Петров", "محمد علي", "🦙🦙", "x".repeat(200), 'Ana "La Profe"', "ana@example.org", `G${"A".repeat(55)}`, "-", "\uD83D"];
    for (const nombre of raros) for (const nivel of NIVELES) for (const gesto of GESTOS) {
      const g = grilla(de(nombre), nivel, gesto);
      expect(g.lado, nombre).toBe(grilla(de("Ana"), nivel, gesto).lado);
      for (const { d, tinta } of g.trazos) {
        expect(d, nombre).toMatch(/^(?:M-?\d+[ -]\d+[ -\dlqt]+z?)+$/);
        expect(Number.isInteger(tinta) && tinta >= 0, nombre).toBe(true);
      }
    }
  });

  it("sin clave es el hueco neutro, sin cara y con cualquier gesto: la misma sombra, en el lugar de una persona", () => {
    for (const nivel of NIVELES) for (const gesto of GESTOS) {
      const g = grilla(null, nivel, gesto), alguien = grilla(de("Beto"), nivel, gesto), caja = cajaDe(g.trazos.flatMap(({ d }) => puntosDe(d).flat()));
      expect(g.trazos).toHaveLength(1);
      expect(g.lado).toBe(alguien.lado);
      expect((caja.x0 + caja.x1) / 2).toBeCloseTo(g.lado / 2, -1);
      expect(caja.y1).toBeGreaterThanOrEqual(g.lado * 0.98);
      if (typeof gesto !== "object") expect(texto(g)).toBe(texto(grilla(null, nivel, gesto === "gana" ? { sube: 0 } : undefined)));
    }
  });

  it("nunca junta dos piezas que se leen mal", () => {
    for (let i = 0; i < 20_000; i++) {
      const e = elegir(de(`n${i}`)), conLentes = !!CARAS[e.cara]?.split(" ")[2];
      expect(`${e.pelo} ${e.cuerpo}`).not.toMatch(NO_VAN);
      // El pelo claro con lentes se leía como canas, y eso ya dice algo de la persona.
      if (conLentes && e.tonoPelo === "claro") expect(e.pelo).toMatch(GORRO);
    }
  });

  it("a nadie le toca un pelo que se lee del otro, y si el nombre no es seguro, ninguno de los dos", () => {
    const pueden = { "": "g", f: "gsbvf", F: "gsbvft", m: "gsbvmc", M: "gsbvmc" } as const;
    const largo = { "": "suelto", f: "largo", F: "largo", m: "nada", M: "nada" } as const;
    for (const { nombre } of NOMBRES) {
      const k = de(nombre), e = elegir(k), lectura = leerNombre(k);
      expect(pueden[lectura], `${nombre}: ${e.pelo}`).toContain(SE_LEE[PIEZAS.pelos.indexOf(e.pelo)]);
      expect(e.suelto, nombre).toBe(e.pelo === "trenzas" ? "nada" : largo[lectura]);
    }
    expect(SE_LEE).toHaveLength(PIEZAS.pelos.length);
  });

  it("usa todas las piezas y ninguna se lleva a la mitad de la gente", () => {
    /** Un apellido inventado y distinto para cada número, que no se lee de nada. */
    const letras = (i: number): string => [...String(i)].map((c) => "bcdfghjlmn"[Number(c)]).join("") + "e";
    const total = 6_000, cuenta = new Map<string, number>();
    for (let i = 0; i < total; i++) for (const [que, cual] of Object.entries(elegir(de(`${["Ana", "Carlos", "Alex"][i % 3]} ${letras(i)} Quispe`)))) cuenta.set(`${que} ${cual}`, (cuenta.get(`${que} ${cual}`) ?? 0) + 1);
    const grupos = { cabeza: PIEZAS.cabezas, pelo: PIEZAS.pelos, cara: PIEZAS.caras, cuerpo: PIEZAS.cuerpos, detalle: PIEZAS.detalles, pose: PIEZAS.poses, lado: PIEZAS.lados };
    for (const [que, lista] of Object.entries(grupos)) for (const cual of lista) {
      const parte = (cuenta.get(`${que} ${cual}`) ?? 0) / total;
      expect(parte, `${que} ${cual}`).toBeGreaterThan(que === "pelo" ? 0.01 : 0.02);
      if (lista.length > 3) expect(parte, `${que} ${cual}`).toBeLessThan(0.5 + (que === "detalle" ? 0.4 : 0));
    }
  });
});

describe("cuántas se repiten", () => {
  const PILA = "Ana Beto Carla Diego Elena Fernando Gabriela Hugo Isabel Jorge Karen Luis María Néstor Olga Pablo Paola Rodrigo Rosa Sergio Tatiana Valeria Walter Yolanda Carlos Juan Mónica Iván Lidia Óscar".split(" ");
  const APELLIDOS = "Mamani Quispe Flores Vargas Rojas Condori Choque Gutiérrez Mendoza Apaza Villca Limachi Arce Ticona Huanca Guzmán Peña Cruz Torrez Copa Salazar Rocha Nina Poma Soto".split(" ");

  /** Una lista de gente inventada, con dos nombres y dos apellidos. Con la misma semilla sale siempre la misma. */
  function gente(cuantas: number, semilla: number): string[] {
    let s = semilla * 2654435761 + 1;
    const uno = (lista: readonly string[]): string => {
      s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
      return lista[(s >>> 8) % lista.length] as string;
    };
    const todos = new Set<string>();
    while (todos.size < cuantas) todos.add(`${uno(PILA)} ${uno(PILA)} ${uno(APELLIDOS)} ${uno(APELLIDOS)}`);
    return [...todos];
  }
  const repetidas = (nombres: readonly string[]): number => nombres.length - new Set(nombres.map((n) => seVe(elegir(de(n))))).size;

  // Medido sobre 50 listas de 200: 0,3 repetidas por lista en chico y 2 en la peor. El límite deja lugar para que el azar de
  // otros nombres no lo haga fallar, y salta si la figura deja de mirar el nombre entero.
  it("entre 200 personas, en promedio no más de una y media", () => {
    const listas = Array.from({ length: 20 }, (_, i) => gente(200, i + 1));
    const total = listas.reduce((suma, lista) => suma + repetidas(lista), 0);
    expect(total / listas.length).toBeLessThan(1.5);
  });
});

describe("los vectores", () => {
  const EN_ORDEN = ["cabeza", "pelo", "tonoPelo", "suelto", "cara", "cuerpo", "tonoCuerpo", "detalle", "pose", "lado"] as const satisfies readonly (keyof Eleccion)[];

  it("a cada nombre le tocan las piezas que tiene anotadas", () => {
    expect(NOMBRES.length).toBeGreaterThanOrEqual(200);
    expect(NOMBRES.map(({ nombre }) => {
      const e = elegir(de(nombre));
      return { nombre, piezas: huella(EN_ORDEN.map((que) => e[que]).join(" ")) };
    })).toEqual(NOMBRES);
  });

  it("ninguna pieza se sumó, se sacó ni cambió de lugar", () => {
    expect(huella(JSON.stringify(PIEZAS))).toBe(vectores.piezas);
  });
});

describe("el tamaño del dibujo", () => {
  it("la grande entra recién cuando cada celda mide dos píxeles enteros", () => {
    expect([20, 64, 119].map((lado) => nivelPara(lado))).toEqual(["chico", "chico", "chico"]);
    expect([120, 256, 512].map((lado) => nivelPara(lado))).toEqual(["grande", "grande", "grande"]);
    // Quien gana necesita más lugar: con los brazos arriba, la celda de dos píxeles llega más tarde.
    expect([110, 185, 186, 512].map((lado) => nivelPara(lado, "gana"))).toEqual(["chico", "chico", "grande", "grande"]);
  });

  it("las medidas son las de siempre, y el marco entra en su cuadrado", () => {
    expect([medidas("chico"), medidas("grande"), medidas("chico", "gana"), medidas("grande", { sube: 0 })]).toEqual([{ ancho: 16, alto: 18 }, { ancho: 48, alto: 54 }, { ancho: 26, alto: 35 }, { ancho: 80, alto: 92 }]);
    for (const nivel of NIVELES) {
      expect(medidas(nivel).alto).toBeLessThan(LADO[nivel]);
      expect(medidas(nivel, "gana").alto).toBeLessThan(LADO_DE_POSE[nivel]);
    }
  });
});
