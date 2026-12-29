// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { T } from "../i18n";

/**
 * La lista en grande (`sala.ts`): el enlace de la lista se manda al grupo en un toque (docs/ux.md, principio 10). En la
 * compu abre WhatsApp Web con el mensaje y el enlace escritos, en el celular el menú del teléfono. Si no sale nada, el
 * enlace queda a la vista, elegido, y nunca un prompt del navegador.
 */

vi.mock("./participants", () => ({ parseNames: () => ["Ana", "Beto", "Carla"] }));
vi.mock("./qr", () => ({ pintarQr: async () => true }));
vi.mock("../contar", () => ({ contar: () => undefined }));

const abiertas: string[] = [];
const preguntar = vi.fn();

beforeEach(() => {
  vi.resetModules();
  abiertas.length = 0;
  preguntar.mockReset();
  document.body.innerHTML = '<input id="prize" value="Una pizza">';
  history.replaceState(null, "", "/?lang=es");
  vi.stubGlobal("matchMedia", (q: string) => ({ matches: false, media: q }));
  vi.stubGlobal("open", (url: string) => {
    abiertas.push(url);
    return { opener: null };
  });
  vi.stubGlobal("prompt", preguntar);
  vi.stubGlobal("CompressionStream", undefined);
  Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText: async () => undefined } });
});

afterEach(() => {
  vi.unstubAllGlobals();
  document.querySelector(".sala")?.remove();
});

async function abrir(): Promise<HTMLElement> {
  const { mostrarLista } = await import("./sala");
  await mostrarLista();
  const sala = document.querySelector<HTMLElement>(".sala") as HTMLElement;
  await vi.waitFor(() => expect(sala.dataset.url).toBeTruthy());
  return sala;
}

it("la lista mantiene la pantalla encendida hasta el cierre o el juego", async () => {
  const { despiertaPedida } = await import("./despierta");
  const sala = await abrir();
  expect(despiertaPedida()).toBe(true);
  sala.querySelector<HTMLButtonElement>("[data-cerrar]")!.click();
  expect(despiertaPedida()).toBe(false);
  await abrir();
  expect(despiertaPedida()).toBe(true);
  document.dispatchEvent(new Event("tinkazo:show"));
  expect(despiertaPedida()).toBe(false);
});

describe("la lista en grande encierra el teclado", () => {
  it("el Tab da la vuelta adentro y no cae en los botones de atrás", async () => {
    document.body.insertAdjacentHTML("beforeend", '<button id="atras">Detalles</button>');
    const sala = await abrir(), botones = [...sala.querySelectorAll("button")], primero = botones[0] as HTMLElement, ultimo = botones[botones.length - 1] as HTMLElement;
    const tab = (shiftKey: boolean): boolean => (document.activeElement as HTMLElement).dispatchEvent(new KeyboardEvent("keydown", { key: "Tab", shiftKey, bubbles: true, cancelable: true }));
    ultimo.focus();
    expect(tab(false)).toBe(false);
    expect(document.activeElement).toBe(primero);
    expect(tab(true)).toBe(false);
    expect(document.activeElement).toBe(ultimo);
  });

  it("lo que la hoja de estilos esconde no cuenta: con el QR guardado, Mayúsculas y Tab van al último que se ve", async () => {
    const sala = await abrir(), qr = sala.querySelector<HTMLElement>(".sala-qr") as HTMLElement;
    const seVen = [...sala.querySelectorAll("button")].filter((b) => !qr.contains(b)), primero = seVen[0] as HTMLElement;
    expect(qr.querySelectorAll("button").length).toBeGreaterThan(0);
    const hoja = document.createElement("style");
    hoja.textContent = ".sala-qr { display: none }";
    document.head.append(hoja);
    primero.focus();
    const siguio = primero.dispatchEvent(new KeyboardEvent("keydown", { key: "Tab", shiftKey: true, bubbles: true, cancelable: true }));
    hoja.remove();
    expect(siguio).toBe(false);
    expect(document.activeElement).toBe(seVen[seVen.length - 1]);
  });

  it("al cerrarla la página ya está encendida cuando el foco vuelve al botón que la abrió", async () => {
    document.body.insertAdjacentHTML("beforeend", '<main><button id="btn-sala">Ver la lista en grande</button></main>');
    const { cuidarLoTapado } = await import("./lo-tapado"), soltar = cuidarLoTapado();
    const b = document.getElementById("btn-sala") as HTMLElement, pagina = b.parentElement as HTMLElement;
    b.focus();
    const sala = await abrir();
    expect(pagina.hasAttribute("inert")).toBe(true);
    const alVolver: boolean[] = [];
    b.addEventListener("focus", () => alVolver.push(pagina.hasAttribute("inert")));
    sala.querySelector<HTMLButtonElement>("[data-cerrar]")?.click();
    expect(alVolver).toEqual([false]);
    soltar();
  });
});

describe("la lista en grande se manda al grupo", () => {
  it("Mandar al grupo, con el ícono de compartir, abre WhatsApp Web con el mensaje y el enlace de la lista", async () => {
    const sala = await abrir();
    const b = sala.querySelector<HTMLButtonElement>("[data-mandar]");
    expect(b?.dataset.ico).toBe("compartir");
    expect(b?.textContent).toBe(T.es.salaMandar);
    b?.click();
    await vi.waitFor(() => expect(abiertas).toHaveLength(1));
    const texto = decodeURIComponent(abiertas[0]?.split("?text=")[1] ?? "");
    expect(abiertas[0]?.startsWith("https://web.whatsapp.com/send?text=")).toBe(true);
    expect(texto).toContain(sala.dataset.url ?? "sin enlace");
    expect(texto.startsWith(String(T.es.salaMandarMsg).split("{enlace}")[0] ?? "")).toBe(true);
  });

  it("si no se puede abrir ni copiar, el enlace queda a la vista y elegido, sin prompt", async () => {
    vi.stubGlobal("open", () => null);
    Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText: async () => Promise.reject(new Error("no")) } });
    const sala = await abrir();
    sala.querySelector<HTMLButtonElement>("[data-mandar]")?.click();
    await vi.waitFor(() => expect(sala.querySelector<HTMLInputElement>(".sala-a-mano")?.value).toBe(sala.dataset.url));
    expect(preguntar).not.toHaveBeenCalled();
  });

  it("Copiar enlace queda al lado de Mandar, para Telegram, un correo o Luma: copia el enlace y lo dice", async () => {
    const escrito: string[] = [];
    Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText: async (s: string) => void escrito.push(s) } });
    const sala = await abrir();
    const b = sala.querySelector<HTMLButtonElement>("[data-copiar]");
    expect(b?.dataset.ico).toBe("copiar");
    expect(b?.textContent).toBe(T.es.salaCopiarEnlace);
    expect(sala.querySelector("[data-mandar]")?.nextElementSibling).toBe(b);
    // Uno al lado del otro: uno debajo del otro, el recuadro del QR no entraba en una pantalla baja.
    expect(b?.parentElement?.classList.contains("sala-qr-acciones")).toBe(true);
    const estilos = readFileSync("src/styles.css", "utf8");
    expect(/\.sala-qr-acciones\s*\{[^}]*display:\s*flex/.test(estilos)).toBe(true);
    b?.click();
    await vi.waitFor(() => expect(b?.textContent).toBe(T.es.salaCopiado));
    expect(escrito).toEqual([sala.dataset.url]);
    expect(abiertas).toEqual([]);
  });

  it("si Copiar no puede, el enlace queda a la vista y elegido, sin prompt", async () => {
    Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText: async () => Promise.reject(new Error("no")) } });
    const sala = await abrir();
    sala.querySelector<HTMLButtonElement>("[data-copiar]")?.click();
    await vi.waitFor(() => expect(sala.querySelector<HTMLInputElement>(".sala-a-mano")?.value).toBe(sala.dataset.url));
    expect(preguntar).not.toHaveBeenCalled();
  });

  it("los textos van en los dos idiomas, sin signos prohibidos, y el inglés en ASCII", () => {
    for (const k of ["salaMandar", "salaMandarMsg", "salaEnviado", "salaCopiarEnlace"]) {
      for (const l of ["es", "en"] as const) {
        const v = String((T[l] as unknown as Record<string, unknown>)[k] ?? "");
        expect(v, `${l}.${k}`).not.toBe("");
        expect(v).not.toMatch(/[;«»\u00b7\u2014\u2192]/);
        if (l === "en") expect(v).toMatch(/^[\x20-\x7e]+$/);
      }
    }
  });
});

it("el puntero se esconde a los cuatro segundos, vuelve al moverlo y se suelta al cerrar", async () => {
  vi.useFakeTimers();
  try {
    const sala = await abrir();
    const oculto = () => sala.classList.contains("sin-puntero");
    expect(oculto()).toBe(false);
    vi.advanceTimersByTime(4000);
    expect(oculto()).toBe(true);
    sala.dispatchEvent(new MouseEvent("pointermove"));
    expect(oculto()).toBe(false);
    vi.advanceTimersByTime(4000);
    expect(oculto()).toBe(true);
    sala.querySelector<HTMLButtonElement>("[data-cerrar]")!.click();
    sala.dispatchEvent(new MouseEvent("pointermove"));
    vi.advanceTimersByTime(4000);
    expect(oculto()).toBe(false);
  } finally {
    vi.useRealTimers();
  }
});
