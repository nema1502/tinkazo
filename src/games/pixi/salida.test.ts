import { describe, expect, it } from "vitest";
import { disposicionDeMarcas } from "./kit/marcador";
import { FAROL_CHICO, LOS_DEMAS, TIEMPOS, caraDe, carasDeQuienesSiguen, conFicha, despegar, enViaje, latido, lugarDeLaFicha, lugarDelFarol, luzDelContador, momentoDe, laLuzQueMas, pisa, seVeElNombre, sigueEnSuLugar, terminaDe, type Sale } from "./salida";

describe("los tres tiempos de una salida", () => {
  const una = { llega: 0.7 };
  it("antes del aviso no se ve nada, y después queda solo su farolito, para siempre", () => {
    expect(momentoDe(-TIEMPOS.avisa - 0.01, una)).toEqual({ luz: 0, ficha: 0, estalla: -1, viaja: -1, farol: 0 });
    for (const x of [2, 10, 100]) expect(momentoDe(x, una)).toEqual({ luz: 0, ficha: 0, estalla: -1, viaja: -1, farol: 1 });
  });

  it("primero la luz y el nombre, después el hecho, y recién después el farolito", () => {
    const antes = momentoDe(-0.2, una), hecho = momentoDe(0.4, una), llega = momentoDe(0.75, una), despues = momentoDe(1.05, una);
    expect(antes.luz).toBe(1);
    expect(antes.ficha).toBeCloseTo(1, 1);
    expect([antes.estalla, antes.viaja, antes.farol]).toEqual([-1, -1, 0]);
    expect(hecho.viaja).toBeGreaterThan(0);
    expect([hecho.estalla, hecho.farol]).toEqual([-1, 0]);
    expect(llega.estalla).toBeGreaterThanOrEqual(0);
    expect(despues.farol).toBe(1);
  });

  it("la luz del contador llega justo cuando tiene lo suyo", () => {
    expect(momentoDe(0.699, una).viaja).toBeGreaterThan(0.99);
    expect(momentoDe(0.7, una).viaja).toBe(-1);
  });

  it("a quien casi sale le toca igual que a los demás hasta el hecho, y después sigue sin farolito", () => {
    for (let x = -1; x <= 0; x += 0.05) expect(momentoDe(x, { llega: 0.7, casi: true })).toEqual(momentoDe(x, una));
    for (let x = 0.01; x < 5; x += 0.05) expect(momentoDe(x, { llega: 0.7, casi: true })).toMatchObject({ estalla: -1, viaja: -1, farol: 0 });
    expect(momentoDe(terminaDe({ llega: 0.7, casi: true }), { llega: 0.7, casi: true }).luz).toBe(0);
  });

  it("en un casi la luz y el nombre siguen hasta que se ve que se queda, y ahí salta de alivio", () => {
    const casi = { llega: 0.45, casi: true };
    expect(momentoDe(0.45, casi)).toMatchObject({ luz: 1, ficha: 1 });
    expect(momentoDe(0.6, casi).ficha).toBeGreaterThan(1.1);
    expect(momentoDe(terminaDe(casi), casi)).toMatchObject({ luz: 0, ficha: 0 });
    expect(terminaDe(casi) - casi.llega).toBeGreaterThanOrEqual(0.5);
  });

  it("quien sale callado solo prende su farolito: ni luz, ni nombre, ni nada que vuele o estalle", () => {
    for (let x = -1; x < 3; x += 0.05) expect(momentoDe(x, { llega: 0.7, callada: true })).toMatchObject({ luz: 0, ficha: 0, estalla: -1, viaja: -1 });
    expect(momentoDe(2, { llega: 0.7, callada: true }).farol).toBe(1);
  });
});

describe("la ficha grande", () => {
  const seguidos = (n: number, cada: number): Sale[] => Array.from({ length: n }, (_, i) => ({ quien: i, at: 5 + i * cada, llega: 0.7 }));

  it("con aire entre una salida y otra, la llevan todos", () => {
    expect(conFicha(seguidos(8, 1.2), 2).size).toBe(8);
  });

  it("nunca hay más que las que entran a la vez, y cuando salen muchos algunos la llevan igual", () => {
    const salen = seguidos(36, 0.2), van = conFicha(salen, 3);
    for (let t = 4; t < 14; t += 0.05) {
      const ahora = salen.filter((s) => van.has(s.quien) && t >= s.at - TIEMPOS.avisa && t < s.at + terminaDe(s));
      expect(ahora.length).toBeLessThanOrEqual(3);
    }
    expect(van.size).toBeGreaterThan(7);
  });

  it("los que salen con el mismo golpe entran juntos", () => {
    expect(conFicha([4, 1, 2].map((quien) => ({ quien, at: 6, llega: 0.6 })), 3)).toEqual(new Set([1, 2, 4]));
    expect([...conFicha([seguidos(3, 2), seguidos(3, 2).map((s) => ({ ...s, quien: s.quien + 5 }))].flat(), 3)]).toEqual([0, 5, 1, 6, 2, 7]);
  });

  it("con grupos que se pisan en el tiempo, de cada grupo se lee alguien", () => {
    // Doce personas en grupos de tres, uno cada 1,2 segundos: la de un grupo todavía se está yendo cuando entra la del otro.
    const salen = Array.from({ length: 12 }, (_, i) => ({ quien: i, at: 5 + 1.2 * Math.floor(i / 3), llega: 0.6 })), van = conFicha(salen, 2);
    for (let g = 0; g < 4; g++) expect([0, 1, 2].filter((j) => van.has(3 * g + j)), `grupo ${g}`).not.toEqual([]);
  });

  const zona = { x0: 4, y0: 100, x1: 386, y1: 720 };
  it("va encima de la cabeza, y entera adentro de la pantalla aunque la persona esté en el borde", () => {
    const c = lugarDeLaFicha({ x: 200, arriba: 400, pie: 460, ancho: 30 }, 150, 40, zona, [], 6);
    expect(c.y + c.h).toBeLessThanOrEqual(400);
    for (const x of [2, 388]) {
      const b = lugarDeLaFicha({ x, arriba: 110, pie: 170, ancho: 30 }, 150, 40, zona, [], 6);
      expect(b.x).toBeGreaterThanOrEqual(zona.x0);
      expect(b.x + b.w).toBeLessThanOrEqual(zona.x1);
      expect(b.y).toBeGreaterThanOrEqual(zona.y0);
    }
  });

  it("dos que salen juntas y están pegadas no se tapan", () => {
    const una = lugarDeLaFicha({ x: 200, arriba: 160, pie: 215, ancho: 30 }, 150, 40, zona, [{ x: 10, y: 60, w: 260, h: 100, peso: 20 }], 6);
    const otra = lugarDeLaFicha({ x: 235, arriba: 162, pie: 217, ancho: 30 }, 150, 40, zona, [{ x: 10, y: 60, w: 260, h: 100, peso: 20 }, { ...una, peso: 9 }], 6);
    expect(pisa(una, otra)).toBe(0);
  });

  it("si la cámara las arrima, la segunda se corre lo justo y no se tapan", () => {
    const una = { x: 100, y: 300, w: 150, h: 40 };
    expect(despegar({ x: 130, y: 325, w: 150, h: 40 }, [una], zona).y).toBe(340);
    expect(despegar({ x: 130, y: 285, w: 150, h: 40 }, [una], zona).y).toBe(260);
    expect(despegar({ x: 130, y: 345, w: 150, h: 40 }, [una], zona).y).toBe(345);
    // Contra el borde de abajo se va para arriba.
    expect(despegar({ x: 130, y: 682, w: 150, h: 40 }, [{ ...una, y: 675 }], zona).y).toBe(635);
  });

  it("con gente atrás va por encima de todos", () => {
    const caras = [0, 1, 2].flatMap((f) => [150, 185, 220, 255].map((x) => ({ x, y: 330 - 34 * f, w: 30, h: 30, peso: 2.5 })));
    const ruedo = [0, 1, 2, 3].map((i) => ({ x: 140 + 34 * i, y: 420, w: 30, h: 60, peso: 3 }));
    const c = lugarDeLaFicha({ x: 200, arriba: 365, pie: 410, ancho: 30 }, 150, 40, zona, [...caras, ...ruedo], 6);
    expect([...caras, ...ruedo].reduce((a, o) => a + pisa(c, o), 0)).toBe(0);
  });

  it("no salta de lugar porque algo se le ponga atrás", () => {
    const p = { x: 200, arriba: 400, pie: 460, ancho: 30 }, a = lugarDeLaFicha(p, 150, 40, zona, [], 6), pinata = { ...a, peso: 4 };
    expect(lugarDeLaFicha(p, 150, 40, zona, [pinata], 6).y).not.toBe(a.y);
    expect(lugarDeLaFicha(p, 150, 40, zona, [pinata], 6, a.puesto)).toEqual(a);
    expect(lugarDeLaFicha(p, 150, 40, zona, [{ ...a, peso: 20 }], 6, a.puesto).y).not.toBe(a.y);
  });

  it("con su puesto ya elegido cae en el mismo lugar sin mirar lo que hay alrededor, y lo deja si taparía el contador", () => {
    const lejos = { x: 0, y: 0, w: 60, h: 20, peso: 20 };
    for (let puesto = 0; puesto < 9; puesto++) {
      const p = { x: 200, arriba: 400, pie: 460, ancho: 30 }, caras = [{ x: 190, y: 330, w: 30, h: 60, peso: 2.5 }];
      const c = sigueEnSuLugar(p, 150, 40, zona, lejos, 6, puesto);
      if (puesto === 6 || puesto === 7) expect(c).toBeNull();
      else expect(c).toEqual(lugarDeLaFicha(p, 150, 40, zona, [lejos, ...caras], 6, puesto));
    }
    expect(sigueEnSuLugar({ x: 200, arriba: 400, pie: 460, ancho: 30 }, 150, 40, zona, lejos, 6, undefined)).toBeNull();
    expect(sigueEnSuLugar({ x: 200, arriba: 400, pie: 460, ancho: 30 }, 150, 40, zona, { x: 100, y: 350, w: 200, h: 46, peso: 20 }, 6, 0)).toBeNull();
  });

  it("no tapa el contador si tiene otro lugar", () => {
    const contador = { x: 10, y: 330, w: 260, h: 60, peso: 20 }, c = lugarDeLaFicha({ x: 200, arriba: 395, pie: 455, ancho: 30 }, 150, 40, zona, [contador], 6);
    expect(c.y >= contador.y + contador.h || c.x >= contador.x + contador.w).toBe(true);
  });
});

describe("los nombres de quienes siguen", () => {
  const suyo = { x: 10, y: 300, w: 90, h: 24 }, lejos = { x: 200, y: 100, w: 150, h: 40 }, encima = { x: 60, y: 290, w: 150, h: 40 };
  it("bajan un poco mientras a otra persona le toca, y nunca se apagan", () => {
    expect(seVeElNombre(suyo, [lejos], 1)).toBeCloseTo(LOS_DEMAS);
    expect(LOS_DEMAS).toBeGreaterThanOrEqual(0.6);
    expect(seVeElNombre(suyo, [], 0)).toBe(1);
  });
  it("cuando quedan pocas no bajan nada", () => expect(seVeElNombre(suyo, [lejos], 1, true)).toBe(1));
  it("solo se apaga el que queda debajo de una ficha grande, a la par de la luz", () => {
    expect(seVeElNombre(suyo, [lejos, encima], 1, true)).toBe(0);
    expect(seVeElNombre(suyo, [encima], 0.25)).toBe(0.75);
  });
  it("cuenta solo la luz de quienes tienen ficha grande", () => {
    const salen = [{ quien: 1, at: 5, llega: 0.7 }, { quien: 2, at: 5, llega: 0.7 }];
    expect(laLuzQueMas(5, salen, new Map([[2, 0]]))).toBe(1);
    expect(laLuzQueMas(5, salen, new Map())).toBe(0);
  });
});

describe("la luz que se va del contador", () => {
  it("sale de su marca, la que se apaga", () => {
    const d = disposicionDeMarcas(12, 1, 390);
    expect(d).not.toBeNull();
    const a = luzDelContador(11, { total: 12, k: 1, w: 390, ancho: 200 }), b = luzDelContador(10, { total: 12, k: 1, w: 390, ancho: 200 });
    expect(a.x).toBeGreaterThan(b.x);
    expect(a.d).toBe(d?.d);
  });

  it("sin fila de marcas sale del número", () => {
    expect(luzDelContador(150, { total: 200, k: 1, w: 390, ancho: 200 }).x).toBe(100);
  });

  it("el viaje empieza y termina donde tiene que", () => {
    const de = { x: 20, y: 120 }, a = { x: 300, y: 420 };
    expect(enViaje(0, de, a)).toEqual(de);
    const f = enViaje(1, de, a);
    expect(f.x).toBeCloseTo(300);
    expect(f.y).toBeCloseTo(420);
  });

  it("el contador late con cada salida, vuelve a su tamaño y con muchas juntas no crece más", () => {
    expect(latido(4.9, [5])).toBe(1);
    expect(latido(5.08, [5])).toBeCloseTo(1.17);
    expect(latido(5.4, [5])).toBe(1);
    expect(latido(5.08, [5, 5, 5, 5.01])).toBeCloseTo(1.17);
  });
});

describe("el farolito", () => {
  const pinata = (x: number) => [{ x, y: 100, w: 120, h: 120 }];
  it("se corre a un costado y no tapa lo que está libre", () => {
    expect(lugarDelFarol(300, 160, 10, pinata(100))).toEqual({ x: 300, alfa: 1, mide: 1 });
    const p = lugarDelFarol(222, 160, 10, pinata(100));
    expect(p.x).toBeGreaterThanOrEqual(229);
    expect(p.alfa).toBeGreaterThan(0.85);
    // En el medio de lo que está libre no hay costado: se apaga.
    expect(lugarDelFarol(160, 160, 10, pinata(100)).alfa).toBe(0);
  });

  it("no salta ni parpadea cuando la piñata se le acerca de a poco", () => {
    let antes = lugarDelFarol(260, 160, 10, pinata(80));
    for (let x = 80; x < 135; x++) {
      const p = lugarDelFarol(260, 160, 10, pinata(x));
      expect(Math.abs(p.x - antes.x)).toBeLessThan(3);
      expect(Math.abs(p.alfa - antes.alfa)).toBeLessThan(0.2);
      antes = p;
    }
  });

  it("en un grupo apretado no le tapa la cara a nadie que siga: se achica entre las de atrás y, si ni así entra, se apaga", () => {
    // Tres filas, cada una asomada entre dos de la de adelante, y sale una de cada dos.
    const gente = Array.from({ length: 30 }, (_, i) => ({ x: 40 + 30 * (i % 10) + 15 * (Math.floor(i / 10) % 2), arriba: 300 - 26 * Math.floor(i / 10), pie: 360 - 26 * Math.floor(i / 10), ancho: 30 }));
    const salen = gente.flatMap((_, i): Sale[] => (i % 2 ? [{ quien: i, at: 5, llega: 0.6 }] : [])), caras = carasDeQuienesSiguen(30, 9, salen, (i) => gente[i] ?? null);
    expect(caras).toHaveLength(15);
    let seVen = 0;
    for (const { quien } of salen) {
      const p = gente[quien] as (typeof gente)[number], r = 12, f = lugarDelFarol(p.x, p.arriba, r, caras), c = { x: f.x - r * f.mide, y: p.arriba - 2 * r * f.mide, w: 2 * r * f.mide, h: 2 * r * f.mide };
      expect(f.mide).toBeGreaterThanOrEqual(FAROL_CHICO);
      if (f.alfa > 0.1) seVen++;
      for (const x of caras) expect(f.alfa * pisa(c, x) / (x.w * x.h), `${quien}`).toBeLessThan(0.04);
    }
    expect(seVen).toBeGreaterThan(7);
  });

  it("entre dos caras juntas se achica en vez de apagarse, y con lugar tiene su tamaño entero", () => {
    const caras = [{ x: 60, y: 268, w: 32, h: 40 }, { x: 108, y: 268, w: 32, h: 40 }], f = lugarDelFarol(100, 300, 11, caras);
    expect(f.alfa).toBeGreaterThan(0.8);
    expect(f.mide).toBeLessThan(0.95);
    expect(lugarDelFarol(100, 300, 11, []).mide).toBe(1);
  });

  it("a quien le toca todavía sigue: su cara cuenta hasta que tiene lo suyo, y la de quien casi sale cuenta siempre", () => {
    const p = { x: 100, arriba: 300, pie: 360, ancho: 30 }, van = (t: number, s: Partial<Sale>): number => carasDeQuienesSiguen(1, t, [{ quien: 0, at: 5, llega: 0.6, ...s }], () => p).length;
    expect([van(5.5, {}), van(5.7, {}), van(9, { casi: true }), van(9, { neutra: true })]).toEqual([1, 0, 1, 1]);
    expect(caraDe(p)).toMatchObject({ y: 300, h: 30 });
  });
});

describe("cuando no se puede decir si perdió", () => {
  it("lleva su luz y su nombre, y nada que diga que perdió: ni apagón, ni luz del contador, ni farolito", () => {
    const s: Sale = { quien: 1, at: 5, llega: 0.6, neutra: true };
    expect(momentoDe(0.1, s)).toMatchObject({ luz: 1 });
    for (let x = -1; x < 5; x += 0.05) expect(momentoDe(x, s)).toMatchObject({ estalla: -1, viaja: -1, farol: 0 });
  });
});
