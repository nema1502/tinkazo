// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Issue #102: «Siguiente premio» de a un lugar.
 *
 * Con más de un lugar sellado, el primer show muestra solo el primer lugar y «Siguiente premio»
 * muestra el que sigue del mismo resultado, con su show, sin sellar de nuevo. Al terminar los
 * lugares sellados, vuelve a lo de hoy: sellar entre quienes quedan. La lógica pura de la
 * progresión se prueba acá; el flujo de la sala (qué muestra y cuándo no sella), con la pantalla.
 */

const V = JSON.parse(readFileSync(join(process.cwd(), "docs/vectors.json"), "utf8")) as {
  list: string[];
  list_hash: string;
  quicknet: { round: number; signature: string; randomness: string };
  cases: { k: number; winners: number[] }[];
};

const h = vi.hoisted(() => ({
  drawOnChain: vi.fn(),
  juego: vi.fn(),
  /** El lugar del show que el juego ve al arrancar (`lugarDelShow`, issue 424). */
  lugares: [] as unknown[],
  /** La lista con la que juega cada show, y el juego (issue #630: sin quienes ya ganaron, salvo la ruleta). */
  listas: [] as string[][],
  juegos: [] as unknown[],
  fin: null as null | (() => void),
  unfreeze: vi.fn(),
  fetchRound: vi.fn(),
  /** La tarjeta de cómo se juega (`showGameCard`): sus argumentos, y no se muestra. */
  tarjeta: vi.fn(),
  /** El sello es el de una campaña (`en-curso.ts`). */
  campana: false,
  /** El resultado en grande (`pantalla.ts`), cada vez que se abre. */
  grande: vi.fn(),
  /** Cada vez que se suelta la pantalla completa (`pantalla-completa.ts`). */
  soltar: vi.fn(),
  /** La bandera de los premios pagados, y cada vez que se pinta su panel (`pagos-resultado.ts`). */
  pagos: false,
  pagosMostrados: vi.fn(),
  /** Cada vez que el panel vuelve a mirar quiénes no están, sin armarse de nuevo (`mirarQuienesNoEstan`). */
  pagosRepasados: vi.fn(),
  /** Cada vez que se dibuja el QR del comprobante en la página (`qr.ts`). */
  qr: vi.fn(),
  /** La sala mostró el QR de quien mira (`hayEspectadores`), y a quién le escribe los lugares (`seguirLosLugares`). */
  espectadores: false,
  seguir: vi.fn(),
  /** Cada vez que se anota en Mis sorteos (`remember`), con las marcas de lugares por ver que había en ese momento. */
  anotado: vi.fn(),
  /** Cada vez que se anota quiénes no estaban en Mis sorteos (`anotarQuienNoEsta`): sus lugares. */
  ausentes: vi.fn(),
  premio: vi.fn(),
  /** Hay un enlace que la sala reescribe con cada lugar, también el de quien llega tarde (`hayEnlacesQueSiguenALaSala`). */
  enlacesTarde: false,
  /** Si el navegador dibuja con la placa (`games/webgl.ts`): con ella la ruleta puede encadenar giros. */
  webgl: false,
  /** Lo que promete cada show al arrancar (`paceSeconds`, en Normal). */
  promesas: [] as number[],
  /** Lo que se cuenta (`contar.ts`). */
  contar: vi.fn(),
}));

vi.mock("./anchor", () => ({
  cuentaPatrocinada: async () => true,
  drawOnChain: (...a: unknown[]) => h.drawOnChain(...a),
  escribirError: async (status: HTMLElement, e: unknown) => {
    status.textContent = (e as Error).message;
  },
  existenciaDelSorteo: async () => "existe",
  limpiarDetalle: () => undefined,
  readDraw: async () => null,
  showTxStatus: () => undefined,
  stepLabel: (paso: string) => paso,
}));
vi.mock("./sorteo-seguro", () => ({
  sortearConReintentos: async (o: { intentar: () => Promise<unknown> }) => ({ ok: true, valor: await o.intentar(), yaEstaba: false }),
  sorteoReintentable: () => false,
  avisoDelReintento: () => "drawTry",
}));
vi.mock("./proteger-flujo", () => ({ pideProtegerLaCuenta: async () => false, protegerLaCuenta: async () => false }));
vi.mock("../contar", () => ({ contar: (...a: unknown[]) => (h.contar(...a), false), contarPractica: () => undefined, errorContable: (c: string) => c, refDe: () => ({}) }));
vi.mock("./siguiente", () => ({ actualizarPaso: () => undefined, verError: () => undefined }));
vi.mock("../protocol/drand", () => ({ decompressG1: (s: string) => s }));
vi.mock("../protocol/quicknet", async (orig) => ({
  ...(await orig<typeof import("../protocol/quicknet")>()),
  fetchRound: (...a: unknown[]) => h.fetchRound(...a),
}));
vi.mock("../protocol/firma", () => ({ verifyRoundAsync: async () => true }));
vi.mock("./freeze", () => ({
  rotarJuego: () => undefined,
  secondsToRound: () => 0,
  unfreeze: (...a: unknown[]) => h.unfreeze(...a),
  alElegirDespuesDelResultado: () => undefined,
  irAlSelectorParaOtro: () => undefined,
  juegoParaVerDeNuevo: () => undefined,
  marcarShow: () => undefined,
  pintarNotaDelJuego: () => undefined,
}));
vi.mock("./pantalla-completa", () => ({ pedirPantallaCompleta: () => undefined, soltarPantallaCompleta: () => h.soltar() }));
vi.mock("../stellar/pagos-bandera", () => ({ pagosActivos: () => h.pagos }));
vi.mock("./pagos-resultado", () => ({ mostrarPagosDelResultado: () => h.pagosMostrados(), mirarQuienesNoEstan: () => h.pagosRepasados() }));
vi.mock("./gamecard", () => ({ CARD_SECONDS: 3.5, showGameCard: (...a: unknown[]) => h.tarjeta(...a) }));
vi.mock("./wallet-ui", () => ({ currentSession: () => ({ address: "GAAA" }) }));
vi.mock("./qr", () => ({
  pintarQrDelComprobante: async (...a: unknown[]) => {
    h.qr(...a);
    return true;
  },
}));
vi.mock("./leyenda", () => ({ pintarLeyenda: () => undefined }));
vi.mock("./participants", () => ({ setList: () => undefined, listaVinoDeLuma: () => false }));
vi.mock("./premios", () => ({ marcarSalio: () => undefined, olvidarSalieron: () => undefined, ponerPremio: (x: string) => void h.premio(x), sellarCon: (suyos: readonly string[]) => suyos.join(" + ") }));
vi.mock("./logo-sorteo", () => ({ pintarLogoEnElResultado: () => undefined, quitarLogoDelResultado: () => undefined }));
vi.mock("./history", () => ({ remember: (e: unknown) => void h.anotado(e, Object.keys(localStorage).filter((k) => k.startsWith("tinkazo.lugares-por-ver."))), renderHistory: () => undefined, anotarQuienNoEsta: (_lista: string, _ronda: number, lugares: number[]) => void h.ausentes(lugares) }));
vi.mock("./compartir", () => ({ abrirSorteo: () => undefined }));
vi.mock("./pantalla", () => ({ mostrarResultado: (...a: unknown[]) => h.grande(...a) }));
vi.mock("../campana/en-curso", async (orig) => ({
  ...(await orig<typeof import("../campana/en-curso")>()),
  esSorteoDeCampana: (raffleId: bigint | undefined) => h.campana && raffleId === 7n,
}));
vi.mock("./espectadores-de-la-sala", async (orig) => {
  const real = await orig<typeof import("./espectadores-de-la-sala")>();
  return { ...real, hayEspectadores: (...a: Parameters<typeof real.hayEspectadores>) => h.espectadores || real.hayEspectadores(...a), hayEnlacesQueSiguenALaSala: (...a: Parameters<typeof real.hayEspectadores>) => h.espectadores || h.enlacesTarde || real.hayEnlacesQueSiguenALaSala(...a) };
});
vi.mock("./corona-de-la-sala", () => ({
  marcarLaCorona: async () => 0,
  seguirMarcando: () => ({ todos: () => true, listo: Promise.resolve() }),
  seguirLosLugares: (...a: unknown[]) => {
    h.seguir(...a);
    return { todos: () => true, listo: Promise.resolve() };
  },
}));
vi.mock("./campana-resultado-real", () => ({ alRevelarReal: () => undefined }));
vi.mock("../stellar/monedas-eventos", () => ({ acreditarEnSegundoPlano: () => undefined }));
vi.mock("../games/engine", () => ({ usePixi: () => true }));
vi.mock("../games/webgl", () => ({ hasWebGL: () => h.webgl }));
vi.mock("../games/pixi", () => ({
  playPixi: async (g: unknown, nombres: string[], winners: number[], _b: unknown, fin: () => void) => {
    h.fin = fin;
    // Lo que el juego ve al arrancar: el estado de esta carga de módulos (las pruebas los recargan en cada caso).
    const { app, lugarDelShow, paceSeconds } = await import("../state");
    h.lugares.push(lugarDelShow());
    h.promesas.push(paceSeconds("normal"));
    h.listas.push([...nombres]);
    h.juegos.push(g);
    // Los ganadores, traducidos al puesto de la lista sellada: el show de un premio puede ir sin quienes ya ganaron
    // (issue #630), y su lista es otra. Los nombres de los vectores no se repiten.
    const sellada = app.frozen?.names ?? [];
    h.juego(winners.map((w) => sellada.indexOf(nombres[w] ?? "")));
    return true;
  },
}));
vi.mock("../games/lore", () => ({ loreFor: () => null }));
vi.mock("../games/overlay", () => ({ seguirEnPantallaCompleta: () => undefined }));
vi.mock("../music", () => ({ startMusic: () => undefined, stopMusic: () => undefined }));
vi.mock("../sound", () => ({ beep: () => undefined, note: () => undefined, sonidoDelJuego: () => "" }));
vi.mock("../enlace-corto", () => ({ acortar: async () => "", alAcortar: () => undefined, cortoGuardado: () => null, ponerLogoDeRuta: () => undefined, rutaDe: () => "" }));

const pagina = readFileSync(join(process.cwd(), "index.html"), "utf8");
const TX = "cd".repeat(32);
/** Un resultado de 3 lugares (la sala ve uno por vez). El orden de `winners` es el orden de los premios. */
const ESPERADOS = V.cases.find((c) => c.k === 3)?.winners ?? [];
const P1 = ESPERADOS[0] ?? -1;
const P2 = ESPERADOS[1] ?? -1;
const P3 = ESPERADOS[2] ?? -1;
const N1 = V.list[P1] ?? "";
const N2 = V.list[P2] ?? "";
const N3 = V.list[P3] ?? "";

/** Un sello confirmado con la lista y la ronda de los vectores, con la cantidad sellada de lugares. */
async function sellarCon(numWinners: number, prize = "Una pizza"): Promise<typeof import("../state")> {
  const state = await import("../state");
  state.app.drawn = null;
  state.app.frozen = { names: [...V.list], listHash: V.list_hash, ts: 1, at: "", prize, round: V.quicknet.round, numWinners, raffleId: 7n } as never;
  return state;
}

/** Lo que deja anotado el motor cuando un juego llega al estadio (`games/pixi/index.ts`). */
const enElEstadio = (): void => void ((document.getElementById("stadium") as HTMLElement).dataset.juego = "race");
const cards = (): string => document.getElementById("winner-cards")?.textContent ?? "";

beforeEach(() => {
  vi.resetModules();
  history.replaceState(null, "", "/");
  h.drawOnChain.mockReset().mockResolvedValue({ winners: ESPERADOS, randomness: V.quicknet.randomness, txHash: TX });
  h.juego.mockReset();
  h.lugares = [];
  h.listas = [];
  h.juegos = [];
  h.unfreeze.mockReset();
  h.fin = null;
  h.campana = false;
  h.grande.mockReset();
  h.soltar.mockReset();
  h.pagos = false;
  h.pagosMostrados.mockReset();
  h.espectadores = false;
  h.seguir.mockReset();
  h.anotado.mockReset();
  h.enlacesTarde = false;
  localStorage.clear();
  h.webgl = false;
  h.promesas = [];
  h.contar.mockReset();
  h.qr.mockReset();
  h.tarjeta.mockReset().mockReturnValue(null);
  h.fetchRound.mockReset().mockResolvedValue({ round: V.quicknet.round, signature: V.quicknet.signature });
  Element.prototype.scrollIntoView = () => undefined;
  document.body.innerHTML = new DOMParser().parseFromString(pagina, "text/html").body.innerHTML;
});

describe("la lógica pura de la progresión de lugares", () => {
  const w = [10, 3, 7];
  it("el lugar que sigue avanza de a uno, en el orden de `winners`", async () => {
    const { lugarQueSigue } = await import("./draw");
    expect(lugarQueSigue(w, 0)).toEqual({ indice: 0, lugar: 1, total: 3 });
    expect(lugarQueSigue(w, 1)).toEqual({ indice: 1, lugar: 2, total: 3 });
    expect(lugarQueSigue(w, 2)).toEqual({ indice: 2, lugar: 3, total: 3 });
  });

  it("sin lugares por mostrar, «Siguiente premio» vuelve a sellar entre quienes quedan", async () => {
    const { lugarQueSigue, lugaresSinMostrar } = await import("./draw");
    expect(lugarQueSigue(w, 3)).toBeNull();
    expect(lugarQueSigue(w, 99)).toBeNull();
    expect(lugaresSinMostrar(w, 3)).toBe(0);
    expect(lugaresSinMostrar(w, 99)).toBe(0);
  });

  it("sin la progresión en marcha no hay lugar que seguir: es el comportamiento de antes", async () => {
    const { lugarQueSigue, lugaresSinMostrar } = await import("./draw");
    expect(lugarQueSigue(w, undefined)).toBeNull();
    expect(lugaresSinMostrar(w, undefined)).toBe(0);
  });

  it("con un solo lugar sellado no hay progresión: se muestra y se pasa al próximo sello", async () => {
    const { lugarQueSigue } = await import("./draw");
    expect(lugarQueSigue([9], 0)).toBeNull();
    expect(lugarQueSigue([9], 1)).toBeNull();
  });

  it("sin un sorteo sellado, ningún lugar dice premio", async () => {
    const { premioDelLugar } = await import("./draw");
    expect(premioDelLugar(1)).toBe("");
    expect(premioDelLugar(2)).toBe("");
  });

  it("con un premio por lugar sellado, cada lugar dice el suyo y uno sin premio no dice nada", async () => {
    await sellarCon(3, "1.er premio: Bici, 3.er premio: Libro");
    const { premioDelLugar } = await import("./draw");
    expect([1, 2, 3].map(premioDelLugar)).toEqual(["Bici", "", "Libro"]);
  });

  it("con un solo premio para todos, ningún lugar dice premio, como antes", async () => {
    await sellarCon(3);
    const { premioDelLugar } = await import("./draw");
    expect(premioDelLugar(2)).toBe("");
  });
});

describe("la pantalla nueva del show, al empezar", () => {
  it.each([["en un sorteo de siempre", false, true], ["en el de una campaña, donde el premio llega a la cuenta", true, undefined]] as const)("%s sabe si cada quien va a llevar su No está", async (_, deCampana, conNoEsta) => {
    h.campana = deCampana;
    await sellarCon(3);
    const { ponerPantallaDelShow } = await import("./show/enganche"), empieza = vi.fn();
    document.body.dataset.mundo = "1";
    ponerPantallaDelShow({ gente: () => () => true, tarjeta: () => undefined, empieza, termina: () => undefined, resultado: () => false, noEstaba: () => undefined, amigo: () => false });
    try {
      const { draw } = await import("./draw");
      await draw();
      await vi.waitFor(() => expect(empieza).toHaveBeenCalled());
      expect(empieza.mock.calls[0]?.[0].conNoEsta).toBe(conNoEsta);
    } finally {
      ponerPantallaDelShow(null);
      delete document.body.dataset.mundo;
    }
  });
});

describe("un sello con tres lugares y un premio por lugar", () => {
  it("la línea del lugar y la tarjeta dicen el premio del lugar que la sala está viendo, del último al primero (issue #630)", async () => {
    await sellarCon(3, "1.er premio: Bici, 2.º premio: Termo, 3.er premio: Libro");
    const { draw, siguientePremio } = await import("./draw");
    await draw();
    await vi.waitFor(() => expect(h.juego).toHaveBeenCalled());
    // Con premios distintos el primer show es el del lugar 3, con quien lo ganó en el comprobante.
    expect(h.juego).toHaveBeenCalledWith([P3]);
    h.fin?.();
    await vi.waitFor(() => expect(cards()).toContain(N3));
    expect(document.getElementById("lugar-actual")?.textContent).toBe("Lugar 3 de 3: Libro");
    expect(cards()).toContain("Se lleva: Libro");
    expect(cards()).not.toContain("Termo");
    expect(cards()).not.toContain(N1);
    siguientePremio();
    await vi.waitFor(() => expect(h.juego).toHaveBeenLastCalledWith([P2]));
    h.fin?.();
    await vi.waitFor(() => expect(document.getElementById("lugar-actual")?.textContent).toBe("Lugar 2 de 3: Termo"));
    expect(cards()).toContain("2.º premio: Termo");
    expect(cards()).toContain("3.er premio: Libro");
    expect(cards()).not.toContain("Bici");
  });

  it("la tarjeta de cómo se juega dice el premio del lugar que se juega, no el de los tres", async () => {
    await sellarCon(3, "1.er premio: Bici, 2.º premio: Termo, 3.er premio: Libro");
    const { draw, siguientePremio } = await import("./draw");
    await draw();
    await vi.waitFor(() => expect(h.juego).toHaveBeenCalled());
    // El premio es el sexto argumento de `showGameCard`, y el lugar con su total el último.
    expect(h.tarjeta.mock.calls[0]?.[5]).toBe("Libro");
    expect(h.tarjeta.mock.calls[0]?.[12]).toEqual({ lugar: 3, total: 3, yaGanaron: [] });
    h.fin?.();
    await vi.waitFor(() => expect(cards()).toContain(N3));
    siguientePremio();
    await vi.waitFor(() => expect(h.juego).toHaveBeenLastCalledWith([P2]));
    expect(h.tarjeta.mock.calls.at(-1)?.[5]).toBe("Termo");
    expect(h.tarjeta.mock.calls.at(-1)?.[12]).toEqual({ lugar: 2, total: 3, yaGanaron: [N3] });
  });

  it("con un solo premio para todos, la tarjeta dice ese premio entero, como siempre", async () => {
    await sellarCon(3, "Una pizza");
    const { draw } = await import("./draw");
    await draw();
    await vi.waitFor(() => expect(h.juego).toHaveBeenCalled());
    expect(h.tarjeta.mock.calls[0]?.[5]).toBe("Una pizza");
  });
});

describe("un sello con tres lugares", () => {
  it("el primer show muestra solo el primer lugar, con el contador y la línea de la verdad", async () => {
    const { app } = await sellarCon(3);
    const { draw } = await import("./draw");
    await draw();
    await vi.waitFor(() => expect(h.juego).toHaveBeenCalled());
    // Solo el primer lugar en la pantalla, aunque el resultado ya trae los tres.
    expect(h.juego).toHaveBeenCalledWith([P1]);
    expect(app.drawn?.winners).toEqual(ESPERADOS);
    expect(app.drawn?.revelados).toBe(1);
    h.fin?.();
    await vi.waitFor(() => expect(cards()).toContain(N1));
    expect(cards()).not.toContain(N2);
    expect(document.getElementById("lugar-actual")?.textContent).toMatch(/1 de 3/);
    expect(document.getElementById("lugar-actual")?.style.display).not.toBe("none");
    // La verdad a la sala, en corto: los lugares ya están decididos, nadie los elige después.
    const fijos = document.getElementById("lugares-fijos");
    expect(fijos?.style.display).not.toBe("none");
    expect(fijos?.textContent).toMatch(/ya están decididos/);
    // El comprobante ya lleva los tres lugares, en el orden de la sala.
    expect(document.getElementById("proof")?.textContent).toContain(`winners=[${ESPERADOS.join(",")}]`);
    // La fila de lo que sigue habla del lugar que viene, no de las personas del próximo sello.
    expect(document.getElementById("again-left")?.textContent).toMatch(/2 de 3/);
    expect((document.getElementById("btn-again-sin") as HTMLButtonElement).textContent).toBe("Siguiente premio");
  });

  it("«Siguiente premio» muestra el segundo y después el tercero, sin unfreeze ni sello nuevo", async () => {
    const { app } = await sellarCon(3);
    const { draw, siguientePremio } = await import("./draw");
    await draw();
    await vi.waitFor(() => expect(h.juego).toHaveBeenCalled());
    h.fin?.();
    await vi.waitFor(() => expect(cards()).toContain(N1));

    // Segundo lugar: su show, sin abrir la lista.
    siguientePremio();
    await vi.waitFor(() => expect(h.juego).toHaveBeenLastCalledWith([P2]));
    expect(h.unfreeze).not.toHaveBeenCalled();
    h.fin?.();
    await vi.waitFor(() => expect(document.getElementById("lugar-actual")?.textContent).toMatch(/2 de 3/));
    expect(cards()).toContain(N2);
    expect(cards()).not.toContain(N3);
    expect(app.drawn?.revelados).toBe(2);

    // Tercero.
    siguientePremio();
    await vi.waitFor(() => expect(h.juego).toHaveBeenLastCalledWith([P3]));
    expect(h.unfreeze).not.toHaveBeenCalled();
    h.fin?.();
    await vi.waitFor(() => expect(app.drawn?.revelados).toBe(3));
    // Con el último a la vista ya no falta ninguno: cada tarjeta lleva su número y la línea del lugar se va.
    await vi.waitFor(() => expect(document.getElementById("lugar-actual")?.style.display).toBe("none"));
    expect(cards()).toContain(N3);

    // Al terminar los tres: vuelve a lo de hoy, sellar entre quienes quedan.
    siguientePremio();
    expect(h.unfreeze).toHaveBeenCalledTimes(1);
    expect(app.drawn).toBeNull();
    expect((document.getElementById("btn-draw") as HTMLButtonElement).dataset.i).toBe("draw");
  });

  it("con solo el QR de quien llega tarde, el lugar nuevo también se le escribe (issue #632)", async () => {
    h.enlacesTarde = true;
    const { app } = await sellarCon(3);
    const { draw, siguientePremio } = await import("./draw");
    await draw();
    await vi.waitFor(() => expect(h.juego).toHaveBeenCalled());
    h.fin?.();
    await vi.waitFor(() => expect(cards()).toContain(N1));
    siguientePremio();
    await vi.waitFor(() => expect(h.juego).toHaveBeenLastCalledWith([P2]));
    h.fin?.();
    await vi.waitFor(() => expect(h.seguir).toHaveBeenCalledWith(app.frozen, 2));
  });

  it("con los que faltan todos juntos, a los celulares se les escribe también desde cuál salieron juntos", async () => {
    h.enlacesTarde = true;
    const { app } = await sellarCon(3);
    const { draw, siguientePremio } = await import("./draw");
    await draw();
    await vi.waitFor(() => expect(h.juego).toHaveBeenCalled());
    h.fin?.();
    await vi.waitFor(() => expect(cards()).toContain(N1));
    siguientePremio(true);
    await vi.waitFor(() => expect(h.juego).toHaveBeenLastCalledWith([P2, P3]));
    h.fin?.();
    await vi.waitFor(() => expect(h.seguir).toHaveBeenCalledWith(app.frozen, 3, { juntosDesde: 1 }));
  });

  it("con celulares mirando, cada lugar se les escribe recién con su show terminado, y sin celulares no (issue 627)", async () => {
    const { app } = await sellarCon(3);
    const { draw, siguientePremio } = await import("./draw");
    await draw();
    await vi.waitFor(() => expect(h.juego).toHaveBeenCalled());
    h.fin?.();
    await vi.waitFor(() => expect(cards()).toContain(N1));
    // Sin QR mostrado, nadie a quien escribirle.
    siguientePremio();
    await vi.waitFor(() => expect(h.juego).toHaveBeenLastCalledWith([P2]));
    h.fin?.();
    await vi.waitFor(() => expect(app.drawn?.revelados).toBe(2));
    await new Promise((r) => setTimeout(r, 0));
    expect(h.seguir).not.toHaveBeenCalled();
    // Con el QR mostrado: mientras juega el tercero, todavía nada. Con el show terminado y el lugar a la vista, sí.
    h.espectadores = true;
    // Lo que la sala tiene a la vista en el momento en que se les escribe a los celulares.
    const alEscribir: string[] = [];
    h.seguir.mockImplementation(() => void alEscribir.push(cards()));
    siguientePremio();
    await vi.waitFor(() => expect(h.juego).toHaveBeenLastCalledWith([P3]));
    await new Promise((r) => setTimeout(r, 0));
    expect(h.seguir).not.toHaveBeenCalled();
    h.fin?.();
    await vi.waitFor(() => expect(h.seguir).toHaveBeenCalledTimes(1));
    expect(h.seguir).toHaveBeenCalledWith(app.frozen, 3);
    // Primero el lugar a la vista en la sala, después los celulares.
    expect(alEscribir[0]).toContain(N3);
    expect(cards()).toContain(N3);
  });

  it("la tarjeta del primer show habla de un premio: el cartel del final corona a uno solo", async () => {
    await sellarCon(3);
    const { draw } = await import("./draw");
    await draw();
    await vi.waitFor(() => expect(h.juego).toHaveBeenCalled());
    // La primera es la de `sortear`, antes del número: la que la sala lee mientras espera.
    expect(h.tarjeta.mock.calls[0]?.[2]).toBe(1);
  });

  it("desde el segundo lugar, la página encuadra la tarjeta de quien acaba de ganar", async () => {
    const encuadrados: Element[] = [];
    Element.prototype.scrollIntoView = function (this: Element) {
      encuadrados.push(this);
    };
    await sellarCon(3);
    const { draw, siguientePremio } = await import("./draw");
    await draw();
    await vi.waitFor(() => expect(h.juego).toHaveBeenCalled());
    h.fin?.();
    // El primero, como siempre: la sección entera.
    await vi.waitFor(() => expect(encuadrados.at(-1)?.id).toBe("sec-draw"));
    const antes = encuadrados.length;
    siguientePremio();
    await vi.waitFor(() => expect(h.juego).toHaveBeenCalledTimes(2));
    h.fin?.();
    await vi.waitFor(() => expect(encuadrados.length).toBeGreaterThan(antes));
    const ultimo = encuadrados.at(-1);
    expect(ultimo?.classList.contains("winner-card")).toBe(true);
    expect(ultimo?.textContent).toContain(N2);
    expect(ultimo?.textContent).not.toContain(N1);
  });

  it("la vista de la sala vuelve a «Siguiente premio» de siempre cuando se terminan los lugares", async () => {
    const { app } = await sellarCon(3);
    const { draw, siguientePremio } = await import("./draw");
    await draw();
    await vi.waitFor(() => expect(h.juego).toHaveBeenCalled());
    for (let lugar = 1; lugar <= 3; lugar++) {
      if (lugar > 1) {
        siguientePremio();
        // El show nuevo montó: el `fin` de la prueba es el del lugar de ahora.
        await vi.waitFor(() => expect(h.juego).toHaveBeenCalledTimes(lugar));
      }
      h.fin?.();
      await vi.waitFor(() => expect(app.drawn?.revelados).toBe(lugar));
    }
    // Con los tres lugares vistos, la fila vuelve a hablar de personas, como antes de este issue.
    const left = document.getElementById("again-left")?.textContent ?? "";
    expect(left).not.toMatch(/de 3/);
    expect(left).toMatch(/quedan|Quedan/);
  });
});

describe("cada Siguiente premio le dice al juego su lugar (issue 424)", () => {
  it("el juego sabe el lugar y quiénes ganaron antes, solo en Siguiente premio, y al terminar se olvida", async () => {
    const { app } = await sellarCon(3);
    const { draw, siguientePremio } = await import("./draw");
    const state = await import("../state");
    await draw();
    await vi.waitFor(() => expect(h.juego).toHaveBeenCalledTimes(1));
    // El primer show también dice su lugar (issue #630), sin nadie que haya ganado antes.
    expect(h.lugares[0]).toEqual({ lugar: 1, anteriores: [], total: 3 });
    h.fin?.();
    await vi.waitFor(() => expect(cards()).toContain(N1));
    expect(state.lugarDelShow()).toBeNull();

    siguientePremio();
    await vi.waitFor(() => expect(h.juego).toHaveBeenCalledTimes(2));
    expect(h.lugares[1]).toEqual({ lugar: 2, anteriores: [P1], total: 3, lugares: [1] });
    h.fin?.();
    await vi.waitFor(() => expect(app.drawn?.revelados).toBe(2));
    expect(state.lugarDelShow()).toBeNull();

    siguientePremio();
    await vi.waitFor(() => expect(h.juego).toHaveBeenCalledTimes(3));
    expect(h.lugares[2]).toEqual({ lugar: 3, anteriores: [P1, P2], total: 3, lugares: [1, 2] });
    h.fin?.();
    await vi.waitFor(() => expect(app.drawn?.revelados).toBe(3));
    expect(state.lugarDelShow()).toBeNull();
  });

  it("Ver de nuevo repite los lugares que la sala ya vio, sin lugar del show", async () => {
    const { app } = await sellarCon(3);
    const { draw, siguientePremio, verDeNuevo } = await import("./draw");
    await draw();
    await vi.waitFor(() => expect(h.juego).toHaveBeenCalledTimes(1));
    h.fin?.();
    await vi.waitFor(() => expect(cards()).toContain(N1));
    // Con 1 de 3 a la vista, juega uno.
    verDeNuevo();
    await vi.waitFor(() => expect(h.juego).toHaveBeenCalledTimes(2));
    expect(h.juego).toHaveBeenLastCalledWith([P1]);
    expect(h.lugares[1]).toBeNull();
    h.fin?.();
    await vi.waitFor(() => expect(app.drawn?.revelados).toBe(1));
    siguientePremio();
    await vi.waitFor(() => expect(h.juego).toHaveBeenCalledTimes(3));
    h.fin?.();
    await vi.waitFor(() => expect(app.drawn?.revelados).toBe(2));
    // Con 2 de 3, juega dos: los que la sala ya vio, nunca el que todavía espera.
    verDeNuevo();
    await vi.waitFor(() => expect(h.juego).toHaveBeenCalledTimes(4));
    expect(h.juego).toHaveBeenLastCalledWith([P1, P2]);
    expect(h.lugares[3]).toBeNull();
  });

  it("la campaña, Ver de nuevo y un solo lugar juegan sin lugar", async () => {
    h.campana = true;
    await sellarCon(3);
    const { draw, verDeNuevo } = await import("./draw");
    await draw();
    await vi.waitFor(() => expect(h.juego).toHaveBeenCalledTimes(1));
    expect(h.lugares[0]).toBeNull();
    h.fin?.();
    await vi.waitFor(() => expect(cards()).toContain(N3));
    verDeNuevo();
    await vi.waitFor(() => expect(h.juego).toHaveBeenCalledTimes(2));
    expect(h.lugares[1]).toBeNull();
    // Sin la progresión de a uno, Ver de nuevo juega todos.
    expect(h.juego).toHaveBeenLastCalledWith(ESPERADOS);
  });
});

describe("el sorteo de una campaña con tres premios", () => {
  it("se juega en un solo show con los tres lugares: su panel no tiene «Siguiente premio»", async () => {
    h.campana = true;
    const { app } = await sellarCon(3);
    const { draw } = await import("./draw");
    await draw();
    await vi.waitFor(() => expect(h.juego).toHaveBeenCalled());
    expect(h.juego).toHaveBeenCalledWith(ESPERADOS);
    expect(app.drawn?.revelados).toBeUndefined();
    h.fin?.();
    await vi.waitFor(() => expect(cards()).toContain(N1));
    expect(cards()).toContain(N2);
    expect(cards()).toContain(N3);
    expect(document.getElementById("lugar-actual")?.style.display).toBe("none");
  });

  it("la principal es Compartir: desde el resultado de una campaña no se empieza otro sorteo, y su hoja esconde ese botón", async () => {
    h.campana = true;
    await sellarCon(3);
    const { draw } = await import("./draw");
    await draw();
    await vi.waitFor(() => expect(h.juego).toHaveBeenCalled());
    h.fin?.();
    const compartir = document.getElementById("btn-proof") as HTMLElement;
    await vi.waitFor(() => expect(compartir.className).toBe("primary"));
    expect(document.getElementById("again-acciones")?.firstElementChild).toBe(compartir);
    expect(document.getElementById("btn-again-sin")?.className).toBe("ghost");
    expect(document.querySelectorAll("#again-row .primary")).toHaveLength(1);
  });

  it("su tarjeta sigue hablando de los tres premios, como el cartel del final", async () => {
    h.campana = true;
    await sellarCon(3);
    const { draw } = await import("./draw");
    await draw();
    await vi.waitFor(() => expect(h.juego).toHaveBeenCalled());
    expect(h.tarjeta.mock.calls[0]?.[2]).toBe(3);
  });
});

describe("con un solo lugar sellado no cambia nada", () => {
  it("se muestra como hoy y «Siguiente premio» abre la lista sin el ganador", async () => {
    const { app } = await sellarCon(1);
    const { draw, siguientePremio } = await import("./draw");
    await draw();
    await vi.waitFor(() => expect(h.juego).toHaveBeenCalledWith([P1]));
    expect(app.drawn?.revelados).toBeUndefined();
    h.fin?.();
    await vi.waitFor(() => expect(cards()).toContain(N1));
    // Sin contador de lugares: no hay de a uno que seguir.
    expect(document.getElementById("lugar-actual")?.style.display).toBe("none");
    // Y «Siguiente premio» vuelve a lo de hoy de una.
    siguientePremio();
    expect(h.unfreeze).toHaveBeenCalledTimes(1);
    expect(app.drawn).toBeNull();
  });
});

describe("por qué no hay Otro sorteo se ve, y lo demás de esa línea queda para el lector", () => {
  it("con una sola persona sin premio la línea lo dice a la vista, con su ícono", async () => {
    const state = await import("../state");
    state.app.drawn = null;
    state.app.frozen = { names: ["Ana Quispe", "Beto Mamani"], listHash: V.list_hash, ts: 1, at: "", prize: "Una pizza", round: V.quicknet.round, numWinners: 1, raffleId: 7n } as never;
    h.drawOnChain.mockResolvedValue({ winners: [0], randomness: V.quicknet.randomness, txHash: TX });
    const { draw } = await import("./draw");
    await draw();
    await vi.waitFor(() => expect(h.juego).toHaveBeenCalledWith([0]));
    h.fin?.();
    await vi.waitFor(() => expect(cards()).toContain("Ana Quispe"));
    const linea = document.getElementById("again-left") as HTMLElement;
    await vi.waitFor(() => expect(linea.textContent).toBe("Queda una sola persona sin premio. Para seguir, tocá Otro sorteo."));
    expect(linea.classList.contains("sr-only")).toBe(false);
    expect(linea.dataset.ico).toBe("info");
    // Otro sorteo sigue ahí, grande y primero, y vuelve a la lista: no queda nadie buscando un botón que se fue (#854).
    const otra = document.getElementById("btn-again-nueva") as HTMLElement;
    expect([otra.textContent, otra.className]).toEqual(["Otro sorteo", "primary otro-sorteo"]);
    expect(document.getElementById("again-acciones")?.firstElementChild).toBe(otra);
    expect(document.getElementById("btn-again-sin")?.style.display).toBe("none");
  });

  it("en una campaña no está Otro sorteo, y la línea no manda a tocarlo", async () => {
    h.campana = true;
    const state = await import("../state");
    state.app.drawn = null;
    state.app.frozen = { names: ["Ana Quispe", "Beto Mamani"], listHash: V.list_hash, ts: 1, at: "", prize: "Una pizza", round: V.quicknet.round, numWinners: 1, raffleId: 7n } as never;
    h.drawOnChain.mockResolvedValue({ winners: [0], randomness: V.quicknet.randomness, txHash: TX });
    const { draw } = await import("./draw");
    await draw();
    await vi.waitFor(() => expect(h.juego).toHaveBeenCalledWith([0]));
    h.fin?.();
    await vi.waitFor(() => expect(document.getElementById("again-left")?.textContent).toBe("Queda una sola persona sin premio. Para otro sorteo, cambiá la lista."));
    expect(document.getElementById("btn-again-nueva")?.textContent).toBe("Cambiar lista");
  });

  it("aunque la barra de lo que sigue ofrezca Otro sorteo, el foco va a Compartir", async () => {
    // jsdom no tiene diseño: todo se ve, para que el foco diferido del resultado (`enfocarDespues`) lo dé.
    const antes = Object.getOwnPropertyDescriptor(HTMLElement.prototype, "offsetParent");
    Object.defineProperty(HTMLElement.prototype, "offsetParent", { configurable: true, get: () => document.body });
    try {
      // Lo grabado coincide con lo que vio la sala: en duda, Compartir queda apagado y no recibe el foco.
      h.drawOnChain.mockResolvedValue({ winners: [P1], randomness: V.quicknet.randomness, txHash: TX });
      await sellarCon(1);
      const { draw } = await import("./draw");
      await draw();
      await vi.waitFor(() => expect(h.juego).toHaveBeenCalledWith([P1]));
      document.getElementById("siguiente")?.classList.add("on");
      (document.activeElement as HTMLElement | null)?.blur();
      h.fin?.();
      await vi.waitFor(() => expect(document.getElementById("btn-again-sin")?.className).toBe("primary otro-sorteo"));
      await vi.waitFor(() => expect(["sig-btn", "btn-proof"]).toContain(document.activeElement?.id), { timeout: 5000 });
      expect(document.activeElement?.id).toBe("btn-proof");
    } finally {
      if (antes) Object.defineProperty(HTMLElement.prototype, "offsetParent", antes);
    }
  });

  it("con todos los premios a la vista, Otro sorteo es la principal y el foco no cae en él: un Enter de más no suelta el resultado", async () => {
    await sellarCon(1);
    const { draw } = await import("./draw");
    await draw();
    await vi.waitFor(() => expect(h.juego).toHaveBeenCalledWith([P1]));
    h.fin?.();
    await vi.waitFor(() => expect(cards()).toContain(N1));
    const sin = document.getElementById("btn-again-sin") as HTMLElement;
    await vi.waitFor(() => expect([sin.textContent, sin.className]).toEqual(["Otro sorteo", "primary otro-sorteo"]));
    expect(document.getElementById("again-acciones")?.firstElementChild).toBe(sin);
    expect(document.getElementById("btn-proof")?.className).toBe("ghost");
    expect(document.activeElement).not.toBe(sin);
    const { quedanPremios } = await import("./lo-que-sigue");
    expect(quedanPremios()).toBe(false);
  });

  it("donde Más no se ve (la demo, el ensayo, el stand), la línea no manda a buscar Cambiar lista en Más", async () => {
    const state = await import("../state");
    state.app.drawn = null;
    state.app.frozen = { names: ["Ana Quispe", "Beto Mamani"], listHash: V.list_hash, ts: 1, at: "", prize: "Una pizza", round: V.quicknet.round, numWinners: 1, raffleId: 7n } as never;
    h.drawOnChain.mockResolvedValue({ winners: [0], randomness: V.quicknet.randomness, txHash: TX });
    document.body.dataset.demo = "1";
    try {
      const { draw } = await import("./draw");
      await draw();
      await vi.waitFor(() => expect(h.juego).toHaveBeenCalledWith([0]));
      h.fin?.();
      await vi.waitFor(() => expect(cards()).toContain("Ana Quispe"));
      const linea = document.getElementById("again-left") as HTMLElement;
      await vi.waitFor(() => expect(linea.textContent).toBe("Queda una sola persona sin premio. Para otro sorteo, cambiá la lista."));
    } finally {
      delete document.body.dataset.demo;
    }
  });

  it("con gente para otro premio, cuántos quedan es para el lector de pantalla", async () => {
    await sellarCon(1);
    const { draw } = await import("./draw");
    await draw();
    await vi.waitFor(() => expect(h.juego).toHaveBeenCalledWith([P1]));
    h.fin?.();
    await vi.waitFor(() => expect(cards()).toContain(N1));
    const linea = document.getElementById("again-left") as HTMLElement;
    await vi.waitFor(() => expect(linea.textContent).toMatch(/[Qq]uedan/));
    expect(linea.classList.contains("sr-only")).toBe(true);
    expect(linea.dataset.ico).toBeUndefined();
  });
});

describe("Otro sorteo dice quién queda afuera (issue 624)", () => {
  const afuera = (): HTMLElement => document.getElementById("again-afuera") as HTMLElement;

  it("con un lugar, la línea nombra a quien ganó para el lector (el resultado no pasa del tope de palabras), y Cambiar lista dice qué hace", async () => {
    await sellarCon(1);
    const { draw } = await import("./draw");
    await draw();
    await vi.waitFor(() => expect(h.juego).toHaveBeenCalledWith([P1]));
    h.fin?.();
    await vi.waitFor(() => expect(cards()).toContain(N1));
    await vi.waitFor(() => expect(afuera().textContent).toBe(`${N1} ya ganó: no entra en el siguiente sorteo.`));
    expect(afuera().style.display).not.toBe("none");
    // Para el lector de pantalla: a la vista, el resultado pasaba el tope de palabras (docs/ux.md, El presupuesto de texto).
    expect(afuera().classList.contains("sr-only")).toBe(true);
    const cambiar = document.getElementById("btn-again-nueva") as HTMLButtonElement;
    expect(cambiar.textContent).toBe("Cambiar lista");
    // La ayuda no promete sumar: una lista de dos nombres pegada sobre la que dejó Cambiar lista la reemplaza.
    expect(cambiar.title).toBe("Volvés a la lista sin quienes ya ganaron");
    expect(cambiar.title).not.toMatch(/sello|sumar/);
    // Qué hace, para el lector de pantalla y atado al botón. A la vista no: el resultado con Más abierto no pasa del tope de
    // palabras (docs/ux.md, El presupuesto de texto).
    const dice = document.getElementById("again-nueva-dice") as HTMLElement;
    expect(dice.textContent).toBe("Volvés a la lista sin quienes ya ganaron");
    expect(dice.style.display).not.toBe("none");
    expect(dice.classList.contains("sr-only")).toBe(true);
    expect(cambiar.nextElementSibling).toBe(dice);
    expect(cambiar.getAttribute("aria-describedby")).toBe("again-nueva-dice");
    // Otro sorteo lleva atada la línea de quién queda afuera: el lector la oye con el foco en el botón.
    const otro = document.getElementById("btn-again-sin") as HTMLButtonElement;
    expect((otro.getAttribute("aria-describedby") ?? "").split(/\s+/)).toContain("again-afuera");
  });

  it("fuera de los botones, lo que sigue al ganador no suma palabras a la vista: el resultado con Más abierto tiene tope (#644)", async () => {
    await sellarCon(1);
    const { draw } = await import("./draw");
    await draw();
    await vi.waitFor(() => expect(h.juego).toHaveBeenCalledWith([P1]));
    h.fin?.();
    await vi.waitFor(() => expect(afuera().textContent).not.toBe(""));
    // Las líneas de la fila de lo que sigue que se ven: sin las del lector de pantalla, lo escondido ni los botones.
    const escondida = (el: Element): boolean => {
      if (el.closest(".sr-only, [hidden]")) return true;
      for (let a: HTMLElement | null = el as HTMLElement; a && a.id !== "again-row"; a = a.parentElement) if (a.style.display === "none") return true;
      return false;
    };
    const lineas = [...document.querySelectorAll("#again-row p")].filter((p) => !escondida(p));
    const palabras = lineas.map((p) => p.textContent ?? "").join(" ").split(/\s+/).filter(Boolean);
    // Ni quién queda afuera ni lo que hace Cambiar lista: con cuenta en Prueba, el resultado con Más abierto ya da 23 de 25.
    expect(palabras).toEqual([]);
  });

  it("quien ganó queda anotado al cerrarse el resultado, sin tocar Otro sorteo ni Cambiar lista: una recarga no lo pierde", async () => {
    // Sin lo que anotaron los sorteos de las pruebas de antes en esta pestaña.
    sessionStorage.clear();
    // Lo grabado coincide con lo que vio la sala: un solo lugar. Si no, el resultado queda en duda y no anota a nadie.
    h.drawOnChain.mockResolvedValue({ winners: [P1], randomness: V.quicknet.randomness, txHash: TX });
    await sellarCon(1);
    const { draw } = await import("./draw");
    const { ganaronYEstan } = await import("./ya-ganaron");
    await draw();
    await vi.waitFor(() => expect(h.juego).toHaveBeenCalledWith([P1]));
    h.fin?.();
    await vi.waitFor(() => expect(cards()).toContain(N1));
    await vi.waitFor(() => expect(ganaronYEstan([...V.list])).toEqual([N1]));
    expect(document.getElementById("again-row")?.style.display).toBe("block");
  });

  it("si lo grabado no coincide con lo que vio la sala, quien salió no queda anotado: no ganó nada confirmado", async () => {
    sessionStorage.clear();
    await sellarCon(1);
    const { app } = await import("../state");
    const { draw } = await import("./draw");
    const { ganaronYEstan } = await import("./ya-ganaron");
    await draw();
    await vi.waitFor(() => expect(h.juego).toHaveBeenCalledWith([P1]));
    h.fin?.();
    await vi.waitFor(() => expect(cards()).toContain(N1));
    // Lo grabado trae tres lugares y la sala vio uno: el resultado queda en duda.
    await vi.waitFor(() => expect(app.drawn?.noCoincide).toBe(true));
    expect(ganaronYEstan([...V.list])).toEqual([]);
  });

  it("con lugares por mostrar todavía no anota a nadie: el resultado no se cerró", async () => {
    sessionStorage.clear();
    await sellarCon(3);
    const { draw } = await import("./draw");
    const { ganaronYEstan } = await import("./ya-ganaron");
    await draw();
    await vi.waitFor(() => expect(h.juego).toHaveBeenCalledTimes(1));
    h.fin?.();
    await vi.waitFor(() => expect(cards()).toContain(N1));
    expect(ganaronYEstan([...V.list])).toEqual([]);
  });

  it("con lugares por mostrar no dice nada, y al terminar nombra a los tres", async () => {
    const { app } = await sellarCon(3);
    const { draw, siguientePremio } = await import("./draw");
    await draw();
    await vi.waitFor(() => expect(h.juego).toHaveBeenCalledTimes(1));
    h.fin?.();
    await vi.waitFor(() => expect(cards()).toContain(N1));
    expect(afuera().style.display).toBe("none");
    // Mientras no dice nada, Siguiente premio no la lleva atada.
    expect(document.getElementById("btn-again-sin")?.getAttribute("aria-describedby") ?? "").not.toContain("again-afuera");
    for (let lugar = 2; lugar <= 3; lugar++) {
      siguientePremio();
      await vi.waitFor(() => expect(h.juego).toHaveBeenCalledTimes(lugar));
      h.fin?.();
      await vi.waitFor(() => expect(app.drawn?.revelados).toBe(lugar));
    }
    await vi.waitFor(() => expect(afuera().textContent).toBe(`${N1}, ${N2} y ${N3} ya ganaron: no entran en el siguiente sorteo.`));
    expect(afuera().style.display).not.toBe("none");
  });
});

describe("con lugares sin mostrar no se pierde a nadie que ya ganó (issue 529)", () => {
  const noEsta = (): number => document.querySelectorAll("#winner-cards [data-ausente]").length;
  const otraLista = (): string | undefined => document.getElementById("btn-again-nueva")?.style.display;
  const linea = (): string => document.getElementById("lugares-fijos")?.textContent ?? "";

  /** Sortea lo sellado y deja a la vista los primeros `vistos` lugares. */
  async function mostrar(vistos: number): Promise<typeof import("./draw")> {
    const m = await import("./draw");
    const { app } = await import("../state");
    await m.draw();
    await vi.waitFor(() => expect(h.juego).toHaveBeenCalledTimes(1));
    h.fin?.();
    await vi.waitFor(() => expect(cards()).toContain(N1));
    for (let lugar = 2; lugar <= vistos; lugar++) {
      m.siguientePremio();
      await vi.waitFor(() => expect(h.juego).toHaveBeenCalledTimes(lugar));
      h.fin?.();
      await vi.waitFor(() => expect(app.drawn?.revelados).toBe(lugar));
    }
    return m;
  }

  it("tres lugares con dos mostrados: No está en los dos, sin Usar otra lista, y una línea dice qué va primero", async () => {
    const { app } = await sellarCon(3);
    const { newDraw } = await mostrar(2);
    expect(cards()).toContain(N2);
    // Marcar no sortea nada: queda anotado, y el tercero sigue esperando su show (#744).
    expect(noEsta()).toBe(2);
    expect(otraLista()).toBe("none");
    expect(linea()).toBe("Todos los lugares ya están decididos. Primero se muestran los que faltan.");
    expect(document.querySelector("#mas-resultado > summary")?.textContent ?? "").not.toContain("Otra lista");
    // Tampoco por otro camino: la tercera persona sigue en el resultado.
    newDraw("ausente", 1);
    newDraw("otraLista");
    expect(h.unfreeze).not.toHaveBeenCalled();
    expect(app.drawn?.winners).toEqual(ESPERADOS);
    // El comprobante lleva los tres desde el principio.
    expect(document.getElementById("proof")?.textContent).toContain(`winners=[${ESPERADOS.join(",")}]`);
  });

  it("la línea cambia de idioma con lo demás", async () => {
    await sellarCon(3);
    await mostrar(1);
    const { setLang } = await import("../i18n");
    setLang("en");
    expect(linea()).toBe("Every place is already decided. The ones left are shown first.");
    setLang("es");
    expect(linea()).toContain("Primero se muestran los que faltan.");
  });

  it("con los tres mostrados vuelven No está, en los tres, y Usar otra lista", async () => {
    const { app } = await sellarCon(3);
    const { newDraw } = await mostrar(3);
    expect(noEsta()).toBe(3);
    expect(otraLista()).not.toBe("none");
    expect(linea()).toBe("Todos los lugares ya están decididos.");
    newDraw("ausente", 1);
    expect(h.unfreeze).toHaveBeenCalledTimes(1);
    expect(app.drawn).toBeNull();
    // Ninguno de los tres vuelve a la lista del reemplazo.
    const quedan = String(h.unfreeze.mock.calls[0]?.[0]).split("\n");
    for (const n of [N1, N2, N3]) expect(quedan).not.toContain(n);
  });

  it("con un solo lugar no cambia nada: No está y Usar otra lista, como siempre", async () => {
    await sellarCon(1);
    const { newDraw } = await mostrar(1);
    expect(noEsta()).toBe(1);
    expect(otraLista()).not.toBe("none");
    newDraw("otraLista");
    expect(h.unfreeze).toHaveBeenCalledTimes(1);
  });

  it("un orden de turnos sale entero: Usar otra lista queda a la vista", async () => {
    await sellarCon(V.list.length, "Turnos");
    const m = await import("./draw");
    await m.draw();
    await vi.waitFor(() => expect(h.juego).toHaveBeenCalledTimes(1));
    h.fin?.();
    await vi.waitFor(() => expect(cards()).not.toBe(""));
    expect(noEsta()).toBe(0);
    expect(otraLista()).not.toBe("none");
    m.newDraw("otraLista");
    expect(h.unfreeze).toHaveBeenCalledTimes(1);
  });

  it("un Amigo secreto sale entero: Usar otra lista es lo único de la fila", async () => {
    await sellarCon(V.list.length, "Amigo secreto");
    const m = await import("./draw");
    await m.draw();
    await vi.waitFor(() => expect(cards()).not.toBe(""));
    expect(noEsta()).toBe(0);
    expect(otraLista()).not.toBe("none");
    m.newDraw("otraLista");
    expect(h.unfreeze).toHaveBeenCalledTimes(1);
  });

  it("si la persona volvió con Atrás mientras llegaba el número de un Amigo secreto, el resultado sale con sus botones: no hay show al que volver (#955)", async () => {
    await sellarCon(V.list.length, "Amigo secreto");
    document.body.setAttribute("data-show-aparte", "");
    await (await import("./draw")).draw();
    await vi.waitFor(() => expect(cards()).not.toBe(""));
    expect(document.body.hasAttribute("data-show-aparte")).toBe(false);
  });

  it("un sorteo retomado después de recargar sigue la misma regla", async () => {
    const { app } = await sellarCon(3);
    // Lo que arma `resumeFrozen` (freeze.ts): sin el logo, con la fecha y la transacción del sello.
    app.frozen = { ...(app.frozen as NonNullable<typeof app.frozen>), at: "16/12/2026", sealTx: TX };
    await mostrar(2);
    expect(noEsta()).toBe(2);
    expect(otraLista()).toBe("none");
  });

  it("si lo grabado no coincide, los lugares no se pueden seguir mostrando: Usar otra lista es la salida", async () => {
    h.drawOnChain.mockResolvedValue({ winners: [...ESPERADOS].reverse(), randomness: V.quicknet.randomness, txHash: TX });
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const { app } = await sellarCon(3);
    const { newDraw } = await mostrar(1);
    await vi.waitFor(() => expect(app.drawn?.noCoincide).toBe(true));
    expect(otraLista()).not.toBe("none");
    newDraw("otraLista");
    expect(h.unfreeze).toHaveBeenCalledTimes(1);
  });
});

/**
 * Issue #630: con dos o más premios distintos, la sala ve del último lugar al primero, y el lugar 1 (el premio mayor) al
 * final. El comprobante no cambia: cada tarjeta, la línea del lugar, Ver de nuevo y No está tienen que coincidir con él.
 */
const TRES = "1.er premio: Bici, 2.º premio: Termo, 3.er premio: Libro";
const DOS = "1.er premio: Bici, 2.º premio: Termo";
const IGUALES = "1.er premio: Polera, 2.º premio: Polera, 3.er premio: Polera";

/** Sortea lo sellado y muestra `vistos` shows de a uno, cerrando cada uno. */
async function verShows(vistos: number): Promise<{ m: typeof import("./draw"); app: (typeof import("../state"))["app"] }> {
  const m = await import("./draw");
  const { app } = await import("../state");
  await m.draw();
  await vi.waitFor(() => expect(h.juego).toHaveBeenCalledTimes(1));
  h.fin?.();
  await vi.waitFor(() => expect(cards()).not.toBe(""));
  for (let s = 2; s <= vistos; s++) {
    m.siguientePremio();
    await vi.waitFor(() => expect(h.juego).toHaveBeenCalledTimes(s));
    h.fin?.();
    await vi.waitFor(() => expect(app.drawn?.revelados).toBe(s));
  }
  return { m, app };
}

/** Las tarjetas a la vista: el lugar (desde cero, el de `wn-<k>`), el nombre y lo que dice que se lleva. */
function tarjetasALaVista(): { k: number; nombre: string; premio: string }[] {
  return [...document.querySelectorAll<HTMLElement>("#winner-cards .winner-card")].map((c) => {
    const n = c.querySelector<HTMLElement>(".winner-name");
    return { k: Number(n?.id.slice(3)), nombre: n?.textContent ?? "", premio: c.querySelector(".winner-prize")?.textContent?.replace(/\s+/g, " ").trim() ?? "" };
  });
}

/** Cada tarjeta lleva a quien ganó ese lugar en el comprobante. */
function coincidenConElComprobante(esperados: readonly number[]): void {
  for (const t of tarjetasALaVista()) expect(t.nombre, `lugar ${t.k + 1}`).toBe(V.list[esperados[t.k] as number]);
}

const lineaDelLugar = (): string => document.getElementById("lugar-actual")?.textContent ?? "";
const botonSiguiente = (): string => (document.getElementById("btn-again-sin") as HTMLButtonElement).textContent ?? "";

describe("del último al primero con premios distintos (issue #630)", () => {
  it("con tres premios se ven el 3, el 2 y el 1, cada tarjeta con su lugar y su premio, y al final los tres en su lugar", async () => {
    const { app } = await sellarCon(3, TRES);
    const m = await import("./draw");
    await m.draw();
    await vi.waitFor(() => expect(h.juego).toHaveBeenCalledTimes(1));
    expect(h.juego).toHaveBeenLastCalledWith([P3]);
    h.fin?.();
    await vi.waitFor(() => expect(cards()).toContain(N3));
    expect(lineaDelLugar()).toBe("Lugar 3 de 3: Libro");
    expect(tarjetasALaVista()).toEqual([{ k: 2, nombre: N3, premio: "Se lleva: Libro" }]);
    expect(botonSiguiente()).toBe("Siguiente: Termo");
    expect(document.getElementById("again-left")?.textContent).toMatch(/2 de 3/);

    m.siguientePremio();
    await vi.waitFor(() => expect(h.juego).toHaveBeenLastCalledWith([P2]));
    h.fin?.();
    await vi.waitFor(() => expect(lineaDelLugar()).toBe("Lugar 2 de 3: Termo"));
    expect(tarjetasALaVista().map((t) => [t.k, t.premio])).toEqual([[1, "2.º premio: Termo"], [2, "3.er premio: Libro"]]);
    coincidenConElComprobante(ESPERADOS);
    expect(cards()).not.toContain(N1);
    expect(botonSiguiente()).toBe("Siguiente: Bici");

    m.siguientePremio();
    await vi.waitFor(() => expect(h.juego).toHaveBeenLastCalledWith([P1]));
    h.fin?.();
    await vi.waitFor(() => expect(app.drawn?.revelados).toBe(3));
    expect(tarjetasALaVista().map((t) => [t.k, t.premio])).toEqual([[0, "1.er premio: Bici"], [1, "2.º premio: Termo"], [2, "3.er premio: Libro"]]);
    coincidenConElComprobante(ESPERADOS);
    expect(document.getElementById("lugar-actual")?.style.display).toBe("none");
    // El comprobante y lo grabado no cambian: el orden de la selección.
    expect(app.drawn?.winners).toEqual(ESPERADOS);
    expect(document.getElementById("proof")?.textContent).toContain(`winners=[${ESPERADOS.join(",")}]`);
  });

  it("con dos premios se ve primero el 2 y al final el 1", async () => {
    const dos = ESPERADOS.slice(0, 2);
    h.drawOnChain.mockResolvedValue({ winners: dos, randomness: V.quicknet.randomness, txHash: TX });
    await sellarCon(2, DOS);
    const { m, app } = await verShows(1);
    expect(h.juego).toHaveBeenLastCalledWith([P2]);
    expect(lineaDelLugar()).toBe("Lugar 2 de 2: Termo");
    expect(tarjetasALaVista()).toEqual([{ k: 1, nombre: N2, premio: "Se lleva: Termo" }]);
    expect(botonSiguiente()).toBe("Siguiente: Bici");
    m.siguientePremio();
    await vi.waitFor(() => expect(h.juego).toHaveBeenLastCalledWith([P1]));
    h.fin?.();
    await vi.waitFor(() => expect(app.drawn?.revelados).toBe(2));
    expect(tarjetasALaVista().map((t) => [t.k, t.premio])).toEqual([[0, "1.er premio: Bici"], [1, "2.º premio: Termo"]]);
    coincidenConElComprobante(dos);
  });

  it("con premios iguales, del 1 al 3, como siempre", async () => {
    await sellarCon(3, IGUALES);
    const { m } = await verShows(1);
    expect(h.juego).toHaveBeenLastCalledWith([P1]);
    expect(lineaDelLugar()).toBe("Lugar 1 de 3: Polera");
    expect(tarjetasALaVista().map((t) => t.k)).toEqual([0]);
    expect(botonSiguiente()).toBe("Siguiente: Polera");
    m.siguientePremio();
    await vi.waitFor(() => expect(h.juego).toHaveBeenLastCalledWith([P2]));
    h.fin?.();
    await vi.waitFor(() => expect(lineaDelLugar()).toBe("Lugar 2 de 3: Polera"));
    expect(tarjetasALaVista().map((t) => t.k)).toEqual([0, 1]);
    coincidenConElComprobante(ESPERADOS);
  });

  it("con un solo premio para todos, del 1 al 3 y el botón de siempre", async () => {
    await sellarCon(3, "Una pizza");
    await verShows(2);
    expect(h.juego).toHaveBeenLastCalledWith([P2]);
    expect(tarjetasALaVista().map((t) => t.k)).toEqual([0, 1]);
    coincidenConElComprobante(ESPERADOS);
    expect(botonSiguiente()).toBe("Siguiente premio");
  });

  it("con un solo lugar no hay orden que cambiar", async () => {
    h.drawOnChain.mockResolvedValue({ winners: ESPERADOS.slice(0, 1), randomness: V.quicknet.randomness, txHash: TX });
    await sellarCon(1, "Bici");
    await verShows(1);
    expect(h.juego).toHaveBeenLastCalledWith([P1]);
    expect(tarjetasALaVista()).toEqual([{ k: 0, nombre: N1, premio: "Se lleva: Bici" }]);
  });

  it("el botón nombra el premio que sigue también en inglés", async () => {
    await sellarCon(3, TRES);
    await verShows(1);
    const { setLang } = await import("../i18n");
    setLang("en");
    expect(botonSiguiente()).toBe("Next: Termo");
    expect(lineaDelLugar()).toBe("Place 3 of 3: Libro");
    setLang("es");
  });

  it("Ver de nuevo repite en el orden en que la sala los vio, un show por lugar con su lugar y su premio", async () => {
    await sellarCon(3, TRES);
    const { m, app } = await verShows(2);
    m.verDeNuevo();
    // Primero el lugar 3, que la sala vio primero, con su premio y sin nadie antes.
    await vi.waitFor(() => expect(h.juego).toHaveBeenCalledTimes(3));
    expect(h.juego).toHaveBeenLastCalledWith([P3]);
    expect(h.lugares.at(-1)).toEqual({ lugar: 3, anteriores: [], total: 3 });
    expect(h.tarjeta.mock.calls.at(-1)?.[5]).toBe("Libro");
    expect(h.tarjeta.mock.calls.at(-1)?.[12]).toEqual({ lugar: 3, total: 3, yaGanaron: [] });
    h.fin?.();
    // Después el lugar 2, sin quien ganó el 3, que la tarjeta nombra en chico.
    await vi.waitFor(() => expect(h.juego).toHaveBeenCalledTimes(4));
    expect(h.juego).toHaveBeenLastCalledWith([P2]);
    expect(h.lugares.at(-1)).toEqual({ lugar: 2, anteriores: [P3], total: 3, lugares: [3] });
    expect(h.listas.at(-1)).not.toContain(N3);
    expect(h.tarjeta.mock.calls.at(-1)?.[5]).toBe("Termo");
    expect(h.tarjeta.mock.calls.at(-1)?.[12]).toEqual({ lugar: 2, total: 3, yaGanaron: [N3] });
    h.fin?.();
    // Y nunca el lugar 1, que todavía espera su show. La repetición no revela nada.
    await new Promise((r) => setTimeout(r, 0));
    expect(h.juego).toHaveBeenCalledTimes(4);
    expect(app.drawn?.revelados).toBe(2);
    expect(cards()).not.toContain(N1);
    // Terminada la repetición, Siguiente premio sigue con el lugar 1.
    m.siguientePremio();
    await vi.waitFor(() => expect(h.juego).toHaveBeenCalledTimes(5));
    expect(h.juego).toHaveBeenLastCalledWith([P1]);
  });

  it("Ver de nuevo con todos vistos repite los tres, del 3 al 1, y la ruleta lleva la medalla de cada lugar", async () => {
    const { app } = await sellarCon(3, TRES);
    app.game = "wheel";
    const { m } = await verShows(3);
    m.verDeNuevo();
    for (const [n, ganador, lugar] of [[4, P3, 3], [5, P2, 2], [6, P1, 1]] as const) {
      await vi.waitFor(() => expect(h.juego).toHaveBeenCalledTimes(n));
      expect(h.juego).toHaveBeenLastCalledWith([ganador]);
      expect((h.lugares.at(-1) as { lugar: number }).lugar).toBe(lugar);
      h.fin?.();
    }
    expect(h.lugares.at(-1)).toEqual({ lugar: 1, anteriores: [P3, P2], total: 3, lugares: [3, 2] });
  });

  it("No está va con el lugar de cada tarjeta, el mismo del comprobante", async () => {
    await sellarCon(3, TRES);
    const { m, app } = await verShows(3);
    const cajas = [...document.querySelectorAll<HTMLElement>("#winner-cards .ausente[data-k]")];
    expect(cajas).toHaveLength(3);
    for (const caja of cajas) {
      const k = Number(caja.dataset.k);
      const nombre = caja.closest(".winner-card")?.querySelector(".winner-name");
      expect(nombre?.id).toBe(`wn-${k}`);
      expect(nombre?.textContent).toBe(V.list[ESPERADOS[k] as number]);
    }
    // No está en el lugar 3: sale quien ganó el 3 en el comprobante, con todos los que ganaron fuera de la lista nueva.
    m.newDraw("ausente", 2);
    expect(h.unfreeze).toHaveBeenCalledTimes(1);
    expect(app.drawn).toBeNull();
    const quedan = String(h.unfreeze.mock.calls[0]?.[0]).split("\n");
    for (const n of [N1, N2, N3]) expect(quedan).not.toContain(n);
  });

  it("mientras faltan lugares No está se ofrece solo de los que ya se vieron, con su lugar de verdad (#744)", async () => {
    await sellarCon(3, TRES);
    await verShows(2);
    expect([...document.querySelectorAll<HTMLElement>("#winner-cards .ausente")].map((c) => c.dataset.k)).toEqual(["1", "2"]);
  });

  it("quien no está se marca con premios por salir, nada se frena, y al final la principal los sortea juntos (#744)", async () => {
    await sellarCon(3, TRES);
    const { m, app } = await verShows(1), oyo = vi.fn();
    document.addEventListener("tinkazo:se-deja", oyo);
    const caja = (k: number): HTMLElement => document.querySelector(`#winner-cards .ausente[data-k="${k}"]`) as HTMLElement;
    const tocar = (k: number): void => {
      const e = new Event("click", { bubbles: true });
      Object.defineProperty(e, "target", { value: caja(k).querySelector("button") });
      m.alTocarGanadores(e);
    };
    tocar(2);
    expect(caja(2).textContent).toBe("No está. Al final se sortea de nuevo: Libro.Volvió");
    // Un toque, sin pregunta, y el que sigue sigue siendo el que sigue.
    expect(document.querySelector("[data-ausente-si]")).toBeNull();
    expect(botonSiguiente()).toBe("Siguiente: Termo");
    expect(h.unfreeze).not.toHaveBeenCalled();
    m.siguientePremio();
    await vi.waitFor(() => expect(h.juego).toHaveBeenCalledTimes(2));
    h.fin?.();
    await vi.waitFor(() => expect(app.drawn?.revelados).toBe(2));
    // La marca sigue en la tarjeta que se volvió a pintar.
    expect(caja(2).querySelector("button")?.textContent).toBe("Volvió");
    m.siguientePremio();
    await vi.waitFor(() => expect(h.juego).toHaveBeenCalledTimes(3));
    h.fin?.();
    await vi.waitFor(() => expect(app.drawn?.revelados).toBe(3));
    expect(botonSiguiente()).toBe("Sortear de nuevo: Libro");
    expect(document.getElementById("again-left")?.textContent).toBe("Falta sortear de nuevo: Libro");
    tocar(0);
    expect(botonSiguiente()).toBe("Sortear de nuevo 2 premios");
    // Apareció una de las dos, y vuelve a faltar.
    tocar(2);
    expect(botonSiguiente()).toBe("Sortear de nuevo: Bici");
    tocar(2);
    // El sello y el comprobante del primero no cambian.
    expect(app.drawn?.winners).toEqual(ESPERADOS);
    expect(document.getElementById("proof")?.textContent).toContain(`winners=[${ESPERADOS.join(",")}]`);
    m.siguientePremio();
    expect(h.unfreeze).toHaveBeenCalledTimes(1);
    const quedan = String(h.unfreeze.mock.calls[0]?.[0]).split("\n");
    for (const n of [N1, N2, N3]) expect(quedan).not.toContain(n);
    // Uno por premio, en el orden de los premios.
    expect((oyo.mock.calls[0]?.[0] as CustomEvent<{ faltaron: string[]; lugares: number[] }>).detail).toMatchObject({ faltaron: [N1, N3], lugares: [0, 2] });
    // Los celulares sacan de lo que salió esos premios, y no todo lo de esas personas.
    expect((await import("./quien-no-esta")).aQuienesSeReemplaza(quedan)?.lugares).toEqual([0, 2]);
    document.removeEventListener("tinkazo:se-deja", oyo);
  });

  it("Mis sorteos anota también el premio que esa persona gana después, y con un solo premio no se olvida (#744)", async () => {
    await sellarCon(3, TRES);
    const { m, app } = await verShows(1), { marcarQuienNoEsta } = await import("./quien-no-esta");
    h.ausentes.mockClear();
    marcarQuienNoEsta(2);
    await vi.waitFor(() => expect(h.ausentes).toHaveBeenLastCalledWith([2]));
    // La misma persona gana también el que sigue.
    history.replaceState(null, "", "/?modo=participaciones");
    if (app.frozen) app.frozen.names[P2] = `${N3} (2/2)`;
    if (app.frozen) app.frozen.names[P3] = `${N3} (1/2)`;
    m.siguientePremio();
    await vi.waitFor(() => expect(h.juego).toHaveBeenCalledTimes(2));
    h.fin?.();
    await vi.waitFor(() => expect(h.ausentes).toHaveBeenLastCalledWith([1, 2]));
  });

  it("al reemplazar a la vez un lugar con premio y uno sin premio, el premio no queda para los dos (#744)", async () => {
    await sellarCon(3, "1.er premio: Bici, 2.º premio: Termo");
    const { m } = await verShows(3), { marcarQuienNoEsta } = await import("./quien-no-esta");
    marcarQuienNoEsta(1);
    marcarQuienNoEsta(2);
    m.newDraw("ausente");
    expect(h.premio).toHaveBeenLastCalledWith("Termo + Premio 3 del sorteo anterior");
  });

  it("con un solo premio, No está sortea de nuevo en el mismo toque, y Mis sorteos lo anota igual (#744)", async () => {
    h.drawOnChain.mockResolvedValue({ winners: ESPERADOS.slice(0, 1), randomness: V.quicknet.randomness, txHash: TX });
    await sellarCon(1, "Bici");
    const { m, app } = await verShows(1);
    h.ausentes.mockClear();
    m.newDraw("ausente", 0);
    expect(app.drawn).toBeNull();
    await vi.waitFor(() => expect(h.ausentes).toHaveBeenCalled());
    expect(h.ausentes.mock.calls).toEqual([[[0]]]);
  });

  it("marcar a alguien no arma de nuevo el panel de los premios: puede haber un pago a medias (#744)", async () => {
    h.pagos = true;
    try {
      await sellarCon(3, TRES);
      await verShows(3);
      await vi.waitFor(() => expect(h.pagosMostrados).toHaveBeenCalled());
      h.pagosMostrados.mockClear();
      h.pagosRepasados.mockClear();
      const { marcarQuienNoEsta } = await import("./quien-no-esta");
      marcarQuienNoEsta(1);
      await vi.waitFor(() => expect(h.pagosRepasados).toHaveBeenCalledTimes(1));
      expect(h.pagosMostrados).not.toHaveBeenCalled();
    } finally {
      h.pagos = false;
    }
  });

  it("si vuelven todos, la principal es otra vez Otro sorteo", async () => {
    await sellarCon(3, TRES);
    await verShows(3);
    const { marcarQuienNoEsta } = await import("./quien-no-esta");
    marcarQuienNoEsta(1);
    expect(botonSiguiente()).toBe("Sortear de nuevo: Termo");
    marcarQuienNoEsta(1);
    expect(botonSiguiente()).toBe("Otro sorteo");
  });
});

describe("quien ya ganó sale del show siguiente, en todos los juegos (issue #630)", () => {
  const JUEGOS = ["race", "sapo", "trompo", "pinata", "wheel", "guajojo", "toborochi", "bolillas"] as const;
  for (const juego of JUEGOS) {
    it(`${juego}: el show del segundo premio que se ve ${juego === "wheel" ? "deja en la rueda, apagado, a quien ya ganó" : "va sin quien ya ganó"}, y gana quien eligió el protocolo`, async () => {
      const { app } = await sellarCon(3, TRES);
      app.game = juego;
      const { m } = await verShows(1);
      m.siguientePremio();
      await vi.waitFor(() => expect(h.juego).toHaveBeenCalledTimes(2));
      expect(h.juegos[1]).toBe(juego);
      // Gana el del protocolo: el lugar 2 del comprobante.
      expect(h.juego).toHaveBeenLastCalledWith([P2]);
      const lista = h.listas[1] ?? [];
      if (juego === "wheel") {
        // La ruleta lo deja en la rueda, apagado y con la medalla de su lugar: el 3.
        expect(lista).toEqual(V.list);
        expect(h.lugares[1]).toEqual({ lugar: 2, anteriores: [P3], total: 3, lugares: [3] });
      } else {
        expect(lista).not.toContain(N3);
        expect(lista).toEqual(V.list.filter((_, i) => i !== P3));
      }
      // La tarjeta lo nombra en chico.
      expect(h.tarjeta.mock.calls.at(-1)?.[12]).toEqual({ lugar: 2, total: 3, yaGanaron: [N3] });
      // Y en el tercero, sin los dos que ya ganaron.
      h.fin?.();
      await vi.waitFor(() => expect(app.drawn?.revelados).toBe(2));
      m.siguientePremio();
      await vi.waitFor(() => expect(h.juego).toHaveBeenCalledTimes(3));
      expect(h.juego).toHaveBeenLastCalledWith([P1]);
      if (juego === "wheel") expect(h.lugares[2]).toEqual({ lugar: 1, anteriores: [P3, P2], total: 3, lugares: [3, 2] });
      else expect(h.listas[2]).toEqual(V.list.filter((_, i) => i !== P2 && i !== P3));
    });
  }
});

describe("cada premio termina en grande (issue #630)", () => {
  it("Siguiente premio tocado desde el resultado en grande termina otra vez en grande", async () => {
    await sellarCon(3, TRES);
    const { m } = await verShows(1);
    expect(h.grande).not.toHaveBeenCalled();
    const { marcarSiguienteEnGrande } = await import("./siguiente-en-grande");
    marcarSiguienteEnGrande();
    m.siguientePremio();
    await vi.waitFor(() => expect(h.juego).toHaveBeenCalledTimes(2));
    h.fin?.();
    await vi.waitFor(() => expect(h.grande).toHaveBeenCalledTimes(1));
  });

  it("tocado desde la página, el resultado queda en la página, como siempre", async () => {
    await sellarCon(3, TRES);
    const { m, app } = await verShows(1);
    m.siguientePremio();
    await vi.waitFor(() => expect(h.juego).toHaveBeenCalledTimes(2));
    h.fin?.();
    await vi.waitFor(() => expect(app.drawn?.revelados).toBe(2));
    await new Promise((r) => setTimeout(r, 0));
    expect(h.grande).not.toHaveBeenCalled();
  });
});

describe("con la pantalla nueva del show (#773)", () => {
  /** La pantalla del show, que puede no abrir su escena. */
  async function conElShow(seAbre: boolean): Promise<void> {
    document.body.dataset.mundo = "1";
    (await import("./show/enganche")).ponerPantallaDelShow({ gente: () => () => true, tarjeta: () => undefined, empieza: () => undefined, termina: () => undefined, resultado: () => seAbre, noEstaba: () => undefined, amigo: () => false });
  }
  const qrGrandes = (): number => h.contar.mock.calls.filter(([que, con]) => que === "share" && (con as { channel?: string }).channel === "qr_big").length;
  afterEach(() => {
    delete document.body.dataset.mundo;
  });

  it("el QR a la vista se cuenta una sola vez, también si la escena no se abrió y va la pantalla grande de siempre", async () => {
    for (const seAbre of [true, false]) {
      h.contar.mockReset();
      h.juego.mockReset();
      await conElShow(seAbre);
      await sellarCon(3, TRES);
      await verShows(1);
      await vi.waitFor(() => expect(h.grande).toHaveBeenCalledTimes(seAbre ? 0 : 1));
      expect(qrGrandes()).toBe(1);
    }
  });

  it("Siguiente premio tocado en la página no se trata como si viniera de la pantalla grande", async () => {
    await conElShow(true);
    await sellarCon(3, TRES);
    const { m, app } = await verShows(1);
    await conElShow(false);
    h.soltar.mockReset();
    m.siguientePremio();
    await vi.waitFor(() => expect(h.juego).toHaveBeenCalledTimes(2));
    h.fin?.();
    await vi.waitFor(() => expect(app.drawn?.revelados).toBe(2));
    await new Promise((r) => setTimeout(r, 0));
    // La escena no abrió: se vuelve al lugar y se suelta la pantalla completa que pidió el juego.
    expect(h.grande).not.toHaveBeenCalled();
    expect(h.soltar).toHaveBeenCalled();
    // Y si no sigue ningún show, no toca la pantalla completa.
    (app.drawn as { noCoincide?: boolean }).noCoincide = true;
    h.soltar.mockReset();
    m.siguientePremio();
    expect(h.soltar).not.toHaveBeenCalled();
  });

  it("y desde la escena sí, sin bajar la pantalla grande que no va a usar", async () => {
    await conElShow(true);
    await sellarCon(3, TRES);
    const { m } = await verShows(1);
    await conElShow(false);
    const { marcarSiguienteEnGrande } = await import("./siguiente-en-grande");
    marcarSiguienteEnGrande();
    m.siguientePremio();
    await vi.waitFor(() => expect(h.juego).toHaveBeenCalledTimes(2));
    h.fin?.();
    await vi.waitFor(() => expect(h.grande).toHaveBeenCalledTimes(1));
    expect(readFileSync(join(process.cwd(), "src/ui/draw.ts"), "utf8")).toContain('if (!pantallaLista && !pantallaDelShow()) void import("./pantalla")');
  });
});

describe("nada adelanta a los que faltan (issue #630)", () => {
  const COMPARTIR = ["btn-proof", "btn-copy", "btn-whatsapp", "btn-email"];
  const aLaVista = (): string[] => COMPARTIR.filter((id) => document.getElementById(id)?.style.display !== "none");

  it("mientras faltan lugares, Compartir, Copiar, WhatsApp y Correo no están, y vuelven cuando se vieron todos", async () => {
    await sellarCon(3, TRES);
    const { m, app } = await verShows(1);
    expect(aLaVista()).toEqual([]);
    m.siguientePremio();
    await vi.waitFor(() => expect(h.juego).toHaveBeenCalledTimes(2));
    h.fin?.();
    await vi.waitFor(() => expect(app.drawn?.revelados).toBe(2));
    expect(aLaVista()).toEqual([]);
    m.siguientePremio();
    await vi.waitFor(() => expect(h.juego).toHaveBeenCalledTimes(3));
    h.fin?.();
    await vi.waitFor(() => expect(app.drawn?.revelados).toBe(3));
    expect(aLaVista()).toEqual(COMPARTIR);
    // Al lado de Otro sorteo, que es la principal (#854).
    expect(document.getElementById("btn-proof")?.className).toBe("ghost");
    expect(document.getElementById("btn-again-sin")?.className).toBe("primary otro-sorteo");
  });

  it("el QR del comprobante de la página no está mientras faltan lugares, y vuelve con el último", async () => {
    await sellarCon(3, TRES);
    const qr = (): string | undefined => {
      const caja = document.getElementById("qr-box");
      // La hoja de estilos le hace lugar por su marca, que va siempre con ella.
      expect(caja?.hasAttribute("data-fuera")).toBe(caja?.style.display === "none");
      return caja?.style.display;
    };
    // El comprobante lista a todos los ganadores: con el QR a la vista, quien lo escanea ve antes el premio mayor.
    const dibujado = async (): Promise<void> => {
      await vi.waitFor(() => expect(h.qr).toHaveBeenCalled());
      await new Promise((r) => setTimeout(r, 0));
    };
    const { m, app } = await verShows(1);
    await dibujado();
    expect(qr()).toBe("none");
    h.qr.mockClear();
    m.siguientePremio();
    await vi.waitFor(() => expect(h.juego).toHaveBeenCalledTimes(2));
    h.fin?.();
    await vi.waitFor(() => expect(app.drawn?.revelados).toBe(2));
    await dibujado();
    expect(qr()).toBe("none");
    m.siguientePremio();
    await vi.waitFor(() => expect(h.juego).toHaveBeenCalledTimes(3));
    h.fin?.();
    await vi.waitFor(() => expect(app.drawn?.revelados).toBe(3));
    await vi.waitFor(() => expect(qr()).toBe("block"));
  });

  it("el panel de los premios pagados sale recién con todos vistos", async () => {
    h.pagos = true;
    await sellarCon(3, TRES);
    const { m, app } = await verShows(2);
    await new Promise((r) => setTimeout(r, 0));
    expect(h.pagosMostrados).not.toHaveBeenCalled();
    m.siguientePremio();
    await vi.waitFor(() => expect(h.juego).toHaveBeenCalledTimes(3));
    h.fin?.();
    await vi.waitFor(() => expect(app.drawn?.revelados).toBe(3));
    await vi.waitFor(() => expect(h.pagosMostrados).toHaveBeenCalledTimes(1));
  });

  it("con lo guardado en duda y lugares por mostrar, el panel de los premios pagados no sale (issue #641)", async () => {
    h.pagos = true;
    // El contrato grabó otros ganadores: el resultado queda en duda y los lugares que faltan no se muestran.
    h.drawOnChain.mockResolvedValue({ winners: [4, 3, 11], randomness: V.quicknet.randomness, txHash: TX });
    const consola = vi.spyOn(console, "error").mockImplementation(() => undefined);
    try {
      await sellarCon(3, TRES);
      const m = await import("./draw");
      void m.draw();
      await vi.waitFor(() => expect(document.getElementById("grab-estado")?.dataset.grabacion).toBe("no-coincide"));
      await vi.waitFor(() => expect(h.juego).toHaveBeenCalledTimes(1));
      h.fin?.();
      await vi.waitFor(() => expect(cards()).toContain(N3));
      // El panel se pide al cargar `pagos-resultado`: se espera esa misma carga y después se deja correr lo que la sigue,
      // así la afirmación de abajo no depende de cuánto tarda la importación.
      await import("./pagos-resultado");
      await new Promise((r) => setTimeout(r, 0));
      expect(h.pagosMostrados).not.toHaveBeenCalled();
    } finally {
      consola.mockRestore();
    }
  });

  it("Ver registro no está mientras faltan lugares, y vuelve con el último (issue #641)", async () => {
    await sellarCon(3, TRES);
    const registro = (): HTMLAnchorElement => document.getElementById("btn-registro") as HTMLAnchorElement;
    const { m, app } = await verShows(1);
    // El sorteo ya quedó guardado: su registro nombra también a quien ganó el premio mayor.
    await vi.waitFor(() => expect(app.drawn?.drawTx).toBe(TX));
    expect(registro().hidden).toBe(true);
    expect(registro().getAttribute("href")).toBeNull();
    m.siguientePremio();
    await vi.waitFor(() => expect(h.juego).toHaveBeenCalledTimes(2));
    h.fin?.();
    await vi.waitFor(() => expect(app.drawn?.revelados).toBe(2));
    expect(registro().hidden).toBe(true);
    m.siguientePremio();
    await vi.waitFor(() => expect(h.juego).toHaveBeenCalledTimes(3));
    h.fin?.();
    await vi.waitFor(() => expect(app.drawn?.revelados).toBe(3));
    await vi.waitFor(() => expect(registro().hidden).toBe(false));
    expect(registro().getAttribute("href")).toContain(TX);
  });

  it("Mis sorteos sabe que el sorteo en pantalla tiene lugares por mostrar, y deja de saberlo con el último (issue #641)", async () => {
    await sellarCon(3, TRES);
    const { m, app } = await verShows(1);
    // La fila de Mis sorteos y el panel de la cuenta preguntan esto antes de nombrar a alguien (`lugares-por-ver.ts`).
    const { faltanLugaresDe } = await import("./lugares-por-ver");
    const fila = { listHash: V.list_hash, round: V.quicknet.round };
    expect(faltanLugaresDe(fila)).toBe(true);
    // Otro sorteo no es el de la pantalla.
    expect(faltanLugaresDe({ ...fila, round: fila.round + 1 })).toBe(false);
    for (const s of [2, 3]) {
      m.siguientePremio();
      await vi.waitFor(() => expect(h.juego).toHaveBeenCalledTimes(s));
      h.fin?.();
      await vi.waitFor(() => expect(app.drawn?.revelados).toBe(s));
      expect(faltanLugaresDe(fila)).toBe(s < 3);
    }
  });

  it("las otras pestañas lo saben desde antes de anotar a quien ganó, hasta el último lugar (issue #663)", async () => {
    const clave = `tinkazo.lugares-por-ver.${V.list_hash}.${V.quicknet.round}`;
    await sellarCon(3, TRES);
    const { m, app } = await verShows(1);
    await vi.waitFor(() => expect(h.anotado).toHaveBeenCalled());
    expect(h.anotado.mock.calls[0]?.[1]).toEqual([clave]);
    for (const s of [2, 3]) {
      expect(localStorage.getItem(clave)).not.toBeNull();
      m.siguientePremio();
      await vi.waitFor(() => expect(h.juego).toHaveBeenCalledTimes(s));
      expect(localStorage.getItem(clave)).not.toBeNull();
      h.fin?.();
      await vi.waitFor(() => expect(app.drawn?.revelados).toBe(s));
    }
    expect(localStorage.getItem(clave)).toBeNull();
  });

  it("la fila de Mis sorteos dice si la sala vio el último premio: recargar a la mitad no da por visto el sorteo", async () => {
    await sellarCon(3, TRES);
    // Las filas las guarda Mis sorteos de verdad, con lo que sabe del sorteo en pantalla en ese momento.
    const { remember } = await vi.importActual<typeof import("./history")>("./history");
    h.anotado.mockImplementation((f: Parameters<typeof remember>[0]) => remember(f));
    const guardado: string[] = [], anotarLoGuardado = async (veces: number): Promise<void> => {
      await vi.waitFor(() => expect(h.anotado.mock.calls.filter(([f]) => (f as { proof?: string }).proof)).toHaveLength(veces));
      guardado.push(localStorage.getItem("tinkazo.history.testnet") ?? "");
    };
    const { m, app } = await verShows(1);
    await anotarLoGuardado(1);
    for (const s of [2, 3]) {
      m.siguientePremio();
      await vi.waitFor(() => expect(h.juego).toHaveBeenCalledTimes(s));
      h.fin?.();
      await vi.waitFor(() => expect(app.drawn?.revelados).toBe(s));
      await anotarLoGuardado(s);
    }
    // Lo que sabe la página del evento, si se abre después de cada premio en este aparato: la marca de las otras pestañas ya no está.
    const loVio: boolean[] = [];
    for (const filas of guardado) {
      localStorage.clear();
      localStorage.setItem("tinkazo.history.testnet", filas);
      vi.resetModules();
      const [{ loVioAlSortear }, { claveDelShow }] = await Promise.all([import("../visto-al-sortear"), import("../shows-vistos")]);
      loVio.push(loVioAlSortear(claveDelShow({ ronda: V.quicknet.round, huella: V.list_hash, k: 3 })));
      // Terminar de guardar la fila después de recargar no cambia lo que se vio.
      const { remember: otraVez, historyOf } = await vi.importActual<typeof import("./history")>("./history"), [fila] = JSON.parse(filas) as { organizer: string }[];
      const suya = historyOf(fila?.organizer ?? "")[0] as Parameters<typeof otraVez>[0];
      otraVez({ ...suya, porGrabar: false });
      expect(historyOf(suya.organizer)[0]?.vistos).toBe(suya.vistos);
    }
    expect(loVio).toEqual([false, false, true]);
  });

  it("Mis sorteos anota cuántos premios vio la sala: ninguno mientras corre el primer show, y uno más con cada uno (#955)", async () => {
    await sellarCon(3, TRES);
    const { m, app } = await verShows(1);
    const vistos = (): unknown[] => h.anotado.mock.calls.map(([e]) => (e as { vistos?: number }).vistos).filter((v) => v !== undefined);
    await vi.waitFor(() => expect(vistos()).toEqual([0, 1]));
    // Y cuándo se jugó: la lista se pudo cerrar mucho antes.
    const hace = (h.anotado.mock.calls as [{ vistos?: number; jugadoAt?: number }][]).filter(([e]) => e.vistos !== undefined).map(([e]) => Date.now() / 1000 - (e.jugadoAt ?? 0));
    for (const s of hace) expect(Math.abs(s)).toBeLessThan(120);
    for (const s of [2, 3]) {
      m.siguientePremio();
      await vi.waitFor(() => expect(h.juego).toHaveBeenCalledTimes(s));
      h.fin?.();
      await vi.waitFor(() => expect(app.drawn?.revelados).toBe(s));
    }
    await vi.waitFor(() => expect(vistos()).toEqual([0, 1, 2, 3]));
  });

  it("y lo anota apenas se dice quién ganó, antes de que termine el festejo: si ahí se corta la luz, no se vuelve a esconder (#955)", async () => {
    await sellarCon(3, TRES);
    const m = await import("./draw"), lienzo = document.getElementById("race-canvas") as HTMLElement;
    const anotado = (): unknown[] => h.anotado.mock.calls.map(([e]) => [(e as { vistos?: number }).vistos, (e as { proof?: string }).proof !== undefined, "porGrabar" in (e as object)]).filter(([v]) => v !== undefined);
    await m.draw();
    await vi.waitFor(() => expect(h.juego).toHaveBeenCalledTimes(1));
    await vi.waitFor(() => expect(anotado()).toEqual([[0, false, true]]));
    lienzo.dataset.corona = "1";
    // Sin tocar si falta guardarlo, que lo sabe la grabación.
    await vi.waitFor(() => expect(anotado().at(-1)).toEqual([1, false, false]));
    h.fin?.();
    await vi.waitFor(() => expect(anotado().at(-1)).toEqual([1, true, true]));
    m.siguientePremio();
    await vi.waitFor(() => expect(h.juego).toHaveBeenCalledTimes(2));
    lienzo.dataset.corona = "2";
    await vi.waitFor(() => expect(anotado().at(-1)).toEqual([2, false, false]));
    h.fin?.();
    await vi.waitFor(() => expect(anotado().at(-1)).toEqual([2, true, true]));
  });

  describe("Ver el show desde Mis sorteos (#955)", () => {
    const anotados = (clave: "vistos" | "porGrabar"): unknown[] => h.anotado.mock.calls.map(([e]) => (e as Record<string, unknown>)[clave]).filter((v) => v !== undefined);
    const grab = (): string | undefined => document.getElementById("grab-estado")?.dataset.grabacion;

    it("visto hasta la mitad, sigue por el premio que falta: lo que la sala ya vio queda en la página y no se vuelve a pasar", async () => {
      const { app } = await sellarCon(3, TRES);
      Object.assign(app.frozen as object, { deAntes: { vistos: 2, ausentes: [2] } });
      const m = await import("./draw");
      await m.draw();
      await vi.waitFor(() => expect(h.juego).toHaveBeenCalledTimes(1));
      // El show es el del premio mayor, el único que falta, y la tarjeta habla de ese.
      expect(h.juego).toHaveBeenCalledWith([P1]);
      expect(h.tarjeta).toHaveBeenCalledTimes(1);
      expect(h.tarjeta.mock.calls[0]?.[12]).toMatchObject({ lugar: 1, total: 3 });
      expect([app.drawn?.revelados, app.drawn?.ausentes]).toEqual([2, [2]]);
      expect(cards()).toContain(N3);
      expect(cards()).toContain(N2);
      expect(cards()).not.toContain(N1);
      h.fin?.();
      await vi.waitFor(() => expect(cards()).toContain(N1));
      expect(app.drawn?.revelados).toBe(3);
      await vi.waitFor(() => expect(anotados("vistos").at(-1)).toBe(3));
      expect(Math.min(...(anotados("vistos") as number[]))).toBe(2);
      // Faltaba guardarlo: se guarda solo, una vez, como cualquier otro.
      await vi.waitFor(() => expect(app.drawn?.drawTx).toBe(TX));
      expect(h.drawOnChain).toHaveBeenCalledTimes(1);
    });

    it.each([["de un premio", 1, 0], ["de tres, con dos vistos", 3, 2]] as const)("uno ya guardado (%s) no se vuelve a guardar ni pide nada", async (_, premios, vistos) => {
      const { app } = await sellarCon(premios, premios === 1 ? "Bici" : TRES);
      Object.assign(app.frozen as object, { deAntes: { vistos, grabado: { drawTx: TX } } });
      const { draw } = await import("./draw");
      await draw();
      await vi.waitFor(() => expect(h.juego).toHaveBeenCalledTimes(1));
      h.fin?.();
      await vi.waitFor(() => expect(cards()).toContain(V.list[app.drawn?.winners[0] ?? -1]));
      await vi.waitFor(() => expect(anotados("vistos").at(-1)).toBe(premios));
      expect(h.drawOnChain).not.toHaveBeenCalled();
      expect([app.drawn?.guardado, app.drawn?.drawTx, grab()]).toEqual([true, TX, "guardado"]);
      expect(new Set(anotados("porGrabar"))).toEqual(new Set([false]));
      expect((document.getElementById("btn-draw") as HTMLButtonElement).disabled).toBe(true);
    });

    it("lo que quedó por guardar de otro sorteo no sale con el de uno sin sello que se retoma", async () => {
      h.drawOnChain.mockRejectedValue(new Error("no se pudo"));
      const { app } = await sellarCon(1, "Bici");
      const { draw } = await import("./draw");
      await draw();
      await vi.waitFor(() => expect(h.drawOnChain).toHaveBeenCalledTimes(1));
      await sellarCon(3, TRES);
      const { raffleId: _sinSello, ...otro } = app.frozen as unknown as Record<string, unknown>;
      app.frozen = { ...otro, ts: 2, sinSello: true, deAntes: { vistos: 1 } } as never;
      h.juego.mockClear();
      await draw();
      await vi.waitFor(() => expect(h.juego).toHaveBeenCalledWith([P2]));
      expect(h.drawOnChain).toHaveBeenCalledTimes(1);
    });

    it("si la cadena dice otros que los que salen acá, no se da por guardado: se compara como siempre", async () => {
      const consola = vi.spyOn(console, "error").mockImplementation(() => undefined);
      h.drawOnChain.mockResolvedValue({ winners: [P2], randomness: V.quicknet.randomness, txHash: TX });
      const { app } = await sellarCon(1, "Bici");
      Object.assign(app.frozen as object, { deAntes: { vistos: 0, grabado: { winnerIdx: [P2] } } });
      const { draw } = await import("./draw");
      await draw();
      await vi.waitFor(() => expect(app.drawn?.noCoincide).toBe(true));
      consola.mockRestore();
    });
  });

  it("lo que se mira de nuevo se cierra en el acto a la mitad, sin contar 3, 2, 1, aunque falten premios (#955)", async () => {
    await sellarCon(3, TRES);
    const { m } = await verShows(1), contado = vi.fn((e: Event) => e.preventDefault());
    document.addEventListener("tinkazo:contar", contado);
    try {
      for (const [vez, verlo] of [() => m.verDeNuevo(), () => m.verDeNuevoElLugar(2)].entries()) {
        verlo();
        await vi.waitFor(() => expect(h.juego).toHaveBeenCalledTimes(vez + 2));
        // El juego empezó, y se cierra antes de que diga quién ganó.
        enElEstadio();
        h.fin?.();
        expect(document.body.hasAttribute("data-de-nuevo")).toBe(false);
      }
      expect(contado).not.toHaveBeenCalled();
      // Y Siguiente premio contesta enseguida.
      m.siguientePremio();
      await vi.waitFor(() => expect(h.juego).toHaveBeenCalledTimes(4));
      // Un premio que nadie vio sí lleva su cuenta.
      enElEstadio();
      h.fin?.();
      expect(contado).toHaveBeenCalledTimes(1);
    } finally {
      document.removeEventListener("tinkazo:contar", contado);
    }
  });

  it.each([["antes de empezar", false], ["después de decir quién ganó", true]] as const)("un juego que llegó a su estadio y se cierra %s: el 3, 2, 1 va solo si nadie lo dijo (#955)", async (_, dicho) => {
    const contado = vi.fn((e: Event) => e.preventDefault());
    document.addEventListener("tinkazo:contar", contado);
    try {
      await sellarCon(1, "Bici");
      // Lo que quedó anotado del show de antes no cuenta.
      if (!dicho) (document.getElementById("race-canvas") as HTMLElement).dataset.corona = "1";
      await (await import("./draw")).draw();
      await vi.waitFor(() => expect(h.juego).toHaveBeenCalledTimes(1));
      enElEstadio();
      if (dicho) (document.getElementById("race-canvas") as HTMLElement).dataset.corona = "2";
      h.fin?.();
      expect(contado).toHaveBeenCalledTimes(dicho ? 0 : 1);
      expect(cards() === "").toBe(!dicho);
    } finally {
      document.removeEventListener("tinkazo:contar", contado);
    }
  });

  it("si la pantalla pasó a otro sorteo mientras el show iba, su final no escribe a quien ganó encima (#955)", async () => {
    h.drawOnChain.mockResolvedValue({ winners: [P1], randomness: V.quicknet.randomness, txHash: TX });
    const { app } = await sellarCon(1, "Bici");
    const m = await import("./draw");
    await m.draw();
    await vi.waitFor(() => expect(h.juego).toHaveBeenCalledTimes(1));
    const otro = { ...(app.frozen as object), listHash: "ef".repeat(32), raffleId: 8n } as never;
    app.frozen = otro;
    app.drawn = null;
    h.fin?.();
    await new Promise((r) => setTimeout(r, 50));
    expect(cards()).toBe("");
    expect([app.frozen === otro, app.drawn]).toEqual([true, null]);
  });

  it("lo que se mira de nuevo queda marcado mientras dura, y un premio nuevo no (#955)", async () => {
    await sellarCon(3, TRES);
    const { m } = await verShows(1);
    const deNuevo = (): boolean => document.body.hasAttribute("data-de-nuevo");
    m.verDeNuevo();
    await vi.waitFor(() => expect(h.juego).toHaveBeenCalledTimes(2));
    expect(deNuevo()).toBe(true);
    h.fin?.();
    await vi.waitFor(() => expect(deNuevo()).toBe(false));
    m.verDeNuevoElLugar(2);
    await vi.waitFor(() => expect(h.juego).toHaveBeenCalledTimes(3));
    expect(deNuevo()).toBe(true);
    h.fin?.();
    await vi.waitFor(() => expect(deNuevo()).toBe(false));
    m.siguientePremio();
    await vi.waitFor(() => expect(h.juego).toHaveBeenCalledTimes(4));
    expect(deNuevo()).toBe(false);
    h.fin?.();
  });

  it("con un premio solo, las otras pestañas esperan a que termine el show (issue #663)", async () => {
    const clave = `tinkazo.lugares-por-ver.${V.list_hash}.${V.quicknet.round}`;
    h.drawOnChain.mockResolvedValue({ winners: [P1], randomness: V.quicknet.randomness, txHash: TX });
    await sellarCon(1);
    const { draw } = await import("./draw");
    const { faltanLugaresDe } = await import("./lugares-por-ver");
    await draw();
    await vi.waitFor(() => expect(h.juego).toHaveBeenCalledWith([P1]));
    expect(localStorage.getItem(clave)).not.toBeNull();
    expect(faltanLugaresDe({ listHash: V.list_hash, round: V.quicknet.round })).toBe(true);
    h.fin?.();
    await vi.waitFor(() => expect(cards()).toContain(N1));
    expect(localStorage.getItem(clave)).toBeNull();
    expect(faltanLugaresDe({ listHash: V.list_hash, round: V.quicknet.round })).toBe(false);
  });

  it("con lo guardado en duda, Ver registro lleva al comprobante aunque falten lugares, y Cambiar la lista suelta la marca (issue #663)", async () => {
    // El comprobante sin comprimir: jsdom no sabe leer un archivo como flujo.
    vi.stubGlobal("CompressionStream", undefined);
    h.drawOnChain.mockResolvedValue({ winners: [4, 3, 11], randomness: V.quicknet.randomness, txHash: TX });
    const consola = vi.spyOn(console, "error").mockImplementation(() => undefined);
    try {
      await sellarCon(3, TRES);
      const { m, app } = await verShows(1);
      await vi.waitFor(() => expect(app.drawn?.noCoincide).toBe(true));
      const registro = document.getElementById("btn-registro") as HTMLAnchorElement;
      await vi.waitFor(() => expect(registro.hidden).toBe(false));
      const enlace = new URL(registro.href);
      expect(enlace.origin).toBe(location.origin);
      expect(enlace.pathname).toBe("/verificar.html");
      const clave = `tinkazo.lugares-por-ver.${V.list_hash}.${V.quicknet.round}`;
      expect(localStorage.getItem(clave)).not.toBeNull();
      m.newDraw("otraLista");
      expect(localStorage.getItem(clave)).toBeNull();
      expect(registro.hidden).toBe(true);
      expect(registro.getAttribute("href")).toBeNull();
    } finally {
      consola.mockRestore();
      vi.unstubAllGlobals();
    }
  });

  it("con un premio solo, Mis sorteos lo nombra, y el panel de los premios pagados y Ver registro salen como siempre (issue #641)", async () => {
    h.pagos = true;
    h.drawOnChain.mockResolvedValue({ winners: [P1], randomness: V.quicknet.randomness, txHash: TX });
    const { app } = await sellarCon(1);
    const { draw } = await import("./draw");
    await draw();
    await vi.waitFor(() => expect(h.juego).toHaveBeenCalledWith([P1]));
    h.fin?.();
    await vi.waitFor(() => expect(cards()).toContain(N1));
    await vi.waitFor(() => expect(app.drawn?.drawTx).toBe(TX));
    const registro = document.getElementById("btn-registro") as HTMLAnchorElement;
    await vi.waitFor(() => expect(registro.hidden).toBe(false));
    expect(registro.getAttribute("href")).toContain(TX);
    await vi.waitFor(() => expect(h.pagosMostrados).toHaveBeenCalledTimes(1));
    const { faltanLugaresDe } = await import("./lugares-por-ver");
    expect(faltanLugaresDe({ listHash: V.list_hash, round: V.quicknet.round })).toBe(false);
  });

  it("Ver de nuevo con premios distintos promete en cada show lo de un premio, como Siguiente premio (issue #641)", async () => {
    // Con la placa, la ruleta con varios premios en un show encadena giros y promete lo que suman.
    h.webgl = true;
    const state = await sellarCon(3, TRES);
    state.app.game = "wheel";
    const { m } = await verShows(3);
    // Cada show de Siguiente premio es de un lugar: esa es la promesa de un premio.
    const deUnPremio = h.promesas[2] ?? 0;
    expect(h.promesas[1]).toBe(deUnPremio);
    // Control: el escenario llega de verdad a la cadena de giros. Con la repetición de los tres lugares vistos, la promesa
    // es la de la cadena, más larga que la de un premio. Sin esto, la prueba pasaría aunque nada encadenara.
    state.setRepeticion(true);
    expect(state.paceSeconds("normal")).toBeGreaterThan(deUnPremio);
    state.setRepeticion(false);
    m.verDeNuevo();
    for (const n of [4, 5, 6]) {
      await vi.waitFor(() => expect(h.juego).toHaveBeenCalledTimes(n));
      expect(h.promesas.at(-1)).toBe(deUnPremio);
      h.fin?.();
    }
  });

  it("Ver de nuevo con premios iguales sigue prometiendo la cadena de giros de los lugares vistos (issue #641)", async () => {
    h.webgl = true;
    const state = await sellarCon(3, IGUALES);
    state.app.game = "wheel";
    const { m } = await verShows(3);
    const deUnPremio = h.promesas[2] ?? 0;
    // Con premios iguales, Ver de nuevo es un solo show con los tres lugares vistos: la ruleta gira por cada uno.
    m.verDeNuevo();
    await vi.waitFor(() => expect(h.juego).toHaveBeenCalledTimes(4));
    expect(h.promesas.at(-1)).toBeGreaterThan(deUnPremio);
    h.fin?.();
  });
});

describe("la línea de quienes ya ganaron tiene tope (issue #630)", () => {
  it("con cinco premios, el último show nombra a los dos últimos que ganaron y cuántos más", async () => {
    const cinco = V.cases.find((c) => c.k === 5)?.winners ?? [];
    h.drawOnChain.mockResolvedValue({ winners: cinco, randomness: V.quicknet.randomness, txHash: TX });
    await sellarCon(5, "1.er premio: Bici, 2.º premio: Termo, 3.er premio: Libro, 4.º premio: Taza, 5.º premio: Gorra");
    const { m } = await verShows(4);
    m.siguientePremio();
    await vi.waitFor(() => expect(h.juego).toHaveBeenCalledTimes(5));
    expect(h.juego).toHaveBeenLastCalledWith([cinco[0]]);
    // La sala vio los lugares 5, 4, 3 y 2: los dos últimos son el 3 y el 2.
    expect(h.tarjeta.mock.calls.at(-1)?.[12]).toEqual({
      lugar: 1,
      total: 5,
      yaGanaron: [V.list[cinco[2] as number], V.list[cinco[1] as number]],
      masYaGanaron: 2,
    });
  });
});

describe("Siguiente premio desde la pantalla grande que no puede seguir (issue #630)", () => {
  it("con el resultado en duda, suelta la pantalla completa", async () => {
    await sellarCon(3, TRES);
    const { m, app } = await verShows(1);
    (app.drawn as { noCoincide?: boolean }).noCoincide = true;
    h.soltar.mockReset();
    const { marcarSiguienteEnGrande } = await import("./siguiente-en-grande");
    marcarSiguienteEnGrande();
    m.siguientePremio();
    expect(h.soltar).toHaveBeenCalled();
    expect(h.juego).toHaveBeenCalledTimes(1);
  });

  it("con otro show en marcha, también", async () => {
    await sellarCon(3, TRES);
    const { m } = await verShows(1);
    m.verDeNuevo();
    await vi.waitFor(() => expect(h.juego).toHaveBeenCalledTimes(2));
    h.soltar.mockReset();
    const { marcarSiguienteEnGrande } = await import("./siguiente-en-grande");
    marcarSiguienteEnGrande();
    m.siguientePremio();
    expect(h.soltar).toHaveBeenCalled();
    h.fin?.();
  });
});

describe("con una sola persona en juego, gana sola (issue #630)", () => {
  it("el último premio de tres personas y tres premios no arma un show con quienes ya ganaron", async () => {
    const state = await sellarCon(3, TRES);
    const { app } = state;
    app.frozen = { ...(app.frozen as object), names: ["Ana Rojas", "Beto Mamani", "Carla Quispe"] } as never;
    app.drawn = { beacon: { round: V.quicknet.round, randomness: V.quicknet.randomness, signature: V.quicknet.signature }, winners: [2, 0, 1], revelados: 2 } as never;
    const m = await import("./draw");
    await import("./tres-dos-uno");
    // Se retomó y se volvió a la página con Atrás mientras llegaba el número: vuelve para su cuenta, que aparte no se vería.
    document.body.setAttribute("data-show-aparte", "");
    m.siguientePremio();
    // No sale de golpe (#955): primero 3, 2, 1.
    await vi.waitFor(() => expect(document.querySelector(".cortina h2")?.textContent).toBe("3"));
    expect(document.body.hasAttribute("data-show-aparte")).toBe(false);
    const vistos = (): unknown => (app.drawn as { revelados?: number } | null)?.revelados;
    expect(vistos()).toBe(2);
    await vi.waitFor(() => expect(vistos()).toBe(3), { timeout: 8_000 });
    expect(document.querySelector(".cortina")).toBeNull();
    // Sin juego ni tarjeta: no hay con quién competir, y quien ya ganó no vuelve.
    expect(h.juego).not.toHaveBeenCalled();
    expect(h.tarjeta).not.toHaveBeenCalled();
  });
});
