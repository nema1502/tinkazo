// Lo que decide `tipos-llave.mjs` con los errores de `tsc`, sin correr `tsc`: la llave en cero, y fuera de la carpeta de la
// llave solo los errores que el portero tenía antes de ella, comparados por archivo, código y texto. Al final, el script
// entero con un `tsc` de mentira: qué lee de la salida y con qué sale, que es lo que mira la CI.
import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { BASE, VIGILADOS, revisar } from "./tipos-llave.mjs";

const error = (archivo, linea = 1, codigo = "TS2345", texto = "algo") => ({ archivo, linea, codigo, texto });
/** Los errores de la base tal como los da `tsc`, con una línea cualquiera: la línea no cuenta. */
const deAntes = (desde = 1) => BASE.map((b, i) => ({ ...b, linea: desde + 7 * i }));

describe("revisar los errores de tipos", () => {
  it("con los de antes en cualquier línea, pasa", () => {
    expect(revisar(deAntes())).toEqual({ llave: [], nuevos: [], sobran: [] });
    expect(revisar(deAntes(400))).toEqual({ llave: [], nuevos: [], sobran: [] });
  });

  it("si la rama arregla uno de los de antes, no pasa hasta sacarlo de la base: la base solo se achica", () => {
    const [arreglado, ...resto] = deAntes();
    expect(revisar(resto)).toEqual({ llave: [], nuevos: [], sobran: [BASE[0]] });
    expect(arreglado?.archivo).toBe(BASE[0]?.archivo);
    // Sin ningún error, sobran todos.
    expect(revisar([]).sobran).toEqual([...BASE]);
    // Y un error nuevo con el mismo archivo, código y texto que el arreglado entra por su lugar solo si la base todavía lo
    // tiene: recortada, ya no pasa.
    expect(revisar(deAntes(), BASE.slice(1)).nuevos).toEqual([deAntes()[0]]);
  });

  it("un error en la carpeta de la llave o en lo que comparte con el sitio no pasa", () => {
    const r = revisar([error("workers/patrocinio/src/llave/personas.ts"), error("src/llave/contrato-portero.ts")]);
    expect(r.llave).toHaveLength(2);
    expect(r.nuevos).toEqual([]);
  });

  it("un error nuevo que reemplaza a uno de antes en el mismo archivo no pasa, aunque la cuenta sea la misma", () => {
    const errores = deAntes();
    const i = errores.findIndex((e) => e.archivo.endsWith("/rutas-altas.ts"));
    const nuevo = error(errores[i].archivo, errores[i].linea, "TS2322", "Type 'string' is not assignable to type 'number'.");
    const reemplazado = BASE.find((b) => b.archivo === errores[i].archivo && b.codigo === errores[i].codigo);
    errores[i] = nuevo;
    expect(revisar(errores)).toEqual({ llave: [], nuevos: [nuevo], sobran: [reemplazado] });
  });

  it("el mismo código con otro texto, el mismo texto con otro código o en otro archivo, no pasa", () => {
    const [b] = BASE;
    const otroTexto = { ...b, linea: 1, texto: `${b.texto} ` };
    const otroCodigo = { ...b, linea: 1, codigo: "TS2304" };
    const otroArchivo = { ...b, linea: 1, archivo: "workers/patrocinio/src/rutas-altas.ts" };
    for (const e of [otroTexto, otroCodigo, otroArchivo]) expect(revisar([e]).nuevos).toEqual([e]);
  });

  it("cada error de antes cubre a uno solo: el mismo error una vez más no pasa", () => {
    const errores = deAntes();
    const otraVez = { ...errores[0], linea: 999 };
    expect(revisar([...errores, otraVez]).nuevos).toEqual([otraVez]);
    // Los dos `Buffer` de antes están en archivos distintos: uno no cubre al del otro.
    const buffer = BASE.find((b) => b.archivo.endsWith("/armar.ts") && b.codigo === "TS2591");
    const enOtro = { ...buffer, linea: 3, archivo: "workers/patrocinio/src/servicio.ts" };
    expect(revisar([...errores, enOtro]).nuevos).toEqual([enOtro]);
  });

  it("un archivo de los que cambia la rama con un error que no estaba no pasa", () => {
    for (const archivo of VIGILADOS) {
      const nuevo = error(archivo, 12);
      expect(revisar([...deAntes(), nuevo]).nuevos, archivo).toEqual([nuevo]);
    }
  });

  it("un archivo que no figura en la base no tenía errores: su primer error ya no pasa", () => {
    const nuevo = error("workers/patrocinio/src/red.ts");
    expect(revisar([nuevo]).nuevos).toEqual([nuevo]);
  });

  it("la base son los ocho errores de antes de la llave, todos fuera de su carpeta", () => {
    expect(BASE).toHaveLength(7);
    for (const b of BASE) {
      expect(b.archivo.startsWith("workers/patrocinio/src/"), b.archivo).toBe(true);
      expect(b.archivo.includes("/llave/"), b.archivo).toBe(false);
      expect(b.codigo).toMatch(/^TS\d+$/);
      expect(b.texto.length).toBeGreaterThan(10);
    }
    expect(new Set(BASE.map((b) => b.archivo))).toEqual(
      new Set(["armar-pago.ts", "armar.ts", "cobros.ts", "index.ts", "rutas-altas.ts"].map((a) => `workers/patrocinio/src/${a}`)),
    );
  });

  it("los vigilados son los archivos del portero que cambia la rama, fuera de la carpeta de la llave", () => {
    expect([...VIGILADOS].sort()).toEqual(
      ["admin.ts", "altas.ts", "config.ts", "cupos.ts", "fichas-proveedor.ts", "index.ts", "pollar.ts", "rutas-altas.ts", "servicio.ts"].map(
        (a) => `workers/patrocinio/src/${a}`,
      ),
    );
    for (const archivo of VIGILADOS) expect(archivo.includes("/llave/"), archivo).toBe(false);
  });
});

describe("el script entero, con un tsc de mentira", () => {
  const script = join(dirname(fileURLToPath(import.meta.url)), "tipos-llave.mjs");
  let carpeta;
  let tscFalso;
  beforeAll(() => {
    carpeta = mkdtempSync(join(tmpdir(), "tsc-falso-"));
    tscFalso = join(carpeta, "tsc.mjs");
    // Imprime lo que le pasa la prueba, como lo imprime `tsc --pretty false`, y sale con 2 si hubo errores, como `tsc`.
    writeFileSync(tscFalso, 'const s = process.env.SALIDA_FALSA ?? "";\nprocess.stdout.write(s);\nprocess.exit(s ? 2 : 0);\n');
  });
  afterAll(() => rmSync(carpeta, { recursive: true, force: true }));

  const comoTsc = (e) => `${e.archivo}(${e.linea},3): error ${e.codigo}: ${e.texto}`;
  const correr = (errores, crudo) => {
    const r = spawnSync(process.execPath, [script], {
      encoding: "utf8",
      env: { ...process.env, TIPOS_LLAVE_TSC: tscFalso, SALIDA_FALSA: crudo ?? errores.map(comoTsc).join("\n") },
    });
    return { codigo: r.status, salida: `${r.stdout}${r.stderr}` };
  };

  it("si uno de los de antes ya no aparece, sale con 1 y dice que hay que recortar la base", () => {
    const r = correr(deAntes().slice(1));
    expect(r.codigo, r.salida).toBe(1);
    expect(r.salida).toContain(`Ya no aparece: ${BASE[0]?.archivo} ${BASE[0]?.codigo}`);
    expect(r.salida).toContain("Hay que recortar BASE en workers/patrocinio/tipos-llave.mjs: 1 de los errores de antes ya no aparecen.");
  });

  it("con los errores de antes y nada más, sale con 0", () => {
    const r = correr(deAntes(30));
    expect(r.codigo, r.salida).toBe(0);
    expect(r.salida).toContain("Errores de tipos en la llave del portero: 0.");
    expect(r.salida).toContain("(fuera de los de antes de la llave): 0.");
  });

  it("con un error nuevo en lugar de uno de antes, sale con 1 y lo nombra", () => {
    const errores = deAntes();
    errores[errores.length - 1] = error("workers/patrocinio/src/rutas-altas.ts", 77, "TS2322", "Type 'string' is not assignable to type 'number'.");
    const r = correr(errores);
    expect(r.codigo, r.salida).toBe(1);
    expect(r.salida).toContain("workers/patrocinio/src/rutas-altas.ts:77 TS2322 Type 'string' is not assignable to type 'number'.");
    expect(r.salida).toContain("(fuera de los de antes de la llave): 1.");
  });

  it("con un error en la carpeta de la llave, sale con 1 y lo nombra", () => {
    const r = correr([...deAntes(), error("workers/patrocinio/src/llave/personas.ts", 5)]);
    expect(r.codigo, r.salida).toBe(1);
    expect(r.salida).toContain("workers/patrocinio/src/llave/personas.ts:5 TS2345 algo");
    expect(r.salida).toContain("Errores de tipos en la llave del portero: 1.");
  });

  it("si tsc falla sin ningún error que se pueda leer, no pasa por cero", () => {
    const r = correr([], "algo que no es un error de tsc\n");
    expect(r.codigo).not.toBe(0);
    expect(r.salida).toContain("sin errores legibles");
  });

  it("un error sin archivo ni lugar no se pierde entre los de antes: sale con 1 y lo nombra", () => {
    for (const suelto of ["error TS6053: File 'workers/tipos-cf.d.ts' not found.", "error TS5058: The specified path does not exist: 'x'."]) {
      const r = correr([], `${deAntes().map(comoTsc).join("\n")}\n${suelto}\n`);
      expect(r.codigo, r.salida).toBe(1);
      expect(r.salida).toContain(`(sin archivo):0 ${suelto.slice("error ".length, "error TSxxxx".length)}`);
      expect(r.salida).toContain("(fuera de los de antes de la llave): 1.");
    }
  });
});
