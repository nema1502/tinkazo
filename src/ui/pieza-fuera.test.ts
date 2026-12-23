// @vitest-environment jsdom
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { mostrarPieza } from "./pieza-fuera";

/** Lo de otras páginas, que no están abiertas mientras se sortea. */
const DE_OTRAS_PAGINAS = ["src/campana/cara/lista.css", "src/sitio/comprobar.css"];

/** Los `:has(...)` de un texto que adentro preguntan por el atributo `style`. */
function losQuePreguntanPorElEstilo(css: string): string[] {
  const salen: string[] = [];
  for (let i = css.indexOf(":has("); i >= 0; i = css.indexOf(":has(", i + 1)) {
    let hondo = 0, j = i + 4;
    do hondo += css[j] === "(" ? 1 : css[j] === ")" ? -1 : 0;
    while (hondo > 0 && ++j < css.length);
    const entero = css.slice(i, j + 1);
    if (entero.includes("[style")) salen.push(entero);
  }
  return salen;
}

const hojas = (readdirSync("src", { recursive: true }) as string[])
  .map((f) => join("src", f).replaceAll("\\", "/"))
  .filter((f) => /\.(?:css|ts)$/.test(f) && !f.endsWith(".test.ts") && !DE_OTRAS_PAGINAS.includes(f));

describe("la marca de una pieza que no se ve", () => {
  it("va y viene con ella, y no toca lo demás de su estilo", () => {
    const p = document.createElement("p");
    p.style.color = "red";
    mostrarPieza(p, false);
    expect([p.style.display, p.hasAttribute("data-fuera")]).toEqual(["none", true]);
    mostrarPieza(p, true);
    expect([p.style.display, p.hasAttribute("data-fuera")]).toEqual(["", false]);
    mostrarPieza(p, true, "block");
    expect([p.style.display, p.style.color, p.hasAttribute("data-fuera")]).toEqual(["block", "red", false]);
  });

  it("ninguna regla de la herramienta pregunta por el estilo en línea adentro de :has: cada cambio revisaría la página entera", () => {
    expect(losQuePreguntanPorElEstilo('.a:has(> :not(:is(.b, [style*="none"]))) { margin: 0; }')).toHaveLength(1);
    expect(losQuePreguntanPorElEstilo('.a:has(.b) [style*="none"] { margin: 0; }')).toEqual([]);
    expect(hojas).toEqual(expect.arrayContaining(["src/ficha.css", "src/ui/show/show.css", "src/ui/video/video.css"]));
    for (const hoja of [...hojas, "index.html"]) expect(losQuePreguntanPorElEstilo(readFileSync(hoja, "utf8")), hoja).toEqual([]);
  });

  it("en la página, lo que empieza escondido y mira una regla empieza con la marca", () => {
    const doc = new DOMParser().parseFromString(readFileSync("index.html", "utf8"), "text/html");
    for (const id of ["cupo-linea", "qr-box"]) expect([id, doc.getElementById(id)?.style.display, doc.getElementById(id)?.hasAttribute("data-fuera")]).toEqual([id, "none", true]);
    expect(doc.getElementById("btn-again-sin")?.hasAttribute("data-fuera")).toBe(false);
  });

  it("quien esconde esas piezas pasa siempre por acá", () => {
    const cupo = readFileSync("src/ui/cupo-patrocinio.ts", "utf8"), draw = readFileSync("src/ui/draw.ts", "utf8"), tanda = readFileSync("src/ui/tanda-en-pantalla.ts", "utf8");
    expect(cupo).not.toContain(".style.display =");
    expect(draw).not.toMatch(/\$\("qr-box"\)\.style|\bsin\.style\.display =|\bqr\.style\.display =|"qr-box", "/);
    expect(draw.slice(draw.indexOf("async function paintQr("), draw.indexOf("async function paintQr(") + 1800)).not.toContain("box.style.display");
    expect(tanda).not.toContain(".style.display =");
  });
});
