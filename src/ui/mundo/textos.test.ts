// @vitest-environment node
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { T } from "../../i18n";
import { llenar, TEXTOS } from "./textos";

const leer = (f: string): string => readFileSync(new URL(f, import.meta.url), "utf8");

describe("los textos del mundo", () => {
  it("están en los dos idiomas, con los mismos datos y las reglas de escritura", () => {
    expect(Object.keys(TEXTOS.en).sort()).toEqual(Object.keys(TEXTOS.es).sort());
    const marcas = (s: string): string[] => [...s.matchAll(/\{[a-z]+\}/g)].map((m) => m[0]).sort();
    for (const [k, es] of Object.entries(TEXTOS.es)) {
      const en = TEXTOS.en[k as keyof typeof TEXTOS.en];
      expect(marcas(en), k).toEqual(marcas(es));
      for (const s of [es, en]) expect(s, k).not.toMatch(/[;\u00ab\u00bb\u00b7\u2013\u2014\u2192]|\b(rifa|raffle|loter[ií]a|lottery|ticket|boleto|apuesta|bet)\b/i);
      expect(en, k).toMatch(/^[\x20-\x7e]*$/);
    }
  });

  it("no viajan con la herramienta: el diccionario de siempre no los tiene", () => {
    for (const s of ["Traé a tu gente", "Soltala acá", "Jugar varias veces"]) expect(Object.values(T.es)).not.toContain(s);
  });

  it("lo que escribió una persona entra tal cual, aunque parezca una marca", () => {
    expect(llenar("Sacar a {nombre}", { nombre: "$& Ana" })).toBe("Sacar a $& Ana");
  });
});

describe("la hoja de estilos del mundo", () => {
  const css = `${leer("mundo.css")}\n${leer("ventanas.css")}`.replace(/\/\*[\s\S]*?\*\//g, "");
  const cuadros = [...css.matchAll(/@keyframes ([\w-]+) \{((?:[^{}]|\{[^{}]*\})*)\}/g)];

  it("lo que se mueve solo es transform u opacity", () => {
    expect(cuadros.length).toBeGreaterThan(15);
    // El portal y el enfoque corren una sola vez, al tocar para cambiar de juego.
    const alTocar = new Set(["mu-portal", "mu-enfocar"]);
    for (const [, nombre = "", cuerpo = ""] of cuadros) {
      if (alTocar.has(nombre)) continue;
      const props = [...cuerpo.matchAll(/([a-z-]+):/g)].map((m) => m[1]);
      expect(props.filter((p) => p !== "transform" && p !== "opacity"), nombre).toEqual([]);
    }
    for (const n of alTocar) expect(css.split(n).slice(1).some((s) => s.split(/[;,}]/)[0]?.includes("infinite")), n).toBe(false);
  });

  it("el amarillo de quien gana no está en ningún lado", () => {
    expect(css).not.toMatch(/#ffd24d|#ffc629|--yellow|--gano/i);
  });

  it("todo lo que cambia la página cuelga del mundo", () => {
    const sinCuadros = cuadros.reduce((s, [todo]) => s.split(todo).join(""), css);
    const selectores = (sinCuadros.match(/[^{};]+(?=\{)/g) ?? []).map((s) => s.trim()).filter((s) => s && !s.startsWith("@"));
    expect(selectores.length).toBeGreaterThan(150);
    expect(selectores.filter((s) => !/\.mu-|\[data-mundo|\[data-mu-|\[data-ico="mezclar"\]/.test(s))).toEqual([]);
  });
});
