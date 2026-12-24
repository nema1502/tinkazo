import { describe, expect, it } from "vitest";
import { writeStory } from "../drama";
import { RAYOS, entradaVacia, type EntradaGuajojo } from "../tres/guajojo-3d-mapa";
import { llenarEntrada } from "./guajojo-entrada";
import { miradaDe, planGuajojo, xDe, type Datos } from "./guajojo-plan";
import { CLAVA, SOPLO, alasEn, alivioEn, bamboleoEn, cabeceaALaVista, clavadaEn, conLaFraseALaVista, cuandoSeVe, destacadosDe, horaDeLaMirada, horaSinSalidas, miradaALaVista, nombradosEn, quienesSalen, salidaEn, sinSalidas, sustoEn } from "./guajojo-salida";
import { TEXTOS } from "./guajojo-textos";
import { azarDe, sembrar } from "./kit/azar";
import { problemasDeLinea } from "./kit/guion";
import type { Contexto } from "./kit/tipos";

/**
 * Que se entienda a quién se le apaga la vela, por qué y que ya no juega: lo que la escena recibe en cada tiempo de la salida. Y que
 * nada de eso cuente antes de tiempo quién gana.
 */
const RONDA = "6e049991d7e23bdc566d3adfff08cd81798c644bc54dd5daa18eb0a8938b2829";
/** Lo que recibe el relator: cada frase con su nombre adentro, para ver de quién habla. */
const DICHO: Pick<Contexto, "txt"> = { txt: (clave, ...args) => [clave, ...args].join(" ") };
function planDe(n: number, ganadores: number[], semilla: number, txt: Contexto["txt"] = (clave) => clave): ReturnType<typeof planGuajojo> {
  const rng = sembrar(semilla), ronda = RONDA.replace(/^.{8}/, semilla.toString(16).padStart(8, "0"));
  const ctx: Contexto = {
    nombres: Array.from({ length: n }, (_, i) => `Persona ${i + 1}`), ganadores, ronda, rng, idioma: "es",
    txt, azar: (etiqueta) => azarDe(ronda, etiqueta), historia: (actores, ganador) => writeStory(rng, actores, ganador),
  };
  return planGuajojo(ctx);
}
const datos = (n: number, ganadores: number[], semilla: number): Datos => planDe(n, ganadores, semilla).datos;
const CASOS = [2, 3, 4, 12, 40].flatMap((n) => [1, 2, 3, 4, 5, 6].map((s) => ({ n, s, d: datos(n, [(s * 5) % n], s) })));
const en = (d: Datos, t: number): EntradaGuajojo => {
  const e = entradaVacia(d.n, [], [], d.ciclos.length);
  llenarEntrada(e, d, t, -1, (i) => xDe(d, i, t));
  return e;
};

describe("la salida de alguien en el Guajojó", () => {
  it("cuando se apaga una vela, la mirada está clavada en esa persona, y desde antes: se ve a quién le toca", () => {
    for (const { n, s, d } of CASOS) for (const c of d.ciclos) c.victimas.forEach((i, j) => {
      const cae = c.tCae[j]!, e = en(d, cae - 0.02);
      expect(e.gente[i]!.clavada, `${n} personas, semilla ${s}`).toBeGreaterThan(0.95);
      // Ya se le pasó el susto: se le están cerrando los ojos.
      expect(e.gente[i]!.cabecea).toBeGreaterThan(0.9);
      expect(clavadaEn(d, i, cae - 0.35), `${n} personas, semilla ${s}`).toBeGreaterThan(0.4);
      if (c.victimas.length <= RAYOS) {
        const r = e.rayos.slice(0, e.cuantosRayos).find((q) => q.i === i);
        expect(r).toMatchObject({ luz: 1 });
        // El soplo llega a la vela en el mismo instante en que el plan la apaga.
        expect(r!.va).toBeGreaterThan(0.95);
        expect(r!.soplo).toBeGreaterThan(0.85);
        expect(r!.soplo).toBeLessThan(1);
      }
    });
  });

  it("primero abre las alas y después pega el aletazo, y las cierra antes de volver a cantar", () => {
    for (const { d } of CASOS) for (const c of d.ciclos) {
      if (!c.victimas.length) {
        expect(alasEn(d, c.tCrac0)).toEqual({ abre: 0, bate: 0 });
        continue;
      }
      const cae = c.tCae[0]!;
      expect(alasEn(d, c.tSil0 + 0.2).abre).toBeLessThan(0.01);
      expect(alasEn(d, cae - 0.3).abre).toBeGreaterThan(0.6);
      expect(alasEn(d, cae - 0.31).bate).toBeLessThan(-0.7);
      expect(alasEn(d, cae - 0.1).bate).toBeGreaterThan(0.7);
      expect(alasEn(d, c.t1 + 0.25).abre).toBe(0);
      // En el último silencio las tiene cerradas cuando amanece: si no, se cerraban en un solo cuadro.
      if (c.ultimo) expect(alasEn(d, c.t1 - 0.02).abre).toBe(0);
    }
  });

  it("la pasada llega a las dos puntas y nunca vuelve para atrás, y quien aguanta cabecea cuando la alcanza", () => {
    for (const { d } of CASOS) for (const c of d.ciclos) {
      let antes = -Infinity;
      for (let t = c.tSil0; t < c.t1; t += 0.03) {
        const h = horaDeLaMirada(d, t);
        expect(h).toBeGreaterThanOrEqual(antes);
        antes = h;
        expect(miradaALaVista(d, t)?.abierto).toBe(miradaDe(d, t)?.abierto);
      }
      if (c.ultimo || !c.victimas.length) continue;
      expect(miradaALaVista(d, c.tCrac0 - CLAVA)!.x).toBeCloseTo(c.mirada.at(-1)!.x1, 5);
      for (const w of c.tambaleos.filter((x) => !x.cae)) {
        let hay = 0;
        for (let t = c.tSil0; t < c.t1; t += 0.03) hay = Math.max(hay, en(d, t).gente[w.quien]!.cabecea);
        expect(hay).toBeGreaterThan(0.5);
      }
    }
  });

  it("en el último silencio, hasta el soplo, la mirada se clava igual en las dos y el ave no hace nada distinto", () => {
    for (const n of [2, 5, 12]) for (let s = 1; s <= 12; s++) {
      const gana = (s * 5) % n, d = datos(n, [gana], s), c = d.ciclos.at(-1)!, tope = c.tCrac0 - 0.55;
      const mas = (i: number): number => {
        let m = 0;
        for (let t = c.tSil0; t < tope; t += 0.02) m = Math.max(m, clavadaEn(d, i, t));
        return m;
      };
      expect(mas(gana), `${n} personas, semilla ${s}`).toBeGreaterThan(0.95);
      expect(mas(d.rival), `${n} personas, semilla ${s}`).toBeGreaterThan(0.95);
      const alas = new Set<string>();
      for (let t = c.tSil0 + 1.1; t < tope - 0.2; t += 0.05) alas.add(JSON.stringify(alasEn(d, t)));
      expect(alas.size).toBe(1);
      expect(nombradosEn(d, c, c.tCrac0, 1.8)).toEqual([]);
    }
  });

  it("en el último silencio el rayo que se clava en quien gana es igual al que se clava en quien se duerme", () => {
    for (const n of [2, 5, 12]) for (let s = 1; s <= 12; s++) {
      const gana = (s * 5) % n, d = datos(n, [gana], s), c = d.ciclos.at(-1)!, sopla = c.tCae[0]! - SOPLO;
      // Cada vez que se detiene en alguien, medio segundo desde que llega y hasta el soplo: cuántos rayos hay, hacia quién y cómo son.
      const hasta = Math.min(12, ...c.tambaleos.map((w) => Math.floor((sopla - w.t0 - 0.02) / 0.04)));
      const paradas = c.tambaleos.map((w) => Array.from({ length: hasta }, (_, k) => {
        const e = en(d, w.t0 + 0.02 + 0.04 * k), r = e.rayos.slice(0, e.cuantosRayos).filter((q) => q.i === w.quien);
        return r.map((q) => [q.va.toFixed(3), q.luz.toFixed(3), q.soplo, q.dos, e.gente[w.quien]!.susto.toFixed(3), e.gente[w.quien]!.cabecea.toFixed(3)]);
      }));
      expect(paradas[0]!.flat().length, `${n} personas, semilla ${s}`).toBeGreaterThan(3);
      for (const p of paradas) expect(p, `${n} personas, semilla ${s}`).toEqual(paradas[0]);
    }
  });

  it("con muchos, los nombres que se leen son siempre los mismos", () => {
    for (const { d } of CASOS) for (const c of d.ciclos) {
      const vistos = new Set<number>();
      for (let t = c.tSil0; t < c.t1 + 2; t += 0.02) for (const i of nombradosEn(d, c, t, 1.3, 3)) vistos.add(i);
      expect([...vistos].sort((a, b) => a - b)).toEqual([...destacadosDe(c, 3)].sort((a, b) => a - b));
    }
  });

  it("los rayos nunca son más de los que se pueden dibujar", () => {
    for (const { d } of CASOS) for (let t = 0; t < d.tAmanecer0; t += 0.05) expect(en(d, t).cuantosRayos).toBeLessThanOrEqual(en(d, 0).rayos.length);
  });

  it("nadie que siga en vela tiene un rayo encima cuando sale el soplo: queda claro quién se durmió y quién no", () => {
    for (const { d } of CASOS) for (const c of d.ciclos) if (c.victimas.length) {
      const e = en(d, c.tCae.at(-1)! + 0.05);
      e.gente.forEach((p) => { if (p.hace < 0) expect(p.clavada).toBeLessThan(0.05); });
      for (let k = 0; k < e.cuantosRayos; k++) expect(c.victimas).toContain(e.rayos[k]!.i);
    }
  });

  it("a quien se le clava la mirada primero se asusta y después, con la luz encima, se le cierran los ojos: aguante o no", () => {
    let aguantan = 0;
    for (const n of [2, 4, 12]) for (let s = 1; s <= 24; s++) {
      const d = datos(n, [(s * 5) % n], s);
      for (const c of d.ciclos) for (const w of c.tambaleos) {
        const mira = (t: number): boolean => clavadaEn(d, w.quien, t) > 0.95, desde = cuandoSeVe(c, w.t0);
        if (w.cae || !mira(desde + 0.3)) continue;
        aguantan++;
        expect(sustoEn(d, w.quien, desde + 0.22), `${n} personas, semilla ${s}`).toBeGreaterThan(0.95);
        let dormita = 0;
        for (let t = desde; t < desde + w.t1 - w.t0; t += 0.02) if (mira(t) && cabeceaALaVista(d, w.quien, t) > 0.5) dormita += 0.02;
        expect(dormita, `${n} personas, semilla ${s}`).toBeGreaterThan(0.2);
      }
    }
    expect(aguantan).toBeGreaterThan(40);
  });

  it("donde la mirada se detiene en alguien se queda lo que dice el plan, y ahí el relator lo cuenta", () => {
    let sustos = 0;
    for (const n of [3, 5, 12, 18]) for (let s = 1; s <= 30; s++) {
      const q = planDe(n, [(s * 5) % n], s), d = q.datos, p = conLaFraseALaVista(q, DICHO), dice = p.guion.filter((l) => l.hecho?.tipo === "casi");
      expect(p.guion.map((l) => l.t)).toEqual([...p.guion.map((l) => l.t)].sort((a, b) => a - b));
      expect(dice.length).toBe(q.guion.filter((l) => l.hecho?.tipo === "casi").length);
      for (const l of dice) {
        const c = d.ciclos.find((x) => l.t >= x.tSil0 && l.t < x.t1)!, quien = l.hecho!.quien as number;
        // Cuando lo dice, esa persona cabecea o tiene la luz encima, y a nadie más se la clavó.
        expect(cabeceaALaVista(d, quien, l.t + 0.1) + clavadaEn(d, quien, l.t + 0.1), `${n} personas, semilla ${s}`).toBeGreaterThan(0.5);
        for (const v of c.victimas) if (v !== quien) expect(clavadaEn(d, v, l.t)).toBeLessThan(0.05);
        expect(p.respuestas(l.t + 0.05).paso).toMatchObject({ tipo: "casi", quien, desde: l.t });
        if (c.ultimo || c.mirada.length < 2) continue;
        sustos++;
        expect(clavadaEn(d, quien, l.t)).toBeGreaterThan(0.95);
        const para = c.mirada[1]!;
        expect(cuandoSeVe(c, para.t1 - 1e-6) - cuandoSeVe(c, para.t0)).toBeCloseTo(para.t1 - para.t0, 4);
      }
    }
    expect(sustos).toBeGreaterThan(5);
  });

  it("la luz de la mirada nunca salta: ni entre un rayo y otro, ni después de que alguien se durmió", () => {
    for (const { n, s, d } of [...CASOS, ...[1, 2, 3].flatMap((s) => [{ n: 12, s, d: datos(12, [4, 9, 2, 7, 1], s) }, { n: 60, s, d: datos(60, Array.from({ length: 40 }, (_, i) => (i * 7 + s) % 60), s) }])]) {
      let antes: Map<number, number> | null = null, pasea = 1;
      for (let t = 0; t < d.tAmanecer0 - 0.02; t += 0.01) {
        const e = en(d, t), luz = new Map<number, number>();
        for (const r of e.rayos.slice(0, e.cuantosRayos)) luz.set(r.i, Math.max(luz.get(r.i) ?? 0, r.va * r.luz));
        // Con los ojos cerrados no se ve nada.
        if (antes && e.ojos > 0.02) {
          expect(Math.abs(e.pasea - pasea), `${n} personas, semilla ${s}, ${t.toFixed(2)} s`).toBeLessThan(0.1);
          for (const i of new Set([...antes.keys(), ...luz.keys()])) expect(Math.abs((luz.get(i) ?? 0) - (antes.get(i) ?? 0)), `${n} personas, semilla ${s}, ${t.toFixed(2)} s`).toBeLessThan(0.1);
        }
        antes = luz;
        pasea = e.pasea;
      }
      // Desde que se apaga la primera vela hasta que cierra los ojos, la mirada no vuelve a pasear.
      for (const c of d.ciclos) if (c.victimas.length) for (let t = c.tCae[0]!; t < c.t1; t += 0.05) expect(en(d, t).pasea).toBeLessThan(0.01);
    }
  });

  it("con la mirada ya clavada en quien sale, abajo no sigue la frase de quien aguanta: se dice a quién mira", () => {
    let sustos = 0;
    for (const n of [3, 5, 12, 18, 40]) for (let s = 1; s <= 30; s++) {
      const gana = (s * 5) % n, caso = `${n} personas, semilla ${s}`, q = planDe(n, [gana], s), p = conLaFraseALaVista(q, DICHO), d = p.datos, dice = p.guion.filter((l) => l.texto !== undefined);
      for (const c of d.ciclos) {
        const suyas = dice.filter((l) => l.t >= c.tSil0 && l.t < c.t1), sueno = suyas.filter((l) => /Cierran/.test(l.texto as string));
        // En el último silencio nada dice en quién se va a quedar.
        if (c.ultimo || !c.victimas.length) {
          expect(sueno, caso).toEqual([]);
          continue;
        }
        const antes = dice.filter((l) => l.t < c.tCae[0]!).at(-1)!, casi = suyas.find((l) => l.hecho?.tipo === "casi");
        expect(antes.texto, caso).toBe(c.victimas.length > 1 ? "seLesCierran" : "seLeCierran");
        // Se dice apenas la mirada se clava, y se lee por lo menos un segundo: la de quien se durmió la espera, y el soplo suena a su hora.
        expect(clavadaEn(d, c.victimas[0]!, antes.t + 0.25), caso).toBeGreaterThan(0.9);
        const sigue = dice.find((l) => l.t > antes.t && !l.palabra)!;
        expect(sigue.t - antes.t, caso).toBeGreaterThanOrEqual(1 - 1e-9);
        expect(sigue.hecho, caso).toMatchObject({ tipo: "salio", quien: c.victimas[0] });
        expect(sigue.t - c.tCae[0]!, caso).toBeLessThan(0.35);
        expect(p.guion.some((l) => l.t === c.tCae[0]! && l.hacer), caso).toBe(true);
        // La de quien aguanta se alcanza a leer, o no se dice. La del susto se dice siempre.
        if (casi) expect(antes.t - casi.t, caso).toBeGreaterThanOrEqual(0.65);
        if (c.mirada.length > 1) {
          const laDice = q.guion.some((l) => l.hecho?.tipo === "casi" && l.t === c.destacado!.t);
          if (laDice) sustos++;
          expect(casi !== undefined, caso).toBe(laDice);
        }
      }
    }
    expect(sustos).toBeGreaterThan(5);
    for (const x of [TEXTOS.es, TEXTOS.en]) for (const l of [x.seLeCierran, x.seLesCierran]) expect(problemasDeLinea(l, ["Ana Condori"])).toEqual([]);
  });

  it("el relator nunca nombra a quien sigue en vela: a quien nombra siempre le tocaría salir, y se sabría que no gana", () => {
    for (const textos of [TEXTOS.es, TEXTOS.en]) {
      const dicho: Contexto["txt"] = (clave, ...args) => { const v = (textos as Record<string, unknown>)[clave]; return typeof v === "function" ? (v as (...a: readonly unknown[]) => string)(...args) : String(v); };
      let nombra = 0;
      for (const n of [3, 8, 18]) for (let s = 1; s <= 30; s++) {
        const p = conLaFraseALaVista(planDe(n, [(s * 5) % n], s, dicho), { txt: dicho }), d = p.datos;
        for (const l of p.guion) for (const m of String(l.texto ?? "").matchAll(/Persona (\d+)/g)) {
          nombra++;
          expect(l.t, `${n} personas, semilla ${s}: ${String(l.texto)}`).toBeGreaterThanOrEqual(d.sienta[Number(m[1]) - 1]!);
        }
      }
      expect(nombra).toBeGreaterThan(50);
    }
  });

  it("para cruzar la laguna la mirada tiene su tiempo, también con el susto en el medio, y no sale con los ojos cerrados", () => {
    for (const n of [3, 4, 7, 12, 40]) for (let s = 1; s <= 30; s++) {
      const d = datos(n, [(s * 5) % n], s);
      for (const c of d.ciclos) if (!c.ultimo && c.victimas.length) {
        let anda = 0, antes = miradaALaVista(d, c.tSil0 + 0.06)!.x;
        for (let t = c.tSil0 + 0.07; t < c.tCrac0 - CLAVA; t += 0.01) {
          const x = miradaALaVista(d, t)!.x;
          if (Math.abs(x - antes) > 1e-9) {
            anda += 0.01;
            expect(t, `${n} personas, semilla ${s}`).toBeGreaterThan(c.tSil0 + 0.14);
          }
          antes = x;
        }
        expect(anda, `${n} personas, semilla ${s}`).toBeGreaterThan(0.75);
      }
    }
  });

  it("con muchos premios, en el último silencio hay pocos rayos a la vez y ninguno se prende de golpe", () => {
    for (const [n, k] of [[60, 40], [40, 20], [30, 12]] as const) for (let s = 1; s <= 6; s++) {
      const d = datos(n, Array.from({ length: k }, (_, i) => (i * 7 + s) % n), s), c = d.ciclos.at(-1)!, vistos = new Set<number>(), caso = `${n} personas, ${k} premios, semilla ${s}`;
      let antes = new Set<number>();
      for (let t = c.tSil0; t < c.tCrac0; t += 0.01) {
        const e = en(d, t), hay = e.rayos.slice(0, e.cuantosRayos);
        expect(hay.length, caso).toBeLessThanOrEqual(5);
        for (const r of hay) {
          expect(r.dos, caso).toBe(false);
          if (!antes.has(r.i)) expect(r.va, caso).toBeLessThan(0.1);
          vistos.add(r.i);
        }
        antes = new Set(hay.map((r) => r.i));
      }
      expect(vistos.size, caso).toBeGreaterThan(3);
      expect(vistos.size, caso).toBeLessThan(16);
    }
  });

  it("el nombre de la última persona que se duerme se lee lo mismo que el de las demás, aunque ya amanezca", () => {
    for (const { n, s, d } of CASOS) {
      const c = d.ciclos.at(-1)!, cae = c.tCae[0]!;
      expect(quienesSalen(d, cae - 0.01, true), `${n} personas, semilla ${s}`).toEqual([]);
      for (const hace of [0.01, 0.6, 0.9, 1.25]) expect(quienesSalen(d, cae + hace, true), `${n} personas, semilla ${s}`).toEqual([d.rival]);
      expect(cae + 0.9).toBeGreaterThan(d.tAmanecer0);
      expect(quienesSalen(d, cae + 1.35, true)).toEqual([]);
    }
  });

  it("a quien se nombra le toca un rayo, aunque salgan más que rayos, y se reparten de una punta a la otra", () => {
    for (let n = 1; n <= 60; n++) {
      const c = { victimas: Array.from({ length: n }, (_, i) => i) }, conRayo = destacadosDe(c);
      expect(new Set(conRayo).size).toBe(Math.min(n, RAYOS));
      for (const van of [3, 5]) {
        const nombres = destacadosDe(c, van);
        expect(new Set(nombres).size).toBe(Math.min(n, van));
        for (const i of nombres) expect(conRayo).toContain(i);
        if (n > 1) expect([nombres[0], nombres.at(-1)]).toEqual([0, n - 1]);
      }
    }
  });

  it("el turno de los nombres de quienes siguen no corre mientras alguien sale", () => {
    for (const { d } of CASOS) for (const c of d.ciclos) if (!c.ultimo && c.victimas.length) {
      const desde = c.tCrac0 - CLAVA, hasta = Math.max(...c.tCae) + 1.3;
      expect(sinSalidas(d, hasta) - sinSalidas(d, desde)).toBeCloseTo(0, 6);
      expect(sinSalidas(d, hasta + 0.5) - sinSalidas(d, hasta)).toBeCloseTo(0.5, 6);
    }
  });

  it("la hora de un turno es la que corresponde, y nunca cae mientras alguien sale", () => {
    for (const { d } of CASOS) for (let v = 0; v < sinSalidas(d, d.tAmanecer0); v += 0.13) {
      const t = horaSinSalidas(d, v);
      expect(sinSalidas(d, t)).toBeCloseTo(v, 6);
      expect(salidaEn(d, t + 1e-5)).toBeNull();
    }
  });

  it("cuando la mirada suelta a quien aguantó, suspira: empieza justo ahí, dura un momento, y es igual para quien gana y para quien no", () => {
    let sueltan = 0;
    const curvas = new Set<string>();
    for (const { n, s, d } of CASOS) for (const c of d.ciclos) for (const w of c.tambaleos) {
      const suelta = cuandoSeVe(c, w.t0) + w.t1 - w.t0, caso = `${n} personas, semilla ${s}`;
      if (w.cae || clavadaEn(d, w.quien, suelta - 0.1) < 0.95) continue;
      expect(alivioEn(d, w.quien, suelta - 0.01), caso).toBe(0);
      sueltan++;
      curvas.add([0.02, 0.1, 0.2, 0.4, 0.6].map((u) => alivioEn(d, w.quien, suelta + u).toFixed(3)).join());
      expect(alivioEn(d, w.quien, suelta + 0.3), caso).toBe(1);
      expect(alivioEn(d, w.quien, suelta + 1), caso).toBe(0);
      // Se le abren y cierran los ojos por una sola cosa a la vez.
      for (let t = suelta; t < suelta + 1; t += 0.05) expect(sustoEn(d, w.quien, t) * alivioEn(d, w.quien, t), caso).toBeLessThan(0.3);
    }
    expect(sueltan).toBeGreaterThan(20);
    expect(curvas.size).toBe(1);
  });

  it("en el dibujo de respaldo, en el último silencio se mueven igual las dos: no dice quién gana", () => {
    for (const n of [2, 5, 12]) for (let s = 1; s <= 12; s++) {
      const gana = (s * 5) % n, d = datos(n, [gana], s), c = d.ciclos.at(-1)!;
      for (let t = c.tSil0; t < c.tCrac0; t += 0.05) for (const i of [gana, d.rival]) expect(bamboleoEn(d, i, t)).toBe(cabeceaALaVista(d, i, t));
    }
  });
});
