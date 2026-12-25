// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { Game } from "../state";

/**
 * Los premios que faltan, en un solo juego (#809), por el camino de verdad (`siguientePremio` y `verDeNuevo` en draw.ts): quiénes
 * juegan, quiénes ganan, qué dice la tarjeta, qué les llega a los celulares y qué repite Ver de nuevo. Lo sellado no se toca. Lo
 * demás que importa draw.ts se reemplaza como en draw-juego-del-premio.test.ts.
 */
interface Jugado { juego: string; nombres: string[]; ganan: string[]; lugar: number | null; numeros: number[]; medallas: readonly number[] | null; dura: number }
const h = vi.hoisted(() => ({ poner: (_: Game): void => undefined, jugados: [] as Jugado[], terminar: (): void => undefined }));
vi.mock("../games/webgl", () => ({ hasWebGL: () => true }));

vi.mock("../protocol/quicknet", async (orig) => ({ ...(await orig<typeof import("../protocol/quicknet")>()), fetchRound: async () => null }));
vi.mock("../protocol/firma", () => ({ verifyRoundAsync: async () => true }));
vi.mock("./anchor", () => ({
  cuentaPatrocinada: async () => true,
  drawOnChain: async () => ({ winners: [0], randomness: "00" }),
  escribirError: async () => undefined,
  existenciaDelSorteo: async () => null,
  limpiarDetalle: () => undefined,
  readDraw: async () => null,
  showTxStatus: () => undefined,
  stepLabel: (paso: string) => paso,
}));
vi.mock("./proteger-flujo", () => ({ pideProtegerLaCuenta: async () => false, protegerLaCuenta: async () => false }));
vi.mock("./freeze", () => ({
  alElegirDespuesDelResultado: () => undefined,
  irAlSelectorParaOtro: () => undefined,
  juegoParaVerDeNuevo: (g: Game) => h.poner(g),
  marcarShow: () => undefined,
  pintarNotaDelJuego: () => undefined,
  rotarJuego: () => undefined,
  secondsToRound: () => 0,
  unfreeze: () => undefined,
}));
vi.mock("./pantalla-completa", () => ({ pedirPantallaCompleta: () => undefined, soltarPantallaCompleta: () => undefined }));
vi.mock("./wallet-ui", () => ({ currentSession: () => null }));
vi.mock("./qr", () => ({ pintarQrDelComprobante: async () => undefined }));
vi.mock("./leyenda", () => ({ pintarLeyenda: () => undefined }));
vi.mock("./participants", () => ({ setList: () => undefined, listaVinoDeLuma: () => false }));
vi.mock("./premios", () => ({ marcarSalio: () => undefined, olvidarSalieron: () => undefined, ponerPremio: () => undefined }));
vi.mock("./logo-sorteo", () => ({ pintarLogoEnElResultado: () => undefined, quitarLogoDelResultado: () => undefined }));
// El juego termina cuando la prueba lo dice.
vi.mock("../games/engine", () => ({ usePixi: () => true }));
vi.mock("../games/pixi", () => ({ playPixi: async (juego: Game, nombres: string[], ganan: number[], _b: unknown, fin: () => void) => {
    const s = await import("../state");
    h.jugados.push({ juego, nombres, ganan: ganan.map((i) => nombres[i] ?? ""), lugar: s.lugarDelShow()?.lugar ?? null, numeros: ganan.map((_, i) => s.numeroDelPremio(i)), medallas: s.lugarDelShow()?.lugares ?? null, dura: s.paceSeconds("normal") });
    h.terminar = fin;
    return true;
  } }));
vi.mock("../games/lore", () => ({ loreFor: () => null }));
vi.mock("../games/overlay", () => ({ seguirEnPantallaCompleta: () => undefined }));
vi.mock("../music", () => ({ startMusic: () => undefined, stopMusic: () => undefined }));
vi.mock("../sound", () => ({ beep: () => undefined, note: () => 0, sonidoDelJuego: () => "" }));
vi.mock("./siguiente", () => ({ actualizarPaso: () => undefined, verError: () => undefined }));
vi.mock("../contar", () => ({ contar: () => false, contarPractica: () => undefined, errorContable: (c: string) => c, refDe: () => ({}) }));
vi.mock("../enlace-corto", () => ({
  acortar: async () => "",
  alAcortar: () => undefined,
  cortoGuardado: () => null,
  ponerLogoDeRuta: () => undefined,
  rutaDe: () => "",
}));

const NOMBRES = ["Ana", "Beto", "Carla", "Dani", "Eva", "Fito", "Gabi", "Hugo"];
const CINCO = "1.er premio: Bici, 2.º premio: Termo, 3.er premio: Taza, 4.º premio: Libro, 5.º premio: Gorra";
const BEACON = { round: 777, randomness: "ab".repeat(32), signature: "cd".repeat(48) };
/** Bici Carla, Termo Ana, Taza Eva, Libro Beto, Gorra Hugo. */
const GANADORES = [2, 0, 4, 1, 7];
const PAGINA = readFileSync(join(process.cwd(), "index.html"), "utf8");
Element.prototype.scrollIntoView = () => undefined;
HTMLCanvasElement.prototype.getContext = (() => null) as never;

type Aviso = [string, number, boolean?];
/** La sala ya vio `vistos` de los cinco premios. */
async function noche(vistos: number | undefined, premio = CINCO, enUnJuego = false): Promise<{ avisos: Aviso[]; state: typeof import("../state"); draw: typeof import("./draw") }> {
  document.body.innerHTML = new DOMParser().parseFromString(PAGINA, "text/html").body.innerHTML;
  const state = await import("../state"), { app } = state;
  app.game = "race";
  h.poner = (g) => void (app.game = g);
  app.frozen = { names: NOMBRES, listHash: "00".repeat(32), ts: 1, at: "", prize: premio, round: 777, numWinners: 5, ...(enUnJuego ? { enUnJuego } : {}) } as never;
  app.drawn = { beacon: BEACON, winners: GANADORES, ...(vistos === undefined ? {} : { revelados: vistos }) } as never;
  const avisos: Aviso[] = [];
  (await import("../juntos/puente")).escucharAlSorteo({ empieza: (_s, n, _t, todos) => void avisos.push(["empieza", n, ...(todos ? [todos] : [])] as Aviso), mostro: (_s, n) => void avisos.push(["mostro", n]) });
  return { avisos, state, draw: await import("./draw") };
}
const juega = async (n: number): Promise<Jugado> => {
  await vi.waitFor(() => expect(h.jugados).toHaveLength(n));
  return h.jugados[n - 1] as Jugado;
};
const tarjeta = (): string => [...document.querySelectorAll(".game-card .gc-caja")].at(-1)?.textContent ?? "";

beforeEach(() => {
  vi.resetModules();
  vi.useFakeTimers();
  sessionStorage.clear();
  localStorage.clear();
  h.jugados.length = 0;
  history.replaceState(null, "", "/?lang=es");
  document.body.dataset.mundo = "1";
});
afterEach(() => {
  vi.clearAllTimers();
  vi.useRealTimers();
  document.body.innerHTML = "";
  delete document.body.dataset.mundo;
  document.body.style.overflow = "";
});

it("la medalla de cada premio lleva el número de la tarjeta: el primero que sale es el 1", async () => {
  const { draw } = await noche(1);
  draw.siguientePremio();
  expect(tarjeta()).toContain("Premio 2 de 5");
  expect(await juega(1)).toMatchObject({ ganan: ["Beto"], numeros: [2], medallas: [1] });
  h.terminar();
  draw.siguientePremio();
  expect(tarjeta()).toContain("Premio 3 de 5");
  expect(await juega(2)).toMatchObject({ ganan: ["Eva"], numeros: [3], medallas: [1, 2] });
  h.terminar();
  // Los dos que faltan juntos: Bici es el que sale último, el 5.
  draw.siguientePremio(true);
  expect(await juega(3)).toMatchObject({ ganan: ["Carla", "Ana"], numeros: [5, 4] });
});

it("la primera tarjeta del celular dice qué se sortea, aunque la página todavía no tenga el sello", async () => {
  const { state, draw } = await noche(undefined);
  state.app.frozen = state.app.drawn = null;
  const comun = { personas: 8, premios: 5, orden: false, resultado: Promise.resolve(undefined), deAUno: true, premio: CINCO };
  void draw.showALaPar(comun).cancelar();
  expect(tarjeta()).toContain("Gorra");
  expect(tarjeta()).not.toContain("Bici");
  document.querySelectorAll(".game-card").forEach((x) => x.remove());
  void draw.showALaPar({ ...comun, todos: true }).cancelar();
  expect(tarjeta()).toContain("Bici, Termo, Taza y 2 más");
});

it("dos de a uno y los tres que faltan juntos: ganan esos tres, sin quienes ya ganaron, y el resultado queda entero", async () => {
  const { avisos, state, draw } = await noche(1);
  draw.siguientePremio();
  expect(await juega(1)).toMatchObject({ ganan: ["Beto"], lugar: 4 });
  h.terminar();
  const sellado = JSON.stringify([state.app.frozen, state.app.drawn?.winners]);
  draw.siguientePremio(true);
  expect(tarjeta()).toContain("Ganan 3 en este juego");
  expect(tarjeta()).toContain("Bici, Termo y Taza");
  // Quienes ya ganaron se nombran, y a quienes van a ganar no.
  expect(tarjeta()).toContain("Hugo y Beto");
  for (const x of ["Carla", "Ana", "Eva"]) expect(tarjeta()).not.toContain(x);
  const s = await juega(2);
  expect(s.ganan).toEqual(["Carla", "Ana", "Eva"]);
  // El cartel, las medallas y las argollas siguen la cuenta de la tarjeta: ya salieron el 1 y el 2, y Bici, el mayor, es el 5.
  expect(s.numeros).toEqual([5, 4, 3]);
  expect(s.nombres).toEqual(["Ana", "Carla", "Dani", "Eva", "Fito", "Gabi"]);
  expect(s.lugar).toBeNull();
  expect(avisos).toEqual([["empieza", 2], ["mostro", 2], ["empieza", 3, true]]);
  expect(state.app.drawn).toMatchObject({ revelados: 2 });
  h.terminar();
  expect(avisos.at(-1)).toEqual(["mostro", 5]);
  expect(state.app.drawn).toMatchObject({ revelados: 5, juntosDesde: 2 });
  expect(JSON.stringify([state.app.frozen, state.app.drawn?.winners])).toBe(sellado);
  const pagina = document.getElementById("winner-cards")?.textContent ?? "";
  for (const x of ["Carla", "Ana", "Eva", "Beto", "Hugo"]) expect(pagina).toContain(x);
  // Ya no queda ninguno: la página ofrece compartir.
  expect(document.getElementById("btn-proof")?.style.display).toBe("");
});

it("Ver de nuevo repite los mismos shows: los de a uno en su orden, y los demás juntos", async () => {
  const { state, draw } = await noche(5);
  (state.app.drawn as { juntosDesde?: number }).juntosDesde = 2;
  draw.verDeNuevo();
  for (const [n, ganan] of [[1, ["Hugo"]], [2, ["Beto"]], [3, ["Carla", "Ana", "Eva"]]] as const) {
    expect((await juega(n)).ganan).toEqual(ganan);
    h.terminar();
  }
  await vi.advanceTimersByTimeAsync(0);
  expect(h.jugados).toHaveLength(3);
});

it("con premios iguales también: primero el que se vio solo, y después los demás", async () => {
  const { state, draw } = await noche(5, "Llavero");
  (state.app.drawn as { juntosDesde?: number }).juntosDesde = 1;
  draw.verDeNuevo();
  expect((await juega(1)).ganan).toEqual(["Carla"]);
  h.terminar();
  // Acá el orden en que salen es el del comprobante: el 1 ya salió.
  expect(await juega(2)).toMatchObject({ ganan: ["Ana", "Eva", "Beto", "Hugo"], numeros: [2, 3, 4, 5] });
  h.terminar();
  expect(state.numeroDelPremio(0)).toBe(1);
});

it("todos en un juego se repite en un juego, y la tarjeta dice cuántos ganan y qué", async () => {
  const { draw } = await noche(undefined, "Llavero", true);
  draw.verDeNuevo();
  expect(tarjeta()).toMatch(/Ganan 5 en este juego\s*Llavero$|Ganan 5 en este juego\s*Llavero[^x]/);
  expect((await juega(1)).ganan).toEqual(["Carla", "Ana", "Eva", "Beto", "Hugo"]);
});

it("con premios distintos en un juego la tarjeta los dice como la ventana: el 1, que en lo sellado va último, primero", async () => {
  const { state, draw } = await noche(undefined, CINCO, true);
  draw.verDeNuevo();
  expect(tarjeta()).toContain("Gorra, Libro, Taza y 2 más");
  // El juego y quién gana qué no cambian.
  expect((await juega(1)).ganan).toEqual(["Carla", "Ana", "Eva", "Beto", "Hugo"]);
  // El celular de quien mira dice lo mismo, también antes de tener el sello.
  state.app.frozen = state.app.drawn = null;
  document.querySelectorAll(".game-card").forEach((x) => x.remove());
  void draw.showALaPar({ personas: 8, premios: 5, orden: false, resultado: Promise.resolve(undefined), deAUno: false, todos: true, premio: CINCO }).cancelar();
  expect(tarjeta()).toContain("Gorra, Libro, Taza y 2 más");
});

it("la ruleta con los que faltan gira una sola vez con una flecha por premio, no lleva a quienes ya ganaron y promete lo que dura", async () => {
  const { state, draw } = await noche(2);
  state.app.game = "wheel";
  const juegos = await import("./juego-por-premio");
  juegos.empezarLosPremios(CINCO, 5, NOMBRES.length);
  draw.siguientePremio();
  const uno = await juega(1);
  expect(uno.nombres).toHaveLength(8);
  h.terminar();
  draw.siguientePremio(true);
  const dos = await juega(2);
  expect(dos.nombres).toHaveLength(5);
  expect(dos.ganan).toEqual(["Carla", "Ana"]);
  // Lo de más es solo lo que separa a un tinkazo del otro.
  expect(dos.dura).toBe(uno.dura + 1);
  h.terminar();
  // Terminado el juego vuelve a mandar el resultado.
  expect(state.paceSeconds("normal")).toBe(uno.dura);
});

it("la ruleta gira una sola vez si ganan todos los que quedan, y eso es lo que se promete", async () => {
  const { state, draw } = await noche(3);
  state.app.frozen = { ...state.app.frozen, names: NOMBRES.slice(0, 5) } as never;
  state.app.drawn = { ...state.app.drawn, winners: [2, 0, 4, 1, 3] } as never;
  state.app.game = "wheel";
  (await import("./juego-por-premio")).empezarLosPremios(CINCO, 5, 5);
  draw.siguientePremio(true);
  const s = await juega(1);
  expect([s.nombres, s.ganan].map((x) => x.length)).toEqual([2, 2]);
  expect(s.dura).toBe(state.PACES.normal + state.CUENTA_SECONDS);
});

it("con uno solo por mostrar, los que faltan son ese: sale como siempre", async () => {
  const { avisos, state, draw } = await noche(4);
  draw.siguientePremio(true);
  expect(await juega(1)).toMatchObject({ ganan: ["Carla"], lugar: 1 });
  expect(avisos).toEqual([["empieza", 5]]);
  h.terminar();
  expect(state.app.drawn?.juntosDesde).toBeUndefined();
});

it("Verlo de nuevo vuelve a la escena con los que faltan para sacar juntos, y con uno solo por salir no", async () => {
  const { state, draw } = await noche(2);
  const puestos: Array<(() => void) | null | undefined> = [];
  const { ponerPantallaDelShow } = await import("./show/enganche");
  ponerPantallaDelShow({ gente: () => () => true, tarjeta: () => undefined, empieza: () => undefined, termina: () => undefined, noEstaba: () => undefined, amigo: () => true, resultado: (_s, r) => (puestos.push(r.losQueFaltan), true) });
  try {
    draw.verDeNuevoElLugar(3);
    expect((await juega(1)).ganan).toEqual(["Beto"]);
    h.terminar();
    expect(puestos).toHaveLength(1);
    // El toque saca a los tres que faltan en un juego.
    puestos[0]?.();
    expect((await juega(2)).ganan).toEqual(["Carla", "Ana", "Eva"]);
    h.terminar();
    state.app.drawn = { ...state.app.drawn, revelados: 4, juntosDesde: undefined } as never;
    draw.verDeNuevoElLugar(3);
    await juega(3);
    h.terminar();
    expect(puestos.at(-1)).toBeNull();
  } finally {
    ponerPantallaDelShow(null);
  }
});
