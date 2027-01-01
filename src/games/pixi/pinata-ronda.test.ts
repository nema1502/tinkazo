import { describe, expect, it } from "vitest";
import {
  ALTO, AL_COSTADO, BAILE, BARRIDO, DESPUES_DE_PEGAR, EN_EL_HUECO, MEDIO, MIENTRAS_BAILAN, TOPE_AL_FRENTE, Viaje, aLasManos, acercaHasta, alFrente, alMedio, cadaCuanto, cambioDePalo, dejarElMedio, AL_LADO, DE_PEGAR, enElAire, enElBaile, enElMedio, enElRemolino, estrellaAlEntrar, gestoDeMistura, lugaresDe, luzDeAdentro, luzDelGolpe, papelEnElAire, quienesSeVen,
  TOMA, hayTiempoDeRelevo, loQueSobra, puntasDelRelevo, relevosDe, repartir, RELEVO, seTocan, siguienteEspera, suave, vueloDe, type Anda, type Lugar, type Punto, zoomDeLosPalos,
} from "./pinata-ronda";
import { unidadDePantalla } from "./letra";
import { PASE, calendarioDePalos, horasDelFinal, palosDeBase, turnosDePegar } from "./pinata-plan";

/** Lo que una persona ocupa de costado: su cabeza, sin contar un gorro ancho ni los brazos abiertos. */
const radio = (esc: number): number => MEDIO * esc * 0.95;
const lejos = (a: Punto, b: Punto): number => Math.hypot(a.x - b.x, a.z - b.z);
const PANTALLAS = [false, true];

describe("dónde se para cada quien en la piñata", () => {
  it("cuando alguien ataja su dulce, su lugar pasa al siguiente que todavía espera, dando la vuelta a la lista", () => {
    const sigue = (esperan: number[], desde: number): number => siguienteEspera((i) => esperan.includes(i), 7, desde);
    expect(sigue([0, 3, 5], -1)).toBe(0);
    expect(sigue([0, 3, 5], 0)).toBe(3);
    expect(sigue([0, 3, 5], 5)).toBe(0);
    expect(sigue([0, 3, 5], 6)).toBe(0);
    expect(sigue([0, 3, 5], 3)).toBe(5);
    expect(sigue([], 0)).toBe(-1);
    expect(sigue([2], 2)).toBe(2);
  });

  it("hay lugar para sesenta y cuatro en una pantalla ancha y para dieciocho o más en una parada, y nadie se encima", () => {
    expect(lugaresDe(false).length).toBeGreaterThanOrEqual(64);
    expect(lugaresDe(true).length).toBeGreaterThanOrEqual(18);
    for (const parada of PANTALLAS) {
      const ls = lugaresDe(parada);
      ls.forEach((a, i) => ls.slice(i + 1).forEach((b, j) => expect(lejos(a, b), `${parada} ${i} con ${i + 1 + j}`).toBeGreaterThan(2 * radio(Math.min(a.esc, b.esc)) * (a.fila === b.fila ? 1 : 0.95))));
    }
  });

  it("nadie se para donde barre la piñata", () => {
    for (const parada of PANTALLAS) {
      const b = parada ? BARRIDO.parada : BARRIDO.ancha;
      for (const l of lugaresDe(parada)) expect(-l.z - radio(l.esc)).toBeGreaterThan(b.z);
    }
  });

  it("el lugar sale del puesto en la lista: con poca gente están todos, con mucha, repartidos de punta a punta, y quien pega no ocupa ninguno", () => {
    for (const n of [2, 5, 12, 18, 60, 200, 2000]) for (const pega of [0, n - 1]) for (const [parada, tope] of [[false, 64], [true, 18], [false, 12]] as const) {
      const de = repartir(n, pega, parada, tope);
      expect(de.has(pega)).toBe(false);
      expect(de.size).toBe(Math.min(n - 1, tope, lugaresDe(parada).length));
      expect(new Set(de.values()).size).toBe(de.size);
      for (const i of de.keys()) expect(i >= 0 && i < n).toBe(true);
    }
    expect(quienesSeVen(200, 64)[0]).toBeLessThan(3);
    expect(quienesSeVen(200, 64).at(-1)).toBeGreaterThan(196);
  });

  it("la cámara encuentra hasta dónde acercarse para que entre lo de más afuera", () => {
    expect(acercaHasta(616, -215, 1280, 720)).toBeGreaterThan(1.15);
    expect(acercaHasta(616, -215, 960, 720)).toBeLessThan(1);
    expect(acercaHasta(300, 0, 1280, 720)).toBeCloseTo(640 / 300, 9);
  });
});

describe("los dulces", () => {
  it("todo vuelo termina antes del palo que sigue, que nunca llega antes de 0,75 s", () => {
    for (const azar of [0, 0.5, 1]) expect(vueloDe(azar)).toBeLessThanOrEqual(0.7 + 1e-9);
    expect(vueloDe(0)).toBeGreaterThanOrEqual(0.55);
  });

  it("sale de la piñata, sube y termina justo en las manos", () => {
    const de = { x: 0, y: 200, z: 0 }, a = { x: 400, y: 60, z: -215 };
    expect(enElAire(de, a, 0)).toEqual(de);
    const fin = enElAire(de, a, 1);
    for (const e of ["x", "y", "z"] as const) expect(fin[e]).toBeCloseTo(a[e], 9);
    expect(enElAire(de, a, 0.3).y).toBeGreaterThan(de.y);
  });

  it("entran en remolino por arriba, uno atrás del otro, y a los 2,35 s ya están todos adentro", () => {
    for (const m of [1, 11, 64]) {
      for (let j = 0; j < m; j++) {
        expect(enElRemolino(j, m, 1.3)).toBeNull();
        expect(enElRemolino(j, m, 2.35)).toBeNull();
        const p = enElRemolino(j, m, 1.3 + 0.55 * (j / m) + 0.48);
        expect(p && Math.hypot(p.x, p.y, p.z)).toBeLessThan(40);
      }
    }
  });

  it("la estrella flota arriba de la piñata desde el primer cuadro y entra a los 2,3 s", () => {
    for (const k of [1, 3, 24]) for (let j = 0; j < k; j++) {
      expect(estrellaAlEntrar(j, k, 0)?.y).toBeGreaterThan(180);
      expect(estrellaAlEntrar(j, k, 2.2)?.y).toBeGreaterThan(180);
      expect(estrellaAlEntrar(j, k, 2.8)).toBeNull();
    }
    expect(luzDeAdentro(2, 0)).toBe(0);
    expect(luzDeAdentro(4, 0)).toBeGreaterThan(0.2);
    expect(luzDeAdentro(9, 8)).toBeGreaterThan(luzDeAdentro(9, 2));
  });
});

describe("el golpe", () => {
  const pin = { x: 90, y: 215, z: 0 };

  it("las luces suben juntas, se quedan quietas y bajan bailando, sin saltos", () => {
    for (const m of [2, 4, 11]) for (let j = 0; j < m; j++) {
      const en = (u: number): Punto => enElBaile(j, m, u, pin, 400, 258);
      expect(en(BAILE.sube).y).toBeGreaterThan(385);
      expect(lejos(en(BAILE.sube + 0.02), en(BAILE.quietas - 0.12))).toBeLessThan(20);
      expect(en(BAILE.baja).y).toBeLessThan(280);
      for (let u = 0; u < 2.2; u += 1 / 60) {
        const a = en(u), b = en(u + 1 / 60);
        expect(Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z), `${m} ${j} ${u}`).toBeLessThan(30);
      }
    }
  });

  it("ninguna se distingue por dónde va: todas están a la misma distancia del centro de la ronda", () => {
    for (let u = 0; u < 1.9; u += 0.1) {
      const [a, b] = [0, 1].map((j) => enElBaile(j, 2, u, pin, 400, 258)) as unknown as [Punto, Punto];
      const c = { x: (a.x + b.x) / 2, z: (a.z + b.z) / 2 };
      expect(Math.hypot(a.x - c.x, a.z - c.z)).toBeCloseTo(Math.hypot(b.x - c.x, b.z - c.z), 6);
      expect(a.y).toBeCloseTo(b.y, 6);
    }
  });

  it("en los últimos 0,3 s cada una va de la ronda a sus manos", () => {
    const de = { x: 40, y: 260, z: 20 }, a = { x: -74, y: 120, z: 80 };
    expect(aLasManos(de, a, 0)).toEqual(de);
    const fin = aLasManos(de, a, 1);
    for (const e of ["x", "y", "z"] as const) expect(fin[e]).toBeCloseTo(a[e], 9);
  });

  it("el patio nunca se apaga: baja apenas mientras bailan las estrellas y vuelve con el golpe", () => {
    expect(luzDelGolpe(-1, -9)).toBe(1);
    expect(luzDelGolpe(0.4, -1.8)).toBe(1);
    expect(luzDelGolpe(2.19, -0.01)).toBeCloseTo(MIENTRAS_BAILAN, 9);
    expect(luzDelGolpe(9, 6)).toBeCloseTo(1, 9);
    for (let u = -1; u < 6; u += 0.05) expect(luzDelGolpe(u, u - 2.2)).toBeGreaterThanOrEqual(0.8 - 1e-9);
  });

  it("la mistura sale recién con el golpe, de todas las manos, y vuelve a salir", () => {
    for (const azar of [0, 0.5, 1]) {
      for (let tau = -2; tau < 0; tau += 0.1) {
        expect(gestoDeMistura(tau, azar)).toBeNull();
        expect(papelEnElAire(tau, azar, 0.5)).toBeNull();
      }
      // En menos de siete décimas ya está en el aire, y cada tanto otra vez.
      expect(papelEnElAire(0.7, azar, 0.5)).not.toBeNull();
      expect(papelEnElAire(0.7 + cadaCuanto(azar), azar, 0.5)?.k).toBeCloseTo(papelEnElAire(0.7, azar, 0.5)!.k, 9);
      expect(papelEnElAire(0.7 + cadaCuanto(azar), azar, 0.5)?.salio).toBeCloseTo(papelEnElAire(0.7, azar, 0.5)!.salio + cadaCuanto(azar), 9);
    }
  });
});

describe("el palo pasa de manos sin que nadie atraviese a nadie", () => {
  /** Los roces de más de dos centésimas: menos que eso no llega a un cuadro. */
  const roces = (): { anota: (quien: string, t: number) => void; largos: () => string[] } => {
    const van = new Map<string, number>();
    return { anota: (quien) => void van.set(quien, (van.get(quien) ?? 0) + 1), largos: () => [...van].filter(([, veces]) => veces > 2).map(([quien, veces]) => `${quien}, ${veces} centésimas`) };
  };
  const CASOS = [[false, 2.72], [true, 2.27]].flatMap(([parada, esc]) => [true, false].flatMap((deja) => [true, false].map((toma) => [parada as boolean, esc as number, deja, toma] as const)));
  it.each(CASOS)("con la pantalla parada (%s, a escala %d), si quien lo deja pega de atrás (%s) y si quien lo toma también (%s)", (parada, escDePegar, deja, toma) => {
    const ls = lugaresDe(parada), r = roces(), D = DE_PEGAR[parada ? "parada" : "ancha"], lado = AL_LADO[parada ? "parada" : "ancha"][deja ? "atras" : "adelante"], va1 = D[toma ? "atras" : "adelante"];
    [...ls, null].forEach((l, q) => {
      const { viene, vuelve } = cambioDePalo(l, parada, 10, PASE, deja), esc0 = l?.esc ?? 2.6, fin = vuelve.a(10 + PASE.enSuLugar);
      expect(viene.a(10)).toMatchObject(l ? { x: l.x, y: l.y, z: l.z } : { y: 0 });
      expect(viene.a(10 + PASE.llega)).toMatchObject({ x: lado.x, z: lado.z });
      expect(vuelve.a(10)).toMatchObject(D[deja ? "atras" : "adelante"]);
      if (l) for (const e of ["x", "y", "z"] as const) expect(fin[e]).toBeCloseTo(l[e], 6);
      for (let t = 10; t <= 10 + PASE.enSuLugar; t += 0.01) {
        const a = viene.a(t), b = vuelve.a(t), ea = esc0 + (escDePegar - esc0) * suave(a.k, 0, 1), eb = escDePegar + (esc0 - escDePegar) * suave(b.k, 0, 1);
        // Quien toma el palo se arrima cuando la otra ya se corrió.
        const k = suave(t, 10 + PASE.seArrima, 10 + PASE.arrima), va = { x: a.x + (va1.x - a.x) * k, y: a.y, z: a.z + (va1.z - a.z) * k };
        if (seTocan(va, ea, b, eb)) r.anota(`desde ${q}: entre ellas`, t);
        ls.forEach((o, i) => {
          if (o === l) return;
          if (seTocan(va, ea, o, o.esc)) r.anota(`desde ${q}: quien viene con ${i}`, t);
          if (seTocan(b, eb, o, o.esc)) r.anota(`desde ${q}: quien se va con ${i}`, t);
        });
      }
    });
    expect(r.largos()).toEqual([]);
  });

  it("mientras las últimas salen al frente, tampoco las tocan", () => {
    const ls = lugaresDe(false), r = roces();
    for (const deja of [true, false]) for (let a = 0; a < 26; a++) for (let b = 0; b < 26; b++) {
      if (a === b) continue;
      const { viene, vuelve } = cambioDePalo(ls[a] as Lugar, false, 10, PASE, deja), otra = alFrente([ls[b] as Lugar], 10.12, 1.18, [viene, vuelve])[0] as Viaje;
      for (let t = 10; t < 12.8; t += 0.01) for (const [cual, v] of [["viene", viene], ["vuelve", vuelve]] as const) if (seTocan(v.a(t), 2.6, otra.a(t), 2.6)) r.anota(`toma ${a}, al frente ${b}: ${cual}, ${deja}`, t);
    }
    expect(r.largos()).toEqual([]);
  });
});

describe("en una pantalla parada, quien ya tiene su dulce le deja el lugar a quien espera", () => {
  const ls = lugaresDe(true), hasta = (v: Viaje): number => v.desde + v.dura, tramos = ({ va, viene }: { va: Viaje; viene: Viaje }, esc: number): Anda[] => [va, viene].map((v) => ({ v, esc, desde: v.desde, hasta: hasta(v) }));
  const enPatio = (sw: number, sh: number): [w: number, h: number] => [sw / unidadDePantalla(sw, sh), sh / unidadDePantalla(sw, sh)], CELULAR = puntasDelRelevo(...enPatio(390, 844));
  /** Si alguien parado en `p` no se ve ni en parte, con la cámara de los palos corrida hacia su lado todo lo que va. La piñata se mece hasta unas 130 unidades. */
  const afuera = (p: Punto, w: number, h: number): boolean => [TOMA.siempre, TOMA.casi].every((t) => {
    const zoom = zoomDeLosPalos(w, h, t.z);
    return acercaHasta(Math.abs(p.x) - radio(1.6) - Math.min(130 * t.sigue, loQueSobra(w, h, zoom)), p.z, w, h) < zoom;
  });

  it("en un celular alto las puntas son las de siempre, y en una pantalla más ancha van más afuera", () => {
    expect(CELULAR).toEqual({ va: 325, viene: 285 });
    expect(puntasDelRelevo(...enPatio(360, 640))).toEqual({ va: 325, viene: 285 });
    expect(puntasDelRelevo(...enPatio(768, 1024)).viene).toBeGreaterThan(330);
  });

  it.each([[390, 844], [320, 568], [375, 548], [768, 1024], [820, 1180], [700, 720]] as const)("en %i por %i, sale desde su lugar por su costado, después entra quien sigue, y ninguna toca a quienes esperan ni pisa donde barre la piñata", (sw, sh) => {
    const [w, h] = enPatio(sw, sh);
    ls.forEach((l, k) => {
      const r = relevosDe([{ lugar: l, desde: 10 }], 10, [], puntasDelRelevo(w, h))[0];
      if (!r) throw new Error(`desde ${k} no hay cómo`);
      const { va, viene } = r, sale = va.a(hasta(va)), entra = viene.a(viene.desde), queda = viene.a(hasta(viene));
      expect(va.a(va.desde)).toMatchObject({ x: l.x, y: l.y, z: l.z });
      for (const p of [sale, entra]) {
        expect(Math.sign(p.x)).toBe(Math.sign(l.x));
        expect(afuera(p, w, h), `${k}: aparece y desaparece afuera de la pantalla`).toBe(true);
      }
      for (const c of ["x", "y", "z"] as const) expect(queda[c]).toBeCloseTo(l[c], 6);
      expect(viene.desde).toBeGreaterThan(va.desde);
      expect(hasta(viene)).toBeLessThanOrEqual(10 + RELEVO.todo + 1e-9);
      for (const v of [va, viene]) for (let t = v.desde; t <= hasta(v); t += 0.01) {
        const p = v.a(t);
        ls.forEach((o, i) => o !== l && expect(seTocan(p, l.esc, o, o.esc), `desde ${k} toca a ${i}`).toBe(false));
        expect(Math.abs(p.x) < BARRIDO.parada.x && Math.abs(p.z) < BARRIDO.parada.z, `desde ${k} pisa donde barre`).toBe(false);
        expect(seTocan(va.a(t), l.esc, viene.a(t), l.esc) && t >= viene.desde && t <= hasta(va), `desde ${k} se tocan`).toBe(false);
      }
    });
  });

  it("si se van varias juntas, o alguien está pasando el palo, espera a que haya por dónde y nadie toca a nadie", () => {
    let hechos = 0;
    for (const deja of [true, false]) for (const [q, tomo] of [null, ...ls].entries()) for (let a = 0; a < ls.length; a++) {
      const { viene, vuelve } = cambioDePalo(tomo, true, 9.6, PASE, deja), andan: Anda[] = [viene, vuelve].map((v) => ({ v, esc: 2.5, desde: 9.6, hasta: 9.6 + PASE.enSuLugar }));
      // Las de un mismo costado salen juntas, y enseguida otras del otro.
      for (const cuales of [[a, (a + 2) % ls.length, (a + 5) % ls.length], [(a + 6) % ls.length, (a + 11) % ls.length]]) {
        const lado = Math.sign((ls[cuales[0] as number] as Lugar).x), salen = cuales.map((k) => ls[k] as Lugar).filter((l) => l !== tomo && Math.sign(l.x) === lado);
        for (const [k, r] of relevosDe(salen.map((lugar, j) => ({ lugar, desde: 10 + 0.07 * j })), 10, andan, CELULAR).entries()) {
          if (!r) continue;
          hechos++;
          expect(hasta(r.viene)).toBeLessThanOrEqual(10 + RELEVO.todo + 1e-9);
          const esc = (salen[k] as Lugar).esc;
          for (const x of tramos(r, esc)) for (let t = x.desde; t <= x.hasta; t += 0.013) for (const o of andan) if (t >= o.desde && t <= o.hasta) expect(seTocan(x.v.a(t), x.esc, o.v.a(t), o.esc), `${deja}, ${q}, ${a} a las ${t.toFixed(2)}`).toBe(false);
          andan.push(...tramos(r, esc));
        }
      }
    }
    expect(hechos).toBeGreaterThan(1200);
  });

  it("ningún relevo que se puede empezar termina después de que se abre la piñata", () => {
    for (const n of [20, 24, 40, 60, 120, 400, 2000]) for (const estrellas of [1, 3, 10]) for (const arco of ["susto", "remontada", "duelo", "tapada"]) {
      const caen = n - estrellas - 1, nombres = Array.from({ length: n }, (_, i) => `Persona ${i}`), plan = turnosDePegar(n, nombres, calendarioDePalos(Array.from({ length: caen }, (_, i) => i), palosDeBase(n, caen, estrellas), arco === "remontada", 3));
      const ultimo = plan.palos.at(-1)?.at ?? 0, { rotura } = horasDelFinal(ultimo, plan.fin, arco);
      let quedan = n;
      for (const [k, p] of plan.palos.entries()) {
        quedan -= p.drop.length;
        // Lo más tarde que puede empezar con esa gente: justo antes del palo que sigue.
        if (hayTiempoDeRelevo(quedan, estrellas, n)) expect((plan.palos[k + 1]?.at ?? rotura) + RELEVO.todo, `${n}, ${estrellas}, ${arco}, palo ${k}`).toBeLessThanOrEqual(rotura);
      }
    }
  });
});

describe("las últimas personas corren sin atravesar a nadie", () => {
  const ls = lugaresDe(false), horas = (v: Viaje[]): number[] => Array.from({ length: 121 }, (_, i) => Math.min(...v.map((x) => x.desde)) + (i / 120) * 1.5);
  const parejas: [number, number][] = [];
  for (let a = 0; a < 17; a++) for (let b = a + 1; b < 17; b++) parejas.push([a, b]);

  it("salen al frente por afuera de donde barre la piñata, cada una de su lado, y terminan separadas", () => {
    for (const [a, b] of parejas) {
      const quienes = [ls[a] as Lugar, ls[b] as Lugar], vs = alFrente(quienes, 10, 1.18);
      const barre = BARRIDO.ancha;
      for (const t of horas(vs)) {
        const en = vs.map((v) => v.a(t));
        en.forEach((p, k) => {
          expect(Math.abs(p.x) < barre.x && Math.abs(p.z) < barre.z, `${a},${b} pisa donde barre: ${JSON.stringify(p)}`).toBe(false);
          ls.slice(0, 17).forEach((o, q) => {
            if (o !== quienes[0] && o !== quienes[1]) expect(seTocan(p, 2.6, o, o.esc), `${a},${b}: ${k} choca con ${q} a las ${t.toFixed(2)}`).toBe(false);
          });
        });
        expect(seTocan(en[0] as Punto, 2.6, en[1] as Punto, 2.6), `${a} con ${b} a las ${t.toFixed(2)}`).toBe(false);
      }
      const [x, y] = vs.map((v) => v.a(99)) as unknown as [Punto, Punto];
      expect(lejos(x, y)).toBeGreaterThan(80);
      expect(Math.sign(x.x)).toBe(Math.sign((quienes[0] as Lugar).x));
    }
  });

  it("de a tres y de a cuatro, y quien no se veía entra desde el costado", () => {
    for (const quienes of [[0, 1, 2], [0, 2, 4], [1, 3, 5, 7], [0, 2, 9, 11], [9, 10, 11, 12]]) {
      expect(quienes.length).toBeLessThanOrEqual(TOPE_AL_FRENTE);
      const vs = alFrente(quienes.map((i) => ls[i] as Lugar), 0, 1.18), fin = vs.map((v) => v.a(99));
      fin.forEach((p, i) => fin.slice(i + 1).forEach((q) => expect(lejos(p, q)).toBeGreaterThan(80)));
    }
    const v = alFrente([null, ls[0] as Lugar], 0, 1.18)[0] as Viaje;
    expect(Math.abs(v.a(0).x)).toBeGreaterThan(700);
    expect(Math.abs(v.a(9).x)).toBeLessThan(450);
  });

  it("cuando se abre corren al medio, en el orden en que estaban, y nadie pasa a nadie", () => {
    for (const parada of PANTALLAS) for (const [a, b] of parejas) {
      const lp = lugaresDe(parada), de = [lp[a], lp[b]].map((l) => ({ x: (l as Lugar).x, y: (l as Lugar).y, z: (l as Lugar).z, enSuSitio: true }));
      const { viajes, esc } = alMedio(de, parada, 0, 0.82), fin = viajes.map((v) => v.a(9)) as unknown as [Punto, Punto];
      expect(lejos(fin[0], fin[1])).toBeGreaterThan(2 * radio(esc));
      if (de[0]!.x !== de[1]!.x) expect(Math.sign(fin[0].x - fin[1].x)).toBe(Math.sign(de[0]!.x - de[1]!.x));
      for (const t of horas(viajes)) expect(seTocan(viajes[0]!.a(t), lp[a]!.esc, viajes[1]!.a(t), lp[b]!.esc), `${parada} ${a} con ${b} a las ${t.toFixed(2)}`).toBe(false);
    }
  });

  it("de a once también llegan sin tocarse, antes de que baje la primera estrella", () => {
    const de = [0, 2, 3, 5, 7, 9, 10, 12, 18, 25, 40].map((i) => ls[i] as Lugar), { viajes, esc } = alMedio(de.map((l) => ({ x: l.x, y: l.y, z: l.z, enSuSitio: true })), false, 0.06, 0.82);
    for (const v of viajes) expect(v.desde + v.dura).toBeLessThan(BAILE.cartel - 1);
    const fin = viajes.map((v) => v.a(9));
    fin.forEach((p, i) => fin.slice(i + 1).forEach((q) => expect(lejos(p, q)).toBeGreaterThan(2 * radio(esc))));
  });

  it("los lugares del medio entran en la pantalla y no se tocan", () => {
    for (const [parada, ms] of [[false, [1, 2, 3, 4, 6, 11]], [true, [1, 2, 3, 4]]] as const) for (const m of ms) {
      const { xs, esc, ancho } = enElMedio(m, parada);
      expect(xs).toHaveLength(m);
      xs.slice(1).forEach((x, i) => expect(x - (xs[i] as number)).toBeGreaterThan(2 * radio(esc)));
      expect(ancho).toBeLessThan(parada ? 330 : 980);
    }
  });

  it("en una pantalla parada, las que no se veían entran todas en el cuadro, en dos filas si hace falta, y no se tocan", () => {
    for (let m = 1; m <= 11; m++) {
      const { viajes, esc } = alMedio(Array.from({ length: m }, (_, k) => ({ x: (k % 2 ? -1 : 1) * (260 + 40 * k), y: 0, z: 142, enSuSitio: false })), true, 0.06, 0.82), fin = viajes.map((v) => v.a(9));
      for (const p of fin) expect(Math.abs(p.x) + radio(esc), `${m}`).toBeLessThan(170);
      for (const t of horas(viajes)) viajes.forEach((v, i) => viajes.slice(i + 1).forEach((o) => expect(seTocan(v.a(t), esc, o.a(t), esc), `${m} a las ${t.toFixed(2)}`).toBe(false)));
      // Donde quedan no hay nadie de antes: ni la grada ni quien pegó.
      for (const p of fin) for (const o of [...lugaresDe(true), { ...DESPUES_DE_PEGAR.parada, esc: 2.1 }]) expect(seTocan(p, esc, o, o.esc)).toBe(false);
    }
  });

  it("en la fiesta del celular, quien se quedó con el último dulce no queda adentro de quien pegó ni de la gente de atrás", () => {
    const { esc } = alMedio([{ x: -260, y: 0, z: 142, enSuSitio: false }, { x: 260, y: 0, z: 142, enSuSitio: false }], true, 0.06, 0.82), pego = { ...DESPUES_DE_PEGAR.parada, esc: 2.1 };
    for (const p of [{ x: -AL_COSTADO.juntoAQuienPego.x, y: 0, z: AL_COSTADO.juntoAQuienPego.z }, { x: AL_COSTADO.parada.x, y: 0, z: AL_COSTADO.parada.z }])
      for (const o of [...lugaresDe(true), pego]) expect(seTocan(p, esc, o, o.esc), `${p.x} con ${o.x}`).toBe(false);
  });

  it("en la fiesta de una sola persona, quien se quedó con el último dulce va al hueco del medio sin tocar a quien ganó, ni a quien pegó, ni a la gente de atrás", () => {
    for (const parada of [false, true]) for (const lado of [-1, 1]) {
      const { xs, z, esc } = enElMedio(2, parada), v = dejarElMedio({ x: lado * (xs[1] as number), y: 0, z }, parada, 0.05), gana = { x: -lado * (xs[1] as number), y: 0, z }, pego = { ...DESPUES_DE_PEGAR[parada ? "parada" : "ancha"], esc: parada ? 2.1 : 2.6 };
      // Quien ganó sigue ahí parado hasta que salta a su tarima.
      for (let t = 0; t <= 0.7; t += 1 / 60) expect(seTocan(v.a(t), esc, gana, esc), `${parada} ${lado} a las ${t.toFixed(2)}`).toBe(false);
      const fin = v.a(9);
      for (const o of [...lugaresDe(parada), pego]) expect(seTocan(fin, esc, o, o.esc)).toBe(false);
      // Venga de donde venga, termina en el mismo lugar.
      expect(fin).toMatchObject(EN_EL_HUECO[parada ? "parada" : "ancha"].a);
    }
  });

  it("un viaje no salta: arranca donde está y termina donde va", () => {
    const v = new Viaje({ x: 0, y: 0, z: 0 }, [{ a: { x: 100, y: 0, z: 0 } }, { a: { x: 100, y: 0, z: 100 } }], 1, 1);
    expect(v.a(0)).toMatchObject({ x: 0, z: 0, k: 0 });
    expect(v.a(5)).toMatchObject({ x: 100, z: 100, k: 1 });
    let antes = v.a(1);
    for (let t = 1; t <= 2; t += 1 / 60) {
      const p = v.a(t);
      expect(lejos(p, antes)).toBeLessThan(6);
      antes = p;
    }
  });
});
