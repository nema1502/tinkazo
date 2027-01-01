import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CARRILES_CARRERA } from "./ui/recomendar";

/** `state.ts` lee `location.search` al cargarse, y vitest corre en Node. */
async function load(search = "") {
  vi.resetModules();
  vi.stubGlobal("location", { search });
  return import("./state");
}

const media = (reduce: boolean) => vi.fn((q: string) => ({ matches: reduce && q.includes("prefers-reduced-motion") }));

beforeEach(() => vi.unstubAllGlobals());
afterEach(() => vi.unstubAllGlobals());

describe("motionReduced", () => {
  it("es true cuando el sistema pide menos movimiento", async () => {
    const s = await load();
    vi.stubGlobal("matchMedia", media(true));
    expect(s.motionReduced()).toBe(true);
  });

  it("es false cuando no lo pide", async () => {
    const s = await load();
    vi.stubGlobal("matchMedia", media(false));
    expect(s.motionReduced()).toBe(false);
  });

  it("es false si matchMedia no existe", async () => {
    const s = await load();
    vi.stubGlobal("matchMedia", undefined);
    expect(s.motionReduced()).toBe(false);
  });
});

describe("skipMotion", () => {
  it("anima si nada lo impide", async () => {
    const s = await load();
    vi.stubGlobal("matchMedia", media(false));
    expect(s.skipMotion()).toBe(false);
  });

  it("salta con movimiento reducido", async () => {
    const s = await load();
    vi.stubGlobal("matchMedia", media(true));
    expect(s.skipMotion()).toBe(true);
  });

  it("forzar el movimiento anula la preferencia del sistema", async () => {
    const s = await load();
    vi.stubGlobal("matchMedia", media(true));
    s.forceMotion(true);
    expect(s.skipMotion()).toBe(false);
    s.forceMotion(false);
    expect(s.skipMotion()).toBe(true);
  });

  it("?instant=1 salta siempre, aunque se fuerce el movimiento", async () => {
    const s = await load("?instant=1");
    vi.stubGlobal("matchMedia", media(false));
    s.forceMotion(true);
    expect(s.skipMotion()).toBe(true);
  });

  it("reducedSkip avisa solo cuando el motivo es la preferencia del sistema", async () => {
    const s = await load();
    vi.stubGlobal("matchMedia", media(true));
    expect(s.skippedForReducedMotion()).toBe(true);
    s.forceMotion(true);
    expect(s.skippedForReducedMotion()).toBe(false);
    const i = await load("?instant=1");
    vi.stubGlobal("matchMedia", media(true));
    expect(i.skippedForReducedMotion()).toBe(false);
  });

  describe("con la cara nueva, y las animaciones del sistema apagadas", () => {
    beforeEach(() => void vi.stubEnv("VITE_MUNDO", "1"));
    afterEach(() => void vi.unstubAllEnvs());

    it("el show de la sala se juega igual, y lo que se calma solo sigue calmado", async () => {
      const s = await load();
      vi.stubGlobal("matchMedia", media(true));
      expect([s.skipMotion(), s.skippedForReducedMotion(), s.motionReduced()]).toEqual([false, false, true]);
    });

    it("en el celular de quien mira va la versión tranquila, también sin la cara nueva, y volver a la sala lo suelta (#955)", async () => {
      const s = await load();
      vi.stubGlobal("matchMedia", media(true));
      s.setMiraEnSuCelular(true);
      expect([s.skipMotion(), s.showTranquilo()]).toEqual([false, true]);
      vi.stubEnv("VITE_MUNDO", "0");
      expect([s.skipMotion(), s.showTranquilo()]).toEqual([false, true]);
      s.setMiraEnSuCelular(false);
      expect([s.skipMotion(), s.showTranquilo()]).toEqual([true, false]);
      // Quien no pidió menos movimiento ve el de siempre.
      vi.stubGlobal("matchMedia", media(false));
      s.setMiraEnSuCelular(true);
      expect(s.showTranquilo()).toBe(false);
    });

    it("?instant=1 salta igual, y sin la variable todo es como antes", async () => {
      vi.stubGlobal("matchMedia", media(true));
      expect((await load("?instant=1")).skipMotion()).toBe(true);
      vi.stubGlobal("matchMedia", media(true));
      vi.stubEnv("VITE_MUNDO", "0");
      expect((await load()).skipMotion()).toBe(true);
    });
  });
});

describe("lo que promete el selector", () => {
  it("el sapo con más premios de los que entran lo cuenta la ruleta, y promete lo que suman sus giros", async () => {
    vi.doMock("./games/webgl", () => ({ hasWebGL: () => true }));
    try {
      const s = await load(), promete = (game: "sapo" | "wheel" | "pinata", premios: number, gente = 40): number => {
        s.app.game = game;
        s.app.frozen = { names: Array.from({ length: gente }, (_, i) => `Ana ${i}`) } as unknown as typeof s.app.frozen;
        s.app.drawn = { winners: Array.from({ length: premios }, (_, i) => i) } as unknown as typeof s.app.drawn;
        return s.paceSeconds("normal");
      };
      expect(promete("sapo", s.SAPO_MAX + 1)).toBe(promete("wheel", s.SAPO_MAX + 1));
      expect(promete("sapo", s.SAPO_MAX + 1)).toBeGreaterThan(promete("sapo", s.SAPO_MAX));
      // Con más gente de la que entra en la ruleta va a la piñata, que no encadena nada.
      expect(promete("sapo", s.SAPO_MAX + 1, 300)).toBe(promete("pinata", s.SAPO_MAX + 1, 300));
    } finally {
      vi.doUnmock("./games/webgl");
    }
  });
});

describe("playableGame", () => {
  it("keeps the existing caps working", async () => {
    const s = await load();
    expect(s.playableGame("wheel", 24)).toBe("wheel");
    // La ruleta llega a 200 con gajos que reúnen grupos; pasado eso, la carrera, y con más premios que carriles, la piñata.
    expect(s.playableGame("wheel", 25)).toBe("wheel");
    expect(s.playableGame("wheel", 200)).toBe("wheel");
    expect(s.playableGame("wheel", 201)).toBe("race");
    const premios = (k: number): number[] => Array.from({ length: k }, (_, i) => i);
    expect(s.playableGame("wheel", 201, undefined, premios(CARRILES_CARRERA))).toBe("race");
    expect(s.playableGame("wheel", 201, undefined, premios(CARRILES_CARRERA + 1))).toBe("pinata");
    // El Sapo juega una clasificatoria con cualquier cantidad: solo no puede con más de 12 ganadores.
    expect(s.playableGame("sapo", 12)).toBe("sapo");
    expect(s.playableGame("sapo", 500)).toBe("sapo");
    expect(s.playableGame("sapo", 500, undefined, premios(s.SAPO_MAX))).toBe("sapo");
    // A la carrera no, que solo corren ocho: a la ruleta, y con más gente de la que entra, a la piñata.
    expect(s.playableGame("sapo", 13, undefined, premios(s.SAPO_MAX + 1))).toBe("wheel");
    expect(s.playableGame("sapo", 200, undefined, premios(60))).toBe("wheel");
    expect(s.playableGame("sapo", 201, undefined, premios(s.SAPO_MAX + 1))).toBe("pinata");
    expect(s.playableGame("pinata", 500, undefined, premios(60))).toBe("pinata");
    expect(s.playableGame("race", 500)).toBe("race");
    // La carrera con más premios que carriles: a la ruleta, que los entrega todos en un giro.
    expect(s.playableGame("race", 60, undefined, premios(CARRILES_CARRERA))).toBe("race");
    expect(s.playableGame("race", 60, undefined, premios(CARRILES_CARRERA + 1))).toBe("wheel");
    expect(s.playableGame("race", 201, undefined, premios(CARRILES_CARRERA + 1))).toBe("pinata");
    expect(s.playableGame("teleferico", 500)).toBe("teleferico");
  });

  it("Bolillas cuenta hasta once premios: con doce o más, la ruleta (o la piñata, pasados los 200)", async () => {
    const s = await load();
    const premios = (k: number): number[] => Array.from({ length: k }, (_, i) => i);
    expect(s.playableGame("bolillas", 12, undefined, premios(11))).toBe("bolillas");
    expect(s.playableGame("bolillas", 200)).toBe("bolillas");
    expect(s.playableGame("bolillas", 20, undefined, premios(12))).toBe("wheel");
    expect(s.playableGame("bolillas", 250, undefined, premios(12))).toBe("pinata");
    // Es el mismo tope del plan (doce canicas, una para sacar) y del rango del catálogo.
    const { CANICAS_MAX } = await import("./games/pixi/bolillas-plan");
    const { entradaDe } = await import("./games/pixi/kit/catalogo");
    expect(s.BOLILLAS_PREMIOS).toBe(CANICAS_MAX - 1);
    expect(entradaDe("bolillas")?.rango.premios).toBe(s.BOLILLAS_PREMIOS);
  });

  it("el que reemplaza a otro siempre puede con esa gente y esos premios", async () => {
    const s = await load(), mal: string[] = [];
    for (const juego of ["race", "sapo", "trompo", "pinata", "wheel", "guajojo", "toborochi", "bolillas"] as const) {
      for (const gente of [2, 12, 13, 200, 201, 500]) for (const k of [1, 2, 8, 9, 12, 13, 60]) {
        if (k > gente) continue;
        const premios = Array.from({ length: k }, (_, i) => i), va = s.playableGame(juego, gente, undefined, premios);
        const entra = va === juego || (va === "race" ? k <= CARRILES_CARRERA : va === "wheel" ? gente <= s.WHEEL_MAX : va === "pinata");
        if (!entra || s.playableGame(va, gente, undefined, premios) !== va || s.juegoQueSeJuega(juego, gente, k, true) !== va) mal.push(`${juego} ${gente} ${k}: ${va}`);
      }
    }
    expect(mal).toEqual([]);
  });

});

describe("auditaCon", () => {
  it("sin ?auditar es siempre falso: en el sorteo de verdad ningún auditor se prende", async () => {
    const s = await load("");
    for (const clave of ["marcha", "encuadre", "3d", "fisica", "choques", "nino", "camara"]) expect(s.auditaCon(clave)).toBe(false);
    const vacio = await load("?auditar=");
    expect(vacio.auditaCon("marcha")).toBe(false);
  });

  it("con un solo valor responde solo a ese", async () => {
    const s = await load("?auditar=fisica");
    expect(s.auditaCon("fisica")).toBe(true);
    expect(s.auditaCon("choques")).toBe(false);
    // Es una coincidencia exacta, no una parte del texto.
    expect(s.auditaCon("fisic")).toBe(false);
    expect(s.auditaCon("fisica2")).toBe(false);
  });

  it("con varios valores separados por coma responde a cada uno", async () => {
    const s = await load("?auditar=marcha,camara,encuadre,3d,choques,fisica");
    for (const clave of ["marcha", "camara", "encuadre", "3d", "choques", "fisica"]) expect(s.auditaCon(clave)).toBe(true);
    expect(s.auditaCon("nino")).toBe(false);
  });
});

describe("la lista de ejemplo con cantidad (?n=)", () => {
  it("sin cantidad o con una cantidad que no sirve, la demostración no cambia nada", async () => {
    const s = await load();
    for (const malo of [null, "", "abc", "1.5", "0", "1", "-4", "2001", "99999", "1e2", " 5", "5 ", "NaN", "Infinity"]) {
      expect(s.cantidadDeLaDemo(malo), String(malo)).toBeNull();
    }
  });

  it("acepta los enteros de 2 a 2000", async () => {
    const s = await load();
    for (const bueno of ["2", "6", "7", "18", "150", "300", "2000"]) expect(s.cantidadDeLaDemo(bueno)).toBe(Number(bueno));
  });

  it("arma una lista de ese largo con los nombres de ejemplo numerados, igual que la escena fija", async () => {
    const s = await load();
    expect(s.nombresDeEjemplo(2)).toEqual(s.SAMPLE.slice(0, 2));
    expect(s.nombresDeEjemplo(18)).toEqual(s.SAMPLE);
    const ciento50 = s.nombresDeEjemplo(150);
    expect(ciento50).toHaveLength(150);
    expect(ciento50[18]).toBe(`${s.SAMPLE[0]} 2`);
    expect(new Set(ciento50).size).toBe(150);
    expect(s.nombresDeEjemplo(300)).toHaveLength(300);
  });
});
