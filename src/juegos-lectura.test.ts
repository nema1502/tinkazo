// @vitest-environment jsdom
import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { T } from "./i18n";

const html = readFileSync("juegos.html", "utf8");
const css = readFileSync("src/styles.css", "utf8");
const page = new DOMParser().parseFromString(html, "text/html");
// Sin comentarios, para que un comentario encima de una regla no se pegue a su selector.
const rules = [...css.replace(/\/\*[\s\S]*?\*\//g, "").matchAll(/([^{}]+)\{([^{}]*)\}/g)];
// Junta las declaraciones de todas las reglas cuyo selector, separado por comas,
// incluya el pedido. La regla del piso lleva comas dentro de :is(...) y no pasa
// por acá: se busca aparte con rules.find, para no cortarla mal con split(",").
const declarations = (selector: string): string =>
  rules
    .filter((r) => (r[1] ?? "").split(",").map((s) => s.trim()).includes(selector))
    .map((r) => r[2] ?? "")
    .join(" ");
// Acepta un tamaño solo si es var(--letra-sec) o var(--letra-prin), o si está hecho
// únicamente de px de 16 o más y rem de 1 o más, con clamp, min o max y unidades vw
// permitidas. Cualquier otra cosa (un em, un porcentaje, una palabra como small) da false.
const sizeOk = (value: string): boolean => {
  if (value.includes("var(--letra-sec)") || value.includes("var(--letra-prin)")) return true;
  const px = [...value.matchAll(/(\d+(?:\.\d+)?)px/g)].map((m) => Number(m[1]));
  const rem = [...value.matchAll(/(\d+(?:\.\d+)?)rem/g)].map((m) => Number(m[1]));
  const resto = value
    .replace(/clamp|min|max/g, "")
    .replace(/\d+(?:\.\d+)?(?:px|rem|vw)/g, "")
    .replace(/[(),\s]/g, "");
  return resto === "" && px.length + rem.length > 0 && px.every((n) => n >= 16) && rem.every((n) => n >= 1);
};
const cards = [...page.querySelectorAll(".juego")];
// Los ocho del selector (desde el 8 de diciembre de 2026 sin la chovena, el teleférico ni La Entrada, y a fin de mes con Bolillas).
const games = [
  ["Race", "race", "magenta"], ["Sapo", "sapo", "teal"], ["Tro", "trompo", "orange"],
  ["Pin", "pinata", "magenta"], ["Wheel", "wheel", "yellow"],
  ["Guajojo", "guajojo", "orange"], ["Toborochi", "toborochi", "magenta"], ["Bolillas", "bolillas", "teal"],
];

describe("la página de juegos", () => {
  it("presenta los ocho nombres como títulos, sin la insignia de los pasos", () => {
    expect(cards).toHaveLength(8);
    for (const [i, card] of cards.entries()) {
      const name = card.querySelector(`[data-i="jg${games[i]?.[0]}N"]`);
      expect(name?.tagName).toBe("H2");
      expect(name?.closest(".juego-txt")).not.toBeNull();
      expect(name?.hasAttribute("style")).toBe(false);
      expect(name?.classList.contains("num")).toBe(false);
    }
    const title = declarations(".juego-txt h2");
    expect(title).toMatch(/font-family:\s*inherit/);
    expect(title).toMatch(/font-size:\s*var\(--letra-prin\)/);
    expect(title).toMatch(/font-weight:\s*900/);
    expect(title).toMatch(/color:\s*var\(--ink\)/);
    expect(title).not.toMatch(/background/);
  });

  it("lleva el color de cada juego en una franja dentro del borde de la tarjeta, no detrás del nombre", () => {
    for (const [i, card] of cards.entries()) {
      expect(card.classList.contains("juego-franja")).toBe(true);
      expect(card.getAttribute("style")).toBe(`--juego-color: var(--${games[i]?.[2]})`);
      expect(card.querySelector(".juego-txt [style]")).toBeNull();
    }
    const stripe = declarations(".juego.juego-franja::before");
    expect(stripe).toMatch(/content:\s*""/);
    expect(stripe).toMatch(/display:\s*block/);
    expect(stripe).toMatch(/height:\s*6px/);
    expect(stripe).toMatch(/background:\s*var\(--juego-color,\s*var\(--ink\)\)/);
    // La franja no reemplaza el borde de tinta: ninguna regla de la franja toca el borde.
    for (const rule of rules.filter((r) => /juego-franja/.test(r[1] ?? ""))) {
      expect(rule[2]).not.toMatch(/border/);
    }
  });

  it("las tarjetas de juego de las otras páginas conservan su borde de tinta de arriba", () => {
    // La clase .juego es compartida: la franja de color vive aparte, y solo la
    // llevan las tarjetas que declaran su color.
    expect(declarations(".juego")).toMatch(/border:\s*var\(--bw\) solid var\(--ink\)/);
    expect(declarations(".juego")).not.toMatch(/border-top/);
    const colored = rules.filter((r) => /--juego-color/.test(r[2] ?? ""));
    expect(colored.length).toBeGreaterThan(0);
    for (const rule of colored) {
      expect(rule[1]?.trim()).toBe(".juego.juego-franja::before");
    }
    const pages = readdirSync(".").filter((file) => file.endsWith(".html"));
    let shared = 0;
    for (const file of pages) {
      const doc = new DOMParser().parseFromString(readFileSync(file, "utf8"), "text/html");
      for (const card of doc.querySelectorAll(".juego")) {
        const declares = /--juego-color/.test(card.getAttribute("style") ?? "");
        expect(card.classList.contains("juego-franja"), file).toBe(declares);
        if (file !== "juegos.html") shared++;
      }
    }
    expect(shared).toBeGreaterThan(0);
  });

  it("la regla de todos usa la letra secundaria sin estilos en línea", () => {
    const paragraph = page.querySelector('[data-i="jgRuleB"]');
    expect(paragraph?.hasAttribute("style")).toBe(false);
    expect(paragraph?.classList.contains("juegos-regla")).toBe(true);
    expect(declarations(".juegos-regla")).toMatch(/font-size:\s*var\(--letra-sec\)/);
    expect(css).toMatch(/--letra-sec:\s*16px/);
  });

  it.each(["es", "en"] as const)("la bajada en %s cuenta el resultado ya decidido en hasta dos frases simples", (lang) => {
    const lead = T[lang].jgLead as string;
    expect(lead.split(/[.!?]+/).filter((s) => s.trim()).length).toBeLessThanOrEqual(2);
    expect(lead).not.toMatch(/faro|beacon|protocol|comprobacion|comprobación|checks|veinte|twenty|\d|drand|semilla|seed/i);
    expect(lead).toBe(lang === "es"
      ? "Cuando arranca el juego, el ganador ya está decidido. El juego solo lo cuenta."
      : "When the game starts, the winner is already decided. The game only tells the story.");
    if (lang === "es") expect(page.querySelector('[data-i="jgLead"]')?.textContent).toBe(lead);
  });

  it("la bajada reparte parejo sus renglones con una regla, sin estilo en línea", () => {
    const lead = page.querySelector('[data-i="jgLead"]');
    expect(lead?.hasAttribute("style")).toBe(false);
    expect(page.querySelector(".hero .lead")).toBe(lead);
    expect(declarations('html[data-titulo-clave="titJuegos"] .hero .lead')).toMatch(/text-wrap:\s*balance/);
  });

  it("cada clave de la página tiene texto en ambos idiomas", () => {
    const keys = [...html.matchAll(/data-(?:i|titulo-clave|desc-clave)="([^"]+)"/g)].map((m) => m[1]!);
    expect(keys).toContain("jgLead");
    for (const key of keys) for (const lang of ["es", "en"] as const) {
      expect(typeof T[lang][key], `${lang}.${key}`).toBe("string");
      expect((T[lang][key] as string).trim(), `${lang}.${key}`).not.toBe("");
    }
  });

  it("el piso de 16 px y el reparto de la bajada cuelgan de un atributo que solo lleva Juegos", () => {
    // El gancho es data-titulo-clave, el mismo que usa el cambio de idioma para
    // el título de la pestaña: renombrarlo rompería más que esta regla, y esta
    // prueba lo ata a la página.
    expect(
      page.documentElement.getAttribute("data-titulo-clave"),
      "si se renombra la clave, el piso de cabecera y pie se apaga en silencio",
    ).toBe("titJuegos");
    const pages = readdirSync(".").filter((file) => file.endsWith(".html"));
    for (const file of pages) {
      if (file === "juegos.html") continue;
      const doc = new DOMParser().parseFromString(readFileSync(file, "utf8"), "text/html");
      expect(doc.documentElement.getAttribute("data-titulo-clave"), file).not.toBe("titJuegos");
    }
  });

  it("sube los textos secundarios a 16 px solo en Juegos y no deja estilos en línea menores", () => {
    const scope = 'html[data-titulo-clave="titJuegos"]';
    const floor = rules.find((r) => r[1]?.includes(`${scope} :is(`));
    expect(floor?.[2]).toMatch(/font-size:\s*var\(--letra-sec\)/);
    for (const selector of [".kicker", ".sticker", ".langs button", "footer .bar", ".pies a"]) {
      expect(floor?.[1]).toContain(selector);
    }
    // El chip de la cuenta mide lo mismo que en las demás páginas.
    for (const rule of rules.filter((r) => r[1]?.includes(scope))) expect(rule[1]).not.toMatch(/\.cc-/);
    // Los estilos en línea no pueden achicar la letra: se mira el DOM ya armado,
    // no el texto, y la propiedad abreviada font queda prohibida porque esconde
    // el tamaño.
    for (const el of page.querySelectorAll("[style]")) {
      const label = el.getAttribute("data-i")
        ? `${el.tagName.toLowerCase()}[data-i="${el.getAttribute("data-i")}"]`
        : el.tagName.toLowerCase();
      const style = el.getAttribute("style") ?? "";
      for (const m of style.matchAll(/(?:^|;)\s*(font-size|font)\s*:\s*([^;]+)/g)) {
        const value = (m[2] ?? "").trim();
        expect(m[1], `${value} en ${label}`).not.toBe("font");
        expect(sizeOk(value), `${value} en ${label}`).toBe(true);
      }
    }
    // Las reglas de la página van en src/styles.css, no en un bloque <style>.
    expect(page.querySelectorAll("style"), "las reglas de la página van en src/styles.css").toHaveLength(0);
    // Los textos secundarios de la página piden la letra que les toca.
    expect(declarations(".juego-txt h2")).toMatch(/font-size:\s*var\(--letra-prin\)/);
    expect(declarations(".juegos-regla")).toMatch(/font-size:\s*var\(--letra-sec\)/);
    expect(declarations(".juego-txt p")).toMatch(/font-size:\s*(?:16px|var\(--letra-sec\))/);
  });

  it("sizeOk acepta solo tamaños de 16 px o más", () => {
    // Casos escritos a mano para que la función no quede vacía como el bucle de antes.
    expect(sizeOk("clamp(32px, 4.6vw, 48px)")).toBe(true);
    expect(sizeOk("1rem")).toBe(true);
    expect(sizeOk("var(--letra-sec)")).toBe(true);
    expect(sizeOk("12px")).toBe(false);
    expect(sizeOk("0.8em")).toBe(false);
    expect(sizeOk("small")).toBe(false);
    expect(sizeOk("clamp(12px, 4vw, 20px)")).toBe(false);
  });

  it("conserva las imágenes, el orden y el relato de la carrera", () => {
    expect(cards.map((card) => card.querySelector(".juego-txt > [data-i]")?.getAttribute("data-i")))
      .toEqual(games.map(([key]) => `jg${key}N`));
    for (const [i, card] of cards.entries()) {
      expect(card.querySelector("img")?.getAttribute("src")).toBe(`/juegos/${games[i]?.[1]}.webp`);
      const fuentes = [...card.querySelectorAll("source")];
      expect(fuentes.map((s) => s.media)).toEqual(["(prefers-color-scheme: light)", ""]);
      for (const [j, fuente] of fuentes.entries()) {
        const juego = games[i]?.[1], tema = j === 0 ? "-light" : "";
        expect(fuente.srcset).toBe(`/juegos/${juego}${tema}.webp 900w, /juegos/${juego}-640${tema}.webp 640w`);
        expect(fuente.sizes).toBe("(min-width: 1060px) 494px, (min-width: 740px) calc(50vw - 36px), calc(100vw - 46px)");
      }
      expect(card.querySelector("img")?.getAttribute("fetchpriority")).toBe(i === 0 ? "high" : null);
      expect(card.querySelector("img")?.getAttribute("loading")).toBe(i === 0 ? null : "lazy");
    }
    // El relato de la carrera existe en los dos idiomas y la página repite el español.
    expect(typeof T.es.jgRaceB, "es.jgRaceB").toBe("string");
    expect(typeof T.en.jgRaceB, "en.jgRaceB").toBe("string");
    expect((T.es.jgRaceB as string).trim(), "es.jgRaceB").not.toBe("");
    expect((T.en.jgRaceB as string).trim(), "en.jgRaceB").not.toBe("");
    expect(page.querySelector('[data-i="jgRaceB"]')?.textContent).toBe(T.es.jgRaceB);
    // Y el de los demás: sin JavaScript, la página cuenta lo mismo.
    for (const [key] of games) expect(page.querySelector(`[data-i="jg${key}B"]`)?.textContent, `jg${key}B`).toBe((T.es as Record<string, unknown>)[`jg${key}B`]);
    // Ninguna tarjeta de Juegos usa la insignia de los pasos.
    expect(page.querySelector(".juego .num")).toBeNull();
  });
});
