import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { clave, type Clave } from "./clave";
import { CARAS } from "./dibujos";
import { armar, elegir, grilla, hueco, MEDIDAS, medidas, nivelPara, PIEZAS, posar, type Eleccion, type Grilla, type Momento, type Nivel } from "./figuras";
import { leerNombre } from "./genero";
import { GORRO, LLEVA, NO_VAN, SE_LEE, type Expresion } from "./motor";
import vectores from "./vectores.json";

const NIVELES: readonly Nivel[] = ["chico", "grande"];
const GESTOS: readonly (Momento | undefined)[] = [undefined, "saluda", "gana", "parpadea", { sube: 0.4, cara: "sorpresa" }];
/** Lo que hace la figura sin mover los brazos, o con uno solo. */
const EXPRESIONES: readonly (Expresion | undefined)[] = [undefined, "saluda", "parpadea", "rie", "sorpresa", "contenta"];
/** La primera pieza de cada grupo. */
const una = <T>(lista: readonly T[]): T => lista[0] as T;
const BASE: Eleccion = {
  cabeza: una(PIEZAS.cabezas), pelo: una(PIEZAS.pelos), suelto: "nada", tonoPelo: "claro", cara: una(PIEZAS.caras), cuerpo: una(PIEZAS.cuerpos), tonoCuerpo: "claro", detalle: "nada", pose: una(PIEZAS.poses), lado: una(PIEZAS.lados),
};

/** Los nombres con su figura anotada. */
const NOMBRES = vectores.nombres.map(([nombre = "", chico, grande]) => ({ nombre, chico, grande }));

const texto = (g: Grilla): string => g.map((fila) => fila.join("")).join("\n");
const huella = (t: string): string => createHash("sha256").update(t).digest("hex").slice(0, 16);
const de = (nombre: string): Clave => {
  const c = clave(nombre);
  if (c === null) throw new Error(`sin clave: ${nombre}`);
  return c;
};

/** El tramo seguido que pasa por el medio de una fila. El pelo largo y las trenzas cuelgan al costado, sueltos, y no son cabeza ni cuello. */
function ancho(fila: readonly number[] = []): number {
  let desde = fila.length >> 1, hasta = desde;
  while (fila[desde - 1]) desde--;
  while (fila[hasta]) hasta++;
  return hasta - desde;
}

/** En cuántas piezas sueltas está partida una figura. Dos celdas que se tocan en la punta están juntas. */
function piezasSueltas(g: Grilla): number {
  const vistas = new Set<string>();
  let sueltas = 0;
  g.forEach((fila, y0) => fila.forEach((v0, x0) => {
    if (!v0 || vistas.has(`${x0},${y0}`)) return;
    sueltas++;
    const cola: [number, number][] = [[x0, y0]];
    vistas.add(`${x0},${y0}`);
    for (let sigue = cola.pop(); sigue; sigue = cola.pop()) {
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const x = sigue[0] + dx, y = sigue[1] + dy;
        if (!g[y]?.[x] || vistas.has(`${x},${y}`)) continue;
        vistas.add(`${x},${y}`);
        cola.push([x, y]);
      }
    }
  }));
  return sueltas;
}

/** Las reglas de toda silueta. Devuelve lo que no cumple. */
function problemas(g: Grilla, nivel: Nivel): string[] {
  const fuera: string[] = [];
  // La cabeza se mide a la altura de la boca, sin gorro. El cuello es la fila más angosta entre el mentón y los hombros.
  const cabeza = ancho(g[nivel === "grande" ? 25 : 8]);
  const cuello = Math.min(...(nivel === "grande" ? [32, 33, 34, 35] : [11]).map((y) => ancho(g[y])));
  const hombros = Math.max(ancho(g.at(-1)), ancho(g.at(-2)));
  if (!(cuello > 0 && cuello / cabeza <= 0.6)) fuera.push(`cuello ${cuello} de ${cabeza}`);
  if (!(hombros / cabeza > 1.05)) fuera.push(`hombros ${hombros} de ${cabeza}`);
  const sueltas = piezasSueltas(g);
  if (sueltas !== 1) fuera.push(`${sueltas} piezas sueltas`);
  return fuera;
}

describe("las siluetas", () => {
  it("todas tienen cuello angosto, hombros más anchos que la cabeza y una sola pieza", () => {
    const mal: string[] = [];
    let miradas = 0;
    for (const nivel of NIVELES) for (const cabeza of PIEZAS.cabezas) for (const pelo of PIEZAS.pelos) for (const cuerpo of PIEZAS.cuerpos) {
      miradas++;
      for (const p of problemas(armar({ ...BASE, cabeza, pelo, cuerpo }, nivel), nivel)) mal.push(`${nivel} ${cabeza} ${pelo} ${cuerpo}: ${p}`);
    }
    expect(mal).toEqual([]);
    expect(miradas).toBe(2 * PIEZAS.cabezas.length * PIEZAS.pelos.length * PIEZAS.cuerpos.length);
    expect(miradas).toBeGreaterThanOrEqual(1_280);
  });

  // Un caso por gesto y por cabeza: cada uno mira miles de mezclas y ninguno tarda mucho, aunque la máquina vaya lenta.
  it.each(EXPRESIONES)("siguen siendo una sola pieza con cada pose y cada cosa que llevan encima (gesto: %s)", (gesto) => {
    const mal: string[] = [];
    for (const nivel of NIVELES) for (const pelo of PIEZAS.pelos) {
      for (const pose of PIEZAS.poses) for (const cuerpo of PIEZAS.cuerpos) if (piezasSueltas(armar({ ...BASE, pelo, pose, cuerpo }, nivel, gesto)) !== 1) mal.push([nivel, gesto, pelo, pose, cuerpo].join(" "));
      for (const detalle of PIEZAS.detalles) if (piezasSueltas(armar({ ...BASE, pelo, detalle }, nivel, gesto)) !== 1) mal.push([nivel, gesto, pelo, detalle].join(" "));
    }
    expect(mal).toEqual([]);
  });

  it("inclinar la cabeza no la deja agujereada", () => {
    for (const cabeza of PIEZAS.cabezas) for (const pelo of PIEZAS.pelos) for (const pose of PIEZAS.poses) {
      const g = armar({ ...BASE, cabeza, pelo, pose }, "grande").slice(0, 30);
      let agujeros = 0;
      g.forEach((fila, y) => fila.forEach((v, x) => {
        if (!v && g[y - 1]?.[x] && g[y + 1]?.[x] && fila[x - 1] && fila[x + 1]) agujeros++;
      }));
      expect(agujeros, `${cabeza} ${pelo} ${pose}`).toBeLessThanOrEqual(1);
    }
  });

  it.each(PIEZAS.cabezas)("la boca nunca se pega con los ojos ni con los lentes (cabeza: %s)", (cabeza) => {
    /** Si una mancha oscura que empieza a la altura de los ojos llega hasta la de la boca. */
    const pegada = (g: Grilla, [x0, x1]: readonly [number, number], ojos: number, boca: number, enDiagonal: boolean): boolean => {
      const desde = Math.round(ojos * 0.65), hasta = g.length * 0.58, vistas = new Set<string>(), cola: [number, number][] = [];
      const mira = (x: number, y: number): void => {
        if (x < x0 || x > x1 || y < desde || y >= hasta || g[y]?.[x] !== 2 || vistas.has(`${x},${y}`)) return;
        vistas.add(`${x},${y}`);
        cola.push([x, y]);
      };
      for (let y = desde; y <= ojos; y++) for (let x = x0; x <= x1; x++) mira(x, y);
      for (let sigue = cola.pop(); sigue; sigue = cola.pop()) {
        const [x, y] = sigue;
        if (y >= boca) return true;
        for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) if (enDiagonal || dx === 0 || dy === 0) mira(x + dx, y + dy);
      }
      return false;
    };
    const mal: string[] = [];
    for (const cara of PIEZAS.caras) for (const pelo of PIEZAS.pelos) for (const gesto of EXPRESIONES) {
      const e: Eleccion = { ...BASE, cara, pelo, cabeza, tonoPelo: "oscuro", tonoCuerpo: "oscuro" };
      if (pegada(armar(e, "chico", gesto), [3, 9], 6, 8, false)) mal.push(["chico", cara, pelo, gesto, cabeza].join(" "));
      for (const pose of PIEZAS.poses) if (pegada(armar({ ...e, pose }, "grande", gesto), [11, 29], 20, 25, true)) mal.push(["grande", cara, pelo, gesto, cabeza, pose].join(" "));
    }
    expect(mal).toEqual([]);
  });

  it("el hueco neutro cumple las mismas reglas y no tiene cara", () => {
    for (const nivel of NIVELES) {
      expect(problemas(hueco(nivel), nivel)).toEqual([]);
      expect(new Set(hueco(nivel).flat())).toEqual(new Set([0, 3]));
      expect(hueco(nivel).map((fila) => [...fila].reverse())).toEqual(hueco(nivel));
    }
  });
});

describe("la figura de un nombre", () => {
  it("es la misma con y sin tildes, mayúsculas, espacios de más e invisibles", () => {
    for (const nivel of NIVELES) {
      const una = texto(grilla(de("María Elena Gutiérrez"), nivel));
      for (const otra of ["maria elena gutierrez", "  MARÍA   ELENA GUTIÉRREZ ", "Mari\u0301a Elena\u200B Gutie\u0301rrez", "María\u00A0Elena Gutiérrez"]) expect(texto(grilla(de(otra), nivel)), otra).toBe(una);
      expect(texto(grilla(de("María Elena Gutierres"), nivel))).not.toBe(una);
    }
  });

  it("mide siempre lo mismo y solo usa sus cuatro tonos, con cualquier nombre", () => {
    const raros = ["李雷", "Иван Петров", "محمد علي", "🦙🦙", "x".repeat(200), 'Ana "La Profe"', "ana@example.org", `G${"A".repeat(55)}`, "-", "\uD83D"];
    for (const nombre of raros) for (const nivel of NIVELES) for (const gesto of GESTOS) {
      const g = grilla(de(nombre), nivel, gesto);
      const { ancho: W, alto } = medidas(nivel, gesto);
      expect(g.length, nombre).toBe(alto);
      expect(g.every((fila) => fila.length === W && fila.every((v) => Number.isInteger(v) && v >= 0 && v <= 4)), nombre).toBe(true);
      // La piel en sombra es de la grande: en la chica no entra.
      if (nivel === "chico") expect(g.flat()).not.toContain(4);
    }
  });

  it("sin clave es el hueco neutro, con cualquier gesto", () => {
    for (const nivel of NIVELES) for (const gesto of GESTOS) {
      const { ancho: W, alto } = medidas(nivel, gesto), margen = (W - MEDIDAS[nivel].ancho) / 2, g = grilla(null, nivel, gesto);
      expect([g.length, g[0]?.length]).toEqual([alto, W]);
      expect(g.slice(-MEDIDAS[nivel].alto).map((fila) => fila.slice(margen, W - margen))).toEqual(hueco(nivel));
      expect(g.flat().filter(Boolean)).toHaveLength(hueco(nivel).flat().filter(Boolean).length);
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
  const repetidas = (nombres: readonly string[], nivel: Nivel): number => nombres.length - new Set(nombres.map((n) => texto(grilla(de(n), nivel)))).size;

  // Medido sobre 50 listas de 200: 0,3 repetidas por lista en chico y 2 en la peor. El límite deja lugar para que el azar de
  // otros nombres no lo haga fallar, y salta si la figura deja de mirar el nombre entero.
  it("entre 200 personas, en promedio no más de una y media", () => {
    const listas = Array.from({ length: 20 }, (_, i) => gente(200, i + 1));
    const total = listas.reduce((suma, lista) => suma + repetidas(lista, "chico"), 0);
    expect(total / listas.length).toBeLessThan(1.5);
    // La grande tiene además la pose, así que nunca se repite más que la chica.
    expect(repetidas(listas[0] as string[], "grande")).toBeLessThanOrEqual(repetidas(listas[0] as string[], "chico"));
  });
});

describe("los vectores", () => {
  it("cada nombre da la figura que tiene anotada", () => {
    expect(NOMBRES.length).toBeGreaterThanOrEqual(200);
    const hoy = NOMBRES.map(({ nombre }) => ({ nombre, chico: huella(texto(grilla(clave(nombre), "chico"))), grande: huella(texto(grilla(clave(nombre), "grande"))) }));
    expect(hoy).toEqual(NOMBRES);
  });

  const de = { cabeza: PIEZAS.cabezas, pelo: PIEZAS.pelos, suelto: ["nada", "suelto", "largo"], cara: PIEZAS.caras, cuerpo: PIEZAS.cuerpos, detalle: PIEZAS.detalles, pose: PIEZAS.poses, lado: PIEZAS.lados };
  /** La huella de cada pieza sobre la figura de siempre, dibujada de una manera. */
  function huellaDeTodas(dibuja: (e: Eleccion, nivel: Nivel) => Grilla[]): string {
    const partes = [JSON.stringify(PIEZAS)];
    for (const nivel of NIVELES) {
      partes.push(texto(hueco(nivel)));
      for (const [que, lista] of Object.entries(de)) for (const cual of lista) for (const tono of PIEZAS.tonos) partes.push(...dibuja({ ...BASE, tonoPelo: tono, tonoCuerpo: tono, [que]: cual }, nivel).map(texto));
    }
    return huella(partes.join("\n\n"));
  }

  it("ninguna pieza cambió de dibujo ni de lugar", () => {
    expect(huellaDeTodas((e, nivel) => EXPRESIONES.map((gesto) => armar(e, nivel, gesto)))).toBe(vectores.piezas);
  });

  // Una trenza llega a un costado de la grilla y la mano que saluda al otro: son las únicas que tocan los dos bordes a la vez.
  it("ni saludando con trenzas, con cada cabeza, cada ropa y cada cosa que se lleva", () => {
    const todas = PIEZAS.cabezas.flatMap((cabeza) => PIEZAS.cuerpos.flatMap((cuerpo) => (LLEVA[cuerpo] ?? ["nada"]).flatMap((detalle) => PIEZAS.poses.map((pose) => texto(armar({ ...BASE, pelo: "trenzas", cabeza, cuerpo, detalle, pose }, "grande", "saluda"))))));
    expect(huella(todas.join("\n\n"))).toBe(vectores.trenzas);
  });

  it("ninguna pose cambió de dibujo", () => {
    expect(huellaDeTodas((e, nivel) => [0, 0.5, 1].map((sube) => posar(e, nivel, { sube })))).toBe(vectores.poses);
  });
});

describe("el tamaño del dibujo", () => {
  it("la grande entra recién cuando cada celda mide dos píxeles enteros", () => {
    expect([20, 64, 109].map((lado) => nivelPara(lado))).toEqual(["chico", "chico", "chico"]);
    expect([110, 256, 512].map((lado) => nivelPara(lado))).toEqual(["grande", "grande", "grande"]);
    // Quien gana necesita más lugar: con los brazos arriba, la celda de dos píxeles llega más tarde.
    expect([110, 185, 186, 512].map((lado) => nivelPara(lado, "gana"))).toEqual(["chico", "chico", "grande", "grande"]);
  });
});
