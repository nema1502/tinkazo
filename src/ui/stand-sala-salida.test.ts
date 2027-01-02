// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Escucha, Sala } from "../sala/cliente";

type Cambios = { quitar: string[]; sumar: string[] };

const h = vi.hoisted(() => ({
  app: { frozen: null as unknown, drawn: null as unknown },
  escucha: null as Escucha | null,
  cerrarSala: vi.fn(async () => true),
  crearSala: vi.fn(async () => true as unknown as Sala),
  quitarNombreEnSala: vi.fn(async () => true),
  salir: null as null | (() => Promise<boolean>),
  paraLaSiguiente: null as null | (() => Cambios),
}));

vi.mock("../state", () => ({ app: h.app }));
vi.mock("../ensayo-modo", () => ({ enStand: () => true }));
vi.mock("../i18n", () => {
  const textos: Record<string, string> = {
    standSalaQuitarAria: "Quitar a {nombre}",
    standSalaQuitado: "Quitaste a {nombre}.",
    standSalaCerradoN: "QR cerrado. Los {n} nombres siguen en la lista.",
    standSalaCerrado0: "QR cerrado.",
    standSalaCerrado1: "QR cerrado. El nombre sigue en la lista.",
    standSalaOtro: "Armar otro QR",
    standSalaErrCerrar: "No pudimos cerrar el QR.",
    standSalaErrQuitar: "No pudimos quitar el nombre.",
    standSalaErrSalir: "No pudimos cerrar el QR al salir.",
    standSalaCrear: "Mostrar el QR",
    standSalaCreando: "Armando el QR…",
    standSalaEnVivo: "En vivo",
    standSalaSondeo: "Los nombres llegan con demora",
    standSalaConectando: "Conectando…",
    standSalaCuenta1: "1 persona",
    standSalaCuentaN: "{n} personas",
    standSalaVacia: "Nadie",
    standSalaEmpezarN: "Empezar con {n}",
    standSalaFalta1: "Falta 1",
    standSalaFaltanN: "Faltan {n}",
    standSalaMostrar: "Mostrar",
    standSalaRepetido: "repetido",
    standSalaGrande: "Ver el QR",
    standSalaGrandeCerrar: "Volver",
    standSalaNuevaMsg: "Lista vacía.",
    standSalaVencida: "El QR venció.",
    standSalaIlegibles: "Hay nombres que no se pueden leer.",
  };
  return {
    onLangChange: () => undefined,
    t: (k: string) => textos[k] ?? k,
  };
});
vi.mock("../sala/cifra", () => ({
  descifrarNombre: async (_clave: string, dato: string) => dato,
}));
vi.mock("../sala/cliente", () => ({
  cerrarSala: h.cerrarSala,
  crearSala: h.crearSala,
  enlaceDeSala: (s: Sala) => `${s.servicio}/${s.id}#${s.clave}`,
  escucharSala: (_s: Sala, e: Escucha) => {
    h.escucha = e;
    return { parar: () => undefined };
  },
  nombresEnSala: async () => [],
  quitarNombreEnSala: h.quitarNombreEnSala,
}));
vi.mock("./participants", () => ({
  parseNames: () => (document.getElementById("ta") as HTMLTextAreaElement).value.split("\n").filter((l) => l.trim()),
  setList: (texto: string) => {
    (document.getElementById("ta") as HTMLTextAreaElement).value = texto;
  },
}));
vi.mock("./qr", () => ({ pintarQr: async () => true, precargarQr: async () => undefined }));
vi.mock("./stand", () => ({
  alSoltarLaLista: () => undefined,
  alAvisarEnStand: () => undefined,
  alPreguntarPorElQr: () => undefined,
  alSalirDelStand: (f: () => Promise<boolean>) => {
    h.salir = f;
  },
  nombresParaLaSiguiente: (f: () => Cambios) => {
    h.paraLaSiguiente = f;
  },
  otraRonda: () => undefined,
  repintarGuia: () => undefined,
  soltarResultadoDelStand: () => true,
}));

const SALA: Sala = {
  id: "AbCd1234",
  token: "T".repeat(22),
  clave: "A".repeat(22),
  vence: Date.now() + 60_000,
  servicio: "https://sala.test",
};

const el = <T extends HTMLElement>(id: string): T => document.getElementById(id) as T;
const boton = (id: string): HTMLButtonElement => el<HTMLButtonElement>(id);
const cuadro = (): HTMLTextAreaElement => el<HTMLTextAreaElement>("ta");

/** Los oyentes de cada módulo cargado: una página de prueba no deja oyentes en la siguiente. */
const oyentes: Array<[string, EventListenerOrEventListenerObject]> = [];
const oyentesDeLaVentana: Array<[string, EventListenerOrEventListenerObject]> = [];
const agregarEnDocumento = document.addEventListener.bind(document);
const agregarEnVentana = window.addEventListener.bind(window);
const quitarOyentes = (): void => {
  for (const [tipo, f] of oyentes.splice(0)) document.removeEventListener(tipo, f);
  for (const [tipo, f] of oyentesDeLaVentana.splice(0)) window.removeEventListener(tipo, f);
};

/** Una sala nueva, sin el estado ni los oyentes de la prueba anterior. */
async function cargar(): Promise<void> {
  quitarOyentes();
  vi.resetModules();
  sessionStorage.clear();
  document.body.innerHTML = `
    <textarea id="ta"></textarea>
    <button id="btn-freeze" class="ghost"></button>
    <div id="stand-sala">
      <div id="sala-cerrada"><button id="sala-crear"></button><button id="stand-a-mano"></button></div>
      <p id="sala-error" hidden></p>
      <p id="sala-deshacer" hidden><span id="sala-deshacer-t"></span><button id="sala-deshacer-b"></button></p>
      <div id="sala-abierta" hidden>
        <img id="sala-qr-img"><p id="sala-estado"></p><p id="sala-cuenta"></p>
        <button id="sala-empezar"></button><button id="sala-grande"></button>
        <button id="sala-nueva"></button>
        <ul id="sala-nombres"></ul><div id="sala-revisar"></div><ul id="sala-revisar-lista"></ul>
        <button id="sala-cerrar"></button>
      </div>
    </div>
    <button id="stand-qr" hidden></button>`;
  vi.spyOn(document, "addEventListener").mockImplementation(
    (tipo: string, f: EventListenerOrEventListenerObject, o?: boolean | AddEventListenerOptions) => {
      oyentes.push([tipo, f]);
      agregarEnDocumento(tipo, f, o);
    },
  );
  vi.spyOn(window, "addEventListener").mockImplementation(
    (tipo: string, f: EventListenerOrEventListenerObject, o?: boolean | AddEventListenerOptions) => {
      oyentesDeLaVentana.push([tipo, f]);
      agregarEnVentana(tipo, f, o);
    },
  );
  const { initStandSala } = await import("./stand-sala");
  initStandSala();
}

/** Crea el QR y espera a que la sala esté escuchando. */
async function mostrarQr(): Promise<void> {
  boton("sala-crear").click();
  await vi.waitFor(() => expect(h.escucha).not.toBeNull());
}

/** Intenta cerrar o recargar la pestaña: el navegador pregunta si alguien pidió preguntar. */
function preguntaAlSalir(): boolean {
  const ev = new Event("beforeunload", { cancelable: true });
  window.dispatchEvent(ev);
  return ev.defaultPrevented;
}

beforeEach(() => {
  h.app.frozen = null;
  h.app.drawn = null;
  h.escucha = null;
  h.salir = null;
  h.paraLaSiguiente = null;
  Element.prototype.scrollIntoView = () => undefined;
  vi.resetAllMocks();
  h.cerrarSala.mockResolvedValue(true);
  h.crearSala.mockResolvedValue(SALA);
  h.quitarNombreEnSala.mockResolvedValue(true);
});

afterEach(() => {
  quitarOyentes();
  if (vi.isFakeTimers()) vi.clearAllTimers();
  vi.useRealTimers();
  vi.restoreAllMocks();
  sessionStorage.clear();
  document.body.innerHTML = "";
});

describe("un nombre de más letras de las que cuenta la pantalla", () => {
  it("de 62 letras para esta pantalla, queda en la sala: el celular lo aceptó y no se borra en silencio", async () => {
    await cargar();
    await mostrarQr();
    h.escucha?.alNombre(1, "a".repeat(62));
    await vi.waitFor(() => expect(el("sala-cuenta").textContent).toBe("1 persona"));
    expect(h.quitarNombreEnSala).not.toHaveBeenCalled();
  });

  it("de muchas más letras, se quita de la sala", async () => {
    await cargar();
    await mostrarQr();
    h.escucha?.alNombre(1, "a".repeat(80));
    await vi.waitFor(() => expect(h.quitarNombreEnSala).toHaveBeenCalledTimes(1));
  });
});

describe("cerrar o recargar la pestaña con la sala abierta", () => {
  it("sin ninguna sala no pregunta nada", async () => {
    await cargar();
    expect(preguntaAlSalir()).toBe(false);
  });

  it("con el QR abierto pero sin nadie anotada no pregunta", async () => {
    await cargar();
    await mostrarQr();
    expect(preguntaAlSalir()).toBe(false);
  });

  it("con el QR abierto y una persona anotada, pregunta antes de salir", async () => {
    await cargar();
    await mostrarQr();
    h.escucha?.alNombre(1, "Ana");
    await vi.waitFor(() => expect(preguntaAlSalir()).toBe(true));
  });

  it("si esa persona se va de la sala, deja de preguntar", async () => {
    await cargar();
    await mostrarQr();
    h.escucha?.alNombre(1, "Ana");
    await vi.waitFor(() => expect(preguntaAlSalir()).toBe(true));
    h.escucha?.alQuitado?.(1);
    expect(preguntaAlSalir()).toBe(false);
  });

  it("al cerrar el QR deja de preguntar, y con Deshacer vuelve a preguntar", async () => {
    await cargar();
    await mostrarQr();
    h.escucha?.alNombre(1, "Ana");
    await vi.waitFor(() => expect(preguntaAlSalir()).toBe(true));
    vi.useFakeTimers();
    boton("sala-cerrar").click();
    expect(preguntaAlSalir()).toBe(false);
    boton("sala-deshacer-b").click();
    expect(preguntaAlSalir()).toBe(true);
  });

  it("cerrado de verdad no pregunta", async () => {
    await cargar();
    await mostrarQr();
    h.escucha?.alNombre(1, "Ana");
    await vi.waitFor(() => expect(preguntaAlSalir()).toBe(true));
    vi.useFakeTimers();
    boton("sala-cerrar").click();
    await vi.advanceTimersByTimeAsync(5_000);
    expect(preguntaAlSalir()).toBe(false);
  });

  it("cuando la sala venció o la cerró otra pestaña, no pregunta", async () => {
    await cargar();
    await mostrarQr();
    h.escucha?.alNombre(1, "Ana");
    await vi.waitFor(() => expect(preguntaAlSalir()).toBe(true));
    h.escucha?.alCerrada?.();
    expect(preguntaAlSalir()).toBe(false);
  });

  it("cuando la lista ya se llevó a un sorteo de verdad, no pregunta", async () => {
    await cargar();
    await mostrarQr();
    h.escucha?.alNombre(1, "Ana");
    await vi.waitFor(() => expect(preguntaAlSalir()).toBe(true));
    expect(await h.salir?.()).toBe(true);
    expect(preguntaAlSalir()).toBe(false);
  });

  it("con el sorteo ya hecho y todos en la lista, no pregunta: no se pierde nada", async () => {
    await cargar();
    await mostrarQr();
    h.escucha?.alNombre(1, "Ana");
    await vi.waitFor(() => expect(preguntaAlSalir()).toBe(true));
    h.app.frozen = { names: ["Ana", "Beto"] };
    h.app.drawn = {};
    expect(preguntaAlSalir()).toBe(false);
  });

  it("con el sorteo ya hecho, si llega alguien nuevo para la ronda siguiente, vuelve a preguntar", async () => {
    await cargar();
    await mostrarQr();
    h.escucha?.alNombre(1, "Ana");
    await vi.waitFor(() => expect(preguntaAlSalir()).toBe(true));
    h.app.frozen = { names: ["Ana", "Beto"] };
    h.app.drawn = {};
    expect(preguntaAlSalir()).toBe(false);
    h.escucha?.alNombre(2, "Beto");
    await vi.waitFor(() => expect(preguntaAlSalir()).toBe(true));
  });

  it("si no se pudo cerrar el QR al salir, sigue preguntando: el QR y su llave se quedan", async () => {
    await cargar();
    await mostrarQr();
    h.escucha?.alNombre(1, "Ana");
    await vi.waitFor(() => expect(preguntaAlSalir()).toBe(true));
    h.cerrarSala.mockResolvedValue(false);
    expect(await h.salir?.()).toBe(false);
    expect(preguntaAlSalir()).toBe(true);
  });
});
