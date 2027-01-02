// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, onTestFinished, vi } from "vitest";

/**
 * El modo espectador (`espectador.ts`): quien escanea el QR de la espera abre el mismo enlace con la lista y la ronda,
 * ve la misma cuenta regresiva y, al nacer la ronda, trae él mismo el número de los servicios públicos, lo verifica,
 * calcula los mismos ganadores con `select` y lanza el mismo show, solo para mirar. El sorteo está sellado en Stellar:
 * la cuenta lleva el margen de la sala y el show espera a que el sorteo quede grabado, comprobando que es este. Sin
 * servidor nuevo: los nombres viajan en el enlace corto cifrado (`enlace-corto.ts`) y la matemática sale del protocolo.
 */

const h = vi.hoisted(() => ({
  firma: "01".repeat(48),
  verificar: true,
  fetchRound: vi.fn((..._a: unknown[]): any => undefined),
  verifyRoundAsync: vi.fn((..._a: unknown[]): any => undefined),
  verDeNuevo: vi.fn((..._a: unknown[]): any => undefined),
  showDelEspectador: vi.fn((..._a: unknown[]): any => undefined),
  jugar: vi.fn((..._a: unknown[]): any => undefined),
  cancelar: vi.fn((..._a: unknown[]): any => undefined),
  desfaseDelReloj: vi.fn(async () => 0),
  // El panel del QR y la vista del participante (guido/final): QR y sala con falsos controlables.
  pintarQr: vi.fn((..._a: unknown[]): any => Promise.resolve(true)),
  acortar: vi.fn((..._a: unknown[]): any => Promise.resolve(null)),
  enlaceParaElQr: vi.fn((..._a: unknown[]): any => Promise.resolve({ ahora: "", despues: Promise.resolve(null) })),
  anotarseEnSala: vi.fn((..._a: unknown[]): any => Promise.resolve({ ok: true, n: 1 })),
  seguirVivo: vi.fn((..._a: unknown[]): any => ({ parar: () => undefined })),
}));

vi.mock("../sound", () => ({ beep: () => undefined, note: (n: number) => n }));
vi.mock("./vista-grande", () => ({ rechazarGrande: () => undefined }));
vi.mock("./pantalla-completa", () => ({ pedirPantallaCompleta: () => "no", soltarPantallaCompleta: () => undefined }));
vi.mock("../protocol/quicknet", async (orig) => ({
  ...(await orig<typeof import("../protocol/quicknet")>()),
  fetchRound: (...a: unknown[]) => h.fetchRound(...a),
}));
vi.mock("../protocol/firma", () => ({ verifyRoundAsync: (...a: unknown[]) => h.verifyRoundAsync(...a) }));
vi.mock("./draw", () => ({
  verDeNuevo: (...a: unknown[]) => h.verDeNuevo(...a),
  showDelEspectador: (...a: unknown[]) => h.showDelEspectador(...a),
}));
// Nadie sale a la red a preguntar la hora en una prueba.
vi.mock("./espectador-reloj", () => ({ desfaseDelReloj: () => h.desfaseDelReloj() }));
// El QR y el enlace corto del panel del espectador; la sala, para la vista del participante.
vi.mock("./qr", () => ({ pintarQr: (...a: unknown[]) => h.pintarQr(...a) }));
vi.mock("../enlace-corto", () => ({
  acortar: (...a: unknown[]) => h.acortar(...a),
  enlaceParaElQr: (...a: unknown[]) => h.enlaceParaElQr(...a),
  // Lo que pide el diálogo de compartir al armar el enlace y el logo: en la prueba, sin red ni registro.
  ponerLogoDeRuta: () => undefined,
  rutaDe: (enlace: string) => enlace,
  releerCorto: (...a: unknown[]) => Promise.resolve(null),
}));
vi.mock("../sala/cliente", () => ({ servicioDeSala: () => "http://sala.test" }));
// El diálogo de compartir (`compartir.ts`) pinta la foto: en la prueba, un PNG que no toca el canvas.
vi.mock("./foto", () => {
  const png = async (): Promise<Blob> => new Blob(["png"], { type: "image/png" });
  return { fotoParaMandar: png, fotoParaBajar: png, fotoParaHistoria: png, traerDibujos: async () => null };
});
vi.mock("../sala/participante", async (orig) => ({
  ...(await orig<typeof import("../sala/participante")>()),
  anotarseEnSala: (...a: unknown[]) => h.anotarseEnSala(...a),
  seguirVivo: (...a: unknown[]) => h.seguirVivo(...a),
}));

import { bytesToHex, hexToBytes, randomnessOf, roundTime } from "../protocol/quicknet";
import { listHash } from "../protocol/canonical";
import { select } from "../protocol/select";
import { app, paceSeconds } from "../state";
import { etiquetaConCuenta, ponerEtiquetas } from "../equipos/etiquetas";
import { lineaDePrueba } from "../campana/cuentas-de-prueba";
import { cuentaCorta } from "../equipos/modelo";
import { esSoloMirar, setSoloMirar } from "../solo-mirar";
import { T, type Lang } from "../i18n";
import type { Registro } from "../protocol/verificacion";
import { DEJO_DE_MIRAR } from "../solo-mirar";
import { abrirEspectador, abrirPanelQrEspectador, abrirParticipante, avisarEnlaceRoto, datosDelEnlace, enlaceEspectador, type DatosEspectador, type OpcionesDeLaVista } from "./espectador";
import { datosDeParticipante, type DatosParticipante } from "../sala/participante";
import { decodeProof } from "../protocol/proof";
import { mensajeDeSorteo } from "../modos/mensajes";
import { LARGA_IGUAL_TRAS_MS, MARGEN_DEL_FINAL_PARTE, MARGEN_DE_LA_CADENA_S, RETRASO_TRAS_LO_GRABADO_MS } from "./espectador-regla";
import { LECTURA_DE_LA_TARJETA_S } from "../arranque-del-show";

/** Nombres de la lista sellada de prueba. */
const NOMBRES = ["Ana", "Beto", "Cami", "Dani", "Eva", "Fito"];
/** El contrato oficial de testnet (`stellar/deployments.json`). */
const CONTRATO_PRUEBA = "CDNWNY26VWXM7ISXJD2OFWDUAPIOAJTR5TMAXFFHWWUHZWGCEWDKYV3A";
const CONTRATO_OFICIAL = "CANQLUVTYYZWHT2L75VDW27CWU2LKWB6EBK2AHSMHGIDRC5XSF2EVL3K";
const R = 1_000_000;

/** Un enlace de espectador: siempre de un sorteo sellado en Stellar, en Prueba y con el número 42. */
const datos = (extra: Partial<DatosEspectador> = {}): DatosEspectador => ({
  r: R,
  g: "race",
  p: "normal",
  w: 1,
  z: "Una polera",
  n: [...NOMBRES],
  net: "testnet",
  k: CONTRATO_PRUEBA,
  i: "42",
  ...extra,
});
const sellado = datos;
/** Lo mismo sin la red, el contrato ni el número: un enlace que la sala ya no arma. */
const sinSello = (): Omit<DatosEspectador, "net" | "k" | "i"> => {
  const { net: _net, k: _k, i: _i, ...resto } = datos();
  return resto;
};

/** La semilla y los ganadores que salen de la firma de prueba: lo que calcula el celular. */
const semilla = (): string => bytesToHex(randomnessOf(h.firma));
const ganadores = (n = NOMBRES, w = 1): number[] => select(hexToBytes(semilla()), listHash(n), n.length, w);

/** Un registro de la cadena: el sello del enlace y, si se pide, el resultado grabado. */
function registro(o: { grabado?: boolean; winners?: number[]; listHash?: string; meta?: string; n?: string[]; numWinners?: number } = {}): Registro {
  const n = o.n ?? NOMBRES;
  return {
    wasm: "w",
    siguiente: 100,
    sello: { id: "42", organizer: "GAAA", listHash: o.listHash ?? bytesToHex(listHash(n)), count: n.length, numWinners: o.numWinners ?? 1, round: R, sealedAt: 1, meta: o.meta ?? "Una polera", drawn: !!o.grabado },
    resultado: o.grabado ? { raffleId: "42", round: R, signature: h.firma, randomness: semilla(), winners: o.winners ?? ganadores(n), drawnAt: 2 } : null,
  };
}

const irA = vi.fn();
/**
 * Sin `leer`, la cadena ya lo muestra grabado: el show sale apenas el celular lo ve, con el retraso de la regla. El
 * azar de las lecturas, en cero: sin desfase y con la pausa más corta (3 s el primer minuto, 6 s después).
 */
const abrir = (d: DatosEspectador, op: OpcionesDeLaVista = {}): boolean =>
  abrirEspectador(d, "es", { desfase: async () => 0, irA, azar: () => 0, leer: async () => registro({ grabado: true, n: d.n }), ...op });
/**
 * Desde que se abre, 30 s antes de la ronda: la cuenta termina con la de la sala, al nacer la ronda, y el show sale
 * visto lo grabado, que se mira desde el margen de la cadena.
 */
const HASTA_EL_NUMERO = 30 * 1000;
const HASTA_EL_SHOW = (30 + MARGEN_DE_LA_CADENA_S) * 1000 + RETRASO_TRAS_LO_GRABADO_MS + 100;
/**
 * Lo que el celular espera después de ver lo grabado cuando la sala lo lanzó tarde: el retraso de siempre, la lectura de
 * la tarjeta y un 10 % del show. Se llama con el sorteo ya traído (el ritmo de la carrera depende de cuántos corren).
 */
const ESPERA_TARDE = (): number => RETRASO_TRAS_LO_GRABADO_MS + LECTURA_DE_LA_TARJETA_S * 1000 + paceSeconds("normal") * 1000 * MARGEN_DEL_FINAL_PARTE;

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(roundTime(R) * 1000 - 30_000);
  for (const f of [h.fetchRound, h.verifyRoundAsync, h.verDeNuevo, h.showDelEspectador, h.jugar, h.cancelar, irA]) f.mockReset();
  h.verifyRoundAsync.mockResolvedValue(h.verificar);
  h.fetchRound.mockResolvedValue({ round: R, signature: h.firma });
  h.showDelEspectador.mockImplementation(() => ({ jugar: h.jugar, cancelar: h.cancelar }));
  // Como la de verdad: pone el QR en la imagen (panel del espectador).
  h.pintarQr.mockImplementation(async (...a: unknown[]) => {
    (a[0] as HTMLImageElement).setAttribute("src", "data:image/png;base64,qr");
    return true;
  });
  h.acortar.mockResolvedValue(null);
  h.enlaceParaElQr.mockImplementation((...a: unknown[]) => Promise.resolve({ ahora: a[0] as string, despues: Promise.resolve(null) }));
  document.body.innerHTML = `<div id="stadium" style="display:none"><button id="st-skip"></button></div>`;
  setSoloMirar(false);
  app.frozen = null;
  app.drawn = null;
  app.game = "race";
});

afterEach(() => {
  vi.useRealTimers();
  document.body.innerHTML = "";
  sessionStorage.clear();
});

/** La capa del espectador, si está. */
const capa = (): HTMLElement => document.querySelector(".espectador") as HTMLElement;
const reloj = (): string => capa().querySelector<HTMLElement>(".espera-reloj")?.textContent ?? "";
/** Cuántos segundos faltan: no se ven, la capa los deja anotados. */
const faltan = (): number => Number(capa().querySelector<HTMLElement>(".espera-reloj")?.dataset.faltan);

describe("el enlace del espectador", () => {
  it("ida y vuelta: el enlace guarda ronda, juego, ritmo, premios, premio y nombres", () => {
    const d = datos();
    const enlace = enlaceEspectador(d, "https://tinkazo.app");
    expect(enlace).toMatch(/^https:\/\/tinkazo\.app\/#espectador=[A-Za-z0-9_-]+$/);
    expect(datosDelEnlace(new URL(enlace).hash)).toEqual(d);
  });

  it("sin premio el enlace no lleva premio vacío", () => {
    const d = datos({ z: undefined });
    const vuelto = datosDelEnlace(new URL(enlaceEspectador(d, "https://tinkazo.app")).hash);
    expect(vuelto).toEqual({ r: d.r, g: d.g, p: d.p, w: d.w, n: d.n, net: d.net, k: d.k, i: d.i });
  });

  it("rechaza lo que no es un enlace de espectador", () => {
    expect(datosDelEnlace("#sortear")).toBeNull();
    expect(datosDelEnlace("#espectador=%%%")).toBeNull();
    expect(datosDelEnlace("")).toBeNull();
    // Un contenido válido en base64 pero roto adentro.
    expect(datosDelEnlace("#espectador=" + btoa("no es json").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, ""))).toBeNull();
  });

  const hashDe = (d: object): string => new URL(enlaceEspectador(d as DatosEspectador, "https://tinkazo.app")).hash;

  it("rechaza listas que la herramienta no sella y juegos que no son un nombre", () => {
    expect(datosDelEnlace(hashDe(datos({ n: ["Ana", "Ana"] })))).toBeNull();
    expect(datosDelEnlace(hashDe(datos({ n: ["Ana"] , w: 1 })))).toBeNull();
    expect(datosDelEnlace(hashDe(datos({ n: ["Ana", "B"] })))).toBeNull();
    expect(datosDelEnlace(hashDe(datos({ n: ["Ana", "Beto\nCami"] })))).toBeNull();
    expect(datosDelEnlace(hashDe(datos({ w: 7 })))).toBeNull();
    expect(datosDelEnlace(hashDe(datos({ g: '"><img src=x>' as never })))).toBeNull();
    expect(datosDelEnlace(hashDe(datos({ p: "turbo" as never })))).toBeNull();
  });

  it("un sorteo sellado tiene que nombrar un contrato oficial de su misma red", () => {
    expect(datosDelEnlace(hashDe(sellado()))).toEqual(sellado());
    expect(datosDelEnlace(hashDe(sellado({ net: "mainnet", k: CONTRATO_OFICIAL })))).toMatchObject({ net: "mainnet", k: CONTRATO_OFICIAL });
    // El contrato de Prueba con la red Oficial, o uno que no es de Tinkazo: no abre.
    expect(datosDelEnlace(hashDe(sellado({ net: "mainnet" })))).toBeNull();
    expect(datosDelEnlace(hashDe(sellado({ k: "C" + "A".repeat(55) })))).toBeNull();
    expect(datosDelEnlace(hashDe(sellado({ i: "4x2" })))).toBeNull();
    // A medias tampoco: la red sin el número.
    expect(datosDelEnlace(hashDe({ ...sinSello(), net: "testnet", k: CONTRATO_PRUEBA }))).toBeNull();
  });

  it("sin el número del sorteo no abre: no hay con qué comparar la lista ni cómo esperar a la sala", () => {
    // Cualquiera podía armar uno con otra lista o una ronda ya pasada y mostrarlo como Vista de espectador.
    expect(datosDelEnlace(hashDe(sinSello()))).toBeNull();
  });

  it("los nombres de equipo solo valen para cuentas de la lista", () => {
    expect(datosDelEnlace(hashDe(datos({ e: [["Ana", "Las Wawas"]] })))?.e).toEqual([["Ana", "Las Wawas"]]);
    expect(datosDelEnlace(hashDe(datos({ e: [["Zoe", "Las Wawas"]] })))).toBeNull();
  });
});

describe("la espera del espectador", () => {
  it("abre para mirar, con el rótulo, el premio y la misma espera, sin reloj a la vista", async () => {
    abrir(datos());
    expect(capa()).toBeTruthy();
    expect(capa().textContent).toContain(T.es.espVistaEspectador);
    expect(capa().textContent).toContain(T.es.espLectura);
    expect(capa().textContent).toContain("Se sortea");
    expect(capa().textContent).toContain("Una polera");
    expect(capa().textContent).toContain(T.es.espNadie);
    expect(faltan()).toBe(30);
    expect(reloj()).toBe(T.es.espMomento);
    await vi.advanceTimersByTimeAsync(1000);
    expect(faltan()).toBe(29);
    // Mientras cuenta, nadie va a buscar el número: todavía no existe.
    expect(h.fetchRound).not.toHaveBeenCalled();
  });

  it("con varios premios los dice en el orden en que salen, como la sala: el mayor al final", () => {
    const z = "1.er premio: Bici, 2.º premio: Termo";
    abrir(datos({ w: 2, z }));
    expect(capa().querySelector(".espera-premio b")?.textContent).toBe("Termo y Bici");
  });

  it("al nacer la ronda trae el número él mismo, lo verifica y lanza el show con los mismos ganadores que la sala", async () => {
    abrir(datos());
    await vi.advanceTimersByTimeAsync(HASTA_EL_SHOW);
    expect(h.fetchRound).toHaveBeenCalledWith(R, expect.anything());
    expect(h.verifyRoundAsync).toHaveBeenCalledWith(R, h.firma);
    expect(app.drawn?.winners).toEqual(ganadores());
    expect(app.drawn?.beacon).toMatchObject({ round: R, randomness: semilla(), signature: h.firma });
    // La tarjeta sale con la espera de lo grabado, como en la sala.
    expect(h.showDelEspectador).toHaveBeenCalledWith(expect.any(Promise));
    expect(h.jugar).toHaveBeenCalledTimes(1);
    expect(app.frozen).toMatchObject({ names: NOMBRES, round: R, prize: "Una polera" });
    expect(app.game).toBe("race");
    // Y nadie tocó la cadena ni grabó nada.
    expect(app.frozen?.raffleId).toBeUndefined();
    expect(app.drawn?.drawTx).toBeUndefined();
  });

  it("con la ronda ya nacida (quien llega tarde o recarga) arranca el show enseguida", async () => {
    vi.setSystemTime(roundTime(R) * 1000 + (MARGEN_DE_LA_CADENA_S + 5) * 1000);
    abrir(datos());
    await vi.advanceTimersByTimeAsync(0);
    expect(h.fetchRound).toHaveBeenCalledOnce();
    await vi.advanceTimersByTimeAsync(RETRASO_TRAS_LO_GRABADO_MS + 100);
    expect(h.jugar).toHaveBeenCalledTimes(1);
  });

  it("si el número no llega dice que el ganador va a ser el mismo, y Probar de nuevo lo vuelve a buscar", async () => {
    h.fetchRound.mockRejectedValueOnce(new Error("relay 500"));
    abrir(datos());
    await vi.advanceTimersByTimeAsync(HASTA_EL_NUMERO);
    expect(capa().textContent).toContain(T.es.espSinNumero);
    // El espectador no sortea: el botón no dice Reintentar el sorteo.
    const probar = capa().querySelector<HTMLButtonElement>(".espera-accion");
    expect(probar?.textContent).toBe(T.es.espProbar);
    expect(capa().textContent).not.toContain(T.es.drawRetry);
    // Mientras espera ese toque no pasa nada: la pantalla se puede apagar. Al probar de nuevo, no.
    const { despiertaPedida } = await import("./despierta");
    expect(despiertaPedida()).toBe(false);
    probar?.click();
    expect(despiertaPedida()).toBe(true);
    await vi.advanceTimersByTimeAsync(0);
    expect(h.fetchRound).toHaveBeenCalledTimes(2);
    // Con el número, la cadena desde su margen, y lo grabado con su momento más.
    await vi.advanceTimersByTimeAsync(MARGEN_DE_LA_CADENA_S * 1000 + RETRASO_TRAS_LO_GRABADO_MS + 100);
    expect(h.jugar).toHaveBeenCalledTimes(1);
  });

  it("si la firma no verifica muestra el error claro y no lanza ningún show", async () => {
    h.verifyRoundAsync.mockResolvedValue(false);
    abrir(datos());
    await vi.advanceTimersByTimeAsync(HASTA_EL_NUMERO);
    expect(capa().textContent).toContain(T.es.badSig);
    expect(h.showDelEspectador).not.toHaveBeenCalled();
    expect(app.drawn).toBeNull();
  });

  it("mientras espera los intentos del servicio del número, lo dice en el lugar de la cuenta", async () => {
    let seguir: (v: unknown) => void = () => undefined;
    h.fetchRound.mockImplementation((...a: unknown[]) => {
      const [, op] = a as [number, { onAttempt?: (i: number, t: number) => void }];
      op?.onAttempt?.(2, 12);
      return new Promise((r) => (seguir = r));
    });
    abrir(datos());
    await vi.advanceTimersByTimeAsync(HASTA_EL_NUMERO);
    expect(capa().textContent).toContain(T.es.drandTry(2, 12));
    seguir({ round: R, signature: h.firma });
    await vi.advanceTimersByTimeAsync(MARGEN_DE_LA_CADENA_S * 1000 + RETRASO_TRAS_LO_GRABADO_MS + 100);
    expect(h.jugar).toHaveBeenCalledTimes(1);
  });

  it("Escape sale a la herramienta limpia, sin la lista ni el resultado de este sorteo", async () => {
    abrir(datos());
    window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
    expect(irA).toHaveBeenCalledWith("/");
    await vi.advanceTimersByTimeAsync(60_000);
    expect(h.fetchRound).not.toHaveBeenCalled();
  });

  it("no se abre dos veces con el mismo enlace", () => {
    abrir(datos());
    abrir(datos());
    expect(document.querySelectorAll(".espectador")).toHaveLength(1);
  });

  it("el estadio va debajo de la capa: mientras está arriba la capa se corre, y al terminar vuelve", async () => {
    abrir(datos());
    const estadio = document.getElementById("stadium") as HTMLElement;
    estadio.style.display = "block";
    await vi.advanceTimersByTimeAsync(0);
    expect(capa().classList.contains("detras")).toBe(true);
    estadio.style.display = "none";
    await vi.advanceTimersByTimeAsync(0);
    expect(capa().classList.contains("detras")).toBe(false);
  });

  it("al terminar el show dice quién salió, cómo seguir con otro premio y deja verlo de nuevo", async () => {
    abrir(datos());
    await vi.advanceTimersByTimeAsync(HASTA_EL_SHOW);
    const alTerminar = h.jugar.mock.calls[0]?.[0] as () => void;
    // El show del celular termina a la hora que promete el ritmo, y Lo que salió espera un margen más (`horaDelFinal`).
    await vi.advanceTimersByTimeAsync(paceSeconds("normal") * 1000);
    alTerminar();
    expect(capa().querySelector(".espectador-ganadores")).toBeNull();
    expect(capa().textContent).toContain(T.es.espMiraLaSala);
    expect(esSoloMirar()).toBe(true);
    await vi.advanceTimersByTimeAsync(10_000);
    const ganador = NOMBRES[ganadores()[0] ?? 0] ?? "";
    expect(capa().querySelector(".espectador-ganadores")?.textContent).toBe(ganador);
    // La sala ya coronó: verlo de nuevo se puede saltar.
    expect(esSoloMirar()).toBe(false);
    expect(document.getElementById("st-skip")?.hidden).toBe(false);
    expect(capa().textContent).toContain(T.es.espFinSiguiente);
    capa().querySelector<HTMLButtonElement>("[data-otra-vez]")?.click();
    await vi.advanceTimersByTimeAsync(0);
    expect(h.verDeNuevo).toHaveBeenCalledTimes(1);
  });

  it("mientras cuenta la calcomanía dice En vivo y late, y al terminar deja de latir y el premio se esconde", async () => {
    abrir(datos());
    const sticker = capa().querySelector<HTMLElement>(".espera-top .sticker");
    expect(sticker?.classList.contains("en-vivo")).toBe(true);
    expect(sticker?.textContent).toBe(T.es.espVistaEspectador);
    await vi.advanceTimersByTimeAsync(HASTA_EL_SHOW);
    const alTerminar = h.jugar.mock.calls[0]?.[0] as () => void;
    await vi.advanceTimersByTimeAsync(paceSeconds("normal") * 1000);
    alTerminar();
    await vi.advanceTimersByTimeAsync(10_000);
    expect(capa().querySelector(".espectador-ganadores")).not.toBeNull();
    expect(sticker?.classList.contains("en-vivo")).toBe(false);
    expect(sticker?.textContent).toBe(T.es.drawnDone);
    expect(capa().querySelector<HTMLElement>(".espera-premio")?.hidden).toBe(true);
  });
});

describe("el show se mira entero", () => {
  it("sin Saltar: la vista esconde el del estadio y el de la tarjeta (solo-mirar)", () => {
    expect(esSoloMirar()).toBe(false);
    abrir(datos());
    expect(esSoloMirar()).toBe(true);
    expect(document.getElementById("st-skip")?.hidden).toBe(true);
  });

  it("si el show del celular termina en el acto (pidió menos movimiento), Lo que salió espera la hora de la sala", async () => {
    // Con menos movimiento no hay tarjeta ni juego: el show termina apenas se lanza.
    h.jugar.mockImplementation((...a: unknown[]) => (a[0] as () => void)());
    abrir(datos());
    await vi.advanceTimersByTimeAsync(HASTA_EL_SHOW);
    expect(h.jugar).toHaveBeenCalledTimes(1);
    expect(capa().querySelector(".espectador-ganadores")).toBeNull();
    expect(capa().textContent).toContain(T.es.espMiraLaSala);
    const segundos = paceSeconds("normal");
    await vi.advanceTimersByTimeAsync(segundos * 1000 - 200);
    expect(capa().querySelector(".espectador-ganadores")).toBeNull();
    await vi.advanceTimersByTimeAsync(400);
    expect(capa().querySelector(".espectador-ganadores")?.textContent).toBe(NOMBRES[ganadores()[0] ?? 0]);
  });
});

describe("el reloj del celular", () => {
  it("si el teléfono va atrasado, la cuenta dice lo mismo que la de la sala", async () => {
    abrir(datos(), { desfase: async () => 20 });
    await vi.advanceTimersByTimeAsync(300);
    expect(faltan()).toBe(10);
  });

  it("hasta saber si el reloj está corrido, la cuenta no llega a cero y no busca el número", async () => {
    vi.setSystemTime(roundTime(R) * 1000 + (MARGEN_DE_LA_CADENA_S + 1) * 1000);
    abrir(datos(), { desfase: () => new Promise(() => undefined) });
    await vi.advanceTimersByTimeAsync(3_000);
    expect(h.fetchRound).not.toHaveBeenCalled();
    // Sin respuesta, a los pocos segundos cuenta con el reloj del teléfono.
    await vi.advanceTimersByTimeAsync(1_500);
    expect(h.fetchRound).toHaveBeenCalledOnce();
  });
});

describe("un sorteo sellado en Stellar", () => {
  it("la cuenta termina con la de la sala, que ya no suma margen", () => {
    // Que la sala no sume margen lo prueba espectador-regla.test.ts, que lee freeze.ts.
    abrir(sellado(), { leer: async () => registro() });
    expect(faltan()).toBe(30);
    // El número del sorteo, escrito como en la página de quien organiza.
    expect(capa().querySelector(".espera-id")?.textContent).toBe((T.es.waitIdPagina as string).replace("{n}", "42"));
    // En Prueba la sala ve el modo, y el celular también.
    expect(capa().querySelector(".espera-prueba")?.textContent).toBe(T.es.netTest);
  });

  it("no se adelanta a la sala: la tarjeta sale cuando la sala sortea y el juego cuando quedó grabado", async () => {
    const vistos: string[] = [];
    let grabado = false;
    const leer = vi.fn(async (c: { rpcUrl: string }) => {
      vistos.push(c.rpcUrl);
      return registro({ grabado });
    });
    abrir(sellado(), { leer });
    await vi.advanceTimersByTimeAsync(29_000);
    expect(h.fetchRound).not.toHaveBeenCalled();
    // Nació el número: el celular lo trae, como la sala.
    await vi.advanceTimersByTimeAsync(1_000);
    expect(h.fetchRound).toHaveBeenCalledOnce();
    // La tarjeta, con la espera de lo grabado; el juego, todavía no.
    expect(h.showDelEspectador).toHaveBeenCalledWith(expect.any(Promise));
    expect(h.jugar).not.toHaveBeenCalled();
    expect(capa().textContent).toContain(T.es.cortinaGraba);
    // La cadena no acepta el sorteo grabado antes de su margen: hasta ahí, el celular no la mira.
    const leidasAlNacer = leer.mock.calls.length;
    await vi.advanceTimersByTimeAsync(MARGEN_DE_LA_CADENA_S * 1000 - 100);
    expect(leer.mock.calls.length).toBe(leidasAlNacer);
    await vi.advanceTimersByTimeAsync(200);
    expect(leer.mock.calls.length).toBeGreaterThan(leidasAlNacer);
    await vi.advanceTimersByTimeAsync(5_000);
    expect(h.jugar).not.toHaveBeenCalled();
    // Quedó grabado: el celular lo ve en su vuelta siguiente, y espera un momento más, de margen. La sala ya jugaba:
    // no espera lo grabado.
    grabado = true;
    await vi.advanceTimersByTimeAsync(1_600);
    expect(h.jugar).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(RETRASO_TRAS_LO_GRABADO_MS);
    expect(h.jugar).toHaveBeenCalledTimes(1);
    const espera = h.showDelEspectador.mock.calls[0]?.[0] as Promise<void>;
    await expect(espera).resolves.toBeUndefined();
    // Leyó la red del enlace, y fue cambiando de RPC entre vuelta y vuelta.
    expect(new Set(vistos).size).toBeGreaterThan(1);
    expect(vistos.every((u) => /testnet|ankr/.test(u))).toBe(true);
  });

  it("si quien organiza tarda en lanzarlo, lo dice y sigue esperando", async () => {
    abrir(sellado(), { leer: async () => registro() });
    await vi.advanceTimersByTimeAsync((30 + MARGEN_DE_LA_CADENA_S) * 1000 + 61_000);
    expect(capa().textContent).toContain(T.es.espTarda);
    expect(h.jugar).not.toHaveBeenCalled();
  });

  it("con la cadena diciendo sellado y sin resultado no juega aunque pase el tope: la sala todavía no lo lanzó", async () => {
    let grabado = false;
    abrir(sellado(), { leer: async () => registro({ grabado }) });
    await vi.advanceTimersByTimeAsync((30 + MARGEN_DE_LA_CADENA_S) * 1000);
    // Quien organiza volvió a la página para hablar: pasan el tope y varios minutos más.
    await vi.advanceTimersByTimeAsync(LARGA_IGUAL_TRAS_MS + 5 * 60_000);
    expect(h.jugar).not.toHaveBeenCalled();
    expect(capa().textContent).toContain(T.es.espTarda);
    // Lo lanzó: el celular lo ve grabado y juega detrás de la sala. La lanzó tarde: el celular cuenta también la lectura
    // de la tarjeta y una parte del show.
    grabado = true;
    await vi.advanceTimersByTimeAsync(10_000 + ESPERA_TARDE());
    expect(h.jugar).toHaveBeenCalledTimes(1);
    expect(app.drawn?.winners).toEqual(ganadores());
    // La tarjeta, que esperaba lo grabado, sigue con la cuenta.
    await expect(h.showDelEspectador.mock.calls[0]?.[0] as Promise<void>).resolves.toBeUndefined();
  });

  it("si la sala lo lanza tarde, el celular cuenta la lectura de la tarjeta desde que lo ve grabado, y una parte del show", async () => {
    // La sala que lanza tarde abre su tarjeta al lanzar y la lee después del número: lo grabado aparece apenas un par de
    // segundos después de que lanzó. La tarjeta del celular está leída desde que nació el número.
    let grabado = false;
    let vistoEn = 0;
    abrir(sellado(), {
      leer: async () => {
        if (grabado && !vistoEn) vistoEn = Date.now();
        return registro({ grabado });
      },
    });
    // Nace el número y quien organiza toca Lanzar el sorteo 30 s después.
    await vi.advanceTimersByTimeAsync(30_000 + 30_000);
    expect(h.showDelEspectador).toHaveBeenCalledOnce();
    grabado = true;
    // El celular lo ve en su vuelta siguiente.
    await vi.advanceTimersByTimeAsync(3_000);
    expect(vistoEn).toBeGreaterThan(0);
    // Con solo el retraso de siempre arrancaba 1 s detrás de la sala. Ahora espera también la lectura y el 10 % del show.
    await vi.advanceTimersByTimeAsync(vistoEn + RETRASO_TRAS_LO_GRABADO_MS + LECTURA_DE_LA_TARJETA_S * 1000 - Date.now());
    expect(h.jugar).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(vistoEn + ESPERA_TARDE() - 300 - Date.now());
    expect(h.jugar).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(600);
    expect(h.jugar).toHaveBeenCalledTimes(1);
    // La tarjeta, que esperaba lo grabado, sigue con la cuenta.
    await expect(h.showDelEspectador.mock.calls[0]?.[0] as Promise<void>).resolves.toBeUndefined();
  });

  it("si la cadena contesta y el sello de ese número nunca aparece, el enlace no es de un sorteo sellado", async () => {
    abrir(sellado(), { leer: async () => ({ ...registro(), sello: null, siguiente: 7 }) });
    await vi.advanceTimersByTimeAsync((30 + MARGEN_DE_LA_CADENA_S) * 1000 + LARGA_IGUAL_TRAS_MS + 10_000);
    expect(capa().textContent).toContain(T.es.espNoCoincide);
    expect(h.jugar).not.toHaveBeenCalled();
    expect(h.cancelar).toHaveBeenCalled();
  });

  it("con la cadena sin contestar no se queda colgado: pregunta a los dos servicios y, pasado el tope, juega", async () => {
    const vistos = new Set<string>();
    abrir(sellado(), {
      leer: async (c) => {
        vistos.add(c.rpcUrl);
        throw new Error("rpc caído");
      },
    });
    await vi.advanceTimersByTimeAsync((30 + MARGEN_DE_LA_CADENA_S) * 1000 + LARGA_IGUAL_TRAS_MS + 5_000);
    expect(h.jugar).toHaveBeenCalledTimes(1);
    expect(vistos.size).toBe(2);
    // Una cadena que no contesta no es un enlace equivocado.
    expect(capa().textContent).not.toContain(T.es.espNoCoincide);
  });

  it("un sello que el servicio todavía no muestra no es un enlace equivocado: sigue mirando", async () => {
    let hay = false;
    abrir(sellado(), { leer: async () => (hay ? registro({ grabado: true }) : { ...registro(), sello: null, siguiente: 42 }) });
    await vi.advanceTimersByTimeAsync((30 + MARGEN_DE_LA_CADENA_S) * 1000);
    expect(capa().textContent).not.toContain(T.es.espNoCoincide);
    hay = true;
    await vi.advanceTimersByTimeAsync(3_500 + RETRASO_TRAS_LO_GRABADO_MS);
    expect(h.jugar).toHaveBeenCalledTimes(1);
  });

  it("un premio que no es el sellado: lo dice al abrir y no deja a la vista el premio del enlace", async () => {
    abrir(sellado({ z: "Un auto" }));
    await vi.advanceTimersByTimeAsync(0);
    expect(capa().textContent).toContain(T.es.espNoCoincide);
    expect(capa().querySelector<HTMLElement>(".espera-premio")?.hidden).toBe(true);
    expect(capa().querySelector<HTMLElement>(".espera-nombres")?.hidden).toBe(true);
    await vi.advanceTimersByTimeAsync(60_000);
    expect(h.fetchRound).not.toHaveBeenCalled();
  });

  it("sin premio en el enlace no hay nada que comparar: el sello guarda el texto de siempre", async () => {
    abrir(sellado({ z: undefined }), { leer: async () => registro({ grabado: true, meta: "Sorteo" }) });
    await vi.advanceTimersByTimeAsync(HASTA_EL_SHOW);
    expect(h.jugar).toHaveBeenCalledTimes(1);
  });

  it("si el sello no es el del enlace, lo dice al abrir y nunca busca el número", async () => {
    abrir(sellado(), { leer: async () => registro({ listHash: "ff".repeat(32) }) });
    await vi.advanceTimersByTimeAsync(0);
    expect(capa().textContent).toContain(T.es.espNoCoincide);
    // No hay nada que reintentar: el enlace es otro.
    expect(capa().querySelector(".espera-accion")).toBeNull();
    await vi.advanceTimersByTimeAsync(60_000);
    expect(h.fetchRound).not.toHaveBeenCalled();
  });

  it("si lo grabado no es lo que calculó el celular, no hay show y la tarjeta se va", async () => {
    let grabado = false;
    const otros = [(ganadores()[0]! + 1) % NOMBRES.length];
    abrir(sellado(), { leer: async () => registro(grabado ? { grabado, winners: otros } : {}) });
    await vi.advanceTimersByTimeAsync((30 + MARGEN_DE_LA_CADENA_S) * 1000);
    grabado = true;
    await vi.advanceTimersByTimeAsync(3_500);
    expect(capa().textContent).toContain(T.es.espNoCoincide);
    expect(h.cancelar).toHaveBeenCalled();
    expect(h.jugar).not.toHaveBeenCalled();
  });
});

describe("un enlace roto", () => {
  it("no cae callado en la herramienta: lo dice, y el botón lleva a la página sin el enlace roto", () => {
    history.replaceState(null, "", "/#espectador=roto");
    avisarEnlaceRoto("es");
    expect(capa().textContent).toContain(T.es.espEnlaceRoto);
    const b = capa().querySelector<HTMLButtonElement>(".espera-accion"), sigue = vi.fn();
    expect(b?.textContent).toBe(T.es.espIrALaPagina);
    // La página no se vuelve a cargar: ahí se le pone lo que a quien mira no se le pone.
    document.addEventListener(DEJO_DE_MIRAR, sigue, { once: true });
    b?.click();
    expect(sigue).toHaveBeenCalledTimes(1);
    expect(document.querySelector(".espectador")).toBeNull();
    expect(location.hash).toBe("");
  });

  it("el QR de la sala que llegó roto muestra el mismo aviso, con la acción para seguir (issue 589)", () => {
    history.replaceState(null, "", "/#participante=roto");
    expect(abrirParticipante(datosDeParticipante(location.hash), "es")).toBe(false);
    expect(document.querySelector(".participante")).toBeNull();
    expect(capa().textContent).toContain(T.es.espEnlaceRoto);
    const b = capa().querySelector<HTMLButtonElement>(".espera-accion");
    expect(b?.textContent).toBe(T.es.espIrALaPagina);
    b?.click();
    expect(document.querySelector(".espectador")).toBeNull();
    expect(location.hash).toBe("");
  });

  it("el aviso sirve igual a quien se anota en la sala y a quien mira: no habla de mirar, y pide escanear el QR otra vez (issue 589)", () => {
    history.replaceState(null, "", "/#participante=roto");
    abrirParticipante(datosDeParticipante(location.hash), "es");
    const dice = capa().querySelector(".espera-motivo")?.textContent ?? "";
    expect(dice).toBe(T.es.espEnlaceRoto);
    expect(T.es.espEnlaceRoto).not.toMatch(/\bver\b|en vivo/i);
    expect(T.en.espEnlaceRoto).not.toMatch(/watch|live/i);
    // El enlace también se manda por mensaje: quien lo recibió en su casa no tiene una pantalla que escanear.
    expect(T.es.espEnlaceRoto).toMatch(/pedilo de nuevo/i);
    expect(T.en.espEnlaceRoto).toMatch(/ask for it again/i);
    expect(T.es.espEnlaceRoto).toContain("QR");
    expect(T.en.espEnlaceRoto).toContain("QR");
  });

  it("no se nombra En vivo: la capa lleva el motivo, porque ahí no hay nada en vivo", () => {
    history.replaceState(null, "", "/#espectador=roto");
    avisarEnlaceRoto("es");
    expect(capa().classList.contains("espectador-roto")).toBe(true);
    expect(capa().getAttribute("aria-label")).toBe(T.es.espEnlaceRoto);
  });
});

describe("los equipos con cupón", () => {
  it("la cinta muestra el nombre de cada equipo, no la cuenta", () => {
    const cuentas = ["G" + "A".repeat(55), "G" + "B".repeat(55)];
    abrir(datos({ n: cuentas, e: [[cuentas[0]!, "Las Wawas"], [cuentas[1]!, "Los Cóndores"]] }));
    const cinta = capa().querySelector(".espera-nombres")?.textContent ?? "";
    expect(cinta).toContain("Las Wawas");
    expect(cinta).toContain("Los Cóndores");
    expect(cinta).not.toContain(cuentas[0]);
  });

  it("al final, el equipo que ganó va con el comienzo de su cuenta, como en la sala: el nombre no está sellado", async () => {
    const cuentas = ["G" + "A".repeat(55), "G" + "B".repeat(55)];
    abrir(datos({ n: cuentas, e: [[cuentas[0]!, "Las Wawas"], [cuentas[1]!, "Los Cóndores"]] }));
    await vi.advanceTimersByTimeAsync(HASTA_EL_SHOW);
    expect(h.jugar).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(paceSeconds("normal") * 1000);
    (h.jugar.mock.calls[0]?.[0] as () => void)();
    await vi.advanceTimersByTimeAsync(10_000);
    const gana = cuentas[ganadores(cuentas)[0] ?? 0] ?? "";
    const final = capa().querySelector(".espectador-ganadores")?.textContent ?? "";
    expect(final).toBe(etiquetaConCuenta(gana));
    expect(final).toContain(gana.slice(0, 4));
  });

  it("al final, con la cara nueva, quien ganó es el que se vio en el juego", async () => {
    onTestFinished(() => void vi.unstubAllEnvs());
    vi.stubEnv("VITE_MUNDO", "1");
    const cuentas = ["G" + "A".repeat(55), "G" + "B".repeat(55)], nombres = ["Las Wawas", "Los Cóndores"];
    abrir(datos({ n: cuentas, e: [[cuentas[0]!, nombres[0]!], [cuentas[1]!, nombres[1]!]] }));
    await vi.advanceTimersByTimeAsync(HASTA_EL_SHOW);
    await vi.advanceTimersByTimeAsync(paceSeconds("normal") * 1000);
    (h.jugar.mock.calls[0]?.[0] as () => void)();
    await vi.advanceTimersByTimeAsync(10_000);
    expect(capa().querySelector<HTMLElement>(".espectador-ganadores .cara-persona")?.dataset.cara).toBe(nombres[ganadores(cuentas)[0] ?? 0]);
  });
});

describe("un orden de turnos visto desde el celular", () => {
  const NOMBRE_DEL_ORDEN = "Turnos de la tarde";
  const orden = (): DatosEspectador => datos({ z: NOMBRE_DEL_ORDEN, w: NOMBRES.length });
  const abrirOrden = (lang: Lang): boolean =>
    abrirEspectador(orden(), lang, {
      desfase: async () => 0,
      irA,
      azar: () => 0,
      leer: async () => registro({ grabado: true, meta: NOMBRE_DEL_ORDEN, numWinners: NOMBRES.length, winners: ganadores(NOMBRES, NOMBRES.length) }),
    });
  /** Lo que el celular no puede decir de un orden: no hay premio ni quien gane. Con borde de palabra: organiza no es ganar. */
  const habla = /\bgan|\bpremio|\bwon\b|\bwin|\bprize/i;

  for (const lang of ["es", "en"] as const) {
    it(`mientras espera dice el orden de los turnos, como la sala, y no un premio (${lang})`, () => {
      abrirOrden(lang);
      expect(capa().textContent).toContain(T[lang].cortinaSeOrden);
      expect(capa().textContent).not.toContain(NOMBRE_DEL_ORDEN);
      expect(capa().textContent).not.toMatch(habla);
    });

    it(`si el número no llega, dice que el orden va a ser el mismo (${lang})`, async () => {
      h.fetchRound.mockRejectedValueOnce(new Error("relay 500"));
      abrirOrden(lang);
      await vi.advanceTimersByTimeAsync(HASTA_EL_NUMERO);
      expect(capa().textContent).toContain(T[lang].espSinNumeroOrden);
      expect(capa().textContent).not.toMatch(habla);
    });

    it(`mientras sigue el show de la sala y al terminar no habla de ganar ni de otro premio (${lang})`, async () => {
      abrirOrden(lang);
      await vi.advanceTimersByTimeAsync(HASTA_EL_SHOW);
      const alTerminar = h.jugar.mock.calls[0]?.[0] as () => void;
      await vi.advanceTimersByTimeAsync(paceSeconds("normal") * 1000);
      alTerminar();
      expect(capa().textContent).toContain(T[lang].espMiraLaSalaOrden);
      expect(capa().textContent).not.toMatch(habla);
      await vi.advanceTimersByTimeAsync(10_000);
      // Los turnos, uno por persona y en el orden en que salieron.
      const turnos = [...capa().querySelectorAll(".espectador-ganadores li")].map((li) => li.textContent);
      expect(turnos).toEqual(ganadores(NOMBRES, NOMBRES.length).map((i) => NOMBRES[i]));
      expect(capa().textContent).not.toContain(T[lang].espFinSiguiente);
      expect(capa().textContent).not.toMatch(habla);
      // Verlo de nuevo sigue estando.
      expect(capa().querySelector("[data-otra-vez]")).not.toBeNull();
    });
  }

  it("un sorteo común sigue como siempre: el premio, quién salió y cómo seguir con otro premio", async () => {
    abrir(datos());
    expect(capa().textContent).toContain(`${T.es.cortinaSe} Una polera`);
    await vi.advanceTimersByTimeAsync(HASTA_EL_SHOW);
    await vi.advanceTimersByTimeAsync(paceSeconds("normal") * 1000);
    (h.jugar.mock.calls[0]?.[0] as () => void)();
    expect(capa().textContent).toContain(T.es.espMiraLaSala);
    await vi.advanceTimersByTimeAsync(10_000);
    expect(capa().textContent).toContain(T.es.espFinSiguiente);
  });
});

describe("el panel del QR del espectador", () => {
  it("pinta el QR del enlace que le dan y se cierra con el botón", async () => {
    abrirPanelQrEspectador("https://tinkazo.app/#espectador=abc");
    await vi.advanceTimersByTimeAsync(0);
    const panel = document.querySelector(".espectador-qr") as HTMLElement;
    expect(panel).toBeTruthy();
    // No fue a ningún servidor a pintar el cuadradito: el QR sale de ./qr.
    expect(h.pintarQr).toHaveBeenCalledWith(expect.any(HTMLImageElement), "https://tinkazo.app/#espectador=abc");
    expect(panel.querySelector("img")?.getAttribute("src")).toBeTruthy();
    panel.querySelector<HTMLButtonElement>("[data-cerrar]")?.click();
    expect(document.querySelector(".espectador-qr")).toBeFalsy();
  });

  it("Escape cierra solo el panel: el resultado en grande de abajo queda", async () => {
    const abajo = vi.fn();
    window.addEventListener("keydown", abajo);
    abrirPanelQrEspectador("https://tinkazo.app/#espectador=abc");
    const escape = (): boolean => document.body.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    escape();
    expect(document.querySelector(".espectador-qr")).toBeNull();
    expect(abajo).not.toHaveBeenCalled();
    escape();
    expect(abajo).toHaveBeenCalledTimes(1);
    window.removeEventListener("keydown", abajo);
  });

  it("si el enlace que sigue a la sala no sale, el QR cae al corto de siempre y no queda el largo", async () => {
    const largo = "https://tinkazo.app/#espectador=abc";
    const corto = { corto: "https://tinkazo.app/c/AbCd1234#clave", id: "AbCd1234", borrar: "permiso" };
    h.acortar.mockResolvedValue(corto);
    abrirPanelQrEspectador(largo, Promise.resolve(null));
    await vi.advanceTimersByTimeAsync(0);
    const pedido = h.enlaceParaElQr.mock.calls.at(-1)?.[1] as Promise<unknown>;
    await expect(pedido).resolves.toEqual(corto);
    expect(h.acortar).toHaveBeenCalledWith(largo);
  });

  it("con gente vestida, el enlace largo que va al QR no lleva los personajes, y el corto sí", async () => {
    const m = NOMBRES.map((_, i): [number, string] => [i, "2803a16k1a7b1ea34b2221"]), todo = enlaceEspectador(datos({ m }), "https://tinkazo.app");
    abrirPanelQrEspectador(todo);
    await vi.advanceTimersByTimeAsync(0);
    const largo = h.enlaceParaElQr.mock.calls.at(-1)?.[0] as string;
    expect(datosDelEnlace(new URL(largo).hash)).toEqual(datosDelEnlace(new URL(enlaceEspectador(datos(), "https://tinkazo.app")).hash));
    expect(largo.length).toBeLessThan(todo.length);
    expect(h.acortar).toHaveBeenCalledWith(todo);
  });

  it("si el largo no entra y el corto todavía viene, el panel lo espera y muestra ese", async () => {
    let llega: (corto: string) => void = () => undefined;
    h.enlaceParaElQr.mockResolvedValue({ ahora: "https://tinkazo.app/#espectador=abc", despues: new Promise<string>((r) => (llega = r)) });
    h.pintarQr.mockImplementation(async (_img: unknown, e: unknown) => e === "https://tinkazo.app/c/AbCd1234#clave");
    abrirPanelQrEspectador("https://tinkazo.app/#espectador=abc");
    await vi.advanceTimersByTimeAsync(0);
    expect(document.querySelector(".espectador-qr")).toBeTruthy();
    llega("https://tinkazo.app/c/AbCd1234#clave");
    await vi.advanceTimersByTimeAsync(0);
    expect(h.pintarQr).toHaveBeenLastCalledWith(expect.any(HTMLImageElement), "https://tinkazo.app/c/AbCd1234#clave");
    expect(document.querySelector(".espectador-qr")).toBeTruthy();
  });

  it("si el enlace no entra en un QR, el panel se va en vez de mostrar uno roto", async () => {
    h.pintarQr.mockResolvedValue(false);
    abrirPanelQrEspectador("https://tinkazo.app/#espectador=abc");
    await vi.advanceTimersByTimeAsync(0);
    expect(document.querySelector(".espectador-qr")).toBeFalsy();
  });
});

/* ------------------------------------------------- la vista del participante */

describe("la vista del participante", () => {
  beforeEach(() => {
    localStorage.clear();
    h.anotarseEnSala.mockReset();
    h.seguirVivo.mockReset();
    // Un número distinto por alta, como en la sala de verdad: el 1 ya puede ser de otro nombre.
    let numero = 100;
    h.anotarseEnSala.mockImplementation(async () => ({ ok: true, n: ++numero } as const));
    h.seguirVivo.mockReturnValue({ parar: () => undefined });
    document.body.innerHTML = "";
  });

  // El enlace de una pantalla de ahora, que lleva la marca de los nombres de 60 letras.
  const PARTICIPANTE: DatosParticipante = { id: "AbCd1234", clave: "c".repeat(22), largos: true };
  /** La escucha que la vista dejó registrada en seguirVivo (los callbacks que el falso puede disparar). */
  type EscuchaDeVista = Parameters<typeof import("../sala/participante").seguirVivo>[3];
  const vista = (): HTMLElement => document.querySelector(".participante") as HTMLElement;
  const escucha = (): EscuchaDeVista => h.seguirVivo.mock.calls[0]?.[3] as EscuchaDeVista;
  /** El formulario de nombre, mientras está. */
  const input = (): HTMLInputElement => vista().querySelector<HTMLInputElement>(".ji-p-nombre") as HTMLInputElement;
  const botonSumarme = (): HTMLButtonElement => vista().querySelector<HTMLButtonElement>(".ji-p-sumarse") as HTMLButtonElement;

  it.each([
    ["es", "Las demás personas de la sala verán tu nombre en sus celulares."],
    ["en", "Everyone else in the room will see your name on their phones."],
  ] as const)("avisa quién verá el nombre antes de sumarse (%s)", (lang, texto) => {
    abrirParticipante(PARTICIPANTE, lang);
    const aviso = document.getElementById(input().getAttribute("aria-describedby") ?? "");
    expect(aviso?.textContent).toBe(texto);
    expect(aviso?.closest("[hidden]")).toBeNull();
    expect(aviso?.nextElementSibling).toBe(botonSumarme());
  });

  it("abre con el rótulo de participante y sigue la sala por /vivo, sin token", () => {
    abrirParticipante(PARTICIPANTE, "es");
    expect(vista()).toBeTruthy();
    expect(vista().textContent).toContain(T.es.jiPRotulo);
    expect(h.seguirVivo).toHaveBeenCalledWith("AbCd1234", PARTICIPANTE.clave, "http://sala.test", expect.anything());
    expect(vista().textContent).toContain(T.es.jiPEstadoEntra);
  });

  it("se anota con el nombre que puso y lo ve en la lista en vivo", async () => {
    abrirParticipante(PARTICIPANTE, "es");
    escucha().alNombre!(1, "Ana");
    input().value = "  Beto  ";
    botonSumarme().click();
    await vi.advanceTimersByTimeAsync(0);
    expect(h.anotarseEnSala).toHaveBeenCalledWith("AbCd1234", PARTICIPANTE.clave, "Beto", "http://sala.test");
    expect(vista().textContent).toContain(T.es.jiPListo);
    expect([...vista().querySelectorAll("ol li")].map((li) => li.textContent)).toEqual(["Ana", "Beto"]);
  });

  it("el teléfono ofrece el nombre guardado: el campo lo pide y nada apaga el autocompletado (issue 589)", () => {
    abrirParticipante(PARTICIPANTE, "es");
    expect(input().getAttribute("autocomplete")).toBe("name");
    expect(vista().querySelector("form")?.hasAttribute("autocomplete")).toBe(false);
  });

  it("un nombre que la pantalla quitó sale de la lista", async () => {
    abrirParticipante(PARTICIPANTE, "es");
    escucha().alNombre!(1, "Ana");
    input().value = "Beto";
    botonSumarme().click();
    await vi.advanceTimersByTimeAsync(0);
    escucha().alQuitado?.(1);
    expect([...vista().querySelectorAll("ol li")].map((li) => li.textContent)).toEqual(["Beto"]);
  });

  it("mientras la señal falla avisa que reconecta, y al volver deja de decirlo", () => {
    abrirParticipante(PARTICIPANTE, "es");
    escucha().alReconectando?.(1);
    expect(vista().textContent).toContain(T.es.jiPReconectando);
    escucha().alReconecto?.();
    expect(vista().textContent).not.toContain(T.es.jiPReconectando);
  });

  it("un nombre con enlace no se manda, y el aviso lo dice", async () => {
    abrirParticipante(PARTICIPANTE, "es");
    input().value = "mira malo.xyz";
    botonSumarme().click();
    await vi.advanceTimersByTimeAsync(0);
    expect(h.anotarseEnSala).not.toHaveBeenCalled();
    expect(vista().textContent).toContain(T.es.jiPNombreMalo);
    // De una sola letra tampoco, y el motivo es otro: le faltan letras.
    input().value = "J";
    botonSumarme().click();
    await vi.advanceTimersByTimeAsync(0);
    expect(h.anotarseEnSala).not.toHaveBeenCalled();
    expect(vista().textContent).toContain(T.es.jiPNombreCorto);
  });

  it("con el enlace de una pantalla anterior el campo corta en 40, como siempre: esa pantalla borraría lo más largo", () => {
    abrirParticipante({ id: PARTICIPANTE.id, clave: PARTICIPANTE.clave }, "es");
    expect(input().maxLength).toBe(40);
  });

  it("un nombre de 54 letras se manda entero", async () => {
    const angeles = "María de los Ángeles Fernández de Córdova y Villarroel";
    abrirParticipante(PARTICIPANTE, "es");
    expect(input().maxLength).toBeGreaterThanOrEqual(100);
    input().value = angeles;
    botonSumarme().click();
    await vi.advanceTimersByTimeAsync(0);
    expect(h.anotarseEnSala).toHaveBeenCalledWith("AbCd1234", PARTICIPANTE.clave, angeles, "http://sala.test");
  });

  it("de 61 letras no se manda: queda hasta la última palabra entera, lo dice, y el segundo toque lo manda", async () => {
    const largo = "María de los Ángeles Fernández de Córdova y Villarroel Quispe Mamani";
    abrirParticipante(PARTICIPANTE, "es");
    input().value = largo;
    botonSumarme().click();
    await vi.advanceTimersByTimeAsync(0);
    expect(h.anotarseEnSala).not.toHaveBeenCalled();
    const campo = input().value;
    expect(campo).toBe("María de los Ángeles Fernández de Córdova y Villarroel");
    expect(largo.charAt(campo.length)).toBe(" ");
    expect(vista().textContent).toContain(T.es.jiPNombreAcortado);
    expect(vista().textContent).not.toContain(T.es.jiPNombreMalo);
    botonSumarme().click();
    await vi.advanceTimersByTimeAsync(0);
    expect(h.anotarseEnSala).toHaveBeenCalledWith("AbCd1234", PARTICIPANTE.clave, campo, "http://sala.test");
  });

  it("mientras escribe, al pasar las 60 letras el tope se dice debajo del campo, y al volver deja de decirse", () => {
    abrirParticipante(PARTICIPANTE, "es");
    input().value = "a".repeat(61);
    input().dispatchEvent(new Event("input", { bubbles: true }));
    expect(vista().querySelector(".ji-p-aviso")?.textContent).toBe(T.es.jiPNombreTope);
    input().value = "a".repeat(60);
    input().dispatchEvent(new Event("input", { bubbles: true }));
    expect(vista().querySelector(".ji-p-aviso")?.textContent).toBe("");
  });

  it("con 57 emojis (pocas letras, muchos bytes) no dice 60 letras: dice que no entra", () => {
    abrirParticipante(PARTICIPANTE, "es");
    input().value = "🦙".repeat(57);
    input().dispatchEvent(new Event("input", { bubbles: true }));
    expect(vista().querySelector(".ji-p-aviso")?.textContent).toBe(T.es.jiPNombrePesado);
    expect(T.es.jiPNombrePesado).not.toContain("60");
    expect(T.en.jiPNombrePesado).toMatch(/^[\x20-\x7e]+$/);
  });

  it("una coma en el nombre pasa a ser un espacio antes de mandarlo, y así se ve en la lista", async () => {
    abrirParticipante(PARTICIPANTE, "es");
    input().value = "Quispe Mamani, Juan";
    botonSumarme().click();
    await vi.advanceTimersByTimeAsync(0);
    expect(h.anotarseEnSala).toHaveBeenCalledWith("AbCd1234", PARTICIPANTE.clave, "Quispe Mamani Juan", "http://sala.test");
    expect([...vista().querySelectorAll("ol li")].map((li) => li.textContent)).toEqual(["Quispe Mamani Juan"]);
  });

  it("si la sala lo rechaza, dice por qué", async () => {
    for (const [motivo, clave] of [["cerrada", "jiPTarde"], ["llena", "jiPErrLlena"], ["rapido", "jiPErrOtro"], ["otro", "jiPErrOtro"]] as const) {
      h.anotarseEnSala.mockResolvedValue({ ok: false, motivo });
      abrirParticipante(PARTICIPANTE, "es");
      input().value = "Ana";
      botonSumarme().click();
      await vi.advanceTimersByTimeAsync(0);
      expect(vista().textContent, motivo).toContain(T.es[clave] as string);
      document.body.innerHTML = "";
      h.seguirVivo.mockReturnValue({ parar: () => undefined });
    }
  });

  it("si el nombre ya está en la sala, lo dice para que pruebe con otro", async () => {
    h.anotarseEnSala.mockResolvedValue({ ok: false, motivo: "repetido" });
    abrirParticipante(PARTICIPANTE, "es");
    input().value = "Ana";
    botonSumarme().click();
    await vi.advanceTimersByTimeAsync(0);
    expect(vista().textContent).toContain(T.es.jiPErrRepetido);
    expect(vista().textContent).not.toContain(T.es.jiPErrOtro);
  });

  it("un corte de red avisa que reconecta sin rehacer el formulario: lo que la persona escribe queda", () => {
    abrirParticipante(PARTICIPANTE, "es");
    const antes = input();
    antes.value = "Ana";
    escucha().alReconectando?.(1);
    expect(vista().textContent).toContain(T.es.jiPReconectando);
    expect(input()).toBe(antes);
    expect(input().value).toBe("Ana");
    escucha().alReconecto?.();
    expect(vista().textContent).not.toContain(T.es.jiPReconectando);
    expect(input()).toBe(antes);
    expect(input().value).toBe("Ana");
  });

  it("el cierre de lista se anuncia, y quien no alcanzó a sumarse se queda afuera", async () => {
    abrirParticipante(PARTICIPANTE, "es");
    escucha().alCierre?.();
    expect(vista().textContent).toContain(T.es.jiPCerrada);
    input().value = "Ana";
    botonSumarme().click();
    await vi.advanceTimersByTimeAsync(0);
    expect(h.anotarseEnSala).not.toHaveBeenCalled();
    expect(vista().textContent).toContain(T.es.jiPTarde);
  });

  it("si la lista se abre otra vez lo dice, y ya se puede sumar", async () => {
    abrirParticipante(PARTICIPANTE, "es");
    escucha().alCierre?.();
    escucha().alReabre?.();
    expect(vista().textContent).toContain(T.es.jiPReabrio);
    expect(vista().textContent).not.toContain(T.es.jiPCerrada);
    input().value = "Ana";
    botonSumarme().click();
    await vi.advanceTimersByTimeAsync(0);
    expect(h.anotarseEnSala).toHaveBeenCalledTimes(1);
  });

  it("cuando comparten la ronda ve su resultado personal, con los mismos ganadores que la pantalla", async () => {
    const nombres = ["Ana", "Beto"];
    const hash = bytesToHex(listHash(nombres));
    const randomness = "ab".repeat(32);
    const sale = nombres[select(hexToBytes(randomness), hexToBytes(hash), nombres.length, 1)[0] as number] as string;
    const ronda = { r: 1, randomness, listHash: hash, k: 1 };
    abrirParticipante(PARTICIPANTE, "es");
    const e = escucha();
    e.alNombre(1, "Ana");
    input().value = "Beto";
    botonSumarme().click();
    await vi.advanceTimersByTimeAsync(0);
    e.alRonda?.(ronda);
    const esperado = sale === "Beto" ? T.es.jiPTeToco : T.es.jiPNoGano;
    const otro = sale === "Beto" ? T.es.jiPNoGano : T.es.jiPTeToco;
    expect(vista().textContent).toContain(esperado);
    expect(vista().textContent).not.toContain(otro);
    expect(vista().textContent).toContain(sale);
    expect(vista().textContent).toContain(T.es.jiPGanadores);
  });

  it("el resultado grande lleva la palabra Ejemplo a la vista", async () => {
    const ronda = { r: 1, randomness: "ab".repeat(32), listHash: bytesToHex(listHash(["Ana", "Beto"])), k: 1 };
    abrirParticipante(PARTICIPANTE, "es");
    escucha().alNombre(1, "Ana");
    input().value = "Beto";
    botonSumarme().click();
    await vi.advanceTimersByTimeAsync(0);
    escucha().alRonda?.(ronda);
    const marca = vista().querySelector<HTMLElement>(".ji-p-cuerpo .ji-p-marca");
    expect(marca?.textContent).toBe(T.es.jiPMarcaEjemplo);
    // Va justo antes del resultado grande, no al pie.
    expect(marca?.nextElementSibling?.classList.contains("ji-p-resultado")).toBe(true);
  });

  it("si la lista del celular no es la que se selló, no afirma nada", async () => {
    abrirParticipante(PARTICIPANTE, "es");
    escucha().alNombre!(1, "Ana");
    input().value = "Beto";
    botonSumarme().click();
    await vi.advanceTimersByTimeAsync(0);
    escucha().alRonda?.({ r: 1, randomness: "ab".repeat(32), listHash: "b".repeat(64), k: 1 });
    expect(vista().textContent).toContain(T.es.jiPNoSePudo);
    expect(vista().textContent).not.toContain(T.es.jiPTeToco);
  });

  it("quien se anota antes de ver a los que entraron un instante antes llega igual a la lista sellada", async () => {
    // La sala le da el 101 y el celular lo pone enseguida; Ana (1) y Beto (2) recién llegan con el sondeo siguiente.
    abrirParticipante(PARTICIPANTE, "es");
    input().value = "Dani";
    botonSumarme().click();
    await vi.advanceTimersByTimeAsync(0);
    escucha().alNombre(1, "Ana");
    escucha().alNombre(2, "Beto");
    expect([...vista().querySelectorAll("ol li")].map((li) => li.textContent)).toEqual(["Ana", "Beto", "Dani"]);
    escucha().alRonda?.({ r: 1, randomness: "ab".repeat(32), listHash: bytesToHex(listHash(["Ana", "Beto", "Dani"])), k: 1 });
    expect(vista().textContent).not.toContain(T.es.jiPNoSePudo);
    expect(vista().textContent).toContain(T.es.jiPGanadores);
  });

  it("sin haberse sumado, dice que quedó afuera y no le cuenta quién salió", async () => {
    abrirParticipante(PARTICIPANTE, "es");
    escucha().alNombre!(1, "Ana");
    escucha().alNombre!(2, "Beto");
    escucha().alCierre?.();
    escucha().alRonda?.({ r: 1, randomness: "ab".repeat(32), listHash: bytesToHex(listHash(["Ana", "Beto"])), k: 1 });
    expect(vista().textContent).toContain(T.es.jiPTarde);
    expect(vista().textContent).not.toContain(T.es.jiPGanadores);
    expect(vista().querySelector(".ji-p-cuerpo")?.textContent).toBe("");
  });

  it("quien se anotó y recarga la página sigue siendo el mismo: no se anota otra vez y se entera de cómo le fue", async () => {
    h.anotarseEnSala.mockResolvedValueOnce({ ok: true, n: 2 });
    abrirParticipante(PARTICIPANTE, "es");
    input().value = "Beto";
    botonSumarme().click();
    await vi.advanceTimersByTimeAsync(0);
    vista().remove();
    h.seguirVivo.mockClear();
    abrirParticipante(PARTICIPANTE, "es");
    escucha().alNombre(1, "Ana");
    escucha().alNombre(2, "Beto");
    expect(vista().textContent).toContain(T.es.jiPListo);
    expect(vista().querySelector(".ji-p-form")).toBeNull();
    escucha().alRonda?.({ r: 1, randomness: "ab".repeat(32), listHash: bytesToHex(listHash(["Ana", "Beto"])), k: 1 });
    expect(vista().textContent).not.toContain(T.es.jiPTarde);
    expect([T.es.jiPTeToco, T.es.jiPNoGano].some((x) => vista().textContent?.includes(String(x)))).toBe(true);
  });

  it("si mandó su nombre y no se supo si entró, no le dice que quedó afuera ni cómo le fue", () => {
    localStorage.setItem(`tk-participante:${PARTICIPANTE.id}`, "k".repeat(22));
    abrirParticipante(PARTICIPANTE, "es");
    escucha().alNombre(1, "Ana");
    escucha().alNombre(2, "Beto");
    escucha().alRonda?.({ r: 1, randomness: "ab".repeat(32), listHash: bytesToHex(listHash(["Ana", "Beto"])), k: 1 });
    expect(vista().textContent).toContain(T.es.jiPGanadores);
    for (const x of [T.es.jiPTarde, T.es.jiPTeToco, T.es.jiPNoGano]) expect(vista().textContent).not.toContain(x);
  });

  it("si la sala se cierra (o vence), avisa y deja de mirar", () => {
    const parar = vi.fn();
    h.seguirVivo.mockReturnValue({ parar });
    abrirParticipante(PARTICIPANTE, "es");
    escucha().alVencida?.();
    expect(vista().textContent).toContain(T.es.jiPFin);
    expect(parar).toHaveBeenCalled();
  });

  it("Escape cierra la vista y deja de mirar", () => {
    const parar = vi.fn();
    h.seguirVivo.mockReturnValue({ parar });
    abrirParticipante(PARTICIPANTE, "es");
    window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
    expect(vista()).toBeFalsy();
    expect(parar).toHaveBeenCalled();
  });

  it("no se abre dos veces", () => {
    abrirParticipante(PARTICIPANTE, "es");
    abrirParticipante(PARTICIPANTE, "es");
    expect(document.querySelectorAll(".participante")).toHaveLength(1);
  });
});

/* ------------------------------------------------------------ compartir en vivo */

describe("compartir el sorteo desde la vista en vivo", () => {
  const dialogo = (): HTMLDialogElement => document.querySelector("dialog") as HTMLDialogElement;

  beforeEach(() => {
    // Lo justo para abrir el diálogo en jsdom: diálogos modales, hojas del sistema y la foto en memoria.
    if (!HTMLDialogElement.prototype.showModal) {
      HTMLDialogElement.prototype.showModal = function (this: HTMLDialogElement) {
        this.open = true;
      };
      HTMLDialogElement.prototype.close = function (this: HTMLDialogElement) {
        this.open = false;
        this.dispatchEvent(new Event("close"));
      };
    }
    vi.stubGlobal("matchMedia", (q: string) => ({ matches: false, media: q, addEventListener: () => undefined, removeEventListener: () => undefined }));
    // Sin compresión en jsdom (su Blob no tiene .stream()): el comprobante viaja sin comprimir, igual de válido.
    vi.stubGlobal("CompressionStream", undefined);
    URL.createObjectURL = () => "blob:prueba";
    URL.revokeObjectURL = () => undefined;
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  /** El mensaje que sale al tocar Mandar, que la pantalla no muestra: se lee de lo que recibe la hoja de compartir. */
  const mensajeQueSeManda = async (): Promise<string> => {
    const share = vi.fn(async (_d: ShareData) => undefined);
    // Quien mira lo hace desde su celular: ahí Mandar abre la hoja del teléfono.
    vi.stubGlobal("matchMedia", (q: string) => ({ matches: q.includes("pointer: coarse"), media: q, addEventListener: () => undefined, removeEventListener: () => undefined }));
    vi.stubGlobal("navigator", Object.assign(Object.create(navigator), { canShare: () => true, share }));
    const mandar = dialogo().querySelector<HTMLButtonElement>("[data-mandar]");
    await vi.waitFor(() => expect(mandar?.disabled).toBe(false));
    mandar?.click();
    // La primera vez en un equipo, el paso que dice cuántos nombres muestra el enlace.
    if (!dialogo().querySelector<HTMLElement>(".pco-paso")?.hidden) dialogo().querySelector<HTMLButtonElement>("[data-seguir]")?.click();
    await vi.waitFor(() => expect(share).toHaveBeenCalled());
    return (share.mock.calls[0]?.[0] as ShareData).text ?? "";
  };

  /** Quién ganó, como lo dice la foto. */
  const quienesEnLaFoto = (): string => dialogo().querySelector<HTMLImageElement>("img.pco-png")?.alt ?? "";

  /** El camino de todos, hasta ver Lo que salió en la vista del espectador. */
  const hastaElFin = async (op: OpcionesDeLaVista = {}): Promise<void> => {
    abrir(datos(), op);
    await vi.advanceTimersByTimeAsync(HASTA_EL_SHOW);
    (h.jugar.mock.calls[0]?.[0] as () => void)();
    // El show corre su duración y Lo que salió espera su margen (`horaDelFinal`), como en las pruebas del final.
    await vi.advanceTimersByTimeAsync(paceSeconds("normal") * 1000 + 10_000);
  };

  it("durante el vivo, Lo que salió ofrece compartir y abre el mismo diálogo de «Compartir el sorteo»", async () => {
    await hastaElFin();
    const b = capa().querySelector<HTMLButtonElement>("[data-compartir]");
    expect(b?.textContent).toBe(T.es.cmpBtn);
    b?.click();
    await vi.waitFor(() => expect(dialogo()).toBeTruthy());
    expect(dialogo().querySelector("h2")?.textContent).toBe(T.es.cmpSorteo);
    // La pantalla completa: la acción principal y lo demás, listo, con la foto a la vista.
    const mandar = dialogo().querySelector<HTMLButtonElement>("[data-mandar]");
    await vi.waitFor(() => expect(mandar?.disabled).toBe(false));
    expect(mandar?.textContent).toBe("Mandar el enlace");
    expect(dialogo().querySelector<HTMLButtonElement>("[data-bajar]")?.disabled).toBe(false);
    expect(dialogo().querySelector<HTMLButtonElement>("[data-copiar]")?.disabled).toBe(false);
    expect(dialogo().querySelector(".pco-png")).toBeTruthy();
  });

  it("el mensaje y el comprobante son los del sorteo de la sala, no una variante nueva", async () => {
    await hastaElFin();
    capa().querySelector<HTMLButtonElement>("[data-compartir]")?.click();
    await vi.waitFor(() => expect(dialogo()).toBeTruthy());
    const txt = await mensajeQueSeManda();
    // El enlace de verificación lleva el mismo comprobante que arma la sala: la lista, la ronda, la firma y el número.
    const pieza = txt.match(/https?:\/\/\S+\/verificar\.html#\S+/)?.[0] ?? "";
    expect(pieza).not.toBe("");
    const comprobante = await decodeProof("#" + new URL(pieza).hash.slice(1));
    expect(comprobante).toMatchObject({
      names: NOMBRES,
      round: R,
      sealedAt: roundTime(R),
      prize: "Una polera",
      signature: h.firma,
      net: "testnet",
      contract: CONTRATO_PRUEBA,
      id: "42",
    });
    // Y el mensaje sale del mismo camino que comparte la sala: cada palabra igual para un mismo sorteo.
    const esperado = mensajeDeSorteo("es", {
      enlace: pieza,
      ganadores: ganadores().map((i) => NOMBRES[i] ?? ""),
      total: NOMBRES.length,
      personas: NOMBRES.length,
      premio: "Una polera",
      fecha: roundTime(R),
      red: "testnet",
    });
    expect(txt).toBe(esperado);
  });

  it("con dos premios, el mensaje invita y no nombra a nadie: quiénes ganaron lo dice la foto, que queda en este celular", async () => {
    // Un espectador de un sorteo con dos premios: la vista es la misma, con la lista de los dos. La cadena de prueba
    // graba el sorteo con sus dos ganadores, para que el celular se adelante a jugar.
    abrir(datos({ z: "Vinos del valle", w: 2 }), { leer: async () => registro({ grabado: true, n: NOMBRES, numWinners: 2, winners: ganadores(NOMBRES, 2), meta: "Vinos del valle" }) });
    await vi.advanceTimersByTimeAsync(HASTA_EL_SHOW);
    (h.jugar.mock.calls[0]?.[0] as () => void)();
    await vi.advanceTimersByTimeAsync(paceSeconds("normal") * 1000 + 10_000);
    capa().querySelector<HTMLButtonElement>("[data-compartir]")?.click();
    await vi.waitFor(() => expect(dialogo()).toBeTruthy());
    const esperados = ganadores(NOMBRES, 2).map((i) => NOMBRES[i] ?? "");
    const txt = await mensajeQueSeManda();
    for (const nombre of esperados) {
      expect(txt).not.toContain(nombre);
      expect(quienesEnLaFoto()).toContain(nombre);
    }
    expect(txt).toMatch(/^Mirá cómo salió el sorteo de prueba del .+\nhttp/);
  });

  it("al cerrar el diálogo se vuelve a la vista con su estado: Lo que salió y «otro premio? escaneá el QR nuevo»", async () => {
    await hastaElFin();
    capa().querySelector<HTMLButtonElement>("[data-compartir]")?.click();
    await vi.waitFor(() => expect(dialogo()).toBeTruthy());
    dialogo().querySelector<HTMLButtonElement>("[data-cerrar]")?.click();
    await vi.advanceTimersByTimeAsync(0);
    expect(dialogo()).toBeFalsy();
    const ganador = NOMBRES[ganadores()[0] ?? 0] ?? "";
    expect(capa().querySelector(".espectador-ganadores")?.textContent).toBe(ganador);
    expect(capa().textContent).toContain(T.es.espFinSiguiente);
    // La vista no se fue a ningún lado (sin salida) y «Ver de nuevo» sigue donde estaba.
    expect(irA).not.toHaveBeenCalled();
    capa().querySelector<HTMLButtonElement>("[data-otra-vez]")?.click();
    await vi.advanceTimersByTimeAsync(0);
    expect(h.verDeNuevo).toHaveBeenCalledTimes(1);
  });

  it("un diálogo que no es el de compartir no se traga la salida con Escape", async () => {
    await hastaElFin();
    const otro = document.createElement("dialog");
    otro.setAttribute("open", "");
    document.body.appendChild(otro);
    window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
    expect(irA).toHaveBeenCalled();
  });

  it("tocar Compartir otra vez deja un solo oyente del cierre, no uno por toque", async () => {
    await hastaElFin();
    const puestos: EventListenerOrEventListenerObject[] = [];
    const quitados: EventListenerOrEventListenerObject[] = [];
    const agregar = document.addEventListener.bind(document);
    const quitar = document.removeEventListener.bind(document);
    vi.spyOn(document, "addEventListener").mockImplementation((tipo: string, f: EventListenerOrEventListenerObject, o?: boolean | AddEventListenerOptions) => {
      if (tipo === "close") puestos.push(f);
      agregar(tipo, f, o);
    });
    vi.spyOn(document, "removeEventListener").mockImplementation((tipo: string, f: EventListenerOrEventListenerObject, o?: boolean | EventListenerOptions) => {
      if (tipo === "close") quitados.push(f);
      quitar(tipo, f, o);
    });
    const boton = capa().querySelector<HTMLButtonElement>("[data-compartir]");
    boton?.click();
    await vi.waitFor(() => expect(puestos).toHaveLength(1));
    await vi.advanceTimersByTimeAsync(0);
    boton?.click();
    await vi.waitFor(() => expect(puestos).toHaveLength(2));
    // El del primer toque se retiró antes de poner el segundo.
    expect(quitados).toContain(puestos[0]);
    vi.restoreAllMocks();
  });

  it("con el diálogo abierto, Escape lo cierra a él: no se sale de la vista en vivo", async () => {
    await hastaElFin();
    capa().querySelector<HTMLButtonElement>("[data-compartir]")?.click();
    await vi.waitFor(() => expect(dialogo()).toBeTruthy());
    window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
    // La vista sigue, con su estado: nadie llamó a salir.
    expect(capa()).toBeTruthy();
    expect(irA).not.toHaveBeenCalled();
    // Y cerrado el diálogo, Escape de la vista sigue andando como siempre.
    dialogo().querySelector<HTMLButtonElement>("[data-cerrar]")?.click();
    window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
    expect(irA).toHaveBeenCalled();
  });

  it("con Escape mantenida apretada, las repeticiones no sacan de la vista cuando el diálogo ya se cerró", async () => {
    await hastaElFin();
    capa().querySelector<HTMLButtonElement>("[data-compartir]")?.click();
    await vi.waitFor(() => expect(dialogo()).toBeTruthy());
    window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
    // El navegador cierra el diálogo con el primer Escape y las repeticiones llegan después.
    dialogo().querySelector<HTMLButtonElement>("[data-cerrar]")?.click();
    for (let i = 0; i < 5; i++) window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", repeat: true }));
    expect(irA).not.toHaveBeenCalled();
    expect(capa()).toBeTruthy();
    // Soltada y apretada de nuevo, Escape sale como siempre.
    window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
    expect(irA).toHaveBeenCalled();
  });

  it("si el archivo del diálogo no baja, lo dice con el tono del sitio y deja tocar de nuevo", async () => {
    const real = (): Promise<typeof import("./compartir")> => import("./compartir");
    const cargar = vi.fn(real).mockRejectedValueOnce(new Error("sin red"));
    await hastaElFin({ cargarCompartir: cargar });
    const boton = capa().querySelector<HTMLButtonElement>("[data-compartir]");
    boton?.click();
    await vi.advanceTimersByTimeAsync(0);
    // Sin diálogo, pero con el motivo a la vista y el botón listo para otro toque.
    expect(dialogo()).toBeFalsy();
    const aviso = capa().querySelector<HTMLElement>("[data-compartir-aviso]");
    expect(aviso?.textContent).toBe(T.es.espCompartirFallo);
    expect(aviso?.getAttribute("role")).toBe("alert");
    expect(boton?.disabled).toBe(false);
    expect(boton?.getAttribute("aria-busy")).not.toBe("true");
    // Y el segundo toque abre el diálogo y baja el aviso.
    boton?.click();
    await vi.waitFor(() => expect(dialogo()).toBeTruthy());
    expect(cargar).toHaveBeenCalledTimes(2);
    expect(capa().querySelector<HTMLElement>("[data-compartir-aviso]")?.textContent).toBe("");
  });

  it("el aviso de que no bajó el archivo también sale en inglés", async () => {
    abrirEspectador(datos(), "en", { desfase: async () => 0, irA, azar: () => 0, leer: async () => registro({ grabado: true }), cargarCompartir: () => Promise.reject(new Error("sin red")) });
    await vi.advanceTimersByTimeAsync(HASTA_EL_SHOW);
    (h.jugar.mock.calls[0]?.[0] as () => void)();
    await vi.advanceTimersByTimeAsync(paceSeconds("normal") * 1000 + 10_000);
    capa().querySelector<HTMLButtonElement>("[data-compartir]")?.click();
    await vi.advanceTimersByTimeAsync(0);
    expect(capa().querySelector("[data-compartir-aviso]")?.textContent).toBe(T.en.espCompartirFallo);
  });

  it("un segundo toque mientras se prepara no abre un segundo diálogo", async () => {
    let soltar: (m: typeof import("./compartir")) => void = () => undefined;
    const cargar = vi.fn(() => new Promise<typeof import("./compartir")>((r) => (soltar = r)));
    await hastaElFin({ cargarCompartir: cargar });
    const boton = capa().querySelector<HTMLButtonElement>("[data-compartir]");
    boton?.click();
    boton?.click();
    await vi.advanceTimersByTimeAsync(0);
    expect(cargar).toHaveBeenCalledTimes(1);
    soltar(await import("./compartir"));
    await vi.waitFor(() => expect(dialogo()).toBeTruthy());
    expect(document.querySelectorAll("dialog").length).toBe(1);
  });

  it("al cerrar el diálogo el foco vuelve al botón Compartir, el lugar exacto de donde salió", async () => {
    await hastaElFin();
    const boton = capa().querySelector<HTMLButtonElement>("[data-compartir]") as HTMLButtonElement;
    boton.focus();
    boton.click();
    await vi.waitFor(() => expect(dialogo()).toBeTruthy());
    // Dentro del diálogo el foco anda por sus botones: la vista de atrás queda quieta.
    dialogo().querySelector<HTMLButtonElement>("[data-cerrar]")?.focus();
    dialogo().querySelector<HTMLButtonElement>("[data-cerrar]")?.click();
    await vi.advanceTimersByTimeAsync(0);
    expect(dialogo()).toBeFalsy();
    expect(document.activeElement).toBe(boton);
  });

  it("desde el celular de quien mira no sale nada hacia el servicio de enlaces cortos: el enlace va completo, en el mensaje", async () => {
    await hastaElFin();
    capa().querySelector<HTMLButtonElement>("[data-compartir]")?.click();
    await vi.waitFor(() => expect(dialogo()).toBeTruthy());
    const txt = await mensajeQueSeManda();
    // Ni un pedido de enlace corto: la lista cifrada tampoco se guarda en ningún servidor por un toque de quien mira.
    expect(h.acortar).not.toHaveBeenCalled();
    expect(txt).toMatch(/https?:\/\/\S+\/verificar\.html#\S+/);
  });

  describe("a quién nombra la foto según de quién son las etiquetas, y el mensaje a nadie", () => {
    const cuentas = ["G" + "A".repeat(55), "G" + "B".repeat(55), "G" + "C".repeat(55)];
    const etiquetas: [string, string][] = [[cuentas[0]!, "Ana R."], [cuentas[1]!, "Beto S."], [cuentas[2]!, "Nora T."]];
    beforeEach(() => ponerEtiquetas(new Map()));
    afterEach(() => ponerEtiquetas(new Map()));
    const compartirYLeer = async (extra: Partial<DatosEspectador>): Promise<string> => {
      abrir(datos({ n: cuentas, e: etiquetas, ...extra }));
      await vi.advanceTimersByTimeAsync(HASTA_EL_SHOW);
      (h.jugar.mock.calls[0]?.[0] as () => void)();
      await vi.advanceTimersByTimeAsync(paceSeconds("normal") * 1000 + 10_000);
      capa().querySelector<HTMLButtonElement>("[data-compartir]")?.click();
      await vi.waitFor(() => expect(dialogo()).toBeTruthy());
      return mensajeQueSeManda();
    };

    it("en una campaña de empresa viajan las cuentas acortadas y nunca los nombres de las personas", async () => {
      const txt = await compartirYLeer({ q: 1 });
      const gana = cuentas[ganadores(cuentas)[0] ?? 0] ?? "";
      expect(txt).not.toContain(cuentaCorta(gana));
      expect(quienesEnLaFoto()).toContain(cuentaCorta(gana));
      for (const [, nombre] of etiquetas) expect(txt + quienesEnLaFoto()).not.toContain(nombre);
      // La lista del comprobante son las cuentas sellada, sin los nombres: los nombres nunca estuvieron en ella.
      const pieza = txt.match(/https?:\/\/\S+\/verificar\.html#\S+/)?.[0] ?? "";
      const comprobante = await decodeProof("#" + new URL(pieza).hash.slice(1));
      expect(comprobante.names).toEqual(cuentas);
    });

    it("en una campaña el mensaje es el de siempre", async () => {
      const txt = await compartirYLeer({ q: 1 });
      const pieza = txt.match(/https?:\/\/\S+\/verificar\.html#\S+/)?.[0] ?? "";
      const gana = cuentas[ganadores(cuentas)[0] ?? 0] ?? "";
      const esperado = mensajeDeSorteo("es", {
        enlace: pieza,
        ganadores: [cuentaCorta(gana)],
        total: 3,
        personas: 3,
        premio: "Una polera",
        fecha: roundTime(R),
        red: "testnet",
      });
      expect(txt).toBe(esperado);
    });

    it("un enlace de una sala anterior, con etiquetas y sin marca, no lleva ningún nombre: no se sabe de qué son", async () => {
      const txt = await compartirYLeer({});
      const gana = cuentas[ganadores(cuentas)[0] ?? 0] ?? "";
      expect(txt).not.toContain(cuentaCorta(gana));
      expect(quienesEnLaFoto()).toContain(cuentaCorta(gana));
      for (const [, nombre] of etiquetas) expect(txt + quienesEnLaFoto()).not.toContain(nombre);
    });

    it("con equipos de un evento sigue siendo el nombre del equipo, que la sala ya mostró a todos", async () => {
      const txt = await compartirYLeer({ q: 0 });
      const gana = cuentas[ganadores(cuentas)[0] ?? 0] ?? "";
      const nombre = etiquetas.find(([c]) => c === gana)?.[1] ?? "";
      expect(quienesEnLaFoto()).toContain(nombre);
      expect(txt).not.toContain(nombre);
    });
  });
});

describe("una lista de personas vista desde el celular", () => {
  const lineas = [1, 2, 3, 4, 5, 6].map((n) => lineaDePrueba(n));
  const gana = (): number => ganadores(lineas)[0] ?? 0;
  beforeEach(() => ponerEtiquetas(new Map()));
  afterEach(() => ponerEtiquetas(new Map()));

  /** Abre, deja pasar la espera y el show, y llega a Lo que salió. */
  const hastaElFinDe = async (d: DatosEspectador, op: OpcionesDeLaVista = {}, lang: Lang = "es"): Promise<void> => {
    abrirEspectador(d, lang, { desfase: async () => 0, irA, azar: () => 0, leer: async () => registro({ grabado: true, n: d.n }), ...op });
    await vi.advanceTimersByTimeAsync(HASTA_EL_SHOW);
    (h.jugar.mock.calls[0]?.[0] as () => void)();
    await vi.advanceTimersByTimeAsync(paceSeconds("normal") * 1000 + 10_000);
  };

  /** Lo que el diálogo de compartir recibe como ganadores, sin abrir el diálogo. */
  const ganadoresQueSeComparten = async (d: DatosEspectador): Promise<string[]> => {
    const abrirSorteo = vi.fn();
    await hastaElFinDe(d, { cargarCompartir: async () => ({ abrirSorteo }) as unknown as typeof import("./compartir") });
    capa().querySelector<HTMLButtonElement>("[data-compartir]")?.click();
    await vi.waitFor(() => expect(abrirSorteo).toHaveBeenCalled());
    return (abrirSorteo.mock.calls[0]?.[0] as { ganadores: string[] }).ganadores;
  };

  it("sin nombres, la cinta de la espera dice el lugar de cada persona y nunca la línea", () => {
    abrir(datos({ n: lineas }));
    const cinta = capa().querySelector(".espera-nombres")?.textContent ?? "";
    expect(cinta).toContain("Lugar");
    expect(cinta).not.toContain("p1:");
  });

  it("sin nombres, al final dice el lugar de quien ganó en la lista y nunca un trozo de la línea", async () => {
    await hastaElFinDe(datos({ n: lineas }));
    const final = capa().querySelector(".espectador-ganadores")?.textContent ?? "";
    expect(final).toBe(`Lugar ${gana() + 1} de la lista`);
    expect(final).not.toContain("p1:");
    expect(final).not.toContain(lineas[gana()]!.slice(0, 6));
  });

  it("con el nombre en el enlace, al final va el nombre, sin paréntesis", async () => {
    await hastaElFinDe(datos({ n: lineas, e: [[lineas[gana()]!, "Ana R."]], q: 1 }));
    expect(capa().querySelector(".espectador-ganadores")?.textContent).toBe("Ana R.");
  });

  it("en inglés dice Spot n on the list", async () => {
    await hastaElFinDe(datos({ n: lineas }), {}, "en");
    expect(capa().querySelector(".espectador-ganadores")?.textContent).toBe(`Spot ${gana() + 1} on the list`);
  });

  it("al compartir, sin nombres sale el lugar en la lista y no un trozo de la línea", async () => {
    const g = await ganadoresQueSeComparten(datos({ n: lineas }));
    expect(g).toEqual([`Lugar ${gana() + 1} de la lista`]);
  });

  it("al compartir, en una campaña el nombre no sale del celular: sale el lugar", async () => {
    const g = await ganadoresQueSeComparten(datos({ n: lineas, e: [[lineas[gana()]!, "Ana R."]], q: 1 }));
    expect(g).toEqual([`Lugar ${gana() + 1} de la lista`]);
  });

  it("al compartir, con una lista de cuentas sigue la cuenta acortada como siempre", async () => {
    const cuentas = ["G" + "A".repeat(55), "G" + "B".repeat(55), "G" + "C".repeat(55)];
    const g = await ganadoresQueSeComparten(datos({ n: cuentas, e: [[cuentas[0]!, "Ana R."]], q: 1 }));
    expect(g).toEqual([cuentaCorta(cuentas[ganadores(cuentas)[0] ?? 0] ?? "")]);
  });
});
