// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { bytes32, eventoDePrueba, planear, sellar, sortear } from "../evento-v3/ayuda-de-pruebas";
import { listaDeLaTanda } from "../evento-v3/en-pantalla";
import { leerCuadro, resultadoDe, salioElNumero, type EventoV3 } from "../evento-v3/estado";
import { personaDe } from "../evento-v3/personas";
import deployments from "../stellar/deployments.json";
import type { Frozen } from "../state";
import { SIGUIENTE_PREMIO } from "./lo-que-sigue";

/**
 * Un sorteo, un contrato (issue 763). La pantalla juega un sorteo entero y acá se anota, una por una, cada llamada que sale
 * de ella: al contrato, a Mis sorteos, al comprobante, al contador y a la red.
 *
 * Con la v2 la lista está escrita entera, como era antes de que la pantalla supiera de la v3: una de más, de menos o con otro
 * dato no pasa. Va por destino, en el orden de cada uno: entre destinos distintos el orden depende de qué módulo baja antes. Con
 * una tanda de un evento de la v3, ninguna sale hacia la v2: ni al contrato, ni a Mis sorteos, ni al comprobante.
 */

vi.setConfig({ testTimeout: 60_000 });

const V = JSON.parse(readFileSync(join(process.cwd(), "docs/vectors.json"), "utf8")) as {
  list: string[];
  list_hash: string;
  quicknet: { round: number; signature: string; randomness: string };
  cases: { k: number; winners: number[] }[];
};
const TRES = V.cases.find((c) => c.k === 3)?.winners ?? [];
const TX = "cd".repeat(32);
const SELLO = "ab".repeat(32);

const h = vi.hoisted(() => ({
  llamadas: [] as unknown[][],
  fin: null as null | (() => void),
  shows: [] as { names: string[]; winners: number[] }[],
  /** Si cada tarjeta de cómo se juega habló de un orden de turnos. */
  ordenes: [] as unknown[],
  aMano: false,
  campana: false,
  /** Cuántas veces la cuenta de la tanda no baja. */
  sinCuenta: 0,
}));
/** Lo que se manda, sin lo que no viaja: las funciones se sacan y los números grandes van como texto. */
const plano = (x: unknown): unknown => JSON.parse(JSON.stringify(x, (_k, v: unknown) => (typeof v === "bigint" ? `${v}n` : v instanceof Uint8Array ? `bytes(${v.length})` : v)) ?? "null");
const anota =
  <T>(que: string, devuelve: T) =>
  (...con: unknown[]): T => {
    h.llamadas.push([que, ...con.filter((x) => typeof x !== "function").map(plano)]);
    return devuelve;
  };

vi.mock("../stellar/contract", () => ({ getClient: async () => anota("getClient", {})(), server: {}, accountOnRpc: async () => anota("accountOnRpc", true)() }));
vi.mock("./anchor", () => ({
  cuentaPatrocinada: async () => true,
  drawOnChain: async (...a: unknown[]) => anota("drawOnChain", { winners: [...TRES], randomness: V.quicknet.randomness, txHash: TX })(...a),
  sealOnChain: async (...a: unknown[]) => anota("sealOnChain", {})(...a),
  readDraw: async (...a: unknown[]) => anota("readDraw", null)(...a),
  existenciaDelSorteo: async (...a: unknown[]) => anota("existenciaDelSorteo", "existe")(...a),
  escribirError: async (estado: HTMLElement, e: unknown) => {
    estado.textContent = (e as Error).message;
  },
  anchorErrorText: () => "",
  limpiarDetalle: () => undefined,
  showTxStatus: () => undefined,
  stepLabel: (paso: string) => paso,
}));
vi.mock("./bajar-la-tanda", () => ({
  adelantarLaTanda: async () => undefined,
  bajarLaTanda: async () => {
    if (h.sinCuenta-- > 0) throw new TypeError("no bajó la cuenta de la tanda");
    return import("./tanda-en-pantalla");
  },
}));
/** Con `vistos` va la hora en que se jugó, que cambia en cada corrida: se mira que sea la de ahora, y no entra en la comparación (#955). */
const sinLaHora = ({ jugadoAt, ...fila }: Record<string, unknown>): unknown => ({ ...fila, ...((fila.vistos === undefined) === (jugadoAt === undefined) && Math.abs(Number(jugadoAt ?? Date.now() / 1000) - Date.now() / 1000) < 120 ? {} : { jugadoAt: jugadoAt ?? "falta" }) });
vi.mock("./history", () => ({ remember: (fila: Record<string, unknown>) => anota("remember", undefined)(sinLaHora(fila)), renderHistory: anota("renderHistory", undefined) }));
vi.mock("../protocol/proof", async (orig) => ({ ...(await orig<typeof import("../protocol/proof")>()), proofUrl: async (p: unknown) => anota("proofUrl", "https://comprobante.example/#1")(p) }));
vi.mock("../contar", () => ({ contar: anota("contar", false), contarPractica: () => undefined, errorContable: (c: string) => c, refDe: anota("refDe", { ref: 1 }) }));
vi.mock("./compartir", () => ({ abrirSorteo: anota("abrirSorteo", undefined) }));
vi.mock("../campana/en-curso", async (orig) => ({
  ...(await orig<typeof import("../campana/en-curso")>()),
  esSorteoDeCampana: () => h.campana,
  campanaDeLaLista: () => (h.campana ? {} : null),
}));
vi.mock("./pagos-resultado", () => ({ mostrarPagosDelResultado: anota("mostrarPagosDelResultado", undefined) }));
vi.mock("./campana-resultado-real", () => ({ alRevelarReal: anota("alRevelarReal", undefined) }));
vi.mock("./qr", () => ({ pintarQrDelComprobante: async (_img: unknown, enlace: string) => anota("pintarQrDelComprobante", true)(enlace) }));
vi.mock("../stellar/monedas-eventos", () => ({ acreditarEnSegundoPlano: anota("acreditarEnSegundoPlano", undefined) }));
vi.mock("./proteger-flujo", () => ({ pideProtegerLaCuenta: async () => false, protegerLaCuenta: async () => false }));
vi.mock("./siguiente", () => ({ actualizarPaso: () => undefined, verError: () => undefined }));
vi.mock("../protocol/drand", () => ({ decompressG1: () => new Uint8Array(96) }));
vi.mock("../protocol/quicknet", async (orig) => ({
  ...(await orig<typeof import("../protocol/quicknet")>()),
  fetchRound: async (ronda: number) => anota("fetchRound", { round: V.quicknet.round, signature: V.quicknet.signature })(ronda),
}));
vi.mock("../protocol/firma", () => ({ verifyRoundAsync: async () => true }));
vi.mock("./freeze", () => ({ rotarJuego: () => undefined, secondsToRound: () => 0, unfreeze: () => undefined, alElegirDespuesDelResultado: () => undefined, irAlSelectorParaOtro: () => undefined, juegoParaVerDeNuevo: () => undefined, marcarShow: () => undefined, pintarNotaDelJuego: () => undefined }));
vi.mock("./pantalla-completa", () => ({ pedirPantallaCompleta: () => undefined, soltarPantallaCompleta: () => undefined }));
vi.mock("./gamecard", () => ({ CARD_SECONDS: 3.5, showGameCard: (...a: unknown[]) => (h.ordenes.push(a[7]), null) }));
vi.mock("./wallet-ui", () => ({ currentSession: () => ({ address: "GAAA", ...(h.aMano ? { aMano: true } : {}) }) }));
vi.mock("./leyenda", () => ({ pintarLeyenda: () => undefined }));
vi.mock("./participants", () => ({ setList: () => undefined, listaVinoDeLuma: () => false }));
vi.mock("./logo-sorteo", () => ({ pintarLogoEnElResultado: () => undefined, quitarLogoDelResultado: () => undefined }));
vi.mock("./pantalla", () => ({ mostrarResultado: async (enlace: unknown) => anota("mostrarResultado", undefined)(await enlace) }));
vi.mock("../games/engine", () => ({ usePixi: () => true }));
vi.mock("../games/pixi", () => ({
  playPixi: async (_juego: unknown, names: string[], winners: number[], _numero: unknown, fin: () => void) => {
    h.shows.push({ names: [...names], winners: [...winners] });
    h.fin = fin;
    return true;
  },
}));
vi.mock("../games/lore", () => ({ loreFor: () => null }));
vi.mock("../games/overlay", () => ({ seguirEnPantallaCompleta: () => undefined }));
vi.mock("../music", () => ({ startMusic: () => undefined, stopMusic: () => undefined }));
vi.mock("../sound", () => ({ beep: () => undefined, note: () => undefined, sonidoDelJuego: () => "" }));
vi.mock("../enlace-corto", () => ({ acortar: async (enlace: string) => anota("acortar", "")(enlace), alAcortar: () => undefined, cortoGuardado: () => null, ponerLogoDeRuta: () => undefined, rutaDe: () => "" }));

const pagina = readFileSync(join(process.cwd(), "index.html"), "utf8");
const el = (id: string): HTMLElement => document.getElementById(id) as HTMLElement;

/** El show que no llega cuenta 3, 2, 1 antes de decir quién ganó (#955). Acá no se mira esa espera: se la da por hecha. */
document.addEventListener("tinkazo:contar", (e) => {
  e.preventDefault();
  (e as CustomEvent<() => void>).detail();
});

beforeEach(() => {
  vi.resetModules();
  h.llamadas.length = 0;
  h.shows.length = 0;
  h.ordenes.length = 0;
  h.fin = null;
  h.aMano = false;
  h.campana = false;
  h.sinCuenta = 0;
  history.replaceState(null, "", "/");
  sessionStorage.clear();
  localStorage.clear();
  vi.stubGlobal("fetch", vi.fn(async (x: unknown) => {
    anota("fetch", undefined)(String(x));
    throw new TypeError("sin red");
  }));
  Element.prototype.scrollIntoView = () => undefined;
  document.body.innerHTML = new DOMParser().parseFromString(pagina, "text/html").body.innerHTML;
});

type Draw = typeof import("./draw");
type App = typeof import("../state").app;
const LARGO = { timeout: 30_000 };

/** La sala termina de ver el show número `n`. */
async function terminarElShow(n: number): Promise<void> {
  await vi.waitFor(() => expect(h.shows.length).toBe(n), LARGO);
  await vi.waitFor(() => expect(h.fin).not.toBeNull(), LARGO);
  const fin = h.fin;
  h.fin = null;
  fin?.();
}
/**
 * Pone la lista cerrada en la pantalla, la sortea y muestra todos sus lugares, uno por show. `antesDeTerminar`: lo que tiene que
 * haber pasado mientras la sala mira el primero, para que cada corrida vaya en el mismo orden.
 */
async function jugar(frozen: Frozen, antesDeTerminar: (app: App) => void = () => undefined): Promise<{ d: Draw; app: App }> {
  const { app } = await import("../state");
  app.drawn = null;
  app.frozen = frozen;
  const d = await import("./draw");
  const sorteo = d.draw();
  await vi.waitFor(() => expect(h.shows.length).toBe(1), LARGO);
  await vi.waitFor(() => antesDeTerminar(app), LARGO);
  await terminarElShow(1);
  await sorteo;
  const { winners, revelados } = app.drawn as unknown as { winners: number[]; revelados?: number };
  for (let n = 2; revelados !== undefined && n <= winners.length; n++) {
    d.siguientePremio();
    // Con una sola persona sin premio no hay show: gana sola, y el lugar sale en el momento.
    if (app.drawn && (app.drawn as { revelados?: number }).revelados === n) continue;
    await terminarElShow(n);
  }
  return { d, app };
}
/** Lo que se toca con el resultado a la vista: copiar el mensaje, compartir, ponerlo en grande y rehacer la cuenta. */
async function tocarTodo(d: Draw): Promise<void> {
  Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText: async (texto: string) => anota("clipboard", undefined)(texto) } });
  await d.copySummary(el("btn-copy") as HTMLButtonElement);
  d.shareProof();
  d.mostrarGrande();
  await d.reverify();
}
/** Las llamadas por destino, cuando no sale ninguna más: `cuantas` ya salieron, y dos miradas seguidas dan lo mismo. */
async function porDestino(cuantas: number): Promise<Record<string, unknown[][]>> {
  await vi.waitFor(() => expect(h.llamadas.length).toBeGreaterThanOrEqual(cuantas), LARGO);
  let antes = -1;
  await vi.waitFor(
    () => {
      const igual = h.llamadas.length === antes;
      antes = h.llamadas.length;
      expect(igual).toBe(true);
    },
    { ...LARGO, interval: 200 },
  );
  const salen: Record<string, unknown[][]> = {};
  for (const [que, ...con] of h.llamadas) (salen[que as string] ??= []).push(con);
  return salen;
}
const cuantasSon = (x: Record<string, unknown[][]>): number => Object.values(x).reduce((n, l) => n + l.length, 0);

/* --------------------------------------------------------------------- la v2 */

const PREMIO = "1.er premio: Bici, 2.º premio: Termo, 3.er premio: Taza";
const RONDA = V.quicknet.round;
const ENLACE = "https://comprobante.example/#1";
const deLaV2 = (extra: Partial<Frozen> = {}): Frozen => ({ names: [...V.list], listHash: V.list_hash, ts: 1, at: "", prize: PREMIO, round: RONDA, numWinners: 3, ...extra });

const GANAN = ["Ana Vargas", "Miguel Arce", "Carlos Choque"];
const CONTRATO_V2 = deployments.testnet.contractId;
const FILA = { organizer: "GAAA", listHash: V.list_hash, count: 18, numWinners: 3, round: RONDA, sealedAt: 1, prize: PREMIO, winners: GANAN };
const CON_NUMERO = { id: "7", contract: CONTRATO_V2 };
const COMPROBANTE = { v: 2, names: V.list, round: RONDA, sealedAt: 1, prize: PREMIO, signature: V.quicknet.signature };
const ANCLADO = { net: "testnet", ...CON_NUMERO };
const REF = { net: "testnet", contract: CONTRATO_V2, id: "7n" };
const COMPARTE = { enlace: ENLACE, ganadores: GANAN, total: 18, gente: V.list, personas: 18, premio: PREMIO, fecha: 1 };
const veces = <T>(n: number, x: T): T[] => Array.from({ length: n }, () => x);

// Solo la tercera URL tiene el plan completo. Guardar después conserva el mismo show.
const SHOW = { show: "1:race.2:race.1:race.0" };
const enlaces = <T extends typeof COMPROBANTE>(p: T) => [[p], [p], [{ ...p, ...SHOW }]];

/** El día del sello de prueba (el segundo 1), que cambia con la zona de la máquina. */
const SU_DIA = new Intl.DateTimeFormat("es", { day: "numeric", month: "long" }).format(new Date(1000));

/** Un sorteo sellado que se graba mientras la sala mira. */
const CON_SELLO = {
  fetchRound: [[RONDA]],
  drawOnChain: [["7n", "bytes(96)", { pagarConMiCuenta: false }]],
  remember: [
    [{ ...FILA, ...CON_NUMERO, porGrabar: true, vistos: 0 }],
    [{ ...FILA, ...CON_NUMERO, porGrabar: false, drawTx: TX }],
    // Cuántos premios vio la sala: uno más con cada show (#955).
    ...[1, 2, 3].map((vistos) => [{ ...FILA, ...CON_NUMERO, porGrabar: false, drawTx: TX, proof: ENLACE, vistos }]),
  ],
  renderHistory: veces(3, ["GAAA"]),
  proofUrl: enlaces({ ...COMPROBANTE, ...ANCLADO, stx: SELLO, dtx: TX }),
  pintarQrDelComprobante: veces(3, [ENLACE]),
  contar: [
    ["draw_confirmed", { network: "testnet" }],
    ["share", { channel: "copy" }, { ref: 1 }],
    ["share", { channel: "qr_big" }, { ref: 1 }],
  ],
  acreditarEnSegundoPlano: [["GAAA", "primer_sorteo"]],
  // Una por cada vez que se arma lo que se comparte: al pintar cada premio, al compartir y al contarlo.
  refDe: veces(7, [REF]),
  clipboard: [[`Mirá cómo salió el sorteo de prueba del ${SU_DIA}\n${ENLACE}`]],
  abrirSorteo: [[{ ...COMPARTE, numero: "7", red: "testnet", ref: { ref: 1 } }, "es", { corto: true }]],
  mostrarResultado: [[ENLACE]],
};

/** Un sorteo que siguió sin sello: nada va al contrato, y todo lo demás lo dice. */
const SIN_SELLO = {
  fetchRound: [[RONDA]],
  remember: [1, 2, 3].map((vistos) => [{ ...FILA, sinSello: true, proof: ENLACE, vistos }]),
  renderHistory: veces(3, ["GAAA"]),
  // Sin contrato, cuántos ganaron lo lleva el comprobante.
  proofUrl: enlaces({ ...COMPROBANTE, sinSello: true, numWinners: 3 }),
  contar: [
    ["share", { channel: "copy" }, null],
    ["share", { channel: "qr_big" }, null],
  ],
  clipboard: [[`Mirá cómo salió el sorteo sin guardar del ${SU_DIA}\n${ENLACE}`]],
  abrirSorteo: [[{ ...COMPARTE, sinSello: true }, "es", { corto: true }]],
  mostrarResultado: [[ENLACE]],
};

/** Con la billetera propia, antes de tocar Guardar el sorteo. */
const A_MANO = {
  fetchRound: [[RONDA]],
  remember: [[{ ...FILA, ...CON_NUMERO, porGrabar: true, vistos: 0 }], ...[1, 2, 3].map((vistos) => [{ ...FILA, ...CON_NUMERO, porGrabar: true, proof: ENLACE, vistos }])],
  renderHistory: veces(3, ["GAAA"]),
  proofUrl: enlaces({ ...COMPROBANTE, ...ANCLADO }),
  refDe: veces(3, [REF]),
  pintarQrDelComprobante: veces(3, [ENLACE]),
};

describe("con la v2, las llamadas son las de siempre, una por una", () => {
  it("un sorteo con sello", async () => {
    const { d } = await jugar(deLaV2({ raffleId: 7n, sealTx: SELLO }), (app) => expect(app.drawn?.guardado).toBe(true));
    await tocarTodo(d);
    expect(await porDestino(cuantasSon(CON_SELLO))).toEqual(CON_SELLO);
    expect(h.shows.map((s) => s.winners.length)).toEqual([1, 1, 1]);
    expect(el("reverify-out").textContent).not.toBe("✗");
  });

  it("un sorteo que siguió sin sello", async () => {
    const { d } = await jugar(deLaV2({ sinSello: true }));
    await tocarTodo(d);
    expect(await porDestino(cuantasSon(SIN_SELLO))).toEqual(SIN_SELLO);
  });

  it("con la billetera propia, al contrato recién se le habla con Guardar el sorteo", async () => {
    h.aMano = true;
    const { d } = await jugar(deLaV2({ raffleId: 7n }));
    expect(await porDestino(cuantasSon(A_MANO))).toEqual(A_MANO);
    await vi.waitFor(() => expect(el("btn-draw").textContent).toBe("Guardar el sorteo"), LARGO);
    h.llamadas.length = 0;
    await d.draw();
    const GUARDA = {
      readDraw: [["7n"]],
      drawOnChain: CON_SELLO.drawOnChain,
      contar: [["draw_confirmed", { network: "testnet" }]],
      acreditarEnSegundoPlano: [["GAAA", "primer_sorteo"]],
      proofUrl: [[{ ...COMPROBANTE, ...ANCLADO, dtx: TX, ...SHOW }]],
      refDe: [[REF]],
      pintarQrDelComprobante: [[ENLACE]],
      remember: [[{ ...FILA, ...CON_NUMERO, porGrabar: false, drawTx: TX, proof: ENLACE, vistos: 3 }]],
      renderHistory: [["GAAA"]],
    };
    expect(await porDestino(cuantasSon(GUARDA))).toEqual(GUARDA);
  });
});

/* --------------------------------------------------------------------- la v3 */

const PREMIOS = ["Bici", "Termo", "Taza", "Libro"];
/** Doce personas, algunas con varias participaciones. Los nombres son inventados. */
const PERSONAS = ["Ana (1/3)", "Ana (2/3)", "Ana (3/3)", "Beto", "Nora (1/2)", "Nora (2/2)", "Rita", "Saúl", "Inés (1/3)", "Inés (2/3)", "Inés (3/3)", "Teo", "Lía", "Hugo"];

/** La segunda tanda de una noche: una persona ya ganó, otra se fue y llegó una más. Con `sirve`, la primera noche que cumpla. */
function segundaTanda(sirve: (e: EventoV3) => boolean): { e: EventoV3; frozen: Frozen } {
  for (let n = 1; n < 400; n++) {
    let e = leerCuadro(eventoDePrueba(PREMIOS, false, bytes32(n)), PERSONAS.join("\n")).evento;
    e = sortear(e, { premios: [4] });
    e = leerCuadro(e, [...PERSONAS.filter((p) => p !== "Lía"), "Olga"].join("\n")).evento;
    e = sellar(e, planear(e, { premios: [1, 2, 3] }));
    const listo = salioElNumero(e, 2, V.quicknet.randomness);
    // El número del sorteo de mentira es el de los casos de prueba, con su firma de verdad.
    if (sirve(listo)) return { e: listo, frozen: { ...listaDeLaTanda(e, 2), round: RONDA, ts: 1, at: "", prize: PREMIO } };
  }
  throw new Error("ninguna noche sirve");
}
const duenos = (e: EventoV3): (string | null)[] => (resultadoDe(e, 2)?.duenos ?? []).map((l) => (l === null ? null : (e.lista[l]?.nombre ?? "")));
/** La primera línea elegida de cada premio, sin mirar de quién es. */
const primeras = (e: EventoV3): string[] => (e.tandas[1]?.elegidas ?? []).slice(0, 3).map((l) => e.lista[l]?.nombre ?? "");
/** A alguien le tocaron dos premios: el segundo pasa a un suplente. */
const conSalto = (e: EventoV3): boolean => new Set(primeras(e).map(personaDe)).size < 3 && !duenos(e).includes(null);

/** Todo lo que puede salir con una tanda de la v3: traer el número y contar que se puso en grande. */
const DE_LA_V3 = { fetchRound: [[RONDA]], contar: [["share", { channel: "qr_big" }, null]], mostrarResultado: [[""]] };

describe("con una tanda de un evento de la v3, nada va a la v2", () => {
  it("no se lee, no se graba, no se anota ni se comparte nada", async () => {
    const { frozen } = segundaTanda(conSalto);
    const { d, app } = await jugar(frozen);
    await tocarTodo(d);
    expect(await porDestino(cuantasSon(DE_LA_V3))).toEqual(DE_LA_V3);
    expect(app.frozen?.raffleId).toBeUndefined();
    // La cuenta se rehace con la de la tanda, y da lo mismo.
    expect(el("reverify-out").textContent).not.toBe("✗");
    expect(el("reverify-out").textContent).not.toBe("");
  });

  it("si su cuenta no baja, el sorteo no queda mudo: dice el motivo y el mismo botón vuelve a probar", async () => {
    h.sinCuenta = 1;
    const { app } = await import("../state");
    app.drawn = null;
    app.frozen = segundaTanda(conSalto).frozen;
    const d = await import("./draw");
    await d.draw();
    const boton = el("btn-draw") as HTMLButtonElement;
    expect(boton.disabled).toBe(false);
    expect(boton.textContent).toBe("Reintentar el sorteo");
    expect(el("draw-status").textContent).toBe("no bajó la cuenta de la tanda");
    expect(app.drawn).toBeNull();
    expect(h.shows).toHaveLength(0);
    const otra = d.draw();
    await terminarElShow(1);
    await otra;
    expect((app.drawn as unknown as { winners: number[] }).winners).toHaveLength(3);
  });

  it("con la billetera propia tampoco, y no queda un botón que no hace nada", async () => {
    h.aMano = true;
    const { d } = await jugar(segundaTanda(conSalto).frozen);
    await d.draw();
    await tocarTodo(d);
    expect(await porDestino(cuantasSon(DE_LA_V3))).toEqual(DE_LA_V3);
    expect((el("btn-draw") as HTMLButtonElement).disabled).toBe(true);
    expect(el("grab-estado").textContent).toBe("");
  });

  it("gana quien dice el evento: juegan solo quienes pueden salir y nadie se lleva dos premios", async () => {
    const { e, frozen } = segundaTanda(conSalto);
    const { app } = await jugar(frozen);
    const ganan = app.drawn?.winners.map((i) => frozen.names[i]);
    expect(ganan).toEqual(duenos(e));
    expect(ganan).not.toEqual(primeras(e));
    expect(new Set(ganan?.map((n) => personaDe(n ?? ""))).size).toBe(3);
    // Quien ganó en la primera tanda y quien se fue no están en ningún show.
    const antes = personaDe(e.lista[resultadoDe(e, 1)?.duenos[0] ?? -1]?.nombre ?? "");
    for (const s of h.shows) {
      expect(s.names).not.toContain("Lía");
      expect(s.names.map(personaDe)).not.toContain(antes);
    }
    // Cada premio con su dueño, de a uno y del último al primero, como en la v2.
    expect(h.shows).toHaveLength(3);
    const tarjetas = [...document.querySelectorAll("#winner-cards .winner-card")].map((c) => c.textContent?.replace(/\s+/g, " ").trim() ?? "");
    ["Bici", "Termo", "Taza"].forEach((premio, i) => {
      expect(tarjetas[i]).toContain(premio);
      expect(tarjetas[i]).toContain(personaDe(duenos(e)[i] ?? ""));
    });
  });

  it("un premio que quedó sin dueño no se muestra, y los demás van con su dueño y no con el de al lado", async () => {
    // Quedan pocas personas con muchas participaciones, y dos suplentes no alcanzan. El que falta es el del medio.
    let noche: { e: EventoV3; frozen: Frozen } | null = null;
    for (let n = 1; n < 2_000 && !noche; n++) {
      const pocas = [...Array.from({ length: 8 }, (_, i) => `Ana (${i + 1}/8)`), "Beto", "Nora"];
      const armada = leerCuadro(eventoDePrueba(PREMIOS, false, bytes32(n)), pocas.join("\n")).evento;
      const e = sellar(armada, planear(armada, { premios: [1, 2, 3], suplentes: 2 }));
      const listo = salioElNumero(e, 1, V.quicknet.randomness);
      const de = resultadoDe(listo, 1)?.duenos ?? [];
      if (de[0] !== null && de[1] === null && de[2] !== null) noche = { e: listo, frozen: { ...listaDeLaTanda(e, 1), round: RONDA, ts: 1, at: "", prize: PREMIO } };
    }
    if (!noche) throw new Error("ninguna noche sirve");
    const { e, frozen } = noche;
    const de = (resultadoDe(e, 1)?.duenos ?? []).map((l) => (l === null ? null : personaDe(e.lista[l]?.nombre ?? "")));
    const { d, app } = await jugar(frozen);
    expect(app.drawn?.winners.map((i) => personaDe(frozen.names[i] ?? ""))).toEqual([de[0], de[2]]);
    const tarjetas = [...document.querySelectorAll("#winner-cards .winner-card")].map((c) => c.textContent ?? "");
    expect(tarjetas).toHaveLength(2);
    expect(tarjetas[0]).toContain("Bici");
    expect(tarjetas[0]).toContain(de[0]);
    expect(tarjetas[1]).toContain("Taza");
    expect(tarjetas[1]).toContain(de[2]);
    expect(tarjetas.join()).not.toContain("Termo");
    await d.reverify();
    expect(el("reverify-out").textContent).not.toBe("✗");
  });

  it("no ofrece lo que todavía no hay: ni comprobante, ni compartir, ni el QR, ni No está", async () => {
    await jugar(segundaTanda(conSalto).frozen);
    await porDestino(1);
    for (const id of ["btn-proof", "btn-copy", "btn-email", "btn-whatsapp", "qr-box"]) expect(el(id).style.display, id).toBe("none");
    for (const id of ["btn-email", "btn-whatsapp"]) expect(el(id).hasAttribute("href"), id).toBe(false);
    expect(el("btn-ver-en-vivo").hidden).toBe(true);
    expect(document.querySelector("#winner-cards [data-ausente]")).toBeNull();
    // Y no dice que se hizo sin sello.
    expect(el("sin-sello-nota").style.display).toBe("none");
    // La línea técnica nombra la tanda, y no una lista y unos puestos que no son los sellados.
    expect(el("proof").textContent).toMatch(/event=[0-9a-f]{24}…, batch=2$/);
    // Otro sorteo no se pinta como si faltaran lugares: las teclas del control de presentación lo tocarían.
    expect(el("btn-again-sin").matches(SIGUIENTE_PREMIO)).toBe(false);
  });

  it("una tanda donde salen todos es un sorteo común, aunque el premio diga Turnos o Amigo secreto", async () => {
    for (const nombre of ["Turnos de limpieza", "Amigo secreto"]) {
      vi.resetModules();
      h.shows.length = 0;
      h.fin = null;
      const armada = leerCuadro(eventoDePrueba([nombre, nombre], false, bytes32(3)), "Ana\nBeto").evento;
      const e = sellar(armada, planear(armada, { premios: [1, 2] }));
      const { app } = await jugar({ ...listaDeLaTanda(e, 1), round: RONDA, ts: 1, at: "", prize: nombre });
      expect(h.ordenes.length, nombre).toBeGreaterThan(0);
      expect(new Set(h.ordenes), nombre).toEqual(new Set([false]));
      // Con su juego y de a un premio. Un reparto muestra todo de una vez, y un Amigo secreto ni siquiera juega.
      expect(h.shows, nombre).toEqual([{ names: ["Ana", "Beto"], winners: [expect.any(Number)] }]);
      expect(app.drawn?.revelados, nombre).toBe(2);
      expect(document.querySelector("#winner-cards .amigo-lista"), nombre).toBeNull();
      expect(document.querySelector("#winner-cards [data-turno]"), nombre).toBeNull();
      expect(document.querySelectorAll("#winner-cards .winner-card").length, nombre).toBe(2);
    }
  });

  it("y en la v2 los mismos nombres siguen siendo un orden de turnos", async () => {
    await jugar(deLaV2({ raffleId: 7n, numWinners: V.list.length, prize: "Turnos de limpieza" }));
    expect(new Set(h.ordenes)).toEqual(new Set([true]));
    expect(h.shows).toHaveLength(1);
  });

  it("no es el sorteo de una campaña, aunque su lista sea la de una", async () => {
    h.campana = true;
    await jugar(segundaTanda(conSalto).frozen);
    // Una campaña muestra todo en un solo show y le avisa a su sala.
    expect(h.shows).toHaveLength(3);
    expect((await porDestino(1)).alRevelarReal).toBeUndefined();
  });

  it("si la cuenta de la tanda no se puede hacer, no se inventa un resultado con la de la v2", async () => {
    const { frozen } = segundaTanda(conSalto);
    const { app } = await import("../state");
    app.drawn = null;
    app.frozen = { ...frozen, names: frozen.names.slice(1) };
    const { draw } = await import("./draw");
    await draw();
    expect(app.drawn).toBeNull();
    expect(h.shows).toHaveLength(0);
    expect(el("btn-draw").textContent).toBe("Reintentar el sorteo");
  });
});
