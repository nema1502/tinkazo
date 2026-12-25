import { readFileSync } from "node:fs";
import { expect, it } from "vitest";

/** `main.ts` no se puede cargar en una prueba: se lee. Atrás hasta la portada la muestra, también si en el medio cambió el idioma (#854). */
it("la dirección sin ancla es la portada, y se mira con los dos avisos del navegador", () => {
  const main = readFileSync("src/main.ts", "utf8");
  expect(main).toContain('else if (h === "") setVista(deApp ? "app" : "portada"');
  for (const aviso of ["hashchange", "popstate"]) expect(main).toContain(`addEventListener("${aviso}", () => void porHash());`);
});
