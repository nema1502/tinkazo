/**
 * El auditor de comprensión, sin navegador: un juego sano por forma, y cuatro roturas que ponen en rojo su medida y ninguna otra.
 */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { ROTURAS, comprobar, juntar, medir, noSeEntiende, primerosEnLaPantalla, romperLectura } from "./comprension.mjs";
import { ADMITE, direccion } from "./comprension-corrida.mjs";
import { juegosDe } from "./juegos.mjs";

const PASO = 0.125;
/** Un nombre a la vista: de quién, con qué letra, apagado, en ficha clara. */
const nombre = (i, px = 29, apagado = 0, clara = 0) => [i, 100, 100, 80, px, 1, apagado, 1, clara];
/** El anuncio: cada nombre se lee desde los 0,4 s, con la letra que se pida. */
const anuncio = (cuantos, { px = 140, desde = 0.4 } = {}) => Array.from({ length: 192 }, (_, k) => [k / 64, ...Array.from({ length: cuantos }, () => (k / 64 >= desde ? [px, 1] : [px, 0.2]))]);
const corrida = (forma, muestras, final, mas = {}) => ({ forma, muestras: muestras.map((m, k) => ({ t: k * PASO, v: k * PASO, nombres: [], paso: ["nada", -1, 0], ...m })), final: { nombres: [], v: muestras.length * PASO, ...final }, golpe: 20, corona: 20, anuncio: anuncio(1), pose: { names: ["Ana", "Beto", "Nora", "Luz"], winners: [2] }, caso: { juego: "x", pantalla: 1080, n: 4, nw: 1, semilla: 1 }, ...mas });

const carrera = () => corrida("carrera", Array.from({ length: 80 }, (_, k) => {
  const lider = k < 40 ? 0 : 2;
  return { adelante: [lider], paso: ["empezo", -1, 0.1], puestos: [0, 1, 2, 3].map((i) => [i, k + (i === lider ? 1 : 0)]), nombres: [0, 1, 2, 3].map((i) => nombre(i, i === lider ? 36 : 29, 0, i === lider ? 1 : 0)) };
}), {}, { cruce: { puestos: [[0, 80], [1, 79], [2, 82], [3, 78]] } });
const dePie = () => corrida("de-pie", Array.from({ length: 80 }, (_, k) => {
  const siguen = [0, 1, 2, 3].filter((i) => i === 2 || k < 20 * (i + 1));
  return { adelante: siguen, quedan: siguen.length, cuerpos: [0, 1, 2, 3].map((i) => [i, siguen.includes(i) ? 1 : 0]), nombres: [0, 1, 2, 3].map((i) => nombre(i, 29, siguen.includes(i) ? 0 : 1)) };
}), { cuerpos: [[0, 0], [1, 0], [2, 1], [3, 0]] });
const rueda = () => corrida("rueda", Array.from({ length: 80 }, (_, k) => {
  const i = k < 8 ? 3 : k < 40 ? k % 4 : k < 60 ? 1 : 2;
  return { adelante: [i], flechas: [[i, 35, 1, 1, "", i]] };
}), { flechas: [[2, 35, 1, 1, "", 2]] });

const FORMAS = { carrera, "de-pie": dePie, rueda };
const rojas = (r) => comprobar(juntar([{ caso: r.caso, ...medir(r) }]), r.caso.pantalla).filter((c) => !c.ok).map((c) => c.medida);

describe.each(Object.entries(FORMAS))("%s", (_forma, sana) => {
  it("sana, pasa las cuatro medidas", () => expect(rojas(sana())).toEqual([]));
  it("si quien termina primero en la pantalla no es quien ganó, falla solo eso", () => expect(rojas(romperLectura(sana(), "ganador"))).toEqual(["gano"]));
  it("si quien va adelante no se distingue, falla solo eso", () => expect(rojas(romperLectura(sana(), "adelante"))).toEqual(["adelante"]));
  it("si el nombre sale tarde, falla solo eso", () => expect(rojas({ ...sana(), anuncio: anuncio(1, { desde: 2 }) })).toEqual(["lee"]));
  it("si el nombre no se lee desde el fondo, falla solo eso", () => expect(rojas({ ...sana(), anuncio: anuncio(1, { px: 38 }) })).toEqual(["letra"]));
  it("medir dos veces da lo mismo", () => expect(medir(sana())).toEqual(medir(sana())));
});

describe("un instante de una carrera", () => {
  const m = { adelante: [0], paso: ["nada", -1, 0], puestos: [[0, 10], [1, 10.3]], nombres: [nombre(0, 36), nombre(1)] };
  const ver = (cambio, mas = {}) => noSeEntiende({ ...m, ...cambio }, { forma: "carrera", pantalla: 1080, cuerpo: 1.5, ...mas });
  it("con menos de media llama van iguales", () => expect(ver({ puestos: [[0, 10], [1, 10.7]] })).toEqual([]));
  it("con más, el nombre destacado está en otra", () => expect(ver({ puestos: [[0, 10], [1, 10.8]] })).toEqual(["en la pantalla va primera otra"]));
  it("antes de largar y después del cruce no se mide", () => {
    expect(ver({}, { corren: false })).toBeNull();
    expect(ver({ paso: ["gano", 0, 1] })).toBeNull();
  });
  it("un nombre más grande que otro solo vale si se lee", () => {
    expect(ver({ nombres: [nombre(0, 26), nombre(1, 20)] })).toHaveLength(1);
    expect(noSeEntiende({ ...m, nombres: [nombre(0, 18), nombre(1, 16)] }, { forma: "carrera", pantalla: 390 })).toEqual([]);
  });
});

describe("un instante donde gana la última persona que queda", () => {
  const ver = (m, mas = {}) => noSeEntiende({ adelante: [0, 1], nombres: [], cuerpos: [], ...m }, { forma: "de-pie", pantalla: 1080, ...mas });
  it("quien salió y todavía se ve adentro no se entiende, salvo que su nombre ya esté apagado", () => {
    expect(ver({ cuerpos: [[2, 1]] })).toEqual(["quien salió todavía se ve adentro"]);
    expect(ver({ cuerpos: [[2, 1]], nombres: [nombre(2, 29, 1)] })).toEqual([]);
  });
  it("un nombre sin apagar es de alguien que sigue", () => expect(ver({ cuerpos: [[2, 0]], nombres: [nombre(2)] })).toEqual(["el nombre de quien salió se ve igual que los que siguen"]));
  it("quien todavía no llegó a su lugar no está afuera", () => {
    expect(ver({ cuerpos: [[0, 0]] }, { llegaron: new Set() })).toEqual([]);
    expect(ver({ cuerpos: [[0, 0]] }, { llegaron: new Set([0]) })).toEqual(["quien sigue se ve afuera"]);
  });
  it("desde que alguien se fue, quien sigue tiene que estar a la vista, con su cuerpo o con su nombre", () => {
    const aca = (i) => [i, 1, 500, 400, 100], falta = { cuerpos: [aca(0), [1, 1, null, null, null]] }, fuera = { cuerpos: [aca(0), [1, 1, 2100, 400, 100]] }, mas = { yaSalieron: true, W: 1920, H: 1080 };
    expect(ver(falta, mas)).toEqual(["hay gente que sigue y no se ve"]);
    expect(ver(fuera, mas)).toEqual(["hay gente que sigue y no se ve"]);
    expect(ver({ cuerpos: [aca(0)] }, mas)).toEqual(["hay gente que sigue y no se ve"]);
    expect(ver({ ...falta, nombres: [nombre(1)] }, mas)).toEqual([]);
    expect(ver(falta, { ...mas, yaSalieron: false })).toEqual([]);
  });
  it("el contador tiene que decir cuántas quedan", () => expect(ver({ quedan: 3 })).toEqual(["el contador dice otra cosa"]));
});

describe("un instante de la rueda", () => {
  const ver = (m, mas = {}) => noSeEntiende({ adelante: [0], nombres: [], ...m }, { forma: "rueda", pantalla: 390, ...mas });
  it("mientras gira rápido no señala a nadie", () => expect(ver({ flechas: [[1, 0, 0, 0]] }, { quieta: 0.2 })).toBeNull());
  it("si el gajo no lleva el nombre, vale el que se destaca entre la gente", () => {
    expect(ver({ flechas: [[0, 0, 0, 0]], nombres: [nombre(0, 17), nombre(1, 17)] })).toEqual(["no se lee el nombre que señala la flecha"]);
    expect(ver({ flechas: [[0, 0, 0, 0]], nombres: [nombre(0, 24), nombre(1, 17)] })).toEqual([]);
    const tenue = nombre(1, 17);
    tenue[5] = 0.62;
    expect(ver({ flechas: [[0, 0, 0, 0]], nombres: [nombre(0, 17), tenue] })).toEqual([]);
  });
  it("en un gajo de varias personas, los nombres de la lista son los suyos", () => {
    expect(ver({ adelante: [0, 1], flechas: [[-1, 0, 0, 0]], nombres: [nombre(0, 17), nombre(1, 17)] })).toEqual([]);
    expect(ver({ adelante: [0, 1], flechas: [[-1, 0, 0, 0]], nombres: [nombre(2, 17)] })).toEqual(["bajo la flecha hay otra persona"]);
  });
});

describe("quién quedó en un gajo de varias personas", () => {
  const final = (nombres) => {
    const r = rueda();
    r.final.flechas = [[-1, 0, 0, 0, "", 2]];
    r.muestras.at(-1).nombres = nombres;
    return r;
  };
  it("es el único nombre que sigue a la vista", () => expect(primerosEnLaPantalla(final([nombre(2, 28)]), 1)).toEqual([2]));
  it("o el que va en la ficha clara", () => expect(primerosEnLaPantalla(final([nombre(1, 28), nombre(2, 28, 0, 1)]), 1)).toEqual([2]));
  it("con varios premios, los que quedan", () => expect(primerosEnLaPantalla(final([nombre(2, 28), nombre(0, 24)]), 2)).toEqual([2, 0]));
  it("si se rompe, falla", () => expect(rojas(romperLectura(final([nombre(2, 35)]), "ganador"))).toEqual(["gano"]));
});

it("una rueda de la que no se pudo leer la flecha queda sin medir, y el juez termina", () => {
  const r = rueda();
  for (const m of [...r.muestras, r.final]) delete m.flechas;
  // Con un tope: si el juez no corta en la primera y en la última muestra, se queda buscando para siempre.
  let pedidas = 0;
  r.muestras = new Proxy(r.muestras, { get: (xs, k) => (++pedidas > 100_000 ? (() => { throw new Error("el juez no termina"); })() : Reflect.get(xs, k)) });
  expect(medir(r).parte).toBeNull();
});

describe("una corrida entera", () => {
  it("cuenta lo más largo sin verse y dónde pasa", () => {
    const r = dePie();
    for (let k = 62; k < 78; k++) r.muestras[k].quedan = 9;
    const m = medir(r);
    expect(m.tramo).toMatchObject({ dura: 16 * PASO, desde: 62 * PASO, porque: ["el contador dice otra cosa"] });
    expect(m.parte).toBeCloseTo(64 / 80, 5);
  });
  it("mientras alguien se va no cuenta, y si pasado ese rato todavía se ve adentro, sí", () => {
    // La primera sale en la muestra 20. Hasta un segundo y medio después (la 32) se la ve irse.
    const tarda = (hasta) => {
      const r = dePie();
      for (let k = 20; k < hasta; k++) [r.muestras[k].cuerpos[0][1], r.muestras[k].nombres[0][6], r.muestras[k].quedan] = [1, 0, Math.min(4, r.muestras[k].quedan + (k < 32 ? 1 : 0))];
      return medir(r);
    };
    expect(tarda(32).parte).toBe(1);
    expect(tarda(38).tramo).toMatchObject({ dura: 5 * PASO, porque: ["quien salió todavía se ve adentro", "el nombre de quien salió se ve igual que los que siguen"] });
  });
  it("con varios premios hacen falta todos los nombres, y el orden en que se ven no importa", () => {
    const r = dePie();
    r.pose.winners = [2, 0];
    r.final.cuerpos = [[2, 1], [0, 1], [1, 0], [3, 0]];
    r.anuncio = anuncio(2).map(([t, a, b]) => [t, a, t < 1.5 ? null : b]);
    const m = medir(r);
    expect(m.gano).toBe(true);
    expect(m.lee).toBeCloseTo(1.5, 1);
  });
  it("ganan las últimas que se vieron adentro, y si no se distingue cuál, no coincide", () => {
    const r = dePie();
    r.final.cuerpos = [[0, 0], [1, 0], [2, 1], [3, 0]];
    expect(primerosEnLaPantalla(r, 1)).toEqual([2]);
    expect(primerosEnLaPantalla(r, 2)).toEqual([2, 3]);
    r.final.cuerpos = [[1, 1], [2, 1]];
    expect(medir(r).gano).toBe(false);
  });
  it("si a quien quedó lo señala una luz, vale la luz", () => {
    const r = dePie();
    r.final = { ...r.final, cuerpos: [[1, 1], [2, 1]], senal: [2] };
    expect(primerosEnLaPantalla(r, 1)).toEqual([2]);
  });
  it("un nombre que nunca se lee falla, y uno que se va cuando la escena se cierra no", () => {
    expect(medir({ ...dePie(), anuncio: anuncio(1, { px: 12 }) }).lee).toBeNull();
    expect(medir({ ...dePie(), anuncio: [...anuncio(1), [3.1, null]] }).lee).toBeCloseTo(0.4, 1);
  });
  it("lo que tarda se cuenta desde el golpe, que cae antes que el anuncio", () => expect(medir({ ...dePie(), golpe: 19.5 }).lee).toBeCloseTo(0.9, 1));
});

it("al juntar, manda el grupo al que peor le va y ninguna corrida en que no ganó quien se ve se perdona", () => {
  const mala = romperLectura(dePie(), "ganador"), medidas = [dePie(), dePie(), mala].map((r, k) => ({ ...medir(r), caso: { ...r.caso, semilla: k + 1, n: k ? 8 : 4 } }));
  medidas[1].parte = 0.5;
  const j = juntar(medidas);
  expect(j.parte).toMatchObject({ g: "8 personas, 1 premio" });
  expect(j.gano).toBe(2);
  expect(comprobar(j, 1080).find((c) => c.medida === "gano")).toMatchObject({ ok: false });
});

describe("el auditor", () => {
  it("mira a cuánta gente admite cada juego en el selector", () => {
    const fuente = readFileSync(new URL("../../src/ui/recomendar.ts", import.meta.url), "utf8");
    for (const j of ["trompo", "sapo"]) expect(Number(new RegExp(`^  ${j}: \\{.*?maximo: (\\d+)`, "m").exec(fuente)?.[1]), j).toBe(ADMITE[j]);
    expect(Object.keys(ADMITE).every((j) => juegosDe("todos").includes(j))).toBe(true);
  });
  it("abre la escena fija, sin red, con la misma semilla para la historia y para quién gana", () => {
    const u = new URL(direccion("http://localhost:4173", { juego: "race", n: 8, nw: 3, semilla: 1, foto: "g1" }));
    expect([u.searchParams.get("pose"), u.searchParams.get("n"), u.searchParams.get("nw"), u.searchParams.get("foto")]).toEqual(["1", "8", "3", "g1"]);
    expect(u.searchParams.get("semilla")).toBe(u.searchParams.get("ganador"));
    expect(u.searchParams.has("romper")).toBe(false);
    // Sin decir la calidad, el número dependería de la máquina que mide.
    expect(u.searchParams.get("calidad")).toBe("minima");
    expect(new URL(direccion("http://localhost:4173", { juego: "pinata", pantalla: 390, n: 8, nw: 1, semilla: 1 })).searchParams.get("calidad")).toBe("media");
    expect(new URL(direccion("http://localhost:4173", { juego: "pinata", n: 8, nw: 1, semilla: 1 })).searchParams.get("calidad")).toBe("alta");
  });
  it("cada rotura es de una medida distinta", () => expect(new Set(Object.values(ROTURAS)).size).toBe(4));
});
