import { describe, expect, it } from "vitest";
import {
  caravanaDe, cualMicro, DEMORA_S, escenaDe, FINAL_S, hastaElCambio, lugarDe, LUGARES, LUGARES_DE_ACA, momentoDe, pasajerosDe, POR_MICRO, POR_TRAMO, rutaDe, TRAMO_S, turnoDe,
} from "./ruta";

/** La hora de cada saludo de una espera, contando desde `falta` segundos antes del final. */
function saludos(personas: number, desde: number, hasta = 0): { falta: number; quien: number; micro: number }[] {
  const c = caravanaDe(personas), salida: { falta: number; quien: number; micro: number }[] = [];
  let antes = "";
  for (let falta = desde; falta > hasta; falta -= 0.02) {
    const m = momentoDe(falta), e = escenaDe(c, m), clave = `${m.tramo} ${turnoDe(m.van)}`;
    if (e.asiento >= 0 && clave !== antes) salida.push({ falta, micro: e.micro, quien: pasajerosDe(c, cualMicro(c, e.micro))[e.asiento] as number });
    antes = clave;
  }
  return salida;
}
/** El rato más largo sin nadie asomado en cada tramo. */
function fotos(personas: number): number[] {
  const c = caravanaDe(personas), porTramo = new Map<number, { va: number; mejor: number }>();
  for (let falta = 60; falta > FINAL_S; falta -= 0.01) {
    const m = momentoDe(falta), t = porTramo.get(m.tramo) ?? { va: 0, mejor: 0 };
    t.va = escenaDe(c, m).asiento < 0 ? t.va + 0.01 : 0;
    t.mejor = Math.max(t.mejor, t.va);
    porTramo.set(m.tramo, t);
  }
  return [...porTramo.values()].map((t) => t.mejor);
}

describe("la ruta", () => {
  it("sale del número de ronda: el mismo sorteo pasa por los mismos lugares en todos los aparatos", () => {
    expect(rutaDe(25_000_000)).toEqual(rutaDe(25_000_000));
    expect(new Set(Array.from({ length: 60 }, (_, i) => rutaDe(25_000_000 + i * 20).join())).size).toBeGreaterThan(30);
  });

  it("pasa una vez por cada uno de los ocho, uno de Bolivia y uno de más lejos", () => {
    for (let r = 0; r < 300; r++) {
      const ruta = rutaDe(24_000_000 + r * 7);
      expect([...ruta].sort()).toEqual([...LUGARES].sort());
      const deAca = ruta.map((l) => (LUGARES_DE_ACA as readonly string[]).includes(l));
      for (let i = 1; i < ruta.length; i++) expect(deAca[i]).toBe(!deAca[i - 1]);
    }
  });

  it("cualquier lugar puede ser el último", () => {
    const ultimos = new Set(Array.from({ length: 400 }, (_, i) => lugarDe(rutaDe(1_000 + i), -1)));
    expect(ultimos.size).toBe(8);
  });
});

describe("el reloj del viaje", () => {
  it("dos aparatos que abren a distinta hora están en el mismo tramo cuando les falta lo mismo", () => {
    expect(momentoDe(20)).toEqual(momentoDe(20));
    expect(momentoDe(FINAL_S + TRAMO_S)).toEqual({ tramo: -1, van: 0 });
    expect(momentoDe(FINAL_S + 0.5).tramo).toBe(-1);
    expect(momentoDe(FINAL_S + TRAMO_S + 0.5).tramo).toBe(-2);
  });

  it("nunca vuelve para atrás, y ningún lugar se repite antes de pasar por los ocho, tampoco si el número tarda", () => {
    const ruta = rutaDe(25_000_123), pasados: string[] = [];
    let antes = momentoDe(90).tramo;
    pasados.push(lugarDe(ruta, antes));
    for (let falta = 90; falta > -120; falta -= 0.1) {
      const { tramo, van } = momentoDe(falta);
      expect(tramo).toBeGreaterThanOrEqual(antes);
      expect(van).toBeGreaterThanOrEqual(0);
      if (tramo !== antes) pasados.push(lugarDe(ruta, tramo));
      antes = tramo;
    }
    expect(pasados.length).toBeGreaterThan(25);
    for (let i = 0; i + 8 <= pasados.length; i++) expect(new Set(pasados.slice(i, i + 8)).size).toBe(8);
  });

  it("despierta justo cuando algo cambia, y siempre avanza", () => {
    for (let falta = 70; falta > -40; ) {
      const m = momentoDe(falta), espera = hastaElCambio(m);
      expect(espera).toBeGreaterThan(0);
      const justoAntes = momentoDe(falta - espera + 0.001);
      expect([justoAntes.tramo, turnoDe(justoAntes.van)]).toEqual([m.tramo, turnoDe(m.van)]);
      falta -= Math.max(0.03, espera);
    }
  });
});

describe("quién se asoma", () => {
  it("con 25 personas se saludan todas, una sola vez, en los 36 segundos del final", () => {
    const quienes = saludos(25, FINAL_S + TRAMO_S * 5).map((s) => s.quien);
    expect(quienes).toHaveLength(25);
    expect([...quienes].sort((a, b) => a - b)).toEqual(Array.from({ length: 25 }, (_, i) => i));
  });

  it.each([1, 2, 3, 5, 8, 12, 19])("con %i también, y con esa gente hay tiempo de sobra", (n) => {
    expect(new Set(saludos(n, FINAL_S + TRAMO_S * 5).map((s) => s.quien)).size).toBe(n);
  });

  it("con 200 pasan los 40 micros en menos de 40 segundos, y de cada uno se asoma alguien", () => {
    const c = caravanaDe(200), vistos = saludos(200, 40);
    expect(c.micros).toBe(40);
    expect(c.salto).toBe(2);
    // De a dos por saludo: el que no se queda al medio pasa por delante.
    const pasan = new Set(vistos.flatMap((s) => [cualMicro(c, s.micro), cualMicro(c, s.micro - 1)]));
    expect(pasan.size).toBe(40);
    expect(new Set(vistos.map((s) => s.quien)).size).toBe(vistos.length);
  });

  it("con 2.000 va una caravana de los primeros de la lista, y no se arma más que eso", () => {
    const c = caravanaDe(2_000);
    expect(c.micros).toBe(50);
    expect(Math.max(...saludos(2_000, 90).map((s) => s.quien))).toBeLessThan(250);
  });

  it("nunca apunta a un asiento vacío ni a un micro que no existe", () => {
    for (const n of [1, 2, 6, 7, 11, 16, 24, 26, 33, 51, 126, 199, 251, 2_000]) {
      const c = caravanaDe(n);
      for (let tramo = -20; tramo < 20; tramo++) for (let van = 0; van < TRAMO_S; van += 0.25) {
        const e = escenaDe(c, { tramo, van }), gente = pasajerosDe(c, cualMicro(c, e.micro));
        expect(gente.length).toBeGreaterThan(0);
        expect(gente.length).toBeLessThanOrEqual(POR_MICRO);
        expect(e.asiento).toBeLessThan(gente.length);
        if (!c.daLaVuelta) expect(e.micro).toBeLessThan(c.micros);
      }
    }
  });

  it("no depende de los nombres ni de qué salió: solo de cuántos son y de los segundos", () => {
    expect(escenaDe.length).toBe(2);
    expect(caravanaDe(40)).toEqual(caravanaDe(40));
  });
});

describe("la foto y la llegada", () => {
  it.each([1, 3, 25, 80, 200, 2_000])("con %i personas cada lugar deja el micro entero, sin globos, un segundo y medio o más", (n) => {
    for (const s of fotos(n)) expect(s).toBeGreaterThanOrEqual(1.5);
  });

  it("en los últimos segundos nadie empieza a saludar, así que la llegada no corta un saludo", () => {
    for (const n of [2, 25, 200, 2_000]) expect(Math.min(...saludos(n, 60, -DEMORA_S).map((s) => s.falta))).toBeGreaterThan(FINAL_S + 1.5);
  });

  it("si el número tarda, el viaje sigue y se vuelven a saludar", () => {
    expect(saludos(25, -DEMORA_S, -DEMORA_S - TRAMO_S)).toHaveLength(POR_TRAMO);
  });
});
