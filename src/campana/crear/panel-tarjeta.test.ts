// @vitest-environment jsdom
/**
 * La tarjeta para compartir la campaña, en el último paso de la página para armar campañas: un botón secundario, Compartir
 * tarjeta, que comparte la imagen como archivo con la hoja del sistema y la baja si el navegador no comparte. El dibujo
 * (`../tarjeta-para-compartir.ts`) va inyectado: acá se mira qué textos recibe y qué se hace con la imagen.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { validarCampanaParaFirmar } from "../../sala/validar-campana";
import type { TarjetaDeCampana } from "../tarjeta-para-compartir";
import { TEXTOS_CAMPANA } from "../textos";
import { TEXTOS_CREAR_CAMPANA } from "../textos-crear";
import { CLAVE_DE_GUARDADO, formularioInicial, type FormularioDeCampana } from "./estado";
import { type Creador, type DepsDelCreador, montarCreador, seBajaTrasFallar } from "./panel";

const AHORA = Date.UTC(2026, 10, 18, 15, 0);
const LA_PAZ = "America/La_Paz";
const EVENTO = "alcancia-andina-k3f9-2026-11-19-1000";
const h = vi.hoisted(() => ({ lang: "es" as "es" | "en" }));

const palabra = (idioma: "es" | "en", clave: string): string =>
  TEXTOS_CREAR_CAMPANA[idioma][clave] ?? TEXTOS_CAMPANA[idioma][clave] ?? (clave === "navMas" ? "Más" : clave);

let montados: Creador[] = [];

interface Mundo {
  creador: Creador;
  dibujadas: TarjetaDeCampana[];
  bajadas: Array<{ nombre: string; imagen: Blob }>;
  compartidas: File[];
}

/**
 * Cómo se porta el navegador al compartir: no sabe, comparte, no puede con ese archivo (y lo dice antes, o al compartir con un
 * TypeError), la persona cierra la hoja (AbortError), ya hay una hoja abierta (InvalidStateError), no deja porque se venció el
 * toque (NotAllowedError), el destino falla (DataError, como en Chrome de Android) o un navegador de una app tira un error común.
 */
type Compartir =
  | "no-sabe"
  | "comparte"
  | "no-puede"
  | "no-puede-al-compartir"
  | "cierra"
  | "hoja-abierta"
  | "no-deja"
  | "falla-el-destino"
  | "error-comun"
  /** Compartir que no termina nunca, uno que falla recién a los 30 segundos y uno en que la persona cierra la hoja a los 30. */
  | "nunca"
  | "falla-tarde"
  | "cierra-tarde";

/** El error que tira compartir en cada modo que falla. */
const ERROR_AL_COMPARTIR: Partial<Record<Compartir, () => Error>> = {
  cierra: () => new DOMException("cerró la hoja", "AbortError"),
  "hoja-abierta": () => new DOMException("ya hay una hoja abierta", "InvalidStateError"),
  "no-deja": () => new DOMException("sin toque", "NotAllowedError"),
  "no-puede-al-compartir": () => new TypeError("no puede con este archivo"),
  "falla-el-destino": () => new DOMException("el destino falló", "DataError"),
  "error-comun": () => new Error("algo falló en el navegador de la app"),
};

const PNG = new Blob(["png"], { type: "image/png" });

function crear(
  o: {
    cambios?: Partial<DepsDelCreador>;
    png?: Blob | null;
    compartir?: Compartir;
    sinTarjeta?: boolean;
    compu?: () => boolean;
    /** El dibujo de la tarjeta, para que una prueba decida cuándo termina. */
    dibujo?: () => Promise<Blob | null>;
    /** Cómo se baja la tarjeta, para que una prueba haga fallar la descarga. */
    bajar?: (nombre: string, imagen: Blob) => void;
  } = {},
): Mundo {
  document.body.innerHTML = '<span id="cmp-ejemplo" hidden></span><main id="ccp"></main>';
  const raiz = document.querySelector<HTMLElement>("#ccp") as HTMLElement;
  const dibujadas: TarjetaDeCampana[] = [];
  const bajadas: Mundo["bajadas"] = [];
  const compartidas: File[] = [];
  const modo = o.compartir ?? "no-sabe";
  const deps: DepsDelCreador = {
    tx: (clave) => palabra(h.lang, clave),
    dic: (idioma, clave) => palabra(idioma, clave),
    idioma: () => h.lang,
    ahora: () => AHORA,
    zona: LA_PAZ,
    almacen: localStorage,
    demo: false,
    sufijo: () => "k3f9",
    achicar: vi.fn(async () => ({ tipo: "image/png" as const, datos: "AAAA" })),
    leerArchivo: async () => "",
    validar: async (texto, ahora) => validarCampanaParaFirmar(texto, ahora),
    descargar: () => undefined,
    compartir:
      modo === "no-sabe"
        ? null
        : {
            puede: (archivo) => modo !== "no-puede" || archivo.type === "text/plain",
            enviar: async (archivo) => {
              if (modo === "nunca") return new Promise<boolean>(() => undefined);
              if (modo === "falla-tarde" || modo === "cierra-tarde") {
                const error = modo === "falla-tarde" ? new DOMException("el destino falló", "DataError") : new DOMException("cerró la hoja", "AbortError");
                return new Promise<boolean>((_, rechazar) => {
                  window.setTimeout(() => rechazar(error), 30_000);
                });
              }
              const error = ERROR_AL_COMPARTIR[modo];
              if (error) throw error();
              compartidas.push(archivo);
              return true;
            },
          },
    costo: () => null,
    origen: location.origin,
    tema: null,
    cuadro: (f) => f(),
    esperar: (f, ms) => {
      const temporizador = window.setTimeout(f, ms);
      return () => window.clearTimeout(temporizador);
    },
    escala: () => () => undefined,
    ...(o.sinTarjeta
      ? {}
      : {
          tarjeta: {
            dibujar: async (datos: TarjetaDeCampana) => {
              dibujadas.push(datos);
              if (o.dibujo) return o.dibujo();
              return o.png === undefined ? PNG : o.png;
            },
            bajar: o.bajar ?? ((nombre: string, imagen: Blob) => void bajadas.push({ nombre, imagen })),
            ...(o.compu ? { enLaCompu: o.compu } : {}),
          },
        }),
    ...o.cambios,
  };
  const creador = montarCreador(raiz, deps);
  montados.push(creador);
  return { creador, dibujadas, bajadas, compartidas };
}

const q = <T extends HTMLElement = HTMLElement>(selector: string): T => document.querySelector<T>(selector) as T;
const existe = (selector: string): boolean => document.querySelector(selector) !== null;
const clic = (id: string): void => q(`#${id}`).click();
const texto = (selector: string): string => q(selector).textContent ?? "";
const titulo = (): string => texto("#ccp-titulo");
const linea = (): string => texto(".ccp-lineas");

function escribir(id: string, valor: string): void {
  const campo = q<HTMLInputElement | HTMLTextAreaElement>(`#${id}`);
  campo.value = valor;
  campo.dispatchEvent(new Event("input", { bubbles: true }));
}

async function asentar(): Promise<void> {
  for (let i = 0; i < 20; i += 1) await Promise.resolve();
  await vi.advanceTimersByTimeAsync(0);
  for (let i = 0; i < 20; i += 1) await Promise.resolve();
}

/** Llena los cinco pasos y deja la página en el sexto. */
function llenarHastaElFinal(): void {
  escribir("ccp-nombre", "Alcancía Andina");
  clic("ccp-seguir");
  clic("ccp-monto-40");
  clic("ccp-ganan-mas");
  clic("ccp-ganan-mas");
  clic("ccp-seguir");
  clic("ccp-manana");
  escribir("ccp-lugar", "Hackathon");
  clic("ccp-seguir");
  clic("ccp-seguir");
  clic("ccp-seguir");
}

/** Un formulario completo, como lo guarda esta página, que arranca en el último paso. */
function sembrar(cambio: Partial<FormularioDeCampana> = {}): void {
  const f: FormularioDeCampana = {
    ...formularioInicial(LA_PAZ, "k3f9"),
    nombre: "Alcancía Andina",
    monto: 40,
    ganan: 3,
    fecha: "2026-11-19",
    lugar: "Hackathon",
    paso: 6,
    visitado: 6,
    ...cambio,
  };
  localStorage.setItem(CLAVE_DE_GUARDADO, JSON.stringify(f));
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(AHORA);
  localStorage.clear();
  h.lang = "es";
});
afterEach(() => {
  for (const c of montados) c.desmontar();
  montados = [];
  vi.restoreAllMocks();
  vi.useRealTimers();
  document.body.innerHTML = "";
});

describe("el botón de la tarjeta", () => {
  it("el último paso ofrece Compartir tarjeta, secundario y dentro del paso: la barra sigue con su único principal", () => {
    crear();
    llenarHastaElFinal();
    const boton = q<HTMLButtonElement>("#ccp-tarjeta");
    expect(boton.textContent).toBe("Compartir tarjeta");
    expect(boton.classList.contains("ccp-secundario")).toBe(true);
    expect(boton.classList.contains("primary")).toBe(false);
    expect(existe(".ccp-cuerpo #ccp-tarjeta")).toBe(true);
    expect(existe(".ccp-accion #ccp-tarjeta")).toBe(false);
    expect([...q(".ccp-botones").children].map((b) => b.id)).toEqual(["ccp-descargar"]);
    expect(document.querySelectorAll("button.primary")).toHaveLength(1);
  });

  it("va en el renglón de la marca, después del nombre, así se ve sin bajar: el resumen sigue en cuatro renglones", () => {
    crear();
    llenarHastaElFinal();
    const marca = q(".ccp-resumen-marca");
    expect([...marca.children].map((e) => e.id || e.className)).toEqual(["ccp-marca", "ccp-tarjeta"]);
    expect(marca.querySelector(".ccp-marca strong")?.textContent).toBe("Alcancía Andina");
    expect(document.querySelectorAll(".ccp-resumen")).toHaveLength(4);
    expect([...q(".ccp-cuerpo").children].at(-1)?.id).toBe("ccp-ver-vista");
  });

  it("con logo, el logo y el nombre van juntos, y el botón después", () => {
    sembrar({ logo: { tipo: "image/png", datos: "AAAA" } });
    crear();
    expect([...q(".ccp-marca").children].map((e) => e.tagName)).toEqual(["IMG", "STRONG"]);
    expect(q(".ccp-marca").nextElementSibling?.id).toBe("ccp-tarjeta");
  });

  it("en inglés dice Share the card", () => {
    h.lang = "en";
    crear();
    llenarHastaElFinal();
    expect(texto("#ccp-tarjeta")).toBe("Share the card");
  });

  it("no está en los pasos de antes", () => {
    crear();
    for (let paso = 1; paso <= 5; paso += 1) {
      expect(existe("#ccp-tarjeta"), `paso ${paso}`).toBe(false);
      if (paso === 1) escribir("ccp-nombre", "Alcancía Andina");
      if (paso === 2) clic("ccp-monto-40");
      if (paso === 3) {
        clic("ccp-manana");
        escribir("ccp-lugar", "Hackathon");
      }
      clic("ccp-seguir");
    }
    expect(existe("#ccp-tarjeta")).toBe(true);
  });

  it("sin la tarjeta en lo que recibe la página, el último paso es el de siempre", () => {
    crear({ sinTarjeta: true });
    llenarHastaElFinal();
    expect(existe("#ccp-tarjeta")).toBe(false);
  });
});

describe("compartir la tarjeta", () => {
  it("con un navegador que comparte archivos, comparte la imagen PNG con el nombre del evento y no la baja", async () => {
    const m = crear({ compartir: "comparte" });
    llenarHastaElFinal();
    clic("ccp-tarjeta");
    await asentar();
    expect(m.compartidas).toHaveLength(1);
    expect(m.compartidas[0]?.type).toBe("image/png");
    expect(m.compartidas[0]?.name).toBe(`${EVENTO}.png`);
    expect(m.bajadas).toHaveLength(0);
  });

  it("si el navegador no sabe compartir, la baja con el mismo nombre", async () => {
    const m = crear();
    llenarHastaElFinal();
    clic("ccp-tarjeta");
    await asentar();
    expect(m.bajadas.map((b) => b.nombre)).toEqual([`${EVENTO}.png`]);
    expect(m.bajadas[0]?.imagen.type).toBe("image/png");
  });

  it("si el navegador no puede compartir una imagen, la baja", async () => {
    const m = crear({ compartir: "no-puede" });
    llenarHastaElFinal();
    clic("ccp-tarjeta");
    await asentar();
    expect(m.compartidas).toHaveLength(0);
    expect(m.bajadas).toHaveLength(1);
  });

  it("si el navegador no deja compartir (por ejemplo, porque se venció el toque), la baja", async () => {
    const m = crear({ compartir: "no-deja" });
    llenarHastaElFinal();
    clic("ccp-tarjeta");
    await asentar();
    expect(m.bajadas).toHaveLength(1);
  });

  it("si la persona cierra la hoja de compartir, no pasa nada más", async () => {
    const m = crear({ compartir: "cierra" });
    llenarHastaElFinal();
    clic("ccp-tarjeta");
    await asentar();
    expect(m.bajadas).toHaveLength(0);
    expect(linea()).not.toContain("Algo no salió");
  });

  it("si la imagen no sale, lo dice en la barra y no comparte ni baja nada", async () => {
    const m = crear({ compartir: "comparte", png: null });
    llenarHastaElFinal();
    clic("ccp-tarjeta");
    await asentar();
    expect(linea()).toBe("Algo no salió. Probá de nuevo.");
    expect(m.compartidas).toHaveLength(0);
    expect(m.bajadas).toHaveLength(0);
  });

  it("con algo que falta lleva a ese paso con su línea y no dibuja nada", async () => {
    sembrar({ lugar: "" });
    const m = crear();
    expect(titulo()).toBe("Mandala a Tinkazo");
    clic("ccp-tarjeta");
    await asentar();
    expect(titulo()).toBe("Cuándo");
    expect(linea()).toBe("Escribí el lugar o el evento.");
    expect(m.dibujadas).toHaveLength(0);
    expect(m.bajadas).toHaveLength(0);
  });

  it("se empieza a dibujar al llegar al último paso, y el botón usa esa misma imagen mientras nada cambie", async () => {
    const m = crear();
    llenarHastaElFinal();
    await asentar();
    expect(m.dibujadas).toHaveLength(1);
    clic("ccp-tarjeta");
    await asentar();
    clic("ccp-tarjeta");
    await asentar();
    expect(m.dibujadas).toHaveLength(1);
    expect(m.bajadas).toHaveLength(2);
    // En otro idioma es otra tarjeta.
    h.lang = "en";
    m.creador.pintar();
    await asentar();
    expect(m.dibujadas).toHaveLength(2);
  });

  it("también en la demostración, que no guarda nada", async () => {
    const m = crear({ cambios: { demo: true } });
    clic("ccp-ir-6");
    clic("ccp-tarjeta");
    await asentar();
    expect(m.bajadas).toHaveLength(1);
    expect(m.dibujadas.at(-1)?.marca).toBe("Alcancía Andina");
    expect(localStorage.length).toBe(0);
  });
});

describe("un toque doble y lo que falla al compartir", () => {
  /** Un dibujo que termina cuando la prueba lo suelta. */
  function dibujoEnEspera(): { dibujo: () => Promise<Blob | null>; soltar: () => void } {
    let soltar: () => void = () => undefined;
    const espera = new Promise<Blob | null>((r) => {
      soltar = () => r(PNG);
    });
    return { dibujo: () => espera, soltar: () => soltar() };
  }
  const ocupado = (): { ocupado: string | null; apagado: boolean } => {
    const b = q<HTMLButtonElement>("#ccp-tarjeta");
    return { ocupado: b.getAttribute("aria-busy"), apagado: b.disabled };
  };

  it("mientras comparte, el botón queda ocupado y apagado, y un toque doble comparte una sola vez", async () => {
    const espera = dibujoEnEspera();
    const m = crear({ compartir: "comparte", dibujo: espera.dibujo });
    llenarHastaElFinal();
    clic("ccp-tarjeta");
    clic("ccp-tarjeta");
    await asentar();
    expect(ocupado()).toEqual({ ocupado: "true", apagado: true });
    espera.soltar();
    await asentar();
    expect(m.compartidas).toHaveLength(1);
    expect(ocupado()).toEqual({ ocupado: null, apagado: false });
  });

  it("en la compu, un toque doble baja una sola vez", async () => {
    const espera = dibujoEnEspera();
    const m = crear({ compu: () => true, dibujo: espera.dibujo });
    llenarHastaElFinal();
    clic("ccp-tarjeta");
    clic("ccp-tarjeta");
    espera.soltar();
    await asentar();
    expect(m.bajadas).toHaveLength(1);
  });

  it("si el paso se vuelve a pintar mientras tanto, el botón nuevo sigue ocupado hasta que termina", async () => {
    const espera = dibujoEnEspera();
    const m = crear({ compartir: "comparte", dibujo: espera.dibujo });
    llenarHastaElFinal();
    clic("ccp-tarjeta");
    await asentar();
    h.lang = "en";
    m.creador.pintar();
    expect(ocupado()).toEqual({ ocupado: "true", apagado: true });
    clic("ccp-tarjeta");
    espera.soltar();
    await asentar();
    expect(m.compartidas).toHaveLength(1);
    expect(ocupado()).toEqual({ ocupado: null, apagado: false });
  });

  it("si bajar la tarjeta falla, la barra dice el error de siempre, el botón se suelta y otro toque vuelve a intentar", async () => {
    let falla = true;
    const bajadas: string[] = [];
    crear({
      compu: () => true,
      bajar: (nombre) => {
        if (falla) throw new Error("el navegador no dejó bajar");
        bajadas.push(nombre);
      },
    });
    llenarHastaElFinal();
    clic("ccp-tarjeta");
    await asentar();
    expect(linea()).toBe("Algo no salió. Probá de nuevo.");
    expect(ocupado()).toEqual({ ocupado: null, apagado: false });
    falla = false;
    clic("ccp-tarjeta");
    await asentar();
    expect(bajadas).toHaveLength(1);
    expect(linea()).toBe("Tarjeta bajada.");
  });

  it("en el celular, si compartir falla y bajarla también, la barra dice el error de siempre", async () => {
    crear({
      compartir: "no-deja",
      bajar: () => {
        throw new Error("el navegador no dejó bajar");
      },
    });
    llenarHastaElFinal();
    clic("ccp-tarjeta");
    await asentar();
    expect(linea()).toBe("Algo no salió. Probá de nuevo.");
    expect(ocupado()).toEqual({ ocupado: null, apagado: false });
  });

  it("el foco vuelve al botón al terminar, si estaba ahí", async () => {
    crear({ compartir: "comparte" });
    llenarHastaElFinal();
    q<HTMLButtonElement>("#ccp-tarjeta").focus();
    clic("ccp-tarjeta");
    await asentar();
    expect(document.activeElement?.id).toBe("ccp-tarjeta");
  });

  it.each([
    ["el destino falla (DataError, Chrome de Android)", "falla-el-destino"],
    ["no puede con el archivo al intentarlo (TypeError)", "no-puede-al-compartir"],
    ["no deja porque se venció el toque (NotAllowedError)", "no-deja"],
    ["un navegador de una app tira un error común", "error-comun"],
  ] as const)("si compartir falla porque %s, la baja y avisa", async (_n, modo) => {
    const m = crear({ compartir: modo });
    llenarHastaElFinal();
    clic("ccp-tarjeta");
    await asentar();
    expect(m.bajadas).toHaveLength(1);
    expect(linea()).toBe("Tarjeta bajada.");
  });

  it.each([
    ["la persona cerró la hoja (AbortError)", "cierra"],
    ["ya había una hoja abierta (InvalidStateError)", "hoja-abierta"],
  ] as const)("si compartir falla porque %s, no la baja", async (_n, modo) => {
    const m = crear({ compartir: modo });
    llenarHastaElFinal();
    clic("ccp-tarjeta");
    await asentar();
    expect(m.bajadas).toHaveLength(0);
    expect(linea()).not.toContain("Tarjeta bajada");
    expect(ocupado()).toEqual({ ocupado: null, apagado: false });
  });

  it("se baja con cualquier error al compartir, salvo AbortError e InvalidStateError", () => {
    expect(seBajaTrasFallar(new DOMException("cerró la hoja", "AbortError"))).toBe(false);
    expect(seBajaTrasFallar(new DOMException("ya hay una hoja abierta", "InvalidStateError"))).toBe(false);
    expect(seBajaTrasFallar(new DOMException("el destino falló", "DataError"))).toBe(true);
    expect(seBajaTrasFallar(new TypeError("no puede con este archivo"))).toBe(true);
    expect(seBajaTrasFallar(new DOMException("sin toque", "NotAllowedError"))).toBe(true);
    expect(seBajaTrasFallar(new Error("algo falló"))).toBe(true);
    expect(seBajaTrasFallar("un texto")).toBe(true);
    expect(seBajaTrasFallar(null)).toBe(true);
  });
});

describe("el botón no queda trabado si compartir no termina", () => {
  const ocupado = (): { ocupado: string | null; apagado: boolean } => {
    const b = q<HTMLButtonElement>("#ccp-tarjeta");
    return { ocupado: b.getAttribute("aria-busy"), apagado: b.disabled };
  };
  const OCUPADO = { ocupado: "true", apagado: true };
  const LIBRE = { ocupado: null, apagado: false };
  /** La página se va de la vista o vuelve, como cuando se abre la hoja de compartir y se cierra. */
  function visibilidad(estado: "hidden" | "visible"): void {
    Object.defineProperty(document, "visibilityState", { value: estado, configurable: true });
    document.dispatchEvent(new Event("visibilitychange"));
  }
  afterEach(() => {
    Reflect.deleteProperty(document, "visibilityState");
  });

  it("si compartir no termina nunca, a los 20 segundos el botón se suelta, sin bajar nada", async () => {
    const m = crear({ compartir: "nunca" });
    llenarHastaElFinal();
    clic("ccp-tarjeta");
    await asentar();
    expect(ocupado()).toEqual(OCUPADO);
    await vi.advanceTimersByTimeAsync(19_999);
    expect(ocupado()).toEqual(OCUPADO);
    await vi.advanceTimersByTimeAsync(1);
    expect(ocupado()).toEqual(LIBRE);
    expect(m.bajadas).toHaveLength(0);
    expect(linea()).not.toContain("Tarjeta bajada");
  });

  it("el tope de 20 segundos es solo de la hoja: un dibujo lento no se corta, y a los 25 termina y comparte", async () => {
    const m = crear({ compartir: "comparte", dibujo: () => new Promise((r) => window.setTimeout(() => r(PNG), 25_000)) });
    llenarHastaElFinal();
    clic("ccp-tarjeta");
    await vi.advanceTimersByTimeAsync(20_000);
    expect(ocupado()).toEqual(OCUPADO);
    expect(linea()).not.toContain("Algo no salió");
    await vi.advanceTimersByTimeAsync(5_000);
    expect(m.compartidas).toHaveLength(1);
    expect(ocupado()).toEqual(LIBRE);
  });

  it("si el dibujo no termina nunca, a los 60 segundos dice Algo no salió y suelta el botón", async () => {
    const m = crear({ compu: () => true, dibujo: () => new Promise(() => undefined) });
    llenarHastaElFinal();
    clic("ccp-tarjeta");
    await vi.advanceTimersByTimeAsync(59_999);
    expect(ocupado()).toEqual(OCUPADO);
    await vi.advanceTimersByTimeAsync(1);
    expect(ocupado()).toEqual(LIBRE);
    expect(linea()).toBe("Algo no salió. Probá de nuevo.");
    expect(m.bajadas).toHaveLength(0);
  });

  it("pasados los 60 segundos, el dibujo colgado se olvida y Probá de nuevo dibuja otra vez de verdad", async () => {
    // El primer dibujo no termina nunca. El segundo sale enseguida.
    let dibujos = 0;
    const m = crear({
      compu: () => true,
      dibujo: () => (++dibujos === 1 ? new Promise<Blob | null>(() => undefined) : Promise.resolve(PNG)),
    });
    llenarHastaElFinal();
    clic("ccp-tarjeta");
    await vi.advanceTimersByTimeAsync(60_000);
    expect(linea()).toBe("Algo no salió. Probá de nuevo.");
    // Al pintarse otra vez, el paso ya pidió un dibujo nuevo: no el colgado.
    expect(m.dibujadas).toHaveLength(2);
    clic("ccp-tarjeta");
    await asentar();
    expect(m.bajadas).toHaveLength(1);
    expect(linea()).toBe("Tarjeta bajada.");
  });

  it("volver la página a la vista mientras se dibuja no suelta el botón: eso es solo con la hoja abierta", async () => {
    const m = crear({ compartir: "comparte", dibujo: () => new Promise((r) => window.setTimeout(() => r(PNG), 5_000)) });
    llenarHastaElFinal();
    clic("ccp-tarjeta");
    await asentar();
    visibilidad("hidden");
    visibilidad("visible");
    expect(ocupado()).toEqual(OCUPADO);
    await vi.advanceTimersByTimeAsync(5_000);
    expect(m.compartidas).toHaveLength(1);
  });

  it("al volver la página a la vista el botón se suelta, y si después compartir falla (DataError a los 30 s), igual la baja y avisa", async () => {
    const m = crear({ compartir: "falla-tarde" });
    llenarHastaElFinal();
    clic("ccp-tarjeta");
    await asentar();
    // Que la página se vaya de la vista (se abrió la hoja) no lo suelta: lo suelta volver.
    visibilidad("hidden");
    expect(ocupado()).toEqual(OCUPADO);
    visibilidad("visible");
    expect(ocupado()).toEqual(LIBRE);
    // Soltar el botón no descarta el resultado: el error llega a los 30 segundos, y la tarjeta se baja igual.
    await vi.advanceTimersByTimeAsync(30_000);
    expect(m.bajadas).toHaveLength(1);
    expect(linea()).toBe("Tarjeta bajada.");
  });

  it("también si el error llega después del tope de 20 segundos, con la persona todavía en la hoja", async () => {
    const m = crear({ compartir: "falla-tarde" });
    llenarHastaElFinal();
    clic("ccp-tarjeta");
    await vi.advanceTimersByTimeAsync(20_000);
    expect(ocupado()).toEqual(LIBRE);
    await vi.advanceTimersByTimeAsync(10_000);
    expect(m.bajadas).toHaveLength(1);
    expect(linea()).toBe("Tarjeta bajada.");
  });

  it("si lo que llega tarde es que la persona cerró la hoja (AbortError), no pasa nada", async () => {
    const m = crear({ compartir: "cierra-tarde" });
    llenarHastaElFinal();
    clic("ccp-tarjeta");
    await asentar();
    visibilidad("hidden");
    visibilidad("visible");
    await vi.advanceTimersByTimeAsync(30_000);
    expect(m.bajadas).toHaveLength(0);
    expect(linea()).not.toContain("Tarjeta bajada");
  });

  /** Un compartir que, en la primera llamada, falla a los 30 segundos, y en las siguientes hace lo que diga `despues`. */
  function primeroFallaTarde(despues: (archivo: File) => Promise<boolean>) {
    let llamadas = 0;
    return vi.fn(async (archivo: File) => {
      llamadas += 1;
      if (llamadas > 1) return despues(archivo);
      return new Promise<boolean>((_, rechazar) => {
        window.setTimeout(() => rechazar(new DOMException("el destino falló", "DataError")), 30_000);
      });
    });
  }

  it("si un intento más nuevo ya compartió bien, el viejo que falla después no baja ni avisa", async () => {
    const compartidas: File[] = [];
    const enviar = primeroFallaTarde(async (archivo) => {
      compartidas.push(archivo);
      return true;
    });
    const m = crear({ cambios: { compartir: { puede: () => true, enviar } } });
    llenarHastaElFinal();
    clic("ccp-tarjeta");
    await asentar();
    visibilidad("hidden");
    visibilidad("visible");
    clic("ccp-tarjeta");
    await asentar();
    expect(compartidas).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(30_000);
    expect(m.bajadas).toHaveLength(0);
    expect(linea()).not.toContain("Tarjeta bajada");
  });

  it("si un intento más nuevo ya bajó la tarjeta, el viejo que falla después no la baja otra vez", async () => {
    const enviar = primeroFallaTarde(async () => {
      throw new DOMException("sin toque", "NotAllowedError");
    });
    const m = crear({ cambios: { compartir: { puede: () => true, enviar } } });
    llenarHastaElFinal();
    clic("ccp-tarjeta");
    await asentar();
    visibilidad("hidden");
    visibilidad("visible");
    clic("ccp-tarjeta");
    await asentar();
    expect(m.bajadas).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(30_000);
    expect(m.bajadas).toHaveLength(1);
  });

  it("un intento viejo que falla mientras uno más nuevo está en curso no baja ni avisa", async () => {
    // El primero falla a los 30 segundos. El segundo, con la hoja abierta, no termina.
    let llamadas = 0;
    const enviar = vi.fn(async () => {
      llamadas += 1;
      if (llamadas > 1) return new Promise<boolean>(() => undefined);
      return new Promise<boolean>((_, rechazar) => {
        window.setTimeout(() => rechazar(new DOMException("el destino falló", "DataError")), 30_000);
      });
    });
    const m = crear({ cambios: { compartir: { puede: () => true, enviar } } });
    llenarHastaElFinal();
    clic("ccp-tarjeta");
    await asentar();
    visibilidad("hidden");
    visibilidad("visible");
    clic("ccp-tarjeta");
    await asentar();
    expect(enviar).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(30_000);
    expect(m.bajadas).toHaveLength(0);
    expect(linea()).not.toContain("Tarjeta bajada");
  });

  /** El reloj de la página, que anota cada espera que se pide y si se canceló. */
  function relojQueAnota(): { esperar: DepsDelCreador["esperar"]; pendientes: (ms: number) => number } {
    const esperas: Array<{ ms: number; cancelada: boolean }> = [];
    return {
      esperar: (f, ms) => {
        const espera = { ms, cancelada: false };
        esperas.push(espera);
        const temporizador = window.setTimeout(f, ms);
        return () => {
          espera.cancelada = true;
          window.clearTimeout(temporizador);
        };
      },
      pendientes: (ms) => esperas.filter((e) => e.ms === ms && !e.cancelada).length,
    };
  }

  it.each([
    ["con la hoja abierta", { compartir: "nunca" as const }, 20_000],
    ["mientras se dibuja", { compartir: "comparte" as const, dibujo: () => new Promise<Blob | null>(() => undefined) }, 60_000],
  ])("al desmontar %s, el intento se suelta: no quedan relojes ni oyentes", async (_n, o, tope) => {
    const reloj = relojQueAnota();
    const m = crear({ ...o, cambios: { esperar: reloj.esperar } });
    llenarHastaElFinal();
    await asentar();
    const agregar = vi.spyOn(document, "addEventListener");
    const quitar = vi.spyOn(document, "removeEventListener");
    clic("ccp-tarjeta");
    await asentar();
    expect(reloj.pendientes(tope)).toBe(1);
    m.creador.desmontar();
    montados = montados.filter((c) => c !== m.creador);
    expect(reloj.pendientes(20_000)).toBe(0);
    expect(reloj.pendientes(60_000)).toBe(0);
    const deLaVista = (llamadas: unknown[][]): unknown[] => llamadas.filter(([tipo]) => tipo === "visibilitychange").map(([, oyente]) => oyente);
    for (const oyente of deLaVista(agregar.mock.calls)) expect(deLaVista(quitar.mock.calls)).toContain(oyente);
  });

  it("un armador desmontado no toca el botón de otro montado después", async () => {
    // El primero queda con la hoja abierta y falla a los 30 segundos, ya desmontado.
    const a = crear({ compartir: "falla-tarde" });
    llenarHastaElFinal();
    clic("ccp-tarjeta");
    await asentar();
    a.creador.desmontar();
    montados = montados.filter((c) => c !== a.creador);
    // El segundo abre lo que el primero guardó, ya en el último paso, y dibuja sin terminar: su botón queda ocupado, sin tope de
    // 20 segundos.
    crear({ compu: () => true, dibujo: () => new Promise(() => undefined) });
    expect(titulo()).toBe("Mandala a Tinkazo");
    clic("ccp-tarjeta");
    await asentar();
    expect(ocupado()).toEqual(OCUPADO);
    await vi.advanceTimersByTimeAsync(35_000);
    expect(ocupado()).toEqual(OCUPADO);
    expect(a.bajadas).toHaveLength(0);
    expect(linea()).not.toContain("Tarjeta bajada");
  });

  it("suelto el botón, un toque nuevo vuelve a intentar", async () => {
    // El primer intento no termina, el segundo comparte.
    let termina = false;
    const enviados: File[] = [];
    const enviar = vi.fn(async (archivo: File) => {
      if (!termina) return new Promise<boolean>(() => undefined);
      enviados.push(archivo);
      return true;
    });
    crear({ cambios: { compartir: { puede: () => true, enviar } } });
    llenarHastaElFinal();
    clic("ccp-tarjeta");
    await vi.advanceTimersByTimeAsync(20_000);
    termina = true;
    clic("ccp-tarjeta");
    await asentar();
    expect(enviar).toHaveBeenCalledTimes(2);
    expect(enviados).toHaveLength(1);
  });
});

describe("el aviso de la tarjeta bajada", () => {
  const SIEMPRE = "Todavía no está activa. Mandala antes de las 10:00 y te la activamos.";

  it("al bajarla, la barra dice Tarjeta bajada un rato, y después vuelve la línea de siempre", async () => {
    crear({ compu: () => true });
    llenarHastaElFinal();
    expect(linea()).toBe(SIEMPRE);
    clic("ccp-tarjeta");
    await asentar();
    expect(linea()).toBe("Tarjeta bajada.");
    expect(q(".ccp-lineas p").classList.contains("ccp-error")).toBe(false);
    await vi.advanceTimersByTimeAsync(4000);
    expect(linea()).toBe(SIEMPRE);
  });

  it("en inglés dice Card downloaded", async () => {
    h.lang = "en";
    crear({ compu: () => true });
    llenarHastaElFinal();
    clic("ccp-tarjeta");
    await asentar();
    expect(linea()).toBe("Card downloaded.");
  });

  it("también cuando la baja porque el navegador no pudo compartirla", async () => {
    crear({ compartir: "no-deja" });
    llenarHastaElFinal();
    clic("ccp-tarjeta");
    await asentar();
    expect(linea()).toBe("Tarjeta bajada.");
  });

  it("al compartirla no dice nada: la hoja de compartir ya es la señal", async () => {
    crear({ compartir: "comparte" });
    llenarHastaElFinal();
    clic("ccp-tarjeta");
    await asentar();
    expect(linea()).toBe(SIEMPRE);
  });

  it("si se toca otra cosa, el aviso se va", async () => {
    crear({ compu: () => true });
    llenarHastaElFinal();
    clic("ccp-tarjeta");
    await asentar();
    clic("ccp-ir-5");
    clic("ccp-ir-6");
    expect(linea()).toBe(SIEMPRE);
  });

  it("si la barra tenía un error de antes, se va: un error y Tarjeta bajada no conviven", async () => {
    let veces = 0;
    crear({ compu: () => true, dibujo: async () => (++veces === 1 ? null : PNG) });
    llenarHastaElFinal();
    clic("ccp-tarjeta");
    await asentar();
    expect(linea()).toBe("Algo no salió. Probá de nuevo.");
    clic("ccp-tarjeta");
    await asentar();
    expect(linea()).toBe("Tarjeta bajada.");
    expect(document.querySelectorAll(".ccp-lineas .ccp-error")).toHaveLength(0);
  });

  it("al bajar la campaña después, la línea es la de la campaña bajada", async () => {
    crear({ compu: () => true });
    llenarHastaElFinal();
    clic("ccp-tarjeta");
    await asentar();
    clic("ccp-descargar");
    await asentar();
    expect(linea()).toBe("Listo. Mandásela a Tinkazo para que la active.");
  });
});

describe("en una compu la tarjeta se baja", () => {
  it("el botón dice Bajar tarjeta y baja la imagen directo, aunque el navegador sepa compartir", async () => {
    const m = crear({ compu: () => true, compartir: "comparte" });
    llenarHastaElFinal();
    expect(texto("#ccp-tarjeta")).toBe("Bajar tarjeta");
    expect(q("#ccp-tarjeta").classList.contains("primary")).toBe(false);
    clic("ccp-tarjeta");
    await asentar();
    expect(m.compartidas).toHaveLength(0);
    expect(m.bajadas.map((b) => b.nombre)).toEqual([`${EVENTO}.png`]);
  });

  it("en inglés dice Download the card", () => {
    h.lang = "en";
    crear({ compu: () => true });
    llenarHastaElFinal();
    expect(texto("#ccp-tarjeta")).toBe("Download the card");
  });

  it("con pantalla táctil dice Compartir tarjeta y comparte", async () => {
    const m = crear({ compu: () => false, compartir: "comparte" });
    llenarHastaElFinal();
    expect(texto("#ccp-tarjeta")).toBe("Compartir tarjeta");
    clic("ccp-tarjeta");
    await asentar();
    expect(m.compartidas).toHaveLength(1);
    expect(m.bajadas).toHaveLength(0);
  });

  it("el rótulo se decide al pintar el paso: el toque hace lo que dice el botón hasta que se pinta de nuevo", async () => {
    let compu = true;
    const m = crear({ compu: () => compu, compartir: "comparte" });
    llenarHastaElFinal();
    expect(texto("#ccp-tarjeta")).toBe("Bajar tarjeta");
    compu = false;
    clic("ccp-tarjeta");
    await asentar();
    expect(m.bajadas).toHaveLength(1);
    expect(m.compartidas).toHaveLength(0);
    m.creador.pintar();
    expect(texto("#ccp-tarjeta")).toBe("Compartir tarjeta");
    clic("ccp-tarjeta");
    await asentar();
    expect(m.compartidas).toHaveLength(1);
  });
});

describe("lo que dice la tarjeta", () => {
  it("en español: la marca, el premio, que es gratis, el lugar, el día, las horas y su zona, y cómo anotarse", async () => {
    const m = crear();
    llenarHastaElFinal();
    await asentar();
    expect(m.dibujadas.at(-1)).toEqual({
      marca: "Alcancía Andina",
      color: null,
      logo: null,
      rotulo: "Sorteo",
      premio: "3 premios de 40 dólares digitales",
      gratis: "Participar es gratis",
      lugar: "Hackathon",
      dia: "Jueves, 19 de noviembre",
      horas: "De 10:00 a 18:00. Sorteo a las 18:30.",
      zona: "Horas de La Paz",
      anotarse: "Anotate en el lugar, escaneando el QR que se muestra ahí.",
    });
  });

  it("en inglés, la misma campaña en inglés", async () => {
    h.lang = "en";
    const m = crear();
    llenarHastaElFinal();
    await asentar();
    expect(m.dibujadas.at(-1)).toMatchObject({
      rotulo: "Draw",
      premio: "3 prizes of 40 digital dollars",
      gratis: "Taking part is free",
      dia: "Thursday, November 19",
      horas: "From 10:00 to 18:00. Draw at 18:30.",
      zona: "Times in La Paz",
      anotarse: "Sign up at the venue by scanning the QR code shown there.",
    });
  });

  it("lleva el color y el logo de la marca", async () => {
    const logo = { tipo: "image/png" as const, datos: "AAAA" };
    sembrar({ color: "azul", logo });
    const m = crear();
    await asentar();
    expect(m.dibujadas.at(-1)).toMatchObject({ color: "azul", logo });
  });

  it("con el premio en mano dice el premio escrito y para cuántas personas", async () => {
    const m = crear({ cambios: { identidad: "persona" } });
    escribir("ccp-nombre", "Alcancía Andina");
    clic("ccp-seguir");
    escribir("ccp-premio-mano", "Auriculares");
    clic("ccp-ganan-mas");
    clic("ccp-ganan-mas");
    clic("ccp-seguir");
    clic("ccp-manana");
    escribir("ccp-lugar", "Hackathon");
    clic("ccp-seguir");
    clic("ccp-seguir");
    clic("ccp-seguir");
    await asentar();
    expect(m.dibujadas.at(-1)?.premio).toBe("Auriculares, para 3 personas");
  });
});
