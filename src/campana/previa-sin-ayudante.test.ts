// @vitest-environment jsdom
/**
 * La vista previa dentro de una app mientras Abrir en el navegador todavía no bajó: el botón principal nunca queda muerto. Un
 * toque antes de que llegue espera y, apenas llega, abre en el navegador. Cuando no baja nunca, `previa-no-baja.test.ts`.
 */

import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getLang, setLang, texto, usarTextos } from "../idioma";
import type { DepsDelCelular, EstadoPublico } from "./celular";
import { depsDeDemostracion } from "./demostracion";
import { campanaDeEjemplo } from "./ejemplo";
import { pintarLaCampana } from "./previa";
import { TEXTOS_CAMPANA } from "./textos";

/** El trozo de Abrir en el navegador baja recién cuando la prueba abre la puerta. */
const bajada = vi.hoisted(() => {
  let abrir: () => void = () => undefined;
  const puerta = new Promise<void>((listo) => {
    abrir = listo;
  });
  return { puerta, abrir: () => abrir() };
});
vi.mock("./abrir-en-app", async (orig) => {
  await bajada.puerta;
  return orig<typeof import("./abrir-en-app")>();
});
/** Un navegador de una app de Android de mentira: anota a dónde fue y qué copió. */
const afuera = vi.hoisted(() => ({ idas: [] as string[], copias: [] as string[] }));
vi.mock("../ui/abrir-afuera", async (orig) => ({
  ...(await orig<typeof import("../ui/abrir-afuera")>()),
  entornoDelNavegador: () => ({
    ua: "Mozilla/5.0 (Linux; Android 14; SM-A546E; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/125.0.0.0 Mobile Safari/537.36 Instagram 330.0.0.40.92 Android",
    ir: (enlace: string) => void afuera.idas.push(enlace),
    copiar: async (texto: string) => {
      afuera.copias.push(texto);
      return true;
    },
    seFue: async () => true,
  }),
}));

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
  bajada.abrir();
  document.body.innerHTML = "";
  ponerPortapapeles(false);
});

describe("Abrir en el navegador antes de que baje", () => {
  it("un toque antes de que llegue espera y, apenas llega, abre en el navegador una sola vez, sin copiar", async () => {
    const { raiz, boton } = await pintar();
    expect(boton.textContent).toBe(ES.cpAbrirNavegador);
    boton.click();
    boton.click();
    await asentar();
    expect(afuera.idas).toEqual([]);
    bajada.abrir();
    await vi.waitFor(() => expect(afuera.idas).toHaveLength(1));
    expect(afuera.idas[0]).toMatch(/^intent:\/\/tinkazo\.app\/participar\.html\?/u);
    expect(raiz.querySelector(".primary svg")).not.toBeNull();
    await asentar();
    // Dos toques mientras bajaba son un solo intento, y el portapapeles no se tocó.
    expect(afuera.idas).toHaveLength(1);
    expect(afuera.copias).toEqual([]);
    expect(copias).toEqual([]);
  });
});
