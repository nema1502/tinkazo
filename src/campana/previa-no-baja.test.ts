// @vitest-environment jsdom
/**
 * La vista previa dentro de una app cuando Abrir en el navegador no baja (una red mala en el stand): el botón principal pasa a
 * Copiar el enlace y copia, y si no puede, lo dice y deja el enlace debajo, en su propio renglón. Va en su propio archivo: el trozo
 * falla una sola vez por archivo, sin depender de lo que otra prueba ya bajó.
 */

import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getLang, setLang, texto, usarTextos } from "../idioma";
import type { DepsDelCelular, EstadoPublico } from "./celular";
import { depsDeDemostracion } from "./demostracion";
import { campanaDeEjemplo } from "./ejemplo";
import { pintarLaCampana } from "./previa";
import { TEXTOS_CAMPANA } from "./textos";

/** El trozo de Abrir en el navegador no baja. */
vi.mock("./abrir-en-app", () => {
  throw new Error("no bajó");
});

const ENLACE = "https://tinkazo.app/participar.html?c=feria-23&s=AbCd1234&p=pase_123-abc#clave_de_22_letras_ab";
const AHORA = Date.UTC(2026, 10, 15, 18, 0);
const html = readFileSync("participar.html", "utf8");
const main = /<main[\s\S]*<\/main>/.exec(html)?.[0] ?? "";
usarTextos(TEXTOS_CAMPANA);
const ES = TEXTOS_CAMPANA.es;

let copias: string[] = [];
let copiaAnda = true;

function ponerPortapapeles(hay: boolean): void {
  Object.defineProperty(navigator, "clipboard", {
    configurable: true,
    value: hay
      ? {
          writeText: (t: string) => {
            copias.push(t);
            return copiaAnda ? Promise.resolve() : Promise.reject(new Error("no deja"));
          },
        }
      : undefined,
  });
}

async function asentar(): Promise<void> {
  for (let vuelta = 0; vuelta < 10; vuelta += 1) await Promise.resolve();
}

async function pintar(): Promise<{ raiz: HTMLElement; boton: HTMLButtonElement; aviso: HTMLElement }> {
  document.body.innerHTML = main;
  setLang("es");
  const raiz = document.querySelector<HTMLElement>(".cmp") as HTMLElement;
  const campana = campanaDeEjemplo(AHORA);
  const base = {
    tx: texto,
    idioma: getLang,
    enApp: true,
    ahora: () => AHORA,
    cada: () => () => undefined,
    visible: () => true,
    alVolver: () => () => undefined,
    vibrar: () => undefined,
    movimientoReducido: () => false,
  };
  const deps: DepsDelCelular = { ...depsDeDemostracion(base, campana, null), enApp: true, enlace: () => ENLACE };
  const publico: EstadoPublico = { fase: "abierta", total: 37, cierraMs: campana.cierraMs, pase: "vale" };
  pintarLaCampana(raiz, deps, publico, () => undefined);
  return {
    raiz,
    boton: raiz.querySelector<HTMLButtonElement>(".primary") as HTMLButtonElement,
    aviso: raiz.querySelector<HTMLElement>(".cmp-en-app") as HTMLElement,
  };
}

beforeEach(() => {
  copias = [];
  copiaAnda = true;
  ponerPortapapeles(true);
});

afterEach(() => {
  document.body.innerHTML = "";
  ponerPortapapeles(false);
});

/**
 * Si no se pudo copiar, la línea de estado lo dice con palabras y el enlace queda debajo, en un solo renglón propio: un lector de
 * pantalla no lee una dirección suelta, y elegir el renglón no se lleva la frase.
 */
function expectEnlaceALaVista(aviso: HTMLElement): void {
  expect(aviso.firstChild?.textContent).toBe(ES.cpNoSeCopio);
  const renglones = aviso.querySelectorAll("p");
  expect(renglones).toHaveLength(1);
  expect(renglones[0]?.textContent).toBe(ENLACE);
}

describe("Abrir en el navegador cuando no baja", () => {
  it("el botón pasa a Copiar el enlace y copia, y si no se puede copiar lo dice y deja el enlace en su renglón", async () => {
    const { boton, aviso } = await pintar();
    await vi.waitFor(() => expect(boton.textContent).toBe(ES.cpCopiar));
    expect(aviso.getAttribute("role")).toBe("status");
    boton.click();
    await asentar();
    expect(copias).toEqual([ENLACE]);
    expect(aviso.textContent).toBe(ES.cpCopiadoAfuera);
    copiaAnda = false;
    boton.click();
    await asentar();
    expectEnlaceALaVista(aviso);
    ponerPortapapeles(false);
    boton.click();
    await asentar();
    expectEnlaceALaVista(aviso);
    expect(copias).toEqual([ENLACE, ENLACE]);
  });
});
