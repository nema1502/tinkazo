// La revisión de la forma de cada pedido (scripts/revisar-pedido.mjs): la rama, el título, el
// enlace al issue y las líneas de atribución. Solo avisa, así que lo que se prueba es qué avisa,
// qué deja pasar y que nunca termine con error.
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  LARGO_MAXIMO_DEL_TITULO,
  TIPOS_DE_RAMA,
  comandoDeAviso,
  correr,
  resumen,
  revisarAtribuciones,
  revisarEnlace,
  revisarPedido,
  revisarRama,
  revisarTitulo,
} from "./revisar-pedido.mjs";

// Se arman por partes: así este archivo no trae, escrita entera, la misma línea que la revisión
// le pide sacar a un pedido.
const COAUTORIA = ["Co", "authored", "by"].join("-");
const GENERADO = ["Generated", "with"].join(" ");
const ROBOT = String.fromCodePoint(0x1f916);

const claves = (hallazgos) => hallazgos.map((h) => h.clave);

describe("la rama", () => {
  it.each([
    "fix/issue-123-cierre-de-sala",
    "feature/issue-7-nombres-de-juegos",
    "hotfix/issue-9-sello-no-entra",
    "refactor/issue-123-partir-campana-sala",
    "docs/issue-123-guia-de-ramas",
    "chore/issue-566-github-profesional",
    "chore/issue-1-subir-vite-8",
  ])("%s sigue la guía", (rama) => {
    expect(revisarRama(rama)).toEqual([]);
  });

  it("los tipos son los seis de la guía de ramas", () => {
    expect(TIPOS_DE_RAMA).toEqual(["feature", "fix", "hotfix", "refactor", "docs", "chore"]);
    const guia = readFileSync(new URL("../docs/git/workflow.md", import.meta.url), "utf8");
    const enLaGuia = [...guia.matchAll(/^\| `([a-z]+)\/` \|/gm)].map((m) => m[1]);
    expect(enLaGuia).toEqual(TIPOS_DE_RAMA);
  });

  it.each([
    ["feat/issue-12-algo-nuevo", "rama-tipo"],
    ["bugfix/issue-12-algo-roto", "rama-tipo"],
    ["issue-12-sin-tipo", "rama-tipo"],
    ["integracion-18oct", "rama-tipo"],
    ["fix/cierre-de-sala", "rama-issue"],
    ["fix/issue-cierre-de-sala", "rama-issue"],
    ["fix/issue-12", "rama-descripcion"],
    ["fix/issue-12-", "rama-descripcion"],
    ["fix/issue-12-Cierre-De-Sala", "rama-letras"],
    ["fix/issue-12-cierre-de-sesión", "rama-letras"],
    ["fix/issue-12-año-nuevo", "rama-letras"],
    ["fix/issue-12-cierre_de_sala", "rama-letras"],
    ["fix/issue-12-cierre--de-sala", "rama-letras"],
    ["Fix/issue-12-cierre-de-sala", "rama-tipo"],
  ])("%s avisa %s", (rama, clave) => {
    const hallazgos = revisarRama(rama);
    expect(claves(hallazgos)).toContain(clave);
    for (const h of hallazgos) {
      expect(h.mensaje).toContain(rama);
      expect(h.arreglo.length).toBeGreaterThan(0);
    }
  });

  it("una rama sin nombre no rompe: avisa", () => {
    expect(claves(revisarRama(""))).toContain("rama-tipo");
    expect(claves(revisarRama(undefined))).toContain("rama-tipo");
  });
});

describe("el título", () => {
  it("72 caracteres entran, 73 no", () => {
    expect(LARGO_MAXIMO_DEL_TITULO).toBe(72);
    expect(revisarTitulo("a".repeat(72))).toEqual([]);
    const largo = revisarTitulo("a".repeat(73));
    expect(claves(largo)).toEqual(["titulo-largo"]);
    expect(largo[0].mensaje).toContain("73");
  });

  it("cuenta letras y no bytes: las tildes y los signos pesan uno", () => {
    expect(revisarTitulo("á".repeat(72))).toEqual([]);
    expect(revisarTitulo("ñ".repeat(70) + ROBOT + ROBOT)).toEqual([]);
  });

  it("no cuenta los espacios de los bordes", () => {
    expect(revisarTitulo(`  ${"a".repeat(72)}  `)).toEqual([]);
  });

  it("un título vacío avisa", () => {
    expect(claves(revisarTitulo(""))).toEqual(["titulo-vacio"]);
    expect(claves(revisarTitulo(null))).toEqual(["titulo-vacio"]);
  });
});

describe("el enlace al issue", () => {
  it.each([
    "Closes #12",
    "Refs #12",
    "closes #12",
    "REFS #12",
    "## Issue\n\nRefs #12 y Refs #40",
    "Closes https://github.com/nema1502/tinkazo/issues/12",
    "Refs nema1502/tinkazo#12",
    "Closes: #12",
  ])("%j enlaza su issue", (cuerpo) => {
    expect(revisarEnlace(cuerpo, "fix/issue-12-cierre-de-sala")).toEqual([]);
  });

  it.each([
    ["", "enlace-falta"],
    [null, "enlace-falta"],
    ["Arregla el cierre de la sala.", "enlace-falta"],
    ["Ver #12", "enlace-falta"],
    ["Closes #N", "enlace-falta"],
    ["<!-- Escribí Closes #12 solo si el issue queda hecho entero. -->", "enlace-falta"],
    ["```\nCloses #12\n```", "enlace-falta"],
    ["Usá `Closes #12` cuando corresponda.", "enlace-falta"],
  ])("%j avisa %s", (cuerpo, clave) => {
    expect(claves(revisarEnlace(cuerpo, "fix/issue-12-cierre-de-sala"))).toEqual([clave]);
  });

  it.each(["Fixes #12", "fixed #12", "Resolves #12", "Close #12", "Closed #12", "Fix #12"])(
    "%j avisa que la guía pide Closes o Refs",
    (cuerpo) => {
      const hallazgos = revisarEnlace(cuerpo, "fix/issue-12-cierre-de-sala");
      expect(claves(hallazgos)).toEqual(["enlace-palabra"]);
      expect(hallazgos[0].arreglo).toMatch(/Closes #12/);
    },
  );

  it("avisa si el número de la rama no está entre los issues que enlaza el cuerpo", () => {
    const hallazgos = revisarEnlace("Refs #40", "fix/issue-12-cierre-de-sala");
    expect(claves(hallazgos)).toEqual(["enlace-otro-issue"]);
    expect(hallazgos[0].mensaje).toContain("12");
    expect(hallazgos[0].mensaje).toContain("40");
  });

  it("compara el número como número: issue-012 es el 12", () => {
    expect(revisarEnlace("Refs #12", "fix/issue-012-cierre-de-sala")).toEqual([]);
  });

  it("si la rama no trae número, no compara", () => {
    expect(revisarEnlace("Refs #40", "integracion-18oct")).toEqual([]);
  });
});

describe("las líneas de atribución", () => {
  it.each([
    `${COAUTORIA}: Alguien <bot@example.org>`,
    `Hecho.\n\n${COAUTORIA.toUpperCase()}: Alguien <bot@example.org>`,
    `  ${COAUTORIA.toLowerCase()}: Alguien <bot@example.org>`,
    `${ROBOT} ${GENERADO} [Una herramienta](https://example.org)`,
    `${GENERADO} una herramienta`,
    "Generated by una herramienta",
    `Listo ${ROBOT}`,
  ])("%j avisa", (cuerpo) => {
    const hallazgos = revisarAtribuciones(cuerpo);
    expect(claves(hallazgos)).toEqual(["atribucion"]);
    expect(hallazgos[0].arreglo.length).toBeGreaterThan(0);
  });

  it("nombra cada línea que encontró, una sola vez cada una", () => {
    const cuerpo = [`${COAUTORIA}: A <a@example.org>`, "Algo en el medio", `${COAUTORIA}: B <b@example.org>`].join("\n");
    const [h] = revisarAtribuciones(cuerpo);
    expect(h.mensaje).toContain("A <a@example.org>");
    expect(h.mensaje).toContain("B <b@example.org>");
  });

  it.each([
    "Closes #12",
    "La revisión avisa si el cuerpo trae una línea de coautoría.",
    `Explica la regla: \`${COAUTORIA}:\` y \`${GENERADO}\` no van.`,
    `\`\`\`\n${COAUTORIA}: Alguien <bot@example.org>\n\`\`\``,
    `<!-- ${GENERADO} algo -->`,
    "Lo generado con la plantilla queda igual.",
  ])("%j no avisa", (cuerpo) => {
    expect(revisarAtribuciones(cuerpo)).toEqual([]);
  });
});

describe("el pedido entero", () => {
  const bien = { rama: "fix/issue-12-cierre-de-sala", titulo: "La sala cierra cuando se va la última persona", cuerpo: "## Issue\n\nCloses #12" };

  it("un pedido que sigue la guía no tiene hallazgos", () => {
    expect(revisarPedido(bien)).toEqual({ salteado: false, hallazgos: [] });
  });

  it("junta los hallazgos de las cuatro partes", () => {
    const r = revisarPedido({ rama: "arreglo", titulo: "a".repeat(80), cuerpo: `${COAUTORIA}: A <a@example.org>` });
    expect(claves(r.hallazgos)).toEqual(["rama-tipo", "titulo-largo", "enlace-falta", "atribucion"]);
  });

  it.each(["dependabot/npm_and_yarn/vite-8.3.7", "dependabot/github_actions/acciones-1a2b3c"])("saltea %s", (rama) => {
    const r = revisarPedido({ rama, titulo: "a".repeat(120), cuerpo: "" });
    expect(r.salteado).toBe(true);
    expect(r.hallazgos).toEqual([]);
  });
});

describe("lo que escribe", () => {
  it("cada aviso es una sola línea de ::warning, con el texto escapado", () => {
    const linea = comandoDeAviso({ titulo: "Rama", mensaje: "50% listo\r\nsegunda línea", arreglo: "Hacé esto." });
    expect(linea.split("\n")).toHaveLength(1);
    expect(linea.startsWith("::warning title=Rama::")).toBe(true);
    expect(linea).toContain("50%25 listo%0D%0Asegunda línea");
    expect(linea).toContain("Hacé esto.");
  });

  it("un texto del pedido no puede abrir otro comando de la corrida", () => {
    const r = revisarPedido({ rama: "x", titulo: `${"a".repeat(80)}\n::error::falso`, cuerpo: "" });
    const lineas = r.hallazgos.map(comandoDeAviso).join("\n").split("\n");
    expect(lineas.every((l) => l.startsWith("::warning title="))).toBe(true);
  });

  it("el título del aviso escapa los dos puntos y las comas", () => {
    expect(comandoDeAviso({ titulo: "A: b, c", mensaje: "m", arreglo: "a" })).toMatch(/^::warning title=A%3A b%2C c::/);
  });

  it("el resumen dice que solo avisa, y qué arreglar cuando hay algo", () => {
    const limpio = resumen({ salteado: false, hallazgos: [] });
    expect(limpio).toMatch(/^## /);
    expect(limpio).toMatch(/solo avisa/i);
    const conAlgo = resumen(revisarPedido({ rama: "arreglo", titulo: "Algo", cuerpo: "Closes #3" }));
    expect(conAlgo).toContain("arreglo");
    expect(conAlgo).toMatch(/solo avisa/i);
    expect(resumen({ salteado: true, motivo: "Dependabot", hallazgos: [] })).toContain("Dependabot");
  });

  it("el resumen escapa lo que viene del pedido, para que no se lea como marcado", () => {
    const r = resumen(revisarPedido({ rama: "fix/issue-1-a`b<i>", titulo: "t", cuerpo: `Refs #1\n${COAUTORIA}: A <a@example.org>` }));
    expect(r).toContain("&lt;a@example.org&gt;");
    expect(r).toContain("&lt;i&gt;");
    expect(r).not.toContain("<i>");
    expect(r).not.toMatch(/[^\\]`b/);
  });

  it("los textos de los avisos no llevan punto y coma, comillas angulares, punto medio, rayas largas ni flechas", () => {
    const r = revisarPedido({ rama: "Feat/arreglo_ño", titulo: "a".repeat(90), cuerpo: `Fixes #2\n${COAUTORIA}: A <a@example.org>` });
    for (const h of r.hallazgos) {
      for (const texto of [h.titulo, h.mensaje, h.arreglo]) {
        expect(texto).not.toMatch(/;|«|»|·|—|→/);
      }
    }
  });
});

describe("correr", () => {
  const conEvento = (evento, hacer) => {
    const carpeta = mkdtempSync(join(tmpdir(), "revisar-pedido-"));
    try {
      const ruta = join(carpeta, "evento.json");
      const resumenRuta = join(carpeta, "resumen.md");
      writeFileSync(ruta, typeof evento === "string" ? evento : JSON.stringify(evento));
      writeFileSync(resumenRuta, "");
      const salida = [];
      const codigo = correr({ env: { GITHUB_EVENT_PATH: ruta, GITHUB_STEP_SUMMARY: resumenRuta }, escribir: (l) => salida.push(l) });
      return hacer({ codigo, salida: salida.join("\n"), resumen: readFileSync(resumenRuta, "utf8") });
    } finally {
      rmSync(carpeta, { recursive: true, force: true });
    }
  };

  it("lee la rama, el título y el cuerpo del evento, avisa y sale con 0", () => {
    const evento = { pull_request: { head: { ref: "arreglo" }, title: "a".repeat(80), body: null } };
    conEvento(evento, ({ codigo, salida, resumen: r }) => {
      expect(codigo).toBe(0);
      expect(salida).toContain("::warning title=");
      expect(salida).toContain("80");
      expect(r).toContain("arreglo");
    });
  });

  it("un pedido que sigue la guía no avisa nada y lo dice en el resumen", () => {
    const evento = { pull_request: { head: { ref: "fix/issue-3-algo-roto-hoy" }, title: "Algo", body: "Refs #3" } };
    conEvento(evento, ({ codigo, salida, resumen: r }) => {
      expect(codigo).toBe(0);
      expect(salida).not.toContain("::warning");
      expect(r).toMatch(/^## /);
    });
  });

  it("si el evento no se puede leer, avisa que no pudo revisar y sale con 0 igual", () => {
    conEvento("no es json", ({ codigo, salida }) => {
      expect(codigo).toBe(0);
      expect(salida).toMatch(/^::warning title=.*::.*no se pudo/m);
    });
    conEvento({ otra: "cosa" }, ({ codigo, salida }) => {
      expect(codigo).toBe(0);
      expect(salida).toMatch(/^::warning title=.*::.*no se pudo/m);
    });
  });

  it("sin GITHUB_EVENT_PATH ni resumen, tampoco falla", () => {
    const salida = [];
    expect(correr({ env: {}, escribir: (l) => salida.push(l) })).toBe(0);
    expect(salida.join("\n")).toContain("::warning");
  });
});
