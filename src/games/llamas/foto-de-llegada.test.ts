import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { horaDelFoco, estadoFoco, tiemposDelGolpe, tiemposFoco } from "../pixi/foco";
import { ARCOS, cronograma } from "../pixi/kit/director";
import { ctxDe } from "./carrera-prueba";
import { planCarrera } from "./carrera-show";
import { FOTO, FOTO_VUELVE, enLaFoto, encendidosEn, estadoFoto, franjasDeLaFoto, horaDeLaEscena, horasDeLaFoto, quienesSeEncienden, type EstadoFoto } from "./foto-de-llegada";

describe("la foto de llegada", () => {
  it("va del cruce hasta que el color volvió, y fuera de ahí no hay foto", () => {
    expect(estadoFoto(-0.01)).toBeNull();
    expect(estadoFoto(0)).not.toBeNull();
    expect(estadoFoto(FOTO.golpe + FOTO_VUELVE)).toBeNull();
  });

  it("la luz va de punta a punta sin volver atrás, y quien ganó no se enciende hasta que terminó de pasar", () => {
    let antes = 0;
    for (let s = 0; s < FOTO.golpe; s += 0.01) {
      const f = estadoFoto(s);
      expect(f?.barra).toBeGreaterThanOrEqual(antes);
      antes = f?.barra ?? 0;
      if (antes < 1) expect(f?.gana).toBe(0);
      expect(f?.vuelve).toBe(0);
    }
    expect(antes).toBe(1);
    expect(estadoFoto(FOTO.golpe)?.gana).toBe(1);
  });

  it("hay un solo destello, el del obturador", () => {
    let subidas = 0, antes = 0;
    for (let s = -0.1; s < FOTO.golpe + FOTO_VUELVE; s += 0.01) {
      const v = estadoFoto(s)?.obturador ?? 0;
      if (v > antes + 1e-9) subidas++;
      antes = v;
    }
    expect(subidas).toBe(1);
  });

  it("con menos movimiento no hay barrido ni destello: a oscuras, la imagen que aparece entera y después quien ganó", () => {
    let antes = 0;
    for (let s = 0; s <= FOTO.enciende; s += 0.02) {
      const f = estadoFoto(s, true) as EstadoFoto;
      expect(f).toMatchObject({ barra: 0, obturador: 0, gana: 0, vuelve: 0 });
      expect(f.entera).toBeGreaterThanOrEqual(antes);
      antes = f.entera;
      // Quién llegó primero se ve en los hocicos: a quien pidió menos movimiento tampoco se le dice antes.
      if (s <= 1.2) expect(f.entera).toBe(0);
      expect(estadoFoto(s)?.entera).toBe(0);
    }
    expect(antes).toBe(1);
    expect(estadoFoto(FOTO.golpe, true)?.gana).toBe(1);
  });

  it("congela la escena en el cruce y sigue desde ahí con el golpe, sin saltar", () => {
    expect(horaDeLaEscena(9, 10, 12)).toBe(9);
    for (const t of [10, 10.5, 11.99]) {
      expect(horaDeLaEscena(t, 10, 12)).toBe(10);
      expect(enLaFoto(t, 10, 12)).toBe(true);
    }
    expect(horaDeLaEscena(12, 10, 12)).toBe(10);
    expect(horaDeLaEscena(13, 10, 12)).toBe(11);
    expect(enLaFoto(12, 10, 12)).toBe(false);
  });

  it("si no hay foto, como en la carrera nueva, la escena no se congela", () => {
    for (const t of [9, 10, 10.4, 13]) {
      expect(horaDeLaEscena(t, 10, 10)).toBe(t);
      expect(enLaFoto(t, 10, 10)).toBe(false);
    }
    const fuente = readFileSync(new URL("./carrera.ts", import.meta.url), "utf8");
    expect(fuente).toContain("const hasta = d.nueva ? d.tCrown : golpeDe(real);");
    expect(fuente).toContain("const t = horaDeLaEscena(real, d.tCrown, hasta), enFoto = enLaFoto(real, d.tCrown, hasta);");
  });

  it("el show dura como mucho 1,2 segundos más, lo mismo con cualquier historia, y la hora sale del plan", () => {
    for (const a of ARCOS) expect(FOTO.golpe - tiemposFoco(a).golpe).toBeLessThanOrEqual(1.2 + 1e-9);
    const golpes = new Set(Array.from({ length: 12 }, (_, i) => planCarrera(ctxDe(8, i + 1))).map((p) => (cronograma(p).golpeEn - p.duracion).toFixed(6)));
    expect([...golpes]).toEqual([FOTO.golpe.toFixed(6)]);
  });
});

describe("la foto donde no hay 3D", () => {
  /** Cuánto se ve de la escena en cada décimo del ancho: lo que dejan pasar las franjas que caen ahí. */
  const seVe = (s: number, quieta = false): number[] => {
    const franjas = franjasDeLaFoto(estadoFoto(s, quieta) as EstadoFoto, 1000);
    return Array.from({ length: 10 }, (_, i) => 50 + i * 100).map((x) => franjas.filter((f) => x >= f.x && x < f.x + f.ancho).reduce((a, f) => a * (1 - f.alfa), 1));
  };
  it("está congelada a oscuras y la luz la barre: lo que pasó se ve y lo que falta no", () => {
    expect(Math.max(...seVe(FOTO.barre - 0.001))).toBeLessThan(0.15);
    const medio = seVe((FOTO.barre + FOTO.barrida) / 2);
    expect(Math.min(...medio.slice(0, 3))).toBeGreaterThan(0.4);
    expect(Math.max(...medio.slice(7))).toBeLessThan(0.15);
    expect(Math.min(...seVe(FOTO.barrida + 0.01))).toBeGreaterThan(0.55);
    // La raya se ve: algo casi blanco, angosto, donde va la luz.
    expect(franjasDeLaFoto(estadoFoto(0.8) as EstadoFoto, 1000).some((f) => f.alfa === 1 && f.ancho < 10)).toBe(true);
    // Con menos movimiento, sin raya: toda a oscuras y después toda a la vista.
    expect(Math.max(...seVe(1.19, true))).toBeLessThan(0.15);
    expect(Math.min(...seVe(FOTO.barrida + 0.01, true))).toBeGreaterThan(0.55);
    expect(franjasDeLaFoto(estadoFoto(0.8, true) as EstadoFoto, 1000)).toHaveLength(1);
  });

  it("después del golpe el velo se levanta del todo", () => {
    expect(Math.min(...seVe(FOTO.golpe + FOTO_VUELVE - 0.001))).toBeGreaterThan(0.99);
  });

  it("la escena la pinta solo cuando no hay 3D, y mientras tanto los nombres se van en los dos", () => {
    const fuente = readFileSync(new URL("./carrera.ts", import.meta.url), "utf8");
    expect(fuente).toContain("const foto2D = tres || d.nueva ? null : fotoEn(real, golpeDe(real));");
    expect(fuente).toContain("for (const f of franjasDeLaFoto(foto2D, P.w)) fotoG.rect(");
  });
});

describe("el foco no se adelanta a la foto", () => {
  it("con el golpe a su hora, hasta ahí no hay luz ni penumbra sobre quien gana, y desde ahí es el de siempre", () => {
    for (const a of ARCOS) {
      const T = tiemposDelGolpe(a, FOTO.golpe), de = (tr: number) => estadoFoco(a, horaDelFoco(a, tr, FOTO.golpe));
      for (let tr = 0; tr < FOTO.golpe; tr += 0.05) expect([de(tr).luz, de(tr).oscuro, de(tr).cono]).toEqual([0, 0, 0]);
      for (const dg of [0, 0.1, 0.6]) expect(de(FOTO.golpe + dg).luz).toBeCloseTo(estadoFoco(a, tiemposFoco(a).golpe + dg).luz, 9);
      expect(T.placa - T.golpe).toBeCloseTo(tiemposFoco(a).placa - tiemposFoco(a).golpe, 9);
      expect(tiemposDelGolpe(a)).toEqual(tiemposFoco(a));
      expect(horaDelFoco(a, 0.3)).toBe(0.3);
    }
  });
});
describe("la foto con varios premios dice el orden de llegada", () => {
  const redondas = (premios: number, personas: number) => horasDeLaFoto(premios, personas).enciende.map((h) => +h.toFixed(2));
  it("con uno, las horas de siempre", () => {
    expect(horasDeLaFoto(1, 12)).toEqual({ enciende: [FOTO.enciende], golpe: FOTO.golpe });
  });

  it("dos o tres, del último lugar al primero y de a una; de cuatro a ocho, en ola con la primera al final; más de la mitad de la gente, las demás juntas", () => {
    expect(redondas(2, 12)).toEqual([2, 1.4]);
    expect(redondas(3, 3)).toEqual([2.6, 2, 1.4]);
    expect(redondas(5, 12)).toEqual([2.15, 1.85, 1.7, 1.55, 1.4]);
    expect(redondas(8, 60)).toEqual([2.6, 2.3, 2.15, 2, 1.85, 1.7, 1.55, 1.4]);
    expect(redondas(8, 12)).toEqual([3.2, 2.6, 2, 1.4, 1.4, 1.4, 1.4, 1.4]);
    expect(redondas(4, 5)).toEqual([3.2, 2.6, 2, 1.4]);
  });

  it("suma dos segundos como mucho, la primera es la última en encenderse y la luz ya terminó de pasar", () => {
    for (let premios = 1; premios <= 8; premios++) for (const personas of [premios, premios + 1, premios * 2, 60, 200]) {
      const horas = horasDeLaFoto(premios, personas), { enciende, golpe } = horas;
      expect(golpe - FOTO.golpe).toBeLessThanOrEqual(1.8 + 1e-9);
      expect(golpe - (enciende[0] as number)).toBeCloseTo(FOTO.golpe - FOTO.enciende, 9);
      for (let i = 1; i < premios; i++) expect(enciende[i]).toBeLessThan(enciende[0] as number);
      expect(encendidosEn(FOTO.enciende - 0.01, horas)).toEqual([]);
      expect(encendidosEn(golpe, horas)).toEqual(enciende.map((_, i) => i).reverse());
      expect(estadoFoto(golpe, false, horas)?.vuelve).toBe(0);
      expect(estadoFoto(golpe + FOTO_VUELVE, false, horas)).toBeNull();
    }
  });

  it("en la carrera nueva, que no tiene foto, quien ganó se enciende con el golpe y nunca antes", () => {
    const d = { nueva: true, tCrown: 40, campeona: 3, premiadas: [3, 5], horasFoto: horasDeLaFoto(2, 12) };
    expect(quienesSeEncienden(d, 39, -1, -1)).toEqual([]);
    expect(quienesSeEncienden(d, 40.1, 0.1, 0.1)).toEqual([3]);
    const deSiempre = { ...d, nueva: false };
    expect(quienesSeEncienden(deSiempre, 39, -1, -1)).toEqual([]);
    expect(quienesSeEncienden(deSiempre, 40.1, 0.1, 0)).toEqual([]);
    expect(quienesSeEncienden(deSiempre, 42, d.horasFoto.golpe, 0)).toEqual([5, 3]);
  });

  it("el golpe del plan espera a la última luz, y el contador queda en cuántas ganan", () => {
    const con = (premios: number) => planCarrera(ctxDe(12, 4, "es", premios));
    expect(con(1).quedanAlFinal).toBeUndefined();
    for (const premios of [2, 3, 5]) {
      const p = con(premios);
      expect(p.quedanAlFinal).toBe(premios);
      expect(p.alCoronar?.golpeEn).toBe(horasDeLaFoto(premios, 12).golpe);
      expect(p.duracion).toBe(con(1).duracion);
    }
  });
});
