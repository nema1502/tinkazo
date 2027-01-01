// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * El celular de quien mira, a la par de la sala (`espectador.ts`, el enlace con `h: 1`): abre su tarjeta a su hora, trae
 * el número con el pedido que espera su nacimiento y juega a la hora que da esa llegada, 1,2 s después que la sala. Su
 * final queda retenido hasta ver lo grabado con los mismos ganadores; si no coincide, cierra el show sin soltarlo. Relee
 * su enlace por si la sala cambió el juego. Quien llega tarde se pone al día; sin show, Lo que salió espera lo grabado y
 * el final del juego. Sin red: el número, la cadena, el enlace y el reloj son de mentira.
 */

const h = vi.hoisted(() => ({
  firma: "01".repeat(48),
  fetchRound: vi.fn((..._a: unknown[]): any => undefined),
  verifyRoundAsync: vi.fn(async (..._a: unknown[]) => true),
  showALaPar: vi.fn((..._a: unknown[]): any => undefined),
  showDelEspectador: vi.fn((..._a: unknown[]): any => undefined),
  jugar: vi.fn((..._a: unknown[]): any => undefined),
  cancelar: vi.fn(),
  actualizar: vi.fn(),
  soltar: vi.fn(),
  virtual: null as number | null,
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
  verDeNuevo: () => undefined,
  showALaPar: (...a: unknown[]) => h.showALaPar(...a),
  showDelEspectador: (...a: unknown[]) => h.showDelEspectador(...a),
}));
vi.mock("../games/en-hora", async (orig) => ({
  ...(await orig<typeof import("../games/en-hora")>()),
  soltarElFinal: () => h.soltar(),
}));
vi.mock("../reloj-de-la-ronda", async (orig) => ({
  ...(await orig<typeof import("../reloj-de-la-ronda")>()),
  anclaVirtual: () => h.virtual,
}));
vi.mock("./espectador-reloj", () => ({ desfaseDelReloj: async () => 0 }));
// El celular de la prueba tiene WebGL: dibuja el motor nuevo (sin él gira una vez el anterior).
vi.mock("../games/webgl", () => ({ hasWebGL: () => true }));

import { bytesToHex, hexToBytes, randomnessOf, roundTime } from "../protocol/quicknet";
import { listHash } from "../protocol/canonical";
import { select } from "../protocol/select";
import { anotarQueVi } from "../lo-que-vi";
import { app, hayCadenaEnElShow, paceSeconds } from "../state";
import { t } from "../i18n";
import { ponerEtiquetas } from "../equipos/etiquetas";
import type { Registro } from "../protocol/verificacion";
import { abrirEspectador, enlaceEspectador, MIRAR_LA_SALA_HASTA_MS, MIRAR_LA_SALA_TOTAL_MS, type DatosEspectador, type OpcionesDeLaVista } from "./espectador";
import { LARGA_IGUAL_TRAS_MS, horaDeLaTarjeta, juegoDelCelular, segundosDelJuego } from "./espectador-regla";
import { juegoTrasLaLlegada } from "../arranque-del-show";

const NOMBRES = ["Ana", "Beto", "Cami", "Dani", "Eva", "Fito"];
const CONTRATO_PRUEBA = "CDNWNY26VWXM7ISXJD2OFWDUAPIOAJTR5TMAXFFHWWUHZWGCEWDKYV3A";
const R = 1_000_000;
const NACE = roundTime(R) * 1000;
const datos = (extra: Partial<DatosEspectador> = {}): DatosEspectador => ({ r: R, g: "race", p: "normal", w: 1, z: "Una polera", n: [...NOMBRES], net: "testnet", k: CONTRATO_PRUEBA, i: "42", h: 1, ...extra });
const semilla = (): string => bytesToHex(randomnessOf(h.firma));
const ganadores = (): number[] => select(hexToBytes(semilla()), listHash(NOMBRES), NOMBRES.length, 1);

function registro(o: { grabado?: boolean; winners?: number[]; numWinners?: number; meta?: string } = {}): Registro {
  return {
    wasm: "w",
    siguiente: 100,
    sello: {
      id: "42",
      organizer: "GAAA",
      listHash: bytesToHex(listHash(NOMBRES)),
      count: NOMBRES.length,
      numWinners: o.numWinners ?? 1,
      round: R,
      sealedAt: 1,
      meta: o.meta ?? "Una polera",
      drawn: !!o.grabado,
    },
    resultado: o.grabado ? { raffleId: "42", round: R, signature: h.firma, randomness: semilla(), winners: o.winners ?? ganadores(), drawnAt: 2 } : null,
  };
}

/** La cadena de mentira: sellado hasta `grabadoDesde` (ms del reloj), grabado después, con `winners` si se pide otros. */
const cadena = (grabadoDesde: number, winners?: number[]) => async (): Promise<Registro> => registro(Date.now() >= grabadoDesde ? { grabado: true, ...(winners ? { winners } : {}) } : {});

/** La llegada del número, en el reloj monótono de prueba: la hora de verdad de la ronda más un poco. */
const anclaA = (masMs = 100): OpcionesDeLaVista["ancla"] => async () => {
  const falta = NACE + masMs - Date.now();
  if (falta > 0) await new Promise((r) => setTimeout(r, falta));
  return { llegada: performance.now(), retenido: true, idaYVuelta: 80, firma: h.firma };
};

let resultado: Promise<{ terminaEn: number } | undefined> | null = null;
let conTarjeta: boolean | undefined;
let jugado: { horario: { inicio: number; retener?: boolean; alcanzar?: boolean }; avisos: Record<string, (...a: unknown[]) => void> } | null = null;
let alTerminar: ((conShow: boolean) => void) | null = null;

const abrir = (d: DatosEspectador, op: OpcionesDeLaVista = {}): boolean =>
  abrirEspectador(d, "es", { medir: async () => undefined, irA: () => undefined, azar: () => 0, leer: cadena(NACE + 14_000), ancla: anclaA(), ref: null, ...op });

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "setInterval", "clearInterval", "Date", "performance"] });
  vi.setSystemTime(NACE - 30_000);
  localStorage.clear();
  for (const f of [h.fetchRound, h.showALaPar, h.showDelEspectador, h.jugar, h.cancelar, h.actualizar, h.soltar]) f.mockReset();
  h.verifyRoundAsync.mockReset().mockResolvedValue(true);
  h.fetchRound.mockResolvedValue({ round: R, signature: h.firma });
  h.virtual = null;
  resultado = null;
  conTarjeta = undefined;
  jugado = null;
  alTerminar = null;
  h.showALaPar.mockImplementation((...args: unknown[]) => {
    const o = args[0] as { resultado: Promise<{ terminaEn: number } | undefined>; conTarjeta?: boolean };
    resultado = o.resultado;
    conTarjeta = o.conTarjeta;
    return {
      actualizar: h.actualizar,
      cancelar: h.cancelar,
      jugar: (conHora: typeof jugado, fin: (conShow: boolean) => void) => {
        jugado = conHora;
        alTerminar = fin;
        h.jugar(conHora);
      },
    };
  });
  document.body.innerHTML = `<div id="stadium" style="display:none"><button id="st-skip"></button></div>`;
  app.frozen = null;
  app.drawn = null;
  app.game = "race";
});

afterEach(() => {
  vi.useRealTimers();
  document.body.innerHTML = "";
});

const capa = (): HTMLElement => document.querySelector(".espectador") as HTMLElement;
const telon = (): HTMLElement | null => document.querySelector(".espectador-telon");

describe("el celular a la par de la sala", () => {
  it("no deja que la pantalla se apague mientras espera, y la suelta al salir", async () => {
    const { despiertaPedida } = await import("./despierta");
    abrir(datos());
    expect(despiertaPedida()).toBe(true);
    dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
    expect(despiertaPedida()).toBe(false);
  });

  it("abre su tarjeta a su hora, 1,2 s después que la de la sala, y no antes", async () => {
    abrir(datos());
    const tarjeta = horaDeLaTarjeta(R, true) * 1000;
    expect(Math.abs(tarjeta - (NACE - 2_000 + 1_200))).toBeLessThan(1);
    await vi.advanceTimersByTimeAsync(tarjeta - Date.now() - 300);
    expect(h.showALaPar).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(600);
    expect(h.showALaPar).toHaveBeenCalledTimes(1);
  });

  it("su juego va a la hora que da la llegada de su número: 5,6 s después, con el final retenido y poniéndose al día", async () => {
    abrir(datos());
    await vi.advanceTimersByTimeAsync(NACE + 500 - Date.now());
    const llegada = performance.now() - 400;
    expect(await resultado).toEqual({ terminaEn: llegada + 5_600 });
    expect(juegoTrasLaLlegada(true, true)).toBe(5.6);
    expect(jugado?.horario).toEqual({ inicio: llegada + 5_600, retener: true, alcanzar: true, dura: segundosDelJuego(paceSeconds("normal"), true) });
    // El número es el del ancla: no se pidió otra vez. Los ganadores, calculados con el protocolo.
    expect(h.fetchRound).not.toHaveBeenCalled();
    expect(app.drawn?.winners).toEqual(ganadores());
  });

  it("retiene el final hasta ver lo grabado con los mismos ganadores, y entonces lo suelta", async () => {
    abrir(datos(), { leer: cadena(NACE + 15_000) });
    await vi.advanceTimersByTimeAsync(NACE + 14_000 - Date.now());
    expect(h.soltar).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(6_000);
    expect(h.soltar).toHaveBeenCalledTimes(1);
  });

  it("si la cadena no contesta, no suelta el final aunque pase el tope: lo dice y sigue mirando hasta verlo grabado", async () => {
    // La sala cerró la espera y todavía no lanzó, o lanza mucho después, y el RPC no le contesta a este celular. Soltar el
    // final ahí sería coronar con una sala que todavía no mostró nada.
    let contesta = false;
    abrir(datos(), {
      leer: async () => {
        if (!contesta) throw new Error("rpc caído");
        return registro({ grabado: true });
      },
    });
    await vi.advanceTimersByTimeAsync(NACE + 20_000 - Date.now());
    jugado?.avisos.alRetener?.();
    await vi.advanceTimersByTimeAsync(LARGA_IGUAL_TRAS_MS + 60_000);
    expect(h.soltar).not.toHaveBeenCalled();
    expect(telon()?.textContent).toContain(t("espSinConfirmar"));
    contesta = true;
    await vi.advanceTimersByTimeAsync(12_000);
    expect(h.soltar).toHaveBeenCalledTimes(1);
  });

  it("si lo grabado no coincide, cierra el show sin soltar su final y lo dice", async () => {
    const otros = [(ganadores()[0] ?? 0) === 0 ? 1 : 0];
    abrir(datos(), { leer: cadena(NACE + 10_000, otros) });
    await vi.advanceTimersByTimeAsync(20_000 + 30_000);
    expect(h.cancelar).toHaveBeenCalled();
    expect(h.soltar).not.toHaveBeenCalled();
    expect(capa().textContent).toContain(t("espNoCoincide"));
    // Lo que diga el estadio al cerrarse ya no es de este intento: no sale Lo que salió.
    alTerminar?.(true);
    expect(capa().querySelector(".espectador-ganadores")).toBeNull();
  });

  it("mientras retiene, tapa el estadio con la línea de espera; al soltar, la saca", async () => {
    abrir(datos(), { leer: cadena(NACE + 60_000) });
    await vi.advanceTimersByTimeAsync(NACE + 2_000 - Date.now());
    jugado?.avisos.alRetener?.();
    expect(telon()?.textContent).toContain(t("espEsperaLaSala"));
    jugado?.avisos.alSoltar?.();
    expect(telon()).toBeNull();
    // Ponerse al día también lo tapa, para que no se vean los segundos que se saltan.
    jugado?.avisos.alPonerseAlDia?.(true);
    expect(telon()?.textContent).toContain(t("espPonerAlDia"));
    jugado?.avisos.alPonerseAlDia?.(false);
    expect(telon()).toBeNull();
  });

  // Lo sellado dice tres premios, como el enlace.
  const leerTres = async (): Promise<Registro> => {
    const r = registro();
    return { ...r, sello: { ...(r.sello as NonNullable<Registro["sello"]>), numWinners: 3 } };
  };

  it("con la ruleta y tres premios de una campaña (el enlace con c), promete lo que duran los tres tinkazos", async () => {
    // La sala muestra todos los premios en un solo show y la ruleta lleva una flecha por cada uno: el
    // celular también. Su promesa es la que usa para esperar lo grabado y para Lo que salió (`paceSeconds`).
    abrir(datos({ g: "wheel", w: 3, c: 1 }), { leer: leerTres });
    await vi.advanceTimersByTimeAsync(NACE + 1_000 - Date.now());
    expect(app.game).toBe("wheel");
    expect(app.drawn?.winners).toHaveLength(3);
    expect(hayCadenaEnElShow()).toBe(true);
    expect(paceSeconds("normal")).toBe(43);
  });

  it("todos en un juego (#809): la tarjeta y Ver de nuevo son los de la sala, y los de una campaña quedan como estaban", async () => {
    abrir(datos({ w: 3, c: 1, u: 1 }), { leer: leerTres });
    await vi.advanceTimersByTimeAsync(NACE + 1_000 - Date.now());
    expect(h.showALaPar).toHaveBeenCalledWith(expect.objectContaining({ premios: 3, deAUno: false, todos: true }));
    expect(app.frozen?.enUnJuego).toBe(true);
  });

  it("también si llega con el número ya nacido (#809)", async () => {
    vi.setSystemTime(NACE + 1_000);
    abrir(datos({ w: 3, c: 1, u: 1 }), { leer: leerTres });
    await vi.advanceTimersByTimeAsync(1_000);
    expect(h.showALaPar).toHaveBeenCalledTimes(1);
    expect(h.showALaPar).toHaveBeenCalledWith(expect.objectContaining({ todos: true }));
  });

  it("una campaña con sus premios en un show no dice que se eligieron juntos: su tarjeta es la de la sala (#809)", async () => {
    abrir(datos({ w: 3, c: 1 }), { leer: leerTres });
    await vi.advanceTimersByTimeAsync(NACE + 1_000 - Date.now());
    expect(h.showALaPar).toHaveBeenCalledTimes(1);
    expect((h.showALaPar.mock.calls[0]?.[0] as { todos?: boolean }).todos).toBeUndefined();
    expect(app.frozen?.enUnJuego).toBeUndefined();
  });

  it("con la ruleta y tres premios del sorteo de a uno (el enlace sin c), un giro como la sala en cada show", async () => {
    // La sala gira una vez y muestra los demás con Siguiente premio: el celular gira una vez, como antes del issue 424,
    // y su promesa es la de un show.
    abrir(datos({ g: "wheel", w: 3 }), { leer: leerTres });
    await vi.advanceTimersByTimeAsync(NACE + 1_000 - Date.now());
    expect(app.drawn?.winners).toHaveLength(3);
    expect(hayCadenaEnElShow()).toBe(false);
    expect(paceSeconds("normal")).toBe(41);
  });

  it("con la ruleta y un premio, 41 s en Normal, como siempre", async () => {
    abrir(datos({ g: "wheel", w: 1 }));
    await vi.advanceTimersByTimeAsync(NACE + 1_000 - Date.now());
    expect(app.drawn?.winners).toHaveLength(1);
    expect(paceSeconds("normal")).toBe(41);
  });

  it("al terminar su show, Lo que salió, con los ganadores calculados", async () => {
    abrir(datos());
    await vi.advanceTimersByTimeAsync(NACE + 20_000 - Date.now());
    alTerminar?.(true);
    expect(capa().querySelectorAll(".espectador-ganadores li")).toHaveLength(1);
    expect(capa().querySelector(".espectador-ganadores")?.textContent).toContain(NOMBRES[ganadores()[0] ?? 0]);
  });
});

describe("sin show en el celular (menos movimiento, sin el motor nuevo)", () => {
  it("Lo que salió espera lo grabado y el final del juego, y mientras tanto dice que se mire la sala", async () => {
    abrir(datos(), { leer: cadena(NACE + 15_000) });
    await vi.advanceTimersByTimeAsync(NACE + 1_000 - Date.now());
    const inicio = jugado?.horario.inicio ?? 0;
    alTerminar?.(false);
    expect(capa().textContent).toContain(t("espMiraLaSala"));
    const fin = inicio + segundosDelJuego(paceSeconds("normal"), true) * 1000 + 1_000;
    await vi.advanceTimersByTimeAsync(fin - performance.now() - 200);
    expect(capa().querySelector(".espectador-ganadores")).toBeNull();
    await vi.advanceTimersByTimeAsync(400);
    // No aparece de golpe: antes cuenta tres (#955).
    expect([capa().querySelector(".espectador-ganadores"), capa().querySelector(".jv-tres")?.textContent]).toEqual([null, "3"]);
    await vi.advanceTimersByTimeAsync(3_000);
    expect(capa().querySelector(".espectador-ganadores")).not.toBeNull();
  });

  it("quien escanea con todo terminado, si acá el show no sale, no espera otra vez lo que dura: cuenta tres y lo ve (#955)", async () => {
    vi.setSystemTime(NACE + 10 * 60_000);
    h.virtual = performance.now() - 10 * 60_000;
    abrir(datos());
    await vi.advanceTimersByTimeAsync(3_000);
    alTerminar?.(false);
    await vi.advanceTimersByTimeAsync(4_000);
    expect(capa().querySelector(".espectador-ganadores")).not.toBeNull();
  });

  it("con la sala tardía, lo grabado llega después del final programado y manda", async () => {
    abrir(datos(), { leer: cadena(NACE + 90_000) });
    await vi.advanceTimersByTimeAsync(NACE + 1_000 - Date.now());
    alTerminar?.(false);
    await vi.advanceTimersByTimeAsync(80_000);
    expect(capa().querySelector(".espectador-ganadores")).toBeNull();
    await vi.advanceTimersByTimeAsync(20_000);
    expect(capa().querySelector(".espectador-ganadores")).not.toBeNull();
  });
});

describe("quien recarga después de haberlo visto (#955)", () => {
  it("ve lo que salió en el acto, aunque la sala todavía no lo haya guardado y la cadena no conteste, y se puede ir", async () => {
    anotarQueVi(datos(), [0]);
    vi.setSystemTime(NACE + 90_000);
    let contesta = false;
    const irA = vi.fn();
    abrir(datos(), { irA, leer: async () => (contesta ? registro({ grabado: true }) : Promise.reject(new Error("rpc caído"))) });
    await vi.advanceTimersByTimeAsync(3_000);
    expect(h.jugar).not.toHaveBeenCalled();
    expect(capa().querySelector(".espectador-ganadores")?.textContent).toContain(NOMBRES[ganadores()[0] ?? 0]);
    expect(capa().querySelector("[data-otra-vez]")).not.toBeNull();
    // El comprobante, cuando lo ve guardado.
    expect(capa().querySelector("[data-compartir]")).toBeNull();
    contesta = true;
    await vi.advanceTimersByTimeAsync(20_000);
    expect(capa().querySelector("[data-compartir]")).not.toBeNull();
    dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
    expect(irA).toHaveBeenCalledTimes(1);
  });

  it("si lo grabado es otra cosa, lo que había se saca de la vista y se dice", async () => {
    anotarQueVi(datos(), [0]);
    vi.setSystemTime(NACE + 90_000);
    abrir(datos(), { leer: cadena(NACE + 10_000, [(ganadores()[0] ?? 0) === 0 ? 1 : 0]) });
    await vi.advanceTimersByTimeAsync(10_000);
    expect(capa().textContent).toContain(t("espNoCoincide"));
    expect(capa().querySelector(".espectador-ganadores")).toBeNull();
  });
});

describe("el juego que la sala cambió con el QR a la vista", () => {
  const ref = { id: "AbCd1234", clave: "k".repeat(22), n: 1 };
  const ruta = (d: DatosEspectador): string => new URL(enlaceEspectador(d, "https://tinkazo.app")).pathname + new URL(enlaceEspectador(d, "https://tinkazo.app")).hash;

  it("relee su enlace antes de la tarjeta y juega el juego nuevo", async () => {
    const releer = vi.fn(async () => ({ ruta: ruta(datos({ g: "sapo" })), n: 2, version: '"2"', cambia: true }));
    abrir(datos(), { ref, releer });
    await vi.advanceTimersByTimeAsync(NACE - 11_000 - Date.now());
    expect(releer).toHaveBeenCalledTimes(1);
    expect(app.game).toBe("sapo");
    await vi.advanceTimersByTimeAsync(NACE + 1_000 - Date.now());
    expect(releer).toHaveBeenCalledTimes(2);
    expect(h.showALaPar).toHaveBeenCalledTimes(1);
  });

  it("si el contenido nuevo es de otro sorteo (otra lista), lo ignora", async () => {
    const releer = vi.fn(async () => ({ ruta: ruta(datos({ g: "sapo", n: [...NOMBRES, "Gaby"] })), n: 2, version: '"2"', cambia: true }));
    abrir(datos(), { ref, releer });
    await vi.advanceTimersByTimeAsync(NACE - 1_000 - Date.now());
    expect(app.game).toBe("race");
  });

  it("nunca vuelve a un contenido más viejo que el que tiene", async () => {
    const releer = vi.fn(async () => ({ ruta: ruta(datos({ g: "sapo" })), n: 0, version: '"1"', cambia: true }));
    abrir(datos(), { ref: { ...ref, n: 3 }, releer });
    await vi.advanceTimersByTimeAsync(NACE - 1_000 - Date.now());
    expect(app.game).toBe("race");
  });

  it("si la lectura vuelve con la tarjeta ya abierta, la tarjeta pasa a anunciar el juego nuevo", async () => {
    // La segunda lectura sale 1,1 s antes del número y tarda: vuelve con la tarjeta del celular ya abierta.
    const releer = vi.fn(async () => {
      await new Promise((r) => setTimeout(r, 800));
      return { ruta: ruta(datos({ g: "trompo" })), n: 2, version: '"2"', cambia: true };
    });
    vi.setSystemTime(NACE - 2_000);
    abrir(datos(), { ref, releer, azar: () => 0.99 });
    // La tarjeta abre a los 1,2 s (0,8 s antes del número); la lectura salió a los 0,9 s y vuelve a los 1,7 s.
    await vi.advanceTimersByTimeAsync(1_300);
    expect(h.showALaPar).toHaveBeenCalled();
    expect(app.game).toBe("race");
    await vi.advanceTimersByTimeAsync(600);
    expect(app.game).toBe("trompo");
    expect(h.actualizar).toHaveBeenCalled();
  });

  it("si el enlace releído trae nombres de personas, lo que se comparte desde este celular no los lleva", async () => {
    const gana = NOMBRES[ganadores()[0] ?? 0] ?? "";
    // El enlace de la sala no traía etiquetas; el releído las trae, marcadas como de personas.
    const nuevo = datos({ g: "sapo", e: [[gana, "Nombre Privado"]], q: 1 });
    const releer = vi.fn(async () => ({ ruta: ruta(nuevo), n: 2, version: '"2"', cambia: true }));
    const abrirSorteo = vi.fn();
    abrir(datos(), { ref, releer, cargarCompartir: async () => ({ abrirSorteo }) as unknown as typeof import("./compartir") });
    await vi.advanceTimersByTimeAsync(NACE + 20_000 - Date.now());
    expect(app.game).toBe("sapo");
    alTerminar?.(true);
    capa().querySelector<HTMLButtonElement>("[data-compartir]")?.click();
    await vi.waitFor(() => expect(abrirSorteo).toHaveBeenCalled());
    const compartido = (abrirSorteo.mock.calls[0]?.[0] as { ganadores: string[] }).ganadores.join("|");
    expect(compartido).not.toContain("Nombre Privado");
    ponerEtiquetas(new Map());
  });
});

describe("quien llega tarde", () => {
  it("con el show empezado: sin tarjeta, con la hora de su ancla virtual, y se pone al día", async () => {
    vi.setSystemTime(NACE + 20_000);
    // El piso de la medida del reloj: la ronda nació hace 20 s.
    h.virtual = performance.now() - 20_000 + 100;
    abrir(datos(), { ancla: async () => ({ llegada: performance.now(), retenido: false, idaYVuelta: 80, firma: h.firma }) });
    await vi.advanceTimersByTimeAsync(300);
    expect(conTarjeta).toBe(false);
    expect(jugado?.horario.inicio).toBeCloseTo((h.virtual ?? 0) + 5_600, 3);
    expect(jugado?.horario.alcanzar).toBe(true);
    expect(juegoDelCelular(h.virtual ?? 0, true)).toBe(jugado?.horario.inicio);
  });
});

describe("una sala con el sitio de antes (el enlace sin h)", () => {
  it("sigue el camino de antes: espera lo grabado", async () => {
    h.showDelEspectador.mockImplementation(() => ({ jugar: h.jugar, cancelar: h.cancelar }));
    const { h: _sinH, ...antes } = datos();
    abrir(antes);
    await vi.advanceTimersByTimeAsync(31_000);
    expect(h.showALaPar).not.toHaveBeenCalled();
    expect(h.showDelEspectador).toHaveBeenCalled();
  });
});

describe("la sala que guarda con el toque de quien organiza, después del anuncio (issue 573)", () => {
  // Con la billetera propia, la sala graba recién cuando quien organiza cierra el resultado en grande y toca Guardar el
  // sorteo. Al coronar, marca su enlace (`corona-de-la-sala.ts`): el celular que retiene su final lo suelta con eso.
  const ref = { id: "AbCd1234", clave: "k".repeat(22), n: 1 };
  const ruta = (d: DatosEspectador): string => new URL(enlaceEspectador(d, "https://tinkazo.app")).pathname + new URL(enlaceEspectador(d, "https://tinkazo.app")).hash;
  const CORONA = NACE + 60_000;
  /** El enlace de la sala: con la marca desde que coronó. */
  const releerSala = () =>
    vi.fn(async () => {
      const corono = Date.now() >= CORONA;
      return { ruta: ruta(datos(corono ? { f: 1 } : {})), n: corono ? 2 : 1, version: corono ? '"2"' : '"1"', cambia: true };
    });

  it("retiene su final hasta que la sala marca su enlace, ahí lo suelta sin esperar lo grabado, y Compartir sale al verlo grabado", async () => {
    let grabado = false;
    abrir(datos(), { ref, releer: releerSala(), leer: async () => registro({ grabado }) });
    await vi.advanceTimersByTimeAsync(NACE + 20_000 - Date.now());
    jugado?.avisos.alRetener?.();
    await vi.advanceTimersByTimeAsync(CORONA - Date.now() - 500);
    expect(h.soltar).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(8_000);
    expect(h.soltar).toHaveBeenCalledTimes(1);
    alTerminar?.(true);
    expect(capa().querySelector(".espectador-ganadores")?.textContent).toContain(NOMBRES[ganadores()[0] ?? 0]);
    // Al público no se le dice que falta guardarlo, y Compartir, que lleva el comprobante, espera a verlo grabado.
    expect(capa().querySelector("[data-falta-guardar]")).toBeNull();
    expect(capa().textContent).not.toMatch(/guarde|save it/);
    expect(capa().querySelector("[data-compartir]")).toBeNull();
    expect(capa().querySelector("[data-otra-vez]")).not.toBeNull();
    await vi.advanceTimersByTimeAsync(60_000);
    expect(capa().querySelector("[data-compartir]")).toBeNull();
    grabado = true;
    await vi.advanceTimersByTimeAsync(15_000);
    expect(capa().querySelector("[data-compartir]")).not.toBeNull();
    expect(capa().querySelectorAll("[data-compartir]")).toHaveLength(1);
  });

  it("soltado con la marca, sigue mirando la cadena quince minutos como mucho y después deja de leerla", async () => {
    // Si quien organiza nunca toca Guardar el sorteo, cada celular de la sala no puede seguir leyendo la cadena sin tope.
    const leer = vi.fn(async () => registro());
    abrir(datos(), { ref, releer: releerSala(), leer });
    await vi.advanceTimersByTimeAsync(NACE + 20_000 - Date.now());
    jugado?.avisos.alRetener?.();
    await vi.advanceTimersByTimeAsync(CORONA - Date.now() + 8_000);
    expect(h.soltar).toHaveBeenCalledTimes(1);
    const alSoltar = leer.mock.calls.length;
    await vi.advanceTimersByTimeAsync(5 * 60_000);
    expect(leer.mock.calls.length).toBeGreaterThan(alSoltar);
    await vi.advanceTimersByTimeAsync(11 * 60_000);
    const alTope = leer.mock.calls.length;
    await vi.advanceTimersByTimeAsync(30 * 60_000);
    expect(leer.mock.calls.length).toBe(alTope);
    // Lo que salió sigue a la vista, sin Compartir: nunca lo vio grabado.
    alTerminar?.(true);
    expect(capa().querySelector(".espectador-ganadores")).not.toBeNull();
    expect(capa().querySelector("[data-compartir]")).toBeNull();
  });

  it("si lo grabado después no es lo que calculó, lo que salió no queda a la vista", async () => {
    let grabado = false;
    const otros = [(ganadores()[0] ?? 0) === 0 ? 1 : 0];
    abrir(datos(), { ref, releer: releerSala(), leer: async () => registro(grabado ? { grabado, winners: otros } : {}) });
    await vi.advanceTimersByTimeAsync(NACE + 20_000 - Date.now());
    jugado?.avisos.alRetener?.();
    await vi.advanceTimersByTimeAsync(CORONA - Date.now() + 7_500);
    expect(h.soltar).toHaveBeenCalledTimes(1);
    alTerminar?.(true);
    expect(capa().querySelector(".espectador-ganadores")).not.toBeNull();
    grabado = true;
    await vi.advanceTimersByTimeAsync(15_000);
    expect(capa().querySelector(".espectador-ganadores")).toBeNull();
    expect(capa().textContent).toContain(t("espNoCoincide"));
  });

  describe("el celular que retiene antes de la corona, en todo tipo de sorteo (issue 692)", () => {
    // Antes de la primera corona la sala no reescribe su enlace en ningún sorteo: la corona escribe la marca (y con los
    // premios de a uno, los lugares junto con ella). Lo único que puede cambiar en ese tramo es el contador, si quien
    // organiza cambia el juego en la espera. Así que el celular no deja de leer a los quince minutos: lee más despacio y
    // corta en el tope de dos horas. Con la pestaña escondida no lee nada, y al volver lee en el acto.
    const TURNOS = "Turnos de limpieza";
    const tipos: { nombre: string; d: (extra?: Partial<DatosEspectador>) => DatosEspectador; reg: () => Registro }[] = [
      { nombre: "un solo ganador", d: (x = {}) => datos(x), reg: () => registro() },
      { nombre: "una campaña de tres premios", d: (x = {}) => datos({ w: 3, c: 1, ...x }), reg: () => registro({ numWinners: 3 }) },
      { nombre: "tres premios de a uno", d: (x = {}) => datos({ w: 3, l: 1, ...x }), reg: () => registro({ numWinners: 3 }) },
      {
        nombre: "un orden de turnos",
        d: (x = {}) => datos({ w: NOMBRES.length, z: TURNOS, ...x }),
        reg: () => registro({ numWinners: NOMBRES.length, meta: TURNOS }),
      },
    ];
    /** El enlace de la sala: contesta siempre lo mismo, con el contador fijo, hasta `marca` (ms del reloj), y desde ahí marcado. */
    const enlaceQueMarca = (d: (extra?: Partial<DatosEspectador>) => DatosEspectador, marca = Number.POSITIVE_INFINITY) =>
      vi.fn(async () => {
        const marco = Date.now() >= marca;
        return { ruta: ruta(d(marco ? { f: 1 } : {})), n: marco ? 2 : 1, version: marco ? '"2"' : '"1"', cambia: true };
      });
    const HORA = 60 * 60_000;
    let visibilidad: DocumentVisibilityState = "visible";
    beforeEach(() => {
      visibilidad = "visible";
      Object.defineProperty(document, "visibilityState", { configurable: true, get: () => visibilidad });
    });
    afterEach(() => {
      Reflect.deleteProperty(document, "visibilityState");
    });
    const cambiarLaVista = (estado: DocumentVisibilityState): void => {
      visibilidad = estado;
      document.dispatchEvent(new Event("visibilitychange"));
    };

    it.each(tipos)("con $nombre y sin marca, no deja de leer a los quince minutos: cotas por hora y corta a las dos horas", async (tipo) => {
      const releer = enlaceQueMarca(tipo.d);
      abrir(tipo.d(), { ref, releer, leer: async () => tipo.reg() });
      await vi.advanceTimersByTimeAsync(NACE + 20_000 - Date.now());
      const antes = releer.mock.calls.length;
      jugado?.avisos.alRetener?.();
      await vi.advanceTimersByTimeAsync(2 * 60_000);
      // Los dos primeros minutos, cada cuatro segundos.
      expect(releer.mock.calls.length - antes).toBeGreaterThanOrEqual(20);
      expect(releer.mock.calls.length - antes).toBeLessThanOrEqual(30);
      await vi.advanceTimersByTimeAsync(MIRAR_LA_SALA_HASTA_MS - 2 * 60_000);
      // Los primeros quince minutos, con la pausa que crece hasta un minuto: unas cuarenta y seis lecturas.
      expect(releer.mock.calls.length - antes).toBeLessThanOrEqual(50);
      await vi.advanceTimersByTimeAsync(5 * 60_000);
      const aLosVeinte = releer.mock.calls.length;
      await vi.advanceTimersByTimeAsync(HORA - MIRAR_LA_SALA_HASTA_MS - 5 * 60_000);
      const primeraHora = releer.mock.calls.length - antes;
      // Pasados los quince minutos sigue leyendo, más despacio: de los veinte minutos a la hora, una lectura cada tres.
      expect(releer.mock.calls.length - aLosVeinte).toBeGreaterThanOrEqual(10);
      expect(releer.mock.calls.length - aLosVeinte).toBeLessThanOrEqual(15);
      // La primera hora: unas cuarenta y seis lecturas en los primeros quince minutos y unas quince después.
      expect(primeraHora).toBeGreaterThanOrEqual(55);
      expect(primeraHora).toBeLessThanOrEqual(62);
      await vi.advanceTimersByTimeAsync(HORA);
      const segundaHora = releer.mock.calls.length - antes - primeraHora;
      expect(segundaHora).toBeGreaterThanOrEqual(15);
      expect(segundaHora).toBeLessThanOrEqual(21);
      // En el tope de dos horas corta: después no lee más.
      await vi.advanceTimersByTimeAsync(5 * 60_000);
      const alTope = releer.mock.calls.length;
      await vi.advanceTimersByTimeAsync(HORA);
      expect(releer.mock.calls.length).toBe(alTope);
      expect(h.soltar).not.toHaveBeenCalled();
    });

    it.each(tipos)("con $nombre, la sala marca a los cincuenta minutos y el celular suelta su final", async (tipo) => {
      const MARCA = NACE + 20_000 + 50 * 60_000;
      abrir(tipo.d(), { ref, releer: enlaceQueMarca(tipo.d, MARCA), leer: async () => tipo.reg() });
      await vi.advanceTimersByTimeAsync(NACE + 20_000 - Date.now());
      jugado?.avisos.alRetener?.();
      await vi.advanceTimersByTimeAsync(MARCA - Date.now() - 1_000);
      expect(h.soltar).not.toHaveBeenCalled();
      // Con la pausa lenta, la próxima lectura llega en tres minutos como mucho.
      await vi.advanceTimersByTimeAsync(3 * 60_000 + 3_000);
      expect(h.soltar).toHaveBeenCalledTimes(1);
    });

    it("con la pestaña escondida no lee nada, y al volver lee una vez en el acto y suelta con la marca", async () => {
      const MARCA = NACE + 20_000 + 30 * 60_000;
      const releer = enlaceQueMarca((x = {}) => datos({ w: 3, c: 1, ...x }), MARCA);
      abrir(datos({ w: 3, c: 1 }), { ref, releer, leer: async () => registro({ numWinners: 3 }) });
      await vi.advanceTimersByTimeAsync(NACE + 20_000 - Date.now());
      jugado?.avisos.alRetener?.();
      await vi.advanceTimersByTimeAsync(5 * 60_000);
      cambiarLaVista("hidden");
      const alEsconder = releer.mock.calls.length;
      // Una hora en el bolsillo, con la marca puesta a la media hora: ni una lectura.
      await vi.advanceTimersByTimeAsync(HORA);
      expect(releer.mock.calls.length).toBe(alEsconder);
      expect(h.soltar).not.toHaveBeenCalled();
      // Vuelve a mirar el celular: una lectura enseguida, con la marca, y suelta su final.
      cambiarLaVista("visible");
      await vi.advanceTimersByTimeAsync(50);
      expect(releer.mock.calls.length).toBe(alEsconder + 1);
      expect(h.soltar).toHaveBeenCalledTimes(1);
    });

    it("al volver a la página en medio de una pausa larga, lee en el acto sin esperar el resto de la pausa", async () => {
      const releer = enlaceQueMarca((x = {}) => datos(x));
      abrir(datos(), { ref, releer, leer: async () => registro() });
      await vi.advanceTimersByTimeAsync(NACE + 20_000 - Date.now());
      jugado?.avisos.alRetener?.();
      // Pasados los quince minutos la pausa es de tres minutos: a mitad de una, la persona vuelve a la página.
      await vi.advanceTimersByTimeAsync(MIRAR_LA_SALA_HASTA_MS + 5 * 60_000 + 30_000);
      const antes = releer.mock.calls.length;
      cambiarLaVista("hidden");
      cambiarLaVista("visible");
      await vi.advanceTimersByTimeAsync(50);
      expect(releer.mock.calls.length).toBe(antes + 1);
    });

    it("una ráfaga de focos en la ventana lee el enlace una sola vez (issue 721)", async () => {
      const releer = enlaceQueMarca((x = {}) => datos(x));
      abrir(datos(), { ref, releer, leer: async () => registro() });
      await vi.advanceTimersByTimeAsync(NACE + 20_000 - Date.now());
      jugado?.avisos.alRetener?.();
      await vi.advanceTimersByTimeAsync(MIRAR_LA_SALA_HASTA_MS + 5 * 60_000 + 30_000);
      const antes = releer.mock.calls.length;
      for (let i = 0; i < 15; i++) {
        dispatchEvent(new Event("focus"));
        await vi.advanceTimersByTimeAsync(500);
      }
      expect(releer.mock.calls.length).toBe(antes + 1);
      // Y esconder y mostrar la pestaña muchas veces seguidas no la lee más de una vez cada cinco segundos.
      for (let i = 0; i < 20; i++) {
        cambiarLaVista("hidden");
        cambiarLaVista("visible");
        await vi.advanceTimersByTimeAsync(500);
      }
      expect(releer.mock.calls.length - antes).toBeLessThanOrEqual(4);
    });

    it("volver enseguida de una lectura no se pierde: lee cuando pasaron cinco segundos, sin esperar la pausa larga (issue 721)", async () => {
      const releer = enlaceQueMarca((x = {}) => datos(x));
      abrir(datos(), { ref, releer, leer: async () => registro() });
      await vi.advanceTimersByTimeAsync(NACE + 20_000 - Date.now());
      jugado?.avisos.alRetener?.();
      await vi.advanceTimersByTimeAsync(MIRAR_LA_SALA_HASTA_MS + 5 * 60_000 + 30_000);
      cambiarLaVista("hidden");
      cambiarLaVista("visible");
      await vi.advanceTimersByTimeAsync(1_000);
      const antes = releer.mock.calls.length;
      cambiarLaVista("hidden");
      cambiarLaVista("visible");
      await vi.advanceTimersByTimeAsync(3_000);
      expect(releer.mock.calls.length).toBe(antes);
      await vi.advanceTimersByTimeAsync(1_100);
      expect(releer.mock.calls.length).toBe(antes + 1);
    });

    it("volver muchas veces a la página no gasta el tope de dos horas: cuenta el tiempo que pasó de verdad (issue 721)", async () => {
      const inicio = NACE + 20_000;
      const MARCA = inicio + 60 * 60_000;
      abrir(datos(), { ref, releer: enlaceQueMarca((x = {}) => datos(x), MARCA), leer: async () => registro() });
      await vi.advanceTimersByTimeAsync(inicio - Date.now());
      jugado?.avisos.alRetener?.();
      await vi.advanceTimersByTimeAsync(20 * 60_000);
      // Media hora yendo y viniendo cada veinte segundos: cada vuelta corta una pausa de tres minutos.
      for (let i = 0; i < 90; i++) {
        cambiarLaVista("hidden");
        cambiarLaVista("visible");
        await vi.advanceTimersByTimeAsync(20_000);
      }
      expect(h.soltar).not.toHaveBeenCalled();
      // La sala marca a la hora: el celular sigue leyendo y se entera sin que la persona haga nada.
      await vi.advanceTimersByTimeAsync(MARCA - Date.now() + 3 * 60_000 + 3_000);
      expect(h.soltar).toHaveBeenCalledTimes(1);
    });

    it("pasadas las dos horas, cada vuelta a la página lee una vez, y con la marca suelta su final (issue 721)", async () => {
      let marca = Number.POSITIVE_INFINITY;
      const releer = vi.fn(async () => {
        const marco = Date.now() >= marca;
        return { ruta: ruta(datos(marco ? { f: 1 } : {})), n: marco ? 2 : 1, version: marco ? '"2"' : '"1"', cambia: true };
      });
      abrir(datos(), { ref, releer, leer: async () => registro() });
      await vi.advanceTimersByTimeAsync(NACE + 20_000 - Date.now());
      jugado?.avisos.alRetener?.();
      await vi.advanceTimersByTimeAsync(MIRAR_LA_SALA_TOTAL_MS + 10 * 60_000);
      const alTope = releer.mock.calls.length;
      await vi.advanceTimersByTimeAsync(HORA);
      expect(releer.mock.calls.length).toBe(alTope);
      cambiarLaVista("hidden");
      cambiarLaVista("visible");
      await vi.advanceTimersByTimeAsync(10 * 60_000);
      expect(releer.mock.calls.length).toBe(alTope + 1);
      expect(h.soltar).not.toHaveBeenCalled();
      marca = Date.now();
      cambiarLaVista("hidden");
      cambiarLaVista("visible");
      await vi.advanceTimersByTimeAsync(50);
      expect(releer.mock.calls.length).toBe(alTope + 2);
      expect(h.soltar).toHaveBeenCalledTimes(1);
    });

    it("la cadena tampoco se lee con la pestaña escondida, y al volver se lee en el acto (issue 721)", async () => {
      let grabado = false;
      const leer = vi.fn(async () => registro({ grabado }));
      abrir(datos(), { ref: null, leer });
      await vi.advanceTimersByTimeAsync(NACE + 20_000 - Date.now());
      jugado?.avisos.alRetener?.();
      cambiarLaVista("hidden");
      await vi.advanceTimersByTimeAsync(1_000);
      const alEsconder = leer.mock.calls.length;
      await vi.advanceTimersByTimeAsync(HORA);
      expect(leer.mock.calls.length).toBe(alEsconder);
      grabado = true;
      cambiarLaVista("visible");
      await vi.advanceTimersByTimeAsync(50);
      expect(leer.mock.calls.length).toBe(alEsconder + 1);
      expect(h.soltar).toHaveBeenCalledTimes(1);
    });

    it("sin la marca de la sala, la cadena se lee dos horas como mucho, y después una vez en cada vuelta a la página (issue 721)", async () => {
      let grabado = false;
      const leer = vi.fn(async () => registro({ grabado }));
      abrir(datos(), { ref: null, leer });
      await vi.advanceTimersByTimeAsync(NACE + 20_000 - Date.now());
      jugado?.avisos.alRetener?.();
      await vi.advanceTimersByTimeAsync(MIRAR_LA_SALA_TOTAL_MS + 60_000);
      const alTope = leer.mock.calls.length;
      await vi.advanceTimersByTimeAsync(HORA);
      expect(leer.mock.calls.length).toBe(alTope);
      expect(h.soltar).not.toHaveBeenCalled();
      grabado = true;
      dispatchEvent(new Event("focus"));
      await vi.advanceTimersByTimeAsync(50);
      expect(leer.mock.calls.length).toBe(alTope + 1);
      expect(h.soltar).toHaveBeenCalledTimes(1);
    });

    it("con el celular guardado después de ver quién ganó, Compartir sale al volver si ya quedó grabado (issue 721)", async () => {
      let grabado = false;
      abrir(datos(), { ref, releer: releerSala(), leer: async () => registro({ grabado }) });
      await vi.advanceTimersByTimeAsync(NACE + 20_000 - Date.now());
      jugado?.avisos.alRetener?.();
      await vi.advanceTimersByTimeAsync(CORONA - Date.now() + 8_000);
      expect(h.soltar).toHaveBeenCalledTimes(1);
      alTerminar?.(true);
      cambiarLaVista("hidden");
      await vi.advanceTimersByTimeAsync(HORA);
      grabado = true;
      expect(capa().querySelector("[data-compartir]")).toBeNull();
      cambiarLaVista("visible");
      await vi.advanceTimersByTimeAsync(50);
      expect(capa().querySelector("[data-compartir]")).not.toBeNull();
    });

    it("cambiar el juego en la espera es la única señal de vida: vuelve a leer cada minuto por quince minutos más", async () => {
      const inicio = NACE + 20_000;
      const CAMBIO = inicio + 30 * 60_000;
      const campana = (x: Partial<DatosEspectador> = {}): DatosEspectador => datos({ w: 3, c: 1, ...x });
      // Quien organiza cambia el juego una vez, a los treinta minutos: el contador del enlace sube.
      const releer = vi.fn(async () => {
        const cambio = Date.now() >= CAMBIO;
        return { ruta: ruta(campana(cambio ? { g: "wheel" } : {})), n: cambio ? 2 : 1, version: cambio ? '"2"' : '"1"', cambia: true };
      });
      abrir(campana(), { ref, releer, leer: async () => registro({ numWinners: 3 }) });
      await vi.advanceTimersByTimeAsync(inicio - Date.now());
      jugado?.avisos.alRetener?.();
      await vi.advanceTimersByTimeAsync(CAMBIO + 3 * 60_000 + 5_000 - Date.now());
      const alVerlo = releer.mock.calls.length;
      // Visto el cambio, de nuevo una lectura por minuto: diez minutos, unas diez lecturas (lento serían tres).
      await vi.advanceTimersByTimeAsync(10 * 60_000);
      expect(releer.mock.calls.length - alVerlo).toBeGreaterThanOrEqual(9);
      // Quince minutos sin otra señal: vuelve a la pausa lenta.
      await vi.advanceTimersByTimeAsync(10 * 60_000);
      const lento = releer.mock.calls.length;
      await vi.advanceTimersByTimeAsync(15 * 60_000);
      expect(releer.mock.calls.length - lento).toBeLessThanOrEqual(6);
      expect(h.soltar).not.toHaveBeenCalled();
    });

    it("un enlace de otro sorteo no cuenta como señal de vida: sigue con la pausa lenta", async () => {
      let contador = 1;
      const releer = vi.fn(async () => ({ ruta: ruta(datos({ n: [...NOMBRES, "Gaby"] })), n: contador++, version: `"${contador}"`, cambia: true }));
      abrir(datos(), { ref, releer, leer: async () => registro() });
      await vi.advanceTimersByTimeAsync(NACE + 20_000 - Date.now());
      jugado?.avisos.alRetener?.();
      await vi.advanceTimersByTimeAsync(MIRAR_LA_SALA_HASTA_MS + 5 * 60_000);
      const aLosVeinte = releer.mock.calls.length;
      // Aunque el contador suba en cada lectura, el enlace es de otro sorteo: una lectura cada tres minutos, no cada uno.
      await vi.advanceTimersByTimeAsync(15 * 60_000);
      expect(releer.mock.calls.length - aLosVeinte).toBeGreaterThanOrEqual(3);
      expect(releer.mock.calls.length - aLosVeinte).toBeLessThanOrEqual(6);
      expect(h.soltar).not.toHaveBeenCalled();
    });
  });

  it("la marca sola no alcanza: sin ver en la cadena el sello de esta lista, no suelta nada", async () => {
    let contesta = false;
    abrir(datos(), {
      ref,
      releer: vi.fn(async () => ({ ruta: ruta(datos({ f: 1 })), n: 2, version: '"2"', cambia: true })),
      leer: async () => {
        if (!contesta) throw new Error("rpc caído");
        return registro();
      },
    });
    await vi.advanceTimersByTimeAsync(NACE + 20_000 - Date.now());
    jugado?.avisos.alRetener?.();
    await vi.advanceTimersByTimeAsync(60_000);
    expect(h.soltar).not.toHaveBeenCalled();
    contesta = true;
    await vi.advanceTimersByTimeAsync(15_000);
    expect(h.soltar).toHaveBeenCalledTimes(1);
  });

  it("una marca de otro sorteo (otra lista) no suelta nada", async () => {
    abrir(datos(), { ref, releer: vi.fn(async () => ({ ruta: ruta(datos({ f: 1, n: [...NOMBRES, "Gaby"] })), n: 2, version: '"2"', cambia: true })), leer: async () => registro() });
    await vi.advanceTimersByTimeAsync(NACE + 20_000 - Date.now());
    jugado?.avisos.alRetener?.();
    await vi.advanceTimersByTimeAsync(90_000);
    expect(h.soltar).not.toHaveBeenCalled();
  });

  it("sin show en el celular, Lo que salió también sale con la marca, después del final de su juego", async () => {
    abrir(datos(), { ref, releer: releerSala(), leer: async () => registro() });
    await vi.advanceTimersByTimeAsync(NACE + 1_000 - Date.now());
    alTerminar?.(false);
    await vi.advanceTimersByTimeAsync(CORONA - Date.now() - 500);
    expect(capa().querySelector(".espectador-ganadores")).toBeNull();
    await vi.advanceTimersByTimeAsync(8_000);
    expect(capa().querySelector(".espectador-ganadores")).not.toBeNull();
    expect(capa().querySelector("[data-compartir]")).toBeNull();
  });

  it("si lo ve grabado antes que la marca, Lo que salió ofrece Compartir enseguida", async () => {
    abrir(datos(), { ref, releer: releerSala(), leer: cadena(NACE + 25_000) });
    await vi.advanceTimersByTimeAsync(NACE + 20_000 - Date.now());
    jugado?.avisos.alRetener?.();
    await vi.advanceTimersByTimeAsync(10_000);
    expect(h.soltar).toHaveBeenCalledTimes(1);
    alTerminar?.(true);
    expect(capa().querySelector("[data-compartir]")).not.toBeNull();
  });
});
