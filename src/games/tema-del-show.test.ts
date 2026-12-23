import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";
import { showDeNoche } from "./tema-del-show";

/** Una página con esa cara y ese tema elegido, en un aparato de noche o de día. */
function enUna(cara: "nueva" | "de antes", tema: "" | "light" | "dark", aparato: "noche" | "dia"): boolean {
  vi.stubGlobal("document", { body: { dataset: cara === "nueva" ? { mundo: "1" } : {} }, documentElement: { dataset: tema ? { theme: tema } : {} } });
  vi.stubGlobal("matchMedia", (q: string) => ({ matches: q.includes("dark") === (aparato === "noche") }));
  return showDeNoche();
}
afterEach(() => vi.unstubAllGlobals());

describe("de qué colores va el show", () => {
  it("con la cara nueva siempre es de noche, también en un aparato en claro y con la página de día", () => {
    for (const tema of ["", "light", "dark"] as const) for (const aparato of ["noche", "dia"] as const) expect(enUna("nueva", tema, aparato), `${tema} ${aparato}`).toBe(true);
  });

  it("sin ella manda el tema de la página, y si no eligió, el del aparato", () => {
    expect(enUna("de antes", "", "dia")).toBe(false);
    expect(enUna("de antes", "", "noche")).toBe(true);
    expect(enUna("de antes", "light", "noche")).toBe(false);
    expect(enUna("de antes", "dark", "dia")).toBe(true);
  });

  it("el estadio, el show sin 3D y la foto que se baja antes hacen la misma pregunta", () => {
    for (const f of ["pixi/stage.ts", "mundo/index.ts", "engine.ts", "tres/sapo-3d.ts"]) {
      const codigo = readFileSync(new URL(f, import.meta.url), "utf8");
      expect(codigo, f).toMatch(/\bshowDeNoche\(\)/);
      expect(codigo, f).not.toContain("prefers-color-scheme");
    }
  });
});
