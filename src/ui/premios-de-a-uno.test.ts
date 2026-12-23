import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";
import { isSecretSanta } from "../modos/amigo";
import { isTurnOrder } from "../modos/turnos";
import { laListaDeLaPantallaEs } from "../sorteo-clave";
import { losPremiosVanDeAUno, puedenIrDeAUno } from "./premios-de-a-uno";

/**
 * La regla de los premios de a uno (`premios-de-a-uno.ts`), una sola para el sorteo y para la vitrina de juegos. El sorteo
 * tiene que decidir exactamente lo mismo que antes de tenerla, en todos los casos, y la vitrina, lo mismo que el sorteo.
 */

// Acá, sin todos en un juego (`como-salen.ts`), que tiene su propia prueba: con eso apagado nada cambia.
vi.mock("./como-salen", () => ({ salenJuntos: () => false }));
const modo = vi.hoisted(() => ({ ensayo: false, stand: false }));
vi.mock("../ensayo-modo", () => ({ enEnsayo: () => modo.ensayo, enStand: () => modo.stand }));

afterEach(() => {
  modo.ensayo = false;
  modo.stand = false;
  laListaDeLaPantallaEs(() => null);
});

/** La cuenta que hacía `sortear` en draw.ts antes de usar la función, copiada tal cual, con el orden y el Amigo secreto del sello. */
function comoDecidiaElSorteo(personas: number, premios: number, premio: string, deCampana: boolean): boolean {
  const orden = isTurnOrder(personas, premios, premio);
  const amigo = isSecretSanta(personas, premios, premio);
  return premios > 1 && !orden && !amigo && !modo.ensayo && !modo.stand && !deCampana;
}

/** La que hacía la vitrina (`ficha.ts`) antes: sin mirar el Amigo secreto. */
function comoDecidiaLaVitrina(premios: number, turnos: boolean, deCampana: boolean): boolean {
  return premios > 1 && !turnos && !modo.ensayo && !modo.stand && !deCampana;
}

const PERSONAS = [1, 2, 3, 5, 18];
const PREMIOS = [0, 1, 2, 3, 5, 18];
const ESCRITOS = [
  "",
  "Termo",
  "Turnos",
  "Turnos de exposición",
  "Amigo secreto",
  "amigo secreto del curso",
  "Secret Santa 2026",
  "Secret Santas",
  "1.er premio: Bici, 2.º premio: Termo, 3.er premio: Libro",
];
const SI_Y_NO = [false, true];

/** Recorre todos los casos: cada lista, cada cantidad de premios, cada premio escrito, el ensayo, el stand y la campaña. */
function cadaCaso(f: (c: { personas: number; premios: number; premio: string; deCampana: boolean; donde: string }) => void): number {
  let casos = 0;
  for (const personas of PERSONAS)
    for (const premios of PREMIOS)
      for (const premio of ESCRITOS)
        for (const ensayo of SI_Y_NO)
          for (const stand of SI_Y_NO)
            for (const deCampana of SI_Y_NO) {
              modo.ensayo = ensayo;
              modo.stand = stand;
              casos++;
              const donde = JSON.stringify({ personas, premios, premio, ensayo, stand, deCampana });
              f({ personas, premios, premio, deCampana, donde });
            }
  return casos;
}

describe("los premios de a uno, una sola regla", () => {
  it("el sorteo decide exactamente lo mismo que antes, en todos los casos", () => {
    let deAUno = 0;
    const casos = cadaCaso(({ personas, premios, premio, deCampana, donde }) => {
      // Como la llama `sortear`: el orden de turnos sale del sello con la misma cuenta de siempre.
      const turnos = isTurnOrder(personas, premios, premio);
      const ahora = losPremiosVanDeAUno({ personas, premios, premio, turnos, deCampana });
      expect(ahora, donde).toBe(comoDecidiaElSorteo(personas, premios, premio, deCampana));
      if (ahora) deAUno++;
    });
    // Los casos recorridos dicen las dos cosas: hay de a uno y de todos juntos.
    expect(casos).toBe(PERSONAS.length * PREMIOS.length * ESCRITOS.length * 8);
    expect(deAUno).toBeGreaterThan(0);
    expect(deAUno).toBeLessThan(casos);
  });

  it("la vitrina decide lo mismo que antes salvo con un Amigo secreto, que ahora no va de a uno, como en el sorteo", () => {
    let amigos = 0;
    cadaCaso(({ personas, premios, premio, deCampana, donde }) => {
      for (const turnos of SI_Y_NO) {
        const ahora = losPremiosVanDeAUno({ personas, premios, premio, turnos, deCampana });
        const amigo = isSecretSanta(personas, premios, premio);
        if (amigo && comoDecidiaLaVitrina(premios, turnos, deCampana)) amigos++;
        expect(ahora, `${donde} turnos ${turnos}`).toBe(amigo ? false : comoDecidiaLaVitrina(premios, turnos, deCampana));
      }
    });
    // Hubo casos de Amigo secreto en que la vitrina de antes prometía premios de a uno.
    expect(amigos).toBeGreaterThan(0);
  });

  it("un Amigo secreto, el ensayo, el stand, una campaña o un orden de turnos muestran todo junto; un sorteo de tres premios, de a uno", () => {
    const base = { personas: 3, premios: 3, premio: "Termo", turnos: false, deCampana: false };
    expect(losPremiosVanDeAUno(base)).toBe(true);
    expect(losPremiosVanDeAUno({ ...base, premio: "Amigo secreto" })).toBe(false);
    expect(losPremiosVanDeAUno({ ...base, premios: 2, premio: "Amigo secreto" })).toBe(true);
    expect(losPremiosVanDeAUno({ ...base, turnos: true })).toBe(false);
    expect(losPremiosVanDeAUno({ ...base, deCampana: true })).toBe(false);
    expect(losPremiosVanDeAUno({ ...base, premios: 1 })).toBe(false);
    modo.ensayo = true;
    expect(losPremiosVanDeAUno(base)).toBe(false);
    modo.ensayo = false;
    modo.stand = true;
    expect(losPremiosVanDeAUno(base)).toBe(false);
  });

  it("la tanda de un evento de la v3 nunca es un orden de turnos ni un Amigo secreto: sus premios también pueden ir de a uno", () => {
    const todos = { personas: 3, premios: 3, premio: "Amigo secreto", turnos: false, deCampana: false }, turnos = { ...todos, premio: "Turnos", turnos: true };
    for (const s of [todos, turnos]) expect([puedenIrDeAUno(s), losPremiosVanDeAUno(s)]).toEqual([false, false]);
    laListaDeLaPantallaEs(() => ({ v3: { evento: "ab", tanda: 1 } }));
    for (const s of [todos, turnos]) expect([puedenIrDeAUno(s), losPremiosVanDeAUno(s)]).toEqual([true, true]);
  });

  it("el sorteo y la vitrina la usan, cada uno con lo suyo: el sello en draw.ts y lo que se sellaría en ficha.ts", () => {
    const draw = readFileSync(new URL("./draw.ts", import.meta.url), "utf8");
    const ficha = readFileSync(new URL("./ficha.ts", import.meta.url), "utf8");
    // En `sortear`, con lo sellado: la lista, los ganadores sellados, el premio sellado, el orden y la campaña de siempre.
    expect(draw).toContain("const orden = isTurnOrder(names.length, nWinners, sello.prize);");
    expect(draw).toContain("const deCampana = sorteoDeCampana(raffleId, listHash);");
    expect(draw).toContain(
      "const deAUnoPorElSello = losPremiosVanDeAUno({ personas: names.length, premios: nWinners, premio: sello.prize, turnos: orden, deCampana });",
    );
    // Ninguno de los dos guarda una cuenta propia.
    expect(draw).not.toMatch(/nWinners > 1 && !orden/);
    expect(ficha).toContain("losPremiosVanDeAUno({");
    expect(ficha).not.toMatch(/premios > 1 && !turnos/);
  });
});
