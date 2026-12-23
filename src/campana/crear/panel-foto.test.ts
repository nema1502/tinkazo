// @vitest-environment jsdom
/**
 * Compartir la campaña para anunciarla, desde el último paso de la página para armarla: un botón secundario que abre la pantalla de
 * compartir (`ui/pantalla-compartir.ts`, con sus propias pruebas) con las dos fotos y su línea, y le pide que haga sola lo del botón:
 * la hoja del celular o la foto bajada, con el mismo toque de siempre. El dibujo (`../foto-de-campana.ts`) y la pantalla van
 * inyectados: acá se mira qué textos recibe la foto y qué recibe la pantalla.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { validarCampanaParaFirmar } from "../../sala/validar-campana";
import type { DatosDeLaFotoDeCampana } from "../foto-de-campana";
import { TEXTOS_CAMPANA } from "../textos";
import { TEXTOS_CREAR_CAMPANA } from "../textos-crear";
import { CLAVE_DE_GUARDADO, formularioInicial, type FormularioDeCampana } from "./estado";
import { type Creador, type DepsDelCreador, montarCreador } from "./panel";

const AHORA = Date.UTC(2026, 10, 18, 15, 0);
const LA_PAZ = "America/La_Paz";
const EVENTO = "alcancia-andina-k3f9-2026-11-19-1000";
const h = vi.hoisted(() => ({ lang: "es" as "es" | "en" }));

const palabra = (idioma: "es" | "en", clave: string): string =>
  TEXTOS_CREAR_CAMPANA[idioma][clave] ?? TEXTOS_CAMPANA[idioma][clave] ?? (clave === "navMas" ? "Más" : clave);

let montados: Creador[] = [];

type Abierta = Parameters<NonNullable<DepsDelCreador["foto"]>["abrir"]>[0];

interface Mundo {
  creador: Creador;
  /** Lo que se pidió dibujar, en orden: los textos y la forma. */
  dibujadas: DatosDeLaFotoDeCampana[];
  formas: string[];
  abiertas: Abierta[];
}

const PNG = new Blob(["png"], { type: "image/png" });

function crear(o: { cambios?: Partial<DepsDelCreador>; png?: Blob | null; sinFoto?: boolean; alAbrir?: () => Promise<void> } = {}): Mundo {
  document.body.innerHTML = '<span id="cmp-ejemplo" hidden></span><main id="ccp"></main>';
  const raiz = document.querySelector<HTMLElement>("#ccp") as HTMLElement;
  const dibujadas: DatosDeLaFotoDeCampana[] = [];
  const formas: string[] = [];
  const abiertas: Abierta[] = [];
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
    compartir: null,
    costo: () => null,
    origen: location.origin,
    tema: null,
    cuadro: (f) => f(),
    esperar: (f, ms) => {
      const temporizador = window.setTimeout(f, ms);
      return () => window.clearTimeout(temporizador);
    },
    escala: () => () => undefined,
    ...(o.sinFoto
      ? {}
      : {
          foto: {
            dibujar: async (datos: DatosDeLaFotoDeCampana, forma: "cuadrada" | "vertical") => {
              dibujadas.push(datos);
              formas.push(forma);
              return o.png === undefined ? PNG : o.png;
            },
            abrir: async (c: Abierta) => {
              await o.alAbrir?.();
              abiertas.push(c);
            },
          },
        }),
    ...o.cambios,
  };
  const creador = montarCreador(raiz, deps);
  montados.push(creador);
  return { creador, dibujadas, formas, abiertas };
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

describe("el botón de compartir", () => {
  it("el último paso ofrece Compartir la foto, secundario y dentro del paso: la barra sigue con su único principal", () => {
    crear();
    llenarHastaElFinal();
    const boton = q<HTMLButtonElement>("#ccp-foto");
    expect(boton.textContent).toBe("Compartir la foto");
    expect(boton.classList.contains("ccp-secundario")).toBe(true);
    expect(boton.classList.contains("primary")).toBe(false);
    expect(existe(".ccp-cuerpo #ccp-foto")).toBe(true);
    expect(existe(".ccp-accion #ccp-foto")).toBe(false);
    expect([...q(".ccp-botones").children].map((b) => b.id)).toEqual(["ccp-mandar", "ccp-descargar"]);
    expect(document.querySelectorAll(".primary")).toHaveLength(1);
  });

  it("va en el renglón de la marca, después del nombre, así se ve sin bajar: el resumen sigue en cuatro renglones", () => {
    crear();
    llenarHastaElFinal();
    const marca = q(".ccp-resumen-marca");
    expect([...marca.children].map((e) => e.id || e.className)).toEqual(["ccp-marca", "ccp-foto"]);
    expect(marca.querySelector(".ccp-marca strong")?.textContent).toBe("Alcancía Andina");
    expect(document.querySelectorAll(".ccp-resumen")).toHaveLength(4);
    expect([...q(".ccp-cuerpo").children].at(-1)?.id).toBe("ccp-ver-vista");
  });

  it("con logo, el logo y el nombre van juntos, y el botón después", () => {
    sembrar({ logo: { tipo: "image/png", datos: "AAAA" } });
    crear();
    expect([...q(".ccp-marca").children].map((e) => e.tagName)).toEqual(["IMG", "STRONG"]);
    expect(q(".ccp-marca").nextElementSibling?.id).toBe("ccp-foto");
  });

  it("en inglés dice Share the photo", () => {
    h.lang = "en";
    crear();
    llenarHastaElFinal();
    expect(texto("#ccp-foto")).toBe("Share the photo");
  });

  it("no está en los pasos de antes", () => {
    crear();
    for (let paso = 1; paso <= 5; paso += 1) {
      expect(existe("#ccp-foto"), `paso ${paso}`).toBe(false);
      if (paso === 1) escribir("ccp-nombre", "Alcancía Andina");
      if (paso === 2) clic("ccp-monto-40");
      if (paso === 3) {
        clic("ccp-manana");
        escribir("ccp-lugar", "Hackathon");
      }
      clic("ccp-seguir");
    }
    expect(existe("#ccp-foto")).toBe(true);
  });

  it("sin la foto en lo que recibe la página, el último paso es el de siempre", () => {
    crear({ sinFoto: true });
    llenarHastaElFinal();
    expect(existe("#ccp-foto")).toBe(false);
  });
});

describe("compartir la campaña", () => {
  it("abre la pantalla de compartir con su línea, sin enlace, y con el nombre del evento en los archivos", async () => {
    const m = crear();
    llenarHastaElFinal();
    clic("ccp-foto");
    await asentar();
    expect(m.abiertas).toHaveLength(1);
    // El enlace del lugar vence a los pocos minutos: mandarlo sería prometer que desde ahí alguien se puede anotar.
    expect(m.abiertas[0]).toMatchObject({ titulo: "Compartir la foto", mensaje: "Sorteo de Alcancía Andina", enlace: "", archivo: EVENTO });
    expect(m.abiertas[0]).not.toHaveProperty("nombres");
  });

  it("un solo toque hasta la hoja del celular o la foto bajada, como antes: la pantalla lo hace sola al abrirse", async () => {
    const m = crear();
    llenarHastaElFinal();
    clic("ccp-foto");
    await asentar();
    // El toque en Compartir la foto es el único: la pantalla manda (o baja) sin pedir otro.
    expect(m.abiertas[0]?.alAbrir).toBe("mandar");
  });

  it("al llegar al último paso ya pide la pantalla, así la hoja sale con el toque", async () => {
    const precargar = vi.fn();
    crear({ cambios: { foto: { dibujar: async () => PNG, abrir: async () => undefined, precargar } } });
    expect(precargar).not.toHaveBeenCalled();
    llenarHastaElFinal();
    await asentar();
    expect(precargar).toHaveBeenCalled();
  });

  it("en inglés, la misma línea en inglés", async () => {
    h.lang = "en";
    const m = crear();
    llenarHastaElFinal();
    clic("ccp-foto");
    await asentar();
    expect(m.abiertas[0]?.mensaje).toBe("Alcancía Andina draw");
  });

  it("lleva la cuadrada para mandar y para bajar, y la vertical para la historia", async () => {
    const m = crear();
    llenarHastaElFinal();
    clic("ccp-foto");
    await asentar();
    expect(await m.abiertas[0]?.fotos()).toEqual({ mandar: PNG, bajar: PNG, historia: PNG });
    // Las dos se dibujaron al llegar al paso, no al tocar.
    expect(m.formas).toEqual(["cuadrada", "vertical"]);
  });

  it("si las fotos no salen, la pantalla se abre igual y lo dice ella", async () => {
    const m = crear({ png: null });
    llenarHastaElFinal();
    clic("ccp-foto");
    await asentar();
    expect(await m.abiertas[0]?.fotos()).toEqual({ mandar: null, bajar: null, historia: null });
  });

  it("si la pantalla no se puede abrir, la barra lo dice", async () => {
    const m = crear({ alAbrir: () => Promise.reject(new Error("sin red")) });
    llenarHastaElFinal();
    clic("ccp-foto");
    await asentar();
    expect(m.abiertas).toHaveLength(0);
    expect(linea()).toBe("Algo no salió. Probá de nuevo.");
  });

  it("con algo que falta lleva a ese paso con su línea y no dibuja nada", async () => {
    sembrar({ lugar: "" });
    const m = crear();
    expect(titulo()).toBe("Mandala a Tinkazo");
    clic("ccp-foto");
    await asentar();
    expect(titulo()).toBe("Cuándo");
    expect(linea()).toBe("Escribí el lugar o el evento.");
    expect(m.dibujadas).toHaveLength(0);
    expect(m.abiertas).toHaveLength(0);
  });

  it("las dos fotos se empiezan a dibujar al llegar al último paso, y el botón usa esas mismas mientras nada cambie", async () => {
    const m = crear();
    llenarHastaElFinal();
    await asentar();
    expect(m.formas).toEqual(["cuadrada", "vertical"]);
    clic("ccp-foto");
    await asentar();
    clic("ccp-foto");
    await asentar();
    expect(m.formas).toEqual(["cuadrada", "vertical"]);
    expect(m.abiertas).toHaveLength(2);
    // En otro idioma son otras fotos.
    h.lang = "en";
    m.creador.pintar();
    await asentar();
    expect(m.formas).toEqual(["cuadrada", "vertical", "cuadrada", "vertical"]);
  });

  it("una foto que no salió no se recuerda: el próximo toque la vuelve a pedir", async () => {
    const m = crear({ png: null });
    llenarHastaElFinal();
    await asentar();
    clic("ccp-foto");
    await asentar();
    expect(m.formas).toEqual(["cuadrada", "vertical", "cuadrada", "vertical"]);
  });

  it("también en la demostración, que no guarda nada", async () => {
    const m = crear({ cambios: { demo: true } });
    clic("ccp-ir-6");
    clic("ccp-foto");
    await asentar();
    expect(m.abiertas).toHaveLength(1);
    expect(m.dibujadas.at(-1)?.empresa.nombre).toBe("Alcancía Andina");
    expect(localStorage.length).toBe(0);
  });
});

describe("lo que dice la foto", () => {
  it("en español: la marca, el premio, el lugar, el día y las horas, y que es gratis", async () => {
    const m = crear();
    llenarHastaElFinal();
    await asentar();
    expect(m.dibujadas.at(-1)).toEqual({
      empresa: { nombre: "Alcancía Andina", color: null, logo: null },
      rotulo: "Sorteo",
      premio: "3 premios de 40 dólares digitales",
      cuando: ["Jueves 19 de noviembre", "Anotate gratis de 10:00 a 18:00", "Sorteo a las 18:30"],
      lugar: "Hackathon",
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
      cuando: ["Thursday, November 19", "Sign up free from 10:00 to 18:00", "Draw at 18:30"],
    });
  });

  it("lleva el color y el logo de la marca", async () => {
    const logo = { tipo: "image/png" as const, datos: "AAAA" };
    sembrar({ color: "azul", logo });
    const m = crear();
    await asentar();
    expect(m.dibujadas.at(-1)).toMatchObject({ empresa: { color: "azul", logo } });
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
