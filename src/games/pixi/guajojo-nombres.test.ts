import { describe, expect, it, vi } from "vitest";
import { writeStory } from "../drama";
import { Noche, amanecerEn, cabezasEn, entradaVacia, ordenDeLlegada, plazaDe } from "../tres/guajojo-3d-mapa";
import { corridaDe, llenarEntrada } from "./guajojo-entrada";
import { ajustarEnRenglones, cuantosSeNombran } from "../nombres";
import { DURA_TURNO, POR_CUADRO, cajaDeCabezaDelAve, cajaDeCara, elAveSeTapa, listaDeLaNoche, nombresDeLaTanda, nombresDelAmanecer, nombresDelTurno, quienesAlAmanecer, sitioDelMedio, turnosDeLaNoche, turnosDeMuchos, type Anotada, type MideFicha, type RatoDeLista, type Recuadro, type Turno, type TurnosDeNombres } from "./guajojo-nombres";
import { T_AMANECER, enPieEn, faseDe, planGuajojo, tandaDeLista, xDe, type Ciclo, type Datos } from "./guajojo-plan";
import { guardiaNombre } from "./encuadre";
import { pasaPor, puntaDe, seCruzan } from "./guajojo-fichas";
import { callanTras, salidaEn } from "./guajojo-salida";
import { azarDe, sembrar } from "./kit/azar";
import { letraMinima } from "./letra";
import { DE_SIEMPRE } from "./cartel-de-varios";
import { altoCartelDe, centroCartel } from "./stage-cartel";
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
/** Lo que mide la ficha del estadio: hasta unas veinte letras por renglón, y cada renglón de más la hace más alta. La corta lleva el nombre y la inicial. */
const mideDe = (nombres: readonly string[], u: number): MideFicha => (i, corto) => {
  const { lineas } = ajustarEnRenglones(corto ? nombres[i]!.replace(/ (.).*$/u, " $1.") : nombres[i]!, 269 * u, (s) => 11 * u * s.length, 1);
  return { w: (11 * Math.max(...lineas.map((s) => s.length)) + 52) * u, h: (42 + 25 * (lineas.length - 1)) * u };
};
/** La lista ya armada. Con ese reloj, cada cuadro le alcanza para un solo paso. */
function lista(...[d, noche, mide, p]: Parameters<typeof listaDeLaNoche>): ReturnType<typeof listaDeLaNoche>["en"] {
  const { en, adelanta } = listaDeLaNoche(d, noche, mide, p);
  let t = 0;
  for (let k = 0; k < 60000; k++) adelanta(() => (t += POR_CUADRO));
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
      const { gente, ave } = cabezasEn(e, noche, p.w, p.h);
      yield { t, parte, rato, gente, ave, van: rato.van.map((q) => {
        const de = gente[q.i]!, { w, h } = mide(q.i, q.corto);
        return { ...q, de, caja: { x: q.x - w / 2, y: q.y - h, w, h } };
      }) };
    }
  }

  it("a todos se les lee el suyo, y casi ninguno queda sobre la cara de otra persona", () => {
    // También con nombres de diecisiete letras para todos, que es lo peor: en un celular entra uno solo por renglón.
    let tapan = 0, enElMedio = 0, antes = 0, total = 0;
    for (const p of [PANTALLAS[0], ...CELULARES]) for (const nombre of ["Mariana Rojas", LARGO]) for (const cuantas of [5, 12, 18, 24]) for (let s = 1; s <= 4; s++) {
      const d = nocheDe(cuantas, [3], s), vistos = new Set<number>();
      for (const { t, parte, van, gente } of ratosDe(d, p, nombre)) {
        const tanda = tandaDeLista(d, t);
        for (const { i, caja, de } of van) {
          if (p.w > p.h) expect(tanda).toContain(i);
          vistos.add(i);
          total++;
          if (gente.some((o, j) => !!o && j !== i && tapa(caja, cajaDeCara(o, true)) > 0.151)) {
            tapan++;
            if (parte === 0.5) enElMedio++;
          }
          // Como iba: arriba de su cabeza y nada más.
          if (gente.some((o, j) => !!o && j !== i && tapa({ ...caja, x: de.x - caja.w / 2, y: de.y - caja.h }, cajaDeCara(o, true)) > 0.151)) antes++;
        }
      }
      expect(vistos.size).toBe(cuantas);
    }
    expect(antes / total).toBeGreaterThan(0.4);
    expect(tapan / total, `${tapan} de ${total}, antes ${antes}`).toBeLessThan(0.025);
    // Los que quedan rozan al empezar o al terminar su rato, cuando la cámara todavía se mueve.
    expect(enElMedio).toBe(0);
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

  it("en un celular se sigue cada punta: casi ninguna pasa por atrás de otro nombre ni se cruza con otra", () => {
    // Con el apellido entero pasaba en la mitad de los ratos con 12 y 18 personas, y en casi todos con 24.
    for (const p of CELULARES) for (const [cuantas, tope] of [[12, 0.15], [18, 0.15], [24, 0.45]] as const) {
      let feos = 0, ratos = 0;
      for (let s = 1; s <= 6; s++) for (const { parte, van, ave } of ratosDe(nocheDe(cuantas, [1], s), p, "Mariana Rojas", LARGO, "Jorge Valdivia", "Ana Cruz")) if (parte === 0.5) {
        const con = van.filter((q) => q.punta).map((q) => ({ i: q.i, va: puntaDe(q.caja, q.de) }));
        expect(van.every((q) => q.corto)).toBe(true);
        // Ni le pasa por la cara al ave.
        for (const a of con) expect(pasaPor(a.va, cajaDeCabezaDelAve(ave!)), `${p.w}, ${cuantas} personas, semilla ${s}: la de ${a.i}`).toBe(false);
        ratos++;
        if (con.some((a) => van.some((o) => o.i !== a.i && pasaPor(a.va, o.caja)) || con.some((b) => b.i > a.i && seCruzan(a.va, b.va)))) feos++;
      }
      expect(feos / ratos, `${p.w}, ${cuantas} personas: ${feos} de ${ratos} ratos`).toBeLessThan(tope);
    }
  });

  it("en un celular con mucha gente los nombres quedan cerca de su dueño, y la lista ya sirve antes de probar otros repartos", () => {
    // Antes, con 24, en más de la mitad de los ratos había un nombre a más de cuatro renglones, una punta cruzada u otra por atrás de un nombre.
    for (const [p, tope18, tope24] of [[CELULARES[0], 0.25, 0.5], [CELULARES[1], 0.05, 0.25]] as const) for (const [cuantas, tope] of [[18, tope18], [24, tope24]] as const) {
      let dificiles = 0, ratos = 0;
      for (let s = 1; s <= 12; s++) for (const { parte, van } of ratosDe(nocheDe(cuantas, [1], s), p, "Mariana Rojas", LARGO, "Jorge Valdivia", "Ana Cruz")) if (parte === 0.5) {
        const con = van.map((q) => ({ i: q.i, punta: q.punta, caja: q.caja, va: puntaDe(q.caja, q.de) }));
        ratos++;
        if (con.some(({ i, punta, va }) => Math.hypot(va[2] - va[0], va[3] - va[1]) > 4 * 42 * p.u || (punta && con.some((o) => o.i !== i && (pasaPor(va, o.caja) || (o.punta && seCruzan(va, o.va))))))) dificiles++;
      }
      expect(dificiles / ratos, `${p.w}, ${cuantas} personas: ${dificiles} de ${ratos} ratos`).toBeLessThan(tope);
    }
    // Cada cuadro, un solo paso. Si la lista empieza con los otros repartos a medio probar, van los del primero y ya no cambian.
    const d = nocheDe(24, [1], 2), p = CELULARES[0], { noche } = armar(d, p), hacer = (pasos: number) => {
      const son = listaDeLaNoche(d, noche, mideDe(d.x0.map(() => LARGO), p.u), p);
      let hora = 0;
      for (let k = 0; k < pasos; k++) son.adelanta(() => (hora += POR_CUADRO));
      return son;
    };
    let pasos = 500;
    while (pasos < 60000 && !hacer(pasos).en(d.tLista0)) pasos += 500;
    const son = hacer(pasos), van = son.en(d.tLista0)!, reparto = son.reparto()!;
    for (let k = 0; k < 9999; k++) son.adelanta(() => 0);
    expect(son.en(d.tLista0)).toBe(van);
    expect(son.reparto()).toBe(reparto);
    expect(reparto.flatMap((r) => r.quienes).sort((a, b) => a - b)).toEqual(d.x0.map((_, i) => i));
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
      const caso = `${p.w}, ${cuantas} personas`, d = nocheDe(cuantas, [1], 2), { noche } = armar(d, p), hacer = () => listaDeLaNoche(d, noche, mideDe(d.x0.map((_, i) => (i % 3 ? LARGO : "Maximiliano Santisteban Fernández de Córdova")), p.u), p), { en, adelanta } = hacer(), otra = hacer();
      // Si a un equipo flojo no le alcanzó el tiempo, todavía no hay ninguno. No se calcula de golpe lo que falta.
      for (let t = 0; t < d.tLista1; t += 0.1) expect(otra.en(t), caso).toBeNull();
      const cuenta = vi.spyOn(Math, "max");
      let hora = 0, pasos = 0, junto = 0, total = 0;
      // Terminó cuando pasan muchos cuadros sin ninguna cuenta. Preguntar por la lista antes de tiempo la daría por empezada.
      for (let quietos = 0; quietos < 60 && pasos < 60000; quietos++) {
        cuenta.mockClear();
        adelanta(() => (hora += POR_CUADRO));
        pasos++;
        const van = cuenta.mock.calls.length;
        if (van) quietos = 0;
        total += van;
        if (van > junto) junto = van;
      }
      cuenta.mockRestore();
      expect(pasos, caso).toBeLessThan(60000);
      expect(en(d.tLista1 - 0.01), caso).not.toBeNull();
      // Con mucha gente, ningún paso hace más que una parte chica de la cuenta.
      if (cuantas >= 8) expect(junto / total, `${caso}: ${junto} de ${total}`).toBeLessThan(0.04);
      expect(junto, caso).toBeLessThan(6000);
    }
  });

  it("si no llega a tiempo, a cada persona se le lee igual el suyo, en su tanda y con su lugar o sobre su cabeza", () => {
    for (const p of [PANTALLAS[0], ...CELULARES]) for (const cuantas of [4, 9, 24]) for (const tarda of [0.4, 1.5, 3]) {
      const d = nocheDe(cuantas, [1], 2), { en, adelanta } = listaDeLaNoche(d, armar(d, p).noche, mideDe(d.x0.map(() => LARGO), p.u), p), vistos = new Map<number, number>();
      for (let t = d.tLista0 - 1.2; t < d.tLista1; t += 0.02) {
        // Lo mismo que hace el juego en cada cuadro.
        for (const i of en(t)?.van.map((q) => q.i) ?? tandaDeLista(d, t)) vistos.set(i, (vistos.get(i) ?? 0) + 0.02);
        if (t > d.tLista0 + tarda) for (let k = 0; k < 9999; k++) adelanta(() => 0);
      }
      const caso = `${p.w}, ${cuantas} personas, ${tarda} tarde`;
      expect(vistos.size, caso).toBe(cuantas);
      expect(Math.min(...vistos.values()), caso).toBeGreaterThan(0.95);
    }
  });

  it("si la pantalla cambia con la lista empezada, a cada persona le toca igual el suyo, una sola vez, y con su lugar en la pantalla nueva", () => {
    const [CEL, BAJO] = [CELULARES[0], { ...CELULARES[0], h: 760, piso: 640 }], ACOSTADO: Pantalla = { w: 844, h: 390, u: 390 / 720, tope: 0, techo: 83, piso: 282, contador: { x: 0, y: 88, w: 163, h: 44 } };
    for (const [antes, despues] of [[CEL, BAJO], [CEL, ACOSTADO], [BAJO, CEL]] as const) for (const cuantas of [12, 24]) for (const cambia of [-0.6, 0.3, 2]) for (const tarda of [0, 0.2]) {
      if (cuantas === 12 && cambia !== 0.3) continue;
      const d = nocheDe(cuantas, [1], 2), mide = mideDe(d.x0.map(() => LARGO), antes.u), vistos = new Map<number, number>(), caso = `${cuantas} personas, de ${antes.h} a ${despues.h} a los ${cambia}, tarda ${tarda}`;
      const listas = [listaDeLaNoche(d, armar(d, antes).noche, mide, antes)];
      for (let k = 0; k < 9999; k++) listas[0]!.adelanta(() => 0);
      let desde = Infinity, conLugar = 0, cuadros = 0;
      for (let t = d.tLista0 - 1.2; t < d.tLista1; t += 0.02) {
        if (t >= d.tLista0 + cambia && listas.length < 3) {
          // Dos veces seguidas, como cuando se gira el teléfono: la del medio no llega a dibujar ningún cuadro.
          for (let k = 0; k < 2; k++) listas.push(listaDeLaNoche(d, armar(d, despues).noche, mide, despues, listas.at(-1)!.reparto()));
          desde = t;
        }
        const son = listas.at(-1)!, van = son.en(t)?.van;
        for (const i of van?.map((q) => q.i) ?? son.leToca(t)) vistos.set(i, (vistos.get(i) ?? 0) + 0.02);
        if (t > desde + tarda + 0.03) {
          cuadros++;
          if (van) conLugar++;
        }
        if (t >= desde + tarda) for (let k = 0; k < 9999; k++) son.adelanta(() => 0);
      }
      expect(vistos.size, caso).toBe(cuantas);
      // Cada quien en su rato y en ninguno más: un segundo o algo más.
      expect(Math.min(...vistos.values()), caso).toBeGreaterThan(0.95);
      expect(Math.max(...vistos.values()), caso).toBeLessThan(1.6);
      expect(conLugar / cuadros, caso).toBe(1);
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
    for (const p of [PANTALLAS[0], ...CELULARES]) for (let cuantas = 2; cuantas <= 24; cuantas++) {
      const s = 1 + (cuantas % 2), d = nocheDe(cuantas, [1], s), salen: number[] = [];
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

describe("los nombres al amanecer", () => {
  it("mientras se busca dónde va cada uno están igual los de todas las personas que ganan", () => {
    const anotada = (i: number): Anotada => ({ i, corre: 0, baja: 0, x: 0, y: 0, punta: false, marca: 0 });
    expect(quienesAlAmanecer([1, 4, 6, 9], null, [])).toEqual([1, 4, 6, 9]);
    expect(quienesAlAmanecer([1, 4, 6, 9], null, [4, 9, 1])).toEqual([1, 4, 6, 9]);
    // Con el golpe, el del primer premio va último: busca lugar entre los que ya están.
    expect(quienesAlAmanecer([1, 4, 6, 9], [9, 4, 1, 6].map(anotada), [4, 9, 1])).toEqual([9, 1, 6, 4]);
    // El segundo y el tercero están siempre, aunque ganen más personas que las que se leen.
    expect(quienesAlAmanecer([1, 4, 6, 9], [9, 1, 6].map(anotada), [4, 12, 1])).toEqual([9, 1, 6, 12, 4]);
    expect(quienesAlAmanecer([1, 4, 6, 9], [9, 1, 6].map(anotada), [])).toEqual([9, 1, 6]);
    // A quien no le quedó ningún lugar va sobre su cabeza, y con el golpe también.
    expect(quienesAlAmanecer([1, 4, 6, 9], [9, 6].map(anotada), [], [1, 4])).toEqual([9, 6, 1, 4]);
    expect(quienesAlAmanecer([4, 1, 6, 9], [9, 6].map(anotada), [4, 1, 6], [1, 4])).toEqual([9, 6, 1, 4]);
    expect(quienesAlAmanecer([1, 4, 6, 9], [], [], [1, 4, 6, 9])).toEqual([1, 4, 6, 9]);
  });

  /** Con `premios` ganadores entre `cuantas` personas: los nombres ya armados, dónde quedan, y dónde está la gente. */
  function amanece(cuantas: number, premios: number, s: number, p: Pantalla, mide: MideFicha, cambia: (d: Datos) => Datos = (d) => d) {
    const d = cambia(nocheDe(cuantas, Array.from({ length: premios }, (_, j) => (j * 7 + s) % cuantas), s)), { noche } = armar(d, p), e = entradaVacia(cuantas, [], [], d.ciclos.length), t = d.tAmanecer0 + T_AMANECER - 0.01;
    const son = nombresDelAmanecer(d, noche, mide, p);
    let pasos = 0, hora = 0;
    for (; pasos < 99999 && !son.van(); pasos++) son.adelanta(() => (hora += POR_CUADRO));
    llenarEntrada(e, d, t, -1, (i) => xDe(d, i, t));
    const { gente, medio } = amanecerEn(e, noche, p.w, p.h), donde = (q: Anotada): Recuadro => { const { w, h } = mide(q.i, q.corto); return { x: q.x - w / 2, y: q.y - h, w, h }; };
    return { d, son, van: son.van()!, gente, medio: medio!, donde, pasos };
  }
  const CHICO: Pantalla = { w: 360, h: 640, u: 640 / 900, tope: 0, techo: 102, piso: 527, contador: { x: 0, y: 95, w: 260, h: 70 } };

  it("en un celular se sigue cada punta: casi ninguna se cruza con otra, y pocas pasan por atrás de otro nombre", () => {
    const nombres = ["Mariana Rojas", LARGO, "Jorge Valdivia", "Ana Cruz", "Luis Mamani"];
    // Van con el apellido, de a uno por renglón: con seis o siete, una de cada cinco pasa por atrás de otro nombre, del color de su dueño.
    for (const p of [PANTALLAS[1], CHICO]) for (const [cuantos, atrasTope] of [[[4, 5], 0.07], [[6, 7], 0.25], [[8], 0.35], [[9, 10], 0.5]] as const) {
      let total = 0, atras = 0, cruzan = 0;
      for (const premios of cuantos) for (let s = 1; s <= 24; s++) {
        const { van, gente, donde } = amanece(s % 2 ? 24 : 12, premios, s, p, (i, corto) => mideDe(nombres, p.u)(i % nombres.length, corto)), con = van.map((q) => ({ caja: donde(q), va: q.punta ? puntaDe(donde(q), gente[q.i]!) : null }));
        expect(van).toHaveLength(premios);
        for (const a of con) {
          total++;
          if (a.va && con.some((b) => b !== a && pasaPor(a.va!, b.caja))) atras++;
          if (a.va && con.some((b) => b !== a && b.va && seCruzan(a.va!, b.va))) cruzan++;
        }
      }
      const caso = `${p.w}, ${cuantos.join(" y ")} premios`;
      expect(atras / total, `${caso}: ${atras} de ${total} pasan por atrás de otro nombre`).toBeLessThan(atrasTope);
      expect(cruzan / total, `${caso}: ${cruzan} de ${total} se cruzan`).toBeLessThan(0.06);
    }
  });

  it("en un celular ninguna punta termina sobre otra persona que gana, y casi nunca terminan dos en el mismo lugar", () => {
    const nombres = ["Mariana Rojas", LARGO, "Jorge Valdivia", "Ana Cruz", "Luis Mamani"];
    for (const [p, premios, juntasTope] of [[PANTALLAS[1], 7, 0.03], [PANTALLAS[1], 10, 0.1], [CHICO, 7, 0], [CHICO, 10, 0]] as const) {
      let juntas = 0, total = 0;
      for (let s = 1; s <= 16; s++) {
        const { d, van, gente, donde } = amanece(s % 2 ? 24 : 12, premios, s, p, (i, corto) => mideDe(nombres, p.u)(i % nombres.length, corto)), puntas = van.map((q) => (q.punta ? puntaDe(donde(q), gente[q.i]!) : null));
        van.forEach((q, m) => {
          const va = puntas[m], suyo = gente[q.i]!;
          total++;
          if (!va) return;
          // Quien está más adelante tapa los pies de quien está atrás: con la punta ahí, el nombre parece de quien se ve.
          for (const j of d.enVela) if (j !== q.i) {
            const o = gente[j]!, encima = o.y + o.alto > suyo.y + suyo.alto + 1 && Math.abs(va[2] - o.x) < 0.2 * o.alto && va[3] > o.y && va[3] < o.y + o.alto;
            expect(encima, `${p.w}, ${premios} premios, semilla ${s}: la punta de ${q.i} termina sobre ${j}`).toBe(false);
          }
          if (puntas.some((o, l) => o && l !== m && Math.hypot(va[2] - o[2], va[3] - o[3]) < 0.6 * 42 * p.u)) juntas++;
        });
      }
      expect(juntas / total, `${p.w}, ${premios} premios: ${juntas} de ${total}`).toBeLessThanOrEqual(juntasTope);
    }
  });

  it("en un celular ningún nombre queda solo en el cielo con una punta de media pantalla, y para eso tampoco le tapa la cara a nadie", () => {
    const nombres = ["Valeria Torrez", "Carlos Choque", "Pablo Gutierrez", "Paola Mendoza", "Oscar Limachi", LARGO];
    for (const p of [PANTALLAS[1], { ...PANTALLAS[1], w: 412, h: 915, u: 412 / 420, piso: 790 }]) {
      let total = 0, largas = 0, peor = 0, enCaras = 0;
      for (const premios of [9, 10, 14]) for (let s = 1; s <= 10; s++) {
        const { d, van, gente, donde } = amanece(s % 2 ? 24 : 20, premios, s, p, (i, corto) => mideDe(nombres, p.u)(i % nombres.length, corto));
        for (const q of van) {
          const caja = donde(q), va = puntaDe(caja, gente[q.i]!), renglones = q.punta ? Math.hypot(va[2] - va[0], va[3] - va[1]) / (42 * p.u) : 0;
          total++;
          peor = Math.max(peor, renglones);
          if (renglones > 6) largas++;
          if (d.enVela.some((i) => tapa(caja, cajaDeCara(gente[i]!, true)) > 0.16)) enCaras++;
        }
      }
      console.log("MIDE", p.w, total, largas, peor, enCaras);
      expect(peor, `${p.w}`).toBeLessThan(7.2);
      expect(largas / total, `${p.w}: ${largas} de ${total}`).toBeLessThan(0.03);
      expect(enCaras, `${p.w}`).toBe(0);
    }
  });

  it("en un celular van con el apellido: la inicial queda para cuando alguien se quedaría sin nombre", () => {
    const nombres = ["Valeria Torrez", "Carlos Choque", "Pablo Gutierrez", "Paola Mendoza", "Oscar Limachi", LARGO];
    for (const p of [PANTALLAS[1], CHICO]) for (const premios of [4, 5, 6]) {
      let conInicial = 0;
      for (let s = 1; s <= 16; s++) {
        const { van } = amanece(s % 2 ? 24 : 12, premios, s, p, (i, corto) => mideDe(nombres, p.u)(i % nombres.length, corto));
        expect(van, `${p.w}, ${premios} premios, semilla ${s}`).toHaveLength(premios);
        if (van.some((q) => q.corto)) conInicial++;
      }
      expect(conInicial, `${p.w}, ${premios} premios: ${conInicial} de 16 con la inicial`).toBeLessThanOrEqual(premios === 4 ? 0 : 2);
    }
  });

  const VARIOS = ["Mariana Rojas", LARGO, "Jorge Valdivia", "Ana Cruz"], conVarios = (p: Pantalla): MideFicha => (i, corto) => mideDe(VARIOS, p.u)(i % VARIOS.length, corto);
  it("el nombre del primer premio tiene su lugar libre en la hoja del medio, y ese hueco no dice de quién es", () => {
    for (const p of [PANTALLAS[1], CHICO, PANTALLAS[0]]) {
      let tapan = 0, total = 0;
      for (const premios of [4, 5, 6, 7]) for (const n of [12, 24]) for (let s = 1; s <= 6; s++) {
        const caso = `${p.w}, ${premios} premios, ${n} personas, semilla ${s}`, { d, son, van, medio, donde } = amanece(n, premios, s, p, conVarios(p)), suyo = son.delMedio()!, caja = donde(suyo);
        expect(suyo.i, caso).toBe(d.ganador);
        // Pegado a su cabeza, y sin taparle la cara.
        expect(Math.abs(suyo.x - medio.x), caso).toBeLessThan(2);
        expect(Math.abs(suyo.y - medio.y), caso).toBeLessThan(1);
        expect(tapa(caja, cajaDeCara(medio, true)), caso).toBeLessThan(0.16);
        for (const q of van) if (q.i !== d.ganador) {
          total++;
          if (cruza(donde(q), caja)) tapan++;
        }
        // Los que igual lo pisan no se quedan encima.
        for (const q of van) if (q.i !== d.ganador && !son.seVan().includes(q.i)) expect(tapa(caja, donde(q)), `${caso}: el de ${q.i}`).toBeLessThan(0.121);
        if (s > 2) continue;
        // Con el primer premio para otra de las mismas personas, antes del golpe cada nombre está en el mismo lugar.
        const otra = amanece(n, premios, s, p, conVarios(p), (x) => ({ ...x, ganador: x.enVela[1]!, enVela: [x.enVela[1]!, x.enVela[0]!, ...x.enVela.slice(2)] }));
        expect(otra.van, caso).toEqual(van);
      }
      expect(tapan / total, `${p.w}: ${tapan} de ${total}`).toBeLessThan(0.06);
    }
  });

  it("si el cartel llega hasta su cabeza, el nombre del primer premio baja un poco, y si baja más va a sus pies", () => {
    const p = PANTALLAS[1], q = { x: 195, y: 472, alto: 98 }, m = { w: 150, h: 39 }, con = (hasta: number): Recuadro => sitioDelMedio(q, m, { ...p, cartel: { x: 30, y: 12, w: 330, h: hasta - 12 } });
    expect(sitioDelMedio(q, m, p)).toEqual({ x: 120, y: 433, w: 150, h: 39 });
    expect(con(400)).toEqual({ x: 120, y: 433, w: 150, h: 39 });
    expect(con(445).y).toBe(445);
    expect(tapa(con(460), cajaDeCara(q, true))).toBeLessThanOrEqual(0.151);
    expect(con(520).y).toBe(570);
  });

  it("al entrar el cartel ningún nombre queda a medias debajo, y si hay lugar en otro lado van ahí", () => {
    const ACOSTADO: Pantalla = { w: 844, h: 390, u: 390 / 720, tope: 0, techo: 83, piso: 282, contador: { x: 0, y: 88, w: 163, h: 44 } };
    /** Lo que mide el cartel de cuatro y de diez premios en cada pantalla. */
    const CARTEL = [[PANTALLAS[1], [48, 303, 372], [33, 333, 420]], [PANTALLAS[0], [289, 712, 296], [202, 886, 354]], [ACOSTADO, [232, 386, 160], [185, 480, 192]]] as const;
    let debajo = 0, antes = 0;
    for (const [p, ...medidas] of CARTEL) for (let premios = 4; premios <= 10; premios++) for (const n of [12, 24]) for (let s = 1; s <= 3; s++) {
      const [x, w, hasta] = medidas[0].map((v, j) => v + ((medidas[1][j]! - v) * (premios - 4)) / 6) as [number, number, number], cartel: Recuadro = { x, y: 12, w, h: hasta - 12 };
      const caso = `${p.w}, ${premios} premios, ${n} personas, semilla ${s}`, { d, son, van, donde } = amanece(n, premios, s, { ...p, cartel }, conVarios(p)), sin = amanece(n, premios, s, p, conVarios(p));
      // Hasta el golpe están todos.
      expect([...van.map((q) => q.i), ...son.faltan()].sort((a, b) => a - b), caso).toEqual([...d.enVela].sort((a, b) => a - b));
      for (const q of van) if (q.i !== d.ganador && !son.seVan().includes(q.i)) expect(tapa(cartel, donde(q)), `${caso}: el de ${q.i}`).toBeLessThan(0.121);
      const cuantos = (de: typeof sin): number => de.van.filter((q) => q.i !== d.ganador && tapa(cartel, de.donde(q)) > 0.12).length;
      expect(son.seVan().length, caso).toBeGreaterThanOrEqual(cuantos({ d, son, van, donde } as typeof sin));
      debajo += cuantos({ d, son, van, donde } as typeof sin);
      antes += cuantos(sin);
    }
    expect(debajo, `${debajo}, antes ${antes}`).toBeLessThan(antes);
  });

  it("con más de diez premios, a quien el cartel no nombra no se le borra el nombre con el golpe, y se suman los que tienen un lugar limpio", () => {
    const ACOSTADO: Pantalla = { w: 844, h: 390, u: 390 / 720, tope: 0, techo: 83, piso: 282, contador: { x: 0, y: 88, w: 163, h: 44 } };
    // Cuántos de los que el cartel taparía se pierden igual, como mucho, porque alrededor de su dueño no queda ningún lugar.
    for (const [p, sePierden, nuevosAlMenos] of [[PANTALLAS[0], 0.45, 12], [PANTALLAS[1], 0.9, 0], [CHICO, 0.7, 4], [ACOSTADO, 0.45, 14]] as const) {
      // El cartel de once premios o más: tres nombres y cuántos más.
      const alto = altoCartelDe(DE_SIEMPRE, p.u, 1.2 * letraMinima(p.u, true)), w = Math.min(0.8 * p.w, 520 * p.u), cartel: Recuadro = { x: (p.w - w) / 2, y: centroCartel(alto, p.u, p.h, p.h > p.w) - alto / 2, w, h: alto + 10 * p.u };
      let perdidos = 0, mudados = 0, nuevos = 0;
      for (const premios of [11, 14, 18]) for (let s = 1; s <= 6; s++) {
        const caso = `${p.w}, ${premios} premios, semilla ${s}`, { d, son, van, gente, medio, donde } = amanece(24, premios, s, { ...p, cartel }, conVarios(p)), dichos = d.enVela.slice(0, cuantosSeNombran(premios));
        for (let k = 0; k < 9999; k++) son.adelanta(() => 0);
        const mudan = son.mudan(), deDiez = son.primeros().filter((q) => !dichos.includes(q.i)), seFueron = son.seVan();
        // Antes del golpe no dicen nada: estaban los diez primeros de la lista, y los nuevos son otros.
        expect(son.van(), caso).toEqual(van);
        for (const q of deDiez) {
          expect(van.some((o) => o.i === q.i), caso).toBe(false);
          expect(d.enVela.indexOf(q.i), caso).toBeLessThan(10);
        }
        for (const q of mudan) expect(seFueron.includes(q.i) || dichos.includes(q.i), caso).toBe(false);
        const quedan = [...van.filter((q) => q.i !== d.ganador && !seFueron.includes(q.i) && !mudan.some((o) => o.i === q.i)), ...mudan, ...deDiez], puntas = quedan.map((q) => (q.punta ? puntaDe(donde(q), gente[q.i]!) : null));
        for (const q of [...mudan, ...deDiez]) {
          const caja = donde(q), va = puntaDe(caja, gente[q.i]!), suCaso = `${caso}: el de ${q.i}`;
          for (const o of [cartel, p.contador, donde(son.delMedio()!), cajaDeCara(medio, true)]) expect(cruza(caja, o), suCaso).toBe(false);
          for (const o of d.enVela) if (o !== q.i) {
            const g = o === d.ganador ? medio : gente[o]!;
            expect(tapa(caja, cajaDeCara(g, true)), suCaso).toBeLessThan(0.151);
            // Arriba de la cabeza o sobre el cuerpo de otra persona que gana parecería el nombre de ella.
            const ajeno = tapa(caja, { x: g.x - 0.25 * g.alto, y: g.y - 0.3 * g.alto, w: 0.5 * g.alto, h: 1.3 * g.alto }) > 0.151;
            expect(ajeno, `${suCaso} sobre ${o}`).toBe(false);
          }
          for (const o of quedan) if (o !== q) expect(cruza(caja, donde(o)), `${suCaso} y ${o.i}`).toBe(false);
          expect(caja.x >= 0 && caja.x + caja.w <= p.w && caja.y >= p.techo && caja.y + caja.h <= p.piso + 1e-6, suCaso).toBe(true);
          expect(Math.hypot(va[2] - va[0], va[3] - va[1]) / (42 * p.u), suCaso).toBeLessThan(5);
          // Uno que no se leía sale solo si se sigue su punta.
          if (deDiez.includes(q)) quedan.forEach((o, j) => expect(o !== q && (pasaPor(va, donde(o)) || (puntas[j] !== null && seCruzan(va, puntas[j]!))), `${suCaso} con ${o.i}`).toBe(false));
        }
        perdidos += seFueron.filter((i) => !dichos.includes(i)).length;
        mudados += mudan.length;
        nuevos += deDiez.length;
      }
      expect(perdidos / (perdidos + mudados), `${p.w}: se pierden ${perdidos} y se mudan ${mudados}`).toBeLessThan(sePierden);
      expect(nuevos, `${p.w}`).toBeGreaterThanOrEqual(nuevosAlMenos);
    }
  });

  it("desde el golpe, quien tiene un premio del cuarto al décimo y no tiene un lugar limpio lleva el nombre sobre su cabeza, si ahí se lee", () => {
    let sobreLaCabeza = 0;
    for (const p of [PANTALLAS[1], CHICO]) {
      const alto = altoCartelDe(DE_SIEMPRE, p.u, 1.2 * letraMinima(p.u, true)), w = Math.min(0.8 * p.w, 520 * p.u), cartel: Recuadro = { x: (p.w - w) / 2, y: centroCartel(alto, p.u, p.h, p.h > p.w) - alto / 2, w, h: alto + 10 * p.u };
      for (const premios of [11, 14, 18]) for (let s = 1; s <= 6; s++) {
        const { d, son, van, gente, medio, donde } = amanece(24, premios, s, { ...p, cartel }, conVarios(p)), mide = conVarios(p);
        for (let k = 0; k < 9999; k++) son.adelanta(() => 0);
        const seLeen = [...van.filter((q) => !son.seVan().includes(q.i) && !son.mudan().some((o) => o.i === q.i)), ...son.mudan(), ...son.primeros()].filter((q) => q.i !== d.ganador), cajas = [...seLeen, son.delMedio()!].map(donde);
        for (const i of d.enVela.slice(3, 10)) {
          const suyo = seLeen.find((q) => q.i === i), g = gente[i]!, { w: a, h } = mide(i, son.delMedio()!.corto), caja = { x: g.x - a / 2, y: g.y - h, w: a, h };
          if (suyo) {
            if (Math.hypot(suyo.x - g.x, suyo.y - g.y) < 0.5 * a && tapa(donde(suyo), { x: g.x - 0.14 * g.alto, y: g.y - 0.6 * g.alto, w: 0.34 * g.alto, h: 0.72 * g.alto }) > 0.2) sobreLaCabeza++;
            continue;
          }
          // Si falta, es porque justo arriba de su cabeza quedaría debajo del cartel, sobre otro nombre, sobre otra persona que gana o fuera de lugar.
          const estorba = [cartel, p.contador, cajaDeCara(medio, true), { x: medio.x - 0.14 * medio.alto, y: medio.y - 0.85 * medio.alto, w: 0.34 * medio.alto, h: 0.97 * medio.alto }, ...cajas].some((o) => cruza(caja, o));
          const ajena = d.enVela.some((j) => { const o = j === d.ganador ? medio : gente[j]!; return j !== i && (tapa(caja, cajaDeCara(o, true)) > 0.15 || tapa(caja, { x: o.x - 0.25 * o.alto, y: o.y - 0.3 * o.alto, w: 0.5 * o.alto, h: 1.3 * o.alto }) > 0.15); });
          expect(estorba || ajena || caja.y < p.techo || caja.x < 9 * p.u || caja.x + caja.w > p.w - 9 * p.u, `${p.w}, ${premios} premios, semilla ${s}: falta el de ${i}`).toBe(true);
        }
      }
    }
    expect(sobreLaCabeza).toBeGreaterThan(4);
  });

  it("con el celular acostado y muy bajo nadie se queda sin nombre, tampoco si va en dos renglones", () => {
    // Un teléfono chico acostado, con las barras del navegador: arriba de las plumas y debajo de los pies puede no quedar ni un renglón.
    const bajoDe = (h: number): Pantalla => ({ w: 667, h, u: h / 720, tope: 0, techo: 82 + h / 360, piso: h - 106 - h / 240, contador: { x: 0, y: 82 + h / 72, w: (300 * h) / 720, h: (80 * h) / 720 } }), bajo = bajoDe(265);
    for (const p of [bajoDe(300), bajo, bajoDe(240)]) for (const nombre of ["Asociacion de Comerciantes", "Mariana Rojas"]) for (let premios = 4; premios <= 10; premios++) for (const s of [1, 2]) {
      const { d, son, van, donde } = amanece(12, premios, s, p, mideDe(Array.from({ length: 12 }, () => nombre), p.u)), cajas = van.map(donde), caso = `${p.h} de alto, ${nombre}, ${premios} premios, semilla ${s}`;
      expect([...van.map((q) => q.i), ...son.faltan()].sort((a, b) => a - b), caso).toEqual([...d.enVela].sort((a, b) => a - b));
      expect(van.length, caso).toBeGreaterThanOrEqual(Math.min(premios, 7));
      // Cada uno con su color.
      expect(new Set(van.map((q) => q.marca)).size, caso).toBe(van.length);
      cajas.forEach((a, j) => {
        for (const b of cajas.slice(j + 1)) expect(cruza(a, b), caso).toBe(false);
        expect(a.x >= 0 && a.x + a.w <= p.w && a.y >= p.techo && a.y + a.h <= p.piso + 1e-6, caso).toBe(true);
        // Con 240 y ocho nombres o más ya no queda otro lugar: antes sobre el contador que sin nombre.
        if (p.h > 240 || premios <= 7) expect(tapa(p.contador, a), caso).toBeLessThan(0.11);
      });
    }
    // Y si no entra ninguno, están todos en la lista de los que van sobre su cabeza.
    const { d, son, van } = amanece(12, 5, 1, { ...bajo, techo: 150 }, mideDe(Array.from({ length: 12 }, () => LARGO), bajo.u));
    expect(van).toEqual([]);
    expect([...son.faltan()].sort((a, b) => a - b)).toEqual([...d.enVela].sort((a, b) => a - b));
  });

  it("si los lugares llegan tarde, los nombres se quedan sobre las cabezas: ninguno se muda cuando ya se lo está leyendo", () => {
    for (const p of PANTALLAS) {
      const d = nocheDe(24, [1, 8, 15, 22, 5, 12], 2), hacer = () => nombresDelAmanecer(d, armar(d, p).noche, mideDe(d.x0.map(() => LARGO), p.u), p), terminar = (son: ReturnType<typeof hacer>): void => { for (let k = 0; k < 99999 && !son.van(); k++) son.adelanta(() => 0); };
      // A tiempo, y también un parpadeo después, si se giró la pantalla o se tocó Saltar.
      const aTiempo = hacer(), apenas = hacer(), tarde = hacer(), t = d.tAmanecer0;
      terminar(aTiempo);
      expect(aTiempo.en(t)).toHaveLength(6);
      expect(aTiempo.en(t + 1.7)).toBe(aTiempo.en(t));
      expect(apenas.en(t)).toBeNull();
      terminar(apenas);
      expect(apenas.en(t + 0.1)).toHaveLength(6);
      expect(apenas.en(t + 1.7)).toHaveLength(6);
      for (let u = 0; u < 0.5; u += 0.05) expect(tarde.en(t + u)).toBeNull();
      for (let k = 0; k < 99999; k++) tarde.adelanta(() => 0);
      for (let u = 0.5; u < 5; u += 0.1) expect(tarde.en(t + u)).toBeNull();
      // Y ya no gasta tiempo en una cuenta que no se va a usar.
      expect(tarde.van()).toBeNull();
    }
  });

  it("con dos mil personas ningún paso las recorre a todas: mirar dónde está cada una también va de a partes", () => {
    for (const p of PANTALLAS) {
      const d = nocheDe(2000, Array.from({ length: 10 }, (_, j) => j * 7), 1), { noche } = armar(d, p), donde = noche.donde.bind(noche);
      let miradas = 0, medidas = 0, junto = 0, hora = 0;
      // A cada persona se le pregunta dónde está y, si duerme, para qué lado cayó.
      noche.donde = (...a) => (miradas++, donde(...a));
      Object.defineProperty(noche, "lados", { value: new Proxy(noche.lados, { get: (lados, k) => (medidas++, Reflect.get(lados, k) as unknown) }) });
      const son = nombresDelAmanecer(d, noche, mideDe(d.x0.map(() => LARGO), p.u), p);
      for (let k = 0, antes = 0; k < 99999 && !son.van(); k++, antes = miradas + medidas) {
        son.adelanta(() => (hora += POR_CUADRO));
        junto = Math.max(junto, miradas + medidas - antes);
      }
      expect(son.van()).not.toBeNull();
      expect(miradas, `${p.w}`).toBeGreaterThanOrEqual(2000);
      expect(medidas, `${p.w}`).toBeGreaterThanOrEqual(1900);
      expect(junto, `${p.w}: ${junto} personas en un solo paso`).toBeLessThanOrEqual(250);
    }
  });

  it("con dos mil personas la cuenta es casi la misma que con veinticuatro: no mira a cada una de las que duermen en cada lugar", () => {
    for (const p of PANTALLAS) {
      const cuentas = [24, 2000].map((cuantas) => {
        const d = nocheDe(cuantas, Array.from({ length: 10 }, (_, j) => (j * 7) % cuantas), 1), son = nombresDelAmanecer(d, armar(d, p).noche, mideDe(d.x0.map(() => LARGO), p.u), p), cuenta = vi.spyOn(Math, "max");
        for (let k = 0; k < 99999 && !son.van(); k++) son.adelanta(() => 0);
        const van = cuenta.mock.calls.length;
        cuenta.mockRestore();
        expect(son.van()!.length + son.faltan().length).toBe(10);
        return van;
      });
      expect(cuentas[1]! / cuentas[0]!, `${p.w}: ${cuentas.join(" y ")}`).toBeLessThan(3);
    }
  });

  it("con más de diez premios ningún nombre queda sobre la cara de otra persona que gana, tampoco de las que no se nombran", () => {
    for (const p of [PANTALLAS[1], CHICO]) for (const premios of [12, 15, 18]) for (let s = 1; s <= 6; s++) {
      const { d, son, van, gente, donde } = amanece(24, premios, s, p, mideDe(Array.from({ length: 24 }, () => LARGO), p.u));
      for (const q of [...van, ...son.primeros()]) for (const j of d.enVela) if (j !== q.i) {
        const cara = cajaDeCara(gente[j]!, true);
        expect(tapa(donde(q), cara), `${p.w}, ${premios} premios, semilla ${s}: el de ${q.i} sobre ${j}`).toBeLessThan(0.2);
      }
    }
  });

  it("con cientos de premios se miden solo los nombres que se leen, de a uno por cuadro", () => {
    for (const p of PANTALLAS) {
      const medidos = new Set<number>(), porPaso: number[] = [], d = nocheDe(320, Array.from({ length: 300 }, (_, j) => (j * 7) % 320), 1), ficha = mideDe(d.x0.map(() => LARGO), p.u);
      let van = 0, hora = 0;
      const son = nombresDelAmanecer(d, armar(d, p).noche, (i, corto) => (medidos.add(i), van++, ficha(i, corto)), p);
      for (let k = 0; k < 99999 && !son.van(); k++) {
        van = 0;
        son.adelanta(() => (hora += POR_CUADRO));
        porPaso.push(van);
      }
      for (let k = 0; k < 20000; k++) {
        van = 0;
        son.adelanta(() => (hora += POR_CUADRO));
        porPaso.push(van);
      }
      expect(son.van()!.length + son.faltan().length).toBe(10);
      // Los diez de la lista y los diez primeros premios.
      expect(medidos.size, `${p.w}`).toBeLessThanOrEqual(20);
      expect(Math.max(...porPaso), `${p.w}`).toBeLessThanOrEqual(1);
    }
  });
});

describe("con la muesca del celular a un costado", () => {
  it("ningún nombre queda debajo de ella: si la guardia del estadio lo corriera, se separaría de su borde de color y de su punta", () => {
    const ACOSTADO = { w: 844, h: 390, u: 390 / 720, tope: 8, techo: 83, piso: 282, contador: { x: 0, y: 88, w: 163, h: 44 } } as const;
    for (const lados of [{ izq: 59, der: 0 }, { izq: 0, der: 59 }, { izq: 59, der: 59 }]) {
      const p: Pantalla = { ...ACOSTADO, lados, cartel: { x: 185, y: 12, w: 480, h: 180 } }, zona = { x0: 2 + lados.izq, x1: p.w - 2 - lados.der, y0: 82, y1: 285 };
      let miradas = 0;
      const quieta = (caja: Recuadro, caso: string): void => {
        miradas++;
        expect(guardiaNombre(caja, zona, p.w, p.h).tipo, `${lados.izq} y ${lados.der}: ${caso}`).toBe("nada");
      };
      for (const cuantas of [12, 24]) for (let s = 1; s <= 3; s++) {
        const mide = mideDe(Array.from({ length: cuantas }, () => LARGO), p.u), d = nocheDe(cuantas, [3], s), { noche } = armar(d, p), en = lista(d, noche, mide, p);
        for (let t = d.tLista0 + 0.1; t < d.tLista1; t += 0.5) for (const q of en(t)!.van) {
          const { w, h } = mide(q.i, q.corto);
          quieta({ x: q.x - w / 2, y: q.y - h, w, h }, `${cuantas} personas, semilla ${s}, a los ${t.toFixed(1)}: el de ${q.i}`);
        }
        for (const premios of [4, 10, 14]) {
          const con = nocheDe(24, Array.from({ length: premios }, (_, j) => (j * 7 + s) % 24), s), son = nombresDelAmanecer(con, armar(con, p).noche, (i, corto) => mide(i % cuantas, corto), p);
          for (let k = 0; k < 20000; k++) son.adelanta(() => 0);
          for (const q of [...son.van()!, ...son.primeros(), ...son.mudan(), son.delMedio()!]) {
            const { w, h } = mide(q.i % cuantas, q.corto);
            quieta({ x: q.x - w / 2, y: q.y - h, w, h }, `${premios} premios, semilla ${s}: el de ${q.i}`);
          }
        }
      }
      expect(miradas).toBeGreaterThan(100);
    }
  });

  it("tampoco le tapa la cara a su propio dueño, con muesca o sin ella", () => {
    const ACOSTADO = { w: 844, h: 390, u: 390 / 720, tope: 0, techo: 83, piso: 282, contador: { x: 0, y: 88, w: 163, h: 44 }, cartel: { x: 185, y: 12, w: 480, h: 180 } } as const;
    for (const izq of [0, 59]) for (const premios of [8, 9, 10, 14]) for (let s = 1; s <= 6; s++) {
      const p: Pantalla = { ...ACOSTADO, lados: { izq, der: izq } }, mide = mideDe([LARGO], p.u), d = nocheDe(24, Array.from({ length: premios }, (_, j) => (j * 7 + s) % 24), s), { noche } = armar(d, p), son = nombresDelAmanecer(d, noche, (_, corto) => mide(0, corto), p), e = entradaVacia(24, [], [], d.ciclos.length), t = d.tAmanecer0 + T_AMANECER - 0.01;
      for (let k = 0; k < 20000; k++) son.adelanta(() => 0);
      llenarEntrada(e, d, t, -1, (i) => xDe(d, i, t));
      const { gente } = amanecerEn(e, noche, p.w, p.h);
      for (const q of [...son.van()!, ...son.primeros(), ...son.mudan()]) {
        const { w, h } = mide(0, q.corto);
        expect(tapa({ x: q.x - w / 2, y: q.y - h, w, h }, cajaDeCara(gente[q.i]!, true)), `muesca ${izq}, ${premios} premios, semilla ${s}: el de ${q.i}`).toBeLessThan(0.151);
      }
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
      expect(sin, `con ${cuantas}, de a ${tope}: antes ${antes} de ${8 * cuantas}`).toBeLessThanOrEqual(antes);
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
