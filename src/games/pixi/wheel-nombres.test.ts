import { describe, expect, it } from "vitest";
import { planNombres } from "../nombres";
import { ANGOSTA, aSuTamano, CON_LUZ, OJOS, ROZA, SE_ALEJA, SE_QUEDO, SE_RECONOCE, SIN_LUZ, caraDe, colitaDe, enSuBaranda, grandeEnSuBaranda, lugarDeLosNombres, lugarDelCartelito, nombreDeLosDemas, nombresDeLaGrada, nombresEncendidos, renglonesDeLaBaranda, seNombraAlQueSenala, seVeSuNombre, type Caja, type Cabeza } from "./wheel-nombres";

/** La letra de la regla en un celular, y un ancho parecido al de la letra de la casa. */
const LETRA = 16, medir = (s: string): number => [...s].reduce((a, c) => a + (/[ijlt.,'I ]/u.test(c) ? 0.34 : /[mwMW]/u.test(c) ? 0.9 : 0.6) * LETRA, 0);
const de = (nombres: readonly string[], ancho = 66): string[] => nombresDeLaGrada(nombres, planNombres(nombres).formas, nombres.map(() => ancho), medir) ?? [];
const leido = (s: string): string => s.replaceAll("\n", " ").toLowerCase();

describe("los nombres de la baranda en un celular parado", () => {
  const VEINTICUATRO = [
    "María Quispe", "Jorge Mamani", "Lucía Flores", "Carlos Choque", "Ana Vargas", "Diego Rojas", "Elena Condori", "Pablo Gutiérrez", "Sofía Aguilar", "Rodrigo Peña", "Valeria Torrez", "Miguel Arce",
    "Camila Suárez", "Andrés Vaca", "Paola Ibáñez", "Franco Ibarra", "Daniela Cruz", "Óscar Limachi", "Diego Rivera", "Ana Vaca", "Carlos Condori", "Lucía Fernández", "Jorge Mamani", "María Quispe",
  ];

  it("con veinticuatro no hay dos iguales, todos entran a la letra de la regla y nadie queda en una letra suelta", () => {
    const van = de(VEINTICUATRO);
    expect(new Set(van.map(leido)).size).toBe(24);
    van.forEach((s, i) => {
      for (const r of s.split("\n")) expect(medir(r), s).toBeLessThanOrEqual(66);
      expect(s.split("\n").length, s).toBeLessThanOrEqual(2);
      expect(leido(s).startsWith((VEINTICUATRO[i] as string).split(" ")[0]?.toLowerCase() as string), s).toBe(true);
    });
  });

  it("si nadie más se llama así va el nombre de pila, y si no, con lo que la separa", () => {
    expect(de(["Ana Rojas", "Nora Paz", "Beto Paz"])).toEqual(["Ana", "Nora", "Beto"]);
    expect(de(["Ana Rojas", "Ana Paz", "Beto Paz"])).toEqual(["Ana R.", "Ana P.", "Beto"]);
    expect(de(["Rodrigo Peña", "Rodrigo Arce", "Ana Paz"]).slice(0, 2)).toEqual(["Rodrigo\nP.", "Rodrigo\nA."]);
    expect(de(["Lucía Fernández", "Lucía Flores", "Ana Paz"]).slice(0, 2)).toEqual(["Lucía\nFe.", "Lucía\nFlores"]);
  });

  it("con nombres numerados o larguísimos tampoco hay dos iguales ni letra achicada", () => {
    for (const lista of [Array.from({ length: 24 }, (_, i) => `Participante ${i + 1}`), ["Bernardita Paz", "Maximiliano Arce", "Bernabé Paz", "Ana"], ["Ana", "Ana", "ana", "Beto"]]) {
      const van = de(lista);
      expect(new Set(van.map(leido)).size, van.join("|")).toBe(lista.length);
      for (const s of van) for (const r of s.split("\n")) expect(medir(r), s).toBeLessThanOrEqual(66);
    }
    const PAR = ["Maximiliano Paz", "Maximiliano Arce", "Ana"];
    expect(nombresDeLaGrada(PAR, planNombres(PAR).formas, PAR.map(() => 72), medir)).toEqual(["Maximil.\nP.", "Maximil.\nA.", "Ana"]);
    // Dos series con el mismo número: con lugar se separan por la palabra, y si no entra no van, que nadie lea el número de otra.
    const DOS = ["Participante 1", "Participante 2", "Concursantes 1", "Concursantes 2"];
    expect(nombresDeLaGrada(DOS, planNombres(DOS).formas, DOS.map(() => 72), medir)).toEqual(["1", "2", "Concur-\nsantes 1", "Concur-\nsantes 2"]);
    expect(nombresDeLaGrada(DOS, planNombres(DOS).formas, DOS.map(() => 60), medir)).toBeNull();
  });

  const enUno = (nombres: readonly string[], ancho = 66): string[] | null => nombresDeLaGrada(nombres, planNombres(nombres).formas, nombres.map(() => ancho), medir, 1);

  it("en un solo renglón van enteros, y si a alguien no le entra el suyo no va ninguno: nadie queda en tres letras y un punto", () => {
    expect(enUno(["Ana Rojas", "Nora Paz", "Beto Paz"])).toEqual(["Ana", "Nora", "Beto"]);
    expect(enUno(["Ana Rojas", "Ana Paz", "Beto Paz"])).toEqual(["Ana R.", "Ana P.", "Beto"]);
    // Antes salían «Migu.», «Ca. P.» y «Die. 3».
    for (const lista of [["Miguel Paz", "Ana Rojas"], ["Camila Paz", "Camila Rojas"], ["Diego Rojas", "Diego Ríos"], ["Participante 3", "Participante 4"]]) expect(enUno(lista, 40), lista.join("|")).toBeNull();
  });

  it("nunca salen más renglones que los que entran, y una palabra se parte entre sílabas o no va", () => {
    // Con lugar para dos renglones, «Maxi- / milia- / no» le tapaba la cara a su dueña.
    const LARGOS = ["Maximiliano Paz", "Alejandra Ríos", "Guadalupe Arce", "Sebastián Vaca", "Cristóbal Peña", "Ana Rojas"];
    let van = 0;
    for (let ancho = 30; ancho <= 130; ancho += 2) for (const renglones of [1, 2] as const) {
      const sale = nombresDeLaGrada(LARGOS, planNombres(LARGOS).formas, LARGOS.map(() => ancho), medir, renglones);
      if (!sale) continue;
      van++;
      sale.forEach((s, i) => {
        const rs = s.split("\n"), pila = (LARGOS[i] as string).split(" ")[0] as string;
        expect(rs.length, `${s} a ${ancho}`).toBeLessThanOrEqual(renglones);
        for (const r of rs) expect(medir(r), `${s} a ${ancho}`).toBeLessThanOrEqual(ancho);
        if (rs.length > 1) expect(rs[0], `${s} a ${ancho}`).toMatch(/-$/u);
        const letras = s.replace("-\n", "");
        if (letras.endsWith(".")) expect(letras.length - 1, `${s} a ${ancho}`).toBeGreaterThanOrEqual(SE_RECONOCE);
        expect(pila.startsWith(letras.replace(/\.$/u, "")), `${s} a ${ancho}`).toBe(true);
      });
    }
    expect(van).toBeGreaterThan(20);
    expect(de(["Maximiliano Paz", "Ana Rojas"], 66)).toEqual(["Maxi-\nmiliano", "Ana"]);
  });

  it("la separación sale de dónde está cada una: en un celular chico ninguno pisa al de al lado ni se sale de la pantalla", () => {
    const DOCE = ["Ana Quispe", "Beto Rojas", "Carla Paz", "Dani Flores", "Eva Luna", "Fito Mamani", "Gabi Soria", "Hugo Vaca", "Ximena Peñaranda", "Úrsula Nina", "Juan Choque", "Juan Pérez"], SW = 360;
    const gradas = (paso: number, porFila: number): Cabeza[] => DOCE.map((_, i) => ({ x: SW / 2 + ((i % porFila) - (porFila - 1) / 2) * paso, y: 400 + Math.floor(i / porFila) * 60, alto: 60 }));
    expect(lugarDeLosNombres(gradas(31.5, 6), SW, LETRA).paso).toBeCloseTo(31.5);
    // Sin nadie al lado, o con alguien en otra fila, no la aprieta nadie.
    expect(lugarDeLosNombres([{ x: 180, y: 400, alto: 40 }, { x: 190, y: 460, alto: 40 }], SW, LETRA).paso).toBeCloseTo(SW * 0.9);
    let van = 0;
    for (const [paso, porFila] of [[31.5, 6], [40, 6], [58, 6], [70, 5], [88, 4]] as const) for (const renglones of [1, 2] as const) {
      const ps = gradas(paso, porFila), { anchos } = lugarDeLosNombres(ps, SW, LETRA), salen = nombresDeLaGrada(DOCE, planNombres(DOCE).formas, anchos, medir, renglones);
      if (!salen) continue;
      van++;
      const cajas = salen.map((s, i): [number, number] => {
        const w = Math.max(...s.split("\n").map(medir)), mitad = Math.min(w, (anchos[i] as number) * ANGOSTA) / 2, x = Math.max(mitad, Math.min(SW - mitad, (ps[i] as Cabeza).x));
        return [x - mitad, x + mitad];
      });
      cajas.forEach(([a, b], i) => {
        expect(a, salen[i]).toBeGreaterThanOrEqual(0);
        expect(b, salen[i]).toBeLessThanOrEqual(SW);
        if ((i + 1) % porFila && i + 1 < cajas.length) expect(b, `${salen[i]} contra ${salen[i + 1]} a ${paso}`).toBeLessThanOrEqual((cajas[i + 1] as [number, number])[0]);
      });
    }
    expect(van).toBeGreaterThan(2);
  });

  it("cuántos renglones entran: dos con gente alta, uno si es más chica, y ninguno si están muy juntas", () => {
    const fila = (alto: number, paso: number): Cabeza[] => [0, 1, 2].flatMap((x) => [{ x: 100 + x * paso, y: 200, alto }, { x: 100 + x * paso, y: 200 + 0.85 * alto, alto }]);
    expect(renglonesDeLaBaranda(fila(110, 80), LETRA, 80)).toBe(2);
    expect(renglonesDeLaBaranda(fila(57, 60), LETRA, 60)).toBe(1);
    expect(renglonesDeLaBaranda(fila(110, 40), LETRA, 40)).toBe(0);
    expect(renglonesDeLaBaranda(fila(27, 60), LETRA, 60)).toBe(0);
  });
});

describe("con la rueda ya quieta, ningún nombre le tapa la cara a quien ganó", () => {
  it("cuando la rueda se queda, el de todos los demás se apaga: queda uno solo", () => {
    expect(seVeSuNombre(0.1)).toBeCloseTo(0.5, 5);
    expect(seVeSuNombre(1)).toBe(0);
  });

  it("antes de que la rueda se quede no se apaga ninguno: diría quién va a ganar", () => {
    for (const t of [-3, -0.01, 0]) expect(seVeSuNombre(t)).toBe(1);
  });

  it("el nombre de quien tiene la luz crece para abajo y nunca le tapa su cara", () => {
    for (const alto of [40, 60, 90, 140]) {
      for (const letra of [11, 16, 20]) {
        for (const renglones of [1, 2]) {
          const p = { x: 100, y: 200, alto }, va = grandeEnSuBaranda(p, letra, renglones), comun = enSuBaranda(p, letra, renglones);
          expect(va.y0).toBeGreaterThan(caraDe(p).y1);
          expect(va.y0).toBeGreaterThanOrEqual(comun.y0);
          expect(va.y1 - va.y0).toBeCloseTo(comun.y1 - comun.y0, 6);
        }
      }
    }
  });

  it("mientras alguien tiene la luz los demás van tenues, y ninguno se borra antes de que la rueda se quede", () => {
    expect(SIN_LUZ).toBeGreaterThan(0.5);
    expect(SIN_LUZ).toBeLessThan(0.8);
    for (const t of [-10, -1, -1 / 60, 0]) {
      expect(nombreDeLosDemas(true, t)).toBe(SIN_LUZ);
      expect(nombreDeLosDemas(false, t)).toBe(1);
    }
  });
});

describe("al trabarse la rueda", () => {
  it("los demás nombres se apagan desde como estaban: ninguno vuelve a prenderse en el golpe", () => {
    let antes = nombreDeLosDemas(true, -1 / 60);
    for (let k = 0; k < 20; k++) {
      const ahora = nombreDeLosDemas(true, k / 60);
      expect(ahora).toBeLessThanOrEqual(antes);
      antes = ahora;
    }
    expect(antes).toBe(0);
  });
});

describe("los nombres encendidos crecen lo que entra", () => {
  const SW = 390, AIRE = 4, alto = 90, pisan = (a: Caja, b: Caja): boolean => a.x0 < b.x1 - 1e-9 && a.x1 > b.x0 + 1e-9 && a.y0 < b.y1 - 1e-9 && a.y1 > b.y0 + 1e-9;
  /** Cuatro por fila, con la fila de adelante a `baja` de la de atrás. */
  const gradas = (baja: number, paso = 90): Cabeza[] => Array.from({ length: 12 }, (_, i) => ({ x: SW / 2 + ((i % 4) - 1.5) * paso, y: 300 + Math.floor(i / 4) * baja, alto }));
  const poner = (gente: Cabeza[], quienes: number[], pide: number, ancho = 60, renglones = 1) => nombresEncendidos(quienes.map((i) => ({ p: gente[i] as Cabeza, ancho, renglones })), gente, { letra: LETRA, pide, sw: SW, aire: AIRE });

  it("con una sola persona y lugar, va del tamaño pedido", () => {
    for (const pide of [CON_LUZ, SE_QUEDO]) expect(poner(gradas(200), [1], pide).crece).toBe(pide);
    expect(poner(gradas(200), [], SE_QUEDO).cajas).toEqual([]);
  });

  it("quien va angostado para no pisar al de al lado recupera su ancho al encenderse, si entra, y si no sigue igual", () => {
    const gente = gradas(200), con = (quienes: number[], entero: number) => nombresEncendidos(quienes.map((i) => ({ p: gente[i] as Cabeza, ancho: 60, entero, renglones: 1 })), gente, { letra: LETRA, pide: 1, sw: SW, aire: AIRE }).cajas;
    const [solo] = con([1], 72);
    expect(solo?.entero).toBe(true);
    expect((solo?.x1 ?? 0) - (solo?.x0 ?? 0)).toBeCloseTo(72 + 2 * AIRE, 9);
    // Con dos vecinas encendidas entra una entera, y nunca pisa a la otra.
    for (const entero of [72, 110, 200]) {
      const [a, b] = con([1, 2], entero);
      if (!a || !b) throw new Error("faltan cajas");
      expect(pisan(a, b), `${entero}`).toBe(false);
    }
    expect(con([1, 2], 130).some((c) => c.entero)).toBe(false);
    expect(con([1], 60)[0]?.entero).toBeUndefined();
  });

  it("mientras sigue encendido queda del mismo ancho en todos los cuadros, también si no crece, y al apagarse vuelve a angostarse", () => {
    const gente = gradas(200), angosta = 0.85, tx = { natural: 72, x: angosta, y: 1, get width() { return this.natural * this.x; }, scale: { set: (x: number, y: number) => { tx.x = x; tx.y = y; } } };
    for (const pide of [1, CON_LUZ]) {
      const anchos = Array.from({ length: 6 }, () => {
        const { crece, cajas } = nombresEncendidos([{ p: gente[1] as Cabeza, ...aSuTamano(tx, angosta), renglones: 1 }], gente, { letra: LETRA, pide, sw: SW, aire: AIRE });
        tx.scale.set((cajas[0]?.entero ? 1 : angosta) * crece, crece);
        return tx.width;
      });
      expect(new Set(anchos.map((a) => a.toFixed(6))).size, `${pide}`).toBe(1);
      expect(anchos[0]).toBeGreaterThanOrEqual(72);
      expect(aSuTamano(tx, angosta)).toEqual({ ancho: 72 * angosta, entero: 72 });
    }
  });

  it("dos vecinas premiadas no se pisan, van iguales y nunca más chicas que las demás", () => {
    for (const pide of [CON_LUZ, SE_QUEDO]) for (const [ancho, quienes] of [[60, [1, 2]], [87, [1, 2]], [87, [0, 1, 2, 3]], [60, [0, 3]], [87, [2, 3, 6, 7]]] as const) {
      const { crece, cajas } = poner(gradas(200), [...quienes], pide, ancho);
      expect(crece).toBeGreaterThanOrEqual(1);
      cajas.forEach((a, i) => cajas.slice(i + 1).forEach((b) => expect(pisan(a, b), `${ancho} ${quienes.join()}`).toBe(false)));
      for (const c of cajas) expect(c.x1 - c.x0).toBeGreaterThanOrEqual(ancho * crece - 1e-9);
    }
    // Crecen todo lo que entra, y separadas no se achican por las otras.
    expect(poner(gradas(200), [1, 2], SE_QUEDO, 60).crece).toBeGreaterThan(1.3);
    expect(poner(gradas(200), [0, 3], SE_QUEDO, 60).crece).toBe(SE_QUEDO);
  });

  it("el nombre grande no llega a los ojos de quien está adelante, ni tapa la cara de su dueña", () => {
    let menos = 0;
    for (const pide of [CON_LUZ, SE_QUEDO]) for (const renglones of [1, 2] as const) for (let baja = 56; baja <= 130; baja += 2) {
      const gente = gradas(baja);
      // Solo donde los nombres van de verdad.
      if (renglonesDeLaBaranda(gente, LETRA, 90) < renglones) continue;
      const { crece, cajas } = poner(gente, [1], pide, 60, renglones), va = cajas[0] as Caja, frente = gente[5] as Cabeza;
      if (crece < pide) menos++;
      expect(va.y1, `${pide} ${renglones} ${baja}`).toBeLessThanOrEqual(frente.y + OJOS * frente.alto + ROZA * LETRA + 1e-6);
      expect(va.y0, `${pide} ${renglones} ${baja}`).toBeGreaterThanOrEqual(caraDe(gente[1] as Cabeza).y1 - ROZA * SE_QUEDO * LETRA - 1e-6);
    }
    expect(menos).toBeGreaterThan(3);
  });

  it("cuando quien ganó se sube a su baranda, su nombre crece igual y no les tapa la cara a las de al lado", () => {
    for (const sube of [0, 0.1, 0.25, 0.4]) for (const paso of [70, 90]) {
      const gente = gradas(200, paso).map((p, i) => (i === 1 ? { ...p, y: p.y - sube * alto } : p)), { crece, cajas } = poner(gente, [1], SE_QUEDO, 50), va = cajas[0] as Caja;
      expect(crece, `${sube} ${paso}`).toBeGreaterThanOrEqual(CON_LUZ);
      for (const i of [0, 2]) {
        const cara = caraDe(gente[i] as Cabeza);
        expect(pisan(va, { ...cara, y0: (gente[i] as Cabeza).y + OJOS * alto + ROZA * LETRA }), `${sube} ${paso}`).toBe(false);
      }
    }
  });
});

describe("dónde va el cartelito", () => {
  const zona: Caja = { x0: 0, y0: 0, x1: 1000, y1: 700 }, ana: Cabeza = { x: 500, y: 300, alto: 200 };
  const caja = (l: { x: number; y: number } | null, w = 160, h = 40): Caja => {
    if (!l) throw new Error("sin lugar");
    return { x0: l.x - w / 2, x1: l.x + w / 2, y0: l.y - h / 2, y1: l.y + h / 2 };
  };
  const chocan = (a: Caja, b: Caja): boolean => a.x0 < b.x1 && a.x1 > b.x0 && a.y0 < b.y1 && a.y1 > b.y0;

  it("sola, pegado a su cara y centrado, sin taparla y sin colita", () => {
    const c = caja(lugarDelCartelito({ de: ana, w: 160, h: 40, ocupado: [], zona }));
    expect(Math.abs((c.x0 + c.x1) / 2 - ana.x)).toBeLessThan(5);
    expect(chocan(c, caraDe(ana))).toBe(false);
    expect(caraDe(ana).y0 - c.y1).toBeLessThan(0.08 * ana.alto);
  });

  it("con otra cara arriba se va al pecho, y rodeada no sale: nunca tapa a nadie ni se va lejos", () => {
    const atras: Cabeza = { x: 500, y: 200, alto: 190 }, c = caja(lugarDelCartelito({ de: ana, w: 160, h: 40, ocupado: [caraDe(atras)], zona }));
    expect(c.y0).toBeGreaterThanOrEqual(caraDe(ana).y1);
    expect(chocan(c, caraDe(atras))).toBe(false);
    expect(lugarDelCartelito({ de: ana, w: 160, h: 40, ocupado: [{ x0: 200, y0: 0, x1: 800, y1: 700 }], zona })).toBeNull();
    expect(lugarDelCartelito({ de: { ...ana, x: -400 }, w: 160, h: 40, ocupado: [], zona })).toBeNull();
  });

  it("no va donde se leería como de otra: ni más cerca de una cara ajena que de la suya, ni con la colita pasándole por encima a alguien", () => {
    const nora: Cabeza = { x: 700, y: 300, alto: 200 }, tapada: Caja[] = [{ x0: 380, y0: 0, x1: 630, y1: 700 }], w = 60, h = 40;
    // Con todo lo de Ana tapado, el único lugar libre está al lado de Nora, o detrás de ella.
    const suelta = lugarDelCartelito({ de: ana, w, h, ocupado: [...tapada, caraDe(nora), { x0: 0, y0: 0, x1: 400, y1: 700 }], zona });
    expect(suelta).not.toBeNull();
    expect(lugarDelCartelito({ de: ana, w, h, caras: [caraDe(nora)], ocupado: [...tapada, { x0: 0, y0: 0, x1: 400, y1: 700 }], zona })).toBeNull();
    // Del otro lado no hay nadie: ahí sí, aunque quede separado.
    expect(lugarDelCartelito({ de: ana, w, h, caras: [caraDe(nora)], ocupado: tapada, zona })?.x).toBeLessThan(380);
  });

  it("si donde estaba todavía sirve, no salta", () => {
    const antes = { dx: 40, dy: 110 };
    expect(lugarDelCartelito({ de: { ...ana, x: 503 }, w: 160, h: 40, ocupado: [], zona, antes })).toEqual({ x: 543, y: 410 });
  });

  it("si quedó separado, la colita sale del cartelito hacia su cara, sin taparla. Pegado, no hace falta", () => {
    const f = caraDe(ana), lejos = (x: number, y: number): number => Math.hypot(Math.max(0, f.x0 - x, x - f.x1), Math.max(0, f.y0 - y, y - f.y1));
    for (const c of [{ x0: 420, y0: 200, x1: 580, y1: 240 }, { x0: 420, y0: 420, x1: 580, y1: 460 }, { x0: 600, y0: 330, x1: 760, y1: 370 }, { x0: 240, y0: 330, x1: 400, y1: 370 }]) {
      const q = colitaDe(ana, c);
      expect(q).not.toBeNull();
      const [x, y] = q?.punta as [number, number], [x0, y0, x1, y1] = q?.base as [number, number, number, number];
      expect(lejos(x, y)).toBeGreaterThan(0);
      expect(lejos(x, y)).toBeLessThan(Math.min(lejos(x0, y0), lejos(x1, y1)));
      for (const [a, b] of [[x0, y0], [x1, y1]] as const) expect(a >= c.x0 && a <= c.x1 && b >= c.y0 && b <= c.y1).toBe(true);
    }
    expect(colitaDe(ana, { x0: 420, y0: f.y0 - 44, x1: 580, y1: f.y0 - 4 })).toBeNull();
    expect(SE_ALEJA.persona).toBeLessThan(1);
  });
});

describe("cuándo se nombra al que señala la flecha", () => {
  it("a dos gajos y medio por segundo o menos cada uno dura al menos 0,4 s, y a más no", () => {
    expect(seNombraAlQueSenala(2.5, true)).toBe(true);
    expect(seNombraAlQueSenala(1.5, true)).toBe(true);
    expect(seNombraAlQueSenala(2.51, true)).toBe(false);
    expect(seNombraAlQueSenala(3, true)).toBe(false);
  });
  it("al arrancar, que también va lento, a nadie: recién cuando la rueda ya frena", () => {
    for (const w of [0, 0.4, 2.5]) expect(seNombraAlQueSenala(w, false)).toBe(false);
  });
});
