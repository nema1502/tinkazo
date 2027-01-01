// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { APARTE, EN_EL_GOLPE, vaAparte } from "../ui/tapa-la-sala";
import { crearRespiro } from "./respiro";

const corta = vi.hoisted(() => vi.fn());
vi.mock("../music", () => ({ musicBreath: corta }));
beforeEach(() => {
  corta.mockReset();
  document.body.removeAttribute(EN_EL_GOLPE);
});

describe("el silencio de antes del golpe", () => {
  it("trae el show que seguía aparte, y si la persona aprieta Atrás después no vuelve a esconderse: la música se corta una sola vez (#955)", () => {
    const respiro = crearRespiro();
    document.body.setAttribute(APARTE, "");
    respiro(false);
    expect([vaAparte(), corta.mock.calls.length]).toEqual([true, 0]);
    respiro(true);
    expect([vaAparte(), corta.mock.calls.length]).toEqual([false, 1]);
    // Atrás entre el silencio y la corona.
    document.body.setAttribute(APARTE, "");
    respiro(true);
    expect([vaAparte(), corta.mock.calls.length]).toEqual([false, 1]);
  });
  it("deja dicho que el golpe llegó: desde ahí Atrás no esconde, no calla ni achica a quien gana (#955)", () => {
    for (const cortaLaMusica of [true, false]) {
      document.body.removeAttribute(EN_EL_GOLPE);
      const respiro = crearRespiro();
      respiro(false, cortaLaMusica);
      expect(document.body.hasAttribute(EN_EL_GOLPE)).toBe(false);
      respiro(true, cortaLaMusica);
      expect(document.body.hasAttribute(EN_EL_GOLPE)).toBe(true);
    }
  });
  it("si el juego llega tarde al golpe, el show se muestra igual y la música ya no se corta", () => {
    const respiro = crearRespiro();
    document.body.setAttribute(APARTE, "");
    respiro(true, false);
    respiro(true);
    expect([vaAparte(), corta.mock.calls.length]).toEqual([false, 0]);
  });
});

/** El estadio no arranca sin placa de video: se lee su código. */
it("quien arma su propio cartel también dice quién ganó: queda anotado, la sala se entera y el show que iba aparte se ve (#955)", () => {
  const estadio = readFileSync("src/games/pixi/stage.ts", "utf8").replace(/\r/g, "");
  const dice = estadio.split("if ((saleElCartel || !placa) && !coronaVista) {\n")[1]?.split("\n        }\n")[0] ?? "";
  for (const paso of ["coronaVista = true;", "respiro(true, false);", 'mark("corona", String(Date.now()));', "avisarCorona();"]) expect(dice).toContain(paso);
  // La escena de quien ganó sale solo en lugar del cartel del estadio.
  expect(dice).toContain("enLaEscena = saleElCartel && (");
});
