import { afterEach, describe, expect, it } from "vitest";
import { T, setPickSeed } from "../../src/i18n.ts";
import {
  GRACIA,
  JUEGOS,
  MARCADORES,
  apuesta,
  cuando,
  grabarPara,
  linea,
  ordenar,
  preparar,
  senalArranque,
  senalCamara,
  senales,
  senalesCarrera,
  senalesNombresPeloton,
  senalesConstelacion,
  senalesDuelo,
  senalesQuien,
  senalesRuleta,
  senalesSapo,
  senalesSubtitulos,
  senalesTombola,
  senalesTrueque,
  afueraTrueque,
  afueraPinata,
  afueraTeleferico,
  senalesEntrada,
  senalesFarol,
  senalesFinalista,
} from "./delatores-senales.mjs";

const NOMBRES = ["María Quispe", "Jorge Mamani", "Lucía Flores", "Carlos Choque", "Ana Vargas", "Diego Rojas", "Elena Condori", "Pablo Gutiérrez"];
const W = 1280, H = 720;

/**
 * Una traza armada a mano, con el formato del grabador. `pos(t)` devuelve, para
 * cada momento, `{ i: [x, y] }` con los nombres visibles; los cuadros van cada
 * `paso` segundos hasta `fin`.
 */
function traza({ ganador = 2, nombres = NOMBRES, pos = () => ({}), zoom = () => 1, subs = [], marks = [], revelado = 30, fin = 33, paso = 0.25, nums, trazos } = {}) {
  const frames = [];
  for (let t = 0; t <= fin + 1e-9; t += paso) {
    const f = [t, zoom(t)];
    for (const [i, p] of Object.entries(pos(t))) if (p) f.push(Number(i), p[0], p[1], 20, p[2] ?? 1);
    frames.push(f);
  }
  return {
    t0: 0, W, H, frames, subs, marks, revelado, fin,
    nums: nums ?? frames.map((f) => [f[0]]),
    trazos: trazos ?? [],
    pose: { names: nombres, winners: [ganador] },
  };
}

/** Todos visibles en fila, todo el show. */
const todosEnFila = (t) => Object.fromEntries(NOMBRES.map((_, i) => [i, [100 + i * 120, 360]]));

afterEach(() => setPickSeed(null));

/** Todas las variantes de una clave del diccionario en español, con los argumentos de ejemplo. */
function variantes(clave, args) {
  const v = T.es[clave];
  if (Array.isArray(v)) return v;
  if (typeof v === "string") return [v];
  const out = new Set();
  for (let k = 0; k < 40; k++) {
    setPickSeed(() => k / 40);
    out.add(v(...args));
  }
  return [...out];
}

describe("las líneas del relator que marcan momentos coinciden con src/i18n.ts", () => {
  const conNombre = ["Ana Vargas"];
  const casos = {
    cStart: [], cLast: [], cFoto: [],
    cSapCount: [], cSapLast: [], cSapNear: conNombre, cSapMissBy: conNombre, cSapAlAgua: conNombre,
    cWheelOn: conNombre, cWheelFalse: conNombre, cWheelMoved: [], cWheelLast: [],
    cTomDoor: [], cTomFake: ["7"], cTomBack: [], cTomBall: ["7"],
    cTroWobble: conNombre, cTroEdge: conNombre, cTroBoth: [true],
    cPinOut: conNombre, cPinAlmost: conNombre, cPinBreak: [],
    cOruArriveFrat: ["los", "Diablos de Oruro"],
    cChoOut: conNombre, cChoWobble: conNombre, cChoHold: conNombre, cChoBack: conNombre,
    cTelDoor: conNombre, cTelSlip: conNombre, cTelDock: [], cTelOff: conNombre,
    cPasClose: conNombre, cPasOut: conNombre,
    cConstNear: conNombre, cConstHeading: conNombre, cConstDecoy: [],
    trBusca: ["papa"], trCambio: ["maíz"], trCallejon: [], trNoEs: [],
  };

  it.each(Object.entries(casos))("%s", (clave, args) => {
    const re = MARCADORES[clave];
    expect(re, `falta el marcador de ${clave}`).toBeInstanceOf(RegExp);
    for (const s of variantes(clave, args)) expect(s).toMatch(re);
  });

  it("las del Toborochi coinciden con lo que dice el juego", async () => {
    const { TEXTOS } = await import("../../src/games/pixi/toborochi-textos.ts");
    expect(TEXTOS.es.colibri).toMatch(MARCADORES.tobColibri);
    expect(TEXTOS.es.hilo("Ana Vargas")).toMatch(MARCADORES.tobHilo);
    expect(TEXTOS.es.engancha("Ana Vargas")).toMatch(MARCADORES.tobEngancha);
    expect(TEXTOS.es.gana("Ana Vargas")).not.toMatch(MARCADORES.tobHilo);
  });

  it("las de Bolillas coinciden con lo que dice el juego, y ninguna otra línea suya las imita", async () => {
    const { TEXTOS } = await import("../../src/games/pixi/bolillas-textos.ts"), marcas = { quedanDos: "bolUltimo", ultimo: "bolUltimo", vaGanando: "bolAdelante", nadieSaca: "bolFirme" };
    for (const [clave, dice] of Object.entries(TEXTOS.es)) {
      const linea = typeof dice === "function" ? dice("Ana Vargas") : dice;
      for (const m of ["bolUltimo", "bolAdelante", "bolFirme"]) expect(MARCADORES[m].test(linea), `${clave} con ${m}`).toBe(marcas[clave] === m);
    }
  });

  it("las bajadas del teleférico, de a uno y de a varios, sin confundirse con la puerta ni con un grupo entero", () => {
    for (const s of variantes("cTelOffN", [["Ana Vargas", "Diego Rojas"], 0])) expect(s).toMatch(MARCADORES.cTelOffN);
    for (const s of variantes("cTelOffN", [["Ana Vargas", "Diego Rojas", "Nora Paz"], 4])) expect(s).toMatch(MARCADORES.cTelOffN);
    for (const s of variantes("cTelDoor", ["Ana Vargas"])) {
      expect(s).not.toMatch(MARCADORES.cTelOff);
      expect(s).not.toMatch(MARCADORES.cTelOffN);
    }
    const grupo = T.es.cTelGrupo(3, { nombre: "Vicuñas", articulo: "las" }, 4, 10);
    expect(grupo).not.toMatch(MARCADORES.cTelOff);
    expect(grupo).not.toMatch(MARCADORES.cTelOffN);
  });

  it("las que llevan un número", () => {
    for (const n of [2, 8, 12]) {
      expect(T.es.cTroCount(n)).toMatch(MARCADORES.cTroCount);
      for (const f of [1, 3]) expect(T.es.cOruGo(n, f)).toMatch(MARCADORES.cOruGo);
      expect(T.es.cChoCount(n)).toMatch(MARCADORES.cChoCount);
    }
  });

  it("quienes atajan su dulce en la piñata, de a una, de a varias y con \"y tantos más\"", () => {
    for (const s of variantes("cPinOutMany", [["Ana Vargas", "Diego Rojas"]])) expect(s).toMatch(MARCADORES.cPinOut);
    for (const s of variantes("cPinOutMore", ["Ana Vargas", 3])) expect(s).toMatch(MARCADORES.cPinOut);
    for (const s of variantes("cPinAlmost", ["Ana Vargas"])) expect(s).not.toMatch(MARCADORES.cPinOut);
    for (const s of variantes("cPinLast", ["Ana Vargas", "Diego Rojas"])) {
      expect(s).toMatch(MARCADORES.cPinLast);
      expect(s).not.toMatch(MARCADORES.cPinOut);
    }
    // Con varias estrellas la línea no nombra a nadie: no dice quiénes siguen.
    expect(T.es.cPinLastMany(4, 3)).not.toMatch(MARCADORES.cPinLast);
    expect(T.es.cPinBreakMany).toMatch(MARCADORES.cPinBreak);
  });

  it("Oruro: el susto y la caída con cada prenda, y la parada falsa de una fraternidad", () => {
    for (const prenda of ["sombrero", "montera", "mascara"]) {
      expect(T.es.cOruScare("Ana Vargas", prenda)).toMatch(MARCADORES.cOruScare);
      expect(T.es.cOruFall("Ana Vargas", prenda)).toMatch(MARCADORES.cOruFall);
      expect(T.es.cOruFall("", prenda)).toMatch(MARCADORES.cOruFall);
      expect(T.es.cOruScare("Ana Vargas", prenda)).not.toMatch(MARCADORES.cOruFall);
    }
    expect(T.es.cOruFake("los", "Morenos")).toMatch(MARCADORES.cOruFake);
    expect(T.es.cOruFakeOne("Ana Vargas")).toMatch(MARCADORES.cOruFake);
    expect(T.es.cOruGo(1, 1)).toMatch(MARCADORES.cOruGo);
    expect(T.es.cOruMemStay(2, ["Ana Vargas"])).toMatch(MARCADORES.cOruStay);
    expect(T.es.cOruMemStay(3, ["Ana Vargas", "Diego Rojas"])).toMatch(MARCADORES.cOruStay);
    expect(T.es.cOruFratStay(1, "los", "Morenos", 0)).toMatch(MARCADORES.cOruStay);
    expect(T.es.cOruMemMany(4, 5, "los", "Morenos")).toMatch(MARCADORES.cOruStay);
    expect(T.es.cOruMemPrize(4, 1, 1)).toMatch(MARCADORES.cOruStay);
    expect(T.es.cOruGo(2, 1)).toMatch(MARCADORES.cOruGo);
  });

  it("el cartel del ganador, con uno y con varios", () => {
    for (const many of [false, true]) for (const s of variantes("cWin", ["Ana Vargas", many])) expect(s).toMatch(MARCADORES.cWin);
  });

  it("las respuestas de De pie, que sientan a algunos o a nadie, y el empate", () => {
    for (const f of [T.es.cQuiSitL("R", true), T.es.cQuiSitM(false), T.es.cQuiSitG(6, true), T.es.cQuiSitO(40, false)]) {
      for (const k of [0, 1]) {
        expect(T.es.cQuiYes(f, k)).toMatch(MARCADORES.cQuiAnswer);
        expect(T.es.cQuiNo(f, k)).toMatch(MARCADORES.cQuiAnswer);
      }
    }
    for (const has of [true, false]) expect(T.es.cQuiNone(has)).toMatch(MARCADORES.cQuiAnswer);
    expect(T.es.cQuiTie).toMatch(MARCADORES.cQuiTie);
    expect(T.es.cQuiTope).toMatch(MARCADORES.cQuiTie);
    expect(T.es.cQuiFinal("Ana Vargas, Diego Rojas")).not.toMatch(MARCADORES.cQuiAnswer);
  });

  it("no se confunden entre sí donde importa", () => {
    expect("¡Se tambalea!").not.toMatch(MARCADORES.cTroWobble);
    expect("¡María Quispe y Diego Rojas se soltaron!").not.toMatch(MARCADORES.cChoOut);
    expect("¡Ahí va la argolla!").not.toMatch(MARCADORES.cSapLast);
  });
});

describe("quién sigue en juego", () => {
  it("al que nombran y desaparece en seguida se lo da por afuera desde que lo nombran", () => {
    const tr = traza({
      pos: (t) => ({ ...todosEnFila(t), 0: t < 5.5 ? [100, 360] : null }),
      subs: [[5, "¡Se cayó el de María Quispe!"]],
    });
    const P = preparar(tr, { candidatos: "visibles" });
    expect(P.sigue(0, 5)).toBe(false);
    expect(P.sigue(0, 5.5 - GRACIA - 0.5)).toBe(true);
    expect(P.vivos(5)).not.toContain(0);
    expect(P.vivos(5)).toHaveLength(7);
  });

  it("el que sigue en pantalla al revelado no salió nunca; el que nunca se vio no está", () => {
    const tr = traza({ pos: (t) => ({ 2: [600, 300], 3: t < 10 ? [700, 300] : null }) });
    const P = preparar(tr, { candidatos: "visibles" });
    expect(P.sigue(2, 29.9)).toBe(true);
    expect(P.sigue(3, 5)).toBe(true);
    expect(P.sigue(3, 9)).toBe(false);
    expect(P.sigue(4, 0)).toBe(false);
    expect(preparar(tr, { candidatos: "todos" }).vivos(29)).toHaveLength(8);
  });

  it("en el teleférico sale el que nombran al bajarse, aunque su nombre siga tachado en el andén, y decide la última bajada", () => {
    // Todos a la vista todo el show (las cabinas y el andén). A los 5 baja un grupo entero (sin nombres); a los 10 la
    // bajada grande nombra al 0 y al 1; a los 17 baja el 3, el que acompañaba al 2 hasta la última estación.
    const tr = traza({
      pos: todosEnFila,
      subs: [[5, "¡Estación 1! Se bajan las Vicuñas (4). Quedan 4"], [10, "¡Se bajan María Quispe y Jorge Mamani!"], [14, "¿Quién llega arriba?"], [17, "¡Se baja Carlos Choque!"], [22, "¡TOCÓ LA CUMBRE!"]],
    });
    const P = preparar(tr, JUEGOS.teleferico);
    expect(P.corte).toBe(17);
    expect([...afueraTeleferico(P)]).toEqual([[0, 10], [1, 10], [3, 17]]);
    // Como con los que desaparecen: el que sale en menos de `GRACIA` ya está afuera.
    expect(P.sigue(0, 7)).toBe(true);
    expect(P.sigue(0, 8)).toBe(false);
    expect(P.sigue(3, 16)).toBe(true);
    // La línea que despide a los de la bajada grande no es una pista: es el embudo.
    expect(senales(tr, "teleferico").senales["nombra-primero"]).toBeUndefined();
  });

  it("en la piñata ya tiene su dulce quien nombran al atajarlo, aunque todos los nombres estén a la vista", () => {
    // Todos con su nombre; el 0 y el 5 atajan a los 6 y a los 12; el 2,
    // que gana, se asoma a los 20,5.
    const tr = traza({
      pos: todosEnFila,
      subs: [[6, "¡María Quispe ya tiene su dulce!"], [12, "¡Diego Rojas y Ana Vargas ya tienen su dulce!"], [20.5, "¡Casi lo ataja Lucía Flores!"], [26, "¡AHÍ VA LA ESTRELLA!"]],
    });
    const P = preparar(tr, JUEGOS.pinata);
    expect([...afueraPinata(P)]).toEqual([[0, 6], [5, 12], [4, 12]]);
    expect(P.sigue(0, 3)).toBe(true);
    expect(P.sigue(0, 6)).toBe(false);
    expect(P.sigue(2, 25)).toBe(true);
    // El susto se mide: el que se asoma es el que gana, entre los cinco que quedan.
    expect(senales(tr, "pinata").senales.asoma["el-nombrado"]).toEqual({ acierta: true, azar: 1 / 5 });
  });

  it("en la piñata se mide si gana quien pega: con el palo que cambia de manos sale parejo, y con quien pega siempre último, marcado al revés", () => {
    // Ocho personas: salen de a una, una cada dos segundos, y quedan dos. `fija`: pega siempre la 0 y su dulce es el último, salvo que quede entre las dos.
    const ronda = (s, fija) => {
      const azar = (k) => Math.abs(Math.sin(s * 12.9898 + k * 78.233) * 43758.5453) % 1, orden = NOMBRES.map((_, i) => i).sort((a, b) => azar(a) - azar(b)), quedan = orden.slice(-2);
      const caen = fija && !quedan.includes(0) ? [...orden.slice(0, 6).filter((i) => i !== 0), 0] : orden.slice(0, 6), marks = [], siguen = [[0, 0, 1, 2, 3, 4, 5, 6, 7]];
      let faltan = [0, 1, 2, 3, 4, 5, 6, 7], pega = 0;
      marks.push([0, "pega", "0"]);
      caen.forEach((i, k) => {
        faltan = faltan.filter((x) => x !== i);
        siguen.push([4 + 2 * k, ...faltan]);
        if (i === pega && !fija) marks.push([5 + 2 * k, "pega", String((pega = faltan[s % faltan.length]))]);
      });
      return { ...traza({ ganador: quedan[azar(99) < 0.5 ? 0 : 1], pos: todosEnFila, marks, subs: [[26, "¡AHÍ VA LA ESTRELLA!"]] }), siguen };
    };
    const razon = (fija, regla) => {
      let acierta = 0, azar = 0;
      for (let s = 1; s <= 600; s++) {
        const r = senales(ronda(s, fija), "pinata").senales["quien-pega"]?.[regla];
        if (!r) continue;
        acierta += r.acierta ? 1 : 0;
        azar += r.azar;
      }
      return { razon: acierta / azar, azar };
    };
    for (const regla of ["antes-del-ultimo", "al-abrirse"]) {
      expect(razon(false, regla).azar, regla).toBeGreaterThan(100);
      expect(Math.abs(razon(false, regla).razon - 1), regla).toBeLessThan(0.2);
    }
    expect(razon(true, "antes-del-ultimo").razon).toBeLessThan(0.55);
    // La hora: antes de que caiga el último, y ahí todavía faltan tres.
    expect(senales(ronda(3, false), "pinata").senales["quien-pega"]["antes-del-ultimo"].azar).toBeCloseTo(1 / 3, 9);
  });

  it("en la piñata, cuando el relator dice quiénes faltan, los demás ya tienen su dulce aunque no los haya nombrado", () => {
    const tr = traza({
      pos: todosEnFila,
      subs: [[6, "¡María Quispe y 3 más ya tienen su dulce!"], [20, "¡Faltan Lucía Flores y Pablo Gutiérrez!"], [26, "¡AHÍ VA LA ESTRELLA!"]],
    });
    const P = preparar(tr, JUEGOS.pinata);
    expect(P.vivos(25)).toEqual([2, 7]);
    expect(P.vivos(10)).toEqual([1, 2, 3, 4, 5, 6, 7]);
    // Los dos que nombra son los que quedan: nombrarlos no adelanta nada.
    expect(senales(tr, "pinata").senales["nombra-mas"]?.el ?? null).toBeNull();
  });

  it("lo que no se ve no cuenta: transparente, chico o fuera de la pantalla", () => {
    const tr = traza({ pos: () => ({ 0: [100, 360, 0.3], 1: [-50, 360], 2: [600, 300] }) });
    const P = preparar(tr);
    expect(P.primera[0]).toBeNull();
    expect(P.primera[1]).toBeNull();
    expect(P.primera[2]).toBe(0);
  });
});

describe("cuándo pasa un momento", () => {
  const tr = traza({
    subs: [[1, "¡ALLÁ VAN!"], [4, "¡Ojos arriba!"], [6, "¡La última argolla!"], [8, "¡La última argolla!"], [31, "¡ES PARA Lucía Flores!"]],
    marks: [[0, "arco", "duelo"], [7.5, "mitad", "3"]],
  });
  const P = preparar(tr);

  it("por la línea, la primera o la última, con espera", () => {
    expect(cuando(P, { clave: "cStart" })).toBe(1);
    expect(cuando(P, { clave: "cSapLast" })).toBe(6);
    expect(cuando(P, { clave: "cSapLast", ultima: true })).toBe(8);
    expect(cuando(P, { claves: ["cWheelLast", "cSapLast"], mas: 0.5 })).toBe(6.5);
    expect(cuando(P, { clave: "cFoto" })).toBeNull();
  });

  it("por lo que anota el juego, o por fracción del show", () => {
    expect(cuando(P, { marca: "mitad" })).toBe(7.5);
    expect(cuando(P, { frac: 0.5 })).toBe(15);
    expect(cuando(P, null)).toBeNull();
  });

  it("el corte nunca pasa del revelado, y el arco sale de lo que anota el juego", () => {
    expect(preparar(tr, { corte: { clave: "cSapLast" } }).corte).toBe(6);
    expect(preparar(tr, { corte: { clave: "cFoto" } }).corte).toBe(30);
    expect(P.arco).toBe("duelo");
  });
});

describe("una apuesta", () => {
  it("acierta si el ganador está en el grupo, con el azar del tamaño del grupo", () => {
    expect(apuesta([2], [0, 1, 2, 3], 2)).toEqual({ acierta: true, azar: 0.25 });
    expect(apuesta([1, 3], [0, 1, 2, 3], 2)).toEqual({ acierta: false, azar: 0.5 });
    expect(apuesta([1, 1, 9], [0, 1, 2, 3], 2)).toEqual({ acierta: false, azar: 0.25 });
  });

  it("no informa si el ganador no está entre los que siguen, o si apuesta por nadie o por todos", () => {
    expect(apuesta([2], [0, 1], 2)).toBeNull();
    expect(apuesta([], [0, 1, 2], 2)).toBeNull();
    expect(apuesta([7], [0, 1, 2], 2)).toBeNull();
    expect(apuesta([0, 1, 2], [0, 1, 2], 2)).toBeNull();
  });

  it("ordena por x, por y, o por ángulo desde las doce en el sentido del reloj", () => {
    const labs = new Map([[0, { x: 500, y: 200 }], [1, { x: 700, y: 400 }], [2, { x: 500, y: 600 }], [3, { x: 300, y: 400 }]]);
    expect(ordenar(labs, "x")).toEqual([3, 0, 2, 1]);
    expect(ordenar(labs, "y")).toEqual([0, 1, 3, 2]);
    expect(ordenar(labs, "angulo")).toEqual([0, 1, 2, 3]);
  });
});

describe("lo que dicen los subtítulos", () => {
  const P = preparar(
    traza({
      pos: todosEnFila,
      subs: [
        [2, "¡ALLÁ VAN!"],
        [3, "¡Jorge Mamani se pone primero!"],
        [6, "¡Pelea de llamas: Diego Rojas contra Ana Vargas!"],
        [9, "¡Jorge Mamani los pasa a todos!"],
        [12, "¡Lucía Flores viene de atrás!"],
        [20, "¡Mano a mano Jorge Mamani y Lucía Flores!"],
        [31, "¡GANA Lucía Flores!"],
      ],
    }),
  );
  const s = senalesSubtitulos(P);

  it("el primero, el último que nombran solo y el más nombrado", () => {
    expect(s["nombra-primero"].el).toEqual({ acierta: false, azar: 1 / 8 });
    expect(s["nombra-ultimo"].el).toEqual({ acierta: true, azar: 1 / 8 });
    expect(s["nombra-mas"].el).toEqual({ acierta: false, azar: 1 / 8 });
  });

  it("los nombrados contra los que nunca nombraron", () => {
    // Jorge, Diego, Ana y Lucía, de ocho.
    expect(s.drama.nombrados).toEqual({ acierta: true, azar: 0.5 });
    expect(s.drama.callados).toEqual({ acierta: false, azar: 0.5 });
  });

  it("en la última línea que nombra a dos con el ganador, quién va primero", () => {
    expect(s["orden-dos"]["el-primero"]).toEqual({ acierta: false, azar: 0.5 });
    expect(s["orden-dos"]["el-segundo"]).toEqual({ acierta: true, azar: 0.5 });
  });

  it("lo que se dice después del corte no cuenta", () => {
    const Q = preparar(traza({ pos: todosEnFila, subs: [[3, "¡Ana Vargas pasa adelante!"], [12, "¡Lucía Flores viene de atrás!"]] }), { corte: { frac: 0.2 } });
    expect(senalesSubtitulos(Q)["nombra-ultimo"].el.acierta).toBe(false);
  });
});

describe("la cámara", () => {
  it("en los acercamientos, el nombre del centro: el que más tiempo y el último", () => {
    const P = preparar(
      traza({
        zoom: (t) => (t > 20 && t < 28 ? 2 : 1),
        pos: (t) => ({ ...todosEnFila(t), 2: t > 22 ? [640, 360] : [1000, 100], 5: t <= 22 ? [650, 370] : [100, 100] }),
      }),
    );
    const c = senalCamara(P).camara;
    // Diego estuvo en el centro de 20 a 22, Lucía de 22 a 28.
    expect(c.ultimo).toEqual({ acierta: true, azar: 1 / 8 });
    expect(c["mas-tiempo"]).toEqual({ acierta: true, azar: 1 / 8 });
  });

  it("si empatan en tiempo, apuesta por los dos", () => {
    const P = preparar(
      traza({
        zoom: (t) => (t >= 20 && t < 24 ? 2 : 1),
        pos: (t) => ({ ...todosEnFila(t), 2: t >= 22 ? [640, 360] : [1000, 100], 5: t < 22 ? [650, 370] : [100, 100] }),
      }),
    );
    expect(senalCamara(P).camara["mas-tiempo"].azar).toBeCloseTo(2 / 8, 12);
  });

  it("sin acercamientos no hay señal", () => {
    expect(senalCamara(preparar(traza({ pos: todosEnFila })))).toEqual({});
  });

  it("con un tramo largo antes de la carrera, la zoom de siempre se mide desde la largada", () => {
    // 20 s de cámara quieta a zoom 1 (el pelotón), la carrera a 1,4 y un acercamiento de verdad de 26 a 28.
    // Diego (el 5) está en el centro en el acercamiento; Lucía (la ganadora, el 2) llega al centro al final.
    const armar = (conLargada = true) =>
      preparar(
        traza({
          zoom: (t) => (t < 20 ? 1 : t >= 26 && t < 28 ? 2.2 : 1.4),
          pos: (t) => ({ ...todosEnFila(t), 2: t >= 28 ? [640, 360] : [1000, 100], 5: t >= 26 && t < 28 ? [650, 370] : [100, 100] }),
          subs: conLargada ? [[20, "¡YA ESTÁN EN CARRERA!"]] : [],
        }),
      );
    // Con la mediana de todos los cuadros (zoom 1), cada cuadro de la carrera es un "acercamiento": el último
    // nombre del centro es el que llega primero, la ganadora.
    expect(senalCamara(armar()).camara.ultimo.acierta).toBe(true);
    // Con la zoom de siempre medida desde la largada (1,4), solo cuenta el acercamiento: el nombre del centro era Diego.
    expect(senalCamara(armar(), { camaraDesde: { clave: "cStart" } }).camara.ultimo.acierta).toBe(false);
    // Si la traza no trae la largada, se mide como siempre en vez de romperse.
    expect(senalCamara(armar(false), { camaraDesde: { clave: "cStart" } }).camara.ultimo.acierta).toBe(true);
  });

  it("la carrera mide la zoom de siempre desde la largada", () => {
    expect(JUEGOS.race.camaraDesde).toEqual({ clave: "cStart" });
  });
});

describe("dónde arranca cada uno", () => {
  it("el puesto del ganador en el orden de la pantalla, una regla por puesto", () => {
    const P = preparar(traza({ ganador: 5, pos: (t) => Object.fromEntries(NOMBRES.map((_, i) => [i, [400, 100 + i * 60]])), subs: [[1, "¡ALLÁ VAN!"]] }));
    const a = senalArranque(P, { arranque: { desde: { clave: "cStart" }, orden: "y" } })["arranque-y"];
    expect(Object.keys(a)).toHaveLength(8);
    expect(a["puesto-6"]).toEqual({ acierta: true, azar: 1 / 8 });
    expect(a["puesto-1"]).toEqual({ acierta: false, azar: 1 / 8 });
  });

  it("varias formas de mirar el mismo arranque", () => {
    const P = preparar(traza({ pos: todosEnFila }));
    const a = senalArranque(P, { arranque: [{ orden: "x" }, { orden: "y" }] });
    expect(Object.keys(a)).toEqual(["arranque-x", "arranque-y"]);
  });
});

describe("el mano a mano", () => {
  it("de qué lado está cada uno, y quién salta primero", () => {
    const P = preparar(
      traza({
        pos: (t) => {
          if (t < 10) return todosEnFila(t);
          const salto = t > 14 && t < 14.6 ? 40 : 0;
          return { 2: [400, 400 - salto], 7: [800, 420] };
        },
        subs: [[11, "¡Lucía Flores y Pablo Gutiérrez, cara a cara!"], [20, "¡Los Diablos llegaron al Socavón!"]],
      }),
      { corte: { clave: "cOruArriveFrat" } },
    );
    const d = senalesDuelo(P, { salta: true });
    expect(d["lado-x"].izquierda).toEqual({ acierta: true, azar: 0.5 });
    expect(d["lado-y"].arriba).toEqual({ acierta: true, azar: 0.5 });
    expect(d["salta-primero"].el).toEqual({ acierta: true, azar: 0.5 });
  });

  it("y a la mitad del mano a mano, después de que se cruzan a su lugar", () => {
    const P = preparar(
      traza({
        pos: (t) => (t < 10 ? todosEnFila(t) : t < 13 ? { 2: [800, 400], 7: [400, 420] } : { 2: [400, 380], 7: [800, 420] }),
        subs: [[11, "¡Lucía Flores y Pablo Gutiérrez, cara a cara!"], [20, "¡Los Diablos llegaron al Socavón!"]],
      }),
      { corte: { clave: "cOruArriveFrat" } },
    );
    const d = senalesDuelo(P);
    expect(d["lado-x"].derecha).toEqual({ acierta: true, azar: 0.5 });
    expect(d["lado-x-medio"].izquierda).toEqual({ acierta: true, azar: 0.5 });
    expect(d["lado-y-medio"].arriba).toEqual({ acierta: true, azar: 0.5 });
    expect(P.tiempos["lado-x-medio"]).toBe(15.5);
  });

  it("sin línea de dos, cuando en pantalla quedan dos", () => {
    const P = preparar(traza({ pos: (t) => (t < 10 ? todosEnFila(t) : { 2: [900, 300], 4: [300, 300] }) }));
    expect(senalesDuelo(P)["lado-x"].derecha).toEqual({ acierta: true, azar: 0.5 });
  });
});

describe("una clase de línea", () => {
  it("la última de esas líneas, por la persona que nombra", () => {
    const P = preparar(traza({ pos: todosEnFila, subs: [[5, "¡Cabecea el de Ana Vargas!"], [9, "¡Lucía Flores se tambalea!"]] }));
    const f = linea("cabecea", ["cTroWobble"]);
    expect(f.name).toBe("linea-cabecea");
    expect(f(P).cabecea["el-nombrado"]).toEqual({ acierta: true, azar: 1 / 8 });
    expect(linea("otra", ["cPinAlmost"])(P)).toEqual({});
  });

  it("hasta el revelado, para lo que pasa después del corte", () => {
    const P = preparar(traza({ pos: todosEnFila, subs: [[20, "¡Sale la 4!"]] }), { candidatos: "todos", numeros: false, corte: { frac: 0.1 } });
    expect(linea("asoma", ["cTomFake"])(P)).toEqual({});
    const Q = preparar(traza({ subs: [[20, "¡Sale la 4!"]] }), { candidatos: "todos", numeros: true, corte: { frac: 0.1 } });
    expect(linea("asoma", ["cTomFake"], { hasta: "revelado" })(Q).asoma["el-nombrado"]).toEqual({ acierta: false, azar: 1 / 8 });
  });
});

describe("las señales de cada juego", () => {
  it("la carrera: el puesto de la ganadora a cada altura, y la recta", () => {
    const marks = [[0, "arco", "duelo"], [0, "clasificatoria", "8/8"], [1, "puesto", "5"], [5, "puesto", "3"], [11, "mitad", "3"], [14, "puesto", "2"], [19, "puesto", "1"]];
    // Largada a los 5, mitad a los 11: la carrera dura 12 s.
    const P = preparar(traza({ pos: todosEnFila, marks, subs: [[5, "¡ALLÁ VAN!"]] }));
    const c = senalesCarrera(P);
    expect(c["puesto-25"]["puesto-3"]).toEqual({ acierta: true, azar: 1 / 8 });
    expect(c["puesto-50"]["puesto-3"].acierta).toBe(true);
    expect(c["puesto-75"]["puesto-2"].acierta).toBe(true);
    // Al 90% (15,8 s) va segunda.
    expect(c.recta).toEqual({ primera: { acierta: false, azar: 0.5 }, segunda: { acierta: true, azar: 0.5 } });
  });

  it("el pelotón: si gana el de nombre más largo o más corto entre los que siguen", () => {
    // Largada de la final a los 20 s: el pelotón mide 12 s (de 0 a 12), y a los 3, 6 y 9 s miran las reglas.
    const marks = [[0, "arco", "duelo"], [0, "clasificatoria", "8/8"], [0, "peloton", "20"]];
    const P = preparar(traza({ pos: todosEnFila, marks, subs: [[20, "¡ALLÁ VAN!"]], ganador: 3, revelado: 40, fin: 43 }));
    const c = senalesNombresPeloton(P);
    // "Pablo Gutiérrez" (15) es el más largo, "Ana Vargas" (10) el más corto; gana Carlos Choque (13).
    expect(c["nombre-largo-50"].el).toEqual({ acierta: false, azar: 1 / 8 });
    expect(c["nombre-corto-50"].el).toEqual({ acierta: false, azar: 1 / 8 });
    expect(Object.keys(c)).toHaveLength(6);
    // Sin pelotón (con 8 o menos), no hay nada que medir.
    expect(senalesNombresPeloton(preparar(traza({ pos: todosEnFila, marks: [[0, "peloton", "0"]], subs: [[20, "¡ALLÁ VAN!"]] })))).toEqual({});
  });

  it("el sapo: el del casi, sus vecinos y el que queda entre dos casi", () => {
    // Ocho agujeros en ronda: desde las doce en el sentido del reloj, 0..7.
    const ronda = Object.fromEntries(NOMBRES.map((_, i) => [i, [640 + 250 * Math.sin((i * Math.PI) / 4), 360 - 250 * Math.cos((i * Math.PI) / 4)]]));
    const P = preparar(
      traza({
        ganador: 3,
        pos: () => ronda,
        subs: [[1, "¡Cada ranita es de alguien!"], [8, "¡Casi corona a la de Lucía Flores!"], [12, "¡Casi corona a la de Ana Vargas!"], [15, "¡La última argolla!"]],
      }),
      { corte: { clave: "cSapLast" } },
    );
    const s = senalesSapo(P);
    expect(s.casi["el-del-casi"]).toEqual({ acierta: false, azar: 1 / 8 });
    expect(s.casi["sus-vecinos"]).toEqual({ acierta: true, azar: 2 / 8 });
    expect(s["entre-casis"].medio).toEqual({ acierta: true, azar: 1 / 8 });
  });

  it("el sapo: la que se quedó al lado del golpe, contra las que siguen sentadas", () => {
    const ronda = Object.fromEntries(NOMBRES.map((_, i) => [i, [640 + 250 * Math.sin((i * Math.PI) / 4), 360 - 250 * Math.cos((i * Math.PI) / 4)]]));
    const P = preparar(
      traza({
        ganador: 3,
        pos: () => ronda,
        // Saltan 0 y 2, y quedan más cerca que 2 la 1 y la 3. Después saltan 5 y 6, sin nadie en el medio. El casi es de la 1.
        marks: [[4, "susto", "0,1,3,2,4,5,6,7|0,2"], [6, "susto", "5,6,7,4,3,1|5,6"]],
        subs: [[1, "¡Cada ranita es de alguien!"], [4, "¡Al agua María Quispe y Lucía Flores!"], [6, "¡Al agua Diego Rojas y Elena Condori!"], [8, "¡Casi corona a la de Jorge Mamani!"], [15, "¡La última argolla!"]],
      }),
      JUEGOS.sapo,
    );
    expect(P.vivos(7)).toEqual([1, 3, 4, 7]);
    const s = senalesSapo(P);
    expect(s["no-salto"]["la-de-al-lado"]).toEqual({ acierta: true, azar: 2 / 4 });
    expect(s["no-salto"]["sin-casi"]).toEqual({ acierta: true, azar: 1 / 4 });
    // El casi se mide contra las cuatro que quedan, y no contra las ocho del principio.
    expect(s.casi["el-del-casi"]).toEqual({ acierta: false, azar: 1 / 4 });
  });

  it("la ruleta: el gajo que sigue al último nombrado", () => {
    const P = preparar(traza({ subs: [[20, "¡Hola, Jorge Mamani!"], [22, "¿Se queda con Jorge Mamani?"], [24, "¡UY, SIGUE!"]] }), JUEGOS.wheel);
    const g = senalesRuleta(P).gajo;
    expect(g["el-siguiente"]).toEqual({ acierta: true, azar: 1 / 8 });
    expect(g["el-nombrado"].acierta).toBe(false);
    expect(linea("amague", ["cWheelFalse"])(P).amague["el-nombrado"].acierta).toBe(false);
  });

  it("la tómbola: la bola que espera en la boca cuando se abre la puerta", () => {
    const nums = [];
    for (let t = 0; t <= 33; t += 0.25) nums.push([t, 2, 650, 370, 30, 1, 5, 400, 200, 30, 1, 6, 900, 600, 30, 1]);
    const P = preparar(traza({ nums, subs: [[24, "¡SE ABRE LA PUERTA!"], [27, "¡Es la 3!"]] }), JUEGOS.tombola);
    expect(P.corte).toBe(24);
    expect(senalesTombola(P).compuerta["la-de-la-boca"]).toEqual({ acierta: true, azar: 1 / 8 });
  });

  it("¿Quién es?: la carta donde frena el foco antes de la última respuesta", () => {
    const trazos = [[18, 0, 300, 300, 130, 170], [19.5, 0, 700, 300, 130, 170]];
    const P = preparar(
      traza({ pos: () => ({ 2: [700, 280], 4: [300, 280], 6: [500, 280] }), trazos, subs: [[20, "¡No tiene Z! Se da vuelta una."]] }),
      JUEGOS.quien,
    );
    expect(senalesQuien(P).foco["la-del-foco"]).toEqual({ acierta: true, azar: 1 / 3 });
  });

  it("la constelación: la vecina del amague", () => {
    const cielo = { 0: [100, 100], 1: [300, 120], 2: [520, 400], 3: [900, 200], 4: [480, 430], 5: [1100, 600], 6: [200, 600], 7: [700, 650] };
    const P = preparar(
      traza({ pos: (t) => (t < 5 ? cielo : {}), subs: [[25, "¿Se queda en Ana Vargas…?"], [26, "¡NOOO, SIGUE DE LARGO!"]] }),
      JUEGOS.stellar,
    );
    const a = senalesConstelacion(P).amague;
    expect(a["la-del-amague"]).toEqual({ acierta: false, azar: 1 / 8 });
    expect(a["su-vecina"]).toEqual({ acierta: true, azar: 1 / 8 });
  });
});

/**
 * Una feria de ocho puestos en dos filas, armada como la dibuja el trueque: el
 * nombre 53 unidades arriba del centro del puesto, el aro de los prendidos de
 * 45 de radio, y la cámara que se acerca a 1,25 cuando empiezan los pases.
 * Gana el 2. Pase 1 (5 s): se prenden el 0 y el 5, y cambia el 0. Pase 2
 * (8,5 s): se prenden el 3 y el 6; el 6 es un callejón y cambia el 3. La
 * entrega (13,6 s): se prenden el 2 y el 7; prueba el 7, "es para el otro", y
 * llega al 2.
 */
function feria(fila = 200) {
  const puesto = (i) => [200 + (i % 4) * 250, 250 + Math.floor(i / 4) * fila];
  const z = (t) => (t < 5 ? 1 : 1.25);
  const o = (t) => (t < 5 ? [0, 0] : [W / 2 - 1.25 * 640, H / 2 - 1.25 * 360]);
  const aPantalla = (t, [x, y]) => [o(t)[0] + z(t) * x, o(t)[1] + z(t) * y];
  const nombre = (t, i) => aPantalla(t, [puesto(i)[0], puesto(i)[1] - 53]);
  const intentos = [[0, 6.15, 7.6], [6, 9.65, 11.1], [3, 11.25, 12.7], [7, 14.75, 16.2], [2, 16.35, 20]];
  const pos = (t) => {
    const out = {};
    if (t >= 1.5 && t < 4.6) for (let i = 0; i < 8; i++) out[i] = nombre(t, i);
    for (const [i, a, b] of intentos) if (t >= a && t < b) out[i] = nombre(t, i);
    return out;
  };
  const luces = (t) => (t < 5 ? [] : t < 8.5 ? [0, 5] : t < 13.6 ? [3, 6] : t < 17 ? [2, 7] : []);
  const tr = traza({
    pos, zoom: z, revelado: 17, fin: 20,
    subs: [[5, "¿Quién acepta papa?"], [6.8, "¡Cambio! Ahora es maíz"], [8.5, "¿Quién acepta maíz?"], [10.3, "¡Callejón sin salida!"],
      [11.9, "¡Cambio! Ahora es quinua"], [13.6, "¿Quién acepta quinua?"], [15.4, "¡No, es para el otro!"], [16.95, "¡ES PARA Lucía Flores!"]],
  });
  tr.escena = tr.frames.map(([t]) => [t, ...o(t), z(t), 0, 0, z(t)]);
  tr.trazos = tr.frames.filter(([t]) => luces(t).length).map(([t]) => [t, ...luces(t).flatMap((i) => [0, ...aPantalla(t, puesto(i)), 90 * z(t), 90 * z(t)])]);
  return tr;
}

describe("el trueque", () => {
  it("sale el que cambia o es un callejón, cuando lo dice el relator", () => {
    const P = preparar(feria(), JUEGOS.trueque);
    expect([...afueraTrueque(P)]).toEqual([[0, 6.8], [6, 10.3], [3, 11.9], [7, 15.4]]);
    // Como con los que desaparecen: el que sale en menos de `GRACIA` ya está afuera.
    expect(P.sigue(0, 6.8 - GRACIA - 0.1)).toBe(true);
    expect(P.sigue(0, 6.8 - GRACIA + 0.1)).toBe(false);
    expect(P.corte).toBe(13.6);
    expect(P.vivos(P.corte - 0.001)).toEqual([1, 2, 4, 5, 7]);
  });

  it("los prendidos de antes de la entrega, y el primero que prueba la entrega", () => {
    const P = preparar(feria(), JUEGOS.trueque);
    const s = senalesTrueque(P);
    expect(s["prendido-antes"]).toEqual({ prendidos: { acierta: false, azar: 1 / 5 }, "nunca-prendidos": { acierta: true, azar: 4 / 5 } });
    expect(s.entrega).toEqual({ "el-primero": { acierta: false, azar: 1 / 2 }, "los-otros": { acierta: true, azar: 1 / 2 } });
    // Los prendidos se cuentan al empezar la entrega; el primero, cuando el encargo llega a su puesto.
    expect(P.tiempos).toEqual({ "prendido-antes": 13.6, entrega: 14.75 });
  });

  it("el aro es del puesto de su nombre, no del de la fila de abajo", () => {
    // Con las filas a 90, el nombre del puesto de abajo queda a 37 del centro
    // del aro y el propio a 53: por cercanía al centro, el aro del 0 sería del 4.
    const tr = feria(90);
    expect(senalesTrueque(preparar(tr, JUEGOS.trueque))).toEqual(senalesTrueque(preparar(feria(), JUEGOS.trueque)));
    // Sin la escena grabada no hay cómo saber de quién es cada aro.
    expect(senalesTrueque(preparar({ ...tr, escena: [] }, JUEGOS.trueque))).toEqual({});
  });

  it("con un solo prendido en la entrega no hay mano a mano que medir", () => {
    const tr = feria();
    tr.trazos = tr.trazos.map((f) => (f[0] >= 13.6 ? f.slice(0, 6) : f));
    expect(senalesTrueque(preparar(tr, JUEGOS.trueque)).entrega).toBeUndefined();
  });
});

describe("La Entrada", () => {
  it("al arrancar el recorrido, los que tienen el nombre a la vista contra todos, aunque los otros ya no se vean", () => {
    // Se presentan las dos fraternidades; después solo llevan nombre las impares, y gana el 5.
    const pos = (t) => {
      if (t < 4) return Object.fromEntries([0, 2, 4, 6].map((i) => [i, [200 + i * 60, 300]]));
      if (t < 8) return Object.fromEntries([1, 3, 5, 7].map((i) => [i, [200 + i * 60, 300]]));
      return Object.fromEntries([1, 3, 5, 7].map((i) => [i, [300 + i * 60, 320]]));
    };
    const tr = traza({ ganador: 5, pos, subs: [[9, "¡8 bailarines en 2 fraternidades: arranca el recorrido!"], [25, "¡A Jorge Mamani se le cayó la máscara!"]] });
    const P = preparar(tr, JUEGOS.oruro);
    // "En juego" por la pantalla ya dejó afuera a las pares; esta señal no.
    expect(P.vivos(9)).toEqual([1, 3, 5, 7]);
    expect(senalesEntrada(P)["con-nombre"]["los-que-tienen-nombre"]).toEqual({ acierta: true, azar: 1 / 2 });
    expect(P.corte).toBe(25);
    // Si la primera cuadra llega antes de que aparezca un nombre, ya es el embudo: no hay apuesta.
    const tr2 = traza({ ganador: 5, pos: (t) => (t < 4 ? pos(t) : t < 12 ? {} : pos(t)), subs: [[9, "¡8 bailarines en 2 fraternidades: arranca el recorrido!"], [11, "¡Cuadra 1! Se quedan las Parabas"]] });
    expect(senalesEntrada(preparar(tr2, JUEGOS.oruro))).toEqual({});
  });

  it("el que se queda en una cuadra sale aunque siga a la vista", () => {
    const tr = traza({ ganador: 5, pos: todosEnFila, subs: [[9, "¡8 bailarines: arranca el recorrido!"], [12, "¡Cuadra 2! Se queda Carlos Choque"], [25, "¡A Jorge Mamani se le cayó la máscara!"]] });
    const P = preparar(tr, JUEGOS.oruro);
    expect(P.sigue(3, 9)).toBe(true);
    expect(P.sigue(3, 11)).toBe(false);
    expect(P.vivos(24)).toEqual([0, 1, 2, 4, 5, 6, 7]);
  });
});

describe("El Guajojó: el farolito", () => {
  // Cada persona está en pantalla todo el show, y el juego anota el brillo de su farolito en cada cuadro.
  const conFaroles = (ganador, brillo) => {
    const tr = traza({ ganador, pos: todosEnFila });
    tr.faroles = tr.frames.map((f) => [f[0], ...NOMBRES.map((_, i) => brillo(i, f[0]))]);
    return preparar(tr, JUEGOS.guajojo);
  };

  it("si el farolito de quien gana brilla más desde el arranque, la regla acierta siempre", () => {
    const P = conFaroles(5, (i) => (i === 5 ? 1 : 0.8));
    const r = senalesFarol(P).farol;
    for (const k of ["cuarto", "mitad", "tres-cuartos"]) expect(r[k], k).toEqual({ acierta: true, azar: 1 / 8 });
    expect(P.tiempos.farol).toBeLessThan(P.revelado / 2);
  });

  it("con todos iguales, que es lo correcto, no sabe nada: apuesta por el primero de la lista", () => {
    const r = senalesFarol(conFaroles(5, () => 0.8)).farol;
    expect(r.mitad).toEqual({ acierta: false, azar: 1 / 8 });
    const g = senalesFarol(conFaroles(0, () => 0.8)).farol;
    expect(g.mitad).toEqual({ acierta: true, azar: 1 / 8 });
  });

  it("un farol apenas distinto de los demás (menos de 0,005) no cuenta como más brillante", () => {
    const r = senalesFarol(conFaroles(5, (i) => (i === 5 ? 0.803 : 0.8))).farol;
    expect(r.mitad.acierta).toBe(false);
  });

  it("sin lo que anota el juego no hay señal, y las señales de una semilla la incluyen", () => {
    expect(senalesFarol(preparar(traza({ pos: todosEnFila }), JUEGOS.guajojo))).toEqual({});
    const tr = traza({ ganador: 5, pos: todosEnFila });
    tr.faroles = tr.frames.map((f) => [f[0], ...NOMBRES.map((_, i) => (i === 5 ? 1 : 0.8))]);
    expect(senales(tr, "guajojo").senales.farol.mitad.acierta).toBe(true);
  });
});

describe("El Toborochi: la flor que nombra el relator", () => {
  // Los ocho nombres quedan a la vista todo el show (los que cayeron, en la alfombra); el juego anota quiénes siguen.
  const conSiguen = (siguen, quien, ganador = 2) => {
    const tr = traza({ ganador, pos: todosEnFila, subs: [[12, `¡${NOMBRES[quien]} se agarró más abajo!`], [20, "¡Vuela el colibrí!"]] });
    tr.siguen = siguen;
    return tr;
  };
  const CAEN = [[0, 0, 1, 2, 3, 4, 5, 6, 7], [8, 2, 3, 4], [13, 2, 4]];

  it("cuentan las que siguen en el árbol, no las que tienen el nombre a la vista", () => {
    const P = preparar(conSiguen(CAEN, 3), JUEGOS.toborochi);
    expect(P.vivos(7)).toHaveLength(8);
    expect(P.vivos(12)).toEqual([2, 3, 4]);
    expect(P.vivos(19)).toEqual([2, 4]);
    expect(senales(conSiguen(CAEN, 2), "toborochi").senales.engancha["el-nombrado"]).toEqual({ acierta: true, azar: 1 / 3 });
    // Sin lo que anota el juego, las ocho seguían en juego.
    const sin = conSiguen(CAEN, 3);
    delete sin.siguen;
    expect(preparar(sin, JUEGOS.toborochi).vivos(12)).toHaveLength(8);
  });

  it("si la nombrada llega a la final, contra dos entre las que siguen", () => {
    const r = (quien) => senalesFinalista(preparar(conSiguen(CAEN, quien), JUEGOS.toborochi))["engancha-finalista"];
    expect(r(3)["la-nombrada"]).toEqual({ acierta: false, azar: 2 / 3 });
    expect(r(4)["la-nombrada"]).toEqual({ acierta: true, azar: 2 / 3 });
    expect(r(4)["solo-dos"].acierta).toBe(false);
  });

  it("nombrar cuando ya quedan solo las dos se cuenta aparte, y con dos personas no hay nada que medir", () => {
    const P = preparar(conSiguen([[0, 0, 1, 2, 3, 4, 5, 6, 7], [11, 2, 4]], 4), JUEGOS.toborochi);
    expect(senalesFinalista(P)["engancha-finalista"]).toEqual({ "la-nombrada": null, "solo-dos": { acierta: true, azar: 0.01 } });
    const dos = traza({ nombres: NOMBRES.slice(0, 2), ganador: 1, subs: [[12, "¡Jorge Mamani se agarró más abajo!"], [20, "¡Vuela el colibrí!"]] });
    dos.siguen = [[0, 0, 1]];
    expect(senalesFinalista(preparar(dos, JUEGOS.toborochi))).toEqual({});
  });
});

describe("el trompo: el nombre vuelve con su trompo a la mano", () => {
  it("quien ya salió no cuenta como en juego, aunque su nombre se lea y el relator lo nombre", () => {
    const tr = traza({ ganador: 2, pos: todosEnFila, subs: [[8, `¡${NOMBRES[0]} queda afuera!`], [20, "¡Cabecean los dos!"]] });
    tr.siguen = [[0, 0, 1, 2, 3, 4, 5, 6, 7], [7.9, 1, 2, 3, 4, 5, 6, 7]];
    expect(preparar(tr, JUEGOS.trompo).vivos(8)).not.toContain(0);
    expect(senales(tr, "trompo").senales["nombra-primero"]).toBeUndefined();
    // Sin lo que anota el juego parecía que nombrarlo primero lo hacía perder.
    delete tr.siguen;
    expect(senales(tr, "trompo").senales["nombra-primero"].el).toEqual({ acierta: false, azar: 1 / 8 });
  });
});

describe("los juegos", () => {
  // Los ocho del selector, y los cinco que salieron pero siguen abriendo con ?demo= (De pie, El Trueque, la tómbola, el aguayo y la constelación).
  const SELECTOR = ["race", "sapo", "trompo", "chovena", "pinata", "wheel", "quien", "trueque", "teleferico", "oruro", "tombola", "pasanaku", "stellar"];

  it("los ocho del selector y los que salieron tienen cómo mirarse, con marcadores que existen", () => {
    for (const j of SELECTOR) {
      const cfg = JUEGOS[j];
      expect(cfg, j).toBeDefined();
      for (const m of [cfg.corte, ...[cfg.arranque ?? []].flat().map((a) => a.desde)].filter(Boolean)) {
        for (const k of m.claves ?? (m.clave ? [m.clave] : [])) expect(MARCADORES[k], `${j}: ${k}`).toBeInstanceOf(RegExp);
      }
    }
  });

  it("qué graba la página para cada uno", () => {
    expect(grabarPara("tombola")).toEqual({ numeros: true, trazos: [], escena: false, faroles: false, siguen: false });
    expect(grabarPara("quien").trazos).toHaveLength(1);
    expect(grabarPara("trueque")).toEqual({ numeros: false, trazos: [{ color: 0xf6efe2, capa: 1 }], escena: true, faroles: false, siguen: false });
    expect(grabarPara("race")).toEqual({ numeros: false, trazos: [], escena: false, faroles: false, siguen: false });
    expect(grabarPara("otro")).toEqual({ numeros: false, trazos: [], escena: false, faroles: false, siguen: false });
    expect(grabarPara("guajojo")).toEqual({ numeros: false, trazos: [], escena: false, faroles: true, siguen: false });
    expect(grabarPara("toborochi")).toEqual({ numeros: false, trazos: [], escena: false, faroles: false, siguen: true });
    expect(grabarPara("trompo")).toEqual({ numeros: false, trazos: [], escena: false, faroles: false, siguen: true });
  });

  it("todas las señales de una semilla, con el arco y el corte", () => {
    const r = senales(traza({ pos: todosEnFila, marks: [[0, "arco", "susto"]], subs: [[3, "¡Lucía Flores se escapa!"]] }), "race");
    expect(r.arco).toBe("susto");
    expect(r.corte).toBe(30);
    expect(r.senales["nombra-primero"].el.acierta).toBe(true);
    // Cuándo se vio cada señal: la línea, a los 3 s; el cartel, a los 30.
    expect(r.tiempos["nombra-primero"]).toBe(3);
    expect(r.revelado - r.tiempos["nombra-ultimo"]).toBe(27);
  });
});
