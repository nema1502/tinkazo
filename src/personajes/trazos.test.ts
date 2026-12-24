import { describe, expect, it } from "vitest";
import { agujerosDe, cajaDe, puntosDe, type Punto } from "../ayuda-de-pruebas-figura";
import { LUGAR, medidas, PIEZAS, type Eleccion, type Nivel } from "./figuras";
import { GORRO, LLEVA, NO_VAN, type Expresion } from "./motor";
import { TINTA } from "./paleta";
import type { Pose } from "./poses";
import { dibujar, leer, MEDIA, SOMBRA, type Dibujo, type Trazo } from "./trazos";

/**
 * La figura es el muñeco de la persona, dibujado. Acá se mira que cada mezcla de piezas salga entera, que quede en el lugar de su retrato y
 * que los brazos hagan lo suyo. Las medidas van en las unidades del muñeco: el cero está en el piso, entre los pies.
 */
const NIVELES: readonly Nivel[] = ["chico", "grande"];
const una = <T>(lista: readonly T[]): T => lista[0] as T;
const BASE: Eleccion = { cabeza: "suave", pelo: "raya", suelto: "nada", tonoPelo: "claro", cara: "alegre", cuerpo: "remera", tonoCuerpo: "claro", detalle: "nada", pose: "quieta", lado: "izquierda" };
const EXPRESIONES: readonly (Expresion | undefined)[] = [undefined, "saluda", "parpadea", "rie", "sorpresa", "contenta"];
const hacer = (e: Partial<Eleccion>, nivel: Nivel, expresion?: Expresion, pose?: Pose, paso = 0): Dibujo => dibujar({ p: { ...BASE, ...e }, paso }, nivel, expresion, pose);

/** Lo que entra en el cuadro de cada vista: medio ancho y dónde empieza abajo. La quieta es la del retrato (`ENCUADRE.cara`, en `estudio.ts`). */
const VISTA = { quieta: [24, 15.6], chico: [43.2, 15.6], grande: [50, 0] } as const;
/** Los puntos de unos trazos, en las unidades del muñeco. */
function enUnidades({ lado }: Dibujo, trazos: readonly Trazo[], [ancho, abajo]: readonly [number, number], van: readonly Punto[][] = trazos.flatMap(({ d }) => puntosDe(d))): Punto[] {
  const u = lado / 2 / ancho;
  return van.flat().map(([x, y]) => [x / u - ancho, (lado - y) / u + abajo]);
}
/** Cada línea o forma por separado, en unidades, con la mitad de su grosor: así se mide lo que ocupa y no solo por dónde pasa. */
interface Pedazo { readonly v: readonly Punto[]; readonly r: number }
const pedazosDe = (g: Dibujo, trazos: readonly Trazo[], vista: readonly [number, number]): Pedazo[] =>
  trazos.flatMap((t) => puntosDe(t.d).map((v) => ({ v: enUnidades(g, [t], vista, [v]), r: ((t.ancho ?? 0) * vista[0]) / g.lado })));
/** Lo que queda libre entre dos pedazos. Si se tocan, da cero o menos. */
const separa = (a: Pedazo, b: Pedazo): number => Math.min(...a.v.flatMap(([x, y]) => b.v.map(([p, q]) => Math.hypot(x - p, y - q)))) - a.r - b.r;
const deTinta = (g: Dibujo, ...tintas: number[]): Trazo[] => g.trazos.filter((t) => tintas.includes(t.tinta % SOMBRA));
/** Todas las mezclas de lo que se lleva en la cabeza y en el cuerpo que le pueden tocar a alguien. */
const MEZCLAS: readonly Partial<Eleccion>[] = PIEZAS.pelos.flatMap((pelo, i) => PIEZAS.cuerpos.filter((cuerpo) => !NO_VAN.test(`${pelo} ${cuerpo}`)).flatMap((cuerpo) =>
  (LLEVA[cuerpo] ?? ["nada"]).map((detalle, j): Partial<Eleccion> => ({ pelo, cuerpo, detalle, cabeza: PIEZAS.cabezas[(i + j) % 4] ?? "", cara: PIEZAS.caras[(i + j) % 12] ?? "", suelto: una([(["nada", "suelto", "largo"] as const)[(i + j) % 3] ?? "nada"]) }))));

describe("cada mezcla de piezas", () => {
  it("tiene su dibujo para todo lo que le puede tocar a alguien", () => {
    const hay = leer();
    for (const pieza of [...PIEZAS.cabezas, ...PIEZAS.pelos, ...PIEZAS.cuerpos, ...PIEZAS.detalles.slice(1), "suelto", "largo", "tronco", "piernas", "nuca"]) expect(hay[pieza]?.length, pieza).toBeGreaterThan(0);
  });

  it("sale con pocos trazos, así una lista larga no pesa", () => {
    for (const e of MEZCLAS) for (const [nivel, tope, letras] of [["chico", 34, 2_800], ["grande", 58, 5_600]] as const) {
      const { trazos } = hacer(e, nivel);
      expect(trazos.length, `${nivel} ${JSON.stringify(e)}`).toBeLessThanOrEqual(tope);
      expect(trazos.reduce((n, t) => n + t.d.length, 0), `${nivel} ${JSON.stringify(e)}`).toBeLessThan(letras);
    }
  });

  it("no deja a nadie sin cara: los dos ojos, la boca y la piel, con cada gesto", () => {
    for (const nivel of NIVELES) for (const cara of PIEZAS.caras) for (const expresion of EXPRESIONES) for (const pelo of ["flequillo", "chulo", "sombrero", "raya"]) {
      const g = hacer({ cara, pelo }, nivel, expresion), que = `${nivel} ${cara} ${expresion} ${pelo}`;
      expect(deTinta(g, TINTA.piel).length, que).toBeGreaterThan(0);
      const lineas = enUnidades(g, deTinta(g, TINTA.tinta), VISTA.quieta);
      // Los ojos, a los dos lados de la nariz, y la boca más abajo.
      expect(lineas.some(([x, y]) => x < 0 && y > 41), que).toBe(true);
      expect(lineas.some(([x, y]) => x > 4 && y > 41), que).toBe(true);
      expect(lineas.some(([, y]) => y < 38 && y > 32), que).toBe(true);
    }
  });

  it("la boca nunca se pega con los ojos ni con los lentes, con ninguna cara ni gesto", () => {
    const pegadas: string[] = [];
    let miradas = 0;
    for (const nivel of NIVELES) for (const cara of PIEZAS.caras) for (const suelto of ["nada", "largo"] as const) for (const pose of PIEZAS.poses) for (const [expresion, sube] of [...EXPRESIONES.map((e) => [e, undefined] as const), ["rie", 1]] as const) {
      const g = hacer({ cara, suelto, pose }, nivel, expresion, sube && { sube }), van = pedazosDe(g, g.trazos.filter((t) => t.tinta === TINTA.tinta), sube ? VISTA[nivel] : VISTA.quieta);
      // Los ojos y los lentes van a la altura del medio de la cabeza, que está a 43 del piso, y la boca, unas siete más abajo.
      const alto = ({ v }: Pedazo): number => v.reduce((n, [, y]) => n + y, 0) / v.length, arriba = van.filter((p) => alto(p) > 40), bocas = van.filter((p) => alto(p) <= 40), que = `${nivel} ${cara} ${expresion} ${suelto} ${pose}`;
      expect([arriba.length > 1, bocas.length], que).toEqual([true, 1]);
      const libre = Math.min(...arriba.map((p) => separa(p, bocas[0] as Pedazo)));
      if (libre < 0.5) pegadas.push(`${que}: ${libre.toFixed(2)}`);
      miradas++;
    }
    expect(pegadas).toEqual([]);
    expect(miradas).toBe(2 * 12 * 2 * 3 * 7);
  });

  it("entra en su cuadro: nada se corta a los costados ni arriba, con ninguna mezcla ni gesto", () => {
    for (const e of MEZCLAS) for (const nivel of NIVELES) {
      const { lado, trazos } = hacer(e, nivel), { x0, x1, y0 } = cajaDe(trazos.flatMap(({ d }) => puntosDe(d).flat()));
      expect([x0 >= 0, x1 <= lado, y0 >= 0], `${nivel} ${JSON.stringify(e)} ${[x0, x1, y0]}`).toEqual([true, true, true]);
    }
  });

  it("el ala del sombrero y el pompón también entran enteros, con lo gordo de su trazo y con cualquier inclinación", () => {
    for (const pelo of PIEZAS.pelos) for (const lado of PIEZAS.lados) for (const pose of PIEZAS.poses) for (const nivel of NIVELES) for (const [paso, expresion] of [[0, "saluda"], [0, "rie"], ...Array.from({ length: 20 }, (_, i) => [i * 50, undefined])] as [number, Expresion | undefined][]) {
      const g = hacer({ pelo, lado, pose }, nivel, expresion, undefined, paso), u = g.lado / 48;
      for (const { d, ancho } of g.bordes) {
        const { x0, x1, y0 } = cajaDe(puntosDe(d).flat()), sale = Math.max(ancho / 2 - x0, x1 + ancho / 2 - g.lado, ancho / 2 - y0) / u;
        expect(sale, `${pelo} ${lado} ${pose} ${nivel} ${paso}`).toBeLessThan(0.1);
      }
    }
  });
});

describe("lo que va del mismo color en un solo trazo", () => {
  it("queda lleno donde dos formas se pisan: nunca asoma la piel por el pelo ni el fondo por el gorro", () => {
    const vistos = new Set<string>(), flojos = new Map<string, number>();
    // Cada pelo con cada largo, y cada ropa con lo que lleva: el pelo y la ropa no van del mismo color.
    const van = [...PIEZAS.pelos.flatMap((pelo) => (["nada", "suelto", "largo"] as const).map((suelto): Partial<Eleccion> => ({ pelo, suelto, cara: "sol" }))), ...MEZCLAS.filter((e) => e.pelo === "raya")];
    for (const e of van) for (const nivel of NIVELES) for (const [expresion, pose] of [[], ["rie", { sube: 1 }]] as const) {
      const g = hacer(e, nivel, expresion, pose), u = g.lado / 2 / (pose ? VISTA[nivel] : VISTA.quieta)[0];
      for (const d of [...g.trazos.filter((t) => !t.ancho).map((t) => t.d), ...g.bordes.filter((b) => !b.ancho).map((b) => b.d)]) {
        if (vistos.has(d)) continue;
        vistos.add(d);
        const falta = agujerosDe(d, 0.6 * u) / u / u;
        if (falta > 0.05) flojos.set(`${nivel} ${JSON.stringify(e)}`, falta);
      }
    }
    expect([...flojos]).toEqual([]);
  });
});

describe("el pelo oscuro", () => {
  it("lleva una luz por detrás, como en el muñeco, más fina en la grande, y el claro no la necesita", () => {
    // Lo que asoma por fuera del pelo, en píxeles del dibujo: 3 por unidad en la chica y 10 en la grande.
    const asoma = (nivel: Nivel): number => { const g = hacer({ pelo: "corto", tonoPelo: "oscuro" }, nivel); return Math.min(...g.trazos.filter((t) => t.tinta === TINTA.blanco && t.alfa === 0.45).map((t) => t.ancho ?? 0)) / (nivel === "grande" ? 10 : 3); };
    expect(asoma("chico")).toBeGreaterThan(1.2);
    expect(asoma("grande")).toBeLessThan(0.8);
    for (const nivel of NIVELES) for (const pelo of PIEZAS.pelos) {
      const [atras] = hacer({ pelo, suelto: "largo", tonoPelo: "oscuro" }, nivel).trazos;
      expect([atras?.tinta, (atras?.alfa ?? 1) < 1, !!atras?.ancho], `${nivel} ${pelo}`).toEqual([TINTA.blanco, true, true]);
      expect(hacer({ pelo, suelto: "largo" }, nivel).trazos[0]?.alfa, `${nivel} ${pelo}`).toBeUndefined();
    }
  });
});

describe("la luz del pelo", () => {
  it("nunca se sale de su sombra: no le crece un mechón de más en la patilla", () => {
    // Debajo de un gorro el pelo es otra pieza, que va lisa. La patilla del corte alto termina en una punta más fina que esta medida.
    for (const pelo of PIEZAS.pelos.filter((p) => !GORRO.test(p) && p !== "alto")) for (const lado of PIEZAS.lados) for (const pose of PIEZAS.poses) {
      const { trazos } = hacer({ pelo, lado, pose }, "grande"), caja = (tinta: number): ReturnType<typeof cajaDe> => cajaDe(trazos.filter((t) => t.tinta === tinta && !t.ancho).flatMap(({ d }) => puntosDe(d).flat())), sombra = caja(TINTA.pelo + SOMBRA);
      // En unidades del muñeco: en la grande son diez puntos cada una.
      for (const luz of [caja(TINTA.pelo), caja(TINTA.pelo + MEDIA)]) expect(Math.max(sombra.x0 - luz.x0, luz.x1 - sombra.x1, sombra.y0 - luz.y0, luz.y1 - sombra.y1) / 10, `${pelo} ${lado} ${pose}`).toBeLessThan(0.8);
    }
  });
});

describe("el pelo que cae hasta la oreja o los hombros", () => {
  /** Hasta dónde baja una tinta, de un lado de la figura. */
  const abajo = (g: Dibujo, tinta: number, k: number): number => Math.min(...enUnidades(g, g.trazos.filter((t) => t.tinta % SOMBRA === tinta && !t.ancho), VISTA.quieta).filter(([x]) => x * k > 0).map(([, y]) => y));
  const cada = (pelos: readonly string[], ve: (piezas: Pick<Eleccion, "pelo" | "lado" | "pose">, k: number, que: string) => void): void => {
    for (const pelo of pelos) for (const lado of PIEZAS.lados) for (const pose of PIEZAS.poses) for (const k of [1, -1]) ve({ pelo, lado, pose }, k, `${pelo} ${lado} ${pose} ${k}`);
  };

  it("termina parejo: lo de atrás nunca cuelga por debajo de lo de los costados, y no asoma ninguna punta", () => {
    for (const [nivel, suelto] of [["chico", "suelto"], ["chico", "largo"], ["grande", "largo"]] as const) cada(["gorra", "sombrero", "lana", "vincha"], (piezas, k, que) => {
      const g = hacer({ ...piezas, suelto }, nivel);
      expect(abajo(g, TINTA.peloSombra, k) - abajo(g, TINTA.pelo, k), `${nivel} ${suelto} ${que}`).toBeGreaterThan(0);
    });
  });

  it("el de un nombre que pueden llevar los dos no pasa de la oreja, y atrás tiene la misma nuca que cualquiera", () => {
    cada(["gorra", "sombrero"], (piezas, k, que) => {
      const con = hacer({ ...piezas, suelto: "suelto" }, "grande"), sin = hacer({ ...piezas, suelto: "nada" }, "grande"), hombros = hacer({ ...piezas, suelto: "largo" }, "grande");
      // Baja un poco más que el pelo corto que asoma del gorro, y queda lejos del que llega a los hombros.
      expect(abajo(sin, TINTA.pelo, k) - abajo(con, TINTA.pelo, k), que).toBeGreaterThan(2);
      expect(abajo(con, TINTA.pelo, k) - abajo(hombros, TINTA.pelo, k), que).toBeGreaterThan(10);
      expect(Math.abs(abajo(con, TINTA.peloSombra, k) - abajo(sin, TINTA.peloSombra, k)), que).toBeLessThan(0.01);
    });
  });
});

describe("en el lugar de su retrato", () => {
  /** El medio de los dos ojos y su separación, en unidades. */
  const ojos = (g: Dibujo): { x: number; y: number; van: number } => {
    const blancos = g.trazos.filter((t) => t.tinta === TINTA.destello).flatMap(({ d }) => puntosDe(d)).map((v) => cajaDe(enUnidades(g, [{ d: `M${v[0]?.map(Math.round).join(" ")}l0 0`, tinta: 0 }, { d: `M${v.at(-1)?.map(Math.round).join(" ")}l0 0`, tinta: 0 }], VISTA.quieta)));
    const [a, b] = blancos.map((c) => (c.x0 + c.x1) / 2).sort((m, n) => m - n) as [number, number];
    return { x: (a + b) / 2, y: blancos.reduce((s, c) => s + (c.y0 + c.y1) / 2, 0) / blancos.length, van: b - a };
  };

  it("la chica y la grande tienen los ojos en el mismo lugar: pasar de una a otra no mueve la cara", () => {
    for (const lado of PIEZAS.lados) for (const pose of PIEZAS.poses) for (const paso of [0, 250, 640]) {
      const a = ojos(hacer({ lado, pose }, "chico", undefined, undefined, paso)), b = ojos(hacer({ lado, pose }, "grande", undefined, undefined, paso));
      expect(Math.abs(a.x - b.x)).toBeLessThan(0.4);
      expect(Math.abs(a.y - b.y)).toBeLessThan(0.7);
      expect(Math.abs(a.van - b.van)).toBeLessThan(0.7);
    }
  });

  it("los ojos caen donde los del muñeco: a la altura del medio de la cabeza, y corridos hacia donde mira", () => {
    const izq = ojos(hacer({ lado: "izquierda" }, "grande")), der = ojos(hacer({ lado: "derecha" }, "grande"));
    for (const { y, van } of [izq, der]) {
      // El centro de la cabeza está a 43 del piso, y los ojos, a 10,8 uno del otro.
      expect(Math.abs(y - 43)).toBeLessThan(1.2);
      expect(van).toBeGreaterThan(9.5);
      expect(van).toBeLessThan(11);
    }
    // Los dos retratos giran para el mismo lado, y cada uno se suma lo suyo.
    expect(izq.x).toBeGreaterThan(1);
    expect(der.x).toBeGreaterThan(1);
  });

  it("parpadear cierra los ojos y no mueve nada más", () => {
    const abierta = hacer({}, "grande"), cerrada = hacer({}, "grande", "parpadea"), caja = (g: Dibujo): object => cajaDe(g.bordes.flatMap(({ d }) => puntosDe(d).flat()));
    expect(caja(cerrada)).toEqual(caja(abierta));
    expect(deTinta(cerrada, TINTA.destello)).toEqual([]);
    expect(deTinta(cerrada, TINTA.pelo)).toEqual(deTinta(abierta, TINTA.pelo));
  });
});

describe("los brazos", () => {
  /** Dónde terminan las manos: lo de piel que está más lejos del medio, a cada lado, sin contar las orejas, que van en sombra. */
  const manos = (sube: number, nivel: Nivel, pelo = "raya"): { izq: Punto; der: Punto } => {
    const g = hacer({ cuerpo: "buzo", pelo }, nivel, "rie", { sube }), v = enUnidades(g, g.trazos.filter((t) => t.tinta % SOMBRA === TINTA.piel && t.tinta !== TINTA.piel + SOMBRA && t.ancho), VISTA[nivel]).filter(([x]) => Math.abs(x) > 8);
    const masLejos = (lado: number): Punto => v.filter(([x]) => x * lado > 0).reduce((a, b) => (Math.hypot(b[0], b[1] - 25) > Math.hypot(a[0], a[1] - 25) ? b : a));
    return { izq: masLejos(-1), der: masLejos(1) };
  };

  it("con las manos arriba, quedan al costado de la cara y no por encima de la cabeza, y una tiene lo que sostiene", () => {
    for (const nivel of NIVELES) for (const pelo of ["raya", "sombrero", "chulo"]) {
      const { izq, der } = manos(1, nivel, pelo), { alto, ancho } = medidas(nivel, "gana"), lugar = LUGAR[nivel];
      // De celdas del marco a unidades: el marco está apoyado en el piso y centrado.
      const [medio, abajo] = VISTA[nivel], porCelda = (2 * medio) / (nivel === "grande" ? 94 : 36), piso = abajo + (alto - lugar.y - lugar.lado) * porCelda, x = (lugar.x + lugar.lado / 2 - ancho / 2) * porCelda;
      expect(Math.abs(der[0] - x), `${nivel} ${pelo}`).toBeLessThan(6);
      expect(Math.abs(der[1] - piso), `${nivel} ${pelo}`).toBeLessThan(4);
      // El hombro está a 27: el brazo no pasa de lo que mide.
      for (const [mx, my] of [izq, der]) expect(Math.hypot(Math.abs(mx) - 9, my - 27), `${nivel} ${pelo}`).toBeLessThan(28);
      expect(Math.abs(izq[0] + der[0])).toBeLessThan(0.5);
    }
  });

  it("arriba se ven enteras: los dedos para arriba y nada del pelo ni del gorro por delante", () => {
    for (const nivel of NIVELES) for (const pelo of PIEZAS.pelos) for (const cuerpo of ["buzo", "remera", "poncho"]) {
      const g = hacer({ cuerpo, pelo }, nivel, "rie", { sube: 1 }), ultimo = (...tintas: number[]): number => g.trazos.reduce((n, t, i) => (tintas.includes(t.tinta % SOMBRA) ? i : n), -1);
      const palmas = g.trazos.reduce((n, t, i) => (t.tinta === TINTA.piel && (t.ancho ?? 0) > 2.8 * (nivel === "grande" ? 10 : 3) ? i : n), -1), que = `${nivel} ${pelo} ${cuerpo}`;
      expect(palmas, que).toBeGreaterThan(ultimo(TINTA.pelo, TINTA.gorro, TINTA.gorro2, TINTA.peloSombra));
      const dedos = puntosDe(g.trazos[palmas]?.d ?? "").slice(-2);
      expect(dedos).toHaveLength(2);
      // De la muñeca a la punta: mucho más para arriba que para el medio.
      for (const v of dedos) expect((v[0]?.[1] ?? 0) - (v.at(-1)?.[1] ?? 0), que).toBeGreaterThan(2.5 * Math.abs((v[0]?.[0] ?? 0) - (v.at(-1)?.[0] ?? 0)));
    }
  });

  it("suben de a poco, por afuera y sin pasar por delante de la cara", () => {
    let antes = -Infinity;
    for (let i = 0; i <= 50; i++) {
      const { izq, der } = manos(i / 50, "grande");
      expect(der[1], `paso ${i}`).toBeGreaterThanOrEqual(antes);
      // Nunca salta: la mano corre poco entre un cuadro y el que sigue.
      if (i) expect(der[1] - antes).toBeLessThan(2.5);
      antes = der[1];
      const [ancho] = VISTA.grande;
      for (const [x, y] of [izq, der]) {
        expect(Math.abs(x)).toBeLessThan(ancho);
        // La cara llega a 12 del medio, y ahí nunca pasa nada.
        if (y > 31 && y < 54) expect(Math.abs(x), `paso ${i}`).toBeGreaterThan(13);
      }
    }
  });

  it("a ninguna altura la mano, su pulgar ni el puño tapan la cara, con todo su grosor", () => {
    const tapan: string[] = [];
    for (const nivel of NIVELES) for (const pelo of PIEZAS.pelos) for (const cuerpo of ["camisa", "buzo"]) for (let i = nivel === "grande" ? 1 : 25; i <= 50; i += nivel === "grande" ? 1 : 25) {
      const g = hacer({ pelo, cuerpo }, nivel, "rie", { sube: i / 50 }), u = nivel === "grande" ? 10 : 3;
      // La palma, los dedos, el pulgar y el puño, por lo gordo de su línea: la oreja y los brazos, que van detrás de la cara, son de otro.
      const suyos = g.trazos.filter((t) => (t.tinta % SOMBRA === TINTA.piel && [4.4, 3, 1.9].some((w) => Math.round(w * u) === t.ancho)) || (t.tinta === TINTA.ropa2 && t.ancho === Math.round(2.4 * u))), van = pedazosDe(g, suyos, VISTA[nivel]);
      expect(van.length, `${nivel} ${pelo} ${cuerpo} ${i}`).toBeGreaterThanOrEqual(nivel === "grande" ? 8 : 4);
      // La cara va del mentón, a 30 del piso, a la frente, y llega a 12 del medio.
      for (const { v, r } of van) for (const [x, y] of v) if (y + r > 30 && y - r < 50 && Math.abs(x) - r < 12) tapan.push(`${nivel} ${pelo} ${cuerpo} ${i}: ${x.toFixed(1)}, ${y.toFixed(1)}`);
    }
    expect(tapan).toEqual([]);
  });

  it("quien saluda tampoco se tapa los ojos ni la boca", () => {
    for (const nivel of NIVELES) for (const lado of PIEZAS.lados) for (const cara of PIEZAS.caras) {
      const g = hacer({ lado, cara, cuerpo: "buzo" }, nivel, "saluda"), u = nivel === "grande" ? 10 : 3, de = (va: (t: Trazo) => boolean): Pedazo[] => pedazosDe(g, g.trazos.filter(va), VISTA.quieta);
      const mano = de((t) => t.tinta % SOMBRA === TINTA.piel && [4.4, 1.9].some((w) => Math.round(w * u) === t.ancho)), gesto = de((t) => t.tinta === TINTA.tinta && t.ancho !== Math.round(0.8 * u));
      expect([mano.length > 1, gesto.length > 1]).toEqual([true, true]);
      expect(Math.min(...mano.flatMap((a) => gesto.map((b) => separa(a, b)))), `${nivel} ${lado} ${cara}`).toBeGreaterThan(1);
    }
  });

  it("el brazo que saluda sale de atrás del cuerpo, con cualquier ropa: su hombro no queda como una pieza suelta sobre el pecho", () => {
    for (const nivel of NIVELES) for (const cuerpo of PIEZAS.cuerpos) for (const lado of PIEZAS.lados) for (const pose of [undefined, { sube: 0 }]) {
      const { trazos } = hacer({ cuerpo, lado }, nivel, "saluda", pose), u = nivel === "grande" ? 10 : 3, que = `${nivel} ${cuerpo} ${lado}`;
      const mangas = trazos.flatMap((t, i) => (t.tinta % SOMBRA === TINTA.ropa && (t.ancho ?? 0) > 5 * u ? [i] : [])), pecho = trazos.findIndex((t) => t.tinta % SOMBRA === TINTA.ropa && !t.ancho);
      expect(mangas.length, que).toBeGreaterThan(0);
      expect(Math.max(...mangas), que).toBeLessThan(pecho);
      // La mano, en cambio, va delante de todo.
      const ultimo = (va: (t: Trazo) => boolean): number => trazos.reduce((n, t, i) => (va(t) ? i : n), -1);
      expect(ultimo((t) => t.tinta === TINTA.piel && !!t.ancho), que).toBeGreaterThan(ultimo((t) => !t.ancho && (t.tinta % SOMBRA === TINTA.pelo || t.tinta % SOMBRA === TINTA.ropa)));
    }
  });

  it("el marco de la pose alcanza: ni la mano ni el codo se cortan, con ningún gorro", () => {
    for (const nivel of NIVELES) for (const pelo of PIEZAS.pelos) for (const sube of [0, 0.3, 0.5, 0.8, 1]) {
      const { lado, bordes } = hacer({ pelo, cuerpo: "campera" }, nivel, "rie", { sube });
      for (const { d, ancho } of bordes) {
        const { x0, x1, y0 } = cajaDe(puntosDe(d).flat());
        expect([x0 - ancho / 2 >= 0, x1 + ancho / 2 <= lado, y0 - ancho / 2 >= 0], `${nivel} ${pelo} ${sube}`).toEqual([true, true, true]);
      }
    }
  });

  it("quien saluda levanta una sola mano, del lado que le toca, y se ve entera", () => {
    for (const lado of PIEZAS.lados) for (const nivel of NIVELES) {
      const g = hacer({ lado, cuerpo: "buzo" }, nivel, "saluda"), quieta = hacer({ lado, cuerpo: "buzo" }, nivel), s = lado === "derecha" ? -1 : 1;
      const altos = (d: Dibujo): Punto[] => enUnidades(d, d.trazos.filter((t) => t.ancho && t.tinta % SOMBRA === TINTA.piel), VISTA.quieta).filter(([x, y]) => Math.abs(x) > 16.5 && y > 33);
      expect(altos(quieta)).toEqual([]);
      const mano = altos(g);
      expect(mano.length, `${lado} ${nivel}`).toBeGreaterThan(0);
      for (const [x] of mano) expect(x * s).toBeGreaterThan(0);
      expect(Math.max(...mano.map(([x]) => Math.abs(x)))).toBeLessThan(24);
    }
  });

  it("de cuerpo entero también saluda, y se apoya en el piso", () => {
    const g = hacer({ cuerpo: "buzo" }, "grande", "saluda", { sube: 0, cara: "saluda" }), v = enUnidades(g, g.trazos, VISTA.grande), pies = enUnidades(g, deTinta(g, TINTA.zapato, TINTA.suela), VISTA.grande);
    expect(pies.length).toBeGreaterThan(0);
    expect(Math.min(...v.map(([, y]) => y))).toBeGreaterThan(-0.5);
    expect(Math.min(...pies.map(([, y]) => y))).toBeLessThan(2);
  });
});
