// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { RITMOS } from "../ritmos/elegidos";
import { RITMOS_ESCUCHA, TEXTOS_ESCUCHA } from "./escucha-textos";

/** Los ocho ritmos en la página de escucha, como los usa una persona: escuchar, votar, decir por qué no va y guardar. */
const es = TEXTOS_ESCUCHA.es;
let fuentes: { onended: (() => void) | null }[] = [];
let armados = 0, falla = false;

class ContextoSinParlante {
  constructor(_canales: number, readonly length: number, readonly sampleRate: number) {}
}
class Parlante {
  state = "running";
  destination = {};
  resume = (): Promise<void> => Promise.resolve();
  createBufferSource = (): object => {
    const f = { buffer: null, onended: null, connect: vi.fn(), disconnect: vi.fn(), start: vi.fn(), stop: vi.fn() };
    fuentes.push(f);
    return f;
  };
}
vi.mock("../ritmos/muestra", () => ({ duraLaMuestra: () => 1, armarMuestra: () => (armados++, falla ? Promise.reject(new Error("sin memoria")) : Promise.resolve({} as AudioBuffer)) }));

const boton = (r: string, clase: string): HTMLButtonElement => document.querySelector<HTMLButtonElement>(`.ritmo[data-ritmo="${r}"] .${clase}`)!;
const cuenta = (r: string): string => document.querySelector(`.ritmo[data-ritmo="${r}"] .cuenta`)!.textContent!;
const barra = (): HTMLElement => document.querySelector<HTMLElement>(".barra")!;

async function abrir(lang = "es"): Promise<void> {
  vi.resetModules();
  window.history.replaceState(null, "", `/escucha.html?escucha=1&lang=${lang}`);
  document.body.innerHTML = '<main><div id="escucha"></div></main>';
  await import("./escucha");
}

beforeEach(() => {
  fuentes = [];
  armados = 0;
  falla = false;
  Object.assign(window, { AudioContext: Parlante, OfflineAudioContext: ContextoSinParlante });
});
afterEach(() => {
  document.body.innerHTML = "";
  localStorage.clear();
  window.history.replaceState(null, "", "/");
  for (const k of ["AudioContext", "OfflineAudioContext"]) delete (window as unknown as Record<string, unknown>)[k];
});

describe("los ocho ritmos en la página de escucha", () => {
  it("van arriba de todo, antes que los juegos, cada uno con su nombre, su botón y su voto", async () => {
    await abrir();
    const orden = [...document.querySelectorAll("#escucha .ritmo, #escucha .tarjeta")].map((e) => (e as HTMLElement).dataset["ritmo"] ?? "juego");
    expect(orden.slice(0, 8)).toEqual([...RITMOS]);
    expect(orden.slice(8).every((x) => x === "juego")).toBe(true);
    for (const r of RITMOS) {
      expect(document.getElementById(`ritmo-${r}`)?.textContent).toBe(RITMOS_ESCUCHA[r].nombre);
      expect(boton(r, "escuchar").getAttribute("aria-label")).toBe(`Escuchar ${RITMOS_ESCUCHA[r].nombre}`);
      expect(document.querySelector<HTMLAnchorElement>(`.ritmo[data-ritmo="${r}"] .en-juego`)?.getAttribute("href")).toBe(`/?demo=race&lead=3&ritmo=${r}`);
      expect(cuenta(r)).toBe(es.ritmoSinVotos);
    }
  });

  it("al tocar Escuchar la barra dice qué se arma, después qué suena, y al terminar se va", async () => {
    await abrir();
    boton("saya", "escuchar").click();
    expect(barra().textContent).toContain("Armando Saya");
    expect(barra().querySelector<HTMLButtonElement>(".parar")!.disabled).toBe(false);
    await vi.waitFor(() => expect(barra().dataset["estado"]).toBe("listo"));
    expect(barra().textContent).toContain("Suena Saya");
    fuentes[0]!.onended!();
    expect(barra().dataset["estado"]).toBe("nada");
    expect(barra().querySelector(".estado")!.textContent).toBe("");
    expect(armados).toBe(1);
  });

  it("si no se pudo armar lo dice, y no se queda armando", async () => {
    await abrir();
    falla = true;
    boton("cueca", "escuchar").click();
    await vi.waitFor(() => expect(barra().dataset["estado"]).toBe("fallo"));
    expect(barra().textContent).toContain(`Cueca: ${es.escuchaNoArmo}`);
    expect(barra().querySelector<HTMLButtonElement>(".parar")!.disabled).toBe(true);
  });

  it("un voto a favor se cuenta y sigue ahí al volver a abrir la página", async () => {
    await abrir();
    boton("caporal", "va").click();
    boton("caporal", "va").click();
    expect(cuenta("caporal")).toBe("Dicen que va: 2. Dicen que no va: 0");
    await abrir();
    expect(cuenta("caporal")).toBe("Dicen que va: 2. Dicen que no va: 0");
  });

  it("No va pide el motivo, y con uno solo el ritmo queda apagado", async () => {
    await abrir();
    boton("morenada", "va").click();
    const motivos = document.querySelector<HTMLElement>('.ritmo[data-ritmo="morenada"] .motivos')!;
    expect(motivos.hidden).toBe(true);
    boton("morenada", "no-va").click();
    expect(motivos.hidden).toBe(false);
    expect(boton("morenada", "no-va").getAttribute("aria-expanded")).toBe("true");
    // Todavía no dijo nada: recién cuenta al elegir por qué.
    expect(cuenta("morenada")).toBe("Dicen que va: 1. Dicen que no va: 0");
    motivos.querySelectorAll<HTMLButtonElement>(".motivo")[2]!.click();
    expect(cuenta("morenada")).toBe("Dicen que va: 1. Dicen que no va: 1. Queda apagado");
    expect(document.querySelector('.ritmo[data-ritmo="morenada"]')!.classList.contains("apagado")).toBe(true);
    expect(motivos.hidden).toBe(true);
    const guardado = JSON.parse(localStorage.getItem("tinkazo.escucha.ritmos")!) as { motivo?: string; cuando: string }[];
    expect(guardado[1]!.motivo).toBe("lento");
    expect(Number.isNaN(Date.parse(guardado[1]!.cuando))).toBe(false);
    // Un toque sin querer se deshace.
    boton("morenada", "deshacer").click();
    expect(cuenta("morenada")).toBe("Dicen que va: 1. Dicen que no va: 0");
  });

  it("el botón de guardar se prende con el primer voto, y si el navegador no deja anotar lo dice", async () => {
    await abrir();
    const guardar = document.querySelector<HTMLButtonElement>(".guardar")!, aviso = (): string => document.querySelector(".aviso-registro")!.textContent!;
    expect(guardar.disabled).toBe(true);
    expect(aviso()).toBe(es.registroVacio);
    const anota = vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => { throw new Error("sin lugar"); });
    boton("cumbia", "va").click();
    expect(guardar.disabled).toBe(false);
    expect(aviso()).toBe(es.votosSinGuardar);
    expect(cuenta("cumbia")).toBe("Dicen que va: 1. Dicen que no va: 0");
    anota.mockRestore();
    boton("cumbia", "va").click();
    expect(aviso()).toBe("");
  });

  it("en inglés dice todo en inglés, sin letras con tilde fuera de los nombres", async () => {
    await abrir("en");
    const t = document.querySelector(".ritmos")!.textContent!;
    expect(t).toContain("The eight rhythms");
    expect(t).toMatch(/^[\x20-\x7e]+$/);
    expect(document.querySelector<HTMLAnchorElement>(".en-juego")!.getAttribute("href")).toContain("&lang=en");
  });
});
