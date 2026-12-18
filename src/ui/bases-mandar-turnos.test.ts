// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { T } from "../i18n";

/**
 * El texto flotante de Mandar las bases sigue al modo, como el de Copiar las bases (`turnos.ts`): en Turnos y en Amigo
 * secreto no hay quién gane, y el texto no lo puede decir. Bases, antes de sellar, lleva un texto que sirve en los tres.
 */

const pagina = readFileSync(join(process.cwd(), "index.html"), "utf8");
const $ = (id: string): HTMLElement => document.getElementById(id) as HTMLElement;

async function montar(): Promise<typeof import("./turnos")> {
  vi.resetModules();
  sessionStorage.clear();
  history.replaceState(null, "", "/?modo=turnos&lang=es");
  document.body.innerHTML = new DOMParser().parseFromString(pagina, "text/html").body.innerHTML;
  const participants = await import("./participants");
  const ganadores = await import("./ganadores");
  const turnos = await import("./turnos");
  participants.bindParticipants();
  ganadores.montarGanadores();
  turnos.montarTurnos();
  return turnos;
}

afterEach(() => {
  history.replaceState(null, "", "/");
});

describe("el texto flotante de Mandar las bases", () => {
  it("sin modo, dice quién gana. En Turnos, el orden. En Amigo secreto, quién regala a quién", async () => {
    const turnos = await montar();
    expect($("btn-rules-mandar").dataset.iTitle).toBe("rulesNoteMandar");
    turnos.ponerModoTurnos(true);
    expect($("btn-rules-mandar").dataset.iTitle).toBe("turnsRulesNoteMandar");
    expect($("btn-rules-mandar").title).toBe(T.es.turnsRulesNoteMandar);
    turnos.ponerModoAmigo(true);
    expect($("btn-rules-mandar").dataset.iTitle).toBe("amigoRulesNoteMandar");
    expect($("btn-rules-mandar").title).toBe(T.es.amigoRulesNoteMandar);
    turnos.ponerModoAmigo(false);
    turnos.ponerModoTurnos(false);
    expect($("btn-rules-mandar").dataset.iTitle).toBe("rulesNoteMandar");
  });

  it("Bases, antes de sellar, no habla de quién gana: sirve en los tres modos", () => {
    const doc = new DOMParser().parseFromString(pagina, "text/html");
    expect(doc.getElementById("btn-rules-pre")?.dataset.iTitle).toBe("rulesNotePreMandar");
  });

  it("los textos van en los dos idiomas, sin signos prohibidos, el inglés en ASCII, y los de los modos no dicen quién gana", () => {
    for (const k of ["rulesNotePreMandar", "turnsRulesNoteMandar", "amigoRulesNoteMandar"]) {
      for (const l of ["es", "en"] as const) {
        const v = String((T[l] as unknown as Record<string, unknown>)[k] ?? "");
        expect(v, `${l}.${k}`).not.toBe("");
        expect(v).not.toMatch(/[;«»·—→]/);
        if (l === "en") expect(v).toMatch(/^[\x20-\x7e]+$/);
        expect(v).not.toMatch(/gana|winner|wins/i);
      }
    }
  });
});
