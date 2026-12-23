// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";

vi.mock("../games/webgl", () => ({ hasWebGL: () => true }));

import { setLang } from "../i18n";
import { app, segundosDelShow, setSorteoPorArmar, type Frozen, type SorteoPorArmar } from "../state";
import { duracionDicha } from "./duracion";

/** Lo que dice el selector de duración: si cada premio sale en su juego, es lo de uno y lo aclara. */
const armar = (mas: Partial<SorteoPorArmar> = {}): void => setSorteoPorArmar(() => ({ juego: "race", personas: 8, premios: 1, ...mas }));
const sello = (enUnJuego?: boolean): Frozen => ({ names: Array.from({ length: 8 }, (_, i) => `Persona ${i + 1}`), listHash: "ab", ts: 1, at: "", prize: "Bici", round: 7, numWinners: 3, ...(enUnJuego === undefined ? {} : { enUnJuego }) });
const uno = `${segundosDelShow("normal", "race", 8, 1)} s`;

afterEach(() => {
  setSorteoPorArmar(null);
  app.frozen = null;
  setLang("es");
});

it("antes de sellar, de a uno dice que es lo de cada premio, en los dos idiomas", () => {
  armar({ porPremio: true });
  expect(duracionDicha("normal")).toBe(`${uno} por premio`);
  setLang("en");
  expect(duracionDicha("normal")).toBe(`${uno} per prize`);
  // Con un premio, o todos en un juego, es lo que dura todo: no hay nada que aclarar.
  armar();
  expect(duracionDicha("normal")).toBe(uno);
});

it("con la lista sellada manda lo que se decidió al sellar, y no lo que se está armando", () => {
  armar({ porPremio: true });
  app.game = "race";
  for (const [decidido, dice] of [[false, `${uno} por premio`], [true, uno], [undefined, uno]] as const) {
    app.frozen = sello(decidido);
    expect(duracionDicha("normal"), String(decidido)).toBe(dice);
  }
});
