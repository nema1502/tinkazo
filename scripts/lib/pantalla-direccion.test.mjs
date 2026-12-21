/**
 * El auditor de pantalla mira lo que ve la sala: desde que los juegos se ven en 3D por defecto, sin `--motor` la
 * dirección no lleva `motor=` (que apagaría el 3D), así `--compartir` mide el 3D con el modo prendido en la pestaña.
 */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { direccionDePantalla } from "./pantalla-direccion.mjs";

const scripts = join(dirname(fileURLToPath(import.meta.url)), "..");

describe("la dirección del auditor de pantalla", () => {
  it("sin --motor no lleva motor=: mide lo que ve la sala, el 3D en los juegos de la lista", () => {
    const url = new URL(direccionDePantalla({ base: "http://localhost:4606", juego: "trompo", semilla: "ab12" }));
    expect(url.origin).toBe("http://localhost:4606");
    expect(url.searchParams.get("pose")).toBe("trompo");
    expect(url.searchParams.get("semilla")).toBe("ab12");
    expect(url.searchParams.has("motor")).toBe(false);
    expect(url.searchParams.has("theme")).toBe(false);
  });

  it("con --motor lo pide a propósito: 2d o pixi para el respaldo, 3d para forzarlo", () => {
    for (const motor of ["2d", "pixi", "3d"]) {
      const url = new URL(direccionDePantalla({ base: "http://localhost:4606/", juego: "race", semilla: "ab12", motor, tema: "dark" }));
      expect(url.searchParams.get("motor"), motor).toBe(motor);
      expect(url.searchParams.get("theme"), motor).toBe("dark");
    }
  });

  it("el auditor arma la dirección con esta función, sin motor por defecto, y abre cada página sin el recuerdo del 3D", () => {
    const src = readFileSync(join(scripts, "audit-pantalla.mjs"), "utf8");
    expect(src).toMatch(/const motor = opt\("--motor", ""\);/);
    expect(src).toMatch(/direccionDePantalla\(\{ base, juego, semilla, motor, tema \}\)/);
    expect(src).not.toMatch(/&motor=\$\{motor\}/);
    expect(src).toMatch(/launch\(\{[^}]*sinRecuerdo3D: true[^}]*\}\)/);
  });
});
