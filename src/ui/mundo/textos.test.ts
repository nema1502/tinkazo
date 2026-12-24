// @vitest-environment node
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { T } from "../../i18n";
import { TEXTOS_DE_COMO } from "./como-textos";
import { llenar, TEXTOS } from "./textos";

const leer = (f: string): string => readFileSync(new URL(f, import.meta.url), "utf8");

describe("los textos del mundo", () => {
  it("están en los dos idiomas, con los mismos datos y las reglas de escritura", () => {
    const TODOS = { es: { ...TEXTOS.es, ...TEXTOS_DE_COMO.es }, en: { ...TEXTOS.en, ...TEXTOS_DE_COMO.en } };
    expect(Object.keys(TODOS.en).sort()).toEqual(Object.keys(TODOS.es).sort());
    const marcas = (s: string): string[] => [...s.matchAll(/\{[a-z]+\}/g)].map((m) => m[0]).sort();
    for (const [k, es] of Object.entries(TODOS.es)) {
      const en = TODOS.en[k as keyof typeof TODOS.en];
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
    // El portal corre una sola vez, al tocar para cambiar de juego.
    const alTocar = new Set(["mu-portal"]);
    for (const [, nombre = "", cuerpo = ""] of cuadros) {
      if (alTocar.has(nombre)) continue;
      const props = [...cuerpo.matchAll(/([a-z-]+):/g)].map((m) => m[1]);
      expect(props.filter((p) => p !== "transform" && p !== "opacity"), nombre).toEqual([]);
    }
    for (const n of alTocar) expect(css.split(n).slice(1).some((s) => s.split(/[;,}]/)[0]?.includes("infinite")), n).toBe(false);
  });

  it("los dibujos hechos con ::before y ::after también se paran: un selector solo no los junta adentro de :is()", () => {
    const pausa = /([^{}]+)\{ animation-play-state: paused !important; \}/.exec(css)?.[1] ?? "";
    expect(pausa).not.toMatch(/:is\([^)]*::/);
    for (const de of ["[data-mundo-tapado]", "[data-mundo-dormido]", "[data-mundo-sella]"]) {
      const suyos = pausa.split(/,\s*\n|, (?=body)/).filter((s) => s.includes(de)).map((s) => s.trim());
      expect(suyos.map((s) => s.split(" ").at(-1)), de).toEqual(["*", "::before", "::after"]);
    }
    // La marca de tapado vale también para una ventana de la página (mundo.test.ts): un `:has()` acá rehacía la página con cada texto.
    expect(pausa).not.toContain(":has(");
  });

  it("el lugar del juego se ve nítido en todos los tamaños: borroso no se lucía, y le costaba a la placa en cada cuadro", () => {
    expect([...css.matchAll(/([^{}]*\.mu-(?:cam|capas?|fondo|escena)\b[^{}]*)\{([^}]*)\}/g)].filter(([, , pone = ""]) => /filter\s*:/.test(pone)).map(([, cual = ""]) => cual.trim())).toEqual([]);
  });

  it("una línea que avisa sigue en la página aunque esté vacía: si aparece ya escrita, el lector no la dice", () => {
    expect([...css.matchAll(/([^{}]*:empty[^{}]*)\{([^}]*)\}/g)].filter(([, , pone = ""]) => pone.includes("display: none")).map(([, cual = ""]) => cual.trim())).toEqual([]);
  });

  it("en una pantalla muy baja la ventana mide lo que la pantalla: sin su alto, Listo quedaba afuera", () => {
    const baja = /@media \(max-height: 480px\) \{\s*\.mu-ventana \{([^}]*)\}/.exec(css)?.[1] ?? "";
    expect(baja).toContain("inset-block: 0");
    // Un <dialog> mide lo que su contenido si no se le dice otra cosa.
    expect(baja).toContain("height: auto");
  });

  it("en el celular, cuántas son va al lado del título y deja el lugar de los dos botones: en una fila aparte le sacaban alto a la lista", () => {
    const cab = /@media \(max-width: 430px\) \{([\s\S]*?)\n\}/.exec(css)?.[1] ?? "";
    expect(cab).toMatch(/\.mu-num \{[^}]*margin-right: 100px/);
    expect(css).not.toMatch(/\.mu-g-cab \{ position: static/);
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
