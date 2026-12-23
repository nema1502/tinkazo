import { describe, expect, it } from "vitest";
import { envolver } from "../nombres";
import { acomodar, cuantasEntran, encuadre, letraDelNombre, pantallaDelMundo, ROTULO, rotulosDe, type Pantalla, type Rotulos } from "./acomodar";

const PANTALLAS: Record<string, Pantalla> = {
  notebook: pantallaDelMundo(1366, 768),
  proyector: pantallaDelMundo(1920, 1080),
  celular: pantallaDelMundo(390, 844),
  chico: pantallaDelMundo(320, 568),
  girado: pantallaDelMundo(844, 390),
};

/** Un nombre corriente, y los que piden más: «Maximiliano Santisteban Villarroel», en tres renglones. */
const ROTULOS: Record<string, Rotulos> = { corrientes: ROTULO, largos: { letras: 7.4, renglones: 3 } };

describe("acomodar: nadie tapa a nadie y todos entran", () => {
  for (const [nombre, p] of Object.entries(PANTALLAS)) for (const [cuales, r] of Object.entries(ROTULOS)) {
    it(`en ${nombre}, con nombres ${cuales}, de una persona a todas las que entran`, () => {
      const caben = cuantasEntran(p, r);
      const alto = 0.83 + 1.06 * r.renglones;
      expect(caben).toBeGreaterThanOrEqual(nombre === "girado" || nombre === "chico" ? 4 : cuales === "largos" ? 9 : 15);
      let antes = Infinity;
      for (let m = 1; m <= caben; m++) {
        const { lugares, letra, ancho } = acomodar(m, p, r);
        expect(lugares).toHaveLength(m);
        expect(ancho).toBeGreaterThanOrEqual(letra * r.letras - 1);
        for (const l of lugares) {
          expect(l.x - ancho / 2, `${m}`).toBeGreaterThanOrEqual(-1);
          expect(l.x + ancho / 2, `${m}`).toBeLessThanOrEqual(p.w + 1);
          expect(l.y - l.lado, `${m}`).toBeGreaterThanOrEqual(p.arriba - 1);
          expect(l.y + letra * alto, `${m}`).toBeLessThanOrEqual(p.h - p.abajo + 1);
        }
        lugares.forEach((a, i) => lugares.slice(i + 1).forEach((b) => {
          const lejos = Math.abs(a.x - b.x) >= ancho - 1 || Math.abs(a.y - b.y) >= Math.min(a.lado, b.lado) + letra * (alto - 0.05);
          expect(lejos, `${m} personas: dos encimadas`).toBe(true);
        }));
        const lado = lugares[0]?.lado ?? 0;
        // Cuantos menos quedan, más grandes: nunca al revés.
        expect(lado).toBeLessThanOrEqual(antes * 1.03);
        antes = lado;
      }
    });
  }

  // Medio cuadratín por letra: alcanza para saber qué piden los nombres.
  const medir = (s: string): number => s.length * 0.6;
  const partir = (s: string, ancho: number): string[] => envolver(s, ancho, medir);

  it("los nombres largos piden más ancho y más renglones, y ninguna palabra que entre se parte", () => {
    expect(rotulosDe(["Ana Paz", "Beto Rojas"], medir, partir)).toEqual({ letras: ROTULO.letras, renglones: 2 });
    expect(rotulosDe(["Ana", "Li"], medir, partir).renglones).toBe(1);
    const largo = rotulosDe(["Ana Paz", "Maximiliano Santisteban Rojas"], medir, partir);
    expect(largo.letras).toBeCloseTo(11 * 0.6 + 0.95);
    expect(partir("Maximiliano Santisteban Rojas", largo.letras - 0.7)).toEqual(["Maximiliano", "Santisteban", "Rojas"]);
    expect(largo.renglones).toBe(3);
  });

  it("un nombre sin espacios no se come la pantalla: se le reservan los renglones en los que se parte", () => {
    const r = rotulosDe(["wwwwwwwwwwwwwwwwwwwwwwwwwwwwww"], medir, partir);
    expect(r.letras).toBeLessThanOrEqual(7.6);
    expect(r.renglones).toBe(partir("wwwwwwwwwwwwwwwwwwwwwwwwwwwwww", r.letras - 0.7).length);
  });

  it("el nombre se lee: 2,6 % del alto en una pantalla ancha y 17 px en un celular", () => {
    expect(letraDelNombre({ w: 1920, h: 1080 }) / 1080).toBeGreaterThanOrEqual(0.026);
    expect(letraDelNombre({ w: 1366, h: 768 }) / 768).toBeGreaterThanOrEqual(0.026);
    expect(letraDelNombre({ w: 390, h: 844 })).toBeGreaterThanOrEqual(17);
  });

  it("en la carrera, la fila de atrás corre por la tierra: nadie queda parado sobre el nevado ni en el cielo", () => {
    // En la foto de la pista (1280 por 720), a qué altura terminan las montañas y empieza el campo.
    const CAMPO = 0.27, ALTO = 1.12;
    for (const [nombre, p] of Object.entries({ ...PANTALLAS, tableta: pantallaDelMundo(768, 1024), ancha: pantallaDelMundo(2560, 1080) })) for (const r of Object.values(ROTULOS)) {
      for (let m = 1; m <= cuantasEntran(p, r); m++) {
        const pisa = acomodar(m, p, r).lugares[0]?.y ?? 0, { baja, cerca } = encuadre(p, pisa), foto = Math.max(ALTO * p.h, (p.w * 9) / 16) * cerca, fin = ALTO * p.h - baja;
        expect(fin - foto * (1 - CAMPO), `${nombre}, con ${m}`).toBeLessThan(pisa - 20);
        // Y la foto tapa la pantalla entera.
        expect(fin, `${nombre}, con ${m}`).toBeGreaterThanOrEqual(p.h - 0.01);
        expect(fin - ALTO * p.h * cerca, `${nombre}, con ${m}`).toBeLessThanOrEqual(0.01);
      }
    }
    // Con una sola fila la cámara no baja ni se acerca: el nevado se ve entero.
    const sola = PANTALLAS.notebook as Pantalla;
    expect(encuadre(sola, acomodar(8, sola).lugares[0]?.y ?? 0)).toEqual({ baja: 0, cerca: 1 });
  });

  it("sin nadie, o con más de los que entran, no falla", () => {
    expect(acomodar(0, PANTALLAS.celular as Pantalla).lugares).toEqual([]);
    expect(acomodar(400, PANTALLAS.chico as Pantalla).lugares).toHaveLength(400);
  });
});
