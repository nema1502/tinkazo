// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { T } from "../i18n";

/**
 * Lo que el Amigo secreto no protege, antes de sellar y a la vista de quien toca: quien organiza ve el reparto, y quien tenga
 * la lista y el número del sorteo lo puede calcular. No depende de pasar el mouse ni del lector de pantalla: con el modo elegido
 * hay un botón con ícono que lo despliega, con el dedo o con el teclado. Con 2 o 3 personas, que no hay secreto se dice solo.
 */

const pagina = readFileSync(join(process.cwd(), "index.html"), "utf8");
const $ = (id: string): HTMLElement | null => document.getElementById(id);
const nombres = (n: number): string => Array.from({ length: n }, (_, i) => `Participante ${i + 1}`).join("\n");

async function montar(n: number): Promise<typeof import("./turnos")> {
  vi.resetModules();
  sessionStorage.clear();
  document.body.innerHTML = new DOMParser().parseFromString(pagina, "text/html").body.innerHTML;
  (await import("../i18n")).setLang("es");
  const participants = await import("./participants");
  const ganadores = await import("./ganadores");
  const turnos = await import("./turnos");
  participants.bindParticipants();
  ganadores.montarGanadores();
  turnos.montarTurnos();
  const ta = $("ta") as HTMLTextAreaElement;
  ta.value = nombres(n);
  ta.dispatchEvent(new Event("input", { bubbles: true }));
  return turnos;
}

beforeEach(() => {
  document.body.innerHTML = "";
});

describe("el Amigo secreto dice lo que no protege", () => {
  it("con el modo elegido hay un botón con ícono que despliega la línea, y la vuelve a plegar", async () => {
    const turnos = await montar(6);
    turnos.ponerModoAmigo(true);
    const boton = $("btn-amigo-privacidad") as HTMLButtonElement | null;
    const linea = $("amigo-privacidad");
    expect(boton).not.toBeNull();
    expect(boton?.closest("[hidden]")).toBeNull();
    expect(boton?.dataset.ico).toBeTruthy();
    expect(boton?.textContent?.trim()).toBe(T.es.amigoPrivacidadBtn);
    expect(boton?.getAttribute("aria-controls")).toBe("amigo-privacidad");
    expect(boton?.getAttribute("aria-expanded")).toBe("false");
    expect(linea?.hidden).toBe(true);
    boton?.click();
    expect(boton?.getAttribute("aria-expanded")).toBe("true");
    expect(linea?.hidden).toBe(false);
    expect(linea?.closest("[hidden]")).toBeNull();
    expect(linea?.classList.contains("sr-only")).toBe(false);
    expect(linea?.textContent).toBe(T.es.amigoPrivacidad);
    boton?.click();
    expect(linea?.hidden).toBe(true);
  });

  it("con otro modo no está, y al volver al Amigo secreto arranca plegada", async () => {
    const turnos = await montar(6);
    expect($("btn-amigo-privacidad")?.closest("[hidden]") ?? null).not.toBeNull();
    turnos.ponerModoAmigo(true);
    ($("btn-amigo-privacidad") as HTMLButtonElement).click();
    turnos.ponerModoTurnos(true);
    expect($("btn-amigo-privacidad")?.closest("[hidden]")).not.toBeNull();
    turnos.ponerModoAmigo(true);
    expect($("amigo-privacidad")?.hidden).toBe(true);
    expect($("btn-amigo-privacidad")?.getAttribute("aria-expanded")).toBe("false");
  });

  it("la línea dice que se puede calcular con la lista y el número, en los dos idiomas y sin signos que no van", () => {
    expect(T.es.amigoPrivacidad).toMatch(/lista/);
    expect(T.es.amigoPrivacidad).toMatch(/calcular/);
    expect(T.en.amigoPrivacidad).toMatch(/list/);
    expect(T.en.amigoPrivacidad).toMatch(/work (it )?out/);
    for (const k of ["amigoPrivacidad", "amigoPrivacidadBtn"] as const) {
      expect(T.en[k], k).toMatch(/^[\x20-\x7e]+$/u);
      for (const texto of [T.es[k], T.en[k]]) expect(texto, k).not.toMatch(/[;«»"“”—–·→]/u);
    }
  });
});

describe("con 2 o 3 personas no hay secreto, y se dice a la vista", () => {
  it("con 3 personas la nota del selector se ve y lo dice, y con 4 se va", async () => {
    const turnos = await montar(3);
    turnos.ponerModoAmigo(true);
    const nota = $("turnos-nota") as HTMLElement;
    expect(nota.hidden).toBe(false);
    expect(nota.textContent).toBe(T.es.amigoPrivacidadPoca);
    const ta = $("ta") as HTMLTextAreaElement;
    ta.value = nombres(4);
    ta.dispatchEvent(new Event("input", { bubbles: true }));
    expect(nota.hidden).toBe(true);
  });
});
