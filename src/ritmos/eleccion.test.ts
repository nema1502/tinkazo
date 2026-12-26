// @vitest-environment jsdom
import { afterEach, beforeAll, describe, expect, it } from "vitest";
import { trazaDelShow } from "../music-traza";
import { avisarJuego, hayCandidatas, perfilDeMusica, registrarMusica } from "../sonidos/carrera-eleccion";
import { pedirRitmo, perfilDelRitmo, prepararRitmo, ritmoDeLaDireccion, ritmoElegido } from "./eleccion";
import { ELEGIDOS, NO_VAN, RITMOS } from "./elegidos";
import { COMPASES } from "./partitura";
import { PERFILES } from "./perfiles";
import { anotando, renglon } from "./render";
import { TABLAS } from "./tablas";

/**
 * Qué ritmo suena en cada juego. Elegir uno en `ELEGIDOS` o sacar uno con `NO_VAN` no rompe nada de esto: se mira cómo se decide, y no
 * qué se eligió.
 */
afterEach(() => {
  pedirRitmo(null);
  avisarJuego(null);
});

describe("sin elegir nada", () => {
  it("un juego sin ritmo elegido suena como siempre, y no baja ninguno", () => {
    expect(RITMOS).toHaveLength(8);
    for (const juego of [...Object.keys(ELEGIDOS).filter((j) => !ritmoElegido(j)), "chovena", "salar", "teleferico", null]) {
      expect(prepararRitmo(juego), String(juego)).toBeNull();
      avisarJuego(juego);
      expect(hayCandidatas()).toBe(false);
      if (juego !== "salar") expect(perfilDeMusica(), String(juego)).toBeNull();
    }
  });

  it("lo que dice la lista se cumple: cada elegido existe, y el que no va no suena en ninguno", () => {
    for (const [juego, e] of Object.entries(ELEGIDOS)) {
      expect(["hoy", ...RITMOS]).toContain(e);
      expect(ritmoElegido(juego)).toBe(e === "hoy" || NO_VAN.includes(e) ? null : e);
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
    expect(perfilDelRitmo("caporal")).toBe(PERFILES.caporal);
    expect(perfilDelRitmo(null)).toBeNull();
  });
});

/** Lo que toca un ritmo en un juego si la página avisa cada `ms`, con el relator pidiendo tensión a los diez segundos: cada compás con lo suyo. */
async function tocaConAvisosCada(ms: number, r: (typeof RITMOS)[number], tambien: Record<number, (m: typeof import("../music")) => void> = {}): Promise<Map<number, string>> {
  const compas = COMPASES[TABLAS[r].compas].compas, sale = new Map<number, string>();
  const guion = Array.from({ length: 24_000 / ms }, (_, i) => ({ ms, antes: (m: typeof import("../music")): void => {
    if ((i + 1) * ms === 10_000) m.musicCue(0.7);
    tambien[(i + 1) * ms]?.(m);
  } }));
  await trazaDelShow("race", 0x1234, guion, async () => {
    const m = await import("./eleccion");
    m.pedirRitmo(r);
    await m.prepararRitmo("race");
    const suyo = m.perfilDelRitmo(r)!;
    Object.assign(suyo, anotando(suyo, (paso, g) => {
      const c = Math.floor(paso / compas);
      sale.set(c, `${sale.get(c) ?? ""}${paso} ${renglon(g, g.t)}\n`);
    }));
  });
  return sale;
}

describe("la tensión de un ritmo", () => {
  it("va con la hora del audio: con la página lenta entran las mismas capas en el mismo compás", async () => {
    const bien = await tocaConAvisosCada(40, "caporal"), dura = 60 / TABLAS.caporal.pulso * 2;
    for (const ms of [100, 1000]) {
      const lenta = await tocaConAvisosCada(ms, "caporal");
      // Fuera quedan el arranque, que una página lenta se saltea, y los compases que ya estaban armados cuando habló el relator.
      const miro = [...bien.keys()].filter((c) => c * dura > 2 && (c + 1) * dura < 23 && Math.abs(c * dura - 10) > 1.5);
      expect(miro.length).toBeGreaterThan(10);
      for (const c of miro) expect(lenta.get(c), `cada ${ms} ms, compás ${c}`).toBe(bien.get(c));
    }
  });
});

/** Los pulsos, de los tres segundos en adelante, en que un ritmo no toca nada. */
const pulsosCallados = (toca: Map<number, string>, r: (typeof RITMOS)[number]): number[] => {
  const { pulso } = COMPASES[TABLAS[r].compas], uno = 60 / TABLAS[r].pulso;
  const suenan = new Set([...toca.values()].flatMap((c) => c.split("\n").filter(Boolean).map((x) => Math.floor(Number(x.split(" ")[0]) / pulso))));
  return Array.from({ length: Math.floor(22 / uno) }, (_, p) => p).filter((p) => p * uno > 3 && p < Math.max(...suenan) && !suenan.has(p));
};

describe("el corte de una sorpresa", () => {
  it.each(["caporal", "saya", "cueca"] as const)("%s: calla un pulso entero, el mismo en cualquier aparato", async (r) => {
    const uno = 60 / TABLAS[r].pulso, corte = new Set<number>();
    for (const ms of [40, 100, 250, 1000]) {
      const callan = pulsosCallados(await tocaConAvisosCada(ms, r), r);
      expect(callan, `cada ${ms} ms`).toHaveLength(1);
      // El relator habla a los diez segundos: calla en el primer pulso que nadie tiene armado, a un segundo o poco más.
      expect(callan[0]! * uno).toBeGreaterThan(10.9);
      expect(callan[0]! * uno).toBeLessThan(11.1 + uno);
      corte.add(callan[0]!);
    }
    expect(corte.size).toBe(1);
  });

  it("otra sorpresa encima no lo mueve ni lo alarga: termina el que está", async () => {
    const uno = pulsosCallados(await tocaConAvisosCada(40, "saya"), "saya");
    for (const cuando of [10_600, 11_200]) expect(pulsosCallados(await tocaConAvisosCada(40, "saya", { [cuando]: (m) => m.musicCue(0.95) }), "saya"), `a los ${cuando} ms`).toEqual(uno);
  });

  it("si el juego calla la música antes, el corte no queda para después: al volver no calla de nuevo", async () => {
    // Vuelve en el uno, a la hora en que el corte ya iba a estar: los compases que el juego calló no se cuentan, así que no falta ningún pulso.
    const toca = await tocaConAvisosCada(40, "saya", { 10_400: (m) => m.musicHold(true), 11_080: (m) => m.musicHold(false) });
    const faltan = pulsosCallados(toca, "saya"), uno = 60 / TABLAS.saya.pulso;
    for (const p of faltan) expect(p * uno).toBeLessThan(11);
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
    // El golpe de quien gana sale con el volumen de siempre, aunque el ritmo lleve otro.
    const fuerte = (e: string[]): number => e.filter((x) => /gain setValueAtTime 0\.3 /.test(x)).length;
    expect(fuerte(suya.eventos)).toBeGreaterThan(0);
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
