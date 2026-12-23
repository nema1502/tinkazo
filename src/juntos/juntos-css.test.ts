import { readFileSync } from "node:fs";
import { expect, it } from "vitest";

const css = readFileSync("src/juntos/juntos.css", "utf8");

it("con la pantalla muy ampliada la barra de arriba va en el flujo, a cualquier alto: fija tapaba el comienzo de lo que salió", () => {
  // En dos renglones mide el doble de los 64 px que la capa le reserva a una barra fija en una pantalla baja.
  const angosta = /@media \(max-width: 300px\) \{(.*)\}/u.exec(css)?.[1] ?? "";
  expect(angosta).toMatch(/\.juntos\.espera \{ padding-top: max\(16px, env\(safe-area-inset-top, 0px\)\); \}/u);
  expect(angosta).toMatch(/\.juntos \.espera-top \{[^}]*position: static; order: -1; align-self: stretch;[^}]*\}/u);
});
