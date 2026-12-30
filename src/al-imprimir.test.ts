// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { beforeEach, expect, it } from "vitest";
import "./al-imprimir";

const avisar = (que: "beforeprint" | "afterprint"): void => void dispatchEvent(new Event(que));
const estado = (): unknown => ({
  abiertos: [...document.querySelectorAll("details")].map((d) => d.open),
  filas: [...document.querySelectorAll<HTMLElement>(".gan-lista > li")].map((f) => f.hidden),
});

beforeEach(() => {
  const filas = Array.from({ length: 14 }, (_, i) => `<li${i >= 10 ? " hidden" : ""}>Premio ${i + 1}</li>`).join("");
  document.body.innerHTML = `<main><details><summary>Uno</summary><details><summary>Adentro</summary></details></details><details open><summary>Dos</summary></details><ol class="gan-lista">${filas}</ol></main><footer><details><summary>Pie</summary></details></footer>`;
});

it("al imprimir se abren los plegados y salen todas las filas de premios, y al terminar vuelve como estaba", () => {
  const antes = estado();
  avisar("beforeprint");
  expect(estado()).toEqual({ abiertos: [true, true, true, false], filas: Array(14).fill(false) });
  avisar("afterprint");
  expect(estado()).toEqual(antes);
});

it("si el navegador avisa dos veces antes de imprimir, igual vuelve como estaba", () => {
  const antes = estado();
  avisar("beforeprint");
  avisar("beforeprint");
  avisar("afterprint");
  avisar("afterprint");
  expect(estado()).toEqual(antes);
});

it("lo traen las dos páginas de comprobar", () => {
  for (const pagina of ["verify", "evento"]) expect(readFileSync(`src/${pagina}.ts`, "utf8")).toContain('import "./al-imprimir";');
});
