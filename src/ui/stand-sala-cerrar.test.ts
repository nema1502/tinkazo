// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Escucha, Sala } from "../sala/cliente";
import type { DelCelular } from "./stand-avisa";

type Cambios = { quitar: string[]; sumar: string[] };

const h = vi.hoisted(() => ({
  app: { frozen: null as unknown, drawn: null as unknown },
  escucha: null as Escucha | null,
  cerrarSala: vi.fn(async () => true),
  crearSala: vi.fn(async () => true as unknown as Sala),
  quitarNombreEnSala: vi.fn(async () => true),
  nombresEnSala: vi.fn(async (): Promise<{ n: number; d: string; r?: number[] }[] | null> => []),
  salir: null as null | (() => Promise<boolean>),
  paraLaSiguiente: null as null | (() => Cambios),
  celulares: null as null | { quienes: () => readonly DelCelular[]; quitados: () => Iterable<number>; desde: () => number },
  alDia: vi.fn(),
  paro: vi.fn(),
}));

vi.mock("./stand-avisa", () => ({
  avisarALosCelulares: (_s: Sala, op: NonNullable<typeof h.celulares>) => {
    h.celulares = op;
    return { alDia: h.alDia, parar: h.paro };
  },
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
  nombresEnSala: h.nombresEnSala,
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
const agregarEnDocumento = document.addEventListener.bind(document);
const quitarOyentes = (): void => {
  for (const [tipo, f] of oyentes.splice(0)) for (const antes of [false, true]) document.removeEventListener(tipo, f, antes);
};

/** Una sala nueva, sin el estado ni los oyentes de la prueba anterior. */
async function cargar(): Promise<void> {
  quitarOyentes();
  vi.resetModules();
  sessionStorage.clear();
  document.body.innerHTML = `
    <textarea id="ta"></textarea><div id="names"></div>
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
  const { initStandSala } = await import("./stand-sala");
  initStandSala();
}

/** Crea el QR y espera a que la sala esté escuchando. */
async function mostrarQr(): Promise<void> {
  boton("sala-crear").click();
  await vi.waitFor(() => expect(h.escucha).not.toBeNull());
}

/** Lo que queda en el cuadro después de una tecla. */
function escriben(texto: string): void {
  cuadro().value = texto;
  cuadro().dispatchEvent(new Event("input"));
}

/** Toca la cruz de esa ficha. */
function quita(nombre: string): void {
  [...document.querySelectorAll<HTMLElement>("#sala-nombres li")].find((li) => li.querySelector(".ss-nombre")?.textContent === nombre)?.querySelector("button")?.click();
}

/** Espera el descifrado antes de mirar la lista. */
async function esperarNombre(nombre: string): Promise<void> {
  await vi.waitFor(() => expect(cuadro().value.split("\n")).toContain(nombre));
}

beforeEach(() => {
  h.app.frozen = null;
  h.app.drawn = null;
  h.escucha = null;
  h.salir = null;
  h.paraLaSiguiente = null;
  h.celulares = null;
  // El DOM de prueba no lleva un elemento a la vista: los avisos lo piden al pintarse.
  Element.prototype.scrollIntoView = () => undefined;
  vi.resetAllMocks();
  h.cerrarSala.mockResolvedValue(true);
  h.crearSala.mockResolvedValue(SALA);
  h.quitarNombreEnSala.mockResolvedValue(true);
  h.nombresEnSala.mockResolvedValue([]);
});

afterEach(() => {
  quitarOyentes();
  if (vi.isFakeTimers()) vi.clearAllTimers();
  vi.useRealTimers();
  vi.restoreAllMocks();
  sessionStorage.clear();
  document.body.innerHTML = "";
});

describe("cerrar el QR con Deshacer", () => {
  it("Cerrar el QR lo saca de la vista enseguida y no llama al servicio antes de cinco segundos", async () => {
    await cargar();
    await mostrarQr();
    vi.useFakeTimers();
    boton("sala-cerrar").click();
    expect(el("sala-abierta").hidden).toBe(true);
    expect(el("sala-cerrada").hidden).toBe(false);
    expect(el("sala-deshacer").hidden).toBe(false);
    expect(h.cerrarSala).not.toHaveBeenCalled();
  });

  it("a los cinco segundos lo cierra de verdad y borra lo guardado en la pestaña", async () => {
    await cargar();
    await mostrarQr();
    vi.useFakeTimers();
    boton("sala-cerrar").click();
    await vi.advanceTimersByTimeAsync(5_000);
    expect(h.cerrarSala).toHaveBeenCalledTimes(1);
    expect(sessionStorage.getItem("tinkazo.sala")).toBeNull();
  });

  it("durante esos cinco segundos lo guardado en la pestaña sigue: una recarga vuelve con el QR abierto", async () => {
    await cargar();
    await mostrarQr();
    vi.useFakeTimers();
    boton("sala-cerrar").click();
    expect(el("sala-abierta").hidden).toBe(true);
    expect(sessionStorage.getItem("tinkazo.sala")).not.toBeNull();
    // La recarga de la página vuelve a leer lo guardado y reabre el mismo QR.
    document.dispatchEvent(new Event("tinkazo:stand"));
    expect(el("sala-abierta").hidden).toBe(false);
    expect(h.cerrarSala).not.toHaveBeenCalled();
  });

  it("Deshacer antes de cinco segundos lo deja abierto y no llama al servicio ni a los seis segundos", async () => {
    await cargar();
    await mostrarQr();
    vi.useFakeTimers();
    boton("sala-cerrar").click();
    expect(el("sala-abierta").hidden).toBe(true);
    boton("sala-deshacer-b").click();
    expect(el("sala-abierta").hidden).toBe(false);
    await vi.advanceTimersByTimeAsync(6_000);
    expect(h.cerrarSala).not.toHaveBeenCalled();
  });

  it("el aviso dice cuántos nombres siguen en la lista", async () => {
    await cargar();
    await mostrarQr();
    vi.useFakeTimers();
    cuadro().value = "Ana\nBeto";
    boton("sala-cerrar").click();
    expect(el("sala-deshacer-t").textContent).toBe("QR cerrado. Los 2 nombres siguen en la lista.");
    boton("sala-deshacer-b").click();
    cuadro().value = "";
    boton("sala-cerrar").click();
    expect(el("sala-deshacer-t").textContent).toBe("QR cerrado.");
  });

  it("cerrar durante la ronda conserva y cuenta las llegadas que todavía no entraron al cuadro", async () => {
    await cargar();
    await mostrarQr();
    h.escucha?.alNombre(1, "Ana");
    h.escucha?.alNombre(2, "Beto");
    await esperarNombre("Beto");
    h.app.frozen = { names: ["Ana", "Beto"] };
    h.escucha?.alNombre(3, "Carla");
    await vi.waitFor(() => expect(el("sala-nombres").textContent).toContain("Carla"));
    expect(cuadro().value).toBe("Ana\nBeto");
    vi.useFakeTimers();

    boton("sala-cerrar").click();
    expect(el("sala-deshacer-t").textContent).toBe("QR cerrado. Los 3 nombres siguen en la lista.");
    await vi.advanceTimersByTimeAsync(5_000);

    expect(h.paraLaSiguiente?.()).toEqual({ quitar: [], sumar: ["Carla"] });
    expect(h.paraLaSiguiente?.()).toEqual({ quitar: [], sumar: [] });
  });

  it("quien se suma mientras el QR se cierra entra a la lista, y el aviso lo cuenta", async () => {
    await cargar();
    await mostrarQr();
    h.escucha?.alNombre(1, "Ana");
    await esperarNombre("Ana");
    boton("sala-cerrar").click();
    expect(el("sala-deshacer-t").textContent).toBe("QR cerrado. El nombre sigue en la lista.");
    h.escucha?.alNombre(2, "Beto");
    await esperarNombre("Beto");
    expect(el("sala-deshacer-t").textContent).toBe("QR cerrado. Los 2 nombres siguen en la lista.");
    expect(el("sala-abierta").hidden).toBe(true);
    // Con Deshacer sigue como estaba, sin repetir a nadie.
    boton("sala-deshacer-b").click();
    h.escucha?.alNombre(3, "Carla");
    await esperarNombre("Carla");
    expect(cuadro().value).toBe("Ana\nBeto\nCarla");
  });

  it("antes de cerrar lee la sala una vez más: el último que entró no se pierde, y con la ronda en marcha juega la que sigue", async () => {
    for (const enRonda of [false, true]) {
      await cargar();
      h.escucha = null as Escucha | null;
      await mostrarQr();
      h.escucha?.alNombre(1, "Ana");
      await esperarNombre("Ana");
      h.app.frozen = enRonda ? { names: ["Ana"] } : null;
      vi.useFakeTimers();
      h.nombresEnSala.mockResolvedValueOnce([{ n: 1, d: "Ana" }, { n: 2, d: "Beto" }, { n: 3, d: "ana" }]);
      h.cerrarSala.mockClear();
      boton("sala-cerrar").click();
      await vi.advanceTimersByTimeAsync(5_000);
      expect(h.cerrarSala).toHaveBeenCalledTimes(1);
      expect(cuadro().value).toBe(enRonda ? "Ana" : "Ana\nBeto");
      expect(h.paraLaSiguiente?.()).toEqual({ quitar: [], sumar: enRonda ? ["Beto"] : [] });
      h.app.frozen = null;
      vi.useRealTimers();
    }
  });

  it("quien corrigió su nombre justo antes del cierre no queda dos veces, tampoco si esperaba la que sigue o la ronda ya empezó", async () => {
    for (const cual of ["en la lista", "esperaba", "jugando"] as const) {
      await cargar();
      h.escucha = null as Escucha | null;
      await mostrarQr();
      h.app.frozen = cual === "esperaba" ? { names: ["Nora"] } : null;
      h.escucha?.alNombre(1, "Jaun Peres");
      if (cual === "esperaba") await vi.waitFor(() => expect(el("sala-nombres").textContent).toContain("Jaun Peres"));
      else await esperarNombre("Jaun Peres");
      if (cual === "jugando") h.app.frozen = { names: ["Jaun Peres"] };
      vi.useFakeTimers();
      h.nombresEnSala.mockResolvedValueOnce([{ n: 2, d: "Juan Perez", r: [1] }]);
      boton("sala-cerrar").click();
      await vi.advanceTimersByTimeAsync(5_000);
      expect(cuadro().value, cual).toBe({ "en la lista": "Juan Perez", esperaba: "", jugando: "Jaun Peres" }[cual]);
      expect(h.paraLaSiguiente?.(), cual).toEqual({ quitar: cual === "jugando" ? ["Jaun Peres"] : [], sumar: cual === "en la lista" ? [] : ["Juan Perez"] });
      h.app.frozen = null;
      vi.useRealTimers();
    }
  });

  it("si lo que mandó al corregirse no entra a la lista, el nombre de antes se queda", async () => {
    await cargar();
    await mostrarQr();
    h.escucha?.alNombre(1, "Ana");
    h.escucha?.alNombre(2, "Beto");
    await esperarNombre("Beto");
    vi.useFakeTimers();
    h.nombresEnSala.mockResolvedValueOnce([{ n: 3, d: "Beto", r: [1] }]);
    boton("sala-cerrar").click();
    await vi.advanceTimersByTimeAsync(5_000);
    expect(cuadro().value).toBe("Ana\nBeto");
  });

  it("mientras el QR se termina de cerrar, una recarga lo encuentra y el navegador pregunta antes de salir", async () => {
    // Solo lo que escucha esta pantalla: las de otras pruebas siguen en la ventana.
    const escuchan = vi.spyOn(window, "addEventListener");
    await cargar();
    const alSalir = escuchan.mock.calls.find((c) => c[0] === "beforeunload")?.[1] as (e: Event) => void;
    await mostrarQr();
    h.escucha?.alNombre(1, "Ana");
    h.escucha?.alNombre(2, "Beto");
    await esperarNombre("Beto");
    escriben("Ana");
    let contesta = (_: { n: number; d: string }[]): void => undefined;
    h.nombresEnSala.mockImplementationOnce(() => new Promise((r) => (contesta = r)));
    vi.useFakeTimers();
    boton("sala-cerrar").click();
    await vi.advanceTimersByTimeAsync(5_000);
    const pregunta = (): boolean => {
      const e = new Event("beforeunload", { cancelable: true });
      alSalir(e);
      return e.defaultPrevented;
    };
    expect(h.cerrarSala).not.toHaveBeenCalled();
    expect(pregunta()).toBe(true);
    expect(JSON.parse(sessionStorage.getItem("tinkazo.sala") ?? "null")).toMatchObject({ sala: { id: SALA.id }, corregidos: [[2, ""]] });
    contesta([]);
    await vi.advanceTimersByTimeAsync(0);
    expect(h.cerrarSala).toHaveBeenCalledTimes(1);
    expect(sessionStorage.getItem("tinkazo.sala")).toBeNull();
    expect(pregunta()).toBe(false);
  });

  it("si no se pudo leer a los últimos, no se cierra: vuelve a estar abierto y lo dice", async () => {
    await cargar();
    await mostrarQr();
    h.nombresEnSala.mockResolvedValueOnce(null);
    vi.useFakeTimers();
    boton("sala-cerrar").click();
    await vi.advanceTimersByTimeAsync(5_000);
    expect(h.cerrarSala).not.toHaveBeenCalled();
    expect([el("sala-abierta").hidden, el("sala-error").textContent]).toEqual([false, "No pudimos cerrar el QR."]);
  });

  it("si el servicio no puede cerrarlo, vuelve a estar abierto y lo dice", async () => {
    await cargar();
    await mostrarQr();
    h.cerrarSala.mockResolvedValueOnce(false);
    vi.useFakeTimers();
    boton("sala-cerrar").click();
    await vi.advanceTimersByTimeAsync(5_000);
    expect(el("sala-abierta").hidden).toBe(false);
    expect(el("sala-error").textContent).toBe("No pudimos cerrar el QR.");
  });

  it.each([["leer a los últimos", () => h.nombresEnSala.mockResolvedValueOnce(null)], ["cerrarlo", () => h.cerrarSala.mockResolvedValueOnce(false)]])("si no se pudo %s, a quien borraron, quitaron o era de antes no vuelve a la lista", async (_que, falla) => {
    await cargar();
    await mostrarQr();
    h.escucha?.alNombre(1, "Zoe");
    await esperarNombre("Zoe");
    boton("sala-nueva").click();
    for (const [n, nombre] of [[2, "Ana"], [3, "Beto"], [4, "Carla"]] as const) h.escucha?.alNombre(n, nombre);
    await esperarNombre("Carla");
    // A Beto lo borran a mano, y a Carla la quitan con su cruz.
    escriben("Ana\nCarla");
    quita("Carla");
    vi.useFakeTimers();
    falla();
    boton("sala-cerrar").click();
    await vi.advanceTimersByTimeAsync(5_000);
    expect(el("sala-error").textContent).toBe("No pudimos cerrar el QR.");
    vi.useRealTimers();
    // La sala entrega todo otra vez, y suma a alguien.
    for (const [n, nombre] of [[1, "Zoe"], [2, "Ana"], [3, "Beto"], [4, "Carla"], [5, "Dani"]] as const) h.escucha?.alNombre(n, nombre);
    await esperarNombre("Dani");
    expect(cuadro().value).toBe("Ana\nDani");
    expect([...(h.celulares?.quitados() ?? [])]).toEqual([4]);
    expect(h.celulares?.desde()).toBe(2);
    expect(JSON.parse(sessionStorage.getItem("tinkazo.sala") ?? "{}")).toMatchObject({ archivados: [1], quitados: [4], corregidos: [[3, ""]] });
  });

  it("con una ronda en pantalla, un cierre que falla no le cambia a ningún celular quién jugaba, y quien esperaba sigue esperando", async () => {
    await cargar();
    await mostrarQr();
    h.escucha?.alNombre(1, "Ana");
    h.escucha?.alNombre(2, "Beto");
    await esperarNombre("Beto");
    await vi.waitFor(() => expect(h.celulares).not.toBeNull());
    const suyo = h.celulares, quienes = (): unknown[] => suyo?.quienes().map((q) => [q.n, q.renglon, q.puesta]) ?? [];
    h.app.frozen = { names: ["Ana", "Beto"] };
    h.escucha?.alNombre(3, "Carla");
    await vi.waitFor(() => expect(el("sala-nombres").textContent).toContain("Carla"));
    vi.useFakeTimers();
    let contesta = (_: boolean): void => undefined;
    h.cerrarSala.mockImplementationOnce(() => new Promise((r) => (contesta = r)));
    boton("sala-cerrar").click();
    await vi.advanceTimersByTimeAsync(5_000);
    expect(h.cerrarSala).toHaveBeenCalledTimes(1);
    // Mientras la sala contesta, los celulares siguen siendo los mismos.
    expect(quienes().slice(0, 2)).toEqual([[1, "Ana", true], [2, "Beto", true]]);
    contesta(false);
    await vi.advanceTimersByTimeAsync(0);
    expect(h.celulares).toBe(suyo);
    expect(h.paro).not.toHaveBeenCalled();
    expect(quienes()).toEqual([[1, "Ana", true], [2, "Beto", true], [3, undefined, false]]);
    expect(h.paraLaSiguiente?.()).toEqual({ quitar: [], sumar: ["Carla"] });
  });

  it("si el cierre salió bien, a los celulares se les deja de avisar", async () => {
    await cargar();
    await mostrarQr();
    await vi.waitFor(() => expect(h.celulares).not.toBeNull());
    vi.useFakeTimers();
    boton("sala-cerrar").click();
    await vi.advanceTimersByTimeAsync(5_000);
    expect(h.paro).toHaveBeenCalledOnce();
  });

  it("si la página se recargó sin señal y el cierre falla, los nombres que recién llegan no se repiten", async () => {
    await cargar();
    sessionStorage.setItem("tinkazo.sala", JSON.stringify({ sala: SALA, dejados: [], archivados: [] }));
    cuadro().value = "Ana\nBeto";
    document.dispatchEvent(new Event("tinkazo:stand"));
    vi.useFakeTimers();
    h.nombresEnSala.mockResolvedValueOnce(null);
    boton("sala-cerrar").click();
    await vi.advanceTimersByTimeAsync(5_000);
    vi.useRealTimers();
    for (const [n, nombre] of [[1, "Ana"], [2, "Beto"], [3, "Carla"]] as const) h.escucha?.alNombre(n, nombre);
    await esperarNombre("Carla");
    expect(cuadro().value).toBe("Ana\nBeto\nCarla");
  });

  it("mientras el QR se cierra se sigue sacando a los de antes: si el cierre falla, no vuelven", async () => {
    await cargar();
    await mostrarQr();
    h.escucha?.alNombre(1, "Zoe");
    await esperarNombre("Zoe");
    vi.useFakeTimers();
    h.quitarNombreEnSala.mockResolvedValue(false);
    let contesta = (_: boolean): void => undefined;
    h.cerrarSala.mockImplementationOnce(() => new Promise((r) => (contesta = r)));
    boton("sala-nueva").click();
    await vi.advanceTimersByTimeAsync(5_000);
    boton("sala-cerrar").click();
    await vi.advanceTimersByTimeAsync(5_000);
    // El cierre tarda más que la espera para volver a sacarla.
    await vi.advanceTimersByTimeAsync(20_000);
    contesta(false);
    await vi.advanceTimersByTimeAsync(0);
    const iban = h.quitarNombreEnSala.mock.calls.length;
    h.quitarNombreEnSala.mockResolvedValue(true);
    await vi.advanceTimersByTimeAsync(60_000);
    expect(h.quitarNombreEnSala.mock.calls.length).toBe(iban + 1);
  });

  it("mientras vive Deshacer no se puede armar otro QR, y al deshacer vuelve el botón", async () => {
    await cargar();
    await mostrarQr();
    vi.useFakeTimers();
    boton("sala-cerrar").click();
    expect(boton("sala-crear").hidden).toBe(true);
    boton("sala-deshacer-b").click();
    expect(boton("sala-crear").hidden).toBe(false);
  });

  it("después de confirmar el cierre, Armar otro QR cierra primero el anterior", async () => {
    await cargar();
    await mostrarQr();
    vi.useFakeTimers();
    boton("sala-cerrar").click();
    await vi.advanceTimersByTimeAsync(5_000);
    expect(boton("sala-crear").textContent).toBe("Armar otro QR");
    expect(boton("sala-crear").hidden).toBe(false);
    boton("sala-crear").click();
    await vi.advanceTimersByTimeAsync(0);
    expect(h.cerrarSala).toHaveBeenCalledTimes(1);
    expect(h.crearSala).toHaveBeenCalledTimes(2);
    const cerrar = h.cerrarSala.mock.invocationCallOrder[0] as number;
    const primera = h.crearSala.mock.invocationCallOrder[0] as number;
    const segunda = h.crearSala.mock.invocationCallOrder[1] as number;
    expect(cerrar).toBeGreaterThan(primera);
    expect(cerrar).toBeLessThan(segunda);
  });
});

describe("quitar un nombre con la cruz y Deshacer", () => {
  it("quitar con la cruz saca el nombre enseguida y del servicio recién a los cinco segundos", async () => {
    await cargar();
    await mostrarQr();
    h.escucha?.alNombre(1, "Ana");
    await esperarNombre("Ana");
    vi.useFakeTimers();
    (document.querySelector("#sala-nombres li button") as HTMLButtonElement).click();
    expect(cuadro().value).not.toContain("Ana");
    expect(el("sala-nombres").textContent).not.toContain("Ana");
    expect(h.quitarNombreEnSala).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(5_000);
    expect(h.quitarNombreEnSala).toHaveBeenCalledTimes(1);
  });

  it("quitar a quien le agregaron el apellido a mano saca su renglón corregido, y si ya no está no toca el de nadie", async () => {
    await cargar();
    await mostrarQr();
    for (const [n, x] of [[1, "Ana"], [2, "Beto"], [3, "Ana Paz"]] as const) h.escucha?.alNombre(n, x);
    await vi.waitFor(() => expect(cuadro().value).toBe("Ana\nBeto\nAna Paz"));
    vi.useFakeTimers();
    escriben("Ana\nBeto Rojas\nAna Paz");
    quita("Beto");
    expect(cuadro().value).toBe("Ana\nAna Paz");
    boton("sala-deshacer-b").click();
    expect(cuadro().value).toBe("Ana\nBeto Rojas\nAna Paz");
    escriben("Ana Quispe\nBeto Rojas");
    quita("Ana Paz");
    expect(cuadro().value).toBe("Ana Quispe\nBeto Rojas");
    // No había nada que sacar, y Deshacer tampoco suma un renglón.
    boton("sala-deshacer-b").click();
    expect(cuadro().value).toBe("Ana Quispe\nBeto Rojas");
  });

  it("con su renglón borrado, quitar o corregir a Juan desde el celular no saca a Juana, que se escribió a mano", async () => {
    await cargar();
    await mostrarQr();
    h.escucha?.alNombre(1, "Juan");
    h.escucha?.alNombre(2, "Beto");
    await esperarNombre("Beto");
    // Selecciona el renglón, lo borra y escribe a Juana: en el camino dice Juan.
    for (const x of ["Beto", "Beto\n", "Beto\nJu", "Beto\nJuan", "Beto\nJuana"]) escriben(x);
    expect(h.celulares?.quienes().map((q) => q.renglon)).toEqual([undefined, "Beto"]);
    h.escucha?.alQuitado?.(1);
    expect(cuadro().value).toBe("Beto\nJuana");
    // Con la ronda en marcha, tampoco sale de la que sigue.
    h.escucha?.alNombre(3, "Maria");
    await esperarNombre("Maria");
    escriben("Beto\nJuana");
    escriben("Beto\nJuana\nMario");
    h.app.frozen = { names: ["Beto", "Juana", "Mario"] };
    h.escucha?.alQuitado?.(3);
    expect(h.paraLaSiguiente?.()).toEqual({ quitar: [], sumar: [] });
    // Y el corregido sí, con lo que dice ahora.
    h.app.frozen = null;
    escriben("Beto Rojas\nJuana\nMario");
    h.app.frozen = { names: ["Beto Rojas", "Juana", "Mario"] };
    h.escucha?.alQuitado?.(2);
    expect(h.paraLaSiguiente?.()).toEqual({ quitar: ["Beto Rojas"], sumar: [] });
  });

  it("si escriben a Juana encima de Juan, quitarlo a él no la saca a ella, tampoco después de recargar ni en la ronda que sigue", async () => {
    await cargar();
    await mostrarQr();
    h.escucha?.alNombre(1, "Beto");
    h.escucha?.alNombre(2, "Juan");
    await esperarNombre("Juan");
    escriben("Beto\nJuana");
    expect(h.celulares?.quienes()[1]).toMatchObject({ nombre: "Juan", renglon: "Juana", borrada: false });
    const guardado = sessionStorage.getItem("tinkazo.sala") ?? "";
    h.app.frozen = { names: ["Beto", "Juana"] };
    h.escucha?.alQuitado?.(2);
    expect(h.paraLaSiguiente?.()).toEqual({ quitar: [], sumar: [] });
    h.app.frozen = null;
    // La pantalla se recarga y vuelven a llegar los dos.
    await cargar();
    sessionStorage.setItem("tinkazo.sala", guardado);
    cuadro().value = "Beto\nJuana";
    h.escucha = null;
    document.dispatchEvent(new CustomEvent("tinkazo:stand"));
    (h.escucha as Escucha | null)?.alNombre(1, "Beto");
    (h.escucha as Escucha | null)?.alNombre(2, "Juan");
    await vi.waitFor(() => expect(document.querySelectorAll("#sala-nombres li")).toHaveLength(2));
    expect(cuadro().value).toBe("Beto\nJuana");
    quita("Juan");
    expect(cuadro().value).toBe("Beto\nJuana");
  });

  it("si a Juan lo sacan de la lista y suman a Juana con los botones, su celular no se queda con el renglón de ella", async () => {
    await cargar();
    await mostrarQr();
    h.escucha?.alNombre(1, "Beto");
    h.escucha?.alNombre(2, "Juan");
    await vi.waitFor(() => expect(cuadro().value).toBe("Beto\nJuan"));
    // Los botones ponen la lista y la vuelven a pintar, sin escribir en el cuadro.
    for (const x of ["Beto", "Beto\nJuan", "Beto", "Beto\nJuana"]) {
      cuadro().value = x;
      el("names").replaceChildren(...x.split("\n").map((n) => Object.assign(document.createElement("i"), { textContent: n })));
      if (x !== "Beto\nJuan") await Promise.resolve();
    }
    // Escribir después en otro renglón no lo cambia.
    escriben("Beto R\nJuana");
    expect(h.celulares?.quienes().map((q) => q.renglon)).toEqual(["Beto R", undefined]);
    h.escucha?.alQuitado?.(2);
    expect(cuadro().value).toBe("Beto R\nJuana");
  });

  it("dos que se anotaron igual: si uno se va, el otro sigue", async () => {
    await cargar();
    await mostrarQr();
    h.escucha?.alNombre(1, "Ana");
    h.escucha?.alNombre(2, "Beto");
    await esperarNombre("Beto");
    h.escucha?.alNombre(3, "Ana");
    await vi.waitFor(() => expect(el("sala-revisar-lista").textContent).toContain("Ana"));
    el("sala-revisar-lista").querySelector("button")?.click();
    expect(cuadro().value).toBe("Ana\nBeto\nAna");
    // Borran a mano el renglón de la primera, y después su celular se va.
    escriben("Beto\nAna");
    h.escucha?.alQuitado?.(1);
    expect(cuadro().value).toBe("Beto\nAna");
  });

  it("deshacer después de quitar devuelve el nombre a su renglón", async () => {
    await cargar();
    await mostrarQr();
    h.escucha?.alNombre(1, "Ana");
    h.escucha?.alNombre(2, "Beto");
    h.escucha?.alNombre(3, "Carla");
    await vi.waitFor(() => expect(cuadro().value).toBe("Ana\nBeto\nCarla"));
    vi.useFakeTimers();
    const filaDeBeto = [...document.querySelectorAll("#sala-nombres li")].find(
      (li) => li.querySelector(".ss-nombre")?.textContent === "Beto",
    ) as HTMLElement;
    (filaDeBeto.querySelector("button") as HTMLButtonElement).click();
    expect(cuadro().value).toBe("Ana\nCarla");
    boton("sala-deshacer-b").click();
    expect(cuadro().value).toBe("Ana\nBeto\nCarla");
  });

  it("si el servicio no deja quitarlo, a los cinco segundos vuelve al cuadro y se avisa", async () => {
    await cargar();
    await mostrarQr();
    h.escucha?.alNombre(1, "Ana");
    await esperarNombre("Ana");
    h.quitarNombreEnSala.mockResolvedValueOnce(false);
    vi.useFakeTimers();
    (document.querySelector("#sala-nombres li button") as HTMLButtonElement).click();
    expect(cuadro().value).toBe("");
    await vi.advanceTimersByTimeAsync(5_000);
    expect(cuadro().value).toBe("Ana");
    expect(el("sala-error").textContent).toBe("No pudimos quitar el nombre.");
  });

  it("la cruz dice a quién quita", async () => {
    await cargar();
    await mostrarQr();
    h.escucha?.alNombre(1, "Ana");
    await esperarNombre("Ana");
    const q = document.querySelector("#sala-nombres li button") as HTMLButtonElement;
    expect(q.textContent).toBe("✕");
    expect(q.getAttribute("aria-label")).toBe("Quitar a Ana");
  });
});

describe("lo que se les dice a los celulares", () => {
  it("quien espera revisión, quien se quitó y quien trajo un enlace no están adentro, y cada cambio se avisa", async () => {
    await cargar();
    await mostrarQr();
    await vi.waitFor(() => expect(h.celulares).not.toBeNull());
    h.escucha?.alNombre(1, "Ana");
    h.escucha?.alNombre(2, "Beto");
    h.escucha?.alNombre(3, "pendejo");
    h.escucha?.alNombre(4, "mira malo.xyz");
    await vi.waitFor(() => expect([...(h.celulares?.quitados() ?? [])]).toEqual([4]));
    expect(h.celulares?.quienes().map((q) => [q.n, q.puesta, q.revisar])).toEqual([[1, true, false], [2, true, false], [3, false, true]]);
    h.alDia.mockClear();
    // En grande el más nuevo va primero: la primera cruz es la de Beto.
    (document.querySelector("#sala-nombres li button") as HTMLButtonElement).click();
    expect([...(h.celulares?.quitados() ?? [])]).toEqual([4, 2]);
    expect(h.alDia).toHaveBeenCalled();
    boton("sala-deshacer-b").click();
    expect([...(h.celulares?.quitados() ?? [])]).toEqual([4]);
  });

  it("si su nombre ya estaba escrito a mano, su celular lo sabe, también después de recargar, y quitarlo no saca a la otra persona", async () => {
    await cargar();
    await mostrarQr();
    await vi.waitFor(() => expect(h.celulares).not.toBeNull());
    const iguales = (): number[] => (h.celulares?.quienes() ?? []).filter((q) => q.aMano).map((q) => q.n);
    escriben("Juan\nNora");
    h.escucha?.alNombre(1, "Juan");
    h.escucha?.alNombre(2, "Beto");
    await esperarNombre("Beto");
    expect(iguales()).toEqual([1]);
    const guardado = sessionStorage.getItem("tinkazo.sala") ?? "", lista = cuadro().value;
    await cargar();
    sessionStorage.setItem("tinkazo.sala", guardado);
    cuadro().value = lista;
    h.celulares = null;
    document.dispatchEvent(new Event("tinkazo:stand"));
    h.escucha?.alNombre(1, "Juan");
    h.escucha?.alNombre(2, "Beto");
    h.escucha?.alNombre(3, "Carla");
    await esperarNombre("Carla");
    await vi.waitFor(() => expect(h.celulares).not.toBeNull());
    // De los que ya estaban al recargar no se sabe si alguien los escribió: ahí vale lo que se sabía antes.
    expect(iguales()).toEqual([1]);
    // Con la ronda en marcha corrige su nombre, como le pide su celular: en la que sigue juegan los dos.
    h.app.frozen = { names: ["Juan", "Nora", "Beto", "Carla"] };
    h.escucha?.alQuitado?.(1);
    h.escucha?.alNombre(4, "Juan Pérez");
    await vi.waitFor(() => expect(el("sala-nombres").textContent).toContain("Juan Pérez"));
    expect(iguales()).toEqual([]);
    expect(h.paraLaSiguiente?.()).toEqual({ quitar: [], sumar: ["Juan Pérez"] });
  });

  it("quien ya se había sumado con el QR anterior y escanea el nuevo no pasa por alguien escrito a mano", async () => {
    await cargar();
    await mostrarQr();
    h.escucha?.alNombre(1, "Ana");
    await esperarNombre("Ana");
    vi.useFakeTimers();
    boton("sala-cerrar").click();
    await vi.advanceTimersByTimeAsync(5_000);
    vi.useRealTimers();
    Object.assign(h, { celulares: null, escucha: null });
    await mostrarQr();
    await vi.waitFor(() => expect(h.celulares).not.toBeNull());
    h.escucha?.alNombre(1, "Ana");
    await vi.waitFor(() => expect(h.celulares?.quienes().map((q) => [q.n, q.aMano ?? false])).toEqual([[1, false]]));
  });

  it("al empezar con gente nueva, los de antes salen de la sala cuando ya no se puede deshacer: así se pueden anotar otra vez", async () => {
    await cargar();
    await mostrarQr();
    h.escucha?.alNombre(1, "Ana");
    h.escucha?.alNombre(2, "Beto");
    await esperarNombre("Beto");
    vi.useFakeTimers();
    boton("sala-nueva").click();
    await vi.advanceTimersByTimeAsync(4_000);
    expect(h.quitarNombreEnSala).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1_000);
    expect(h.quitarNombreEnSala.mock.calls.map((c: unknown[]) => c[1])).toEqual([1, 2]);
    // La sala avisa que salieron: no son quitados de la gente de ahora. Ana vuelve con otro número y entra.
    h.escucha?.alQuitado?.(1);
    expect([...(h.celulares?.quitados() ?? [])]).toEqual([]);
    vi.useRealTimers();
    h.escucha?.alNombre(3, "Ana");
    await esperarNombre("Ana");
  });

  it("si no se pudo sacar a los de antes, sigue probando hasta que salgan: mientras tanto no podían jugar otra vez", async () => {
    await cargar();
    await mostrarQr();
    h.escucha?.alNombre(1, "Ana");
    h.escucha?.alNombre(2, "Beto");
    await esperarNombre("Beto");
    vi.useFakeTimers();
    const pidio = (): unknown[] => h.quitarNombreEnSala.mock.calls.map((c: unknown[]) => c[1]);
    h.quitarNombreEnSala.mockResolvedValueOnce(true).mockResolvedValueOnce(false).mockResolvedValueOnce(false);
    boton("sala-nueva").click();
    await vi.advanceTimersByTimeAsync(5_000);
    expect(pidio()).toEqual([1, 2]);
    await vi.advanceTimersByTimeAsync(3_000);
    expect(pidio()).toEqual([1, 2, 2]);
    await vi.advanceTimersByTimeAsync(6_000);
    expect(pidio()).toEqual([1, 2, 2, 2]);
    await vi.advanceTimersByTimeAsync(120_000);
    expect(pidio()).toHaveLength(4);
  });

  it("si corrigieron su renglón a mano y manda otro nombre desde el celular, no queda dos veces", async () => {
    await cargar();
    await mostrarQr();
    h.escucha?.alNombre(1, "jose quispe");
    h.escucha?.alNombre(2, "Beto");
    await esperarNombre("Beto");
    cuadro().value = "José Quispe\nBeto";
    h.escucha?.alQuitado?.(1);
    expect(cuadro().value).toBe("Beto");
    h.escucha?.alNombre(3, "José Quispe Mamani");
    await esperarNombre("José Quispe Mamani");
    expect(cuadro().value).toBe("Beto\nJosé Quispe Mamani");
  });

  it("si la página se recarga antes de sacar un nombre, no vuelve a la lista y se saca al llegar", async () => {
    await cargar();
    sessionStorage.setItem("tinkazo.sala", JSON.stringify({ sala: SALA, dejados: [], archivados: [1], quitados: [2] }));
    document.dispatchEvent(new Event("tinkazo:stand"));
    for (const [n, nombre] of [[1, "Ana"], [2, "Beto"], [3, "Carla"]] as const) h.escucha?.alNombre(n, nombre);
    await esperarNombre("Carla");
    expect(cuadro().value).toBe("Carla");
    expect(h.quitarNombreEnSala.mock.calls.map((c: unknown[]) => c[1])).toEqual([1, 2]);
  });
});

describe("salir del stand con la sala", () => {
  it("salir del stand con un cierre esperando lo cierra ya", async () => {
    await cargar();
    await mostrarQr();
    vi.useFakeTimers();
    boton("sala-cerrar").click();
    expect(h.salir).not.toBeNull();
    const salio = await h.salir?.();
    expect(salio).toBe(true);
    expect(h.cerrarSala).toHaveBeenCalledTimes(1);
  });

  it("salir mientras se lee a los últimos cierra esa sala en el acto, y el QR no vuelve aunque la lectura falle después", async () => {
    await cargar();
    await mostrarQr();
    let contesta = (_: null): void => undefined;
    h.nombresEnSala.mockImplementationOnce(() => new Promise((r) => (contesta = r)));
    vi.useFakeTimers();
    boton("sala-cerrar").click();
    await vi.advanceTimersByTimeAsync(5_000);
    expect(h.cerrarSala).not.toHaveBeenCalled();
    expect(await h.salir?.()).toBe(true);
    expect(h.cerrarSala).toHaveBeenCalledTimes(1);
    expect(sessionStorage.getItem("tinkazo.sala")).toBeNull();
    contesta(null);
    await vi.advanceTimersByTimeAsync(0);
    expect([el("sala-abierta").hidden, sessionStorage.getItem("tinkazo.sala")]).toEqual([true, null]);
  });

  it("si al salir no se pudo cerrar la que se estaba cerrando, no se va y lo dice", async () => {
    await cargar();
    await mostrarQr();
    h.nombresEnSala.mockImplementationOnce(() => new Promise(() => undefined));
    h.cerrarSala.mockResolvedValueOnce(false);
    vi.useFakeTimers();
    boton("sala-cerrar").click();
    await vi.advanceTimersByTimeAsync(5_000);
    expect(await h.salir?.()).toBe(false);
    expect(el("sala-error").textContent).toBe("No pudimos cerrar el QR al salir.");
    expect(sessionStorage.getItem("tinkazo.sala")).toContain(SALA.id);
  });

  it("a quien borran de la lista a mano se le avisa ahora, y no si su nombre sigue en otro renglón", async () => {
    await cargar();
    await mostrarQr();
    h.escucha?.alNombre(1, "Ana");
    h.escucha?.alNombre(2, "Beto");
    await esperarNombre("Beto");
    // Baja aparte, con el primer QR.
    await vi.waitFor(() => expect(h.celulares).not.toBeNull());
    const borrados = (): number[] => (h.celulares?.quienes() ?? []).filter((q) => q.borrada).map((q) => q.n);
    expect(borrados()).toEqual([]);
    h.alDia.mockClear();
    escriben("Ana");
    await Promise.resolve();
    expect(h.alDia).toHaveBeenCalled();
    expect(borrados()).toEqual([2]);
    escriben("Ana\nCarla\nBeto");
    expect(borrados()).toEqual([]);
  });

  it("vaciar su renglón para escribirlo de nuevo no le dice a nadie que lo borraron, aunque en ese momento llegue otra persona, y dejarlo vacío sí", async () => {
    await cargar();
    await mostrarQr();
    h.escucha?.alNombre(1, "Ana");
    h.escucha?.alNombre(2, "Beto");
    await esperarNombre("Beto");
    await vi.waitFor(() => expect(h.celulares).not.toBeNull());
    const borrados = (): number[] => (h.celulares?.quienes() ?? []).filter((q) => q.borrada).map((q) => q.n);
    cuadro().focus();
    escriben("\nBeto");
    expect(borrados()).toEqual([]);
    h.escucha?.alNombre(3, "Nora");
    await esperarNombre("Nora");
    expect(borrados()).toEqual([]);
    escriben("Ana Paz\nBeto\nNora");
    expect([borrados(), h.celulares?.quienes().find((q) => q.n === 1)?.renglon]).toEqual([[], "Ana Paz"]);
    escriben("\nBeto\nNora");
    cuadro().blur();
    await vi.waitFor(() => expect(borrados()).toEqual([1]));
  });

  it("al volver a una sala con la lista guardada, los nombres que vuelven a llegar no se repiten", async () => {
    await cargar();
    sessionStorage.setItem("tinkazo.sala", JSON.stringify({ sala: SALA, dejados: [], archivados: [] }));
    cuadro().value = "Ana\nBeto";
    document.dispatchEvent(new Event("tinkazo:stand"));
    expect(h.escucha).not.toBeNull();
    h.escucha?.alNombre(1, "Ana");
    h.escucha?.alNombre(2, "Beto");
    h.escucha?.alNombre(3, "Carla");
    await vi.waitFor(() => expect(cuadro().value).toBe("Ana\nBeto\nCarla"));
  });

  it("al volver con la lista corregida a mano, el nombre de antes no entra otra vez al lado y el que se borró sigue afuera", async () => {
    await cargar();
    await mostrarQr();
    h.escucha?.alNombre(1, "Jaun Peres");
    h.escucha?.alNombre(3, "Nora");
    await esperarNombre("Nora");
    escriben("Juan Peres\nNora");
    escriben("Juan Perez\nNora");
    // A Nora la borran.
    escriben("Juan Perez");
    const guardado = sessionStorage.getItem("tinkazo.sala") ?? "";
    await cargar();
    sessionStorage.setItem("tinkazo.sala", guardado);
    cuadro().value = "Juan Perez";
    document.dispatchEvent(new Event("tinkazo:stand"));
    h.escucha?.alNombre(1, "Jaun Peres");
    h.escucha?.alNombre(3, "Nora");
    h.escucha?.alNombre(2, "Beto");
    await esperarNombre("Beto");
    expect(h.celulares?.quienes().map((q) => [q.n, q.renglon])).toEqual([[1, "Juan Perez"], [3, undefined], [2, "Beto"]]);
    expect(cuadro().value).toBe("Juan Perez\nBeto");
    h.escucha?.alQuitado?.(1);
    expect(cuadro().value).toBe("Beto");
  });

  it("con la escucha en vivo, una llegada nueva ya no la absorbe un renglón escrito a mano", async () => {
    await cargar();
    sessionStorage.setItem("tinkazo.sala", JSON.stringify({ sala: SALA, dejados: [], archivados: [] }));
    cuadro().value = "Ana";
    document.dispatchEvent(new Event("tinkazo:stand"));
    expect(h.escucha).not.toBeNull();

    h.escucha?.alEstado?.("en-vivo");
    h.escucha?.alNombre(1, "Ana");

    await vi.waitFor(() => expect(cuadro().value).toBe("Ana\nAna"));
    expect(el("sala-nombres").children).toHaveLength(1);
    expect(el("sala-nombres").textContent).not.toContain("repetido");
  });
});
