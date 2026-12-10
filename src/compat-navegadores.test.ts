import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

/**
 * La guardia contra los métodos que los Safari viejos no traen en la herramienta de quien organiza (la portada, el
 * panel, la espera, el sello, el pago y la sala). Lee como texto los archivos de esos caminos, sin sus comentarios ni
 * sus cadenas, y falla si vuelve a aparecer `Object.hasOwn`, `.at(`, `replaceAll(` o `AbortSignal.timeout`.
 *
 * El recorrido mira carpetas enteras, no un archivo por archivo: un archivo nuevo queda cubierto solo. La página del
 * celular de quien se anota queda afuera (`participar.html`): sus archivos se arreglan en otros pedidos y van como
 * excepciones con su razón escrita.
 */

const SRC = fileURLToPath(new URL(".", import.meta.url));

/** Qué no puede aparecer y qué usar en su lugar. */
const PROHIBIDOS: ReadonlyArray<{ buscar: string; usar: string }> = [
  { buscar: "Object.hasOwn", usar: "Object.prototype.hasOwnProperty.call(o, k)" },
  { buscar: "AbortSignal.timeout", usar: "senalConPlazo(ms)" },
  { buscar: "replaceAll(", usar: "texto.split(buscado).join(nuevo)" },
  { buscar: ".at(", usar: "arr[arr.length - 1]" },
];

/**
 * Los siete archivos de `src/stellar/` que entran en la página del celular de quien se anota: se arreglan en sus propios
 * pedidos (el de la activación de la cuenta) y no pueden recibir el módulo nuevo sin subir el peso de esa página.
 */
const EXCEPCIONES_STELLAR: ReadonlySet<string> = new Set([
  "stellar/alta-api.ts",
  "stellar/alta-oferta.ts",
  "stellar/cofirma-regla.ts",
  "stellar/pago-portero.ts",
  "stellar/patrocinador.ts",
  "stellar/wallet-lite.ts",
  "stellar/wallet-pollar.ts",
]);

/** Los dos archivos de `src/sala/` que también entran en la página del celular. */
const EXCEPCIONES_SALA: ReadonlySet<string> = new Set(["sala/campana.ts", "sala/celular-persona.ts"]);

/** Archivos sueltos que se miran además de las carpetas. */
const SUELTOS: readonly string[] = ["logo-guardado.ts", "pedido-con-plazo.ts"];

/** Todas las `.ts` que no son prueba debajo de `dir`, con rutas relativas a `src/` y separadores normales. */
function archivosTs(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entrada) => {
    const ruta = join(dir, entrada.name);
    if (entrada.isDirectory()) return archivosTs(ruta);
    return entrada.name.endsWith(".ts") && !entrada.name.endsWith(".test.ts") ? [ruta] : [];
  });
}

/**
 * El código sin sus comentarios ni sus cadenas, recorrido de a un carácter. Lo que se quita se reemplaza por espacios,
 * para que los renglones no se corran y se pueda decir el número de renglón exacto. Lo de `${}` dentro de una plantilla
 * se recorre como código, para no dejar pasar un uso escondido ahí.
 */
function soloCodigo(texto: string): string {
  const n = texto.length;
  let i = 0;
  const salida: string[] = [];
  const escribir = (s: string): void => void salida.push(s);
  const vacio = (c: string): string => (c === "\n" ? "\n" : " ");

  /** Una cadena de comillas simples o dobles: se quita entera, conservando los saltos de línea. */
  function cadena(comilla: string): void {
    escribir(" ");
    i++;
    while (i < n) {
      const c = texto[i] as string;
      if (c === "\\") {
        escribir(vacio(c));
        i++;
        if (i < n) {
          escribir(vacio(texto[i] as string));
          i++;
        }
      } else if (c === comilla) {
        escribir(" ");
        i++;
        return;
      } else {
        escribir(vacio(c));
        i++;
      }
    }
  }

  /** El código desde `i`. Con `hastaLlave` se detiene en la llave que cierra el `${}` que lo abrió. */
  function recorrer(hastaLlave: boolean): void {
    let abiertas = 0;
    while (i < n) {
      const c = texto[i] as string;
      const d = texto[i + 1];
      if (c === "/" && d === "/") {
        escribir("  ");
        i += 2;
        while (i < n && texto[i] !== "\n") {
          escribir(" ");
          i++;
        }
      } else if (c === "/" && d === "*") {
        escribir("  ");
        i += 2;
        while (i < n && !(texto[i] === "*" && texto[i + 1] === "/")) {
          escribir(vacio(texto[i] as string));
          i++;
        }
        if (i < n) {
          i += 2;
          escribir("  ");
        }
      } else if (c === '"' || c === "'") {
        cadena(c);
      } else if (c === "`") {
        escribir(" ");
        i++;
        while (i < n) {
          const p = texto[i] as string;
          if (p === "\\") {
            escribir(vacio(p));
            i++;
            if (i < n) {
              escribir(vacio(texto[i] as string));
              i++;
            }
          } else if (p === "`") {
            escribir(" ");
            i++;
            break;
          } else if (p === "$" && texto[i + 1] === "{") {
            escribir("  ");
            i += 2;
            recorrer(true);
            if (texto[i] === "}") {
              escribir(" ");
              i++;
            }
          } else {
            escribir(vacio(p));
            i++;
          }
        }
      } else if (c === "\\") {
        // Una barra escapada (dentro de una expresión regular): el carácter que sigue no abre ni cierra nada.
        escribir(c);
        i++;
        if (i < n) {
          escribir(texto[i] as string);
          i++;
        }
      } else if (hastaLlave && c === "}" && abiertas === 0) {
        return;
      } else {
        if (c === "{") abiertas++;
        else if (c === "}") abiertas--;
        escribir(c);
        i++;
      }
    }
  }

  recorrer(false);
  return salida.join("");
}

/** Los archivos que mira la guardia, con rutas relativas a `src/`. */
function archivosVigilados(): string[] {
  const relativa = (ruta: string): string => relative(SRC, ruta).split(sep).join("/");
  return [
    ...archivosTs(join(SRC, "ui")),
    ...archivosTs(join(SRC, "stellar")).filter((ruta) => !EXCEPCIONES_STELLAR.has(relativa(ruta))),
    ...archivosTs(join(SRC, "sala")).filter((ruta) => !EXCEPCIONES_SALA.has(relativa(ruta))),
    ...archivosTs(join(SRC, "equipos")),
    ...SUELTOS.map((nombre) => join(SRC, nombre)),
  ].sort();
}

describe("los métodos que los Safari viejos no traen, en la herramienta de quien organiza", () => {
  it("no aparecen en los archivos de la portada, el panel, la espera, el sello, el pago ni la sala", () => {
    const encontrados: string[] = [];
    for (const ruta of archivosVigilados()) {
      const relativa = relative(SRC, ruta).split(sep).join("/");
      const lineas = soloCodigo(readFileSync(ruta, "utf8")).split("\n");
      for (const { buscar, usar } of PROHIBIDOS) {
        lineas.forEach((linea, i) => {
          if (linea.includes(buscar)) encontrados.push(`${relativa}:${i + 1}: usa ${usar} en lugar de ${buscar}`);
        });
      }
    }
    expect(encontrados, encontrados.join("\n")).toEqual([]);
  });

  it("las excepciones de src/stellar/ solo nombran archivos que existen", () => {
    for (const excepcion of EXCEPCIONES_STELLAR) {
      expect(existsSync(join(SRC, excepcion)), `la excepción ${excepcion} ya no existe`).toBe(true);
    }
  });

  it("la guardia ignora los comentarios y las cadenas al buscar", () => {
    const muestra = [
      'const a = x.replaceAll("a", "b"); // comentario con AbortSignal.timeout',
      "/* Object.hasOwn y .at( en un comentario de bloque */",
      'const texto = "replaceAll( y .at( no son usos";',
      "const g = arr.at(-1);",
    ].join("\n");
    const lineas = soloCodigo(muestra).split("\n");
    expect(lineas[0]).not.toContain("AbortSignal.timeout");
    expect(lineas[1]).not.toContain("Object.hasOwn");
    expect(lineas[2]).not.toContain("replaceAll(");
    expect(lineas[3]).toContain(".at(");
  });
});
