// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { RITMOS } from "../ritmos/elegidos";
import { RITMOS_ESCUCHA, TEXTOS_ESCUCHA } from "./escucha-textos";

/** Los ocho ritmos en la página de escucha, como los usa una persona: escuchar, votar, decir por qué no va y mandar los votos. */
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

  it("No va cuenta con el primer toque, y el motivo es opcional y se suma a ese voto", async () => {
    await abrir();
    boton("morenada", "va").click();
    const motivos = document.querySelector<HTMLElement>('.ritmo[data-ritmo="morenada"] .motivos')!;
    expect(motivos.hidden).toBe(true);
    boton("morenada", "no-va").click();
    expect(motivos.hidden).toBe(false);
    // Ya está anotado y guardado, aunque la persona se vaya sin decir por qué.
    const guardado = (): { va: boolean; motivo?: string; cuando: string }[] => JSON.parse(localStorage.getItem("tinkazo.escucha.ritmos")!) as { va: boolean; motivo?: string; cuando: string }[];
    expect(cuenta("morenada")).toBe("Dicen que va: 1. Dicen que no va: 1");
    expect(guardado().map((v) => [v.va, v.motivo])).toEqual([[true, undefined], [false, undefined]]);
    // Hay uno neutro, para quien no encuentra el suyo.
    const otra = [...motivos.querySelectorAll<HTMLButtonElement>(".motivo")].find((b) => b.textContent === "Otra cosa")!;
    otra.click();
    expect(cuenta("morenada")).toBe("Dicen que va: 1. Dicen que no va: 1");
    expect(motivos.hidden).toBe(true);
    expect(guardado().map((v) => [v.va, v.motivo])).toEqual([[true, undefined], [false, "cosa"]]);
    expect(Number.isNaN(Date.parse(guardado()[1]!.cuando))).toBe(false);
    // Un toque sin querer se deshace.
    boton("morenada", "deshacer").click();
    expect(cuenta("morenada")).toBe("Dicen que va: 1. Dicen que no va: 0");
  });

  it("el botón de mandar se prende con el primer voto, y si el navegador no deja anotar lo dice", async () => {
    await abrir();
    const mandar = document.querySelector<HTMLButtonElement>(".mandar")!, aviso = (): string => document.querySelector(".aviso-registro")!.textContent!;
    expect(mandar.disabled).toBe(true);
    expect(aviso()).toBe("");
    const anota = vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => { throw new Error("sin lugar"); });
    boton("cumbia", "va").click();
    expect(mandar.disabled).toBe(false);
    expect(aviso()).toBe(es.votosSinGuardar);
    expect(cuenta("cumbia")).toBe("Dicen que va: 1. Dicen que no va: 0");
    anota.mockRestore();
    boton("cumbia", "va").click();
    expect(aviso()).toBe("");
  });

  it("Mandar los votos abre WhatsApp con el mensaje escrito, y no dice que se mandó", async () => {
    await abrir();
    const abre = vi.spyOn(window, "open").mockReturnValue({ opener: null } as unknown as Window);
    boton("saya", "va").click();
    boton("cumbia", "no-va").click();
    document.querySelector<HTMLButtonElement>(".mandar")!.click();
    // En el mismo toque, sin esperar nada: después el navegador frena la pestaña.
    expect(abre).toHaveBeenCalledTimes(1);
    const a = new URL(String(abre.mock.calls[0]![0]));
    expect(a.host).toBe("web.whatsapp.com");
    expect(a.searchParams.get("text")).toContain("Saya: Sí va 1\nCumbia: No va 1");
    await Promise.resolve();
    expect(document.querySelector(".aviso-registro")!.textContent).toBe("");
    // Si WhatsApp no se abre ni se puede copiar, lo dice.
    abre.mockReturnValue(null);
    document.querySelector<HTMLButtonElement>(".mandar")!.click();
    await vi.waitFor(() => expect(document.querySelector(".aviso-registro")!.textContent).toBe(es.registroNoSalio));
    abre.mockRestore();
  });

  it("quien vuelve de escuchar uno en un juego cae en ese ritmo", async () => {
    const baja = vi.fn();
    Element.prototype.scrollIntoView = function (this: Element) { baja(this.id); };
    vi.resetModules();
    window.history.replaceState(null, "", "/escucha.html?escucha=1#ritmo-cueca");
    document.body.innerHTML = '<main><div id="escucha"></div></main>';
    await import("./escucha");
    expect(baja).toHaveBeenCalledWith("ritmo-cueca");
  });

  it("en inglés dice todo en inglés, sin letras con tilde fuera de los nombres", async () => {
    await abrir("en");
    const t = document.querySelector(".ritmos")!.textContent!;
    expect(t).toContain("The eight rhythms");
    expect(t).toMatch(/^[\x20-\x7e]+$/);
    expect(document.querySelector<HTMLAnchorElement>(".en-juego")!.getAttribute("href")).toContain("&lang=en");
  });
});
