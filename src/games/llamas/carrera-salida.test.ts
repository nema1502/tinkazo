import { describe, expect, it } from "vitest";
import { formaDelGrupo } from "./carrera-filas";
import { formaDe, hudDe, type Pantalla } from "./carrera-forma";
import { CUERPO } from "./carrera-marcha";
import { ENSANCHE } from "./carrera-obstaculos";
import { ctxDe } from "./carrera-prueba";
import { acomodarFila, AIRE_ENTRE, bajoDelMedallon, cintaALaHora, columnasDelMas, corrida, cuantosEn, filaDe, lugarDelMedallon, lugarDelSigno, poseDe, primeraALaVista, relatoAjeno, rinconDeLaFila, seApagaEn, tarjetaDeTanda, ventanaEn, ventanasDe, vistaConMedallon, VUELA } from "./carrera-salida";
import { planCarrera, RECTA, type Datos } from "./carrera-show";

/** Los tres tiempos de quien se queda: se la señala, tiende su aguayo y su cara va a la fila del picnic. */

/** Las medidas del estadio de verdad: la banda de arriba y lo que se le reserva al relator. */
const pantalla = (w: number, h: number): Pantalla => ({ w, h, u: w < h ? Math.min(w / 420, h / 900) : h / 720, retrato: w < h, top: w <= 520 ? 100 : 82, bottom: h - (w <= 520 ? 118 : 106) });
const datos = (n: number, semilla = 1): Datos => planCarrera(ctxDe(n, semilla)).datos as Datos;

describe("cada salida tiene sus tres tiempos", () => {
  for (const n of [9, 12, 24, 40]) for (const s of [1, 2]) {
    it(`con ${n} personas (ronda ${s}) cada una tiene su momento, y nunca hay dos a la vez`, () => {
      const d = datos(n, s), v = ventanasDe(d.tiempos.echadas, d.marcas);
      expect(v.map((x) => x.quien)).toEqual([...d.tiempos.echadas].sort((a, b) => a.t - b.t).map((e) => e.quien));
      v.forEach((x, i) => {
        // A quien lleva la marca de la punta se la señala recién cuando la suelta.
        if (d.duena(x.desde - 0.01) !== x.quien) expect(x.t - x.desde).toBeGreaterThanOrEqual(0.47);
        expect(x.hasta - x.t).toBeGreaterThanOrEqual(0.53);
        // Entre una y la siguiente queda aire: la anterior termina de irse y se ve salir su cara.
        const sigue = v[i + 1];
        if (sigue) expect(sigue.desde - x.hasta).toBeGreaterThanOrEqual(AIRE_ENTRE - 1e-9);
      });
      // Todo termina antes de la recta: el final es solo de quienes corren.
      for (const x of v) expect(x.hasta + VUELA).toBeLessThan(d.tAbre);
    });
    it(`con ${n} personas (ronda ${s}) a la fila van justo quienes ya no corren, y una sola vez`, () => {
      const d = datos(n, s), fila = filaDe(d.tandas, ventanasDe(d.tiempos.echadas));
      expect(fila).toHaveLength(n - d.lanes.length);
      expect(new Set(fila.map((x) => x.quien)).size).toBe(fila.length);
      for (const x of fila) expect(d.lanes).not.toContain(x.quien);
      expect(cuantosEn(fila, 0)).toBe(0);
      expect(cuantosEn(fila, d.tAbre)).toBe(fila.length);
    });
  }
  it("mientras se anuncia que cambió quien va adelante no hay una cara grande de otra persona encima", () => {
    let anunciados = 0;
    for (const n of [12, 18, 24, 30, 40]) for (let s = 1; s <= 4; s++) {
      const d = datos(n, s), v = ventanasDe(d.tiempos.echadas, d.marcas);
      for (const c of d.cambiosDePunta) {
        anunciados++;
        const x = ventanaEn(v, c.t);
        // Solo puede seguir la que está terminando de irse justo en el borde.
        if (x) expect(Math.min(c.t - x.desde, x.hasta - c.t), `${n} ronda ${s} a los ${c.t}`).toBeLessThan(0.05);
      }
    }
    expect(anunciados).toBeGreaterThan(5);
    // Los demás tiempos no se tocan: sin un cambio cerca, la ventana es la entera.
    expect(ventanasDe([{ t: 10, quien: 1 }], [{ t: 3 }])).toEqual([{ quien: 1, t: 10, desde: 9, hasta: 11.3 }]);
  });
  it("quienes no pasan el portón se van apagando en la tarjeta desde que pasó la última, y se llega a leer quién quedó afuera", () => {
    for (const n of [31, 40, 100, 200]) for (const s of [1, 2]) {
      const d = datos(n, s);
      expect(d.tandas.length).toBeGreaterThan(1);
      d.tandas.forEach((h, i) => {
        const horas = h.noPasan.map((q) => seApagaEn(h, q)), pasoLaUltima = h.salidas.at(-1) as number;
        // Nadie se apaga mientras todavía puede pasar alguien, ni después de que cierra el portón.
        for (const x of horas) {
          expect(x).toBeGreaterThan(pasoLaUltima + 0.25);
          expect(x).toBeLessThanOrEqual(h.tCierra - 0.39);
          for (let t = x; t < x + 0.58; t += 0.05) expect(tarjetaDeTanda(d.tandas, t)).toEqual({ h, alfa: 1 });
        }
        expect(Math.max(...horas) - Math.min(...horas)).toBeGreaterThan(0.4);
        for (const q of h.pasan) expect(seApagaEn(h, q)).toBe(Infinity);
        // En la última nadie espera su turno: la tarjeta queda más.
        if (i === d.tandas.length - 1) expect(tarjetaDeTanda(d.tandas, h.tCierra + 1.45)).toEqual({ h, alfa: 1 });
      });
      expect(tarjetaDeTanda(d.tandas, d.tSalida)).toBeNull();
    }
    expect(tarjetaDeTanda([], 5)).toBeNull();
  });
  it("nunca se señala como que se queda a quien todavía lleva la marca de la punta", () => {
    let conMarca = 0;
    for (const n of [9, 12, 18, 24, 30, 40]) for (let s = 1; s <= 10; s++) {
      const d = datos(n, s), v = ventanasDe(d.tiempos.echadas, d.marcas);
      for (const x of v) {
        if (d.duena(x.t - 0.01) === x.quien) conMarca++;
        for (let t = x.desde; t < x.t - 1e-6; t += 0.02) expect(d.duena(t), `${n} ronda ${s} a los ${t}`).not.toBe(x.quien);
      }
    }
    // Pasa de verdad: si no, la prueba no miraba nada.
    expect(conMarca).toBeGreaterThan(0);
    expect(ventanasDe([{ t: 10, quien: 1 }], [{ t: 3, quien: 1 }])).toEqual([{ quien: 1, t: 10, desde: 10, hasta: 11.3 }]);
    expect(ventanasDe([{ t: 10, quien: 1 }], [{ t: 3, quien: 1 }, { t: 9.7, quien: 2 }])[0]?.desde).toBeCloseTo(9.7);
  });
  it("con ocho o menos nadie se queda en el camino: no hay medallón ni fila", () => {
    const d = datos(4);
    expect(ventanasDe(d.tiempos.echadas)).toEqual([]);
    expect(filaDe(d.tandas, [])).toEqual([]);
  });
});

describe("el medallón", () => {
  const v = { quien: 3, desde: 9.3, t: 10, hasta: 10.9 };
  it("primero se ve a la persona con lo que la tentó, después el aguayo con la comida, y al final se va", () => {
    const antes = poseDe(v, 9.8), despues = poseDe(v, 10.6), fuera = poseDe(v, 11.2);
    expect(antes.globo).toBeGreaterThan(0.9);
    expect(antes.aguayo).toBe(0);
    expect(antes.comida).toBe(0);
    expect(despues.globo).toBe(0);
    expect(despues.aguayo).toBe(1);
    expect(despues.comida).toBeGreaterThan(0.9);
    // Que ya no corre: la cara se apaga y le cae el sello, recién con la echada, y llega a verse antes de que la cara salga volando.
    expect([antes.apagada, antes.sello]).toEqual([0, 0]);
    expect(despues.apagada).toBe(1);
    expect(despues.sello).toBeGreaterThan(0.95);
    expect(poseDe({ ...v, hasta: 10.53 }, 10.5)).toMatchObject({ apagada: 1, sello: 1, alfa: 1 });
    expect(fuera.alfa).toBe(0);
    expect(poseDe(v, 9.2).alfa).toBe(0);
  });
  it("quien va adelante también se ve primero con lo que la tentó, aunque se la señale recién con la echada", () => {
    const w = { quien: 3, desde: 10, t: 10, hasta: 11.3 };
    expect(corrida(w)).toBeCloseTo(0.5);
    expect(poseDe(w, 10.4)).toMatchObject({ globo: 1, aguayo: 0, sello: 0, alfa: 1 });
    // Y le queda lugar para el aguayo y para el sello, que se llega a ver.
    expect(poseDe(w, 11).sello).toBe(1);
    expect(poseDe(w, 11).aguayo).toBe(1);
    // A las demás no se les corre nada, y si la siguiente está muy cerca manda el sello.
    expect(corrida(v)).toBe(0);
    expect(corrida({ ...w, hasta: 10.6 })).toBe(0);
    // En las carreras de verdad: cada una llega a tener su sello entero antes de irse.
    let corridas = 0;
    for (const n of [12, 24, 40]) for (let s = 1; s <= 5; s++) {
      const d = datos(n, s);
      for (const x of ventanasDe(d.tiempos.echadas, d.marcas)) {
        if (corrida(x) > 0.3) corridas++;
        expect(poseDe(x, x.hasta - 0.02).sello, `${n} ronda ${s}`).toBeGreaterThan(0.9);
      }
    }
    expect(corridas).toBeGreaterThan(0);
  });
  it("con menos movimiento cuenta lo mismo sin rebotar, saltar ni levantar polvo", () => {
    for (let t = v.desde - 0.1; t < v.hasta + 0.3; t += 0.01) {
      const p = poseDe(v, t, true);
      expect([p.salto, p.aplasta, p.polvo]).toEqual([0, 0, 0]);
      for (const x of [p.escala, p.globo, p.aguayo, p.comida, p.sello]) expect([0, 1]).toContain(x);
    }
    expect(poseDe(v, 9.8, true)).toMatchObject({ escala: 1, alfa: 1, globo: 1, aguayo: 0, sello: 0 });
    expect(poseDe(v, 10.6, true)).toMatchObject({ globo: 0, aguayo: 1, comida: 1, apagada: 1, sello: 1 });
    expect(poseDe(v, 11.2, true).alfa).toBe(0);
  });
  it("entra sola en su ventana", () => {
    expect(ventanaEn([v], 9.29)).toBeNull();
    expect(ventanaEn([v], 9.31)?.quien).toBe(3);
    expect(ventanaEn([v], 10.9)).toBeNull();
  });
  for (const [w, h] of [[390, 844], [390, 664], [320, 568], [844, 390], [667, 375], [1366, 768], [1920, 1080]] as const) {
    it(`en ${w} por ${h} entra entero entre lo de arriba y el relator, también con el nombre en dos renglones, y la cara se ve grande`, () => {
      const p = pantalla(w, h), arriba = hudDe(p).bajo, letra = p.retrato ? 16 : Math.max(16, 0.026 * h), m = lugarDelMedallon({ ...p, arriba, piso: p.bottom, letra });
      const abajo = m.y + 0.86 * m.lado + 2.51 * Math.max(letra, 0.27 * m.lado);
      expect(m.lado).toBeGreaterThanOrEqual(p.retrato ? 0.15 * w : 0.15 * h);
      expect(m.x - 1.2 * m.lado).toBeGreaterThanOrEqual(0);
      expect(m.x + 1.2 * m.lado).toBeLessThanOrEqual(w);
      expect(abajo).toBeLessThanOrEqual(p.bottom + 1e-6);
      expect(m.y - (p.retrato ? 0.6 : 1) * m.lado).toBeGreaterThanOrEqual(arriba - 1e-6);
      // Parado termina cerca de la mitad de la pantalla: abajo están las llamas más grandes.
      if (p.retrato) expect(m.y + 1.3 * m.lado).toBeLessThanOrEqual((h < 600 ? 0.52 : 0.5) * h);
    });
  }
});

/** El 3D tiene su cámara. Sin él, las filas de llamas llegaban hasta arriba y quedaban debajo de la cara grande. */
describe("sin 3D, la cámara le hace lugar a la cara grande", () => {
  for (const [w, h] of [[390, 844], [390, 664], [360, 640], [320, 568], [844, 390], [667, 375], [1366, 768], [1920, 1080]] as const) {
    it(`en ${w} por ${h} ninguna llama ni su nombre queda debajo, y el grupo entra entero`, () => {
      // Con nombres comunes y con los más largos que entran en una ficha.
      for (const n of [9, 12, 24, 30, 40]) for (const letras of [7, 13]) {
        const p = pantalla(w, h), d = datos(n), letra = p.retrato ? 16 : Math.max(16, 0.026 * h), nombreW = Math.min(letras * letra, p.retrato ? 0.46 * w : Infinity), cuerpo = CUERPO * ENSANCHE * RECTA * w, que = `${n} personas, ${letras} letras`;
        const { forma } = formaDelGrupo({ P: p, d, nombrePx: letra, nombreW, cuerpoPx: cuerpo });
        const atras = Math.max(0, d.gente.length - 1) * d.orden.entrePuestos * cuerpo + (forma.arriba ? nombreW / 2 + forma.largo / 2 : nombreW + forma.largo);
        const asoma = forma.arriba ? Math.max(0, nombreW - forma.largo) / 2 : 0;
        const ancla = Math.max(0.5 * w, Math.min(0.8 * w, atras + 0.03 * w));
        const m = lugarDelMedallon({ ...p, plano: true, arriba: hudDe(p).bajo, piso: p.bottom, letra }), v = vistaConMedallon(p, { ...forma, ancla }, { camX: 1000, atras, asoma, m, letra });
        const X = (x: number): number => w / 2 + (x - v.x) * v.z, Y = (y: number): number => h / 2 + (y - v.y) * v.z, frente = 1000 + ancla - w / 2;
        expect(v.z, que).toBeGreaterThanOrEqual(0.6);
        expect(v.z, que).toBeLessThanOrEqual(1);
        // Las patas de la última fila, encima del relator.
        expect(Y(forma.yPie(forma.filas - 1)), que).toBeLessThanOrEqual(p.bottom + 1);
        if (p.retrato) expect(Y(forma.yPie(0) - forma.alto), que).toBeGreaterThanOrEqual(bajoDelMedallon(m, letra));
        else {
          // El hocico de la primera y su nombre, que va arriba y puede ser más ancho que ella.
          expect(X(frente + asoma), que).toBeLessThanOrEqual(m.x - 1.5 * m.lado);
          expect(X(frente - atras), que).toBeGreaterThanOrEqual(0);
        }
      }
    });
  }
});

describe("el relator y la cara grande no se contradicen", () => {
  it("con la cara de la siguiente ya en grande, la caja no sigue diciendo que se queda la anterior", () => {
    let tapadas = 0;
    for (const n of [12, 24, 40]) for (let s = 1; s <= 4; s++) {
      const plan = planCarrera(ctxDe(n, s)), d = plan.datos as Datos, v = ventanasDe(d.tiempos.echadas, d.marcas), cede = relatoAjeno(plan.guion, v);
      const lineas = plan.guion.filter((l) => l.texto !== undefined).sort((a, b) => a.t - b.t);
      for (const x of v) for (let t = x.desde; t < x.hasta; t += 0.02) {
        const l = lineas.filter((y) => y.t <= t).at(-1);
        if (l?.hecho?.tipo !== "salio" || l.hecho.quien === x.quien) continue;
        const callada = cede.some((c) => t >= c.desde - 1e-9 && t < c.hasta);
        // Una línea que acaba de salir se termina de leer.
        expect(callada || t - l.t < 0.9, `${n} ronda ${s} a los ${t}`).toBe(true);
        if (callada) tapadas++;
      }
      // Nunca calla la línea de quien se está yendo ni una que habla de otra cosa.
      for (const c of cede) {
        const l = lineas.filter((y) => y.t <= c.desde).at(-1);
        expect(l?.hecho?.tipo).toBe("salio");
        expect(lineas.some((y) => y.t > c.desde && y.t < c.hasta)).toBe(false);
      }
    }
    expect(tapadas).toBeGreaterThan(20);
  });
});

describe("la fila del picnic", () => {
  it("la cinta sigue entera hasta que hay alguien para poner en la fila", () => {
    expect(cintaALaHora(0, 12, 800, 500)).toBe(800);
    expect(cintaALaHora(11.4, 12, 800, 500)).toBe(800);
    expect(cintaALaHora(12, 12, 800, 500)).toBe(500);
    expect(cintaALaHora(40, 12, 800, 500)).toBe(500);
  });
  it("el número de quienes no entran toma las columnas que mide, y nunca más de la mitad", () => {
    const l = acomodarFila(32, 300, 37);
    expect(l.caben).toBeLessThan(32);
    expect(columnasDelMas(l, 30) * l.paso).toBeGreaterThanOrEqual(30);
    expect(columnasDelMas(l, 1)).toBe(1);
    expect(columnasDelMas(l, 9999)).toBe(Math.floor(l.caben / l.renglones / 2));
  });
  it("nunca cae encima de una llama ni de la cinta: va arriba de la pista en todas las pantallas", () => {
    for (const [w, h] of [[844, 390], [667, 375], [1366, 768], [1920, 1080], [390, 844], [320, 568]] as const) for (const [n, total] of [[12, 4], [24, 16], [30, 22], [14, 32]] as const) {
      const p = pantalla(w, h), hud = hudDe(p), f = rinconDeLaFila(p, hud, total), forma = formaDe(p, n, 16, 110), que = `${w}x${h} con ${total}`;
      expect(f.y, que).toBeGreaterThanOrEqual(p.top);
      expect(f.x1, que).toBeLessThanOrEqual(w);
      const l = acomodarFila(total, f.x1 - f.x0 - lugarDelSigno(f.alto), f.alto);
      // Donde terminan las caras, o el sello, contra la punta de las orejas de la fila de atrás.
      expect(f.y + Math.max(l.renglones * l.baja, 0.85 * f.alto), que).toBeLessThanOrEqual(forma.yPie(0) - forma.alto);
      expect(l.lado, que).toBeGreaterThanOrEqual(18);
      if (p.retrato) {
        expect(f.cinta).toBe(hud.cinta.x1);
        expect(l.caben, que).toBeGreaterThanOrEqual(Math.min(total, 16));
        continue;
      }
      // Al lado de la cinta, que sigue siendo larga, y con las caras de un grupo a la vista (en el celular más chico, una menos).
      expect(f.cinta, que).toBeLessThan(f.x0);
      expect(f.cinta - hud.cinta.x0, que).toBeGreaterThan(0.35 * (hud.cinta.x1 - hud.cinta.x0));
      expect(l.caben, que).toBeGreaterThanOrEqual(Math.min(total, w < 700 ? 15 : 16));
    }
    // Sin nadie que se quede, la cinta es la de siempre.
    const p = pantalla(844, 390);
    expect(rinconDeLaFila(p, hudDe(p), 0).cinta).toBe(hudDe(p).cinta.x1);
  });
  it("entra en el ancho con cualquier cantidad", () => {
    for (const total of [1, 4, 16, 32, 92, 1992]) for (const [ancho, alto] of [[280, 38], [346, 46], [760, 34], [1200, 54]] as const) {
      const l = acomodarFila(total, ancho, alto), columnas = Math.ceil(l.caben / l.renglones);
      expect(1.8 * l.lado + l.paso * (columnas - 1)).toBeLessThanOrEqual(ancho + 1e-6);
      expect(l.renglones * l.baja).toBeLessThanOrEqual(alto);
      expect(l.lado).toBeGreaterThanOrEqual(18);
      expect(l.paso).toBeGreaterThanOrEqual(0.62 * l.lado - 1e-9);
      expect(l.caben).toBeLessThanOrEqual(total);
    }
  });
  it("si en un renglón alguien queda afuera y en dos entran todos, van en dos", () => {
    expect(acomodarFila(16, 313, 46.4)).toMatchObject({ caben: 16, renglones: 2 });
    expect(acomodarFila(4, 313, 46.4)).toMatchObject({ caben: 4, renglones: 1 });
  });
  it("con cuarenta en un celular se ven las 32 caras de quienes se quedaron, y con muchos más, las últimas", () => {
    expect(acomodarFila(32, 346, 46).caben).toBe(32);
    const l = acomodarFila(1992, 346, 46);
    expect(primeraALaVista(10, l)).toBe(0);
    const desde = primeraALaVista(1992, l);
    expect(1992 - desde).toBeLessThanOrEqual(l.caben);
    expect(1992 - desde).toBeGreaterThan(l.caben - l.renglones);
  });
});
