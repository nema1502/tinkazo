// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";

vi.mock("../games/webgl", () => ({ hasWebGL: () => true }));

import { setLang } from "../i18n";
import { app, segundosDelShow, setSorteoPorArmar, type Frozen, type SorteoPorArmar } from "../state";
import { duracionDicha, etiquetaDelRitmo, pintarRitmos, segundosDeAUno } from "./duracion";
import { enMinutos } from "./en-minutos";
import { juegoDelPremio, olvidarJuegosDeLosPremios, ponerJuegoDelPremio } from "./juego-por-premio";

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

it("con diez premios, cada uno en su juego, lo que se dijo al armar es lo mismo que después de sellar", async () => {
  const { armarMeta } = await import("./premios"), { lugaresDeMeta } = await import("./lugares-de-meta");
  const premios = ["Polera", "Stickers", "Taza", "Termo", "Gorra", "Buzo", "Bolsa de tela", "Libreta", "Entrada doble al cine", "Canasta de frutas"], personas = 16;
  document.body.dataset.mundo = "1";
  premios.forEach((p, k) => ponerJuegoDelPremio(p, k % 3 ? "race" : k % 2 ? "guajojo" : "wheel"));
  const juegos = premios.map((p, van) => juegoDelPremio(p, { quedan: personas - van, todos: personas, premios: 10 }));
  armar({ porPremio: true, premios: 10, personas, juegos });
  const antes = duracionDicha("normal"), prize = armarMeta([...premios].reverse(), "es");
  expect(new TextEncoder().encode(prize).length).toBeLessThanOrEqual(160);
  expect(lugaresDeMeta(prize)).toHaveLength(10);
  app.frozen = { ...sello(false), prize, numWinners: 10, names: Array.from({ length: personas }, (_, i) => `Persona ${i + 1}`) };
  const despues = duracionDicha("normal");
  delete document.body.dataset.mundo;
  sessionStorage.clear();
  olvidarJuegosDeLosPremios();
  expect(antes).toMatch(/ min en total$/);
  expect(despues).toBe(antes);
});

it("con juegos distintos no hay un tiempo por premio: dice el de todos, antes y después de sellar", () => {
  const juegos = ["race", "guajojo", "race"] as const, todos = enMinutos(segundosDeAUno("normal", juegos, 8));
  // Las tres rondas, cada una entre los que quedan, y los dos festejos.
  expect(segundosDeAUno("normal", juegos, 8)).toBe(segundosDelShow("normal", "race", 8, 1) + segundosDelShow("normal", "guajojo", 7, 1) + segundosDelShow("normal", "race", 6, 1) + 10);
  armar({ porPremio: true, juegos });
  expect(duracionDicha("normal")).toBe(`${todos} en total`);
  setLang("en");
  expect(duracionDicha("normal")).toBe(`${enMinutos(segundosDeAUno("normal", juegos, 8))} in total`);
  setLang("es");
  armar({ porPremio: true, juegos: ["race", "race", "race"] });
  expect(duracionDicha("normal")).toBe(`${uno} por premio`);
  // Con el sello, lo mismo: el segundo premio tiene su juego.
  document.body.dataset.mundo = "1";
  app.game = "race";
  app.frozen = { ...sello(false), prize: "1.er premio: Bici, 2.º premio: Termo, 3.er premio: Libro" };
  expect(duracionDicha("normal")).toBe(`${uno} por premio`);
  ponerJuegoDelPremio("Termo", "guajojo");
  expect(duracionDicha("normal")).toBe(`${todos} en total`);
  delete document.body.dataset.mundo;
  olvidarJuegosDeLosPremios();
});

it("las opciones de la página dicen lo mismo que lo demás, con la gente y los premios de la lista sellada", () => {
  document.body.innerHTML = '<select id="pace"><option value="rapido"></option><option value="normal"></option><option value="epico"></option></select>';
  app.game = "race";
  app.frozen = sello(false);
  pintarRitmos();
  expect([...document.querySelectorAll("#pace option")].map((o) => o.textContent)).toEqual((["rapido", "normal", "epico"] as const).map(etiquetaDelRitmo));
  expect(etiquetaDelRitmo("normal")).toBe(`Normal, ${uno} por premio`);
  document.body.innerHTML = "";
});
