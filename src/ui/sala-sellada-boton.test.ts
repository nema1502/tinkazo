// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Con la lista sellada, la ficha se va de la pantalla y con ella el botón de verla en grande. La lista sellada en grande
 * (numerada, con el principio de la huella y el QR para que cada uno se busque) sigue teniendo su botón en la espera, y al
 * cerrarla el foco vuelve al botón que la abrió.
 */

vi.mock("./qr", () => ({ pintarQr: async () => false }));
vi.mock("../protocol/proof", async (orig) => ({
  ...(await orig<typeof import("../protocol/proof")>()),
  previewUrl: async () => "https://tinkazo.app/lista.html#x",
}));

const leer = (ruta: string): string => readFileSync(join(process.cwd(), ruta), "utf8");
const pagina = leer("index.html");

beforeEach(() => {
  vi.resetModules();
  sessionStorage.clear();
  document.body.innerHTML = new DOMParser().parseFromString(pagina, "text/html").body.innerHTML;
});

describe("la lista sellada en grande", () => {
  it("tiene su botón en la espera, fuera de la ficha, con ícono y su nombre para el lector de pantalla", () => {
    const boton = document.getElementById("btn-sala-sellada") as HTMLButtonElement | null;
    expect(boton).not.toBeNull();
    expect(boton?.closest("#wait-box")).not.toBeNull();
    expect(boton?.closest("#sec-participants")).toBeNull();
    expect(boton?.dataset.ico).toBeTruthy();
    expect(boton?.dataset.iAria).toBe("salaBtn");
    expect(boton?.dataset.iTitle).toBe("salaBtn");
  });

  it("lo atiende la página: abre la misma sala que el botón de la ficha", () => {
    expect(leer("src/main.ts")).toMatch(/const salaSellada = \$\("btn-sala-sellada"\);\r?\nsalaSellada\.addEventListener\("click", \(\) => void import\("\.\/ui\/sala"\)\.then\(\(m\) => m\.mostrarLista\(salaSellada\)\)\);/);
  });

  it("al cerrar la sala, el foco vuelve al botón que la abrió", async () => {
    const p = await import("./participants");
    p.bindParticipants();
    const ta = document.getElementById("ta") as HTMLTextAreaElement;
    ta.value = "Ana\nBeto\nNora";
    ta.dispatchEvent(new Event("input", { bubbles: true }));
    const boton = document.getElementById("btn-sala-sellada") as HTMLButtonElement;
    boton.focus();
    const { mostrarLista } = await import("./sala");
    await mostrarLista();
    document.querySelector<HTMLButtonElement>(".sala [data-cerrar]")?.click();
    expect(document.querySelector(".sala")).toBeNull();
    expect(document.activeElement).toBe(boton);
  });

  it("también vuelve al botón que la abrió si el toque no le dio el foco (Safari no enfoca los botones al tocarlos)", async () => {
    const p = await import("./participants");
    p.bindParticipants();
    const ta = document.getElementById("ta") as HTMLTextAreaElement;
    ta.value = "Ana\nBeto\nNora";
    ta.dispatchEvent(new Event("input", { bubbles: true }));
    const boton = document.getElementById("btn-sala-sellada") as HTMLButtonElement;
    (document.activeElement as HTMLElement | null)?.blur();
    const { mostrarLista } = await import("./sala");
    await mostrarLista(boton);
    document.querySelector<HTMLButtonElement>(".sala [data-cerrar]")?.click();
    expect(document.activeElement).toBe(boton);
  });
});
