import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { horaDelFoco, estadoFoco, tiemposDelGolpe, tiemposFoco } from "../pixi/foco";
import { ARCOS, cronograma } from "../pixi/kit/director";
import { ctxDe } from "./carrera-prueba";
import { planCarrera } from "./carrera-show";
import { FOTO, FOTO_VUELVE, enLaFoto, estadoFoto, franjasDeLaFoto, horaDeLaEscena, type EstadoFoto } from "./foto-de-llegada";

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
