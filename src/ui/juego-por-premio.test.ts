// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../games/webgl", () => ({ hasWebGL: () => true }));

import { app } from "../state";
import { elegirDesdeEste, elegirEnLaEspera, empezarLosPremios, juegoDelPremio, juegosParaElPremio, mudarJuegoDelPremio, olvidarJuegosDeLosPremios, ponerJuegoDelPremio, premioSellado, terminarLosPremios } from "./juego-por-premio";

/** Con qué juego sale cada premio: presentación, guardada en la pestaña y nunca en lo que se sella. */
const DIEZ = { quedan: 10, todos: 10 };
const TRES = "1.er premio: Bici, 2.º premio: Termo, 3.er premio: Taza";

beforeEach(() => {
  sessionStorage.clear();
  document.body.dataset.mundo = "1";
  olvidarJuegosDeLosPremios();
  app.game = "race";
});
afterEach(() => {
  delete document.body.dataset.mundo;
  sessionStorage.clear();
});

describe("con qué juego sale cada premio", () => {
  it("sin elegir nada, el mismo para todos", () => {
    expect(empezarLosPremios(TRES, 3, 10)).toBe("race");
    for (const p of ["Bici", "Termo", "Taza"]) expect(juegoDelPremio(p, DIEZ)).toBe("race");
  });

  it("el de un premio es solo de ese: los que siguen vuelven al de todos aunque la sala venga de verlo", () => {
    ponerJuegoDelPremio("Taza", "sapo");
    // Con premios distintos la sala ve primero el último lugar.
    expect(empezarLosPremios(TRES, 3, 10)).toBe("sapo");
    app.game = "sapo";
    expect(juegoDelPremio("Termo", { quedan: 9, todos: 10 })).toBe("race");
  });

  it("el que se elige con quien ganó a la vista vale para el que sigue y los que vienen, y respeta el que ya tenía el suyo", () => {
    ponerJuegoDelPremio("Bici", "toborochi");
    empezarLosPremios(TRES, 3, 10);
    elegirDesdeEste("Termo", "trompo");
    expect(juegoDelPremio("Termo", DIEZ)).toBe("trompo");
    expect(juegoDelPremio("Bici", DIEZ)).toBe("toborochi");
    elegirDesdeEste("Bici", "guajojo");
    expect(juegoDelPremio("Bici", DIEZ)).toBe("guajojo");
  });

  it("con premios iguales, el cambio también alcanza a los que faltan del mismo", () => {
    ponerJuegoDelPremio("Termo", "sapo");
    expect(empezarLosPremios("Termo", 3, 10)).toBe("sapo");
    elegirDesdeEste("Termo", "pinata");
    expect(juegoDelPremio("termo ", DIEZ)).toBe("pinata");
  });

  it("volver a ver un premio con otro juego no cambia el del que sigue", () => {
    empezarLosPremios(TRES, 3, 10);
    app.game = "wheel";
    expect(juegoDelPremio("Termo", DIEZ)).toBe("race");
  });

  it("en la espera, elegir cambia el primero y los que vienen. Sin premios de a uno no anota nada", () => {
    elegirEnLaEspera(TRES, 3, "sapo");
    expect(terminarLosPremios()).toBeNull();
    ponerJuegoDelPremio("Taza", "trompo");
    empezarLosPremios(TRES, 3, 10);
    elegirEnLaEspera(TRES, 3, "sapo");
    expect(juegoDelPremio("Taza", DIEZ)).toBe("sapo");
    expect(juegoDelPremio("Bici", DIEZ)).toBe("sapo");
  });

  it("al soltar el sello devuelve el de todos, y una sola vez", () => {
    ponerJuegoDelPremio("Taza", "sapo");
    empezarLosPremios(TRES, 3, 10);
    app.game = "sapo";
    expect(terminarLosPremios()).toBe("race");
    expect(terminarLosPremios()).toBeNull();
  });

  it("si el premio cambia de nombre su juego va con él, y se recuerda al recargar", () => {
    ponerJuegoDelPremio("Taza", "sapo");
    mudarJuegoDelPremio("Taza", "Taza grande");
    olvidarJuegosDeLosPremios();
    expect(juegoDelPremio("Taza grande", DIEZ)).toBe("sapo");
    expect(juegoDelPremio("Taza", DIEZ)).toBe("race");
    ponerJuegoDelPremio("Taza grande", null);
    expect(sessionStorage.length).toBe(0);
  });

  it("lo guardado que no se entiende no pone nada, y sin la pantalla del mundo no se lee", () => {
    sessionStorage.setItem("tinkazo.juego-por-premio", '[["taza","ajedrez"],["bici","sapo"],7]');
    expect(juegoDelPremio("Taza", DIEZ)).toBe("race");
    expect(juegoDelPremio("Bici", DIEZ)).toBe("sapo");
    olvidarJuegosDeLosPremios();
    delete document.body.dataset.mundo;
    expect(juegoDelPremio("Bici", DIEZ)).toBe("race");
    sessionStorage.setItem("tinkazo.juego-por-premio", "{");
    document.body.dataset.mundo = "1";
    olvidarJuegosDeLosPremios();
    expect(juegoDelPremio("Bici", DIEZ)).toBe("race");
  });

  it("con más premios que carriles no va la carrera, ni elegida ni la de siempre: quien no corre no puede ganar", () => {
    expect(juegosParaElPremio({ quedan: 30, todos: 30, premios: 8 })).toContain("race");
    expect(juegosParaElPremio({ quedan: 29, todos: 30, premios: 9 })).not.toContain("race");
    ponerJuegoDelPremio("Taza", "race");
    expect(juegoDelPremio("Taza", { quedan: 30, todos: 30, premios: 8 })).toBe("race");
    expect(juegoDelPremio("Taza", { quedan: 29, todos: 30, premios: 9 })).toBe("wheel");
    expect(juegoDelPremio("Bici", { quedan: 29, todos: 30, premios: 10 })).toBe("wheel");
    expect(juegoDelPremio("Bici", { quedan: 240, todos: 250, premios: 10 })).toBe("pinata");
  });

  it("solo se ofrecen los que van con la gente que queda, y uno elegido que dejó de ir no se usa", () => {
    expect(juegosParaElPremio(DIEZ)).toContain("trompo");
    expect(juegosParaElPremio({ quedan: 15, todos: 16 })).not.toContain("trompo");
    expect(juegosParaElPremio({ quedan: 14, todos: 16 })).toContain("trompo");
    // La ruleta deja en la rueda a quienes ya ganaron.
    expect(juegosParaElPremio({ quedan: 199, todos: 201 })).not.toContain("wheel");
    ponerJuegoDelPremio("Taza", "trompo");
    expect(juegoDelPremio("Taza", { quedan: 40, todos: 40 })).toBe("race");
  });

  it("con más premios que agujeros no se ofrece el sapo: el sorteo lo cambiaría por otro al empezar", () => {
    expect(juegosParaElPremio({ quedan: 40, todos: 40, premios: 12 })).toContain("sapo");
    expect(juegosParaElPremio({ quedan: 40, todos: 40, premios: 13 })).not.toContain("sapo");
    ponerJuegoDelPremio("Taza", "sapo");
    expect(juegoDelPremio("Taza", { quedan: 40, todos: 40, premios: 12 })).toBe("sapo");
    expect(juegoDelPremio("Taza", { quedan: 40, todos: 40, premios: 13 })).toBe("wheel");
  });

  it("con más premios que carriles la carrera de todos se anuncia como lo que sale: la ruleta, o la piñata con más de doscientos", () => {
    const con = (premios: number, todos = 40) => juegoDelPremio("Taza", { quedan: todos, todos, premios });
    expect([con(8), con(9), con(10), con(9, 201)]).toEqual(["race", "wheel", "wheel", "pinata"]);
    // Al sellar, el primero ya sale con ese, y al soltar el sello vuelve el que eligió quien organiza.
    expect(empezarLosPremios("Termo", 10, 40)).toBe("wheel");
    app.game = "wheel";
    expect(con(10)).toBe("wheel");
    expect(terminarLosPremios()).toBe("race");
  });

  it("el de todos también es el que se juega de verdad: la carta y el tiempo nunca prometen el que el sorteo va a cambiar", () => {
    app.game = "sapo";
    expect(empezarLosPremios("Llavero", 13, 60)).toBe("wheel");
    expect(juegoDelPremio("Llavero", { quedan: 58, todos: 60, premios: 13 })).toBe("wheel");
    expect(juegoDelPremio("Llavero", { quedan: 58, todos: 60, premios: 12 })).toBe("sapo");
    app.game = "wheel";
    olvidarJuegosDeLosPremios();
    expect(juegoDelPremio("Llavero", { quedan: 199, todos: 201, premios: 3 })).toBe("race");
    // El que se eligió no se pierde: el sorteo que viene vuelve a empezar con él.
    app.game = "sapo";
    empezarLosPremios("Llavero", 13, 60);
    expect(terminarLosPremios()).toBe("sapo");
  });

  it("si el de todos no cuenta tantos premios, la carta y los minutos son los del juego que se va a jugar", () => {
    empezarLosPremios("Taza", 13, 40);
    elegirDesdeEste("Taza", "sapo");
    expect(juegoDelPremio("Taza", { quedan: 38, todos: 40, premios: 12 })).toBe("sapo");
    expect(juegoDelPremio("Taza", { quedan: 38, todos: 40, premios: 13 })).toBe("wheel");
    // Al que sigue le queda el elegido, no el del cambio.
    expect(terminarLosPremios()).toBe("sapo");
  });

  it("lee el premio de cada lugar del texto sellado", () => {
    expect([0, 1, 2].map((k) => premioSellado(TRES, k))).toEqual(["Bici", "Termo", "Taza"]);
    expect(premioSellado("Termo", 2)).toBe("Termo");
  });
});
