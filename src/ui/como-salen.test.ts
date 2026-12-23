// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const modo = vi.hoisted(() => ({ ensayo: false }));
vi.mock("../ensayo-modo", () => ({ enEnsayo: () => modo.ensayo, enStand: () => false, sinGrabar: () => modo.ensayo }));

import { app, type Frozen } from "../state";
import { SE_ELIGE_DESDE_S, comoSalen, comoSalenDeCero, decidirComoSalen, elegirComoSalen, olvidarComoSalen, reponerComoSalen, retomarComoSalen, salenJuntos } from "./como-salen";
import { losPremiosVanDeAUno, puedenIrDeAUno } from "./premios-de-a-uno";

/** Cómo salen los premios: siempre hay algo elegido, lo que se toca manda, y desde el sello no se mueve. */
const DISTINTOS = "1.er premio: Bici, 2.º premio: Termo";
const sello = (mas: Partial<Frozen> = {}): Frozen => ({ names: ["Ana", "Beto", "Nora"], listHash: "ab", ts: SE_ELIGE_DESDE_S, at: "", prize: "Llavero", round: 7, numWinners: 2, ...mas });
const sorteo = (premio: string): Parameters<typeof losPremiosVanDeAUno>[0] => ({ personas: 9, premios: 2, premio, turnos: false, deCampana: false });

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  document.body.dataset.mundo = "1";
  comoSalenDeCero();
  app.frozen = null;
  modo.ensayo = false;
});
afterEach(() => {
  delete document.body.dataset.mundo;
  app.frozen = null;
});

describe("lo que viene elegido", () => {
  it("el mismo premio para varios sale en un juego, y premios distintos van de a uno", () => {
    expect(losPremiosVanDeAUno(sorteo("Llavero"))).toBe(false);
    expect(losPremiosVanDeAUno(sorteo(""))).toBe(false);
    expect(losPremiosVanDeAUno(sorteo("1.er premio: Bici, 2.º premio: bici"))).toBe(false);
    expect(losPremiosVanDeAUno(sorteo(DISTINTOS))).toBe(true);
  });

  it("sin la pantalla del mundo no hay dónde elegir: van de a uno, como siempre", () => {
    elegirComoSalen("juntos");
    delete document.body.dataset.mundo;
    expect(losPremiosVanDeAUno(sorteo("Llavero"))).toBe(true);
    expect(losPremiosVanDeAUno(sorteo(DISTINTOS))).toBe(true);
    const f = sello();
    decidirComoSalen(f, true);
    expect(f.enUnJuego).toBe(false);
  });

  it("con un premio, en un orden de turnos, una campaña o el ensayo no hay nada que elegir", () => {
    expect(puedenIrDeAUno(sorteo(DISTINTOS))).toBe(true);
    expect(puedenIrDeAUno({ ...sorteo("Bici"), premios: 1 })).toBe(false);
    expect(puedenIrDeAUno({ ...sorteo("Turnos"), turnos: true })).toBe(false);
    expect(puedenIrDeAUno({ ...sorteo(DISTINTOS), deCampana: true })).toBe(false);
    modo.ensayo = true;
    expect(puedenIrDeAUno(sorteo(DISTINTOS))).toBe(false);
  });
});

describe("lo que se elige a mano", () => {
  it("manda aunque después cambien los premios, vuelve al recargar y se olvida con el sorteo que sigue", () => {
    elegirComoSalen("juntos");
    expect(losPremiosVanDeAUno(sorteo(DISTINTOS))).toBe(false);
    comoSalenDeCero();
    expect(comoSalen(DISTINTOS)).toBe("juntos");
    elegirComoSalen("deAUno");
    expect(comoSalen("Llavero")).toBe("deAUno");
    olvidarComoSalen();
    comoSalenDeCero();
    expect(comoSalen("Llavero")).toBe("juntos");
    expect(sessionStorage.length).toBe(0);
  });

  it("es de esa lista: al sellar se gasta, y una recarga antes o después del sorteo no la pasa al que sigue", () => {
    elegirComoSalen("juntos");
    const f = sello({ prize: DISTINTOS });
    decidirComoSalen(f, true);
    expect(f.enUnJuego).toBe(true);
    comoSalenDeCero();
    expect(comoSalen(DISTINTOS)).toBe("deAUno");
    expect(sessionStorage.length).toBe(0);
  });

  it("el ensayo no gasta lo elegido para el sorteo de verdad", () => {
    elegirComoSalen("juntos");
    modo.ensayo = true;
    decidirComoSalen(sello({ prize: DISTINTOS }), false);
    modo.ensayo = false;
    expect(comoSalen(DISTINTOS)).toBe("juntos");
  });

  it("lo guardado que no se entiende no elige nada, y el ensayo no guarda", () => {
    sessionStorage.setItem("tinkazo.como-salen", "todos");
    expect(comoSalen(DISTINTOS)).toBe("deAUno");
    sessionStorage.clear();
    modo.ensayo = true;
    elegirComoSalen("juntos");
    expect(comoSalen(DISTINTOS)).toBe("juntos");
    expect(sessionStorage.length).toBe(0);
  });
});

describe("desde el sello no se mueve", () => {
  it("queda decidido, y lo que se elija para el que sigue no lo cambia", () => {
    app.frozen = sello();
    decidirComoSalen(app.frozen, true);
    expect(salenJuntos("Llavero")).toBe(true);
    elegirComoSalen("deAUno");
    decidirComoSalen(app.frozen, true);
    expect(losPremiosVanDeAUno(sorteo("Llavero"))).toBe(false);
  });

  it("después de recargar sale como se decidió, también sin la pantalla del mundo: los celulares que miran ya cuentan con eso", () => {
    decidirComoSalen(sello(), true);
    delete document.body.dataset.mundo;
    app.frozen = sello();
    retomarComoSalen(app.frozen);
    expect(losPremiosVanDeAUno(sorteo("Llavero"))).toBe(false);
    // Otra ronda de la misma lista es otro sorteo, y sin la pantalla del mundo va de a uno.
    const otra = sello({ round: 8 });
    retomarComoSalen(otra);
    decidirComoSalen(otra, true);
    expect(otra.enUnJuego).toBe(false);
  });

  it("si se eligió ir de a uno, también se recuerda", () => {
    elegirComoSalen("deAUno");
    decidirComoSalen(sello(), true);
    const f = sello();
    retomarComoSalen(f);
    expect(f.enUnJuego).toBe(false);
  });

  it("retomado en otro aparato, donde no hay nada anotado, sale como venía elegido para esos premios", () => {
    // Lo que se estaba armando acá era de otra lista: no cuenta.
    elegirComoSalen("deAUno");
    const iguales = sello();
    retomarComoSalen(iguales);
    decidirComoSalen(iguales, true);
    expect(iguales.enUnJuego).toBe(true);
    elegirComoSalen("juntos");
    const distintos = sello({ prize: DISTINTOS, round: 8 });
    retomarComoSalen(distintos);
    decidirComoSalen(distintos, true);
    expect(distintos.enUnJuego).toBe(false);
  });

  it("uno sellado antes de que se pudiera elegir va de a uno, también con el mismo premio para varios: así lo siguen los celulares", () => {
    const f = sello({ ts: SE_ELIGE_DESDE_S - 1 });
    retomarComoSalen(f);
    decidirComoSalen(f, true);
    expect(f.enUnJuego).toBe(false);
    // Con lo anotado en este navegador manda lo anotado, sea de cuando sea.
    const anotado = sello({ ts: SE_ELIGE_DESDE_S - 1, round: 9 });
    decidirComoSalen(anotado, true);
    expect(anotado.enUnJuego).toBe(true);
    const otraVez = sello({ ts: SE_ELIGE_DESDE_S - 1, round: 9 });
    retomarComoSalen(otraVez);
    decidirComoSalen(otraVez, true);
    expect(otraVez.enUnJuego).toBe(true);
  });

  it("uno sellado la noche en que se publicó ya se eligió: en otra compu sale como lo esperan sus celulares, todos juntos", () => {
    // Las ocho de la noche del 23 en Bolivia.
    const f = sello({ ts: Date.UTC(2026, 11, 24, 0) / 1000 });
    retomarComoSalen(f);
    decidirComoSalen(f, true);
    expect(f.enUnJuego).toBe(true);
  });

  it("lo anotado que no se entiende no rompe nada", () => {
    for (const roto of ["{", "7", '{"ab:7":"si"}', "[null, 3]", '[["ab:7"]]']) {
      localStorage.setItem("tinkazo.en-un-juego", roto);
      const f = sello({ prize: DISTINTOS });
      retomarComoSalen(f);
      expect(f.enUnJuego, roto).toBeUndefined();
    }
  });

  it("si no podían ir de a uno no se decide ni se anota nada: salen como siempre, y soltar el sello no elige por nadie", () => {
    for (const f of [sello({ prize: "Turnos" }), sello({ numWinners: 1 }), sello({ numWinners: 1, ts: 1 })]) {
      app.frozen = f;
      retomarComoSalen(f);
      decidirComoSalen(f, false);
      expect(salenJuntos(f.prize)).toBe(false);
      expect(localStorage.length).toBe(0);
      app.frozen = null;
      reponerComoSalen(f);
      expect(sessionStorage.length).toBe(0);
      expect(comoSalen("Llavero")).toBe("juntos");
    }
  });

  it("al soltar el sello para cambiar la misma lista vuelve lo elegido a mano, y no lo que venía solo", () => {
    elegirComoSalen("juntos");
    const f = sello({ prize: DISTINTOS });
    decidirComoSalen(f, true);
    olvidarComoSalen();
    reponerComoSalen(f);
    expect(comoSalen(DISTINTOS)).toBe("juntos");
    olvidarComoSalen();
    reponerComoSalen(sello({ enUnJuego: true }));
    expect(comoSalen(DISTINTOS)).toBe("deAUno");
  });
});
