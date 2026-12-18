// @vitest-environment jsdom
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

  it("los textos van en los dos idiomas, sin signos prohibidos, y el inglés en ASCII", () => {
    for (const k of ["salaMandar", "salaMandarMsg", "salaEnviado"]) {
      for (const l of ["es", "en"] as const) {
        const v = String((T[l] as unknown as Record<string, unknown>)[k] ?? "");
        expect(v, `${l}.${k}`).not.toBe("");
        expect(v).not.toMatch(/[;«»\u00b7\u2014\u2192]/);
        if (l === "en") expect(v).toMatch(/^[\x20-\x7e]+$/);
      }
    }
  });
});
