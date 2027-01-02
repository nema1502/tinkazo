/**
 * Lo que la página del celular baja aparte no vuelve a su entrada. Un import estático de cualquiera de estos módulos lo metería
 * en el trozo que baja cada celular antes de mostrar nada, sin que cambie nada a la vista: la prueba de peso lo vería recién al
 * construir el sitio, y esta lo ve en la fuente, con la misma lectura de los imports que usa el armado de los textos.
 */

import { existsSync, readFileSync, statSync } from "node:fs";
import { dirname, relative, resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { BAJAN_CON_LOS_TEXTOS_DE_LA_PAGINA } from "./partes-del-celular";

/** Un import sin `import()` y sin `type`, como lo lee el armado (`textosPorPagina` en vite.config.ts). */
const ESTATICO = /^\s*(?:import|export)\s+(?!type\b)(?:[^"';]*?\sfrom\s*)?["'](\.{1,2}\/[^"']+)["']/gmu;
/** Un `import("./algo")` con la ruta escrita. `typeof import("./algo")` es un tipo y no un pedido: no cuenta. */
const DINAMICO = /(?<!typeof\s+)\bimport\(\s*["'](\.{1,2}\/[^"']+)["']\s*\)/gu;

const ENTRADA = "src/participar.ts";

/**
 * Lo que nunca puede estar en la entrada: cada uno baja aparte, cuando hace falta. Las pantallas de después del sorteo se piden
 * solas apenas la página quedó pintada, y los demás, solo si la pantalla los necesita.
 */
const FUERA_DE_LA_ENTRADA = [
  // Ganaste, quien no ganó, quien salió de la lista y la campaña terminada con un resultado.
  "src/campana/despues.ts",
  // La cuenta regresiva del sorteo y su ritmo de consultas.
  "src/campana/empieza.ts",
  // Ganaste según la cuenta, y lo de los dólares de una campaña de personas.
  "src/campana/premio.ts",
  "src/campana/ganaste-dolares.ts",
  // La tarjeta de confirmar el correo.
  "src/campana/confirmar.ts",
  // La línea del límite del servicio de cuentas y la lectura recordada de la cuenta.
  "src/campana/limite.ts",
  "src/campana/recordada.ts",
  // La conexión de una campaña de personas, con el botón de Google y lo que solo pinta una campaña de personas.
  "src/campana/conectar-persona.ts",
  "src/campana/google.ts",
  "src/campana/aislar.ts",
  "src/campana/pantallas-persona.ts",
  // La ventana de Comprobar yo, con lo que coteja y lo que lee: baja al tocar.
  "src/campana/comprobar-panel.ts",
  "src/campana/comprobar.ts",
  "src/campana/comprobar-registro.ts",
  "src/campana/comprobar-tanda.ts",
  "src/campana/textos-comprobar.ts",
  // La demostración y la vista para armar campañas, y lo que las pide.
  "src/campana/sin-sala.ts",
  "src/campana/demostracion.ts",
  "src/campana/ejemplo.ts",
  "src/campana/vista-previa.ts",
  // El cliente del proveedor de cuentas.
  "src/stellar/wallet-pollar.ts",
] as const;

function resolver(desde: string, especificador: string): string | null {
  const base = resolve(dirname(desde), especificador);
  for (const candidato of [base, `${base}.ts`, resolve(base, "index.ts")]) {
    if (existsSync(candidato) && statSync(candidato).isFile()) return candidato;
  }
  return null;
}

const comoRuta = (archivo: string): string => relative(resolve("."), archivo).split("\\").join("/");

/** Lo que la entrada importa sin `import()`, entero: es lo que el armado mete en el trozo de la entrada o en lo que precarga. */
function estaticos(entrada: string): Set<string> {
  const vistos = new Set<string>();
  const pendientes = [resolve(entrada)];
  while (pendientes.length > 0) {
    const archivo = pendientes.pop() as string;
    if (vistos.has(archivo) || !archivo.endsWith(".ts")) continue;
    vistos.add(archivo);
    for (const m of readFileSync(archivo, "utf8").matchAll(ESTATICO)) {
      const r = resolver(archivo, m[1] ?? "");
      if (r) pendientes.push(r);
    }
  }
  return new Set([...vistos].map(comoRuta));
}

/** Lo que pide con `import()` cada archivo de la lista, con quién lo pide. */
function dinamicos(archivos: Iterable<string>): Map<string, string[]> {
  const pedidos = new Map<string, string[]>();
  for (const archivo of archivos) {
    for (const m of readFileSync(archivo, "utf8").matchAll(DINAMICO)) {
      const r = resolver(resolve(archivo), m[1] ?? "");
      if (!r) continue;
      const ruta = comoRuta(r);
      pedidos.set(ruta, [...(pedidos.get(ruta) ?? []), archivo]);
    }
  }
  return pedidos;
}

describe("las partes de la página del celular", () => {
  const deLaEntrada = estaticos(ENTRADA);
  const aPedido = dinamicos(deLaEntrada);

  it("ninguno de los módulos que bajan aparte está en lo que la entrada importa sin import()", () => {
    expect(deLaEntrada.has(ENTRADA)).toBe(true);
    expect(FUERA_DE_LA_ENTRADA.filter((f) => deLaEntrada.has(f))).toEqual([]);
  });

  it("todo lo que la página pide con import() baja de verdad aparte: nada de eso lo importa también la entrada", () => {
    // Un import() de algo que la entrada ya importa no parte nada: el armado lo deja en la entrada y solo avisa.
    expect([...aPedido.keys()].filter((f) => deLaEntrada.has(f))).toEqual([]);
    expect(aPedido.size).toBeGreaterThan(5);
  });

  it("las pantallas de después del sorteo las pide la página del celular con import(), y solo así", () => {
    expect(aPedido.get("src/campana/despues.ts")).toEqual(["src/campana/celular.ts"]);
  });

  it("lo que usa poca gente no lo pide la entrada misma: la lista de todo lo que arrastra pesa, y viaja con quien lo pide", () => {
    // El armado escribe, en el trozo de cada import(), el nombre de todo lo que baja con él, y cada nombre son hasta 24 bytes que no se comprimen.
    expect(aPedido.get("src/campana/sin-sala.ts")).toEqual([ENTRADA]);
    for (const f of ["src/campana/vista-previa.ts", "src/campana/ejemplo.ts", "src/campana/demostracion.ts"]) expect(aPedido.get(f), f).toBeUndefined();
    // El proveedor de cuentas lo pide solo su conexión, que tiene su propio trozo y ya bajó con la página: no suma un paso antes del toque.
    expect(aPedido.get("src/stellar/wallet-pollar.ts") ?? []).not.toContain(ENTRADA);
    expect(aPedido.get("src/stellar/wallet-pollar.ts")).toContain("src/campana/sesion.ts");
  });

  it("lo que baja aparte con los textos de la página existe, la página lo baja con import() y no está en la entrada", () => {
    const aparte = BAJAN_CON_LOS_TEXTOS_DE_LA_PAGINA[ENTRADA] ?? [];
    expect(aparte).toEqual(expect.arrayContaining(["src/campana/despues.ts", "src/campana/pantallas-persona.ts"]));
    // Lo que trae cada import() de la página, con lo que ese módulo importa sin import().
    const bajaAparte = new Set([...aPedido.keys()].flatMap((f) => [...estaticos(f)]));
    for (const archivo of aparte) {
      expect(existsSync(archivo), archivo).toBe(true);
      expect(deLaEntrada.has(archivo), archivo).toBe(false);
      expect(bajaAparte.has(archivo), archivo).toBe(true);
    }
  });

  it("el trozo de después no arrastra otro trozo a pedido con un import estático", () => {
    // Lo que despues.ts importa sin import() viaja con él o ya está en la entrada: nunca uno de los que bajan solo si hacen falta.
    const conElTrozo = estaticos("src/campana/despues.ts");
    expect(FUERA_DE_LA_ENTRADA.filter((f) => f !== "src/campana/despues.ts" && conElTrozo.has(f))).toEqual([]);
  });
});
