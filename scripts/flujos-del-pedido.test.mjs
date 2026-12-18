// Los flujos que corren en cada pedido (.github/workflows/pedido.yml y dependencias.yml) y el
// reparto de las etiquetas de zona (.github/labeler.yml). Se leen como texto: no hay un lector de
// YAML entre las dependencias. Cuidan lo que no se ve hasta que falla: que nada corra con el
// evento que da permisos de escritura a código ajeno, que cada flujo pida lo mínimo, que nada
// frene un pedido y que cada zona de CONTRIBUTING.md reciba su etiqueta.
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { posix } from "node:path";
import { describe, expect, it } from "vitest";

const leer = (ruta) => readFileSync(new URL(`../${ruta}`, import.meta.url), "utf8").split("\r").join("");
const FLUJOS = ".github/workflows";
const pedido = () => leer(`${FLUJOS}/pedido.yml`);
const dependencias = () => leer(`${FLUJOS}/dependencias.yml`);

/** El texto sin los comentarios de línea entera, para que lo que dice un comentario no cuente. */
const sinComentarios = (texto) =>
  texto
    .split("\n")
    .filter((l) => !/^\s*#/.test(l))
    .join("\n");

/** Cada trabajo de un flujo con su texto, desde su nombre hasta el siguiente trabajo. */
function trabajos(texto) {
  const lineas = sinComentarios(texto).split("\n");
  const desde = lineas.findIndex((l) => /^jobs:\s*$/.test(l));
  expect(desde).toBeGreaterThanOrEqual(0);
  const salida = new Map();
  let actual = null;
  for (const linea of lineas.slice(desde + 1)) {
    if (/^\S/.test(linea)) break;
    const nombre = /^ {2}([\w-]+):\s*$/.exec(linea);
    if (nombre) {
      actual = nombre[1];
      salida.set(actual, "");
      continue;
    }
    if (actual) salida.set(actual, `${salida.get(actual)}${linea}\n`);
  }
  return salida;
}

/** Los permisos de un trabajo, como mapa: `contents: read` da { contents: "read" }. */
function permisos(textoDelTrabajo) {
  const lineas = textoDelTrabajo.split("\n");
  const desde = lineas.findIndex((l) => /^ {4}permissions:/.test(l));
  if (desde < 0) return null;
  const enLinea = /^ {4}permissions:\s*(\S.*)$/.exec(lineas[desde]);
  if (enLinea) return enLinea[1].trim() === "{}" ? {} : { todo: enLinea[1].trim() };
  const mapa = {};
  for (const l of lineas.slice(desde + 1)) {
    const m = /^ {6}([\w-]+):\s*(\S+)\s*$/.exec(l);
    if (!m) break;
    mapa[m[1]] = m[2];
  }
  return mapa;
}

/** Los comandos de los pasos `run`, de una línea o en bloque. */
function comandos(texto) {
  const lineas = sinComentarios(texto).split("\n");
  const salida = [];
  lineas.forEach((linea, i) => {
    const m = /^(\s*)(?:- )?run:\s*(.*)$/.exec(linea);
    if (!m) return;
    const sangria = m[1].length;
    const partes = [m[2]];
    for (const siguiente of lineas.slice(i + 1)) {
      if (siguiente.trim() !== "" && siguiente.length - siguiente.trimStart().length <= sangria) break;
      partes.push(siguiente);
    }
    salida.push(partes.join("\n"));
  });
  return salida;
}

/** Los pasos de un trabajo, cada uno con su texto. */
const pasos = (textoDelTrabajo) =>
  textoDelTrabajo
    .split(/\n(?= {6}- )/)
    .slice(1)
    .map((p) => `${p}\n`);

describe("ningún flujo", () => {
  const archivos = () => readdirSync(new URL(`../${FLUJOS}`, import.meta.url)).filter((n) => /\.ya?ml$/.test(n));

  it("corre con pull_request_target, que le da permisos de escritura y secretos al código de un pedido ajeno", () => {
    expect(archivos().length).toBeGreaterThan(5);
    expect(archivos().filter((n) => /pull_request_target/.test(sinComentarios(leer(`${FLUJOS}/${n}`))))).toEqual([]);
  });
});

describe.each([
  { archivo: "pedido.yml", texto: pedido },
  { archivo: "dependencias.yml", texto: dependencias },
])("$archivo", ({ texto }) => {
  it("corre en los pedidos con pull_request", () => {
    expect(sinComentarios(texto())).toMatch(/^on:\s*\n\s+pull_request:/m);
  });

  it("no da ningún permiso a nivel del flujo: cada trabajo pide el suyo", () => {
    expect(sinComentarios(texto())).toMatch(/^permissions:\s*\{\}\s*$/m);
    for (const [nombre, cuerpo] of trabajos(texto())) expect(permisos(cuerpo), nombre).not.toBeNull();
  });

  it("cada acción va fijada por el SHA completo de su commit, con la versión en un comentario", () => {
    const usos = [...sinComentarios(texto()).matchAll(/uses:\s*(\S+)(.*)$/gm)];
    expect(usos.length).toBeGreaterThan(0);
    for (const [, accion, resto] of usos) {
      expect(accion, accion).toMatch(/^[\w.-]+\/[\w.-]+(?:\/[\w./-]+)?@[0-9a-f]{40}$/);
      expect(resto, accion).toMatch(/^\s+#\s+v\d/);
    }
  });

  it("ningún comando lleva una expresión de GitHub adentro: lo que escribe quien abre el pedido no llega a la consola", () => {
    for (const comando of comandos(texto())) expect(comando).not.toContain("${{");
  });

  it("ningún trabajo pide escribir en el contenido del repositorio", () => {
    for (const [nombre, cuerpo] of trabajos(texto())) expect(permisos(cuerpo).contents ?? "read", nombre).toBe("read");
  });
});

describe("pedido.yml", () => {
  it("corre al abrir, editar, subir, reabrir y pasar a listo un pedido", () => {
    expect(sinComentarios(pedido())).toMatch(/^\s+types:\s*\[opened, edited, synchronize, reopened, ready_for_review\]\s*$/m);
  });

  it("la revisión de la forma solo lee y no frena: el guion sale con 0 y el paso no puede fallar el trabajo", () => {
    const forma = trabajos(pedido()).get("forma");
    expect(forma).toBeDefined();
    expect(permisos(forma)).toEqual({ contents: "read" });
    const paso = pasos(forma).find((p) => /run:\s*node scripts\/revisar-pedido\.mjs\s*$/m.test(p));
    expect(paso).toBeDefined();
    expect(paso).toMatch(/continue-on-error:\s*true/);
    expect(forma).toMatch(/persist-credentials:\s*false/);
  });

  it("las etiquetas de zona: solo ese trabajo escribe en el pedido, saltea los pedidos desde otra copia y no puede fallar", () => {
    const zonas = trabajos(pedido()).get("zonas");
    expect(zonas).toBeDefined();
    expect(permisos(zonas)).toEqual({ contents: "read", "pull-requests": "write" });
    for (const [nombre, cuerpo] of trabajos(pedido())) {
      if (nombre !== "zonas") expect(permisos(cuerpo)["pull-requests"], nombre).toBeUndefined();
    }
    const paso = pasos(zonas).find((p) => /uses:\s*actions\/labeler@/.test(p));
    expect(paso).toBeDefined();
    expect(paso).toMatch(/if:\s*github\.event\.pull_request\.head\.repo\.full_name == github\.repository\s*$/m);
    expect(paso).toMatch(/continue-on-error:\s*true/);
    expect(paso).not.toMatch(/sync-labels:\s*true/);
    // Sin bajar el código del pedido: la configuración la lee la acción.
    expect(zonas).not.toMatch(/actions\/checkout@/);
  });
});

describe("dependencias.yml", () => {
  it("la revisión de dependencias solo avisa, no comenta en el pedido y no puede fallar el trabajo", () => {
    const todos = [...trabajos(dependencias()).values()];
    expect(todos).toHaveLength(1);
    const [trabajo] = todos;
    expect(permisos(trabajo)).toEqual({ contents: "read" });
    const paso = pasos(trabajo).find((p) => /uses:\s*actions\/dependency-review-action@/.test(p));
    expect(paso).toBeDefined();
    expect(paso).toMatch(/warn-only:\s*true/);
    expect(paso).toMatch(/comment-summary-in-pr:\s*never/);
    expect(paso).toMatch(/continue-on-error:\s*true/);
  });
});

/**
 * Lee .github/labeler.yml en la forma en que está escrito: cada etiqueta con `- any:` y, adentro,
 * grupos `changed-files` de `any-glob-to-any-file` o `all-globs-to-any-file` con sus patrones entre
 * comillas simples. Lo que no reconoce lo rechaza, para no dar por buena una forma que no entiende.
 */
function leerEtiquetador(texto) {
  const etiquetas = new Map();
  let actual = null;
  let grupo = null;
  for (const [i, linea] of texto.split("\n").entries()) {
    if (/^\s*(#.*)?$/.test(linea)) continue;
    const etiqueta = /^(\S[^#]*?):\s*$/.exec(linea);
    if (etiqueta) {
      actual = { nombre: etiqueta[1], grupos: [], conAny: false };
      etiquetas.set(actual.nombre, actual);
      grupo = null;
      continue;
    }
    if (!actual) throw new Error(`línea ${i + 1}: fuera de una etiqueta`);
    if (/^ {2}- any:\s*$/.test(linea)) {
      actual.conAny = true;
      continue;
    }
    if (/^\s+- changed-files:\s*$/.test(linea)) continue;
    const tipo = /^\s+- (any-glob-to-any-file|all-globs-to-any-file):\s*$/.exec(linea);
    if (tipo) {
      grupo = { tipo: tipo[1], patrones: [] };
      actual.grupos.push(grupo);
      continue;
    }
    const patron = /^\s+- '([^']+)'\s*$/.exec(linea);
    if (patron && grupo) {
      grupo.patrones.push(patron[1]);
      continue;
    }
    throw new Error(`línea ${i + 1}: no se entiende "${linea.trim()}"`);
  }
  return etiquetas;
}

const coincide = (archivo, patron) => (patron.startsWith("!") ? !posix.matchesGlob(archivo, patron.slice(1)) : posix.matchesGlob(archivo, patron));

/** Las etiquetas que el reparto le pone a un pedido que cambia ese archivo. */
function etiquetasDe(etiquetador, archivo) {
  return [...etiquetador.values()]
    .filter((e) =>
      e.grupos.some((g) =>
        g.tipo === "any-glob-to-any-file" ? g.patrones.some((p) => coincide(archivo, p)) : g.patrones.every((p) => coincide(archivo, p)),
      ),
    )
    .map((e) => e.nombre)
    .sort();
}

describe(".github/labeler.yml", () => {
  const etiquetador = () => leerEtiquetador(leer(".github/labeler.yml"));
  const contribuir = () => leer("CONTRIBUTING.md");
  const ZONAS = { Frente: "zona:frente", Servicios: "zona:servicios", Dirección: "zona:dirección" };

  it("el lector rechaza lo que no entiende", () => {
    expect(() => leerEtiquetador("zona:x:\n  - all:\n")).toThrow("no se entiende");
    expect(() => leerEtiquetador("  - any:\n")).toThrow("fuera de una etiqueta");
  });

  it("pone solo las etiquetas de zona que nombra CONTRIBUTING.md, todas, y cada una agrupada con any", () => {
    const deLaGuia = [...new Set([...contribuir().matchAll(/`(zona:[^`]+)`/g)].map((m) => m[1]))].sort();
    expect(deLaGuia).toEqual(Object.values(ZONAS).sort());
    expect([...etiquetador().keys()].sort()).toEqual(deLaGuia);
    for (const e of etiquetador().values()) {
      expect(e.conAny, e.nombre).toBe(true);
      expect(e.grupos.length, e.nombre).toBeGreaterThan(0);
      for (const g of e.grupos) expect(g.patrones.length, e.nombre).toBeGreaterThan(0);
    }
  });

  it("cada archivo y carpeta de la tabla de zonas recibe la etiqueta de su fila", () => {
    // De Servicios, la tabla dice los guiones de datos de scripts/, no toda la carpeta: los
    // auditores de los juegos son del frente y el de flujo es de la dirección. Se nombran aparte.
    const NO_ES_LA_CARPETA_ENTERA = new Set(["scripts/"]);
    const tabla = contribuir().split("\n");
    for (const [zona, etiqueta] of Object.entries(ZONAS)) {
      const fila = tabla.find((l) => l.startsWith(`| ${zona} |`));
      expect(fila, zona).toBeDefined();
      const carpetas = fila.split("|")[3];
      const rutas = [...carpetas.matchAll(/`([^`]+)`/g)].map((m) => m[1]).filter((r) => !NO_ES_LA_CARPETA_ENTERA.has(r));
      expect(rutas.length, zona).toBeGreaterThan(3);
      for (const ruta of rutas) {
        const archivo = ruta.endsWith("/") ? `${ruta}ejemplo.ts` : ruta;
        expect(etiquetasDe(etiquetador(), archivo), ruta).toContain(etiqueta);
      }
    }
  });

  it.each([
    ["src/ui/freeze.ts", ["zona:dirección"]],
    ["src/ui/freeze-premio.test.ts", ["zona:dirección"]],
    ["src/ui/espera.ts", ["zona:dirección"]],
    ["src/ui/anchor-sin-alta.test.ts", ["zona:dirección"]],
    ["src/ui/wallet-ui.ts", ["zona:dirección"]],
    ["src/stellar/wallet-pollar-firma.test.ts", ["zona:dirección"]],
    ["src/ui/lista.ts", ["zona:frente"]],
    ["src/ui/crear/a.ts", ["zona:frente"]],
    ["src/games/pixi/race.ts", ["zona:frente"]],
    ["public/juegos/race.webp", ["zona:frente"]],
    ["workers/sala/src/index.ts", ["zona:servicios"]],
    ["workers/sala/package.json", ["zona:servicios"]],
    [".github/workflows/ci.yml", ["zona:servicios"]],
    [".github/labeler.yml", ["zona:servicios"]],
    ["package.json", ["zona:servicios"]],
    ["pnpm-lock.yaml", ["zona:servicios"]],
    ["contracts/raffle/src/lib.rs", ["zona:dirección"]],
    ["vercel.json", ["zona:dirección"]],
    ["scripts/audit-flujo.mjs", ["zona:dirección"]],
    ["README.md", []],
    ["scripts/audit-game.mjs", []],
    ["src/i18n.ts", []],
  ])("%s lleva %j", (archivo, esperadas) => {
    expect(etiquetasDe(etiquetador(), archivo)).toEqual([...esperadas].sort());
  });

  it("lo fijo de cada patrón nombra un archivo o una carpeta que existe", () => {
    for (const e of etiquetador().values()) {
      for (const g of e.grupos) {
        for (const p of g.patrones) {
          // Lo que va antes del primer comodín: la carpeta de un patrón o el archivo entero.
          const partes = p.replace(/^!/, "").split("/");
          const hasta = partes.findIndex((parte) => /[*?[{]/.test(parte));
          const ruta = (hasta < 0 ? partes : partes.slice(0, hasta)).join("/");
          if (ruta === "") continue;
          expect(existsSync(new URL(`../${ruta}`, import.meta.url)), p).toBe(true);
        }
      }
    }
  });
});

