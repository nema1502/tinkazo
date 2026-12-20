import { describe, expect, it } from "vitest";
import { CASI_S as CASI_DE_LA_ESPERA } from "../../pasos";
import {
  BOLIVIA,
  CASI_S,
  HECHAS,
  LATINOAMERICA,
  LLEGADA_DE_SIEMPRE,
  POSTAL_S,
  SANTA_CRUZ,
  alternar,
  arriboDe,
  conParabasAlAbrir,
  lazoDe,
  mezclar,
  postalEn,
  repartir,
  rotar,
  segundosEnLaPostal,
  type EscenaId,
} from "./ruta";

/**
 * La ruta del viaje (#626): qué postal se ve en cada segundo de la espera y adónde llega en Ya casi. Es pura: sale de la
 * ronda sellada, del juego que se juega y de los segundos que faltan, así la sala y cada celular muestran la misma
 * postal sin hablar entre ellos.
 */

const R0 = 25_000_000;
const lado = (x: EscenaId): "S" | "O" => ((SANTA_CRUZ as readonly string[]).includes(x) ? "S" : "O");
const region = (x: EscenaId): "S" | "B" | "L" =>
  (SANTA_CRUZ as readonly string[]).includes(x) ? "S" : (BOLIVIA as readonly string[]).includes(x) ? "B" : "L";
/** Todas las escenas que algún día existen: para probar la ruta con escenas de sobra. */
const TODAS: EscenaId[] = [...SANTA_CRUZ, ...BOLIVIA, ...LATINOAMERICA];
const JUEGOS = ["race", "toborochi", "trompo", "pinata", "wheel", "sapo", "guajojo"] as const;
/** La última postal antes de Ya casi. */
const ultima = (lazo: readonly EscenaId[]): EscenaId | undefined => lazo[lazo.length - 1];

describe("el tiempo", () => {
  it("Ya casi es el mismo de la espera", () => {
    expect(CASI_S).toBe(CASI_DE_LA_ESPERA);
    expect(POSTAL_S).toBe(8);
  });
});

describe("las piezas", () => {
  it("mezclar da siempre lo mismo y un entero sin signo de 32 bits", () => {
    expect(mezclar(R0)).toBe(mezclar(R0));
    for (const r of [0, 1, R0, 2 ** 31, 2 ** 32 - 1]) {
      const h = mezclar(r);
      expect(Number.isInteger(h)).toBe(true);
      expect(h).toBeGreaterThanOrEqual(0);
      expect(h).toBeLessThan(2 ** 32);
    }
    expect(mezclar(R0)).not.toBe(mezclar(R0 + 1));
  });

  it("rotar empieza en ese lugar y con la lista vacía devuelve vacía", () => {
    expect(rotar(["a", "b", "c"], 1)).toEqual(["b", "c", "a"]);
    expect(rotar(["a", "b", "c"], 4)).toEqual(["b", "c", "a"]);
    expect(rotar([], 3)).toEqual([]);
  });

  it("repartir alterna y reparte las sobrantes a lo largo, no al final", () => {
    expect(repartir(["a1", "a2"], ["b1", "b2"])).toEqual(["a1", "b1", "a2", "b2"]);
    const r = repartir(["a1", "a2", "a3", "a4"], ["b1", "b2"]);
    expect(r).toHaveLength(6);
    // Las dos últimas no son las dos sobrantes de la lista larga.
    expect(r.slice(-2).every((x) => x.startsWith("a"))).toBe(false);
  });

  it("alternar empieza por el lado más largo y, si son iguales, decide el bit", () => {
    expect(alternar(["s1"], ["o1", "o2"], 0)).toEqual(["o1", "s1", "o2"]);
    expect(alternar(["s1", "s2"], ["o1", "o2"], 1)).toEqual(["s1", "o1", "s2", "o2"]);
    expect(alternar(["s1", "s2"], ["o1", "o2"], 0)).toEqual(["o1", "s1", "o2", "s2"]);
  });
});

describe("la llegada: el juego que de verdad se juega", () => {
  it("cada juego de la tanda 1 tiene la suya", () => {
    expect(arriboDe("race", HECHAS)).toBe("cordillera");
    expect(arriboDe("toborochi", HECHAS)).toBe("toborochi");
    expect(arriboDe("trompo", HECHAS)).toBe("patio");
    expect(arriboDe("pinata", HECHAS)).toBe("fiesta");
  });

  it("la ruleta, la tómbola, el Amigo secreto, bolillas y un juego con la escena sin hacer van al carretón", () => {
    for (const juego of ["wheel", "tombola", "amigo", "bolillas", "chovena", "quien", "guajojo", "sapo"]) {
      expect(arriboDe(juego, HECHAS)).toBe(LLEGADA_DE_SIEMPRE);
    }
    expect(LLEGADA_DE_SIEMPRE).toBe("carreton");
    // El Guajojó llega a su monte cuando el monte exista.
    expect(arriboDe("guajojo", [...HECHAS, "monte"])).toBe("monte");
  });
});

describe("el lazo del paseo", () => {
  it("con la misma ronda, el mismo juego y las mismas escenas, el mismo lazo y la misma postal", () => {
    for (const juego of JUEGOS) {
      const a = arriboDe(juego, HECHAS);
      for (let r = R0; r < R0 + 50; r++) {
        const sala = lazoDe(r, HECHAS, a);
        const celular = lazoDe(r, [...HECHAS], a);
        expect(celular).toEqual(sala);
        for (const s of [6, 13, 14, 21, 30, 47, 60, 113]) expect(postalEn(s, celular, a)).toBe(postalEn(s, sala, a));
      }
    }
  });

  it("nunca muestra la llegada ni repite una escena", () => {
    for (const hechas of [HECHAS, TODAS]) {
      for (const juego of JUEGOS) {
        const a = arriboDe(juego, hechas);
        for (let r = R0; r < R0 + 1000; r++) {
          const lazo = lazoDe(r, hechas, a);
          expect(lazo).not.toContain(a);
          expect(new Set(lazo).size).toBe(lazo.length);
          for (const x of lazo) expect(hechas).toContain(x);
        }
      }
    }
  });

  it("con escenas de sobra tiene 6: tres de Santa Cruz alternadas con tres de otras, con Bolivia y Latinoamérica", () => {
    for (const juego of JUEGOS) {
      const a = arriboDe(juego, TODAS);
      for (let r = R0; r < R0 + 300; r++) {
        const lazo = lazoDe(r, TODAS, a);
        expect(lazo).toHaveLength(6);
        expect(lazo.filter((x) => lado(x) === "S")).toHaveLength(3);
        lazo.forEach((x, i) => {
          if (i) expect(lado(x)).not.toBe(lado(lazo[i - 1] as EscenaId));
        });
        expect(lazo.some((x) => region(x) === "B")).toBe(true);
        expect(lazo.some((x) => region(x) === "L")).toBe(true);
      }
    }
  });

  it("sin escenas de sobra alterna empezando por el lado más largo", () => {
    // Tanda 1 con la carrera: llega a la cordillera y quedan tres de Santa Cruz y dos de otras.
    for (let r = R0; r < R0 + 200; r++) {
      const lazo = lazoDe(r, HECHAS, "cordillera");
      expect(lazo).toHaveLength(5);
      expect(lazo.map(lado)).toEqual(["S", "O", "S", "O", "S"]);
    }
    // Con la ruleta llega al carretón: quedan dos de Santa Cruz y tres de otras.
    for (let r = R0; r < R0 + 200; r++) {
      const lazo = lazoDe(r, HECHAS, "carreton");
      expect(lazo.map(lado)).toEqual(["O", "S", "O", "S", "O"]);
    }
  });

  it("en 1.000 rondas ninguna escena es la última antes de Ya casi en más de un tercio, ni pasa el doble de lo parejo de su lado", () => {
    for (const hechas of [HECHAS, TODAS]) {
      for (const juego of JUEGOS) {
        const a = arriboDe(juego, hechas);
        const veces = new Map<EscenaId, number>();
        for (let r = R0; r < R0 + 1000; r++) {
          const u = ultima(lazoDe(r, hechas, a));
          if (u) veces.set(u, (veces.get(u) ?? 0) + 1);
        }
        // Con tres candidatas no se puede menos de un tercio: un margen chico para el azar de mil rondas.
        for (const n of veces.values()) expect(n).toBeLessThanOrEqual(1000 / 3 + 20);
        const cierra = { S: 0, O: 0 };
        for (const [x, n] of veces) cierra[lado(x)] += n;
        const candidatas = { S: 0, O: 0 };
        for (const x of hechas) if (x !== a) candidatas[lado(x)] += 1;
        for (const [x, n] of veces) {
          const parejo = cierra[lado(x)] / candidatas[lado(x)];
          expect(n / parejo).toBeLessThanOrEqual(2);
        }
      }
    }
  });

  it("con rondas a 20 de distancia, como sorteos seguidos de un evento, la última se reparte como con rondas lejanas", () => {
    const a = arriboDe("race", HECHAS);
    const cuenta = (rondas: number[]): Map<EscenaId, number> => {
      const m = new Map<EscenaId, number>();
      for (const r of rondas) {
        const u = ultima(lazoDe(r, HECHAS, a));
        if (u) m.set(u, (m.get(u) ?? 0) + 1);
      }
      return m;
    };
    const cerca = cuenta(Array.from({ length: 900 }, (_, i) => R0 + i * 20));
    const lejos = cuenta(Array.from({ length: 900 }, (_, i) => R0 + i * 7919));
    for (const [x, n] of lejos) expect(Math.abs((cerca.get(x) ?? 0) - n)).toBeLessThan(90);
    // Y dos sorteos seguidos no cierran siempre con la misma.
    let iguales = 0;
    for (let i = 0; i < 900; i++) if (ultima(lazoDe(R0 + i * 20, HECHAS, a)) === ultima(lazoDe(R0 + i * 20 + 20, HECHAS, a))) iguales++;
    expect(iguales).toBeLessThan(900 * 0.45);
  });

  it("con una sola escena hecha el paseo es el piso liso", () => {
    expect(lazoDe(R0, ["carreton"], "carreton")).toEqual([]);
    expect(postalEn(40, [], "carreton")).toBeNull();
    expect(postalEn(3, [], "carreton")).toBe("carreton");
  });
});

describe("qué postal toca en cada segundo", () => {
  const a: EscenaId = "cordillera";
  const lazo = lazoDe(R0, HECHAS, a);

  it("Ya casi siempre es la llegada", () => {
    for (const s of [0, 1, 2, 3, 4, 5]) expect(postalEn(s, lazo, a)).toBe(a);
    expect(postalEn(5.5, lazo, a)).not.toBe(a);
  });

  it("cada 8 segundos cambia, y la última antes de Ya casi es la última del lazo", () => {
    expect(postalEn(6, lazo, a)).toBe(lazo[lazo.length - 1]);
    expect(postalEn(13, lazo, a)).toBe(lazo[lazo.length - 1]);
    expect(postalEn(14, lazo, a)).toBe(lazo[lazo.length - 2]);
    // En bucle: el lazo entero y vuelve a empezar.
    const vuelta = CASI_S + POSTAL_S * lazo.length;
    expect(postalEn(vuelta + 6, lazo, a)).toBe(postalEn(6, lazo, a));
  });

  it("al abrir a mitad de una postal se ve la del momento, y con menos de 3 s por delante solo se saltea el cruce de parabas", () => {
    // A 13 s faltan 8 para Ya casi: la postal recién empieza.
    expect(segundosEnLaPostal(13)).toBe(0);
    expect(segundosEnLaPostal(10)).toBe(3);
    expect(conParabasAlAbrir(13)).toBe(true);
    expect(conParabasAlAbrir(8)).toBe(true);
    expect(conParabasAlAbrir(7)).toBe(false);
    expect(conParabasAlAbrir(6)).toBe(false);
    // La postal es la misma se abra cuando se abra.
    expect(postalEn(7, lazo, a)).toBe(postalEn(13, lazo, a));
  });

  it("cambiar de juego cambia la llegada y la saca del lazo", () => {
    const deCarrera = lazoDe(R0, HECHAS, arriboDe("race", HECHAS));
    const deTrompo = lazoDe(R0, HECHAS, arriboDe("trompo", HECHAS));
    expect(deCarrera).toContain("patio");
    expect(deTrompo).not.toContain("patio");
    expect(deTrompo).toContain("cordillera");
    expect(postalEn(3, deTrompo, "patio")).toBe("patio");
  });

  it("desde la tanda 2, cambiar de juego cambia como mucho dos lugares del paseo", () => {
    for (let r = R0; r < R0 + 300; r++) {
      for (const x of JUEGOS) {
        for (const y of JUEGOS) {
          const lx = lazoDe(r, TODAS, arriboDe(x, TODAS));
          const ly = lazoDe(r, TODAS, arriboDe(y, TODAS));
          let distintos = Math.abs(lx.length - ly.length);
          for (let i = 0; i < Math.min(lx.length, ly.length); i++) if (lx[i] !== ly[i]) distintos++;
          expect(distintos).toBeLessThanOrEqual(2);
        }
      }
    }
  });
});
