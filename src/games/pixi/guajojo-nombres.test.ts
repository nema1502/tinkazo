import { describe, expect, it, vi } from "vitest";
import { writeStory } from "../drama";
import { Noche, cabezasEn, entradaVacia, ordenDeLlegada, plazaDe } from "../tres/guajojo-3d-mapa";
import { corridaDe, llenarEntrada } from "./guajojo-entrada";
import { ajustarEnRenglones } from "../nombres";
import { DURA_TURNO, POR_CUADRO, cajaDeCara, elAveSeTapa, listaDeLaNoche, nombresDeLaTanda, nombresDelTurno, turnosDeLaNoche, turnosDeMuchos, type MideFicha, type RatoDeLista, type Recuadro, type Turno, type TurnosDeNombres } from "./guajojo-nombres";
import { enPieEn, faseDe, planGuajojo, tandaDeLista, xDe, type Ciclo, type Datos } from "./guajojo-plan";
import { pasaPor, puntaDe } from "./guajojo-fichas";
import { callanTras, salidaEn } from "./guajojo-salida";
import { azarDe, sembrar } from "./kit/azar";
import type { Contexto } from "./kit/tipos";

/** Tres filas de seis personas que se saltean, cada una con su cara y la ficha de su nombre arriba de la cabeza. */
const FILAS = 3, POR_FILA = 6, n = FILAS * POR_FILA, todas = Array.from({ length: n }, (_, i) => i);
const lugar = (i: number): { x: number; y: number } => ({ x: 100 + (i % POR_FILA) * 120 + (Math.floor(i / POR_FILA) % 2) * 60, y: 200 + Math.floor(i / POR_FILA) * 55 });
const cara = (i: number): Recuadro => ({ x: lugar(i).x - 18, y: lugar(i).y + 14, w: 36, h: 32 });
const ficha = (i: number): Recuadro => ({ x: lugar(i).x - 75, y: lugar(i).y - 30, w: 150, h: 30 });
const cruza = (a: Recuadro, b: Recuadro): boolean => a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
/** Cuánto de `b` tapa `a`, de 0 a 1. */
const tapa = (a: Recuadro, b: Recuadro): number => (cruza(a, b) ? ((Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x)) * (Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y))) / (b.w * b.h) : 0);
const sala: Omit<Turno, "vivos"> = { caras: todas.map(cara), ficha, alPie: () => 110, renglon: 30, vedas: [], ancho: 900, piso: 500 };
const caja = (p: { i: number; corre: number; baja: number }): Recuadro => ({ ...ficha(p.i), x: ficha(p.i).x + p.corre, y: ficha(p.i).y + p.baja });

describe("la cara del ave", () => {
  it("de noche ningún nombre la tapa, y desde que amanece tampoco empuja lejos el nombre de quien quedó en vela", () => {
    for (const fase of ["llamada", "lista", "canto", "silencio", "crac"]) expect(elAveSeTapa(fase, false), fase).toBe(true);
    const d = nocheDe(12, [4], 1);
    expect(faseDe(d, d.tAmanecer0 + 0.2).fase).toBe("amanecer");
    expect(elAveSeTapa(faseDe(d, d.tAmanecer0 + 0.2).fase, false)).toBe(false);
    expect(elAveSeTapa("amanecer", true)).toBe(false);
  });
});

describe("los nombres de un turno", () => {
  it("ninguna ficha le tapa la cara a otra persona ni pisa a otra ficha, y siempre hay alguna", () => {
    for (let k = 0; k < n; k++) {
      const van = nombresDelTurno([...todas.slice(k), ...todas.slice(0, k)], [], 8, sala);
      expect(van.length).toBeGreaterThan(0);
      expect(van.length).toBeLessThanOrEqual(8);
      for (const p of van) {
        for (const j of todas) if (j !== p.i && tapa(caja(p), cara(j)) > 0.151) throw new Error(`desde ${k}: el nombre de ${p.i} tapa a ${j}`);
        for (const q of van) if (q.i !== p.i) expect(cruza(caja(p), caja(q))).toBe(false);
      }
    }
  });

  it("si ninguno tiene lugar, a quien le falta ver el suyo le sale igual, donde menos tapa", () => {
    // Una ficha que ocupa toda la pantalla, sin lugar abajo: arriba de la primera fila no hay nadie, y arriba de la última están todos.
    const ancha = { ...sala, piso: 0, ficha: (i: number): Recuadro => ({ x: 0, y: lugar(i).y - 30, w: 900, h: 30 }) };
    expect(nombresDelTurno([12, 6], [], 8, ancha)).toEqual([]);
    expect(nombresDelTurno([12, 6, 0], [12, 6, 0], 1, ancha)).toEqual([{ i: 0, corre: 0, baja: 0 }]);
    expect(nombresDelTurno([12, 6], [12, 6], 8, ancha)).toHaveLength(1);
  });

  it("no tapa lo que no se tapa, ni se va de la pantalla", () => {
    const una = nombresDelTurno([2], [2], 8, { ...sala, caras: [], vedas: [{ x: 330, y: 160, w: 90, h: 50 }] });
    expect(una).toHaveLength(1);
    expect(cruza(caja(una[0]!), { x: 330, y: 160, w: 90, h: 50 })).toBe(false);
    const borde = nombresDelTurno([0], [0], 8, { ...sala, caras: [], ficha: () => ({ x: -40, y: 100, w: 150, h: 30 }) });
    expect(borde[0]?.corre).toBe(40);
  });

  it("con lugar de sobra salen todos hasta el tope, y sin nadie no sale ninguno", () => {
    const suelta = { ...sala, caras: [], ancho: 9999, ficha: (i: number): Recuadro => ({ x: i * 200, y: 0, w: 150, h: 30 }) };
    expect(nombresDelTurno([0, 1, 2, 3], [], 3, suelta).map((p) => p.i)).toEqual([0, 1, 2]);
    expect(nombresDelTurno([], [], 8, suelta)).toEqual([]);
    expect(nombresDelTurno([0], [0], 8, { ...suelta, ficha: () => null })).toEqual([]);
  });
});

describe("los nombres de una tanda del principio", () => {
  it("salen todos, cada uno en su renglón, sin taparle la cara a otra persona", () => {
    // Con agua arriba de la primera fila.
    const conAgua = { ...sala, caras: todas.map((i) => ({ ...cara(i), y: cara(i).y + 300 })), ficha: (i: number) => ({ ...ficha(i), y: ficha(i).y + 300 }), piso: 800 };
    for (let k = 0; k < 3; k++) {
      const quienes = todas.filter((i) => i % 3 === k), van = nombresDeLaTanda(quienes, conAgua), donde = (p: (typeof van)[number]): Recuadro => ({ ...caja(p), y: caja(p).y + 300 });
      expect(van.map((p) => p.i).sort((a, b) => a - b)).toEqual(quienes);
      for (const p of van) {
        for (const j of todas) if (j !== p.i) expect(tapa(donde(p), conAgua.caras[j]!), `el de ${p.i} sobre ${j}`).toBeLessThanOrEqual(0.151);
        for (const q of van) if (q.i !== p.i) expect(cruza(donde(p), donde(q)), `${p.i} y ${q.i}`).toBe(false);
      }
    }
  });
});

/* ------------------------------------------------------------ con el plan de verdad */
const RONDA = "6e049991d7e23bdc566d3adfff08cd81798c644bc54dd5daa18eb0a8938b2829";
function nocheDe(cuantas: number, ganadores: number[], semilla: number): Datos {
  const rng = sembrar(semilla), ronda = RONDA.replace(/^.{8}/, semilla.toString(16).padStart(8, "0"));
  const c: Contexto = {
    nombres: Array.from({ length: cuantas }, (_, i) => `Persona ${i}`), ganadores, ronda, rng, idioma: "es", txt: (clave) => clave,
    azar: (etiqueta) => azarDe(ronda, etiqueta), historia: (actores, ganador) => writeStory(rng, actores, ganador),
  };
  return planGuajojo(c).datos;
}
const LARGO = "Daniela Gutierrez", PANTALLAS = [
  { w: 1280, h: 720, u: 1, tope: 8, techo: 84, piso: 611, contador: { x: 0, y: 92, w: 300, h: 80 } },
  { w: 390, h: 844, u: 390 / 420, tope: 5, techo: 102, piso: 723, contador: { x: 0, y: 110, w: 280, h: 80 } },
] as const;
type Pantalla = Parameters<typeof turnosDeLaNoche>[3];
/** Lo que mide la ficha del estadio: hasta unas veinte letras por renglón, y cada renglón de más la hace más alta. */
const mideDe = (nombres: readonly string[], u: number): MideFicha => (i) => {
  const { lineas } = ajustarEnRenglones(nombres[i]!, 269 * u, (s) => 11 * u * s.length, 1);
  return { w: (11 * Math.max(...lineas.map((s) => s.length)) + 52) * u, h: (42 + 25 * (lineas.length - 1)) * u };
};
/** La lista ya armada. Con ese reloj, cada cuadro le alcanza para un solo paso. */
function lista(...[d, noche, mide, p]: Parameters<typeof listaDeLaNoche>): ReturnType<typeof listaDeLaNoche>["en"] {
  const { en, adelanta } = listaDeLaNoche(d, noche, mide, p);
  let t = 0;
  for (let k = 0; k < 9999; k++) adelanta(() => (t += POR_CUADRO));
  return en;
}
const primerRato = (d: Datos, en: ReturnType<typeof lista>): RatoDeLista => (en(d.tLista0 - 1.09) ?? en(d.tLista0))!;
function armar(d: Datos, p: Pantalla): { noche: Noche; turnos: () => TurnosDeNombres } {
  const cantos = d.ciclos.length, noche = new Noche(plazaDe(ordenDeLlegada(d.x0, corridaDe(d)), p.w / p.h, cantos), cantos, d.x0.map((_, i) => (i % 2 ? 1 : -1)));
  noche.contar(cantos - 1, (c) => d.cicloDe.map((x) => x >= 0 && x < c));
  return { noche, turnos: () => turnosDeLaNoche(d, noche, mideDe(d.x0.map(() => LARGO), p.u), p) };
}
const primero = (d: Datos): number => Math.floor((d.ciclos[0] as Ciclo).t0 / DURA_TURNO), ultimo = (d: Datos): number => Math.floor(((d.ciclos.at(-1) as Ciclo).t0 - 0.6) / DURA_TURNO);

describe("la lista del principio", () => {
  const CELULARES: readonly [Pantalla, Pantalla] = [PANTALLAS[1], { w: 360, h: 640, u: 640 / 900, tope: 5, techo: 102, piso: 527, contador: { x: 0, y: 95, w: 260, h: 108 } }];
  /** Cada rato de la lista de esa noche, mirado al empezar, en el medio y al terminar: dónde cae cada nombre y dónde está cada cara. */
  function* ratosDe(d: Datos, p: Pantalla, ...nombres: string[]) {
    const { noche } = armar(d, p), mide = mideDe(d.x0.map((_, i) => nombres[i % nombres.length]!), p.u), en = lista(d, noche, mide, p), e = entradaVacia(d.n, [], [], d.ciclos.length);
    // En un celular parado, el primero empieza antes que la lista.
    for (let desde = primerRato(d, en).desde; desde < d.tLista1 - 1e-6; desde = en(desde + 1e-6)!.hasta) for (const parte of [0.01, 0.5, 0.99]) {
      const rato = en(desde + 1e-6)!, t = rato.desde + parte * (rato.hasta - rato.desde);
      expect(en(t)).toBe(rato);
      llenarEntrada(e, d, t, -1, (i) => xDe(d, i, t));
      const { gente } = cabezasEn(e, noche, p.w, p.h);
      yield { t, parte, rato, gente, van: rato.van.map((q) => {
        const de = gente[q.i]!, { w, h } = mide(q.i);
        return { ...q, de, caja: { x: q.x - w / 2, y: q.y - h, w, h } };
      }) };
    }
  }

  it("a todos se les lee el suyo, y casi ninguno queda sobre la cara de otra persona", () => {
    // También con nombres de diecisiete letras para todos, que es lo peor: en un celular entra uno solo por renglón.
    let tapan = 0, antes = 0, total = 0;
    for (const p of [PANTALLAS[0], ...CELULARES]) for (const nombre of ["Mariana Rojas", LARGO]) for (const cuantas of [5, 12, 18, 24]) for (let s = 1; s <= 4; s++) {
      const d = nocheDe(cuantas, [3], s), vistos = new Set<number>();
      for (const { t, van, gente } of ratosDe(d, p, nombre)) {
        const tanda = tandaDeLista(d, t);
        for (const { i, caja, de } of van) {
          if (p.w > p.h) expect(tanda).toContain(i);
          vistos.add(i);
          total++;
          if (gente.some((o, j) => !!o && j !== i && tapa(caja, cajaDeCara(o, true)) > 0.151)) tapan++;
          // Como iba: arriba de su cabeza y nada más.
          if (gente.some((o, j) => !!o && j !== i && tapa({ ...caja, x: de.x - caja.w / 2, y: de.y - caja.h }, cajaDeCara(o, true)) > 0.151)) antes++;
        }
      }
      expect(vistos.size).toBe(cuantas);
    }
    expect(antes / total).toBeGreaterThan(0.4);
    expect(tapan / total, `${tapan} de ${total}, antes ${antes}`).toBeLessThan(0.02);
  });

  it("se sabe de quién es cada uno: pegado a su cabeza o con una punta hasta ella, de un color que no lleva otro cerca", () => {
    for (const [p, tope, lejos] of [[PANTALLAS[0], 8, 4], [CELULARES[0], 6, 8], [CELULARES[1], 6, 8]] as const) {
      const largos: number[] = [];
      let atras = 0, total = 0, ajenos = 0, senalan = 0;
      for (const cuantas of [2, 3, 4, 5, 12, 18, 24]) for (let s = 1; s <= 4; s++) for (const { parte, rato, van, gente } of ratosDe(nocheDe(cuantas, [1], s), p, "Mariana Rojas")) {
        if (parte !== 0.5) continue;
        const caso = `${p.w}, ${cuantas} personas, semilla ${s}, a los ${rato.desde}`;
        expect(van.length, caso).toBeLessThanOrEqual(tope);
        expect(van.map((q) => q.marca), caso).toEqual(van.map((_, k) => k));
        for (const q of van) {
          const [x0, y0, x1, y1] = puntaDe(q.caja, q.de), largo = Math.hypot(x1 - x0, y1 - y0) / (42 * p.u);
          expect(q.punta, `${caso}: el de ${q.i} a ${largo}`).toBe(largo > 0.3);
          expect(largo, caso).toBeLessThan(lejos);
          total++;
          largos.push(largo);
          if (gente.some((o, j) => !!o && j !== q.i && tapa(q.caja, { x: o.x - 0.2 * o.alto, y: o.y + 0.54 * o.alto, w: 0.4 * o.alto, h: 0.46 * o.alto }) > 0.3)) ajenos++;
          // A los pies de alguien que está justo detrás de la cabeza de otra persona, el nombre señala a esa.
          if (y1 > q.de.y + 1 && gente.some((o, j) => !!o && j !== q.i && Math.abs(x1 - o.x) < 0.2 * o.alto && y1 > o.y && y1 < o.y + 0.5 * o.alto)) senalan++;
          if (q.punta && van.some((o) => o.i !== q.i && pasaPor([x0, y0, x1, y1], o.caja))) atras++;
        }
      }
      largos.sort((a, b) => a - b);
      expect(atras / total, `${p.w}: ${atras} de ${total} pasan por atrás de otro nombre`).toBeLessThan(0.2);
      expect(largos[largos.length >> 1], `${p.w}`).toBeLessThan(3);
      expect(senalan / total, `${p.w}: ${senalan} de ${total} señalan la cabeza de otra persona`).toBeLessThan(0.01);
      expect(ajenos / total, `${p.w}: ${ajenos} de ${total} quedan sobre el cuerpo de otra persona`).toBeLessThan(0.03);
    }
  });

  it("con nombres que van en dos y tres renglones, ninguno queda arriba de otro ni se va de la pantalla", () => {
    const TRES = "Maximiliano Santisteban Fernández de Córdova Villarroel", DOS = "María Fernández de Córdova";
    // La ficha de tres renglones mide de verdad el doble de alto.
    expect(mideDe([TRES], 1)(0).h).toBeGreaterThan(1.9 * mideDe(["Wara"], 1)(0).h);
    for (const p of [PANTALLAS[0], ...CELULARES]) for (const nombres of [[TRES, "Wara", DOS, "Mariana Rojas"], [DOS], [TRES, DOS]]) for (const cuantas of [2, 5, 8, 24]) for (const s of [1, 2]) {
      const vistos = new Set<number>(), caso = `${p.w}, ${cuantas} personas, semilla ${s}, ${nombres.length} nombres`;
      for (const { van } of ratosDe(nocheDe(cuantas, [1], s), p, ...nombres)) for (const a of van) {
        vistos.add(a.i);
        for (const b of van) if (b.i !== a.i) expect(cruza(a.caja, b.caja), `${caso}: ${a.i} y ${b.i}`).toBe(false);
        expect(a.caja.y, caso).toBeGreaterThanOrEqual(p.techo);
        expect(a.caja.y + a.caja.h, caso).toBeLessThanOrEqual(p.piso);
        expect(a.caja.x, caso).toBeGreaterThanOrEqual(0);
        expect(a.caja.x + a.caja.w, caso).toBeLessThanOrEqual(p.w);
      }
      expect(vistos.size, caso).toBe(cuantas);
    }
  });

  it("se arma de a poco, sin trabar ningún cuadro: preguntar qué se lee no calcula nada, y cada paso es corto", () => {
    for (const p of [PANTALLAS[0], ...CELULARES]) for (const cuantas of [2, 4, 8, 9, 16, 24]) {
      const caso = `${p.w}, ${cuantas} personas`, d = nocheDe(cuantas, [1], 2), { noche } = armar(d, p), { en, adelanta } = listaDeLaNoche(d, noche, mideDe(d.x0.map((_, i) => (i % 3 ? LARGO : "Maximiliano Santisteban Fernández de Córdova")), p.u), p);
      // Si a un equipo flojo no le alcanzó el tiempo, el nombre todavía no sale. No se calcula de golpe lo que falta.
      for (let t = 0; t < d.tLista1; t += 0.1) expect(en(t), caso).toBeNull();
      const cuenta = vi.spyOn(Math, "max");
      let hora = 0, pasos = 0, junto = 0, total = 0;
      while (!en(d.tLista1 - 0.01) && pasos < 9999) {
        cuenta.mockClear();
        adelanta(() => (hora += POR_CUADRO));
        pasos++;
        total += cuenta.mock.calls.length;
        junto = Math.max(junto, cuenta.mock.calls.length);
      }
      cuenta.mockRestore();
      expect(pasos, caso).toBeLessThan(9999);
      // Con mucha gente, ningún paso hace más que una parte chica de la cuenta.
      if (cuantas >= 8) expect(junto / total, `${caso}: ${junto} de ${total}`).toBeLessThan(0.04);
      expect(junto, caso).toBeLessThan(6000);
    }
  });

  it("en cada cuadro sigue mientras le quede tiempo, y ahí para", () => {
    const d = nocheDe(24, [1], 2), p = CELULARES[0], medidas = { cuantas: 0 }, mide = mideDe(d.x0.map(() => LARGO), p.u), { adelanta } = listaDeLaNoche(d, armar(d, p).noche, (i) => (medidas.cuantas++, mide(i)), p);
    let hora = 0;
    // Los primeros pasos miden una ficha cada uno. Este reloj avanza un milisegundo por mirada.
    adelanta(() => hora++);
    expect(medidas.cuantas).toBe(POR_CUADRO);
    adelanta(() => hora++);
    expect(medidas.cuantas).toBe(2 * POR_CUADRO);
  });

  it("cada persona sale en un rato y en uno solo, y la lista termina a la misma hora aunque en un celular vaya de a menos", () => {
    for (const p of [PANTALLAS[0], ...CELULARES]) for (let cuantas = 2; cuantas <= 24; cuantas++) for (const s of [1, 2]) {
      const d = nocheDe(cuantas, [1], s), salen: number[] = [];
      let hasta = -1;
      for (const { parte, rato } of ratosDe(d, p, "Mariana Rojas")) if (parte === 0.5) {
        if (hasta >= 0) expect(rato.desde).toBeCloseTo(hasta, 6);
        // Cada nombre, también el del último rato, se lee un segundo o más.
        expect(rato.hasta - rato.desde, `${p.w}, ${cuantas} personas`).toBeGreaterThan(0.999);
        expect(rato.desde).toBeGreaterThan(d.tLista0 - (p.w < p.h ? 1.11 : 0.01));
        hasta = rato.hasta;
        salen.push(...rato.van.map((q) => q.i));
      }
      expect(hasta).toBeCloseTo(d.tLista1, 6);
      expect(salen.sort((a, b) => a - b), `${p.w}, ${cuantas} personas, semilla ${s}`).toEqual(d.x0.map((_, i) => i));
    }
  });

  it("quedan en el mismo lugar aunque el primer cuadro de cada rato llegue tarde", () => {
    for (const p of [PANTALLAS[0], CELULARES[0]]) for (const s of [1, 2, 3]) {
      const d = nocheDe(24, [3], s), { noche } = armar(d, p), hacer = () => lista(d, noche, mideDe(d.x0.map(() => LARGO), p.u), p), a = hacer(), b = hacer();
      for (let t = primerRato(d, a).desde + 0.01; t < d.tLista1; t = a(t)!.hasta + 0.01) expect(b(a(t)!.hasta - 0.01)).toEqual(a(t));
    }
  });
});

describe("los nombres de la noche en vela", () => {
  for (const p of PANTALLAS) it(`a todos los que siguen en vela se les ve el nombre antes del último canto, en ${p.w} por ${p.h}`, () => {
    for (const cuantas of [8, 12, 18, 24]) for (let s = 1; s <= 12; s++) {
      const d = nocheDe(cuantas, [3, 5, 7].slice(0, 1 + (s % 3)), s), turnos = armar(d, p).turnos(), vistos = new Set<number>();
      for (let k = primero(d); k <= ultimo(d); k++) for (const q of turnos.en(k)) vistos.add(q.i);
      expect(enPieEn(d, (d.ciclos.at(-1) as Ciclo).t0).filter((i) => !vistos.has(i)), `con ${cuantas} y la semilla ${s}`).toEqual([]);
    }
  });

  it("casi ninguno le tapa la cara a otra persona: solo uno por turno, y solo mientras a alguien le falte ver el suyo", () => {
    for (const p of PANTALLAS) for (const cuantas of [12, 24]) for (let s = 1; s <= 6; s++) {
      const d = nocheDe(cuantas, [3], s), { noche, turnos } = armar(d, p), son = turnos(), vistos = new Set<number>(), e = entradaVacia(cuantas, [], [], d.ciclos.length);
      for (let k = primero(d); k <= ultimo(d); k++) {
        const t = k * DURA_TURNO, falta = enPieEn(d, t).some((i) => !vistos.has(i));
        llenarEntrada(e, d, t, -1, (i) => xDe(d, i, t));
        const { gente } = cabezasEn(e, noche, p.w, p.h);
        const tapan = son.en(k).filter((q) => {
          vistos.add(q.i);
          const g = gente[q.i]!, { w, h } = mideDe([LARGO], p.u)(0), r = { x: g.x + q.corre - w / 2, y: g.y + q.baja - h, w, h };
          return gente.some((o, j) => !!o && j !== q.i && tapa(r, cajaDeCara(o, e.gente[j]!.hace < 0)) > 0.151);
        });
        expect(tapan.length, `${cuantas} personas, semilla ${s}, turno ${k}`).toBeLessThanOrEqual(falta ? 1 : 0);
      }
    }
  });

  it("con mucha gente, a menos personas que antes se les pasa la noche sin ver su nombre, y ninguno sale mientras a alguien se le apaga la vela", () => {
    for (const cuantas of [30, 40, 69, 100, 200]) for (const tope of [5, 8]) {
      let sin = 0, antes = 0;
      for (let s = 1; s <= 8; s++) {
        const d = nocheDe(cuantas, [3], s), en = turnosDeMuchos(d, tope), desde = (d.ciclos[0] as Ciclo).t0, hasta = (d.ciclos.at(-1) as Ciclo).t0;
        const seLeyo = new Map<number, number>(), conLaFila = new Map<number, number>();
        for (let t = desde; t < hasta; t += 0.05) {
          const vivos = enPieEn(d, t), van = salidaEn(d, t, callanTras(cuantas)) ? [] : en(t).filter((i) => vivos.includes(i)), B = Math.max(1, Math.ceil(vivos.length / tope));
          expect(van.length).toBeLessThanOrEqual(tope);
          for (const i of van) seLeyo.set(i, (seLeyo.get(i) ?? 0) + 0.05);
          // Como era: por el lugar en la fila, sin parar nunca.
          vivos.forEach((i, j) => void (j % B === Math.floor(t / DURA_TURNO) % B && conLaFila.set(i, (conLaFila.get(i) ?? 0) + 0.05)));
        }
        // Se cuenta a quien lo tuvo a la vista medio segundo.
        const faltan = (m: Map<number, number>): number => Array.from({ length: cuantas }, (_, i) => i).filter((i) => (m.get(i) ?? 0) < 0.5).length;
        sin += faltan(seLeyo);
        antes += faltan(conLaFila);
      }
      expect.soft(sin, `con ${cuantas}, de a ${tope}: antes ${antes} de ${8 * cuantas}`).toBeLessThanOrEqual(antes);
    }
  });

  it("los turnos con mucha gente son los mismos aunque no se dibuje cada cuadro", () => {
    const d = nocheDe(69, [3], 2), seguido = turnosDeMuchos(d, 8), t = (d.ciclos.at(-1) as Ciclo).t0 - 1;
    for (let u = (d.ciclos[0] as Ciclo).t0; u < t; u += 0.1) seguido(u);
    expect(turnosDeMuchos(d, 8)(t)).toEqual(seguido(t));
    expect(seguido(t).length).toBeGreaterThan(0);
  });

  it("los nombres de un turno son los mismos aunque los de antes no se hayan dibujado", () => {
    for (const p of PANTALLAS) {
      const d = nocheDe(18, [3], 4), { turnos } = armar(d, p), seguido = turnos(), todos = Array.from({ length: ultimo(d) - primero(d) }, (_, k) => seguido.en(primero(d) + k));
      expect(todos.some((v) => v.length > 0)).toBe(true);
      for (const k of [3, 9, todos.length - 1]) expect(turnos().en(primero(d) + k)).toEqual(todos[k]);
    }
  });
});
