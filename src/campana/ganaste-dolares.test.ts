// @vitest-environment jsdom
/**
 * Lo que Ganaste suma en una campaña de personas con el premio en dólares: una sola acción, Recibir mi premio, cuando termina el anuncio.
 * No le pide una dirección ni le ofrece recibir en otro lado. Donde su cuenta no puede llegar sola, con premio en mano o en una campaña de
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
import { completarEnDolares, DURA_EL_ANUNCIO_MS, type MemoriaDelAnuncio } from "./ganaste-dolares";
import type { Campana } from "./modelo";
import * as premio from "./premio";
import { TEXTOS_DEL_COBRO } from "../ui/cobro";
import { TEXTOS_CAMPANA } from "./textos";
import { TEXTOS_CREAR_CAMPANA } from "./textos-crear";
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
  datos: { codigo?: string | null; comprobante?: string | null; avisado?: boolean; memoria?: MemoriaDelAnuncio } = {},
): HTMLElement {
  pintarGano(raiz, deps, { avisado: datos.avisado ?? false, comprobante: datos.comprobante === undefined ? COMPROBANTE : datos.comprobante, codigo: datos.codigo === undefined ? CODIGO : datos.codigo });
  completarEnDolares(raiz, deps, datos.memoria);
  return raiz.querySelector<HTMLElement>("#cmp-estado .cmp-hero") as HTMLElement;
}

/** Recibir mi premio, en la barra de abajo. */
const recibir = (): HTMLAnchorElement | null => document.querySelector<HTMLAnchorElement>("#cmp-estado > .cmp-accion[data-cmp-dolares] > a.primary");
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
  vi.stubEnv("VITE_CUENTA_DEL_PREMIO", "1");
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  vi.clearAllTimers();
  vi.useRealTimers();
  document.body.innerHTML = "";
  setLang("es");
});

describe("Ganaste en una campaña de personas con el premio en dólares", () => {
  it("no suma nada junto al código: ni una dirección, ni un plegado, ni otra app", () => {
    for (const idioma of ["es", "en"] as const) {
      const { raiz, deps } = preparar(conDolares(), { idioma });
      const bloque = ganaste(raiz, deps);
      expect(hijos(bloque)).toEqual(["div.cmp-marca", "h1.", "p.cmp-premio-resultado", "p.cmp-apoyo", "a.cmp-suave"]);
      expect(raiz.querySelector("#cmp-estado details")).toBeNull();
      expect(raiz.querySelector("#cmp-estado")?.textContent).not.toMatch(/direcci[oó]n|d[oó]nde recib|address|nowhere|otra app|another app/iu);
      expect(recibir()?.textContent).toBe(TEXTOS_GANASTE_DOLARES[idioma].gdRecibir);
    }
  });

  it("donde su cuenta no puede llegar sola no suma nada, y tampoco deja un reloj andando", async () => {
    for (const [bandera, red] of [["", "mainnet"], ["0", "mainnet"], ["true", "mainnet"], ["1", "testnet"]] as const) {
      vi.stubEnv("VITE_CUENTA_DEL_PREMIO", bandera);
      const { raiz, deps } = preparar(conDolares({ red }));
      pintarGano(raiz, deps, { avisado: false, comprobante: COMPROBANTE, codigo: CODIGO });
      const antes = raiz.querySelector("#cmp-estado")?.innerHTML;
      completarEnDolares(raiz, deps, { festejo: AHORA });
      await Promise.resolve();
      expect(vi.getTimerCount(), `${bandera} ${red}`).toBe(0);
      expect(raiz.querySelector("#cmp-estado")?.innerHTML, `${bandera} ${red}`).toBe(antes);
      expect(raiz.querySelector("#cmp-estado")?.textContent).toContain(CODIGO);
    }
  });

  it("con el cartel de que la esperan en el stand, y si el código todavía no llegó, también va", () => {
    const { raiz, deps } = preparar(conDolares());
    ganaste(raiz, deps, { avisado: true });
    expect(raiz.querySelector("#cmp-estado .cmp-cartel")?.textContent).toBe(TEXTOS_CAMPANA.es.cpTeEsperan);
    expect(recibir()).not.toBeNull();
    ganaste(raiz, deps, { codigo: null });
    expect(raiz.querySelector(".cmp-codigo-linea")).toBeNull();
    expect(recibir()).not.toBeNull();
  });

  it("un bloque pintado de nuevo se completa de nuevo, una sola vez", () => {
    const { raiz, deps } = preparar(conDolares());
    ganaste(raiz, deps);
    ganaste(raiz, deps);
    expect(raiz.querySelectorAll("[data-cmp-dolares]")).toHaveLength(1);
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
    memoria: MemoriaDelAnuncio,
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

  it("mientras dura el anuncio no hay nada más: Ganaste, el premio y el código", async () => {
    const { raiz, deps } = preparar(conDolares());
    const bloque = await enVivo(raiz, deps, {});
    expect(recibir()).toBeNull();
    expect(hijos(bloque)).toEqual(["div.cmp-marca", "h1.", "p.cmp-premio-resultado", "p.cmp-apoyo", "a.cmp-suave"]);
    expect(raiz.querySelector("#cmp-estado")?.textContent).not.toMatch(/Recibir mi premio/u);
  });

  it("en inglés, lo mismo: nada de cómo cobrar durante el anuncio", async () => {
    const { raiz, deps } = preparar(conDolares(), { idioma: "en" });
    await enVivo(raiz, deps, {});
    expect(raiz.querySelector("#cmp-estado h1")?.textContent).toBe("You won");
    expect(raiz.querySelector("#cmp-estado")?.textContent).not.toMatch(/Get my prize/u);
    expect(recibir()).toBeNull();
  });

  it("al terminar el anuncio Recibir mi premio llega solo, sin pintar de nuevo la pantalla", async () => {
    const preparado = preparar(conDolares());
    const { deps, mover } = conReloj(preparado.deps);
    const bloque = await enVivo(preparado.raiz, deps, {});
    const festejo = preparado.raiz.querySelector("#cmp-estado > .cmp-festejo");
    mover(DURA_EL_ANUNCIO_MS - 1);
    expect(recibir()).toBeNull();
    mover(1);
    expect(preparado.raiz.querySelector("#cmp-estado .cmp-hero")).toBe(bloque);
    expect(festejo?.isConnected).toBe(true);
    expect(recibir()?.textContent).toBe("Recibir mi premio");
  });

  it("los repintados durante el anuncio no suman relojes ni lo alargan, y no repiten nada", async () => {
    const preparado = preparar(conDolares());
    const { deps, mover } = conReloj(preparado.deps);
    const memoria: MemoriaDelAnuncio = {};
    await enVivo(preparado.raiz, deps, memoria);
    mover(5_000);
    // Llegó el código: Ganaste se pinta de nuevo, sin festejo.
    ganaste(preparado.raiz, deps, { memoria });
    await Promise.resolve();
    expect(recibir()).toBeNull();
    expect(vi.getTimerCount()).toBe(1);
    mover(DURA_EL_ANUNCIO_MS - 5_000);
    expect(preparado.raiz.querySelectorAll("[data-cmp-dolares]")).toHaveLength(1);
    expect(vi.getTimerCount()).toBe(0);
    // Pasado el anuncio, un repintado lo trae enseguida.
    ganaste(preparado.raiz, deps, { memoria });
    expect(recibir()).not.toBeNull();
  });

  it("si quien organiza ya la llamó al stand, cómo cobrar va enseguida", async () => {
    const { raiz, deps } = preparar(conDolares());
    await enVivo(raiz, deps, {}, { avisado: true });
    expect(recibir()).not.toBeNull();
  });

  it("quien vuelve a abrir su enlace después del sorteo, sin festejo, ve cómo cobrar enseguida", async () => {
    const { raiz, deps } = preparar(conDolares());
    ganaste(raiz, deps, { memoria: {} });
    await Promise.resolve();
    expect(recibir()).not.toBeNull();
    expect(vi.getTimerCount()).toBe(0);
  });

  it("el anuncio cuenta desde el festejo anotado aunque Ganaste se haya pintado de nuevo sin el papel picado", async () => {
    const preparado = preparar(conDolares());
    const { deps, mover } = conReloj(preparado.deps);
    // Festejó hace diez segundos, y lo de los dólares recién ahora se completa sobre un Ganaste pintado de nuevo.
    const memoria: MemoriaDelAnuncio = { festejo: deps.ahora() - 10_000 };
    ganaste(preparado.raiz, deps, { memoria });
    await Promise.resolve();
    expect(preparado.raiz.querySelector("#cmp-estado > .cmp-festejo")).toBeNull();
    expect(recibir()).toBeNull();
    mover(DURA_EL_ANUNCIO_MS - 10_001);
    expect(recibir()).toBeNull();
    mover(1);
    expect(recibir()).not.toBeNull();
  });

  it("si Ganaste ya no está cuando termina el anuncio, no hace nada y no falla", async () => {
    const preparado = preparar(conDolares());
    const { deps, mover } = conReloj(preparado.deps);
    await enVivo(preparado.raiz, deps, {});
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
  const CLAVES = ["gdVisto", "gdRecibir"];

  it("son dos, con las mismas claves en los dos idiomas", () => {
    expect(Object.keys(ES)).toEqual(CLAVES);
    expect(Object.keys(EN)).toEqual(CLAVES);
  });

  it("dicen esto", () => {
    expect(ES).toEqual({
      gdVisto: "Listo, {empresa} ya vio tu código.",
      gdRecibir: "Recibir mi premio",
    });
    expect(EN).toEqual({
      gdVisto: "Done, {empresa} has seen your code.",
      gdRecibir: "Get my prize",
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

  it("la página le pasa la memoria del anuncio a las dos llamadas de completarEnDolares", () => {
    const fuente = readFileSync("src/campana/celular.ts", "utf8");
    const conMemoria = fuente.match(/completarEnDolares\(raiz, deps, anuncioDeDolares\)/gu) ?? [];
    expect(conMemoria).toHaveLength(2);
    expect(fuente).not.toMatch(/completarEnDolares\(raiz, deps\)/u);
  });

  it("no usa ninguna clave del diccionario de la página, que el armado no metería en el HTML", () => {
    const fuente = readFileSync("src/campana/ganaste-dolares.ts", "utf8");
    expect(fuente).not.toMatch(/["'`]cp[A-Z]/u);
  });
});

describe("con la cuenta de quien gana llegando sola a quien organiza (issue 584)", () => {
  it("una sola acción, Recibir mi premio, que lleva la sala y abre en otra pestaña, sin ofrecer otra app ni pasar una dirección", () => {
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
      expect(raiz.querySelector("#cmp-estado details")).toBeNull();
      expect(raiz.textContent).not.toMatch(/otra app|direcci[oó]n|another app|address/iu);
      expect(raiz.textContent).toContain(CODIGO);
    }
  });

  it("lleva en el fragmento la clave del enlace de esta página, para que ahí se lea su nombre, y nada si el enlace no la tiene", () => {
    const { raiz, deps } = preparar(conDolares());
    const clave = "C-_3".padEnd(22, "x");
    ganaste(raiz, { ...deps, sala: "AbCd1234", enlace: () => `https://tinkazo.app/participar.html?c=evento&s=AbCd1234#${clave}` });
    expect(raiz.querySelector("a.primary")?.getAttribute("href")).toBe(`/?red=oficial&premio=1&cobrar=AbCd1234#cobrar=${clave}`);
  });

  it("ningún texto de quien gana, ni el que lo explica al armar la campaña, nombra otra app", () => {
    for (const idioma of ["es", "en"] as const) {
      const dichos = [...Object.values(TEXTOS_GANASTE_DOLARES[idioma]), ...Object.values(TEXTOS_DEL_COBRO[idioma]), String(TEXTOS_CREAR_CAMPANA[idioma].ccQueEsDolar)];
      expect(dichos.join(" "), idioma).not.toMatch(/otra app|another app|other app/iu);
    }
    expect(TEXTOS_CREAR_CAMPANA.es.ccQueEsDolar).toBe("Un dólar digital equivale a un dólar. Quien gana lo recibe en su cuenta de Tinkazo.");
    expect(TEXTOS_CREAR_CAMPANA.en.ccQueEsDolar).toBe("A digital dollar is worth one dollar. The winner gets it in their Tinkazo account.");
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
