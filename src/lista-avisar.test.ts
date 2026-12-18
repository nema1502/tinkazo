// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { T } from "./i18n";

/**
 * La lista del celular antes del sello (`lista.html`): quien no se encuentra tiene un botón para avisarle a quien
 * organiza, con el mensaje ya escrito y su nombre, el que buscó (docs/ux.md, principio 10). Con la lista ya sellada no
 * se ofrece: ya no se puede arreglar.
 */

const abiertas: string[] = [];

beforeEach(() => {
  vi.resetModules();
  abiertas.length = 0;
  vi.stubGlobal("matchMedia", (q: string) => ({ matches: false, media: q }));
  vi.stubGlobal("open", (url: string) => {
    abiertas.push(url);
    return { opener: null };
  });
  document.body.innerHTML = '<button id="l-avisar" hidden></button><p id="l-avisar-a-mano"></p>';
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("avisar que no estoy", () => {
  it("el mensaje dice que no aparece y con qué nombre, en los dos idiomas", async () => {
    const { mensajeDeAusencia } = await import("./lista-avisar");
    const { usarTextos } = await import("./idioma");
    usarTextos({ es: T.es as never, en: T.en as never });
    const es = mensajeDeAusencia("Nora Paz", "es");
    expect(es).toContain("Nora Paz");
    expect(es).toContain("no aparezco");
    expect(mensajeDeAusencia("Nora Paz", "en")).toContain("Nora Paz");
  });

  it("aparece solo sin resultados, con algo escrito y antes del sello", async () => {
    const { mostrarAvisar } = await import("./lista-avisar");
    const b = document.getElementById("l-avisar") as HTMLButtonElement;
    mostrarAvisar(b, { buscado: "Nora", encontrados: 0, sellada: false });
    expect(b.hidden).toBe(false);
    mostrarAvisar(b, { buscado: "Nora", encontrados: 1, sellada: false });
    expect(b.hidden).toBe(true);
    mostrarAvisar(b, { buscado: "  ", encontrados: 0, sellada: false });
    expect(b.hidden).toBe(true);
    mostrarAvisar(b, { buscado: "Nora", encontrados: 0, sellada: true });
    expect(b.hidden).toBe(true);
  });

  it("al tocarlo, en la compu abre WhatsApp Web con el mensaje y el nombre que se buscó", async () => {
    const { enlazarAvisar } = await import("./lista-avisar");
    const { usarTextos } = await import("./idioma");
    usarTextos({ es: T.es as never, en: T.en as never });
    const b = document.getElementById("l-avisar") as HTMLButtonElement;
    enlazarAvisar(b, () => " Nora Paz ", document.getElementById("l-avisar-a-mano") as HTMLElement);
    b.click();
    await vi.waitFor(() => expect(abiertas).toHaveLength(1));
    expect(abiertas[0]?.startsWith("https://web.whatsapp.com/send?text=")).toBe(true);
    expect(decodeURIComponent(abiertas[0]?.split("?text=")[1] ?? "")).toContain("Nora Paz.");
  });

  it("si el navegador no abrió WhatsApp y solo se copió, lo dice debajo del botón", async () => {
    vi.stubGlobal("open", () => null);
    Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText: async () => undefined } });
    const { enlazarAvisar } = await import("./lista-avisar");
    const { usarTextos } = await import("./idioma");
    usarTextos({ es: T.es as never, en: T.en as never });
    const b = document.getElementById("l-avisar") as HTMLButtonElement;
    const aMano = document.getElementById("l-avisar-a-mano") as HTMLElement;
    enlazarAvisar(b, () => "Nora", aMano);
    b.click();
    await vi.waitFor(() => expect(aMano.textContent).toBe(T.es.listaAvisarCopiado));
  });

  it("en la página: el botón nace escondido, con su texto en los dos idiomas", () => {
    const doc = new DOMParser().parseFromString(readFileSync("lista.html", "utf8"), "text/html");
    const b = doc.getElementById("l-avisar");
    expect(b?.hasAttribute("hidden")).toBe(true);
    expect(T.es[b?.dataset.i ?? ""]).toBe(b?.textContent);
    // Lo que se dice debajo del botón se anuncia al lector de pantalla.
    expect(doc.getElementById("l-avisar-a-mano")?.getAttribute("role")).toBe("status");
    for (const k of ["listaAvisar", "listaAvisarMsg", "listaAvisarCopiado"]) {
      for (const l of ["es", "en"] as const) {
        const v = String((T[l] as unknown as Record<string, unknown>)[k] ?? "");
        expect(v, `${l}.${k}`).not.toBe("");
        expect(v).not.toMatch(/[;«»\u00b7\u2014\u2192]/);
        if (l === "en") expect(v).toMatch(/^[\x20-\x7e]+$/);
      }
    }
    // Las páginas de lectura no cargan la familia de íconos de la herramienta (ficha.test.ts): el botón va con su palabra.
    expect(readFileSync("src/lista.ts", "utf8")).not.toContain("iconos.css");
  });
});
