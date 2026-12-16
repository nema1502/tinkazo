import { spawnSync } from "node:child_process";
import { existsSync, linkSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { Keypair } from "@stellar/stellar-sdk";
import { afterEach, describe, expect, it } from "vitest";
import { readdirSync } from "node:fs";
import { CLAVES_DE_LA_BASE, archivar, archivarDevVars, datosDeLaBase, devVarsDeLaBase, escribirAtomico, escribirBaseNueva, leerAnteriores, leerPrueba, planDeLaPreparacion, terminarBase, tieneLaBase } from "./archivo-de-prueba.mjs";

const AQUI = dirname(fileURLToPath(import.meta.url));
const PORTERO = join(AQUI, "..");
const carpetas = [];
afterEach(() => {
  while (carpetas.length) rmSync(carpetas.pop(), { recursive: true, force: true });
});
const temporal = () => {
  const c = mkdtempSync(join(tmpdir(), "prueba-json-"));
  carpetas.push(c);
  return { prueba: join(c, ".prueba.json"), anteriores: join(c, ".prueba.anteriores.json") };
};
const base = () => ({ patrocinadora: Keypair.random().publicKey(), fria: Keypair.random().secret(), worker: Keypair.random().secret(), pollarDePrueba: Keypair.random().secret(), adminToken: "a".repeat(48) });
const leerJson = (ruta) => JSON.parse(readFileSync(ruta, "utf8"));

describe("ninguna semilla fondeada se pierde al reescribir .prueba.json", () => {
  it("rehacer la base guarda antes todo lo que había, con la llave, y escribe solo la base", () => {
    const r = temporal();
    const viejo = { ...datosDeLaBase(base()), llave: { estado: "lista", desplegador: { cuenta: "GX", clave: Keypair.random().secret(), fria: Keypair.random().secret() }, referencia: { autenticador: { credenciales: [{ jwk: { d: "secreto" } }] } } } };
    writeFileSync(r.prueba, JSON.stringify(viejo));
    const nueva = base();
    escribirBaseNueva(r.prueba, r.anteriores, nueva, new Date("2026-12-09T00:00:00Z"));
    // Las semillas nuevas ya están anotadas, marcadas a medio crear hasta que la red confirme la cuenta.
    expect(leerJson(r.prueba)).toEqual({ ...datosDeLaBase(nueva), estadoBase: "creando" });
    expect(tieneLaBase(leerJson(r.prueba))).toBe(false);
    terminarBase(r.prueba);
    expect(leerJson(r.prueba)).toEqual(datosDeLaBase(nueva));
    expect(tieneLaBase(leerJson(r.prueba))).toBe(true);
    const anteriores = leerJson(r.anteriores);
    expect(anteriores).toHaveLength(1);
    expect(anteriores[0]).toEqual({ archivado: "2026-12-09T00:00:00.000Z", motivo: "se rehízo la base", datos: viejo });
  });

  it("el archivo de anteriores se lee antes de crear nada: si no se puede, lanza", () => {
    const r = temporal();
    expect(leerAnteriores(r.anteriores)).toEqual([]);
    writeFileSync(r.anteriores, "{ roto");
    expect(() => leerAnteriores(r.anteriores)).toThrow(/no se crea ni se reescribe nada/);
    writeFileSync(r.anteriores, '{"no": "es una lista"}');
    expect(() => leerAnteriores(r.anteriores)).toThrow(/no es una lista/);
  });

  it("cada escritura es atómica: no deja temporales, y el temporal tiene un nombre que no se versiona", () => {
    const r = temporal();
    escribirAtomico(r.prueba, '{"a": 1}');
    escribirAtomico(r.prueba, '{"a": 2}');
    expect(leerJson(r.prueba)).toEqual({ a: 2 });
    expect(readdirSync(dirname(r.prueba))).toEqual([".prueba.json"]);
    // Si el rename falla (el destino es una carpeta), el temporal se borra y no queda nada a medias.
    const carpeta = join(dirname(r.prueba), "destino-carpeta");
    rmSync(carpeta, { recursive: true, force: true });
    writeFileSync(join(dirname(r.prueba), "x"), "");
    expect(() => escribirAtomico(dirname(r.prueba), "{}")).toThrow();
    expect(readdirSync(dirname(r.prueba)).filter((f) => f.startsWith(".prueba.tmp-"))).toEqual([]);
    const g = spawnSync("git", ["check-ignore", "-q", join("workers", "patrocinio", ".prueba.tmp-pruebajson-123-abcd.json")], { cwd: join(PORTERO, "..", "..") });
    expect(g.status).toBe(0);
  });

  it("reemplaza el archivo entero de una vez: uno nuevo que ocupa el nombre, nunca lo reescribe encima", () => {
    const r = temporal();
    writeFileSync(r.prueba, '{"a": 1}');
    // Un enlace duro al archivo de antes: con el rename, el nombre pasa a un archivo nuevo y el de antes sigue entero.
    // Escribir encima habría cambiado los dos (y un corte a mitad de camino habría dejado el archivo a medias).
    const enlace = join(dirname(r.prueba), "enlace-al-de-antes");
    linkSync(r.prueba, enlace);
    escribirAtomico(r.prueba, '{"a": 2}');
    expect(leerJson(r.prueba)).toEqual({ a: 2 });
    expect(readFileSync(enlace, "utf8")).toBe('{"a": 1}');
  });

  it("cada vez que se rehace algo se agrega al final, sin pisar lo anterior", () => {
    const r = temporal();
    writeFileSync(r.prueba, JSON.stringify({ n: 1 }));
    archivar(r.prueba, r.anteriores, "uno");
    writeFileSync(r.prueba, JSON.stringify({ n: 2 }));
    archivar(r.prueba, r.anteriores, "dos");
    expect(leerJson(r.anteriores).map((x) => [x.motivo, x.datos.n])).toEqual([
      ["uno", 1],
      ["dos", 2],
    ]);
  });

  it("si el archivo de anteriores no se puede leer, no reescribe nada", () => {
    const r = temporal();
    const viejo = { ...datosDeLaBase(base()), llave: { estado: "lista" } };
    writeFileSync(r.prueba, JSON.stringify(viejo));
    writeFileSync(r.anteriores, "{ esto no es json");
    expect(() => escribirBaseNueva(r.prueba, r.anteriores, base())).toThrow(/no se puede leer/);
    expect(leerJson(r.prueba)).toEqual(viejo);
    expect(readFileSync(r.anteriores, "utf8")).toBe("{ esto no es json");
  });

  it("un .prueba.json que no se puede leer se guarda tal cual antes de reescribirlo", () => {
    const r = temporal();
    writeFileSync(r.prueba, '{"worker": "S…roto');
    escribirBaseNueva(r.prueba, r.anteriores, base());
    expect(leerJson(r.anteriores)[0].datos).toEqual({ ilegible: '{"worker": "S…roto' });
  });

  it("sin .prueba.json no hay nada que guardar", () => {
    const r = temporal();
    expect(archivar(r.prueba, r.anteriores, "nada")).toBe(false);
    expect(existsSync(r.anteriores)).toBe(false);
    expect(leerPrueba(r.prueba)).toBeNull();
  });

  it("el archivo de anteriores no se versiona", () => {
    const g = spawnSync("git", ["check-ignore", "-q", join("workers", "patrocinio", ".prueba.anteriores.json")], { cwd: join(PORTERO, "..", "..") });
    expect(g.status).toBe(0);
  });
});

describe(".dev.vars no se pisa sin guardarlo antes", () => {
  it("su texto va al final de .prueba.anteriores.json, una vez por contenido, sin tocar lo que había", () => {
    const r = temporal();
    const dev = join(dirname(r.prueba), ".dev.vars");
    writeFileSync(r.prueba, JSON.stringify({ n: 1 }));
    archivar(r.prueba, r.anteriores, "antes");
    expect(archivarDevVars(dev, r.anteriores, "nada")).toBe(false);
    writeFileSync(dev, "CLAVE_PATROCINADOR=S123\nOTRA=retocada-a-mano\n");
    expect(archivarDevVars(dev, r.anteriores, ".dev.vars no coincidía con .prueba.json", new Date("2026-12-09T00:00:00Z"))).toBe(true);
    // El mismo texto otra vez no se repite (rehacer la base y después reescribirlo es un solo guardado).
    expect(archivarDevVars(dev, r.anteriores, "se rehízo la base")).toBe(false);
    writeFileSync(dev, "CLAVE_PATROCINADOR=S456\n");
    expect(archivarDevVars(dev, r.anteriores, "se rehízo la base")).toBe(true);
    expect(leerJson(r.anteriores)).toEqual([
      expect.objectContaining({ motivo: "antes", datos: { n: 1 } }),
      { archivado: "2026-12-09T00:00:00.000Z", motivo: ".dev.vars no coincidía con .prueba.json", devVars: "CLAVE_PATROCINADOR=S123\nOTRA=retocada-a-mano\n" },
      expect.objectContaining({ motivo: "se rehízo la base", devVars: "CLAVE_PATROCINADOR=S456\n" }),
    ]);
  });

  it("con el archivo de anteriores ilegible, lanza sin escribir", () => {
    const r = temporal();
    const dev = join(dirname(r.prueba), ".dev.vars");
    writeFileSync(dev, "A=b\n");
    writeFileSync(r.anteriores, "{ roto");
    expect(() => archivarDevVars(dev, r.anteriores, "x")).toThrow(/no se puede leer/);
    expect(readFileSync(r.anteriores, "utf8")).toBe("{ roto");
  });
});

describe("qué hace la preparación con lo que encuentra, igual con --llave que sin ella", () => {
  const entera = { ...datosDeLaBase(base()) };
  const aMedias = { ...datosDeLaBase(base()), estadoBase: "creando" };
  const ilegible = { ilegible: "{ roto" };

  it.each([false, true])("con --llave en %s: un .prueba.json ilegible no crea nada sin --rehacer, haya o no .dev.vars", (conLlave) => {
    for (const hayDevVars of [false, true]) {
      const p = planDeLaPreparacion({ actual: ilegible, hayDevVars, conLlave });
      expect(p.detener, `${hayDevVars}`).toMatch(/\.prueba\.json no se puede leer: no se crea nada sin --rehacer/);
    }
    expect(planDeLaPreparacion({ actual: ilegible, hayDevVars: true, rehacer: true, conLlave })).toEqual({ detener: null, base: true, asegurar: false, llave: conLlave });
  });

  it.each([false, true])("con --llave en %s: un .dev.vars sin su .prueba.json se detiene sin --rehacer", (conLlave) => {
    expect(planDeLaPreparacion({ actual: null, hayDevVars: true, conLlave }).detener).toMatch(/\.dev\.vars ya existe sin su \.prueba\.json: no se rehace sin --rehacer/);
    expect(planDeLaPreparacion({ actual: null, hayDevVars: true, rehacer: true, conLlave })).toEqual({ detener: null, base: true, asegurar: false, llave: conLlave });
  });

  it("sin nada, se hace la base; con una base a medio crear, se rehace; con una entera, solo se asegura .dev.vars", () => {
    for (const conLlave of [false, true]) {
      expect(planDeLaPreparacion({ actual: null, hayDevVars: false, conLlave })).toEqual({ detener: null, base: true, asegurar: false, llave: conLlave });
      expect(planDeLaPreparacion({ actual: aMedias, hayDevVars: true, conLlave })).toEqual({ detener: null, base: true, asegurar: false, llave: conLlave });
      expect(planDeLaPreparacion({ actual: entera, hayDevVars: true, conLlave })).toEqual({ detener: null, base: false, asegurar: true, llave: conLlave });
      expect(planDeLaPreparacion({ actual: entera, hayDevVars: true, rehacer: true, conLlave })).toEqual({ detener: null, base: true, asegurar: false, llave: conLlave });
    }
  });
});

describe("las semillas van primero, siempre", () => {
  const sinComentarios = (t) => t.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[\s;])\/\/.*$/gm, "$1");
  const preparar = sinComentarios(readFileSync(join(PORTERO, "preparar-testnet.mjs"), "utf8"));
  const cuentas = sinComentarios(readFileSync(join(AQUI, "testnet-llave.mjs"), "utf8"));
  const tramo = (texto, desde, hasta) => texto.slice(texto.indexOf(desde), texto.indexOf(hasta, texto.indexOf(desde)));

  it("la base: .prueba.json antes del grifo, la marca se saca con la cuenta confirmada y .dev.vars al final", () => {
    const base = tramo(preparar, "async function prepararBase", "async function prepararLlave");
    const orden = ["escribirBaseNueva(", "conGrifo(", "enviarYEsperar(", "terminarBase(", "asegurarDevVars("].map((x) => base.indexOf(x));
    expect(orden.every((i) => i > 0)).toBe(true);
    expect([...orden].sort((a, b) => a - b)).toEqual(orden);
    expect(base).not.toMatch(/writeFileSync\(dev/);
  });

  it("el archivo de anteriores se lee antes de crear nada", () => {
    const programa = preparar.slice(preparar.lastIndexOf("leerAnteriores(anteriores)"));
    expect(programa.indexOf("leerAnteriores(anteriores)")).toBe(0);
    expect(programa).toMatch(/prepararBase\(\)/);
    expect(programa).toMatch(/prepararLlave\(\)/);
  });

  it("la decisión es la de planDeLaPreparacion, en los dos modos, y se detiene sin crear nada", () => {
    const programa = preparar.slice(preparar.lastIndexOf("leerAnteriores(anteriores)"));
    const orden = ["planDeLaPreparacion(", "if (plan.detener)", "process.exitCode = 1", "if (plan.base) await prepararBase()", "if (plan.llave) await prepararLlave()"].map((x) => programa.indexOf(x));
    expect(orden.every((i) => i > 0)).toBe(true);
    expect([...orden].sort((a, b) => a - b)).toEqual(orden);
    // Ninguna otra rama decide por su cuenta.
    expect(programa).not.toMatch(/tieneLaBase\(|existsSync\(dev\)\s*&&/);
  });

  it(".dev.vars se guarda antes de reescribirlo: al rehacer la base, antes de las semillas nuevas, y cuando no coincide", () => {
    const base = tramo(preparar, "async function prepararBase", "async function prepararLlave");
    expect(base.indexOf("archivarDevVars(dev, anteriores")).toBeGreaterThan(0);
    expect(base.indexOf("archivarDevVars(dev, anteriores")).toBeLessThan(base.indexOf("escribirBaseNueva("));
    const asegurar = tramo(preparar, "function asegurarDevVars", "async function prepararBase");
    expect(asegurar.indexOf("archivarDevVars(dev, anteriores")).toBeGreaterThan(0);
    expect(asegurar.indexOf("archivarDevVars(dev, anteriores")).toBeLessThan(asegurar.indexOf("escribirAtomico(dev"));
  });

  /**
   * Lo que está mal en el manejo del resumen privado de un texto de la preparación: un uso de `privado` fuera de los permitidos
   * (leer la opción, revisar la ruta, escribir con escribirResumenPrivado y nombrarla) o cualquier escritura de archivos por su
   * cuenta (todo pasa por sus ayudantes: escritura atómica y 0600).
   */
  const problemasDelResumen = (texto) => {
    const permitidos = [
      'let privado = args.includes("--privado") ? args[args.indexOf("--privado") + 1] : null;',
      "if (privado !== null) {",
      'privado = revisarRutaPrivada(privado ?? "");',
      "if (privado) {",
      "escribirResumenPrivado(privado, md);",
      'console.log("resumen guardado en", privado);',
      'console.log("no se pudo guardar el resumen privado:", tapar(String(e?.message ?? e)));',
    ];
    const usos = [...texto.matchAll(/[^\n]*\bprivado\b[^\n]*/g)].map((m) => m[0].trim());
    const problemas = usos.filter((u) => !permitidos.includes(u)).map((u) => `uso de privado: ${u}`);
    if (!usos.includes("escribirResumenPrivado(privado, md);")) problemas.push("no escribe el resumen con escribirResumenPrivado");
    // Cualquier mención de una función de escritura, no solo una llamada: un alias, una desestructuración o un import con `as`
    // también la dejarían escribir por su cuenta.
    for (const m of texto.matchAll(/\b(writeFileSync|writeFile|appendFileSync|appendFile|createWriteStream|renameSync|rename|copyFileSync|copyFile|cpSync|openSync|writeSync|truncateSync|symlinkSync|linkSync|mkdirSync)\b/g)) problemas.push(`escribe por su cuenta: ${m[1]}`);
    if (/fs\/promises|\.promises\b/.test(texto)) problemas.push("usa las promesas de fs");
    return problemas;
  };

  it("el resumen privado se escribe solo con escribirResumenPrivado (0600, probado en ruta-de-estado.test.mjs), nunca a mano", () => {
    // El camino de éxito necesita la red de prueba entera: lo que se fija acá es que no haya otra forma de escribirlo.
    expect(problemasDelResumen(preparar)).toEqual([]);
  });

  it("esa revisión encuentra una escritura a mano aunque esté disfrazada", () => {
    for (const disfraz of [
      "fs.writeFileSync(path.resolve(privado), md);",
      'fs.writeFileSync(path.join(path.dirname(otro), "t.md"), md);',
      "const destino = privado;",
      "escribirAtomico(privado, md);",
      "await fs.promises.writeFile(x, md);",
      'import { writeFile } from "node:fs/promises";',
      // Un alias, una desestructuración y un import con as: nombran la función sin llamarla.
      "const w = fs.writeFileSync;",
      "const { writeFileSync: escribirAca } = fs;",
      'import { writeFileSync as wf } from "node:fs";',
    ]) {
      expect(problemasDelResumen(`${preparar}\n${disfraz}\n`).length, disfraz).toBeGreaterThan(0);
    }
    // Y sin la escritura con escribirResumenPrivado, también.
    expect(problemasDelResumen(preparar.replace("escribirResumenPrivado(privado, md);", "void md;"))).toContain("no escribe el resumen con escribirResumenPrivado");
  });

  it("todo lo que sale de la preparación pasa por la política de la red de prueba, instalada antes de cualquier pedido", () => {
    const instala = preparar.indexOf("instalarFetchDePrueba();");
    expect(instala).toBeGreaterThan(0);
    for (const x of ["async function prepararBase", "leerAnteriores(anteriores)"]) expect(preparar.indexOf(x), x).toBeGreaterThan(instala);
    // Ningún fetch suelto ni el grifo de testnet.mjs, que siguen redirecciones y no tienen tope.
    expect(preparar).not.toMatch(/[^.\w]fetch\(/);
    expect(preparar).not.toMatch(/import \{[^}]*conGrifo[^}]*\} from "\.\/testnet\.mjs"/);
  });

  it("la escritura atómica: el temporal en la misma carpeta, escrito y con fsync antes del rename", () => {
    const f = tramo(sinComentarios(readFileSync(join(AQUI, "archivo-de-prueba.mjs"), "utf8")), "export function escribirAtomico", "export function leerPrueba");
    const orden = ["join(dirname(ruta), ", "writeSync(fd, texto)", "fsyncSync(fd)", "renameSync(temporal, ruta)"].map((x) => f.indexOf(x));
    expect(orden.every((i) => i > 0)).toBe(true);
    expect([...orden].sort((a, b) => a - b)).toEqual(orden);
  });

  it("la cuenta de paso anota su semilla antes de pedirle fondos al grifo, y se quita cuando la red la cerró", () => {
    const crear = tramo(cuentas, "export async function crearCuentasDeLaLlave", "export async function sumarFrioAlDesplegador");
    const orden = ["paso: { cuenta: paso.publicKey(), clave: paso.secret() }", "guardar(llave);", "conGrifo(paso.publicKey())", "enviarYEsperar(tx)", "delete llave.paso;"].map((x) => crear.indexOf(x));
    expect(orden.every((i) => i > 0)).toBe(true);
    expect([...orden].sort((a, b) => a - b)).toEqual(orden);
  });
});

describe("lo que escribe la base", () => {
  it("trae exactamente las claves que lee probar.mjs, más el aviso", () => {
    const leidas = [...new Set([...readFileSync(join(PORTERO, "probar.mjs"), "utf8").matchAll(/\bllaves\.(\w+)/g)].map((m) => m[1]))].sort();
    expect(leidas).toEqual([...CLAVES_DE_LA_BASE].sort());
    expect(Object.keys(datosDeLaBase(base())).sort()).toEqual(["aviso", ...CLAVES_DE_LA_BASE].sort());
    expect(tieneLaBase(datosDeLaBase(base()))).toBe(true);
    expect(tieneLaBase({ ...datosDeLaBase(base()), worker: "" })).toBe(false);
    expect(tieneLaBase(null)).toBe(false);
  });

  it("el .dev.vars es el de siempre, y se puede volver a armar desde .prueba.json", () => {
    const b = base();
    const fondos = Keypair.fromSecret(b.pollarDePrueba).publicKey();
    expect(devVarsDeLaBase(b, fondos).split("\n")).toEqual([
      "# SOLO TESTNET. Lo lee `wrangler dev`. No se versiona (está en .gitignore). Nunca usar estas llaves en otra red.",
      `CLAVE_PATROCINADOR=${b.worker}`,
      `CUENTA_PATROCINADORA=${b.patrocinadora}`,
      `ADMIN_TOKEN=${b.adminToken}`,
      `PATROCINADORES_APP=GAYWGZ4P5NHJU2UL7TGWSP6ZF5BYEBZ4WP7TZDBDZ3FXUN5DHGAMDGKU,${fondos}`,
      "",
    ]);
  });
});
