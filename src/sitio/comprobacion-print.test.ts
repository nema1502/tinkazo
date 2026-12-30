// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { expect, it } from "vitest";

// jsdom no pagina: aplicamos solo las reglas de papel y dejamos los saltos reales para la vista previa.
function imprimir(pagina: string, contenido: string): void {
  document.body.className = "sitio";
  document.body.innerHTML = `<main>${contenido}</main>`;
  const hoja = document.createElement("style");
  hoja.textContent = ["comprobacion", pagina].map((nombre) => readFileSync(`src/sitio/${nombre}.css`, "utf8")).join("\n");
  document.head.replaceChildren(hoja);
  const reglas = Array.from(hoja.sheet!.cssRules).filter((r): r is CSSMediaRule => r instanceof CSSMediaRule && r.conditionText === "print");
  hoja.textContent += reglas.flatMap((r) => Array.from(r.cssRules, (regla) => regla.cssText)).join("\n");
}
const estilo = (selector: string) => getComputedStyle(document.querySelector(selector)!);

it("en papel no hay que desplazar la lista sellada ni los turnos", () => {
  imprimir("comprobar", '<div class="names"></div><ol class="winner-turnos"></ol><div class="s-acciones"></div>');
  for (const lista of [".names", ".winner-turnos"]) {
    expect(estilo(lista).display).toBe("block");
    expect(estilo(lista).maxHeight).toBe("none");
    expect(estilo(lista).overflow).toBe("visible");
  }
  expect(estilo(".s-acciones").display).toBe("none");
});

it("cada premio se mantiene junto y no sale la barra", () => {
  imprimir("evento", '<div class="s-camino"><section class="ev-sorteo"></section></div><div class="s-barra"></div>');
  expect(estilo(".ev-sorteo").breakInside).toBe("avoid");
  expect(estilo(".s-barra").display).toBe("none");
});

it("en papel cada plegado conserva su título, y no los dos que envuelven bloques con el suyo", () => {
  imprimir("comprobar", '<section class="ev3"><details class="ev3-plegado"><summary>Lo que no se puede probar</summary><ul><li>Uno</li></ul></details></section><details class="tecnico" id="verdict-tech"><summary>Detalles</summary></details><details id="s-tecnico"><summary>Ver el detalle</summary><details id="s-avanzado"><summary>Avanzado</summary></details></details><button>Mandar</button><div class="ev3-panel"><form class="ev3-buscar"></form></div>');
  for (const titulo of [".ev3 summary", "#verdict-tech > summary"]) expect(estilo(titulo).display, titulo).toBe("block");
  for (const control of ["#s-tecnico > summary", "#s-avanzado > summary", "button", ".ev3-panel:has(> .ev3-buscar)"]) expect(estilo(control).display, control).toBe("none");
});

it("en papel se ve el contenido de los plegados sin abrirlos en pantalla", () => {
  imprimir("comprobar", '<details id="s-tecnico"><details id="s-avanzado"></details></details>');
  expect(document.head.textContent).toMatch(/details::details-content\s*\{[^}]*content-visibility: visible/);
  expect(document.querySelector("details[open]")).toBeNull();
});
