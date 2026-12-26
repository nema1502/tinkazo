/**
 * El auditor de comprensión, sin navegador: un juego sano por forma, y las roturas, que ponen en rojo su medida y ninguna otra.
 */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { CONOCIDAS, conocida } from "./comprension-conocidas.mjs";
import { METAS, ROTURAS, comprobar, comprobarRotura, juntar, medir, noSeEntiende, primerosEnLaPantalla, romperLectura } from "./comprension.mjs";
import { ADMITE, casosDe, direccion, noVale } from "./comprension-corrida.mjs";
import { SELECTOR, juegosDe } from "./juegos.mjs";

const PASO = 0.125;
/** Un nombre a la vista: de quién, con qué letra, apagado, en ficha clara. */
const nombre = (i, px = 29, apagado = 0, clara = 0) => [i, 100, 100, 80, px, 1, apagado, 1, clara];
/** El anuncio: cada nombre se lee desde los 0,4 s y hasta que la escena se cierra, con la letra que se pida. Fuera de ahí no está, o está apagado (`antes`). */
const anuncio = (cuantos, { px = 140, desde = 0.4, hasta = 9, antes = null } = {}) => Array.from({ length: 192 }, (_, k) => [k / 64, ...Array.from({ length: cuantos }, () => (k / 64 >= desde && k / 64 < hasta ? [px, 1] : antes))]);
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
  it("si no se dibuja nada, falla solo eso", () => expect(rojas(romperLectura(sana(), "vacia"))).toEqual(["adelante"]));
  it("si el nombre sale tarde, falla solo eso", () => {
    expect(rojas({ ...sana(), anuncio: anuncio(1, { desde: 2.2 }) })).toEqual(["lee"]);
    expect(rojas({ ...sana(), anuncio: anuncio(1, { desde: 2.2, antes: [140, 0.2] }) })).toEqual(["lee"]);
  });
  it("si el nombre aparece y se va, falla solo eso", () => expect(rojas({ ...sana(), anuncio: anuncio(1, { hasta: 1.1 }) })).toEqual(["lee"]));
  it("si en el anuncio se lee también a alguien que no ganó, falla solo eso", () => {
    const con = (px, alfa = 1) => ({ ...sana(), colados: [[1, 0, px, alfa]] });
    expect(rojas(con(200))).toEqual(["gano"]);
    expect(rojas(con(140))).toEqual(["gano"]);
    // Más chico, o apagado, no se confunde con quien ganó.
    expect(rojas(con(90))).toEqual([]);
    expect(rojas(con(200, 0.3))).toEqual([]);
    // Antes de que salga quien ganó, es el único nombre que se lee.
    expect(rojas({ ...sana(), colados: [[0.25, 0, 90, 1]] })).toEqual(["gano"]);
  });
  it("si el nombre no se lee desde el fondo, falla solo eso", () => expect(rojas({ ...sana(), anuncio: anuncio(1, { px: 38 }) })).toEqual(["letra"]));
  it("medir dos veces da lo mismo", () => expect(medir(sana())).toEqual(medir(sana())));
});

describe("un instante de una carrera", () => {
  const m = { adelante: [0], paso: ["nada", -1, 0], puestos: [[0, 10], [1, 10.3]], nombres: [nombre(0, 36), nombre(1)] };
  const ver = (cambio, mas = {}) => noSeEntiende({ ...m, ...cambio }, { forma: "carrera", pantalla: 1080, cuerpo: 1.5, ...mas });
  it("con menos de media llama van iguales", () => expect(ver({ puestos: [[0, 10], [1, 10.7]] })).toEqual([]));
  it("con más, el nombre destacado está en otra", () => expect(ver({ puestos: [[0, 10], [1, 10.8]] })).toEqual(["en la pantalla va primera otra"]));
  it("sin las llamas a la vista no se entiende, salvo en el dibujo de respaldo, que no dice dónde van", () => {
    expect(ver({ puestos: undefined })).toEqual(["no se ve dónde va cada una"]);
    expect(ver({ puestos: undefined }, { respaldo: true })).toEqual([]);
  });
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
  const ver = (m, mas = {}) => noSeEntiende({ adelante: [0, 1], quedan: 2, nombres: [], cuerpos: [], ...m }, { forma: "de-pie", pantalla: 1080, ...mas });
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
  it("sin nadie a la vista no se entiende, esté vacía la lista de cuerpos o no esté", () => {
    for (const cuerpos of [[], undefined]) expect(ver({ cuerpos }, { yaSalieron: true })).toEqual(["hay gente que sigue y no se ve"]);
    expect(ver({ cuerpos: undefined }, { yaSalieron: true, respaldo: true })).toEqual([]);
  });
  it("desde que alguien se fue, tiene que leerse quién sigue o cuántas quedan", () => {
    const sin = { quedan: undefined, cuerpos: [[0, 1], [1, 1]] }, mas = { yaSalieron: true }, falta = ["no se lee quién sigue ni cuántas personas quedan"];
    expect(ver(sin, mas)).toEqual(falta);
    expect(ver({ ...sin, nombres: [nombre(0)] }, mas)).toEqual([]);
    // El nombre de quien salió no cuenta, y uno que no se alcanza a leer tampoco.
    expect(ver({ ...sin, nombres: [nombre(2, 29, 1)] }, mas)).toEqual(falta);
    expect(ver({ ...sin, nombres: [nombre(0, 20)] }, mas)).toEqual(falta);
    expect(ver({ ...sin, cuerpos: undefined }, { ...mas, respaldo: true })).toEqual(falta);
  });
  it("antes de que se vaya nadie, una pantalla vacía tampoco se entiende", () => {
    expect(ver({ quedan: undefined })).toEqual(["no se ve nada"]);
    expect(ver({ quedan: undefined, cuerpos: [[0, 1, 500, 400, 100]] })).toEqual([]);
  });
  it("el contador tiene que decir cuántas quedan", () => expect(ver({ quedan: 3 })).toEqual(["el contador dice otra cosa"]));
});

describe("un instante de la rueda", () => {
  const ver = (m, mas = {}) => noSeEntiende({ adelante: [0], nombres: [], ...m }, { forma: "rueda", pantalla: 390, ...mas });
  it("mientras gira rápido no señala a nadie", () => expect(ver({ flechas: [[1, 0, 0, 0]] }, { quieta: 0.2 })).toBeNull());
  it("si la flecha deja de verse, no se entiende", () => {
    expect(ver({ flechas: undefined }, { hayFlecha: true })).toEqual(["no se ve a quién señala la flecha"]);
    expect(ver({ flechas: undefined })).toBeNull();
  });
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
  it("al lado del tramo más largo va lo que pasó ahí, y aparte lo que más pasa", () => {
    const r = dePie(), otra = dePie();
    for (let k = 62; k < 78; k++) r.muestras[k].quedan = 9;
    for (let k = 0; k < 72; k += 2) otra.muestras[k].cuerpos[2][1] = 0;
    const { detalle } = comprobar(juntar([r, otra].map((x) => ({ caso: x.caso, ...medir(x) }))), 1080)[0];
    expect(detalle).toMatch(/desde el segundo 7,8\): el contador dice otra cosa\. Lo que más pasa, el \d+ % del tiempo: quien sigue se ve afuera$/);
  });
  it("con varios premios, en la carrera el orden en que llegan es el de los premios", () => {
    const con = (winners) => {
      const r = carrera();
      r.pose.winners = winners;
      r.anuncio = anuncio(3);
      return medir(r);
    };
    expect(con([2, 0, 1]).gano).toBe(true);
    expect(con([0, 2, 1])).toMatchObject({ gano: false, enContra: "llegan en otro orden: 2, 0, 1" });
  });
  it("en los demás hacen falta todos los nombres, y el orden en que se ven no importa", () => {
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
  it("la letra se mide en los cuadros en que el nombre está, y si no está nunca no hay letra", () => {
    expect(medir({ ...dePie(), anuncio: anuncio(1, { desde: 2.2, px: 54 }) }).letra).toBe(54);
    expect(medir({ ...dePie(), anuncio: anuncio(1, { desde: 9 }) }).letra).toBe(0);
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

describe("roto a propósito", () => {
  const una = (r, semilla = 1) => ({ ...medir(r), caso: { ...r.caso, semilla } }), sanas = () => [una(dePie()), una(dePie(), 2)];
  it.each(["ganador", "adelante", "vacia"])("%s: su medida cae y las otras siguen igual", (cual) => {
    const cs = comprobarRotura(cual, [una(romperLectura(dePie(), cual)), una(romperLectura(dePie(), cual), 2)], sanas(), 1080);
    expect(cs.filter((c) => !c.ok)).toEqual([]);
    expect(cs.filter((c) => c.nombre.startsWith("falla")).map((c) => c.medida)).toEqual([ROTURAS[cual]]);
  });
  it("si la medida ya estaba en rojo sin romper nada, no prueba nada y falla", () => {
    const chica = () => una({ ...dePie(), anuncio: anuncio(1, { px: 38 }) }), suya = comprobarRotura("ilegible", [chica()], [chica()], 1080).find((c) => c.medida === "letra");
    expect(suya).toMatchObject({ ok: false, detalle: expect.stringContaining("no se puede probar acá") });
  });
  it("alcanza con una corrida sana, y tienen que caer todas las que lo estaban", () => {
    const chica = una({ ...dePie(), anuncio: anuncio(1, { px: 38 }) }, 2), letra = (rotas, antes) => comprobarRotura("ilegible", rotas, antes, 1080).find((c) => c.medida === "letra").ok;
    expect(letra([chica, chica], [una(dePie()), chica])).toBe(true);
    expect(letra([chica, una(dePie(), 2)], sanas())).toBe(false);
  });
  it("si no hizo nada, falla", () => expect(comprobarRotura("ganador", sanas(), sanas(), 1080).filter((c) => !c.ok).map((c) => c.medida)).toEqual(["gano"]));
});

describe("lo que ya se sabe que no llega", () => {
  const lista = [{ juego: "x", pantalla: 1080, medida: "adelante", parte: 0.6, tramo: 5, porque: "p" }, { juego: "x", pantalla: 1080, medida: "letra", letra: 43, porque: "q" }];
  const j = (parte, tramo, letra) => ({ parte: { parte }, tramo: { tramo: { dura: tramo } }, letra: { letra } }), rojo = (medida) => ({ medida, ok: false });
  const sabe = (medida, x, juego = "x", pantalla = 1080) => conocida(juego, pantalla, rojo(medida), x, lista)?.porque ?? null;
  it("se reconoce mientras no empeora", () => {
    expect(sabe("adelante", j(0.6, 5, 0))).toBe("p");
    expect(sabe("adelante", j(0.7, 4.5, 0))).toBe("p");
    expect(sabe("letra", j(1, 0, 43))).toBe("q");
  });
  it("si empeora, es una falla nueva", () => {
    expect(sabe("adelante", j(0.55, 5, 0))).toBeNull();
    expect(sabe("adelante", j(0.6, 6, 0))).toBeNull();
    expect(sabe("adelante", j(null, 0, 0))).toBeNull();
    expect(sabe("letra", j(1, 0, 40))).toBeNull();
  });
  it("otro juego, otra pantalla y otra medida no se perdonan", () => {
    expect(sabe("letra", j(1, 0, 43), "y")).toBeNull();
    expect(sabe("letra", j(1, 0, 43), "x", 390)).toBeNull();
    expect(sabe("gano", j(1, 0, 43))).toBeNull();
    expect(conocida("x", 1080, { medida: "letra", ok: true }, j(1, 0, 60), lista)).toBeNull();
  });
  it("la lista es de juegos que se pueden elegir, dice por qué, y nunca perdona que gane otra persona ni que no se lea su nombre", () => {
    for (const x of CONOCIDAS) {
      expect(SELECTOR).toContain(x.juego);
      expect(["adelante", "letra"]).toContain(x.medida);
      expect(x.porque.length).toBeGreaterThan(20);
      if (x.medida === "adelante") expect(x.parte < METAS.parte || x.tramo > METAS.tramo).toBe(true);
    }
    expect(new Set(CONOCIDAS.map((x) => `${x.juego} ${x.pantalla} ${x.medida}`)).size).toBe(CONOCIDAS.length);
  });
});

describe("el auditor", () => {
  it("corre cada cantidad de gente con cada premio y cada semilla, hasta donde el juego admite", () => {
    const casos = casosDe({ juego: "trompo", pantalla: 390, gente: [2, 18, 60], premios: [1, 3], semillas: 2, motor: "2d" });
    expect(casos.map((c) => [c.n, c.nw, c.semilla].join())).toEqual(["2,1,1", "2,1,2", "14,1,1", "14,1,2", "14,3,1", "14,3,2"]);
    expect(casos[0]).toMatchObject({ juego: "trompo", pantalla: 390, motor: "2d" });
    for (const nada of [{ semillas: 0 }, { semillas: NaN }, { premios: [18] }, { gente: [] }]) expect(casosDe({ juego: "race", pantalla: 390, gente: [18], premios: [1], semillas: 2, ...nada })).toEqual([]);
  });
  it("una corrida no vale si el juego se cae al dibujar o si la escena de quien ganó no se abre", () => {
    const sana = { fallas: 0, falla: null, errores: 0, error: null, cara: true };
    expect(noVale(sana)).toBe("");
    expect(noVale({ ...sana, errores: 3, error: "TypeError: x" })).toBe("el juego falló 3 veces al dibujar: TypeError: x");
    expect(noVale({ ...sana, cara: false })).toContain("no se abrió");
    expect(noVale({ ...sana, fallas: 1, falla: "algo" })).toContain("algo");
  });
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
  it("cada medida tiene su rotura", () => expect(new Set(Object.values(ROTURAS))).toEqual(new Set(["adelante", "gano", "lee", "letra"])));
});
