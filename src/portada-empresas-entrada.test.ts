// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { T, setLang } from "./i18n";

/**
 * La entrada de las empresas a la vista (25 de noviembre de 2026). Antes era un enlace chico al final de la portada y, en
 * la cabecera, solo existía dentro de Más en el celular. Ahora está en la fila de la cabecera en escritorio, en el pie y
 * en la portada. La bandera de las campañas se decide antes del primer pintado: un atributo en el elemento html, puesto al
 * construir, y una regla de CSS que esconde lo de empresas cuando no vale lo que vale con las campañas abiertas.
 */
const html = readFileSync("index.html", "utf8");
const css = readFileSync("src/styles.css", "utf8");

describe("Para empresas en la cabecera y en el pie", () => {
  it("la cabecera y el pie traen el enlace marcado, a la vista desde el primer pintado (sin hidden)", () => {
    const cabecera = html.slice(html.indexOf("<header>"), html.indexOf("</header>"));
    const pie = html.slice(html.indexOf("<footer>"), html.indexOf("</footer>"));
    for (const [donde, trozo] of [["cabecera", cabecera], ["pie", pie]] as const) {
      const enlaces = trozo.match(/<a\b[^>]*href="\/crear-campana\.html"[^>]*>/g) ?? [];
      expect(enlaces.length, donde).toBeGreaterThanOrEqual(1);
      for (const enlace of enlaces) {
        expect(enlace, donde).toContain("data-campana-enlace");
        expect(enlace, donde).not.toMatch(/\bhidden\b/);
      }
      expect(trozo, donde).toContain('data-i="navEmpresas"');
    }
  });

  it("todo enlace a la campaña de la portada está marcado: sin las campañas abiertas la regla de CSS los esconde a todos", () => {
    document.body.innerHTML = html.slice(html.indexOf("<body>") + 6, html.indexOf("</body>"));
    const enlaces = [...document.querySelectorAll<HTMLElement>('a[href="/crear-campana.html"]')];
    expect(enlaces.length).toBeGreaterThanOrEqual(3);
    for (const e of enlaces) {
      // El aviso del premio en plata se esconde y se muestra solo, con su propia prueba (src/ui/premio-plata.test.ts).
      const marcado = e.closest<HTMLElement>("[data-campana-enlace], #prize-plata");
      expect(marcado, e.outerHTML).not.toBeNull();
      expect(marcado?.hasAttribute("hidden") && !marcado.matches("#prize-plata"), e.outerHTML).toBeFalsy();
    }
  });

  it("styles.css ya no esconde Para empresas en la fila de escritorio y esconde lo de empresas con la bandera cerrada", () => {
    expect(css).not.toMatch(/@media \(min-width: 761px\) \{ \.topnav \.mas-lista a\[data-campana-enlace\] \{ display: none; \} \}/);
    // Una sola regla, sin depender de un guion: el atributo de html decide, en la cabecera, el pie, la portada y Sortear.
    expect(css).toMatch(
      /html\[data-campanas\]:not\(\[data-campanas="1"\]\):not\(\[data-campanas="true"\]\) \[data-campana-enlace\] \{ display: none; \}/,
    );
    expect(css).not.toMatch(/a\[data-campana-enlace\]\[hidden\]/);
    expect(css).not.toMatch(/\.pies a\[hidden\]/);
  });

  it("el texto del enlace está en español y en inglés", () => {
    expect(T.es.navEmpresas).toBe("Para empresas");
    expect(T.en.navEmpresas).toBe("For companies");
  });
});

describe("Empresas en la fila de la cabecera del celular", () => {
  const cabecera = (): string => html.slice(html.indexOf("<header>"), html.indexOf("</header>"));

  it("el enlace corto está marcado, con su texto en los dos idiomas, y no repite el nombre largo", () => {
    const corto = cabecera().match(/<a\b[^>]*class="nav-empresas-cel"[^>]*>/)?.[0] ?? "";
    expect(corto).toContain('href="/crear-campana.html"');
    expect(corto).toContain("data-campana-enlace");
    expect(corto).not.toMatch(/\bhidden\b/);
    expect(corto).toContain('data-i="navEmpresasC"');
    expect(T.es.navEmpresasC).toBe("Empresas");
    expect(T.en.navEmpresasC).toBe("Companies");
  });

  it("va en el HTML donde se ve: después de Mis sorteos y antes de Más, y el CSS no lo reordena", () => {
    const h = cabecera();
    const orden = ["nav-app", "/#mis-sorteos", "nav-empresas-cel", 'class="mas"'].map((m) => h.indexOf(m));
    expect(orden.every((n) => n > -1), String(orden)).toBe(true);
    expect([...orden].sort((a, b) => a - b)).toEqual(orden);
    expect(css).not.toMatch(/\.topnav (?:> a|\.mas|a\.nav)[^{]*\{[^}]*\border: \d/);
  });

  it("la guía de UX cuenta los cortes de verdad: 412 px para la fila, 859 y 820 px para los renglones de las puertas", () => {
    const ux = readFileSync("docs/ux.md", "utf8");
    expect(ux).toContain("de 412 a 760 px");
    expect(ux).not.toMatch(/375 a 760 px/);
    expect(ux).toContain("Hasta 859 px de ancho, y desde 860 px solo en una pantalla de 820 px de alto o menos");
    expect(ux).not.toContain("menos de 820 px de alto");
    expect(css).toMatch(/@media \(max-width: 859px\), \(min-width: 860px\) and \(max-height: 820px\) \{/);
  });

  it("de 412 a 760 px se ve en la fila y sale de Más, y por debajo de 412 px sigue dentro de Más", () => {
    expect(css).toMatch(/\.topnav a\.nav-empresas-cel \{ display: none; \}/);
    const bloque = css.match(/@media \(min-width: 412px\) and \(max-width: 760px\) \{([^}]*\{[^}]*\}[^}]*\{[^}]*\})\s*\}/)?.[1] ?? "";
    expect(bloque).toMatch(/\.topnav a\.nav-empresas-cel \{ display: block;/);
    expect(bloque).toMatch(/\.topnav \.mas-lista a\[data-campana-enlace\] \{ display: none; \}/);
    // El enlace de adentro de Más solo se esconde en ese tramo: por debajo de 412 px se ve y desde 761 px la lista no es un menú.
    expect(css.match(/\.topnav \.mas-lista a\[data-campana-enlace\] \{ display: none; \}/g)?.length).toBe(1);
    expect(css).not.toMatch(/min-width: 375px\) and \(max-width: 760px/);
  });
});

describe("la fila del celular aguanta la letra agrandada", () => {
  const bloque412 = css.match(/@media \(min-width: 412px\) and \(max-width: 760px\) \{([^}]*\{[^}]*\}[^}]*\{[^}]*\})\s*\}/)?.[1] ?? "";
  const regla = bloque412.match(/\.topnav a\.nav-empresas-cel \{([^}]*)\}/)?.[1] ?? "";

  it("desde 412 px Empresas es lo único que cede si no hay lugar: se achica con puntos suspensivos y no empuja a Más fuera de la pantalla", () => {
    expect(regla).toMatch(/flex: 0 1 auto/);
    expect(regla).toMatch(/min-width: 44px/);
    expect(regla).toMatch(/overflow: hidden/);
    expect(regla).toMatch(/text-overflow: ellipsis/);
    // Un renglón de 41 px más los 3 px del borde de abajo son los 44 px de siempre.
    expect(regla).toMatch(/line-height: 41px/);
    // Ninguna otra entrada de la fila se achica ni se corta: Mis sorteos solo por debajo de 412 px (la prueba de abajo).
    expect(css).not.toMatch(/\.topnav a:not\(\.nav-empresas-cel\)[^{]*\{[^}]*overflow/);
    expect(css).toMatch(/@media \(min-width: 412px\) and \(max-width: 760px\) \{ \.topnav > a\[data-i="navMis"\] \{ flex-shrink: 0; \} \}/);
  });

  it("de 412 a 520 px, con las campañas abiertas, Mis sorteos puede ocupar dos renglones con letra grande sin achicarse más que su palabra más larga", () => {
    const bloque = css.match(/@media \(min-width: 412px\) and \(max-width: 520px\) \{([\s\S]*?)\n  \}/)?.[1] ?? "";
    // Vale con la bandera de las campañas puesta de las dos formas, como el resto de la fila de ese tramo.
    expect(bloque).toContain('html[data-campanas="1"] header .topnav > a[data-i="navMis"]');
    expect(bloque).toContain('html[data-campanas="true"] header .topnav > a[data-i="navMis"]');
    const regla = bloque.match(/a\[data-i="navMis"\]\s*\{([^}]*)\}/)?.[1] ?? "";
    expect(regla).toMatch(/display: inline-flex/);
    expect(regla).toMatch(/white-space: normal/);
    expect(regla).toMatch(/min-width: min-content/);
    expect(regla).toMatch(/max-width: 32%/);
    // La regla vive solo en ese tramo: con las campañas cerradas o en otros anchos la fila queda como era.
    expect(css.match(/min-width: min-content/g)?.length).toBe(1);
  });

  it("de 412 a 760 px, si Empresas no se lee entera en la fila, la marca de la página la pasa a la lista de Más", () => {
    const bloques = [...css.matchAll(/@media \(min-width: 412px\) and \(max-width: 760px\) \{([\s\S]*?)\n  \}/g)].map((m) => m[1] ?? "");
    const bloque = bloques.find((b) => b.includes("html[data-empresas-en-mas] .topnav a.nav-empresas-cel")) ?? "";
    expect(bloque).not.toBe("");
    expect(bloque.match(/html\[data-empresas-en-mas\] \.topnav a\.nav-empresas-cel \{([^}]*)\}/)?.[1]).toMatch(/display: none/);
    expect(bloque.match(/html\[data-empresas-en-mas\] \.topnav \.mas-lista a\[data-campana-enlace\] \{([^}]*)\}/)?.[1]).toMatch(/display: inline-flex/);
    // Con Empresas en la lista, Mis sorteos vuelve a un renglón y solo se parte si no hay lugar.
    const mis = css.match(/\[data-campanas="true"\]\[data-empresas-en-mas\][^{]*\{([^}]*)\}/)?.[1] ?? "";
    expect(mis).toMatch(/max-width: none/);
    expect(mis).toMatch(/flex-shrink: 1/);
    // Fuera de ese tramo la marca no cambia nada: en escritorio no hay Más.
    expect(css.split("\n").filter((l) => l.includes("data-empresas-en-mas") && !l.startsWith("    ")).length).toBe(0);
  });

  it("por debajo de 412 px, donde Empresas va dentro de Más, cede Mis sorteos del mismo modo, y Sortear y Más no se achican nunca", () => {
    // Con la letra del sistema al 150 %, a 360 px y en español, Más quedaba un píxel fuera de la pantalla (audit-ui).
    const mis = css.match(/@media \(max-width: 760px\) \{\s*\.topnav > a\[data-i="navMis"\] \{([^}]*)\}\s*\}/)?.[1] ?? "";
    expect(mis).toMatch(/flex: 0 1 auto/);
    expect(mis).toMatch(/min-width: 44px/);
    expect(mis).toMatch(/overflow: hidden/);
    expect(mis).toMatch(/text-overflow: ellipsis/);
    expect(mis).toMatch(/line-height: 41px/);
    // La regla toma el enlace por su clave de idioma, la misma en todas las páginas.
    expect(html).toMatch(/<a href="\/#mis-sorteos" data-i="navMis">/);
    expect(css).not.toMatch(/\.nav-app[^{]*\{[^}]*text-overflow/);
    expect(css).not.toMatch(/\.mas-btn[^{]*\{[^}]*text-overflow/);
  });

  it("por debajo de 412 px la fila aprieta su relleno como de 412 a 520 px, después de la regla de 460 px y solo en la fila", () => {
    const m = css.match(/@media \(max-width: 411\.98px\) \{([\s\S]*?)\r?\n  \}/);
    expect(m, "falta el tramo de menos de 412 px").not.toBeNull();
    const cuerpo = m?.[1] ?? "";
    expect(cuerpo).toMatch(/header \.topnav > a, header \.topnav \.mas-btn \{ padding-inline: 5px; \}/);
    expect(cuerpo).toMatch(/header \.topnav > a\.nav-app \{ margin-right: 4px; \}/);
    // Con el mismo peso que la regla de 460 px, que pone 7 px, gana por ir después en la hoja.
    expect(css.indexOf("@media (max-width: 411.98px)")).toBeGreaterThan(css.indexOf("header .topnav a, header .topnav .mas-btn { padding-inline: 7px; }"));
    // Solo hijos directos: los renglones de la lista que abre Más conservan sus 16 px.
    const selectores = (cuerpo.match(/[^{}]+(?=\{)/g) ?? []).flatMap((g) => g.split(","));
    for (const s of selectores) expect(s.trim(), s).not.toMatch(/\.topnav a/);
    expect(cuerpo).not.toMatch(/min-height: (?:[0-3]\d|4[0-3])px/);
  });

  it("de 412 a 520 px, con las campañas abiertas, la fila aprieta el relleno de sus cuatro entradas para ganar unos veinte píxeles", () => {
    const m = css.match(/@media \(min-width: 412px\) and \(max-width: 520px\) \{([\s\S]*?)\r?\n  \}/);
    expect(m, "falta el tramo de 412 a 520 px").not.toBeNull();
    const cuerpo = m?.[1] ?? "";
    // Solo con las campañas abiertas: cerradas, la fila lleva tres entradas y queda como en la rama principal.
    expect(cuerpo).toMatch(/html\[data-campanas="1"\] header \.topnav > a/);
    expect(cuerpo).toMatch(/html\[data-campanas="true"\] header \.topnav > a/);
    expect(cuerpo).toMatch(/header \.topnav \.mas-btn[^{]*\{[^}]*padding-inline: 5px/);
    expect(cuerpo).toMatch(/header \.topnav > a\.nav-app[^{]*\{[^}]*margin-right: 4px/);
    // Los blancos de toque no bajan de 44 px de alto, y de ancho el más angosto sigue sobre los 44 px (Sortear mide más de 60).
    expect(cuerpo).not.toMatch(/min-height: (?:[0-3]\d|4[0-3])px/);
  });

  it("el relleno apretado es solo de la fila: no alcanza a los renglones de la lista que abre Más, que conservan sus 16 px", () => {
    const m = css.match(/@media \(min-width: 412px\) and \(max-width: 520px\) \{([\s\S]*?)\r?\n  \}/);
    const selectores = ((m?.[1] ?? "").match(/[^{}]+(?=\{)/g) ?? []).flatMap((g) => g.split(","));
    expect(selectores.length).toBeGreaterThan(0);
    // Un enlace con espacio (descendiente) también agarra los de .mas-lista, que cuelgan de .topnav: solo hijos directos.
    for (const s of selectores) expect(s.trim(), s).not.toMatch(/\.topnav a/);
    // Y la regla de la lista sigue con su relleno de 16 px en el celular.
    expect(css).toMatch(/\.topnav \.mas-lista a \{ min-height: 44px; padding: 0 16px;/);
  });

  it("el tramo apretado no toca la cabecera de las páginas ni la fila sin campañas", () => {
    const m = css.match(/@media \(min-width: 412px\) and \(max-width: 520px\) \{([\s\S]*?)\r?\n  \}/);
    const selectores = (m?.[1] ?? "").match(/[^{}]+(?=\{)/g) ?? [];
    expect(selectores.length).toBeGreaterThan(0);
    for (const s of selectores) expect(s, s).toMatch(/html\[data-campanas="(?:1|true)"\]/);
  });
});

describe("el enlace de escritorio dice Empresas por debajo de 1440 px y Para empresas desde ahí", () => {
  const enlace = (): HTMLAnchorElement => {
    document.body.innerHTML = html.slice(html.indexOf("<body>") + 6, html.indexOf("</body>"));
    return document.querySelector<HTMLAnchorElement>('header .mas-lista a[href="/crear-campana.html"]') as HTMLAnchorElement;
  };

  it("lleva los dos nombres adentro, cada uno con su clave, y el enlace queda marcado y a la vista", () => {
    const a = enlace();
    expect(a.hasAttribute("data-campana-enlace")).toBe(true);
    expect(a.hasAttribute("hidden")).toBe(false);
    // El texto vive en los dos hijos: el enlace no lleva data-i, o setLang le borraría los hijos.
    expect(a.hasAttribute("data-i")).toBe(false);
    expect(a.querySelector(".nav-emp-l")?.getAttribute("data-i")).toBe("navEmpresas");
    expect(a.querySelector(".nav-emp-c")?.getAttribute("data-i")).toBe("navEmpresasC");
    expect(a.children).toHaveLength(2);
  });

  it("los dos nombres se traducen: Para empresas y Empresas, For companies y Companies", () => {
    const a = enlace();
    setLang("es");
    expect(a.querySelector(".nav-emp-l")?.textContent).toBe("Para empresas");
    expect(a.querySelector(".nav-emp-c")?.textContent).toBe("Empresas");
    setLang("en");
    expect(a.querySelector(".nav-emp-l")?.textContent).toBe("For companies");
    expect(a.querySelector(".nav-emp-c")?.textContent).toBe("Companies");
    setLang("es");
    expect(a.querySelector(".nav-emp-l")?.textContent).toBe("Para empresas");
  });

  it("la hoja muestra el corto por defecto y, desde 1440 px, esconde el corto y muestra el largo, con display none", () => {
    expect(css).toMatch(/\.topnav a \.nav-emp-l \{ display: none; \}/);
    expect(css).toMatch(/\.topnav a \.nav-emp-c \{ display: inline; \}/);
    const bloque = css.match(/@media \(min-width: 1440px\) \{\s*\.topnav a \.nav-emp-l \{ display: inline; \}\s*\.topnav a \.nav-emp-c \{ display: none; \}\s*\}/);
    expect(bloque).not.toBeNull();
    // Cada nombre se ve y se esconde exactamente una vez en la hoja, y ninguna otra regla cambia cuál se ve ni reordena la fila.
    expect(css.match(/\.nav-emp-l \{/g)?.length).toBe(2);
    expect(css.match(/\.nav-emp-c \{/g)?.length).toBe(2);
  });

  it("el nombre corto no depende de un tope con decimales: el largo arranca en 1440 px y el tramo apretado de la fila sigue en 1439.98 px", () => {
    expect(css).not.toMatch(/max-width: 1439px/);
    // El relleno apretado y las dos reglas de la insignia de la red siguen con el tope de 1439.98px; el nombre ya no lo usa.
    expect(css.match(/max-width: 1439\.98px/g)?.length).toBe(3);
    expect(css).toMatch(/@media \(min-width: 1440px\) \{\s*\.topnav a \.nav-emp-l \{ display: inline; \}/);
  });

  it("el orden de la fila no cambia: Sortear, Mis sorteos, Empresas corto del celular, Más y adentro Juegos, Cómo funciona y Para empresas", () => {
    const h = html.slice(html.indexOf("<header>"), html.indexOf("</header>"));
    const orden = ['data-i="navSortear"', 'data-i="navMis"', "nav-empresas-cel", 'data-i="navJuegos"', 'data-i="navComo"', 'class="nav-emp-l"'].map((m) => h.indexOf(m));
    expect(orden.every((n) => n > -1), String(orden)).toBe(true);
    expect([...orden].sort((a, b) => a - b)).toEqual(orden);
  });
});

describe("los tres pasos de la portada, en una fila desde 761 px", () => {
  it("desde 761 px la grilla pide 220 px por columna y 20 px de hueco: tres columnas caben en 700 px, el ancho útil de 761 px es 721", () => {
    const base = css.match(/\.steps \{ display: grid; grid-template-columns: repeat\(auto-fit, minmax\((\d+)px, 1fr\)\); gap: 14px (\d+)px;/);
    // Por debajo de 761 px quedan como estaban.
    expect(base?.[1]).toBe("260");
    expect(base?.[2]).toBe("28");
    const bloque = css.match(/@media \(min-width: 761px\) \{ \.steps \{ grid-template-columns: repeat\(auto-fit, minmax\((\d+)px, 1fr\)\); gap: 14px (\d+)px; \} \}/);
    expect(bloque).not.toBeNull();
    const columna = Number(bloque?.[1]);
    const hueco = Number(bloque?.[2]);
    const relleno = 40;
    const barra = 15;
    const util761 = 761 - relleno - barra;
    expect(3 * columna + 2 * hueco, "tres columnas").toBeLessThanOrEqual(util761);
    // Lo que queda de la columna para el título y la línea, después del dibujo de 64 px y su hueco de 16 px.
    expect(columna - 64 - 16).toBeGreaterThanOrEqual(140);
  });
});
