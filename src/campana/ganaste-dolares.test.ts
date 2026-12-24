// @vitest-environment jsdom
/**
 * Lo que Ganaste suma en una campaña de personas con el premio en dólares: debajo del código, una línea que dice que le pase a
 * quien organiza la dirección donde recibe dólares digitales, y un plegado con tres pasos y un enlace para quien no tiene dónde
 * recibirlos. No hay botones, el enlace nunca lleva a la entrada de recibir un premio, y con premio en mano o en una campaña de
 * cuentas no aparece nada.
 */

import { existsSync, readFileSync, statSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getLang, setLang, texto, usarTextos } from "../idioma";
import { pintarGano } from "./despues";
import type { BotonDeGoogle, DepsDelCelular } from "./celular";
import { depsDeDemostracion } from "./demostracion";
import { campanaDeEjemplo } from "./ejemplo";
import { festejar } from "./festejo";
import { completarEnDolares, DURA_EL_ANUNCIO_MS, type MemoriaDelPlegado } from "./ganaste-dolares";
import type { Campana } from "./modelo";
import * as premio from "./premio";
import { TEXTOS_CAMPANA } from "./textos";
import { TEXTOS_GANASTE_DOLARES } from "./textos-ganaste-dolares";
import { PANTALLAS_DE_PERSONA } from "./pantallas-persona";

const main = /<main[\s\S]*<\/main>/.exec(readFileSync("participar.html", "utf8"))?.[0] ?? "";
const AHORA = Date.UTC(2026, 10, 25, 18, 0);
const CODIGO = "0421";
const COMPROBANTE = "/verificar.html?demo=1";
usarTextos(TEXTOS_CAMPANA);

const google: BotonDeGoogle = { montar: () => () => undefined };
const ES = TEXTOS_GANASTE_DOLARES.es;
const EN = TEXTOS_GANASTE_DOLARES.en;

/** Una campaña de la red principal con tres premios de 40 dólares. */
const conDolares = (cambios: Partial<Campana> = {}): Campana => ({ ...campanaDeEjemplo(AHORA), red: "mainnet", premios: [400000000n, 400000000n, 400000000n], ...cambios });

function preparar(campana: Campana, o: { persona?: boolean; idioma?: "es" | "en" } = {}): { raiz: HTMLElement; deps: DepsDelCelular } {
  document.body.innerHTML = main;
  setLang(o.idioma ?? "es");
  const raiz = document.querySelector<HTMLElement>(".cmp") as HTMLElement;
  const base = {
    tx: texto,
    idioma: getLang,
    enApp: false,
    ahora: () => AHORA,
    cada: () => () => undefined,
    visible: () => true,
    alVolver: () => () => undefined,
    vibrar: () => undefined,
    movimientoReducido: () => false,
  };
  const deps = depsDeDemostracion(base, campana, null);
  return { raiz, deps: o.persona === false ? deps : { ...deps, persona: { google, pantallas: PANTALLAS_DE_PERSONA } } };
}

/** Pinta Ganaste como lo pinta la página y después lo completa. */
function ganaste(
  raiz: HTMLElement,
  deps: DepsDelCelular,
  datos: { codigo?: string | null; comprobante?: string | null; avisado?: boolean; memoria?: MemoriaDelPlegado } = {},
): HTMLElement {
  pintarGano(raiz, deps, { avisado: datos.avisado ?? false, comprobante: datos.comprobante === undefined ? COMPROBANTE : datos.comprobante, codigo: datos.codigo === undefined ? CODIGO : datos.codigo });
  completarEnDolares(raiz, deps, datos.memoria);
  return raiz.querySelector<HTMLElement>("#cmp-estado .cmp-hero") as HTMLElement;
}

const linea = (bloque: HTMLElement): HTMLElement | null => bloque.querySelector<HTMLElement>("[data-cmp-dolares]");
const plegado = (bloque: HTMLElement): HTMLDetailsElement | null => bloque.querySelector("details");
const hijos = (bloque: HTMLElement): string[] => [...bloque.children].map((e) => `${e.tagName.toLowerCase()}.${e.className.split(" ")[0] ?? ""}`);

/** La entrada de la página del celular y todo lo que importa sin import(). */
function archivosDeLaPagina(): string[] {
  const vistos = new Set<string>();
  const pendientes = [resolve("src/participar.ts")];
  while (pendientes.length > 0) {
    const archivo = pendientes.pop() as string;
    if (vistos.has(archivo) || !archivo.endsWith(".ts")) continue;
    vistos.add(archivo);
    const importaciones = /^\s*(?:import|export)\s+(?!type\b)(?:[^"';]*?\sfrom\s*)?["'](\.{1,2}\/[^"']+)["']/gmu;
    for (const m of readFileSync(archivo, "utf8").matchAll(importaciones)) {
      const base = resolve(dirname(archivo), m[1] ?? "");
      const candidato = [base, `${base}.ts`, resolve(base, "index.ts")].find((c) => existsSync(c) && statSync(c).isFile());
      if (candidato) pendientes.push(candidato);
    }
  }
  return [...vistos];
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(AHORA);
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.clearAllTimers();
  vi.useRealTimers();
  document.body.innerHTML = "";
  setLang("es");
});

describe("Ganaste en una campaña de personas con el premio en dólares", () => {
  it("debajo del código dice que le pase la dirección donde recibe dólares digitales", () => {
    const { raiz, deps } = preparar(conDolares());
    const bloque = ganaste(raiz, deps);
    const codigo = bloque.querySelector<HTMLElement>(".cmp-codigo-linea");
    expect(codigo?.textContent).toBe(`Este código es para Alcancía Andina. Mostráselo: ${CODIGO}`);
    const direccion = codigo?.nextElementSibling;
    expect(direccion).toBe(linea(bloque));
    expect(direccion?.tagName).toBe("P");
    expect(direccion?.className).toBe("cmp-apoyo");
    expect(direccion?.textContent).toBe("Y pasale la dirección donde recibís dólares digitales.");
  });

  it("justo debajo va el plegado No tengo dónde recibirlos, cerrado, y Ver cómo se eligió queda al final", () => {
    const { raiz, deps } = preparar(conDolares());
    const bloque = ganaste(raiz, deps);
    expect(hijos(bloque)).toEqual(["div.cmp-marca", "h1.", "p.cmp-premio-resultado", "p.cmp-apoyo", "p.cmp-apoyo", "details.", "a.cmp-suave"]);
    const caja = plegado(bloque) as HTMLDetailsElement;
    expect(linea(bloque)?.nextElementSibling).toBe(caja);
    expect(caja.open).toBe(false);
    const resumen = caja.querySelector("summary");
    expect(resumen?.className).toBe("cmp-suave");
    expect(resumen?.textContent).toBe("No tengo dónde recibirlos");
    const ultimo = bloque.lastElementChild as HTMLAnchorElement;
    expect(ultimo.textContent).toBe("Ver cómo se eligió");
    expect(ultimo.getAttribute("href")).toBe(COMPROBANTE);
  });

  it("el plegado trae los tres pasos y el enlace Abrir Tinkazo, que abre la herramienta en otra pestaña", () => {
    const { raiz, deps } = preparar(conDolares());
    const caja = plegado(ganaste(raiz, deps)) as HTMLDetailsElement;
    const pasos = [...caja.querySelectorAll("p")];
    expect(pasos.map((p) => p.textContent)).toEqual([
      "Entrá a Tinkazo con Google y dejá tu cuenta lista.",
      "Tocá tu cuenta, abrí Tus dólares digitales y tocá Preparar mi cuenta.",
      "En tu cuenta, tocá Copiar y pasale esa dirección a quien organiza.",
    ]);
    expect(pasos.every((p) => p.className === "cmp-apoyo")).toBe(true);
    const enlaces = caja.querySelectorAll("a");
    expect(enlaces).toHaveLength(1);
    const abrir = enlaces[0] as HTMLAnchorElement;
    expect(abrir.textContent).toBe("Abrir Tinkazo");
    expect(abrir.className).toBe("cmp-suave");
    expect(abrir.getAttribute("href")).toBe("/?red=oficial");
    expect(abrir.target).toBe("_blank");
    expect(abrir.rel).toBe("noopener noreferrer");
    expect(caja.lastElementChild).toBe(abrir);
  });

  it("en la red de prueba el enlace abre la herramienta en el modo de prueba", () => {
    const { raiz, deps } = preparar(conDolares({ red: "testnet" }));
    const abrir = plegado(ganaste(raiz, deps))?.querySelector("a");
    expect(abrir?.getAttribute("href")).toBe("/?red=prueba");
  });

  it("el enlace nunca lleva a la entrada de recibir un premio", () => {
    for (const red of ["mainnet", "testnet"] as const) {
      const { raiz, deps } = preparar(conDolares({ red }));
      const destino = plegado(ganaste(raiz, deps))?.querySelector("a")?.getAttribute("href") ?? "";
      expect(destino, red).not.toContain("premio");
      expect(new URL(destino, "https://tinkazo.app").searchParams.has("premio"), red).toBe(false);
    }
  });

  it("en inglés dice lo mismo en inglés", () => {
    const { raiz, deps } = preparar(conDolares(), { idioma: "en" });
    const bloque = ganaste(raiz, deps);
    expect(linea(bloque)?.textContent).toBe("And give them the address where you receive digital dollars.");
    const caja = plegado(bloque) as HTMLDetailsElement;
    expect(caja.querySelector("summary")?.textContent).toBe("I have nowhere to receive them");
    expect([...caja.querySelectorAll("p")].map((p) => p.textContent)).toEqual([
      "Sign in to Tinkazo with Google and get your account ready.",
      "Tap your account, open Your digital dollars and tap Get my account ready.",
      "In your account, tap Copy and give that address to the organizer.",
    ]);
    expect(caja.querySelector("a")?.textContent).toBe("Open Tinkazo");
  });

  it("si el código todavía no llegó, la línea va después de la que dice dónde entregan el premio", () => {
    const { raiz, deps } = preparar(conDolares());
    const bloque = ganaste(raiz, deps, { codigo: null });
    expect(bloque.querySelector(".cmp-codigo-linea")).toBeNull();
    const entrega = [...bloque.querySelectorAll<HTMLElement>(":scope > p.cmp-apoyo")].find((p) => p.textContent === TEXTOS_CAMPANA.es.cpEntregaL);
    expect(entrega).toBeDefined();
    expect(entrega?.nextElementSibling).toBe(linea(bloque));
    expect(linea(bloque)?.nextElementSibling).toBe(plegado(bloque));
    expect(bloque.lastElementChild?.textContent).toBe("Ver cómo se eligió");
  });

  it("sin enlace para ver cómo se eligió, el plegado queda al final del bloque", () => {
    const { raiz, deps } = preparar(conDolares());
    const bloque = ganaste(raiz, deps, { comprobante: null });
    expect(bloque.lastElementChild).toBe(plegado(bloque));
  });

  it("con el cartel de que la esperan en el stand también va", () => {
    const { raiz, deps } = preparar(conDolares());
    const bloque = ganaste(raiz, deps, { avisado: true });
    expect(raiz.querySelector("#cmp-estado .cmp-cartel")?.textContent).toBe(TEXTOS_CAMPANA.es.cpTeEsperan);
    expect(linea(bloque)).not.toBeNull();
    expect(plegado(bloque)).not.toBeNull();
  });

  it("no suma ningún botón: lo único que se toca es el plegado y sus enlaces", () => {
    const { raiz, deps } = preparar(conDolares());
    ganaste(raiz, deps);
    expect(raiz.querySelector("#cmp-estado button")).toBeNull();
    expect(raiz.querySelector("#cmp-estado .primary")).toBeNull();
    expect(raiz.querySelector("#cmp-estado .cmp-accion")).toBeNull();
    expect(raiz.querySelector("#cmp-estado input")).toBeNull();
  });

  it("completar dos veces el mismo bloque no repite nada", () => {
    const { raiz, deps } = preparar(conDolares());
    const bloque = ganaste(raiz, deps);
    completarEnDolares(raiz, deps);
    completarEnDolares(raiz, deps);
    expect(bloque.querySelectorAll("[data-cmp-dolares]")).toHaveLength(1);
    expect(bloque.querySelectorAll("details")).toHaveLength(1);
  });

  it("un bloque pintado de nuevo se completa de nuevo", () => {
    const { raiz, deps } = preparar(conDolares());
    ganaste(raiz, deps);
    const bloque = ganaste(raiz, deps);
    expect(bloque.querySelectorAll("[data-cmp-dolares]")).toHaveLength(1);
    expect(bloque.querySelectorAll("details")).toHaveLength(1);
  });
});

/** Ganaste completado con la memoria de la página: lo de los dólares se decide recién al terminar el turno (`ganaste-dolares.ts`). */
async function ganasteConMemoria(raiz: HTMLElement, deps: DepsDelCelular, memoria: MemoriaDelPlegado): Promise<HTMLElement> {
  const bloque = ganaste(raiz, deps, { memoria });
  await Promise.resolve();
  return bloque;
}

describe("el plegado y el repintado de Ganaste", () => {
  it("sin memoria el plegado nace cerrado, como siempre", () => {
    const { raiz, deps } = preparar(conDolares());
    const bloque = ganaste(raiz, deps);
    expect(plegado(bloque)?.open).toBe(false);
  });

  it("con memoria nueva el plegado nace cerrado", async () => {
    const memoria = { abierto: false };
    const { raiz, deps } = preparar(conDolares());
    const bloque = await ganasteConMemoria(raiz, deps, memoria);
    expect(plegado(bloque)?.open).toBe(false);
    expect(memoria.abierto).toBe(false);
  });

  it("abrir el plegado lo anota en la memoria", async () => {
    const memoria = { abierto: false };
    const { raiz, deps } = preparar(conDolares());
    const caja = plegado(await ganasteConMemoria(raiz, deps, memoria)) as HTMLDetailsElement;
    caja.open = true;
    caja.dispatchEvent(new Event("toggle"));
    expect(memoria.abierto).toBe(true);
  });

  it("un repintado deja el plegado abierto si estaba abierto", async () => {
    const memoria = { abierto: false };
    const { raiz, deps } = preparar(conDolares());
    const antes = plegado(await ganasteConMemoria(raiz, deps, memoria)) as HTMLDetailsElement;
    antes.open = true;
    antes.dispatchEvent(new Event("toggle"));
    const bloque = await ganasteConMemoria(raiz, deps, memoria);
    const nuevo = plegado(bloque) as HTMLDetailsElement;
    expect(nuevo.open).toBe(true);
    expect(nuevo).not.toBe(antes);
    expect(bloque.querySelectorAll("details")).toHaveLength(1);
    expect(bloque.querySelectorAll("[data-cmp-dolares]")).toHaveLength(1);
  });

  it("un repintado deja el plegado cerrado si se cerró", async () => {
    const memoria = { abierto: false };
    const { raiz, deps } = preparar(conDolares());
    const caja = plegado(await ganasteConMemoria(raiz, deps, memoria)) as HTMLDetailsElement;
    caja.open = true;
    caja.dispatchEvent(new Event("toggle"));
    caja.open = false;
    caja.dispatchEvent(new Event("toggle"));
    const bloque = await ganasteConMemoria(raiz, deps, memoria);
    expect(plegado(bloque)?.open).toBe(false);
    expect(memoria.abierto).toBe(false);
  });

  it("una memoria de un repintado no abre un plegado de otra pantalla", async () => {
    const { raiz, deps } = preparar(conDolares({ identidad: "persona", premios: [0n, 0n, 0n], premioEnMano: { es: "Auriculares", en: "Headphones" } }));
    pintarGano(raiz, deps, { avisado: false, comprobante: COMPROBANTE, codigo: CODIGO });
    const memoria: MemoriaDelPlegado = { abierto: true };
    completarEnDolares(raiz, deps, memoria);
    await Promise.resolve();
    expect(raiz.querySelector("#cmp-estado details")).toBeNull();
  });
});

describe("el anuncio dice quién ganó y qué ganó, y cómo cobrar llega después", () => {
  /**
   * Ganaste como llega en vivo a la página: se pinta, se completa y enseguida festeja, todo en el mismo turno. Al festejar, la
   * página anota en la memoria cuándo fue.
   */
  async function enVivo(
    raiz: HTMLElement,
    deps: DepsDelCelular,
    memoria: MemoriaDelPlegado,
    datos: { avisado?: boolean } = {},
  ): Promise<HTMLElement> {
    const bloque = ganaste(raiz, deps, { memoria, ...datos });
    memoria.festejo = deps.ahora();
    festejar(raiz.querySelector<HTMLElement>("#cmp-estado") as HTMLElement, { grande: true, reducido: true, vibrar: () => undefined });
    await Promise.resolve();
    return bloque;
  }

  /** Las mismas dependencias con un reloj que la prueba mueve. */
  function conReloj(deps: DepsDelCelular): { deps: DepsDelCelular; mover: (ms: number) => void } {
    let ahora = AHORA;
    return {
      deps: { ...deps, ahora: () => ahora },
      mover: (ms) => {
        ahora += ms;
        vi.advanceTimersByTime(ms);
      },
    };
  }

  it("mientras dura el anuncio no hay línea ni plegado: Ganaste, el premio y el código", async () => {
    const { raiz, deps } = preparar(conDolares());
    const bloque = await enVivo(raiz, deps, { abierto: false });
    expect(linea(bloque)).toBeNull();
    expect(plegado(bloque)).toBeNull();
    expect(hijos(bloque)).toEqual(["div.cmp-marca", "h1.", "p.cmp-premio-resultado", "p.cmp-apoyo", "a.cmp-suave"]);
    expect(raiz.querySelector("#cmp-estado")?.textContent).not.toMatch(/dirección|recibirlos|Abrir Tinkazo/u);
  });

  it("en inglés, lo mismo: nada de la dirección durante el anuncio", async () => {
    const { raiz, deps } = preparar(conDolares(), { idioma: "en" });
    const bloque = await enVivo(raiz, deps, { abierto: false });
    expect(raiz.querySelector("#cmp-estado h1")?.textContent).toBe("You won");
    expect(raiz.querySelector("#cmp-estado")?.textContent).not.toMatch(/address|nowhere|Open Tinkazo/u);
    expect(linea(bloque)).toBeNull();
  });

  it("al terminar el anuncio la línea y el plegado llegan solos, en su lugar y sin pintar de nuevo la pantalla", async () => {
    const preparado = preparar(conDolares());
    const { deps, mover } = conReloj(preparado.deps);
    const bloque = await enVivo(preparado.raiz, deps, { abierto: false });
    const festejo = preparado.raiz.querySelector("#cmp-estado > .cmp-festejo");
    mover(DURA_EL_ANUNCIO_MS - 1);
    expect(linea(bloque)).toBeNull();
    mover(1);
    expect(preparado.raiz.querySelector("#cmp-estado .cmp-hero")).toBe(bloque);
    expect(festejo?.isConnected).toBe(true);
    expect(bloque.querySelector(".cmp-codigo-linea")?.nextElementSibling).toBe(linea(bloque));
    expect(linea(bloque)?.textContent).toBe("Y pasale la dirección donde recibís dólares digitales.");
    expect(plegado(bloque)?.querySelector("summary")?.textContent).toBe("No tengo dónde recibirlos");
  });

  it("los repintados durante el anuncio no suman relojes ni lo alargan, y no repiten nada", async () => {
    const preparado = preparar(conDolares());
    const { deps, mover } = conReloj(preparado.deps);
    const memoria: MemoriaDelPlegado = { abierto: false };
    await enVivo(preparado.raiz, deps, memoria);
    mover(5_000);
    // Llegó el código: Ganaste se pinta de nuevo, sin festejo.
    const bloque = ganaste(preparado.raiz, deps, { memoria });
    await Promise.resolve();
    expect(linea(bloque)).toBeNull();
    expect(vi.getTimerCount()).toBe(1);
    mover(DURA_EL_ANUNCIO_MS - 5_000);
    expect(bloque.querySelectorAll("[data-cmp-dolares]")).toHaveLength(1);
    expect(bloque.querySelectorAll("details")).toHaveLength(1);
    expect(vi.getTimerCount()).toBe(0);
    // Pasado el anuncio, un repintado lo trae enseguida.
    const otro = ganaste(preparado.raiz, deps, { memoria });
    expect(linea(otro)).not.toBeNull();
  });

  it("si quien organiza ya la llamó al stand, cómo cobrar va enseguida", async () => {
    const { raiz, deps } = preparar(conDolares());
    const bloque = await enVivo(raiz, deps, { abierto: false }, { avisado: true });
    expect(linea(bloque)).not.toBeNull();
    expect(plegado(bloque)).not.toBeNull();
  });

  it("quien vuelve a abrir su enlace después del sorteo, sin festejo, ve cómo cobrar enseguida", async () => {
    const { raiz, deps } = preparar(conDolares());
    const bloque = ganaste(raiz, deps, { memoria: { abierto: false } });
    await Promise.resolve();
    expect(linea(bloque)).not.toBeNull();
    expect(plegado(bloque)).not.toBeNull();
    expect(vi.getTimerCount()).toBe(0);
  });

  it("el anuncio cuenta desde el festejo anotado aunque Ganaste se haya pintado de nuevo sin el papel picado", async () => {
    const preparado = preparar(conDolares());
    const { deps, mover } = conReloj(preparado.deps);
    // Festejó hace diez segundos, y lo de los dólares recién ahora se completa sobre un Ganaste pintado de nuevo.
    const memoria: MemoriaDelPlegado = { festejo: deps.ahora() - 10_000 };
    const bloque = ganaste(preparado.raiz, deps, { memoria });
    await Promise.resolve();
    expect(preparado.raiz.querySelector("#cmp-estado > .cmp-festejo")).toBeNull();
    expect(linea(bloque)).toBeNull();
    mover(DURA_EL_ANUNCIO_MS - 10_001);
    expect(linea(bloque)).toBeNull();
    mover(1);
    expect(linea(bloque)?.textContent).toBe("Y pasale la dirección donde recibís dólares digitales.");
    expect(plegado(bloque)?.open).toBe(false);
  });

  it("si Ganaste ya no está cuando termina el anuncio, no hace nada y no falla", async () => {
    const preparado = preparar(conDolares());
    const { deps, mover } = conReloj(preparado.deps);
    await enVivo(preparado.raiz, deps, { abierto: false });
    document.body.innerHTML = "";
    expect(() => mover(DURA_EL_ANUNCIO_MS)).not.toThrow();
  });
});

describe("donde no corresponde no aparece nada", () => {
  it("con premio en mano Ganaste queda como estaba", () => {
    const { raiz, deps } = preparar(conDolares({ identidad: "persona", premios: [0n, 0n, 0n], premioEnMano: { es: "Auriculares", en: "Headphones" } }));
    pintarGano(raiz, deps, { avisado: false, comprobante: COMPROBANTE, codigo: CODIGO });
    const antes = raiz.querySelector("#cmp-estado")?.innerHTML;
    completarEnDolares(raiz, deps);
    expect(raiz.querySelector("#cmp-estado")?.innerHTML).toBe(antes);
    expect(raiz.querySelector("#cmp-estado details")).toBeNull();
    expect(raiz.querySelector("#cmp-estado")?.textContent).not.toMatch(/dólares|dirección/u);
  });

  it("en una campaña de cuentas Ganaste queda como estaba", () => {
    const { raiz, deps } = preparar(conDolares(), { persona: false });
    pintarGano(raiz, deps, { avisado: false, comprobante: COMPROBANTE });
    const antes = raiz.querySelector("#cmp-estado")?.innerHTML;
    completarEnDolares(raiz, deps);
    expect(raiz.querySelector("#cmp-estado")?.innerHTML).toBe(antes);
    expect(raiz.querySelector("#cmp-estado details")).toBeNull();
    expect(raiz.querySelector("#cmp-estado .primary")?.textContent).toBe(TEXTOS_CAMPANA.es.cpRecibir);
  });

  it("sin Ganaste a la vista no hace nada y no falla", () => {
    const { raiz, deps } = preparar(conDolares());
    const antes = raiz.innerHTML;
    expect(() => completarEnDolares(raiz, deps)).not.toThrow();
    expect(raiz.innerHTML).toBe(antes);
  });
});

describe("los textos de Ganaste con dólares", () => {
  const CLAVES = ["gdDireccion", "gdSinDonde", "gdPaso1", "gdPaso2", "gdPaso3", "gdAbrir", "gdVisto", "gdRecibir", "gdOtraApp", "gdOtraAppPaso"];

  it("son diez, con las mismas claves en los dos idiomas", () => {
    expect(Object.keys(ES)).toEqual(CLAVES);
    expect(Object.keys(EN)).toEqual(CLAVES);
  });

  it("dicen esto", () => {
    expect(ES).toEqual({
      gdDireccion: "Y pasale la dirección donde recibís dólares digitales.",
      gdSinDonde: "No tengo dónde recibirlos",
      gdPaso1: "Entrá a Tinkazo con Google y dejá tu cuenta lista.",
      gdPaso2: "Tocá tu cuenta, abrí Tus dólares digitales y tocá Preparar mi cuenta.",
      gdPaso3: "En tu cuenta, tocá Copiar y pasale esa dirección a quien organiza.",
      gdAbrir: "Abrir Tinkazo",
      gdVisto: "Listo, {empresa} ya vio tu código.",
      gdRecibir: "Recibir mi premio",
      gdOtraApp: "Quiero recibirlo en otra app",
      gdOtraAppPaso: "Mandale a quien organiza la dirección que te da esa app para recibir dólares digitales.",
    });
    expect(EN).toEqual({
      gdDireccion: "And give them the address where you receive digital dollars.",
      gdSinDonde: "I have nowhere to receive them",
      gdPaso1: "Sign in to Tinkazo with Google and get your account ready.",
      gdPaso2: "Tap your account, open Your digital dollars and tap Get my account ready.",
      gdPaso3: "In your account, tap Copy and give that address to the organizer.",
      gdAbrir: "Open Tinkazo",
      gdVisto: "Done, {empresa} has seen your code.",
      gdRecibir: "Get my prize",
      gdOtraApp: "I want it in another app",
      gdOtraAppPaso: "Send the organizer the address that app gives you to receive digital dollars.",
    });
  });

  it("no llevan signos prohibidos, huecos sin llenar ni palabras técnicas o de juegos de azar", () => {
    for (const idioma of ["es", "en"] as const) {
      for (const clave of CLAVES) {
        const dicho = (TEXTOS_GANASTE_DOLARES[idioma][clave] ?? "").replace("{empresa}", "Alcancía Andina");
        expect(dicho.trim().length, `${idioma}.${clave}`).toBeGreaterThan(0);
        expect(dicho, `${idioma}.${clave}`).not.toMatch(/[;«»"“”—–·→¡!{}]/u);
        expect(dicho, `${idioma}.${clave}`).not.toMatch(/\b(?:billetera|wallet|cadena|blockchain|firma|signature|token|contrato|contract|usdc|stellar|hash)\b/iu);
        expect(dicho, `${idioma}.${clave}`).not.toMatch(/\b(?:rifa|loter[ií]a|boleto|ticket|apuesta|raffle|lottery|bet)\b/iu);
      }
    }
  });

  it("ninguna de sus claves es de la página: empiezan con gd y el diccionario del celular no las tiene", () => {
    for (const clave of CLAVES) {
      expect(clave).toMatch(/^gd[A-Z]/u);
      expect(clave in TEXTOS_CAMPANA.es, clave).toBe(false);
    }
  });
});

describe("cómo llega a la página sin pesar en su entrada", () => {
  it("lo de Ganaste lo vuelve a exportar, para no sumar otra descarga", () => {
    expect(premio.completarEnDolares).toBe(completarEnDolares);
  });

  it("la entrada de la página no importa nada de esto sin import()", () => {
    const delaPagina = archivosDeLaPagina();
    expect(delaPagina.length).toBeGreaterThan(5);
    expect(delaPagina.filter((archivo) => /ganaste-dolares|[\\/]premio\.ts$/u.test(archivo))).toEqual([]);
  });

  it("la página le pasa la memoria del plegado a las dos llamadas de completarEnDolares", () => {
    const fuente = readFileSync("src/campana/celular.ts", "utf8");
    const conMemoria = fuente.match(/completarEnDolares\(raiz, deps, plegadoDeDolares\)/gu) ?? [];
    expect(conMemoria).toHaveLength(2);
    expect(fuente).not.toMatch(/completarEnDolares\(raiz, deps\)/u);
  });

  it("no usa ninguna clave del diccionario de la página, que el armado no metería en el HTML", () => {
    const fuente = readFileSync("src/campana/ganaste-dolares.ts", "utf8");
    expect(fuente).not.toMatch(/["'`]cp[A-Z]/u);
  });
});

describe("con la cuenta de quien gana llegando sola a quien organiza (issue 584)", () => {
  beforeEach(() => vi.stubEnv("VITE_CUENTA_DEL_PREMIO", "1"));
  afterEach(() => vi.unstubAllEnvs());

  it("una sola acción, Recibir mi premio, que lleva la sala y abre en otra pestaña, y otra app queda plegada debajo", () => {
    for (const idioma of ["es", "en"] as const) {
      const { raiz, deps } = preparar(conDolares(), { idioma });
      ganaste(raiz, { ...deps, sala: "AbCd1234" });
      const acciones = raiz.querySelectorAll<HTMLElement>("#cmp-estado > .cmp-accion");
      expect(acciones).toHaveLength(1);
      const a = acciones[0]?.querySelector<HTMLAnchorElement>("a.primary");
      const textos = TEXTOS_GANASTE_DOLARES[idioma];
      expect(a?.textContent).toBe(textos.gdRecibir);
      expect(a?.getAttribute("href")).toBe("/?red=oficial&premio=1&cobrar=AbCd1234");
      expect([a?.target, a?.rel]).toEqual(["_blank", "noopener noreferrer"]);
      // En la barra pegada abajo va solo el botón: con algo más tapa el código, que es lo que se le muestra a quien organiza.
      expect([...(acciones[0]?.children ?? [])]).toEqual([a]);
      const otra = raiz.querySelectorAll<HTMLDetailsElement>("details");
      expect(otra).toHaveLength(1);
      expect(acciones[0]?.nextElementSibling).toBe(otra[0]);
      expect(otra[0]?.open).toBe(false);
      expect([otra[0]?.querySelector("summary")?.textContent, otra[0]?.querySelector("p")?.textContent]).toEqual([textos.gdOtraApp, textos.gdOtraAppPaso]);
      expect(raiz.textContent).not.toContain(textos.gdDireccion);
      expect(raiz.textContent).toContain(CODIGO);
    }
  });

  it("lleva en el fragmento la clave del enlace de esta página, para que ahí se lea su nombre, y nada si el enlace no la tiene", () => {
    const { raiz, deps } = preparar(conDolares());
    const clave = "C-_3".padEnd(22, "x");
    ganaste(raiz, { ...deps, sala: "AbCd1234", enlace: () => `https://tinkazo.app/participar.html?c=evento&s=AbCd1234#${clave}` });
    expect(raiz.querySelector("a.primary")?.getAttribute("href")).toBe(`/?red=oficial&premio=1&cobrar=AbCd1234#cobrar=${clave}`);
  });

  it("si dejó abierto lo de otra app, sigue abierto al pintarse de nuevo", () => {
    const { raiz, deps } = preparar(conDolares());
    const memoria: MemoriaDelPlegado = { anuncioHasta: 0 };
    ganaste(raiz, deps, { memoria });
    const primero = raiz.querySelector("details") as HTMLDetailsElement;
    primero.open = true;
    primero.dispatchEvent(new Event("toggle"));
    ganaste(raiz, deps, { memoria });
    const segundo = raiz.querySelector("details") as HTMLDetailsElement;
    expect(segundo).not.toBe(primero);
    expect(segundo.open).toBe(true);
  });

  it("completar de nuevo no suma otra, y con premio en mano o en una campaña de cuentas no aparece nada", () => {
    const { raiz, deps } = preparar(conDolares());
    ganaste(raiz, deps);
    completarEnDolares(raiz, deps);
    expect(raiz.querySelectorAll("a.primary")).toHaveLength(1);
    const cuentas = preparar(conDolares(), { persona: false });
    ganaste(cuentas.raiz, cuentas.deps);
    expect(cuentas.raiz.querySelector("a.primary")).toBeNull();
  });
});
