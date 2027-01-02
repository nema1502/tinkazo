import { describe, expect, it } from "vitest";
import { loQueTrae, sinLoQueYaBajo } from "./lo-que-ya-baja.mjs";

describe("lo que una página ya bajó no se vuelve a nombrar", () => {
  const imports = { "assets/participar-a.js": ["assets/idioma-b.js", "assets/celular-c.js"], "assets/celular-c.js": ["assets/piezas-d.js", "assets/idioma-b.js"], "assets/piezas-d.js": ["assets/celular-c.js"], "assets/idioma-b.js": [], "assets/despues-e.js": ["assets/piezas-d.js"] };

  it("junta lo que un trozo trae sin import(), y lo que trae cada uno, también si se importan en círculo", () => {
    expect([...loQueTrae(imports, "assets/participar-a.js")].sort()).toEqual(["assets/celular-c.js", "assets/idioma-b.js", "assets/piezas-d.js"]);
    expect([...loQueTrae(imports, "assets/idioma-b.js")]).toEqual([]);
    expect([...loQueTrae(imports, "assets/no-esta.js")]).toEqual([]);
  });

  it("la entrada anotada queda sin lo que ya bajó, en el mismo orden, y lo que pide de verdad sigue", () => {
    const elegir = sinLoQueYaBajo(new Map([["assets/participar-a.js", loQueTrae(imports, "assets/participar-a.js")]]));
    const pide = ["assets/despues-e.js", "assets/piezas-d.js", "assets/limite-f.js", "assets/idioma-b.js"];
    expect(elegir("assets/despues-e.js", pide, { hostId: "assets/participar-a.js", hostType: "js" })).toEqual(["assets/despues-e.js", "assets/limite-f.js"]);
  });

  it("los demás trozos y lo que precarga el HTML quedan como estaban", () => {
    const elegir = sinLoQueYaBajo(new Map([["assets/participar-a.js", new Set(["assets/piezas-d.js"])]]));
    const pide = ["assets/despues-e.js", "assets/piezas-d.js"];
    expect(elegir("assets/despues-e.js", pide, { hostId: "assets/sesion-g.js", hostType: "js" })).toEqual(pide);
    expect(elegir("assets/participar-a.js", pide, { hostId: "participar.html", hostType: "html" })).toEqual(pide);
  });
});
