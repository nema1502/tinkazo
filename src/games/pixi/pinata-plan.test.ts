import { describe, expect, it } from "vitest";
import { AL_FRENTE, AL_FRENTE_PARADA, ASOMADO, antesDelCartel, calendarioDePalos, conSuNombre, correnAlMedio, cuantasFaltan, horasDeLaPalabra, horasDelFinal, palosDeBase, PASE, conElPalo, planPalos, quienPega, quienesCaen, turnoDelAsomo, turnosDePegar, type TurnosDePegar } from "./pinata-plan";
import { writeStory } from "../drama";
import { TIEMPOS, momentoDe, terminaDe } from "./salida";

const sueltan = (ps: ReturnType<typeof planPalos>): number[] => ps.filter((p) => !p.miss).map((p) => p.take);
const fallos = (ps: ReturnType<typeof planPalos>): number => ps.filter((p) => p.miss).length;

describe("el dulce que casi sale", () => {
  it("se asoma cuando ya nadie está atajando, y se esconde antes de que la piñata se abra", () => {
    for (const n of [2, 3, 5, 12, 24, 60]) {
      const { palos, fin } = calendarioDePalos(Array.from({ length: n - 2 }, (_, i) => i), palosDeBase(n, n - 2, 1), false, 3), ultimo = palos.at(-1)!.at, { asomo, rotura } = horasDelFinal(ultimo, fin, "susto");
      const lleno = Math.max(...palos.filter((p) => !p.miss).map((p) => p.at), 0) + 0.7 + TIEMPOS.sigue;
      expect(asomo, `${n}`).toBeGreaterThan(lleno);
      expect(asomo + ASOMADO, `${n}`).toBeLessThanOrEqual(rotura);
      expect(rotura - fin, `${n}`).toBeLessThanOrEqual(2);
    }
  });
  it("a esa persona le toca como a cualquiera, y se ve que se salva antes de que la piñata se abra", () => {
    const { asomo, rotura } = horasDelFinal(20, 20.75, "susto"), s = turnoDelAsomo(4, asomo), hace = (t: number) => momentoDe(t - s.at, s);
    expect(s).toMatchObject({ quien: 4, casi: true });
    expect(hace(asomo - 0.01).luz).toBe(0);
    expect(hace(asomo + ASOMADO / 2)).toMatchObject({ luz: 1, farol: 0 });
    // El alivio, entero.
    expect(s.at + s.llega).toBeLessThan(asomo + ASOMADO);
    expect(rotura).toBeGreaterThanOrEqual(s.at + terminaDe(s));
  });
  it("si el último palo cambió de manos, el asomo espera a que se vea el pase, y la piñata a que se vea el asomo", () => {
    const { asomo, rotura } = horasDelFinal(20, 21.73, "susto", true), s = turnoDelAsomo(4, asomo);
    expect(asomo).toBeGreaterThanOrEqual(20 + PASE.arrima);
    expect(rotura).toBeGreaterThanOrEqual(s.at + terminaDe(s));
    expect(horasDelFinal(20, 21.73, "tapada", true).rotura).toBeCloseTo(22.33);
  });
  it("en los demás arcos la rotura no se mueve", () => {
    expect(horasDelFinal(10, 11, "duelo").rotura).toBeCloseTo(12.2);
    for (const arco of ["remontada", "tapada"]) expect(horasDelFinal(10, 11, arco).rotura).toBeCloseTo(11.6);
  });
});

describe("planPalos: palos que sueltan y fallos", () => {
  it("reparte todos los caramelos que caen, sin perder ninguno", () => {
    for (const caen of [0, 1, 2, 3, 5, 8, 12, 40, 150, 198]) {
      for (const base of [5, 6, 7, 8, 9]) {
        for (const rem of [false, true]) {
          const total = sueltan(planPalos(caen, base, rem)).reduce((a, b) => a + b, 0);
          expect(total).toBe(caen);
        }
      }
    }
  });

  it("nunca hay un palo vacío que no sea un fallo: cada palo que suelta tiene a alguien", () => {
    for (const caen of [1, 2, 3, 4, 5, 6, 7, 10, 60, 199]) {
      for (const base of [5, 9]) {
        for (const p of planPalos(caen, base, false)) {
          if (!p.miss) expect(p.take).toBeGreaterThanOrEqual(1);
        }
      }
    }
  });

  it("con poca gente hay un fallo antes de cada palo que suelta (y no palos al aire)", () => {
    for (const caen of [1, 2, 3, 4]) {
      const ps = planPalos(caen, 5, false);
      expect(sueltan(ps).length).toBe(caen);
      expect(fallos(ps)).toBe(caen);
    }
  });

  it("con dos personas (ningún caramelo que soltar) hay dos fallos y ningún palo que suelte", () => {
    const ps = planPalos(0, 5, false);
    expect(ps.length).toBe(2);
    expect(ps.every((p) => p.miss)).toBe(true);
  });

  it("con mucha gente, los primeros palos sueltan más que los últimos y son los de base", () => {
    const ps = planPalos(199, 9, false);
    const golpes = sueltan(ps);
    expect(golpes.length).toBe(9);
    // El último, que es el que más se mira, suelta uno o dos: el redondeo se lo quedan los primeros.
    for (const caen of [20, 38, 58, 100, 199]) expect(sueltan(planPalos(caen, 9, false)).at(-1), `${caen}`).toBeLessThanOrEqual(2);
    expect(golpes[0] as number).toBeGreaterThan(golpes[8] as number);
    expect(fallos(ps)).toBe(0);
  });

  it("la remontada mete dos fallos antes del penúltimo palo", () => {
    const sin = planPalos(40, 7, false);
    const con = planPalos(40, 7, true);
    expect(fallos(con)).toBe(fallos(sin) + 2);
    expect(sueltan(con)).toEqual(sueltan(sin));
  });

  it("los tiempos entre palos quedan dentro de lo que la sala puede seguir", () => {
    for (const p of planPalos(199, 9, true)) {
      expect(p.wait).toBeGreaterThanOrEqual(0.75);
      expect(p.wait).toBeLessThanOrEqual(1.9);
    }
  });
});

describe("la palabra de la sala de la piñata: «¡DALE, DALE, DALE!» en dos momentos fijos", () => {
  const COLGADA = 3;
  const casos = (): { caen: number; base: number; rem: boolean }[] => {
    const out: { caen: number; base: number; rem: boolean }[] = [];
    for (const caen of [0, 1, 2, 3, 4, 6, 10, 16, 40, 198]) for (const base of [5, 7, 9]) for (const rem of [false, true]) out.push({ caen, base, rem });
    return out;
  };

  it("la primera, con el primer palo: 0,6 s antes, para que la sala la lea sola y ya la grite cuando pega", () => {
    for (const c of casos()) {
      const { palos } = calendarioDePalos(Array.from({ length: c.caen }, (_, i) => i), c.base, c.rem, COLGADA);
      const horas = horasDeLaPalabra(palos);
      expect(horas[0]).toBeCloseTo(COLGADA - 0.1, 9);
    }
  });

  it("la segunda, al entrar al último tramo (el palo después del antepenúltimo golpe), nunca antes de cada palo", () => {
    for (const c of casos()) {
      const { palos } = calendarioDePalos(Array.from({ length: c.caen }, (_, i) => i), c.base, c.rem, COLGADA);
      const horas = horasDeLaPalabra(palos);
      const golpes = palos.map((p, i) => ({ p, i })).filter((x) => !x.p.miss);
      // Dos como mucho, y bien separadas: la primera ya se fue cuando sale la segunda.
      expect(horas.length).toBeLessThanOrEqual(2);
      if (golpes.length < 3) {
        expect(horas.length, JSON.stringify(c)).toBe(1);
        continue;
      }
      const ante = golpes[golpes.length - 3]!.i;
      expect(horas[1], JSON.stringify(c)).toBeCloseTo(palos[ante + 1]!.at - 0.3, 9);
      expect(horas[1]! - horas[0]!).toBeGreaterThanOrEqual(1.4);
      // Antes de la rotura: después del último palo todavía falta la piñata que se rompe.
      expect(horas[1]!).toBeLessThan(palos.at(-1)!.at);
    }
  });

  it("sin palos no hay palabra", () => {
    expect(horasDeLaPalabra([])).toEqual([]);
  });
});

/** Un azar sembrado (mulberry32), que cuenta cuántas veces se lo pidió. */
function azar(semilla: number): { rng: () => number; pedidos: () => number } {
  let a = semilla >>> 0, pedidos = 0;
  return {
    pedidos: () => pedidos,
    rng: () => {
      pedidos++;
      a = (a + 0x6d2b79f5) >>> 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    },
  };
}

describe("quiénes atajan su dulce con los palos y quiénes quedan para el final", () => {
  /** El orden de antes, escrito como estaba en el juego: con un solo premio no cambia ni un pedido de azar. */
  const comoAntes = (n: number, gana: number, rival: number, rng: () => number): { caen: number[]; ultima: number } => {
    const ultima = n >= 2 ? (rival === gana ? (gana + 1) % n : rival % n) : gana;
    const rest = Array.from({ length: n }, (_, i) => i).filter((i) => i !== gana && i !== ultima);
    for (let i = rest.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      [rest[i], rest[j]] = [rest[j] as number, rest[i] as number];
    }
    return { caen: rest.reverse(), ultima };
  };

  it("con un premio salen en el mismo orden de siempre, con los mismos pedidos de azar", () => {
    for (const n of [1, 2, 3, 12, 60, 200]) for (let s = 1; s <= 12; s++) {
      const a = azar(s * 7919 + n), b = azar(s * 7919 + n), gana = (s * 31) % n, rival = (s * 17) % n;
      expect(quienesCaen(n, [gana], rival, a.rng)).toEqual(comoAntes(n, gana, rival, b.rng));
      expect(a.pedidos()).toBe(b.pedidos());
      expect(palosDeBase(n, Math.max(0, n - 2), 1)).toBe(Math.min(9, Math.max(5, 5 + Math.floor(n / 6))));
    }
  });

  it("con varios, nadie que se lleva una estrella ataja un dulce antes, y queda una persona más que las estrellas", () => {
    for (const n of [3, 5, 12, 60, 200]) for (const k of [2, 3, 5, 10, 40]) {
      if (k > n) continue;
      const premiados = Array.from({ length: k }, (_, i) => (i * 7 + 2) % n).filter((x, i, xs) => xs.indexOf(x) === i);
      const { caen, ultima } = quienesCaen(n, premiados, premiados[0] as number, azar(n + k).rng);
      for (const i of premiados) expect(caen).not.toContain(i);
      expect(caen).not.toContain(ultima);
      if (premiados.length < n) {
        expect(premiados).not.toContain(ultima);
        expect(caen.length).toBe(n - premiados.length - 1);
      } else expect(ultima).toBe(premiados[0]);
    }
  });

  it("nunca dura más que con una sola estrella, sean cuantas sean", () => {
    const fin = (n: number, k: number, rem: boolean): number => {
      const { caen } = quienesCaen(n, Array.from({ length: k }, (_, i) => i), 0, azar(1).rng);
      return calendarioDePalos(caen, palosDeBase(n, caen.length, k), rem, 3).fin;
    };
    for (let n = 3; n <= 200; n++) for (const rem of [false, true]) {
      const uno = fin(n, 1, rem);
      for (let k = 2; k <= Math.min(60, n); k++) expect(fin(n, k, rem), `${n} personas, ${k} estrellas`).toBeLessThanOrEqual(uno + 1e-9);
    }
  });
});

describe("la cuenta de cuántas personas faltan", () => {
  it("baja también con cada estrella que llega, y termina en una", () => {
    // Quedan cuatro personas y hay tres estrellas: dicen lo mismo la cuenta y las marcas de abajo.
    expect([0, 1, 2, 3].map((llegaron) => cuantasFaltan(4, llegaron))).toEqual([4, 3, 2, 1]);
    expect(cuantasFaltan(0, 0)).toBe(1);
    expect(cuantasFaltan(2, 5)).toBe(1);
  });
});

describe("con la piñata abierta, quien ya es de oro lleva su nombre", () => {
  it.each([4, 5, 8, 12, 24])("con %i premios, en cada momento hasta el cartel", (K) => {
    const premiados = Array.from({ length: K }, (_, j) => 30 - j), faltan = [...premiados, 2], cartel = 35, llega = antesDelCartel(K, 60).map((s) => cartel - s);
    for (let t = cartel - 4.4; t <= cartel; t += 0.05) {
      const van = conSuNombre(faltan, premiados, llega, t), oro = premiados.filter((_, j) => t >= (llega[j] as number));
      expect(van.filter((x) => x.deOro).map((x) => x.quien).sort()).toEqual([...oro].sort());
      // Mientras entren, todas las del frente: ninguna se distingue por no tenerlo.
      if (faltan.length <= AL_FRENTE) expect(van).toHaveLength(faltan.length);
      // Con la pantalla parada no entran todas, y quien ya es de oro lo lleva igual.
      const parada = conSuNombre(faltan, premiados, llega, t, AL_FRENTE_PARADA);
      expect(parada.map((x) => x.quien).sort()).toEqual([...oro].sort());
    }
  });
});

describe("cuándo llega la estrella de cada premio", () => {
  it("una, con el cartel. Dos o tres, de la última a la primera", () => {
    expect(antesDelCartel(1, 12)).toEqual([0]);
    expect(antesDelCartel(2, 12)).toEqual([0, 0.4]);
    expect(antesDelCartel(3, 12)).toEqual([0, 0.4, 0.8]);
  });

  it("de cuatro a diez, una ola pareja en el último segundo", () => {
    for (let k = 4; k <= 10; k++) {
      const h = antesDelCartel(k, 60);
      expect(h[0]).toBe(0);
      expect(h[k - 1]).toBe(1);
      h.slice(1).forEach((x, i) => expect(x - (h[i] as number)).toBeCloseTo(1 / (k - 1), 9));
    }
  });

  it("más de diez, o más de la mitad de la gente: las tres primeras y el resto junto, un poco antes", () => {
    expect(antesDelCartel(12, 60)).toEqual([0, 0.4, 0.8, ...Array(9).fill(1.2)]);
    expect(antesDelCartel(5, 8)).toEqual([0, 0.4, 0.8, 1.2, 1.2]);
  });

  it("al medio corren las últimas, en el orden de la lista. Si son más de once, las tres primeras y la del último dulce", () => {
    for (const parada of [false, true]) {
      expect(correnAlMedio([7], 2, parada)).toEqual([2, 7]);
      expect(correnAlMedio([9, 4, 1], 6, parada)).toEqual([1, 4, 6, 9]);
      expect(correnAlMedio(Array.from({ length: 12 }, (_, i) => 20 - i), 3, parada)).toEqual([3, 18, 19, 20]);
    }
    expect(correnAlMedio([5, 4, 3, 2, 1], 6, false)).toEqual([1, 2, 3, 4, 5, 6]);
    // En un celular no entran tantas una al lado de la otra: cada quien en su grada.
    expect(correnAlMedio([5, 4, 3, 2, 1], 6, true)).toEqual([]);
  });
});

describe("quien pega", () => {
  const NOMBRES = ["Ana", "Beto", "Nora", "Luz", "Sol", "Mar", "Iris", "Hugo", "Rosa", "Tito", "Elsa", "Omar", "Raúl", "Vera", "Inés", "Teo", "Sara", "Iván", "Rita", "Alma"];
  interface Ronda { n: number; ganan: number[]; ultima: number; caen: number[]; turnos: TurnosDePegar }
  /** Una ronda como la arma el juego: `premios` personas que ganan, sorteadas, y el orden de los dulces que sale de la semilla. */
  const ronda = (n: number, premios: number, semilla: number, orden = (caen: number[], _nombres: string[]): number[] => caen): Ronda => {
    const { rng } = azar(semilla), nombres = Array.from({ length: n }, (_, i) => NOMBRES[i] ?? `Persona ${i}`), todas = nombres.map((_, i) => i), ganan: number[] = [];
    while (ganan.length < premios) ganan.push(...todas.splice(Math.floor(rng() * todas.length), 1));
    const historia = writeStory(rng, n, ganan[0] as number), { caen, ultima } = quienesCaen(n, ganan, historia.rival, rng), van = orden(caen, nombres);
    return { n, ganan, ultima, caen: van, turnos: turnosDePegar(n, nombres, calendarioDePalos(van, palosDeBase(n, van.length, premios), historia.arc === "remontada", 3)) };
  };
  /** Antes de cada palo, y antes del que la abre: quiénes faltan y quién pega. */
  const momentos = ({ n, turnos }: Ronda): { faltan: number[]; pega: number }[] => {
    let faltan = Array.from({ length: n }, (_, i) => i);
    const out = turnos.palos.map((p) => {
      const antes = faltan;
      faltan = faltan.filter((i) => !p.drop.includes(i));
      return { faltan: antes, pega: p.pega };
    });
    return [...out, { faltan, pega: turnos.abre }];
  };
  /** Cuántas veces gana quien pega contra las que ganaría cualquiera de las que faltan, juntando todos los palos en que faltan `desde` o menos. */
  const deMas = (n: number, premios: number, desde: number, orden?: (caen: number[], nombres: string[]) => number[], quien?: number): { veces: number; razon: number } => {
    let gano = 0, azarPuro = 0, veces = 0;
    for (let s = 1; s <= 3000; s++) {
      const r = ronda(n, premios, s * 7919 + n, orden);
      for (const { faltan, pega } of momentos(r)) {
        const uno = quien ?? pega;
        if (faltan.length > desde || !faltan.includes(uno)) continue;
        veces++;
        azarPuro += premios / faltan.length;
        if (r.ganan.includes(uno)) gano++;
      }
    }
    return { veces, razon: gano / azarPuro };
  };

  it.each([[5, 1], [12, 1], [20, 1], [40, 1], [12, 3]])("con %i personas y %i premios, antes de cada palo gana tan seguido como cualquiera de las que faltan", (n, premios) => {
    for (const desde of [n, Math.ceil(n / 2), premios + 2, premios + 1]) {
      const { veces, razon } = deMas(n, premios, desde);
      expect(veces, `${desde}`).toBeGreaterThan(2000);
      expect(Math.abs(razon - 1), `faltan ${desde} o menos: ${razon.toFixed(3)}`).toBeLessThan(0.08);
    }
  });

  it("la cuenta sirve: con quien pega siempre último, como era, casi nunca gana y se nota", () => {
    // Pegaba siempre la misma persona, y su dulce caía con el último palo.
    const primera = quienPega(Array.from({ length: 12 }, (_, i) => i), NOMBRES.slice(0, 12)), alFinal = (caen: number[]): number[] => [...caen.filter((i) => i !== primera), ...caen.filter((i) => i === primera)];
    expect(deMas(12, 1, 3, alFinal, primera).razon).toBeLessThan(0.5);
  });

  it("nadie pega después de que le cae su dulce, y quien la abre todavía sigue en juego", () => {
    let pases = 0;
    for (const [n, k] of [[2, 1], [3, 1], [5, 2], [12, 1], [18, 3], [60, 1], [200, 12]] as const) for (let s = 1; s <= 60; s++) {
      const r = ronda(n, k, s * 104729);
      pases += r.turnos.pases.length;
      for (const { faltan, pega } of momentos(r)) expect(faltan, `${n} personas, ronda ${s}`).toContain(pega);
      expect([...r.ganan, r.ultima]).toContain(r.turnos.abre);
    }
    expect(pases).toBeGreaterThan(100);
  });

  it("a quién le pasa el palo sale solo de quiénes faltan y de sus nombres", () => {
    for (let s = 1; s <= 200; s++) {
      const r = ronda(12, 1, s * 31337), nombres = NOMBRES.slice(0, 12);
      for (const [j, { faltan, pega }] of momentos(r).entries()) if (j === 0 || !momentos(r)[j - 1]?.faltan.includes(pega) || momentos(r)[j - 1]?.pega !== pega) expect(pega).toBe(quienPega(faltan, nombres));
    }
    expect(quienPega([3], NOMBRES)).toBe(3);
    // Y no siempre a la misma de la fila: ni la primera, ni la última.
    expect(new Set(Array.from({ length: 12 }, (_, i) => quienPega(Array.from({ length: 12 }, (_, j) => j).filter((j) => j !== i), NOMBRES))).size).toBeGreaterThan(3);
  });

  it("después de un pase el palo que sigue espera a que se vea entero, y sin pases no cambia ni una hora", () => {
    let conPase = 0, demora = 0, peor = 0;
    for (let s = 1; s <= 300; s++) for (const n of [5, 12, 40]) {
      const r = ronda(n, 1, s * 7907 + n), { turnos: t } = r, de = calendarioDePalos(r.caen, palosDeBase(n, r.caen.length, 1), t.palos.length > planPalos(r.caen.length, palosDeBase(n, r.caen.length, 1), false).length, 3);
      for (const p of t.pases) {
        const sigue = t.palos.find((x) => x.at > p.at)?.at ?? t.fin;
        conPase++;
        expect(sigue - p.at).toBeGreaterThanOrEqual(PASE.espera - 1e-9);
        expect(conElPalo(t.palos[0]!.pega, t.pases, p.at + PASE.da - 0.01)).toBe(p.de);
        expect(conElPalo(t.palos[0]!.pega, t.pases, p.at + PASE.da)).toBe(p.a);
      }
      if (!t.pases.length) expect(t.palos.map((p) => p.at)).toEqual(de.palos.map((p) => p.at));
      demora += (t.fin - de.fin) / 900;
      peor = Math.max(peor, t.fin - de.fin);
    }
    expect(conPase).toBeGreaterThan(300);
    // Lo que se suma es poco: el selector promete una duración, y la cuenta de `pinata-duracion.ts` no mira los pases.
    expect(demora, `${demora.toFixed(2)} s`).toBeLessThan(1.5);
    expect(peor, `${peor.toFixed(2)} s`).toBeLessThan(6);
  });
});

describe("con poca gente, cada palo suelta lo que se alcanza a leer", () => {
  it("hasta dieciocho personas, dos dulces como mucho: en un celular parado entran dos nombres grandes", () => {
    for (let n = 3; n <= 18; n++) for (const k of [1, 2, 3]) {
      if (n - k - 1 < 1) continue;
      const caen = n - k - 1, soltaron = sueltan(planPalos(caen, palosDeBase(n, caen, k), false));
      expect(Math.max(...soltaron), `${n} personas, ${k} premios`).toBeLessThanOrEqual(2);
      // Y al final de a uno, si alcanza.
      expect([...soltaron].sort((a, b) => b - a)).toEqual(soltaron);
    }
  });
});
