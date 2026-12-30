// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ImportResult } from "./importer-estado";

/**
 * Pegar otra lista después de Cambiar lista (issue 624), con el cuadro de verdad (`participants.ts`) y el resultado de
 * verdad (`draw.ts`). Cambiar lista deja en el cuadro a quienes quedan. Si la persona pega o sube una lista de dos nombres o
 * más sin haber tocado nada, quería empezar con otra: la lista se reemplaza, no se mezcla con la vieja, y una línea lo dice
 * con Recuperar la anterior, que vuelve a poner exactamente lo que había. Un solo nombre, o pegar después de escribir, suma.
 */

const h = vi.hoisted(() => ({
  app: null as null | { frozen: unknown },
  p: null as null | typeof import("./participants"),
  /** Lo que la ventana de importar hace al elegir: la prueba elige qué nombres trae. */
  elegir: null as null | ((r: ImportResult) => void),
}));

// La ventana de importar, de mentira: guarda qué hacer al elegir. Lo demás del importador es el de verdad.
vi.mock("./importer-estado", async (orig) => ({
  ...(await orig<typeof import("./importer-estado")>()),
  abrirVentana: (_s: unknown, alElegir: (r: ImportResult) => void) => {
    h.elegir = alElegir;
  },
}));

vi.mock("./compartir", () => ({ abrirSorteo: () => undefined }));
// Un archivo que no se puede leer se avisa al servidor: en las pruebas, no.
vi.mock("../errores/aviso", () => ({ avisarError: () => undefined }));
vi.mock("./history", () => ({ remember: () => undefined, renderHistory: () => undefined }));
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
vi.mock("./sorteo-seguro", () => ({ sortearConReintentos: async () => ({ ok: false }), sorteoReintentable: () => false, avisoDelReintento: () => "drawTry" }));
vi.mock("./proteger-flujo", () => ({ pideProtegerLaCuenta: async () => false, protegerLaCuenta: async () => false }));
vi.mock("../contar", () => ({ contar: () => false, contarPractica: () => undefined, contarUnaVez: () => undefined, errorContable: (c: string) => c, refDe: () => ({}), recordarOrigen: () => undefined }));
vi.mock("./siguiente", () => ({ actualizarPaso: () => undefined, verError: () => undefined }));
vi.mock("../protocol/drand", () => ({ decompressG1: (s: string) => s }));
vi.mock("../protocol/firma", () => ({ verifyRoundAsync: async () => true }));
vi.mock("./freeze", () => ({
  alElegirDespuesDelResultado: () => undefined,
  irAlSelectorParaOtro: () => undefined,
  juegoParaVerDeNuevo: () => undefined,
  marcarShow: () => undefined,
  pintarNotaDelJuego: () => undefined,
  rotarJuego: () => undefined,
  secondsToRound: () => 0,
  // Como el de verdad: el sorteo deja de estar sellado, la lista se abre y el cuadro queda con la lista que recibe.
  unfreeze: (lista: string) => {
    if (h.app) h.app.frozen = null;
    h.p?.cerrarLista(false);
    h.p?.setList(lista);
  },
}));
vi.mock("./pantalla-completa", () => ({ pedirPantallaCompleta: () => undefined, soltarPantallaCompleta: () => undefined }));
vi.mock("./gamecard", () => ({ CARD_SECONDS: 5, showGameCard: () => null }));
vi.mock("./wallet-ui", () => ({ currentSession: () => ({ address: "GAAA" }) }));
vi.mock("./qr", () => ({ pintarQrDelComprobante: async () => undefined }));
vi.mock("./leyenda", () => ({ pintarLeyenda: () => undefined }));
vi.mock("./logo-sorteo", () => ({ pintarLogoEnElResultado: () => undefined, quitarLogoDelResultado: () => undefined }));
vi.mock("../games/engine", () => ({ usePixi: () => false }));
vi.mock("../games/lore", () => ({ loreFor: () => null }));
vi.mock("../games/overlay", () => ({ seguirEnPantallaCompleta: () => undefined }));
vi.mock("../music", () => ({ startMusic: () => undefined, stopMusic: () => undefined }));
vi.mock("../sound", () => ({ beep: () => undefined, note: () => undefined, sonidoDelJuego: () => "" }));
vi.mock("../enlace-corto", () => ({ acortar: async () => "", alAcortar: () => undefined, cortoGuardado: () => null, ponerLogoDeRuta: () => undefined, rutaDe: () => "" }));

const pagina = readFileSync(join(process.cwd(), "index.html"), "utf8");

const LISTA = ["Ana Rojas", "Beto Paz", "Nora Gil", "Mesa 4", "Mesa 5"];
/** El cuadro como lo deja Cambiar lista: sin Beto Paz ni Mesa 5, que salieron, y en un renglón nuevo. */
const QUEDAN = "Ana Rojas\nNora Gil\nMesa 4\n";
const NOTA = "Beto Paz y Mesa 5 ya ganaron y salieron de la lista.";
/** La línea de la lista nueva: dice también qué pasó con la de antes (#644). */
const LINEA_NUEVA = "Se usó la lista nueva en lugar de la anterior";

const $ = (id: string): HTMLElement => document.getElementById(id) as HTMLElement;
const ta = (): HTMLTextAreaElement => $("ta") as HTMLTextAreaElement;
const nw = (): string => ($("nw") as HTMLInputElement).value;
const seVe = (id: string): boolean => $(id).style.display !== "none";
/** Lo que dice la línea de la lista nueva, o vacío si no se ve. */
const lineaNueva = (): string => (seVe("lista-nueva") ? ($("lista-nueva-texto").textContent ?? "") : "");

/** Deja correr las promesas pendientes (leer el portapapeles, leer el archivo), sin el reloj. */
const pendientes = async (): Promise<void> => {
  for (let i = 0; i < 20; i++) await Promise.resolve();
};

const portapapeles = (texto: string): void => {
  Object.defineProperty(navigator, "clipboard", { configurable: true, value: { readText: async () => texto } });
};

/** Pegar lista: lee el portapapeles y lo pega. */
async function pegarLista(texto: string): Promise<void> {
  portapapeles(texto);
  $("btn-pegar").click();
  await pendientes();
}

/** Pegar con Ctrl+V: si nadie lo toma, lo escribe el navegador donde está la selección. */
function pegarAMano(texto: string): void {
  ta().focus();
  const e = new Event("paste", { bubbles: true, cancelable: true });
  Object.defineProperty(e, "clipboardData", { value: { getData: () => texto } });
  ta().dispatchEvent(e);
  if (!e.defaultPrevented) {
    ta().setRangeText(texto, ta().selectionStart, ta().selectionEnd, "end");
    ta().dispatchEvent(new InputEvent("input", { bubbles: true, inputType: "insertFromPaste" }));
  }
}

/** Subir archivo: el selector de archivos trae uno, que se lee por sus bytes. */
async function subirArchivo(texto: string): Promise<void> {
  const archivo = new File([texto], "lista.txt", { type: "text/plain" });
  Object.defineProperty(archivo, "arrayBuffer", { value: async () => new TextEncoder().encode(texto).buffer });
  const input = $("csv") as HTMLInputElement;
  Object.defineProperty(input, "files", { configurable: true, value: [archivo] });
  input.dispatchEvent(new Event("change", { bubbles: true }));
  await vi.waitFor(() => expect(ta().value).not.toBe(QUEDAN));
}

/** Escribir a mano al final del cuadro, como una tecla. */
function escribir(texto: string): void {
  ta().focus();
  ta().setRangeText(texto, ta().value.length, ta().value.length, "end");
  ta().dispatchEvent(new InputEvent("input", { bubbles: true, inputType: "insertText" }));
}

/** El resultado de un sorteo de tres ganadores en una lista de cinco, con Beto Paz y Mesa 5, y después Cambiar lista. */
async function cambiada(): Promise<typeof import("./draw")> {
  const p = await import("./participants");
  const g = await import("./ganadores");
  const turnos = await import("./turnos");
  h.p = p;
  p.bindParticipants();
  g.montarGanadores();
  turnos.montarTurnos();
  g.ponerGanadores(3);
  const { app } = await import("../state");
  h.app = app;
  app.drawn = { winners: [1, 4], beacon: { round: 1, randomness: "00", signature: "00" } };
  app.frozen = { names: LISTA, listHash: "00".repeat(32), ts: 1, at: "", prize: "Una pizza", round: 1, raffleId: 1n } as never;
  const draw = await import("./draw");
  draw.newDraw("otraLista");
  expect(ta().value).toBe(QUEDAN);
  expect($("again-note").textContent).toBe(NOTA);
  // Quedan tres: Cambiar lista bajó Cuántos ganan a dos.
  expect(nw()).toBe("2");
  return draw;
}

/** Dos personas y dos premios: salen las dos, y el cuadro queda vacío con la nota y Devolver a la lista. */
async function vacia(): Promise<typeof import("./draw")> {
  const p = await import("./participants");
  const g = await import("./ganadores");
  const turnos = await import("./turnos");
  h.p = p;
  p.bindParticipants();
  g.montarGanadores();
  turnos.montarTurnos();
  g.ponerGanadores(2);
  const { app } = await import("../state");
  h.app = app;
  app.drawn = { winners: [0, 1], beacon: { round: 1, randomness: "00", signature: "00" } };
  app.frozen = { names: ["Ana Rojas", "Beto Paz"], listHash: "00".repeat(32), ts: 1, at: "", prize: "Una pizza", round: 1, raffleId: 1n } as never;
  const draw = await import("./draw");
  draw.newDraw("otraLista");
  expect(ta().value).toBe("");
  expect(seVe("btn-devolver")).toBe(true);
  return draw;
}

it("después de Otro sorteo, escribir un nombre se lleva la cuenta de la nota, y Devolver a la lista sigue ahí (#854)", async () => {
  const draw = await cambiada(), { app } = await import("../state");
  // Otro sorteo con los tres que quedaban: sale Ana Rojas.
  app.drawn = { winners: [0], beacon: { round: 2, randomness: "00", signature: "00" } } as never;
  app.frozen = { names: ["Ana Rojas", "Nora Gil", "Mesa 4"], listHash: "00".repeat(32), ts: 1, at: "", prize: "Una pizza", round: 2, raffleId: 2n } as never;
  draw.newDraw("sinGanadores");
  expect($("again-note").textContent).toContain("Quedan 2.");
  expect([seVe("again-note"), seVe("btn-devolver"), seVe("btn-otra-lista")]).toEqual([true, true, true]);
  escribir("\nCarla Paz");
  expect([seVe("again-note"), seVe("btn-devolver"), seVe("btn-otra-lista")]).toEqual([false, true, true]);
  draw.devolverALaLista();
  expect(ta().value.split("\n").filter(Boolean)).toEqual(["Nora Gil", "Mesa 4", "Carla Paz", "Ana Rojas"]);
});

it("después de Otro sorteo, una lista pegada se suma, se dice, y Empezar con otra lista deja solo la nueva, con su vuelta (#854)", async () => {
  const draw = await cambiada(), { app } = await import("../state");
  app.drawn = { winners: [0], beacon: { round: 2, randomness: "00", signature: "00" } } as never;
  app.frozen = { names: ["Ana Rojas", "Nora Gil", "Mesa 4"], listHash: "00".repeat(32), ts: 1, at: "", prize: "Una pizza", round: 2, raffleId: 2n } as never;
  draw.newDraw("sinGanadores");
  ta().setSelectionRange(ta().value.length, ta().value.length);
  await pegarLista("Luis Mamani\nCarla Flores");
  // Quien llega tarde se suma a quienes quedan: nada se reemplaza solo.
  expect(ta().value).toBe("Nora Gil\nMesa 4\nLuis Mamani\nCarla Flores");
  expect(lineaNueva()).toBe("");
  expect(avisoArriba()).toBe(SUMADOS);
  expect([seVe("btn-devolver"), seVe("btn-otra-lista")]).toEqual([true, true]);
  draw.empezarConOtraLista();
  expect(ta().value).toBe("");
  expect([seVe("btn-devolver"), seVe("btn-otra-lista"), seVe("btn-recuperar")]).toEqual([false, false, true]);
  draw.recuperarLista();
  expect(ta().value).toBe("Nora Gil\nMesa 4\nLuis Mamani\nCarla Flores");
  // Quedan 2 ya no es cierto: vuelven los botones, y la cuenta vieja no.
  expect([seVe("again-note"), seVe("btn-devolver"), seVe("btn-otra-lista")]).toEqual([false, true, true]);
  draw.devolverALaLista();
  expect(ta().value.split("\n")).toEqual(["Nora Gil", "Mesa 4", "Luis Mamani", "Carla Flores", "Ana Rojas"]);
});

/** Lo que dejó Cambiar lista está de vuelta: el cuadro, la nota con Devolver a la lista y Cuántos ganan. */
function volvioLoDeCambiar(): void {
  expect(ta().value).toBe(QUEDAN);
  expect(seVe("again-note")).toBe(true);
  expect($("again-note").textContent).toBe(NOTA);
  expect(seVe("btn-devolver")).toBe(true);
  expect(seVe("btn-otra-lista")).toBe(true);
  expect(lineaNueva()).toBe("");
  expect(nw()).toBe("2");
}

/** Se usó la lista nueva: no queda nada de la vieja, ni su nota, y la línea lo dice con la vuelta atrás. */
function seUsoLaNueva(lista: string): void {
  expect(ta().value).toBe(lista);
  expect(seVe("again-note")).toBe(false);
  expect(seVe("btn-devolver")).toBe(false);
  expect(seVe("btn-otra-lista")).toBe(false);
  expect(lineaNueva()).toBe(LINEA_NUEVA);
  expect($("btn-recuperar-anterior").textContent).toBe("Recuperar la anterior");
  // Cuántos ganan vuelve a como estaba antes de que Cambiar lista lo bajara para los que quedaban.
  expect(nw()).toBe("3");
}

/**
 * Los relojes que deja andando la página de cada prueba (dejar de teclear, salir del cuadro) se apagan con ella: si no, despiertan con la
 * página de otra prueba y le esconden el aviso.
 */
const ponerReloj = globalThis.setTimeout;
let relojes: Array<ReturnType<typeof setTimeout>> = [];

beforeEach(() => {
  vi.stubGlobal("setTimeout", (f: () => void, ms?: number) => {
    const id = ponerReloj(f, ms);
    relojes.push(id);
    return id;
  });
  vi.resetModules();
  sessionStorage.clear();
  history.replaceState(null, "", "/");
  document.body.innerHTML = new DOMParser().parseFromString(pagina, "text/html").body.innerHTML;
  // jsdom no lo trae: sin él, lo pegado se escribe a mano en el cuadro.
  document.execCommand = () => false;
  Element.prototype.scrollIntoView = () => undefined;
});
afterEach(() => {
  vi.useRealTimers();
  for (const r of relojes) clearTimeout(r);
  relojes = [];
  vi.unstubAllGlobals();
});

describe("pegar otra lista después de Cambiar lista", () => {
  it("Pegar lista con dos nombres reemplaza la lista, y Recuperar la anterior devuelve todo", async () => {
    const { devolverALaLista } = await cambiada();
    await pegarLista("Luis Mamani\nCarla Flores");
    seUsoLaNueva("Luis Mamani\nCarla Flores");
    $("btn-recuperar-anterior").click();
    volvioLoDeCambiar();
    // Y Devolver a la lista sigue andando como antes.
    devolverALaLista();
    expect(ta().value).toBe(LISTA.join("\n"));
    expect(nw()).toBe("3");
  });

  it("la línea de la lista nueva va al lado del cuadro, en una región que el lector de pantalla oye, y el foco no se pierde", async () => {
    await cambiada();
    await pegarLista("Luis Mamani\nCarla Flores");
    expect($("lista-nueva").compareDocumentPosition(ta()) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect($("lista-nueva").closest("[role=status]")).not.toBeNull();
    $("btn-recuperar-anterior").click();
    expect(document.activeElement).toBe($("btn-freeze"));
  });

  it("pegar a mano dos nombres también reemplaza, y Recuperar la anterior devuelve todo", async () => {
    await cambiada();
    pegarAMano("Luis Mamani\nCarla Flores\nRosa Quispe");
    seUsoLaNueva("Luis Mamani\nCarla Flores\nRosa Quispe");
    $("btn-recuperar-anterior").click();
    volvioLoDeCambiar();
  });

  it("con un solo nombre, suma: es sumar a alguien, no cambiar de lista", async () => {
    await cambiada();
    await pegarLista("Rosa Quispe");
    expect(ta().value).toBe(`${QUEDAN}Rosa Quispe`);
    expect(seVe("again-note")).toBe(true);
    expect(seVe("btn-devolver")).toBe(true);
    expect(lineaNueva()).toBe("");
    expect(nw()).toBe("2");
  });

  it("si ya escribió algo, pegar suma: la lista dejó de ser la que dejó Cambiar lista", async () => {
    await cambiada();
    escribir("Carla Flores\n");
    await pegarLista("Luis Mamani\nRosa Quispe");
    expect(ta().value).toBe(`${QUEDAN}Carla Flores\nLuis Mamani\nRosa Quispe`);
    expect(seVe("again-note")).toBe(true);
    expect(lineaNueva()).toBe("");
  });

  it("subir un archivo hace lo mismo que pegar: con dos nombres reemplaza, y Recuperar la anterior devuelve todo", async () => {
    await cambiada();
    await subirArchivo("Luis Mamani\nCarla Flores\n");
    seUsoLaNueva("Luis Mamani\nCarla Flores\n");
    // Lo que se recupera es la lista de Cambiar lista, con su nota: no el Recuperar la lista anterior de un archivo.
    expect(seVe("btn-recuperar")).toBe(false);
    $("btn-recuperar-anterior").click();
    volvioLoDeCambiar();
  });

  it("subir un archivo con un solo nombre suma, como pegarlo", async () => {
    await cambiada();
    await subirArchivo("Rosa Quispe\n");
    expect(ta().value.split("\n").filter(Boolean)).toEqual(["Ana Rojas", "Nora Gil", "Mesa 4", "Rosa Quispe"]);
    expect(seVe("again-note")).toBe(true);
    expect(seVe("btn-devolver")).toBe(true);
    expect(lineaNueva()).toBe("");
  });

  it("escribir después de usar la lista nueva edita normal, y la vuelta atrás sigue a la vista", async () => {
    await cambiada();
    await pegarLista("Luis Mamani\nCarla Flores");
    escribir("\nRosa Quispe");
    expect(ta().value).toBe("Luis Mamani\nCarla Flores\nRosa Quispe");
    expect(lineaNueva()).toBe(LINEA_NUEVA);
    // Pegar otra encima ya suma: la lista de ahora no es la que dejó Cambiar lista.
    await pegarLista("Pedro Arce\nSara Luna");
    expect(ta().value).toBe("Luis Mamani\nCarla Flores\nRosa Quispe\nPedro Arce\nSara Luna");
  });

  it("después de Devolver a la lista, pegar suma como siempre", async () => {
    const { devolverALaLista } = await cambiada();
    devolverALaLista();
    ta().setSelectionRange(ta().value.length, ta().value.length);
    await pegarLista("Luis Mamani\nCarla Flores");
    expect(ta().value).toBe(`${LISTA.join("\n")}\nLuis Mamani\nCarla Flores`);
    expect(lineaNueva()).toBe("");
  });

  it("con Otro sorteo, pegar suma como siempre: no hay lista vieja que reemplazar", async () => {
    await import("./participants").then((p) => {
      h.p = p;
      p.bindParticipants();
    });
    const { app } = await import("../state");
    h.app = app;
    app.drawn = { winners: [1, 4], beacon: { round: 1, randomness: "00", signature: "00" } };
    app.frozen = { names: LISTA, listHash: "00".repeat(32), ts: 1, at: "", prize: "Una pizza", round: 1, raffleId: 1n } as never;
    const { newDraw } = await import("./draw");
    newDraw("sinGanadores");
    ta().setSelectionRange(ta().value.length, ta().value.length);
    await pegarLista("Luis Mamani\nCarla Flores");
    expect(ta().value).toBe("Ana Rojas\nNora Gil\nMesa 4\nLuis Mamani\nCarla Flores");
    expect(lineaNueva()).toBe("");
  });

  it("si el código pone otra lista, lo de Cambiar lista se suelta del todo: no queda un Devolver escondido ni una lista que reemplazar", async () => {
    const draw = await cambiada();
    const p = await import("./participants");
    // Por ejemplo, un sello que no se pudo guardar vuelve a abrir la lista con lo que había.
    p.setList(QUEDAN);
    expect(seVe("again-note")).toBe(false);
    expect(seVe("btn-devolver")).toBe(false);
    draw.devolverALaLista();
    expect(ta().value).toBe(QUEDAN);
    ta().setSelectionRange(ta().value.length, ta().value.length);
    await pegarLista("Luis Mamani\nCarla Flores");
    expect(ta().value).toBe(`${QUEDAN}Luis Mamani\nCarla Flores`);
    expect(lineaNueva()).toBe("");
  });

  it("la nota de quiénes salieron cambia de idioma con la página, como Devolver a la lista", async () => {
    await cambiada();
    const { setLang } = await import("../i18n");
    try {
      setLang("en");
      expect($("again-note").textContent).toBe("Beto Paz and Mesa 5 already won and are off the list.");
    } finally {
      setLang("es");
    }
    expect($("again-note").textContent).toBe(NOTA);
  });
});

describe("sacar de la lista a quien ganó antes, después de Cambiar lista", () => {
  it("no se lleva la nota de Cambiar lista ni Devolver a la lista", async () => {
    const { devolverALaLista } = await cambiada();
    const yg = await import("./ya-ganaron");
    const p = await import("./participants");
    // Ana Rojas ganó un sorteo de antes y sigue en el cuadro.
    yg.anotarQuienesGanaron([["Ana Rojas", "Ana Rojas"]], "antes");
    p.renderNames();
    expect(seVe("ya-ganaron")).toBe(true);
    $("ya-ganaron-sacar").click();
    expect(ta().value).toBe("Nora Gil\nMesa 4\n");
    expect(seVe("again-note")).toBe(true);
    expect($("again-note").textContent).toBe(NOTA);
    expect(seVe("btn-devolver")).toBe(true);
    expect(seVe("btn-otra-lista")).toBe(true);
    devolverALaLista();
    expect(ta().value.split("\n")).toEqual(["Nora Gil", "Mesa 4", "Beto Paz", "Mesa 5"]);
  });

  it("con la lista nueva, Se usó la lista nueva y Recuperar la anterior siguen", async () => {
    await cambiada();
    const yg = await import("./ya-ganaron");
    yg.anotarQuienesGanaron([["Luis Mamani", "Luis Mamani"]], "antes");
    await pegarLista("Luis Mamani\nCarla Flores");
    expect(lineaNueva()).toBe(LINEA_NUEVA);
    expect(seVe("ya-ganaron")).toBe(true);
    $("ya-ganaron-sacar").click();
    expect(ta().value).toBe("Carla Flores");
    expect(lineaNueva()).toBe(LINEA_NUEVA);
    $("btn-recuperar-anterior").click();
    volvioLoDeCambiar();
  });
});

describe("si ganaron todos y Cambiar lista dejó el cuadro vacío", () => {
  const NOTA_VACIA = "Ana Rojas y Beto Paz ya ganaron y salieron de la lista.";

  it("pegar una lista es solo pegarla: no hay nada que reemplazar, y la nota y Devolver a la lista siguen", async () => {
    await vacia();
    await pegarLista("Luis Mamani\nCarla Flores");
    expect(ta().value).toBe("Luis Mamani\nCarla Flores");
    expect(lineaNueva()).toBe("");
    expect(seVe("again-note")).toBe(true);
    expect($("again-note").textContent).toBe(NOTA_VACIA);
    expect(seVe("btn-devolver")).toBe(true);
  });

  it("subir un archivo también: la lista entra, y la nota y Devolver a la lista siguen", async () => {
    await vacia();
    const archivo = new File(["Luis Mamani\nCarla Flores\n"], "lista.txt", { type: "text/plain" });
    Object.defineProperty(archivo, "arrayBuffer", { value: async () => new TextEncoder().encode("Luis Mamani\nCarla Flores\n").buffer });
    const input = $("csv") as HTMLInputElement;
    Object.defineProperty(input, "files", { configurable: true, value: [archivo] });
    input.dispatchEvent(new Event("change", { bubbles: true }));
    await vi.waitFor(() => expect(ta().value).not.toBe(""));
    expect(ta().value.split("\n").filter(Boolean)).toEqual(["Luis Mamani", "Carla Flores"]);
    expect(lineaNueva()).toBe("");
    expect(seVe("again-note")).toBe(true);
    expect(seVe("btn-devolver")).toBe(true);
  });
});

/** Lo que dice el aviso de arriba del cuadro, o vacío si no se ve. */
const avisoArriba = (): string => (seVe("csv-aviso") ? ($("csv-aviso").textContent ?? "") : "");
const SUMADOS = "Se sumaron 2 nombres a quienes quedaban. Para usar solo la lista nueva, tocá Empezar con otra lista y volvé a pegarla.";

describe("pegar una lista después de tocar el cuadro suma, y ya no callado (#644)", () => {
  it("después de escribir una letra, Pegar lista suma y el aviso lo dice, aunque la letra sola no entre", async () => {
    await cambiada();
    escribir("C");
    await pegarLista("Luis Mamani\nCarla Flores");
    expect(ta().value).toBe(`${QUEDAN}C\nLuis Mamani\nCarla Flores`);
    expect(avisoArriba()).toContain(SUMADOS);
    // El botón que nombra el aviso está a la vista, junto a la nota.
    expect(seVe("btn-otra-lista")).toBe(true);
    expect(seVe("again-note")).toBe(true);
  });

  it("después de pegar un nombre suelto, pegar una lista a mano también suma y lo dice", async () => {
    await cambiada();
    await pegarLista("Rosa Quispe");
    expect(avisoArriba()).not.toContain("quienes quedaban");
    pegarAMano("Luis Mamani\nCarla Flores");
    expect(ta().value).toBe(`${QUEDAN}Rosa Quispe\nLuis Mamani\nCarla Flores`);
    expect(avisoArriba()).toContain(SUMADOS);
  });

  it("cuenta solo a quienes entran: lo pegado que ya estaba en el cuadro no se suma ni se cuenta", async () => {
    await cambiada();
    escribir("Luis Mamani\n");
    await pegarLista("Ana Rojas\nNora Gil\nCarla Flores");
    // Entra solo Carla Flores: no hay dos nombres sumados que avisar.
    expect(avisoArriba()).not.toContain("quienes quedaban");
    await pegarLista("Ana Rojas\nRosa Quispe\nPedro Arce");
    expect(avisoArriba()).toContain(SUMADOS);
  });

  it("si ya no queda nadie de los que quedaban, no habla de quienes quedaban", async () => {
    await cambiada();
    // Se borró a mano toda la lista que dejó Cambiar lista y se escribió otro nombre.
    ta().value = "Luis Mamani";
    ta().dispatchEvent(new InputEvent("input", { bubbles: true, inputType: "deleteContentBackward" }));
    await pegarLista("Carla Flores\nRosa Quispe");
    expect(ta().value).toBe("Luis Mamani\nCarla Flores\nRosa Quispe");
    expect(avisoArriba()).not.toContain("quienes quedaban");
  });

  it("con una parte del cuadro marcada, lo pegado la reemplaza: no dice que se sumó", async () => {
    await cambiada();
    escribir("C");
    // Se marca la C y se pega encima con el teclado.
    ta().setSelectionRange(ta().value.length - 1, ta().value.length);
    pegarAMano("Luis Mamani\nCarla Flores");
    expect(avisoArriba()).not.toContain("quienes quedaban");
  });

  it("si después un archivo no se puede leer, ese aviso espera a lo urgente de debajo del cuadro, como siempre", async () => {
    await cambiada();
    escribir("C");
    await pegarLista("Luis Mamani\nCarla Flores");
    expect(avisoArriba()).toContain(SUMADOS);
    // Un PDF soltado en Subir archivo: no es texto.
    const bytes = new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31]);
    const archivo = new File([bytes], "lista.pdf", { type: "application/pdf" });
    Object.defineProperty(archivo, "arrayBuffer", { value: async () => bytes.buffer });
    const input = $("csv") as HTMLInputElement;
    Object.defineProperty(input, "files", { configurable: true, value: [archivo] });
    input.dispatchEvent(new Event("change", { bubbles: true }));
    await vi.waitFor(() => expect(avisoArriba()).toContain("lista.pdf"));
    // Al salir del cuadro, la C que no entra vuelve a urgir: el aviso del archivo espera, como sin la suma de antes.
    ta().focus();
    ta().blur();
    await vi.waitFor(() => expect(seVe("csv-aviso")).toBe(false));
  });

  it("sin la nota de Cambiar lista, pegar suma como siempre y no habla de quienes quedaban", async () => {
    const { devolverALaLista } = await cambiada();
    devolverALaLista();
    ta().setSelectionRange(ta().value.length, ta().value.length);
    await pegarLista("Luis Mamani\nCarla Flores");
    expect(ta().value).toBe(`${LISTA.join("\n")}\nLuis Mamani\nCarla Flores`);
    expect(avisoArriba()).not.toContain("quienes quedaban");
  });
});

describe("volver a editar la selección de un archivo que sumó un nombre (#644)", () => {
  /** Lo que devuelve la ventana de importar con esos nombres elegidos. */
  const seleccion = (names: string[]): ImportResult => ({ names, picked: names.length, total: 2, mode: "other", hand: 0, source: null, skipped: 0, invisibles: 0 });
  /** La ventana de importar de mentira devuelve esos nombres, como si se hubieran elegido y aplicado. */
  function elegirEnLaVentana(names: string[]): void {
    const alElegir = h.elegir;
    expect(alElegir).not.toBeNull();
    alElegir?.(seleccion(names));
  }

  it("cambia solo lo que trajo el archivo: la lista que quedó, la nota y Devolver a la lista siguen", async () => {
    const { devolverALaLista } = await cambiada();
    const p = await import("./participants");
    h.elegir = null;
    p.loadFile("nombre,correo\nRosa Quispe,rosa@example.org\nLuis Mamani,luis@example.org", "invitados.csv");
    elegirEnLaVentana(["Rosa Quispe"]);
    expect(ta().value).toBe(`${QUEDAN}Rosa Quispe`);
    // Editar selección vuelve a abrir la ventana con el mismo archivo, y se elige a otra persona.
    h.elegir = null;
    $("csv-edit").click();
    elegirEnLaVentana(["Luis Mamani"]);
    expect(ta().value.split("\n")).toEqual(["Ana Rojas", "Nora Gil", "Mesa 4", "Luis Mamani"]);
    expect(seVe("again-note")).toBe(true);
    expect($("again-note").textContent).toBe(NOTA);
    expect(seVe("btn-devolver")).toBe(true);
    expect(seVe("btn-otra-lista")).toBe(true);
    // Y Devolver a la lista sigue andando: quienes salieron vuelven al final.
    devolverALaLista();
    expect(ta().value.split("\n")).toEqual(["Ana Rojas", "Nora Gil", "Mesa 4", "Luis Mamani", "Beto Paz", "Mesa 5"]);
  });

  it("quien ya ganó y se sacó con Sacar de la lista no vuelve a entrar al editar la selección otra vez", async () => {
    await cambiada();
    const p = await import("./participants");
    const yg = await import("./ya-ganaron");
    // Luis Mamani ganó un sorteo de antes, y el archivo lo trae.
    yg.anotarQuienesGanaron([["Luis Mamani", "Luis Mamani"]], "antes");
    h.elegir = null;
    p.loadFile("nombre,correo\nRosa Quispe,rosa@example.org\nLuis Mamani,luis@example.org", "invitados.csv");
    elegirEnLaVentana(["Luis Mamani"]);
    expect(ta().value).toBe(`${QUEDAN}Luis Mamani`);
    expect(seVe("ya-ganaron")).toBe(true);
    $("ya-ganaron-sacar").click();
    expect(ta().value.split("\n").filter(Boolean)).toEqual(["Ana Rojas", "Nora Gil", "Mesa 4"]);
    // Editar selección, sin destildarlo, y sumando a otra persona: entra solo la nueva.
    h.elegir = null;
    $("csv-edit").click();
    elegirEnLaVentana(["Luis Mamani", "Rosa Quispe"]);
    expect(ta().value.split("\n").filter(Boolean)).toEqual(["Ana Rojas", "Nora Gil", "Mesa 4", "Rosa Quispe"]);
    expect(seVe("again-note")).toBe(true);
    expect($("again-note").textContent).toBe(NOTA);
  });
});

describe("con «Apellido, Nombre», editar la selección saca a quien se destilda (#593)", () => {
  const seleccion = (names: string[]): ImportResult => ({ names, picked: names.length, total: 3, mode: "other", hand: 0, source: null, skipped: 0, invisibles: 0 });
  const ARCHIVO = "nombre,correo\nRosa Quispe,rosa@example.org\nLuis Mamani,luis@example.org";
  const quedan = (): string[] => ta().value.split("\n").filter(Boolean);
  afterEach(async () => (await import("./momentos/sumar-lista")).ponerCargaQueSuma(() => false));

  it.each([["la lista nueva reemplazó a la de quienes quedaban", false], ["el cuadro había quedado vacío", true]])("cuando %s", async (_cuando, vacio) => {
    await (vacio ? vacia() : cambiada());
    (await import("./momentos/sumar-lista")).ponerCargaQueSuma(() => true);
    const p = await import("./participants");
    p.loadFile(ARCHIVO, "invitados.csv");
    h.elegir?.(seleccion(["Mamani, Juan", "Mamani, Rosa", "Flores, Ana"]));
    expect(quedan()).toEqual(["Mamani, Juan", "Mamani, Rosa", "Flores, Ana"]);
    $("csv-edit").click();
    h.elegir?.(seleccion(["Mamani, Juan"]));
    expect(quedan()).toEqual(["Mamani, Juan"]);
    // Y volver a marcarla la trae otra vez, una sola.
    $("csv-edit").click();
    h.elegir?.(seleccion(["Mamani, Juan", "Flores, Ana"]));
    expect(quedan()).toEqual(["Mamani, Juan", "Flores, Ana"]);
  });

  it("quien ganó y se sacó de la lista no vuelve al confirmar otra vez", async () => {
    await cambiada();
    const p = await import("./participants"), yg = await import("./ya-ganaron");
    yg.anotarQuienesGanaron([["Mamani", "Mamani"]], "antes");
    p.loadFile(ARCHIVO, "invitados.csv");
    h.elegir?.(seleccion(["Mamani, Juan"]));
    expect(quedan()).toEqual(["Ana Rojas", "Nora Gil", "Mesa 4", "Mamani, Juan"]);
    $("ya-ganaron-sacar").click();
    expect(quedan()).toEqual(["Ana Rojas", "Nora Gil", "Mesa 4"]);
    $("csv-edit").click();
    h.elegir?.(seleccion(["Mamani, Juan", "Quispe, Ana"]));
    expect(quedan()).toEqual(["Ana Rojas", "Nora Gil", "Mesa 4", "Quispe, Ana"]);
  });
});

describe("el lector de pantalla oye lo que hicieron Devolver a la lista y Empezar con otra lista (#644)", () => {
  const VACIA = "La lista quedó vacía para empezar otra. Para volver a la de antes, tocá Recuperar la lista anterior.";

  it("Devolver a la lista dice a quiénes volvió a poner, en una región que está siempre", async () => {
    expect($("cambio-dicho").getAttribute("role")).toBe("status");
    expect($("cambio-dicho").classList.contains("sr-only")).toBe(true);
    const { devolverALaLista } = await cambiada();
    devolverALaLista();
    await vi.waitFor(() => expect($("cambio-dicho").textContent).toBe("Beto Paz y Mesa 5 volvieron a la lista."));
  });

  it("Empezar con otra lista dice que la lista quedó vacía y cómo volver a la de antes", async () => {
    const { empezarConOtraLista } = await cambiada();
    empezarConOtraLista();
    expect(ta().value).toBe("");
    expect(seVe("btn-recuperar")).toBe(true);
    await vi.waitFor(() => expect($("cambio-dicho").textContent).toBe(VACIA));
  });

  it("al cambiar de idioma la región se vacía: no queda una frase en el idioma de antes (#644)", async () => {
    const { empezarConOtraLista } = await cambiada();
    empezarConOtraLista();
    await vi.waitFor(() => expect($("cambio-dicho").textContent).toBe(VACIA));
    const { setLang } = await import("../i18n");
    try {
      setLang("en");
      expect($("cambio-dicho").textContent).toBe("");
    } finally {
      setLang("es");
    }
  });

  it("lo mismo dicho dos veces se vuelve a decir: la región se vacía antes de escribirlo", async () => {
    const { empezarConOtraLista, recuperarLista } = await cambiada();
    empezarConOtraLista();
    await vi.waitFor(() => expect($("cambio-dicho").textContent).toBe(VACIA));
    recuperarLista();
    // Otra lista en el cuadro: lo dicho de la de antes ya no vale.
    expect($("cambio-dicho").textContent).toBe("");
    const cambios: string[] = [];
    const mira = new MutationObserver(() => cambios.push($("cambio-dicho").textContent ?? ""));
    mira.observe($("cambio-dicho"), { childList: true, characterData: true, subtree: true });
    try {
      empezarConOtraLista();
      await vi.waitFor(() => expect($("cambio-dicho").textContent).toBe(VACIA));
      // El lector oye un cambio en la región aunque el texto sea el mismo de antes.
      expect(cambios).toContain(VACIA);
    } finally {
      mira.disconnect();
    }
  });

  it("escribir en la lista calla lo dicho: ya no es cierto", async () => {
    const { empezarConOtraLista } = await cambiada();
    empezarConOtraLista();
    await vi.waitFor(() => expect($("cambio-dicho").textContent).toBe(VACIA));
    escribir("Luis Mamani");
    expect($("cambio-dicho").textContent).toBe("");
  });
});
