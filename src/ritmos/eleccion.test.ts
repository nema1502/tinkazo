// @vitest-environment jsdom
import { afterEach, beforeAll, describe, expect, it } from "vitest";
import { trazaDelShow } from "../music-traza";
import { avisarJuego, hayCandidatas, perfilDeMusica, registrarMusica } from "../sonidos/carrera-eleccion";
import { pedirRitmo, perfilDelRitmo, prepararRitmo, ritmoDeLaDireccion, ritmoElegido } from "./eleccion";
import { ELEGIDOS, NO_VAN, RITMOS } from "./elegidos";
import { PERFILES } from "./perfiles";

/** Qué ritmo suena en cada juego: ninguno, hasta que alguien lo escuche y lo elija. */
afterEach(() => {
  pedirRitmo(null);
  avisarJuego(null);
});

describe("sin elegir nada", () => {
  it("los ocho están apagados en todos los juegos, y no se baja ninguno", () => {
    expect(RITMOS).toHaveLength(8);
    for (const e of Object.values(ELEGIDOS)) expect(e).toBe("hoy");
    for (const juego of [...Object.keys(ELEGIDOS), "chovena", "salar", "teleferico", null]) {
      expect(prepararRitmo(juego), String(juego)).toBeNull();
      avisarJuego(juego);
      expect(hayCandidatas()).toBe(false);
      if (juego !== "salar") expect(perfilDeMusica(), String(juego)).toBeNull();
    }
  });

  it("la dirección solo entiende los ocho nombres", () => {
    expect(ritmoDeLaDireccion("?demo=race&ritmo=caporal")).toBe("caporal");
    expect(ritmoDeLaDireccion("?ritmo=reggaeton")).toBeNull();
    expect(ritmoDeLaDireccion("?ritmo=")).toBeNull();
    expect(ritmoDeLaDireccion("")).toBeNull();
  });
});

describe("con un ritmo", () => {
  beforeAll(async () => {
    pedirRitmo("saya");
    await prepararRitmo("race");
  });

  it("el de la dirección suena en cualquier juego, también en una edición con su música, y nunca en la chovena", () => {
    pedirRitmo("saya");
    registrarMusica("salar", PERFILES.cueca);
    for (const juego of ["race", "wheel", "bolillas", "salar"]) {
      avisarJuego(juego);
      expect(perfilDeMusica(), juego).toBe(PERFILES.saya);
      // La mezcla lleva techo, como con las candidatas de la carrera: suena igual de fuerte.
      expect(hayCandidatas(), juego).toBe(true);
    }
    avisarJuego("chovena");
    expect(perfilDeMusica()).toBeNull();
    expect(hayCandidatas()).toBe(false);
    pedirRitmo(null);
    avisarJuego("salar");
    expect(perfilDeMusica()).toBe(PERFILES.cueca);
  });

  it("uno elegido suena en su juego, salvo que alguien haya dicho que no va", () => {
    const elegidos = { race: "caporal", chovena: "saya" } as const;
    expect(ritmoElegido("race", elegidos)).toBe("caporal");
    expect(ritmoElegido("race", elegidos, ["caporal"])).toBeNull();
    expect(ritmoElegido("wheel", elegidos)).toBeNull();
    expect(ritmoElegido("chovena", elegidos)).toBeNull();
    expect(NO_VAN).toEqual([]);
    expect(perfilDelRitmo("caporal")).toBe(PERFILES.caporal);
    expect(perfilDelRitmo(null)).toBeNull();
  });
});

describe("en un juego de punta a punta", () => {
  const con = (r: (typeof RITMOS)[number] | null): ReturnType<typeof trazaDelShow> =>
    trazaDelShow("race", 0x1234, undefined, async () => {
      const m = await import("./eleccion");
      m.pedirRitmo(r);
      await m.prepararRitmo("race");
      if (r) expect(m.perfilDelRitmo(r)).not.toBeNull();
    });
  /** Las veces que la banda entera se corta. */
  const callan = (e: string[]): number => e.filter((x) => /linearRampToValueAtTime\(?0[,) ]|linearRampToValueAtTime 0 /.test(x)).length;

  it.each(["caporal", "morenada"] as const)("%s calla y remata en los mismos momentos que la música de siempre", async (r) => {
    const suya = await con(r), siempre = await con(null);
    expect(suya.notas).toBeGreaterThan(100);
    expect(suya.eventos).not.toEqual(siempre.eventos);
    expect(callan(suya.eventos)).toBe(callan(siempre.eventos));
    // El último tramo sin armar nada, el silencio antes de quien gana, termina en el mismo cuadro.
    const vuelve = (t: typeof suya): number => {
      const m = t.porTick.map((p) => p.desde === p.hasta);
      let mejor = [0, 0], desde = 0;
      m.forEach((x, i) => { if (!x) desde = i + 1; else if (i + 1 - desde > (mejor[1] as number) - (mejor[0] as number)) mejor = [desde, i + 1]; });
      return mejor[1] as number;
    };
    expect(vuelve(suya)).toBe(vuelve(siempre));
  });
});
