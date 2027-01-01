// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Con varios premios de un solo sello, la sala los muestra de a uno (Siguiente premio). El celular de quien mira con el QR
 * va al mismo ritmo (issue 627): juega el primer lugar, como el primer show de la sala, y muestra cada lugar que sigue
 * recién cuando la sala lo marca en su enlace (`l`, `corona-de-la-sala.ts`). Con un solo ganador, todo como siempre. Sin
 * red: el número, la cadena, el enlace y el reloj son de mentira.
 */

const h = vi.hoisted(() => ({
  firma: "01".repeat(48),
  fetchRound: vi.fn((..._a: unknown[]): any => undefined),
  verifyRoundAsync: vi.fn(async (..._a: unknown[]) => true),
  showALaPar: vi.fn((..._a: unknown[]): any => undefined),
  showDelEspectador: vi.fn((..._a: unknown[]): any => undefined),
  soltar: vi.fn(),
  /** Ver de nuevo corre hasta que la prueba lo termina. */
  repite: null as (() => void) | null,
}));

vi.mock("../sound", () => ({ beep: () => undefined, note: (n: number) => n, callarEfectos: () => undefined }));
vi.mock("./vista-grande", () => ({ rechazarGrande: () => undefined }));
vi.mock("./pantalla-completa", () => ({ pedirPantallaCompleta: () => "no", soltarPantallaCompleta: () => undefined }));
vi.mock("../protocol/quicknet", async (orig) => ({
  ...(await orig<typeof import("../protocol/quicknet")>()),
  fetchRound: (...a: unknown[]) => h.fetchRound(...a),
}));
vi.mock("../protocol/firma", () => ({ verifyRoundAsync: (...a: unknown[]) => h.verifyRoundAsync(...a) }));
vi.mock("./draw", () => ({
  verDeNuevo: (_juego: undefined, listo: () => void) => void (h.repite = listo),
  showALaPar: (...a: unknown[]) => h.showALaPar(...a),
  showDelEspectador: (...a: unknown[]) => h.showDelEspectador(...a),
}));
vi.mock("../games/en-hora", async (orig) => ({
  ...(await orig<typeof import("../games/en-hora")>()),
  soltarElFinal: () => h.soltar(),
}));
vi.mock("../reloj-de-la-ronda", async (orig) => ({
  ...(await orig<typeof import("../reloj-de-la-ronda")>()),
  anclaVirtual: () => null,
}));
vi.mock("./espectador-reloj", () => ({ desfaseDelReloj: async () => 0 }));
vi.mock("../games/webgl", () => ({ hasWebGL: () => true }));

import { bytesToHex, hexToBytes, randomnessOf, roundTime } from "../protocol/quicknet";
import { listHash } from "../protocol/canonical";
import { select } from "../protocol/select";
import { app, hayCadenaEnElShow, setCadenaEnElShow } from "../state";
import { t } from "../i18n";
import { anotarQueVi } from "../lo-que-vi";
import type { Registro } from "../protocol/verificacion";
import { enteros, premioDeLugarEn } from "./lugares-de-meta";
import { ESCRITURAS_POR_ENLACE, REESCRIBIR_HASTA_MS } from "./espectadores-de-la-sala";
import { PROMETER_LOS_LUGARES_MS, abrirEspectador, enlaceEspectador, type DatosEspectador, type OpcionesDeLaVista } from "./espectador";

const NOMBRES = ["Ana", "Beto", "Cami", "Dani", "Eva", "Fito"];
const CONTRATO_PRUEBA = "CDNWNY26VWXM7ISXJD2OFWDUAPIOAJTR5TMAXFFHWWUHZWGCEWDKYV3A";
const R = 1_000_000;
const NACE = roundTime(R) * 1000;
/** El enlace de la espera de una sala de hoy: con varios premios de a uno, la marca de que escribe los lugares (`l: 1`). */
const datos = (extra: Partial<DatosEspectador> = {}): DatosEspectador => ({ r: R, g: "race", p: "normal", w: 3, z: "Una polera", n: [...NOMBRES], net: "testnet", k: CONTRATO_PRUEBA, i: "42", h: 1, l: 1, ...extra });
/** Los textos de la línea, tal cual se leen: si el hueco de un idioma cambia de nombre, la prueba lo ve. */
const FALTAN_2 = "Faltan 2 premios. Cuando la sala los muestre, los vas a ver acá o en su pantalla.";
const FALTA_1 = "Falta un premio. Cuando la sala lo muestre, lo vas a ver acá o en su pantalla.";
const EN_LA_SALA = "Los demás premios se ven en la pantalla de la sala.";
const semilla = (): string => bytesToHex(randomnessOf(h.firma));
const ganadores = (w: number): number[] => select(hexToBytes(semilla()), listHash(NOMBRES), NOMBRES.length, w);
const nombre = (w: number, i: number): string => NOMBRES[ganadores(w)[i] ?? 0] ?? "";

/** La cadena de mentira, con `w` premios: sellado hasta `grabadoDesde` (ms del reloj), grabado después. */
const cadena = (w: number, grabadoDesde = NACE + 14_000) => async (): Promise<Registro> => {
  const grabado = Date.now() >= grabadoDesde;
  return {
    wasm: "w",
    siguiente: 100,
    sello: { id: "42", organizer: "GAAA", listHash: bytesToHex(listHash(NOMBRES)), count: NOMBRES.length, numWinners: w, round: R, sealedAt: 1, meta: "Una polera", drawn: grabado },
    resultado: grabado ? { raffleId: "42", round: R, signature: h.firma, randomness: semilla(), winners: ganadores(w), drawnAt: 2 } : null,
  };
};

const anclaA = (): OpcionesDeLaVista["ancla"] => async () => {
  const falta = NACE + 100 - Date.now();
  if (falta > 0) await new Promise((r) => setTimeout(r, falta));
  return { llegada: performance.now(), retenido: true, idaYVuelta: 80, firma: h.firma };
};

const ref = { id: "AbCd1234", clave: "k".repeat(22), n: 1 };
const ruta = (d: DatosEspectador): string => {
  const u = new URL(enlaceEspectador(d, "https://tinkazo.app"));
  return u.pathname + u.hash;
};

/** El enlace de la sala: dice los lugares que ya mostró (`l`) desde el segundo, con la marca de que coronó. */
let mostrados = 1;
/** Si el servicio todavía deja cambiar el enlace. */
let cambia = true;
const releerSala = (d: Partial<DatosEspectador> = {}) =>
  vi.fn(async () => ({ ruta: ruta(datos(mostrados > 1 ? { l: mostrados, f: 1, ...d } : d)), n: mostrados, version: `"${mostrados}"`, cambia }));

let alTerminar: ((conShow: boolean) => void) | null = null;
let aMano = false;

const abrir = (d: DatosEspectador, op: OpcionesDeLaVista = {}): boolean =>
  abrirEspectador(d, "es", { medir: async () => undefined, irA: () => undefined, azar: () => 0, leer: cadena(d.w), ancla: anclaA(), ref: null, ...op });

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "setInterval", "clearInterval", "Date", "performance"] });
  vi.setSystemTime(NACE - 30_000);
  for (const f of [h.fetchRound, h.showALaPar, h.showDelEspectador, h.soltar]) f.mockReset();
  h.verifyRoundAsync.mockReset().mockResolvedValue(true);
  h.fetchRound.mockResolvedValue({ round: R, signature: h.firma });
  mostrados = 1;
  cambia = true;
  alTerminar = null;
  aMano = false;
  localStorage.clear();
  h.showALaPar.mockImplementation(() => ({
    actualizar: () => undefined,
    cancelar: () => undefined,
    jugar: (conHora: { horario: { retener?: boolean } }, fin: (conShow: boolean) => void) => {
      // El de la sala lo termina la prueba. Los de los premios que siguen se ven enteros en el acto, salvo que la prueba los quiera mirar.
      if (conHora.horario.retener || aMano) alTerminar = fin;
      else fin(true);
    },
  }));
  document.body.innerHTML = `<div id="stadium" style="display:none"><button id="st-skip"></button></div>`;
  app.frozen = null;
  app.drawn = null;
  app.game = "race";
  setCadenaEnElShow(true);
});

afterEach(() => {
  vi.useRealTimers();
  document.body.innerHTML = "";
  // La pestaña vuelve a ser la del entorno: la que una prueba escondió no queda escondida para la siguiente.
  Reflect.deleteProperty(document, "visibilityState");
});

/** La pestaña escondida o a la vista, como la ve la página, y el aviso que da el navegador al cambiar. */
const pestana = (estado: "hidden" | "visible"): void => {
  Object.defineProperty(document, "visibilityState", { configurable: true, get: () => estado });
  document.dispatchEvent(new Event("visibilitychange"));
};

const capa = (): HTMLElement => document.querySelector(".espectador") as HTMLElement;
const lugares = (): string[] => [...capa().querySelectorAll(".espectador-ganadores li")].map((li) => li.textContent ?? "");
const linea = (): string => capa().querySelector(".espectador-sigue")?.textContent ?? "";
const verTodos = (): HTMLButtonElement | null => capa().querySelector<HTMLButtonElement>("[data-ver-todos]");
/** Los botones que están siempre, y el lugar reservado debajo para el que aparece solo (Ver todos o Compartir). */
const fila = (): Element[] => [...(capa().querySelector(".espectador-acc")?.children ?? [])];
const reservado = (): Element | null => capa().querySelector(".espectador-acc + .espectador-mas");
/** Lo que salió, a la vista: los lugares, la línea de debajo y las acciones. */
const resultado = (): string => capa().querySelector(".espera-sigue")?.textContent ?? "";

describe("el celular de quien mira, con los premios de a uno", () => {
  it("juega el primer lugar solo, como el primer show de la sala", async () => {
    abrir(datos(), { ref, releer: releerSala() });
    await vi.advanceTimersByTimeAsync(NACE + 1_000 - Date.now());
    expect(h.showALaPar).toHaveBeenCalledWith(expect.objectContaining({ premios: 3, deAUno: true }));
    expect(app.drawn?.winners).toHaveLength(3);
    expect(app.drawn?.revelados).toBe(1);
  });

  it("no muestra el lugar siguiente hasta que la sala lo revela, y al final muestra todos", async () => {
    const releer = releerSala();
    abrir(datos(), { ref, releer });
    await vi.advanceTimersByTimeAsync(NACE + 20_000 - Date.now());
    alTerminar?.(true);
    expect(lugares()).toEqual([nombre(3, 0)]);
    expect(linea()).toBe(FALTAN_2);
    // Compartir lleva el comprobante, con todos los lugares: todavía no. Y mientras promete, nada para verlos antes.
    expect(capa().querySelector("[data-compartir]")).toBeNull();
    expect(verTodos()).toBeNull();
    // La sala sigue en el primer lugar: pase lo que pase, el celular no muestra otro.
    await vi.advanceTimersByTimeAsync(3 * 60_000);
    expect(lugares()).toEqual([nombre(3, 0)]);
    // Lo que salió (la lista sellada queda escondida en la capa, con todos los nombres) no nombra a nadie más.
    expect(resultado()).not.toContain(nombre(3, 1));
    expect(resultado()).not.toContain(nombre(3, 2));
    // La sala terminó el show del segundo lugar y lo escribió en su enlace.
    mostrados = 2;
    await vi.advanceTimersByTimeAsync(65_000);
    expect(lugares()).toEqual([nombre(3, 0), nombre(3, 1)]);
    expect(resultado()).not.toContain(nombre(3, 2));
    expect(linea()).toBe(FALTA_1);
    expect(app.drawn?.revelados).toBe(2);
    // Con cada lugar nuevo vuelve a leer seguido: el tercero llega enseguida.
    const antes = fila();
    mostrados = 3;
    await vi.advanceTimersByTimeAsync(7_000);
    expect(lugares()).toEqual([nombre(3, 0), nombre(3, 1), nombre(3, 2)]);
    expect(linea()).toBe(t("espFinSiguiente"));
    expect(capa().querySelector("[data-compartir]")).not.toBeNull();
    // Compartir aparece en el lugar reservado debajo de la fila: los botones que ya estaban no se corren.
    expect(fila()).toEqual(antes);
    expect(reservado()?.querySelector("[data-compartir]")).not.toBeNull();
    // Con todos a la vista, deja de leer el enlace.
    const leidas = releer.mock.calls.length;
    await vi.advanceTimersByTimeAsync(10 * 60_000);
    expect(releer.mock.calls.length).toBe(leidas);
  });

  it("un sorteo propio con el mismo texto corto no le presta sus premios al que se mira", async () => {
    const z = "3 en orden: Vale de 50 USD…, Termo, Gorra.";
    enteros.set(z, ["Vale de 50 USD en mi tienda", "Termo", "Gorra"]);
    abrir(datos({ z }), { ref, releer: releerSala({ z }) });
    expect(capa().textContent).not.toContain("en mi tienda");
    expect(premioDeLugarEn(z, 1)).toBe("Vale de 50 USD…");
    enteros.clear();
  });

  it("si la sala sacó juntos los que faltaban, Ver de nuevo los repite juntos, y si salieron de a uno, no", async () => {
    abrir(datos(), { ref, releer: releerSala({ y: 1 }) });
    await vi.advanceTimersByTimeAsync(NACE + 20_000 - Date.now());
    alTerminar?.(true);
    expect(app.drawn).toMatchObject({ revelados: 1 });
    expect(app.drawn?.juntosDesde).toBeUndefined();
    // La ruleta de un solo premio, con una flecha. La de los que salieron juntos, con una por cada uno.
    expect(hayCadenaEnElShow()).toBe(false);
    mostrados = 3;
    await vi.advanceTimersByTimeAsync(65_000);
    expect(app.drawn).toMatchObject({ revelados: 3, juntosDesde: 1 });
    expect(hayCadenaEnElShow()).toBe(true);
  });

  it("dos lugares nuevos en una sola lectura no quieren decir que salieron juntos: el celular pudo estar dormido", async () => {
    abrir(datos(), { ref, releer: releerSala() });
    await vi.advanceTimersByTimeAsync(NACE + 20_000 - Date.now());
    alTerminar?.(true);
    mostrados = 3;
    await vi.advanceTimersByTimeAsync(65_000);
    expect(app.drawn?.revelados).toBe(3);
    expect(app.drawn?.juntosDesde).toBeUndefined();
    expect(hayCadenaEnElShow()).toBe(false);
  });

  it("quien escanea el QR del resultado también sabe cuáles salieron juntos", async () => {
    abrir(datos({ l: 3, y: 1, f: 1 }), { ref: null });
    await vi.advanceTimersByTimeAsync(NACE + 20_000 - Date.now());
    alTerminar?.(true);
    await vi.advanceTimersByTimeAsync(500);
    expect(app.drawn).toMatchObject({ revelados: 3, juntosDesde: 1 });
    expect(hayCadenaEnElShow()).toBe(true);
  });

  it("los lugares de un enlace de otro sorteo no cuentan", async () => {
    mostrados = 3;
    abrir(datos(), { ref, releer: releerSala({ n: [...NOMBRES, "Gaby"] }) });
    await vi.advanceTimersByTimeAsync(NACE + 20_000 - Date.now());
    alTerminar?.(true);
    await vi.advanceTimersByTimeAsync(60_000);
    expect(lugares()).toEqual([nombre(3, 0)]);
  });

  it("sin enlace que pueda cambiar se queda con el primero, dice que los demás se ven en la sala y deja verlos todos", async () => {
    abrir(datos(), { ref: null });
    await vi.advanceTimersByTimeAsync(NACE + 20_000 - Date.now());
    alTerminar?.(true);
    expect(lugares()).toEqual([nombre(3, 0)]);
    expect(linea()).toBe(EN_LA_SALA);
    expect(capa().querySelector("[data-compartir]")).toBeNull();
    // El camino no termina acá: quien mira decide ver todos, y con todos a la vista puede compartir.
    const b = verTodos();
    expect(b?.textContent).toBe(t("espVerTodos"));
    b?.click();
    await vi.advanceTimersByTimeAsync(500);
    expect(lugares()).toEqual([nombre(3, 0), nombre(3, 1), nombre(3, 2)]);
    expect(linea()).toBe(t("espFinSiguiente"));
    expect(verTodos()).toBeNull();
    const compartir = capa().querySelector<HTMLElement>("[data-compartir]");
    expect(compartir).not.toBeNull();
    expect(document.activeElement).toBe(compartir);
  });

  it("sin novedades en un rato deja de prometer que lo va a ver acá, sigue leyendo y vuelve a prometer con un lugar nuevo", async () => {
    const releer = releerSala();
    abrir(datos(), { ref, releer });
    await vi.advanceTimersByTimeAsync(NACE + 20_000 - Date.now());
    alTerminar?.(true);
    await vi.advanceTimersByTimeAsync(PROMETER_LOS_LUGARES_MS - 60_000);
    expect(linea()).toBe(FALTAN_2);
    await vi.advanceTimersByTimeAsync(2 * 60_000);
    expect(linea()).toBe(EN_LA_SALA);
    expect(verTodos()).not.toBeNull();
    const leidas = releer.mock.calls.length;
    mostrados = 2;
    await vi.advanceTimersByTimeAsync(65_000);
    expect(releer.mock.calls.length).toBeGreaterThan(leidas);
    expect(lugares()).toEqual([nombre(3, 0), nombre(3, 1)]);
    expect(linea()).toBe(FALTA_1);
    expect(verTodos()).toBeNull();
  });

  it("Ver todos va en el lugar reservado debajo de la fila, y si se va solo con el foco en él, el foco pasa a Ver de nuevo", async () => {
    abrir(datos(), { ref, releer: releerSala() });
    await vi.advanceTimersByTimeAsync(NACE + 20_000 - Date.now());
    alTerminar?.(true);
    await vi.advanceTimersByTimeAsync(PROMETER_LOS_LUGARES_MS + 60_000);
    const b = verTodos();
    expect(b).not.toBeNull();
    // Al aparecer no corre los botones que ya estaban: la fila sigue con los dos de siempre y él va en su lugar.
    expect(fila()).toHaveLength(2);
    expect(reservado()?.children).toHaveLength(1);
    expect(reservado()?.firstElementChild).toBe(b);
    // Quien navega con el teclado o el lector de pantalla está parado en él cuando la sala muestra el segundo lugar.
    b?.focus();
    expect(document.activeElement).toBe(b);
    mostrados = 2;
    await vi.advanceTimersByTimeAsync(25_000);
    expect(lugares()).toEqual([nombre(3, 0), nombre(3, 1)]);
    expect(verTodos()).toBeNull();
    expect(document.activeElement).toBe(capa().querySelector("[data-otra-vez]"));
  });

  it("con la pestaña escondida no lee el enlace, y al volver lee en el acto", async () => {
    const releer = releerSala();
    abrir(datos(), { ref, releer });
    await vi.advanceTimersByTimeAsync(NACE + 20_000 - Date.now());
    alTerminar?.(true);
    const leidas = releer.mock.calls.length;
    pestana("hidden");
    await vi.advanceTimersByTimeAsync(30 * 60_000);
    expect(releer.mock.calls.length).toBe(leidas);
    // La sala mostró el segundo y el tercero mientras el celular estaba guardado: al volver, están enseguida.
    mostrados = 3;
    pestana("visible");
    await vi.advanceTimersByTimeAsync(1);
    expect(releer.mock.calls.length).toBe(leidas + 1);
    expect(lugares()).toEqual([nombre(3, 0), nombre(3, 1), nombre(3, 2)]);
  });

  it("un lugar nuevo llega en menos de medio minuto aunque haga rato que no hay novedades, y enseguida al volver a la página", async () => {
    abrir(datos(), { ref, releer: releerSala() });
    await vi.advanceTimersByTimeAsync(NACE + 20_000 - Date.now());
    alTerminar?.(true);
    await vi.advanceTimersByTimeAsync(8 * 60_000);
    mostrados = 2;
    await vi.advanceTimersByTimeAsync(25_000);
    expect(lugares()).toEqual([nombre(3, 0), nombre(3, 1)]);
    // Otro rato largo: la persona vuelve a la página y el lugar que la sala ya mostró está sin esperar la pausa.
    await vi.advanceTimersByTimeAsync(3 * 60_000);
    mostrados = 3;
    dispatchEvent(new Event("focus"));
    await vi.advanceTimersByTimeAsync(1);
    expect(lugares()).toEqual([nombre(3, 0), nombre(3, 1), nombre(3, 2)]);
  });

  it("si el servicio dice que el enlace ya no cambia, deja de prometer y de leerlo", async () => {
    const releer = releerSala();
    abrir(datos(), { ref, releer });
    await vi.advanceTimersByTimeAsync(NACE + 20_000 - Date.now());
    alTerminar?.(true);
    cambia = false;
    await vi.advanceTimersByTimeAsync(7_000);
    expect(linea()).toBe(EN_LA_SALA);
    expect(verTodos()).not.toBeNull();
    const leidas = releer.mock.calls.length;
    await vi.advanceTimersByTimeAsync(5 * 60_000);
    expect(releer.mock.calls.length).toBe(leidas);
  });

  it("la pantalla se queda prendida mientras espera a la sala, y se suelta cuando ya no espera nada", async () => {
    const { despiertaPedida } = await import("./despierta");
    const alFinal = async (op: OpcionesDeLaVista): Promise<void> => {
      document.querySelector(".espectador")?.remove();
      vi.setSystemTime(NACE - 30_000);
      abrir(datos(), op);
      await vi.advanceTimersByTimeAsync(NACE + 20_000 - Date.now());
      alTerminar?.(true);
      await vi.advanceTimersByTimeAsync(1);
    };
    // Espera a la sala: prendida. El servicio dice que el enlace ya no cambia: se suelta.
    await alFinal({ ref, releer: releerSala() });
    expect(despiertaPedida()).toBe(true);
    cambia = false;
    await vi.advanceTimersByTimeAsync(7_000);
    expect(despiertaPedida()).toBe(false);
    // Sin un enlace que releer no hay nada que esperar.
    cambia = true;
    await alFinal({ ref: null });
    expect(despiertaPedida()).toBe(false);
    // Ver todos: ya están todos a la vista.
    await alFinal({ ref, releer: releerSala() });
    await vi.advanceTimersByTimeAsync(PROMETER_LOS_LUGARES_MS + 60_000);
    expect(despiertaPedida()).toBe(true);
    verTodos()?.click();
    await vi.advanceTimersByTimeAsync(500);
    expect(despiertaPedida()).toBe(false);
  });

  it("si ya supo antes del show que el enlace no cambia, no lo promete ni un momento (issue 632)", async () => {
    cambia = false;
    abrir(datos(), { ref, releer: releerSala() });
    await vi.advanceTimersByTimeAsync(NACE + 20_000 - Date.now());
    alTerminar?.(true);
    expect(linea()).toBe(EN_LA_SALA);
    expect(verTodos()).not.toBeNull();
  });

  it("si todavía no leyó el enlace, no promete nada hasta su primera lectura, que sale enseguida (issue 632)", async () => {
    for (const [dice, texto] of [[false, EN_LA_SALA], [true, FALTAN_2]] as const) {
      document.querySelector(".espectador")?.remove();
      localStorage.clear();
      cambia = dice;
      // Quien entra con el show por terminar: las lecturas de antes de la tarjeta ya pasaron.
      vi.setSystemTime(NACE + 20_000);
      const releer = releerSala();
      abrir(datos(), { ref, releer, azar: () => 0.5 });
      await vi.advanceTimersByTimeAsync(500);
      expect(releer).not.toHaveBeenCalled();
      alTerminar?.(true);
      expect(lugares()).toEqual([nombre(3, 0)]);
      expect(linea()).toBe("");
      expect(verTodos()).toBeNull();
      // Con su azar, para que los celulares de la sala no lean juntos: dos segundos como mucho.
      await vi.advanceTimersByTimeAsync(1_100);
      expect(releer).toHaveBeenCalledTimes(1);
      expect(linea()).toBe(texto);
    }
  });

  it("si esa primera lectura no contesta, promete como siempre y sigue probando", async () => {
    vi.setSystemTime(NACE + 20_000);
    const releer = vi.fn(async () => null);
    abrir(datos(), { ref, releer });
    await vi.advanceTimersByTimeAsync(500);
    alTerminar?.(true);
    await vi.advanceTimersByTimeAsync(100);
    expect(linea()).toBe(FALTAN_2);
    await vi.advanceTimersByTimeAsync(9_000);
    expect(releer.mock.calls.length).toBeGreaterThanOrEqual(2);
  });

  it("cuánto lee cada celular los lugares: unas doscientas veces la primera hora como mucho, y después nada (issue 632)", async () => {
    const releer = releerSala();
    abrir(datos(), { ref, releer });
    await vi.advanceTimersByTimeAsync(NACE + 20_000 - Date.now());
    alTerminar?.(true);
    const antes = releer.mock.calls.length;
    await vi.advanceTimersByTimeAsync(2 * 60_000);
    // Los dos primeros minutos, cada cuatro segundos o más. Después, una cada veinte.
    expect(releer.mock.calls.length - antes).toBeLessThanOrEqual(31);
    await vi.advanceTimersByTimeAsync(58 * 60_000);
    const enLaHora = releer.mock.calls.length - antes;
    expect(enLaHora).toBeGreaterThanOrEqual(190);
    expect(enLaHora).toBeLessThanOrEqual(210);
  });

  it("con el lector de pantalla, cada lugar nuevo se suma a la lista sin rehacerla, y la línea de cuántos faltan se anuncia", async () => {
    abrir(datos(), { ref, releer: releerSala() });
    await vi.advanceTimersByTimeAsync(NACE + 20_000 - Date.now());
    alTerminar?.(true);
    const lista = capa().querySelector<HTMLElement>(".espectador-ganadores");
    expect(lista?.getAttribute("aria-live")).toBe("polite");
    expect(lista?.getAttribute("aria-relevant")).toBe("additions");
    expect(capa().querySelector(".espectador-sigue")?.getAttribute("role")).toBe("status");
    // El alto de la línea se guarda con su texto más largo: al cambiar sola no corre los botones (issue 632).
    expect(capa().querySelector<HTMLElement>(".espectador-sigue")?.dataset.largo).toBe(FALTAN_2);
    // La letra es la de varios premios desde el primero: el ganador no se achica cuando llega el segundo.
    expect(lista?.classList.contains("varios")).toBe(true);
    const primero = lista?.children[0];
    mostrados = 2;
    await vi.advanceTimersByTimeAsync(7_000);
    expect(lista?.children).toHaveLength(2);
    expect(lista?.children[0]).toBe(primero);
  });

  it("pasado el tope sin novedades deja de leer el enlace y dice que los demás se ven en la sala", async () => {
    const releer = releerSala();
    abrir(datos(), { ref, releer });
    await vi.advanceTimersByTimeAsync(NACE + 20_000 - Date.now());
    alTerminar?.(true);
    await vi.advanceTimersByTimeAsync(62 * 60_000);
    expect(linea()).toBe(EN_LA_SALA);
    const leidas = releer.mock.calls.length;
    await vi.advanceTimersByTimeAsync(30 * 60_000);
    expect(releer.mock.calls.length).toBe(leidas);
    expect(lugares()).toEqual([nombre(3, 0)]);
    // Un evento que reparte los premios a lo largo de la noche: al volver a la página, el celular vuelve a mirar.
    mostrados = 3;
    document.dispatchEvent(new Event("visibilitychange"));
    await vi.advanceTimersByTimeAsync(7_000);
    expect(releer.mock.calls.length).toBeGreaterThan(leidas);
    expect(lugares()).toEqual([nombre(3, 0), nombre(3, 1), nombre(3, 2)]);
    expect(capa().querySelector("[data-compartir]")).not.toBeNull();
  });

  it("quien escanea el QR del resultado con dos lugares ya mostrados ve esos dos, no el tercero", async () => {
    abrir(datos({ l: 2, f: 1 }), { ref: null });
    await vi.advanceTimersByTimeAsync(NACE + 20_000 - Date.now());
    alTerminar?.(true);
    await vi.advanceTimersByTimeAsync(500);
    expect(lugares()).toEqual([nombre(3, 0), nombre(3, 1)]);
  });

  it("si la sala sacó juntos los que faltaban, Ver de nuevo los repite juntos: con la vista abierta y con el QR del resultado", async () => {
    abrir(datos(), { ref, releer: releerSala({ l: 3, y: 1 }) });
    await vi.advanceTimersByTimeAsync(NACE + 20_000 - Date.now());
    alTerminar?.(true);
    expect(app.drawn?.juntosDesde).toBeUndefined();
    mostrados = 3;
    await vi.advanceTimersByTimeAsync(65_000);
    expect(app.drawn).toMatchObject({ revelados: 3, juntosDesde: 1 });
    const { showsVistos } = await import("./orden-de-premios");
    expect(showsVistos(3, app.drawn?.revelados, "Una polera", app.drawn?.juntosDesde)).toEqual([[0], [1, 2]]);
  });

  it("quien llega cuando ya salieron juntos lo sabe por el enlace del QR", async () => {
    abrir(datos({ l: 3, f: 1, y: 1 }), { ref: null });
    await vi.advanceTimersByTimeAsync(NACE + 20_000 - Date.now());
    alTerminar?.(true);
    await vi.advanceTimersByTimeAsync(500);
    expect(app.drawn).toMatchObject({ revelados: 3, juntosDesde: 1 });
  });

  it("un enlace de una sala con el sitio de antes (sin la marca l) muestra todos al final, como antes", async () => {
    const { l: _sinMarca, ...deAntes } = datos();
    abrir(deAntes, { ref: null });
    await vi.advanceTimersByTimeAsync(NACE + 20_000 - Date.now());
    expect(h.showALaPar).toHaveBeenCalledWith(expect.objectContaining({ deAUno: false }));
    expect(app.drawn?.revelados).toBeUndefined();
    alTerminar?.(true);
    expect(lugares()).toEqual([nombre(3, 0), nombre(3, 1), nombre(3, 2)]);
    expect(capa().querySelector("[data-compartir]")).not.toBeNull();
  });
});

describe("cada premio con su show (#955)", () => {
  /** Los shows que salieron acá: cuántos premios iban antes de cada uno, y si salieron juntos. */
  const shows = (): unknown[] => h.showALaPar.mock.calls.map(([o]) => [(o as { antes?: number }).antes ?? 0, (o as { todos?: boolean }).todos === true]);

  it("el segundo y el tercero no aparecen escritos: sale su juego, y recién cuando termina se lee quién lo ganó", async () => {
    aMano = true;
    abrir(datos(), { ref, releer: releerSala() });
    await vi.advanceTimersByTimeAsync(NACE + 20_000 - Date.now());
    alTerminar?.(true);
    expect(lugares()).toEqual([nombre(3, 0)]);
    mostrados = 3;
    await vi.advanceTimersByTimeAsync(20_000);
    expect([shows(), lugares()]).toEqual([[[0, false], [1, false]], [nombre(3, 0)]]);
    expect(resultado()).not.toContain(nombre(3, 1));
    // Escape no saca de un show que corre.
    dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
    alTerminar?.(true);
    await vi.advanceTimersByTimeAsync(500);
    expect([shows().length, lugares()]).toEqual([3, [nombre(3, 0), nombre(3, 1)]]);
    alTerminar?.(true);
    await vi.advanceTimersByTimeAsync(500);
    expect(lugares()).toEqual([nombre(3, 0), nombre(3, 1), nombre(3, 2)]);
    expect(capa().querySelector("[data-compartir]")).not.toBeNull();
  });

  it("si la sala muestra otro premio mientras corre Ver de nuevo, espera a que termine: no sale un juego encima de otro", async () => {
    aMano = true;
    h.repite = null;
    abrir(datos(), { ref, releer: releerSala() });
    await vi.advanceTimersByTimeAsync(NACE + 20_000 - Date.now());
    alTerminar?.(true);
    const boton = capa().querySelector<HTMLElement>("[data-otra-vez]");
    boton?.click();
    await vi.advanceTimersByTimeAsync(500);
    const listo = h.repite as (() => void) | null;
    expect(listo).not.toBeNull();
    mostrados = 2;
    await vi.advanceTimersByTimeAsync(20_000);
    expect([shows(), lugares().length]).toEqual([[[0, false]], 1]);
    listo?.();
    await vi.advanceTimersByTimeAsync(500);
    expect(shows()).toEqual([[0, false], [1, false]]);
    // Y con ese juego por salir, Ver de nuevo no hace nada.
    h.repite = null;
    boton?.click();
    await vi.advanceTimersByTimeAsync(500);
    expect(h.repite).toBeNull();
    alTerminar?.(true);
    await vi.advanceTimersByTimeAsync(500);
    expect(lugares()).toHaveLength(2);
  });

  it("quien escanea el QR del resultado ve los shows desde el principio, y al volver a abrirlo el primero sale otra vez y los que siguen, que ya vio, no", async () => {
    aMano = true;
    vi.setSystemTime(NACE + 10 * 60_000);
    abrir(datos({ l: 3 }), { ref: null });
    await vi.advanceTimersByTimeAsync(3_000);
    const [conHora] = [h.showALaPar.mock.results[0]?.value as { jugar: unknown }];
    expect([shows(), lugares(), conHora !== undefined]).toEqual([[[0, false]], [], true]);
    for (let n = 0; n < 3; n++) {
      alTerminar?.(true);
      await vi.advanceTimersByTimeAsync(500);
    }
    expect([shows(), lugares().length]).toEqual([[[0, false], [1, false], [2, false]], 3]);
    document.querySelector(".espectador")?.remove();
    app.frozen = app.drawn = null;
    alTerminar = null as typeof alTerminar;
    abrir(datos({ l: 3 }), { ref: null });
    await vi.advanceTimersByTimeAsync(3_000);
    expect([alTerminar !== null, shows().length, lugares()]).toEqual([true, 4, []]);
    alTerminar?.(true);
    await vi.advanceTimersByTimeAsync(500);
    expect([shows().length, lugares().length]).toEqual([4, 3]);
  });

  it("si recarga con el QR de la espera, que dice un solo premio, de los que siguen no se repiten los que ya vio: sale solo el que falta", async () => {
    aMano = true;
    vi.setSystemTime(NACE + 10 * 60_000);
    anotarQueVi(datos(), [0, 1]);
    mostrados = 2;
    abrir(datos(), { ref, releer: releerSala() });
    await vi.advanceTimersByTimeAsync(3_000);
    expect([shows(), lugares()]).toEqual([[[0, false]], []]);
    alTerminar?.(true);
    await vi.advanceTimersByTimeAsync(20_000);
    expect([shows().length, lugares()]).toEqual([1, [nombre(3, 0), nombre(3, 1)]]);
    mostrados = 3;
    await vi.advanceTimersByTimeAsync(30_000);
    expect([shows().at(-1), lugares().length]).toEqual([[2, false], 2]);
    alTerminar?.(true);
    await vi.advanceTimersByTimeAsync(500);
    expect([lugares().length, capa().querySelector("[data-compartir]") !== null]).toEqual([3, true]);
  });

  it("los que la sala sacó juntos salen juntos, y si un show no puede salir acá cuenta tres antes de decirlo", async () => {
    aMano = true;
    abrir(datos(), { ref, releer: vi.fn(async () => ({ ruta: ruta(datos(mostrados > 1 ? { l: 3, f: 1, y: 1 } : {})), n: mostrados, version: "1", cambia })) });
    await vi.advanceTimersByTimeAsync(NACE + 20_000 - Date.now());
    alTerminar?.(true);
    mostrados = 3;
    await vi.advanceTimersByTimeAsync(20_000);
    expect(shows()).toEqual([[0, false], [1, true]]);
    alTerminar?.(false);
    await vi.advanceTimersByTimeAsync(300);
    expect([document.querySelector(".jv-tres")?.textContent, lugares().length]).toEqual(["3", 1]);
    await vi.advanceTimersByTimeAsync(3_000);
    expect([document.querySelector(".jv-tres"), lugares().length]).toEqual([null, 3]);
  });
});

describe("con premios distintos, del último al primero como la sala (issue #630)", () => {
  const PREMIOS = "1.er premio: Bici, 2.º premio: Parlante, 3.er premio: Polera";
  /** La cadena de mentira con el premio de este enlace: el celular compara lo sellado con lo que trae el enlace. */
  const conPremios = (w: number) => async (): Promise<Registro> => {
    const r = await cadena(w)();
    return r.sello ? { ...r, sello: { ...r.sello, meta: PREMIOS } } : r;
  };

  it("juega el último lugar, muestra cada lugar en su puesto y el premio mayor recién al final", async () => {
    abrir(datos({ z: PREMIOS }), { ref, releer: releerSala({ z: PREMIOS }), leer: conPremios(3) });
    await vi.advanceTimersByTimeAsync(NACE + 20_000 - Date.now());
    // El show del celular sabe el premio sellado, para jugar el mismo lugar que la sala.
    expect(h.showALaPar).toHaveBeenCalledWith(expect.objectContaining({ premios: 3, deAUno: true, premio: PREMIOS }));
    alTerminar?.(true);
    // El primero que se ve es el del lugar 3, como en la sala. Nunca el del premio mayor.
    expect(lugares()).toEqual([nombre(3, 2)]);
    expect(resultado()).not.toContain(nombre(3, 0));
    expect(linea()).toBe(FALTAN_2);
    // La sala mostró el segundo show, el del lugar 2: queda arriba del 3, cada uno en su puesto.
    mostrados = 2;
    await vi.advanceTimersByTimeAsync(65_000);
    expect(lugares()).toEqual([nombre(3, 1), nombre(3, 2)]);
    expect(resultado()).not.toContain(nombre(3, 0));
    expect(linea()).toBe(FALTA_1);
    // Y el lugar 1 al final, arriba de todos.
    mostrados = 3;
    await vi.advanceTimersByTimeAsync(7_000);
    expect(lugares()).toEqual([nombre(3, 0), nombre(3, 1), nombre(3, 2)]);
    expect(capa().querySelector("[data-compartir]")).not.toBeNull();
  });

  it("quien escanea con dos lugares ya mostrados ve el 3 y el 2, no el 1", async () => {
    abrir(datos({ z: PREMIOS, l: 2, f: 1 }), { ref: null, leer: conPremios(3) });
    await vi.advanceTimersByTimeAsync(NACE + 20_000 - Date.now());
    alTerminar?.(true);
    await vi.advanceTimersByTimeAsync(500);
    expect(lugares()).toEqual([nombre(3, 1), nombre(3, 2)]);
    expect(resultado()).not.toContain(nombre(3, 0));
    // Ver todos los premios muestra su show, y después lo pone en su puesto.
    verTodos()?.click();
    await vi.advanceTimersByTimeAsync(500);
    expect(lugares()).toEqual([nombre(3, 0), nombre(3, 1), nombre(3, 2)]);
  });
});

describe("lo que sigue igual que antes", () => {
  it("con un solo ganador, todo sigue igual: el lugar, la pregunta por otro premio y Compartir, sin releer el enlace", async () => {
    const releer = releerSala();
    abrir(datos({ w: 1 }), { ref, releer, leer: cadena(1) });
    await vi.advanceTimersByTimeAsync(NACE + 20_000 - Date.now());
    expect(h.showALaPar).toHaveBeenCalledWith(expect.objectContaining({ premios: 1, deAUno: false }));
    expect(app.drawn?.revelados).toBeUndefined();
    alTerminar?.(true);
    expect(lugares()).toEqual([nombre(1, 0)]);
    expect(linea()).toBe(t("espFinSiguiente"));
    expect(capa().querySelector("[data-compartir]")).not.toBeNull();
    const leidas = releer.mock.calls.length;
    await vi.advanceTimersByTimeAsync(5 * 60_000);
    expect(releer.mock.calls.length).toBe(leidas);
  });

  it("con una campaña (el enlace con c), la sala muestra los tres juntos y el celular también", async () => {
    abrir(datos({ c: 1 }), { ref: null });
    await vi.advanceTimersByTimeAsync(NACE + 20_000 - Date.now());
    expect(h.showALaPar).toHaveBeenCalledWith(expect.objectContaining({ deAUno: false }));
    expect(app.drawn?.revelados).toBeUndefined();
    alTerminar?.(true);
    expect(lugares()).toEqual([nombre(3, 0), nombre(3, 1), nombre(3, 2)]);
  });
});

describe("el enlace y la sala", () => {
  it("el enlace lee los lugares mostrados solo si son de 1 a la cantidad de premios", async () => {
    const { datosDelEnlace } = await import("./espectador-enlace");
    expect(datosDelEnlace(ruta(datos({ l: 2 })).slice(1))?.l).toBe(2);
    expect(datosDelEnlace(ruta(datos({ l: undefined })).slice(1))?.l).toBeUndefined();
    expect(datosDelEnlace(ruta(datos({ l: 4 })).slice(1))).toBeNull();
    expect(datosDelEnlace(ruta(datos({ l: 0 })).slice(1))).toBeNull();
    expect(datosDelEnlace(ruta(datos({ l: 1.5 })).slice(1))).toBeNull();
    // Cuántos se vieron antes de los que salieron juntos: juntos son dos o más. Si no cierra se ignora, y el enlace se abre igual.
    expect(datosDelEnlace(ruta(datos({ l: 3, y: 1 })).slice(1))?.y).toBe(1);
    for (const mal of [{ l: 3, y: 2 }, { l: 3, y: 0 }, { l: 3, y: 0.5 }, { l: undefined, y: 1 }]) {
      const d = datosDelEnlace(ruta(datos(mal)).slice(1));
      expect(d).not.toBeNull();
      expect(d).not.toHaveProperty("y");
    }
  });

  // Que la sala escribe cada lugar en los enlaces recién con su show terminado y el lugar a la vista lo comprueba
  // `draw.test.ts` (con celulares mirando), y que el show del celular juega un solo lugar, `draw-a-la-par.test.ts`.

  it("el tope de escrituras por enlace y el plazo para reescribirlo son los mismos que los del servicio", () => {
    // La sala reserva la última escritura para el último lugar: con otro tope en el servicio, llegaría a su límite antes.
    const servicio = readFileSync(join(process.cwd(), "workers/enlaces/src/reescribir.ts"), "utf8");
    const tope = /export const REESCRITURAS_MAX = (\d+);/.exec(servicio)?.[1];
    expect(tope).toBeDefined();
    expect(Number(tope)).toBe(ESCRITURAS_POR_ENLACE);
    // El QR de quien llega tarde no vuelve a usar un enlace que el servicio ya no deja reescribir.
    const horas = /export const REESCRIBIR_HORAS = (\d+);/.exec(servicio)?.[1];
    expect(horas).toBeDefined();
    expect(Number(horas) * 3_600_000).toBe(REESCRIBIR_HASTA_MS);
  });
});
