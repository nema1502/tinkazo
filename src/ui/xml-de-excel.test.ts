// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { adentro, atributo, hijosDe, leerXml } from "./xml-de-excel";

describe("el lector de lo que guarda Excel", () => {
  it("lee elementos, atributos y texto, con el prefijo que sea", () => {
    const x = leerXml('<?xml version="1.0"?>\n<x:sst xmlns:x="urn:a"><!-- <si> no --><x:si a = "1" b=\'>\'><x:t xml:space="preserve"> Ana </x:t></x:si><x:si/></x:sst>\n');
    expect(x.nombre).toBe("sst");
    const [uno, dos] = hijosDe(x, "si");
    expect([atributo(uno, "a"), atributo(uno, "b"), atributo(uno, "c")]).toEqual(["1", ">", null]);
    expect(adentro(x, "t").map((t) => [t.texto, t.padre?.nombre])).toEqual([[" Ana ", "si"]]);
    expect(dos?.hijos).toEqual([]);
  });

  it("deja los signos como los escribió la persona, y no inventa ninguno", () => {
    expect(leerXml("<t>Beto &amp; Ana &lt;3 &quot;El Alto&quot; &#209;&#xF1;&#x1F999;</t>").texto).toBe('Beto & Ana <3 "El Alto" Ññ🦙');
    expect(leerXml("<t><![CDATA[<b>&amp;</b>]]></t>").texto).toBe("<b>&amp;</b>");
    expect(atributo(leerXml('<t a="&amp;lt;"/>'), "a")).toBe("&lt;");
    expect(leerXml("<t>&constructor; &#x110000; Tom & Jerry</t>").texto).toBe("&constructor; &#x110000; Tom & Jerry");
  });

  it("da lo mismo que el lector del navegador", () => {
    const s = `<worksheet xmlns="urn:h" xmlns:r="urn:r"><sheetData>${Array.from({ length: 60 }, (_, i) =>
      `<row r="${i + 1}"><c r="A${i + 1}" t="inlineStr"><is><t>Ñusta ${i} &amp; Cía</t></is></c><c r="B${i + 1}"><v>${i * 7}</v></c><c r="C${i + 1}"/></row>`).join("\r\n")}</sheetData></worksheet>`;
    const doc = new DOMParser().parseFromString(s, "application/xml");
    const mio = leerXml(s);
    for (const nombre of ["row", "c", "t", "v"]) {
      const suyos = Array.from(doc.getElementsByTagNameNS("*", nombre));
      const nuestros = adentro(mio, nombre);
      expect(nuestros.length).toBe(suyos.length);
      expect(nuestros.map((n) => atributo(n, "r"))).toEqual(suyos.map((e) => e.getAttribute("r")));
      if (nombre === "t" || nombre === "v") expect(nuestros.map((n) => n.texto)).toEqual(suyos.map((e) => e.textContent));
    }
  });

  it("lo que Excel nunca escribe da error", () => {
    for (const s of ["", "Ana", "<a>", "<a><b></a></b>", "</a>", "<a/><b/>", "<a b/>", "<a b=1/>", '<a b="1/>', "<a", "< a/>", "<a><!-- </a>", '<!DOCTYPE a [<!ENTITY b "c">]><a>&b;</a>']) {
      expect(() => leerXml(s), s).toThrow("no tiene lo que guarda Excel");
    }
  });

  it("aguanta miles de niveles, y una lista de 50.000 personas se lee sin hacer esperar", () => {
    const n = 200_000;
    expect(adentro(leerXml("<a>".repeat(n) + "</a>".repeat(n)), "a")).toHaveLength(n - 1);
    const filas = Array.from({ length: 50_000 }, (_, i) => `<row r="${i + 1}"><c r="A${i + 1}" t="inlineStr"><is><t>Persona ${i}</t></is></c></row>`).join("");
    const antes = performance.now();
    expect(adentro(leerXml(`<worksheet><sheetData>${filas}</sheetData></worksheet>`), "t")).toHaveLength(50_000);
    // Tarda unas décimas. El tope es ancho a propósito: solo frena que se vuelva cuadrático.
    expect(performance.now() - antes).toBeLessThan(15_000);
  });
});
