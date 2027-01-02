import { existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { StrKey } from "@stellar/stellar-sdk/base";
import { describe, expect, it } from "vitest";
import { PUERTA_DE_LA_LLAVE, esCuentaG, esDeLaLlaveFueraDeLaCarpeta, esDelModuloDeLaLlave, esModuloDeLaLlave, esPuertaDeLaLlave, llaveEnElArmado, problemasDeLaLlave } from "./en-el-build";
import { FILA_PRINCIPAL } from "./fila-principal";

/**
 * El módulo de la llave del sitio se mira como texto: el kit no entra por esta carpeta, solo la herramienta la alcanza, la
 * puerta es chica y no trae el SDK ni ninguna red, y cada parte del módulo toma la fila de su armado sin traer la otra.
 */

const raiz = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const carpeta = join(raiz, "src", "llave");
const rel = (ruta: string): string => relative(raiz, ruta).split(sep).join("/");
const leer = (ruta: string): string => readFileSync(ruta, "utf8");
/** El código sin comentarios (los de bloque y los de línea): lo que dicen los comentarios no cuenta como import. */
const sinComentarios = (codigo: string): string => codigo.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|\s)\/\/.*$/gm, "$1");
/** Solo los imports estáticos que llegan al armado. */
const estaticos = (codigo: string): string[] => [...sinComentarios(codigo).matchAll(/^\s*(?:import|export)\s+(?!type\b)(?:[^"';]*?\sfrom\s*)?["']([^"']+)["']/gm)].map((m) => m[1] ?? "");

function archivosTs(dir: string): string[] {
  const salida: string[] = [];
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const ruta = join(dir, e.name);
    if (e.isDirectory()) salida.push(...archivosTs(ruta));
    else if (e.name.endsWith(".ts")) salida.push(ruta);
  }
  return salida;
}

const deLaCarpeta = archivosTs(carpeta);
const sinPruebas = deLaCarpeta.filter((f) => !f.endsWith(".test.ts"));
/** Los imports de un archivo (estáticos, de tipo y `import()`), con su texto. */
const importsDe = (codigo: string): string[] => [
  ...[...sinComentarios(codigo).matchAll(/^\s*(?:import|export)\s+(?:type\s+)?(?:[^"';]*?\sfrom\s*)?["']([^"']+)["']/gm)].map((m) => m[1] ?? ""),
  ...[...sinComentarios(codigo).matchAll(/\bimport\s*\(\s*["']([^"']+)["']\s*\)/g)].map((m) => m[1] ?? ""),
];
/** Solo los imports que llegan al armado: sin los de tipo (ni `typeof import(...)`). */
const importsDeCodigo = (codigo: string): string[] => [
  ...estaticos(codigo),
  ...[...sinComentarios(codigo).matchAll(/(?<!typeof\s+)\bimport\s*\(\s*["']([^"']+)["']\s*\)/g)].map((m) => m[1] ?? ""),
];

/** Resuelve un import relativo a un archivo del proyecto. */
const resolver = (desde: string, spec: string): string | null => {
  if (!spec.startsWith(".")) return null;
  const base = resolve(dirname(desde), spec);
  for (const f of [base, `${base}.ts`, join(base, "index.ts")]) if (existsSync(f) && f.endsWith(".ts")) return f;
  return null;
};
/** Lo que alcanzan unos archivos, por imports estáticos y por `import()`. */
const alcanzados = (entradas: string[], losDe: (codigo: string) => string[] = importsDeCodigo): Set<string> => {
  const vistos = new Set<string>();
  const pendientes = [...entradas];
  while (pendientes.length) {
    const f = pendientes.pop() as string;
    if (vistos.has(f)) continue;
    vistos.add(f);
    for (const i of losDe(leer(f))) {
      const r = resolver(f, i);
      if (r) pendientes.push(r);
    }
  }
  return vistos;
};

describe("el kit no entra por el módulo de la llave", () => {
  it("ningún archivo de src/llave importa el kit, sus bindings, la librería de passkeys ni Buffer", () => {
    const prohibidos = /^(?:smart-account-kit|smart-account-kit-bindings|@simplewebauthn\/|buffer$)|node_modules\/smart-account-kit|smart-account-kit\/dist/;
    const malos = sinPruebas.flatMap((f) => importsDe(leer(f)).filter((i) => prohibidos.test(i)).map((i) => `${rel(f)}: ${i}`));
    expect(malos).toEqual([]);
  });

  it("la guarda se cae si alguien lo importa", () => {
    const prohibidos = /^(?:smart-account-kit|smart-account-kit-bindings|@simplewebauthn\/|buffer$)|node_modules\/smart-account-kit|smart-account-kit\/dist/;
    for (const codigo of ['import { SmartAccountKit } from "smart-account-kit";', 'export * from "smart-account-kit-bindings";', 'const k = await import("smart-account-kit");', 'import "buffer";', 'import { startAuthentication } from "@simplewebauthn/browser";']) {
      expect(importsDe(codigo).some((i) => prohibidos.test(i)), codigo).toBe(true);
    }
  });
});

describe("solo la herramienta alcanza la llave", () => {
  const paginas = [...readdirSync(raiz).filter((f) => f.endsWith(".html")).map((f) => join(raiz, f)), join(raiz, "prueba", "llave", "index.html")];
  const entradasDe = (html: string): string[] => [...leer(html).matchAll(/<script[^>]*\bsrc="\/(src\/[^"]+\.ts)"/g)].map((m) => join(raiz, m[1] as string));

  it("ninguna página que no sea index.html alcanza src/llave, ni con import()", () => {
    expect(paginas.length).toBeGreaterThan(10);
    const malas: string[] = [];
    for (const html of paginas) {
      if (rel(html) === "index.html") continue;
      // El celular de quien sigue el sorteo corre el mismo show que la herramienta, así que por un import() llega a todo, como
      // cuando esa vista vivía en index.html. Se cuida que no lo baje al abrir (`esElCelularQueMira`, vite.config.ts).
      for (const f of alcanzados(entradasDe(html), rel(html) === "vivo.html" ? estaticos : undefined)) if (f.startsWith(carpeta + sep)) malas.push(`${rel(html)} alcanza ${rel(f)}`);
    }
    expect(malas).toEqual([]);
  });

  it("el celular de quien sigue el sorteo, ya abierto, trae solo estos archivos sueltos de la llave y del ingreso, nunca su módulo", () => {
    // Lo que baja al abrir la noche: la vista, el show con su pantalla y la espera. Los trae el código del sorteo, que comparte con la
    // herramienta, y ninguno abre una sesión ni una llave al cargarse. Uno más acá es algo más que baja con datos: se mira antes.
    const src = join(raiz, "src"), noche = join(src, "juntos", "mundo", "noche.ts");
    expect(leer(join(src, "vivo.ts"))).toContain('import("./juntos/mundo/noche")');
    expect(leer(join(src, "juntos", "celular.ts"))).toContain('import("../ui/draw")');
    const trae = alcanzados([noche, join(src, "ui", "draw.ts"), join(src, "ui", "show", "show.ts")], estaticos);
    expect([...trae].map(rel).filter((f) => /^src\/(?:llave|ingreso)\//.test(f)).sort()).toEqual([
      ...["bandera", "las-de-antes", "momento", "por-el-proveedor", "sesion-propia", "tecla", "textos"].map((f) => `src/ingreso/${f}.ts`),
      ...["bandera", "dueno", "espera", "rp", "sin-resolver"].map((f) => `src/llave/${f}.ts`),
    ]);
    for (const f of ["modulo.ts", "modulo-principal.ts", "modulo-de-prueba.ts", "ingreso.ts"]) expect(trae.has(join(carpeta, f)), f).toBe(false);
  });

  it("la herramienta sí la alcanza, y el módulo solo por el import() de carga.ts", () => {
    const deLaHerramienta = alcanzados(entradasDe(join(raiz, "index.html")));
    expect(deLaHerramienta.has(join(carpeta, "carga.ts"))).toBe(true);
    expect(deLaHerramienta.has(join(carpeta, "modulo.ts"))).toBe(true);
    // Los import() de la carpeta son los de carga.ts, cada uno detrás del literal de la bandera de su red, y apagada no queda
    // ninguno. Y uno más, adentro del módulo: el botón de Google de las campañas en ingreso.ts, que se baja aparte como lo baja
    // la página de participar (así su trozo no cambia con la llave prendida). Viaja en el trozo del módulo, pero en el camino
    // del sello no se baja ni se ejecuta (lo prueba el describe de abajo).
    const conImport = sinPruebas.filter((f) => /\bimport\s*\(/.test(sinComentarios(leer(f)).replace(/typeof import\(/g, "")));
    expect(conImport.map(rel)).toEqual(["src/llave/carga.ts", "src/llave/ingreso.ts"]);
    const deIngreso = sinComentarios(leer(join(carpeta, "ingreso.ts")));
    expect([...deIngreso.matchAll(/(?<!typeof\s+)\bimport\s*\(\s*"([^"]+)"/g)].map((m) => m[1])).toEqual(["../campana/google"]);
    const carga = sinComentarios(leer(join(carpeta, "carga.ts")));
    expect(carga).toMatch(/if \(import\.meta\.env\.VITE_LLAVE === "1"\) return import\("\.\/modulo-principal"\);\s*if \(import\.meta\.env\.VITE_LLAVE === "prueba"\) return import\("\.\/modulo-de-prueba"\);\s*return null;/);
    expect([...carga.matchAll(/(?<!typeof\s+)\bimport\s*\(\s*"([^"]+)"/g)].map((m) => m[1])).toEqual(["./modulo-principal", "./modulo-de-prueba"]);
  });

  /** Comprar un pack con el QR pide la misma huella para pagar: usa estas piezas sueltas. Bajan con la ventana de comprar (`src/packs/`, #486). */
  const DE_LA_COMPRA = ["src/packs/huella.ts src/llave/ceremonia.ts", "src/packs/huella.ts src/llave/contrato-portero.ts", "src/packs/huella.ts src/llave/firma.ts", "src/packs/huella-de-prueba.ts src/llave/contrato-portero.ts", "src/packs/quien.ts src/llave/estado.ts"];
  it("de afuera de la carpeta solo se importa la puerta, nunca el módulo", () => {
    const delSitio = archivosTs(join(raiz, "src")).filter((f) => !f.startsWith(carpeta + sep) && !f.endsWith(".test.ts"));
    const malos: string[] = [];
    for (const f of delSitio) {
      for (const i of importsDeCodigo(leer(f))) {
        const r = resolver(f, i);
        if (r && r.startsWith(carpeta + sep) && !PUERTA_DE_LA_LLAVE.some((p) => r.endsWith(`${sep}${p}`)) && !DE_LA_COMPRA.includes(`${rel(f)} ${rel(r)}`)) malos.push(`${rel(f)}: ${i}`);
      }
    }
    expect(malos).toEqual([]);
    // Esas piezas no traen el módulo ni el código de la cuenta de sellar: solo piden la huella y escriben lo que firmó.
    for (const x of DE_LA_COMPRA) for (const f of alcanzados([join(raiz, x.split(" ")[1] as string)], estaticos)) expect(importsDeCodigo(leer(f)).filter((i) => /smart-account|\/modulo/.test(i)), rel(f)).toEqual([]);
    // Y la herramienta entra por la puerta.
    expect(leer(join(raiz, "src", "main.ts"))).toContain('import { precargarLlave } from "./llave/carga";');
  });
});

describe("el botón de Google de las campañas se usa importado", () => {
  it("de src/campana, el módulo importa solo google.ts, y solo desde ingreso.ts", () => {
    const deCampana = sinPruebas.flatMap((f) =>
      importsDe(leer(f))
        .filter((i) => /(^|\/)campana\//.test(i))
        .map((i) => `${rel(f)}: ${i}`),
    );
    expect([...new Set(deCampana)]).toEqual(["src/llave/ingreso.ts: ../campana/google"]);
    // Y no lo trae fijo: lo baja con import() o lo nombra solo como tipo.
    expect(estaticos(leer(join(carpeta, "ingreso.ts"))).filter((i) => /campana\//.test(i))).toEqual([]);
  });

  it("en el camino del sello google.ts no se baja ni se ejecuta: el sello no alcanza el ingreso, y solo P0a lo monta", () => {
    // Lo que alcanzan el toque y la revisión previa del sello, por imports fijos y por import().
    const delSello = alcanzados([join(carpeta, "desbloqueo.ts"), join(carpeta, "revision.ts")]);
    expect(delSello.has(join(carpeta, "desbloqueo.ts"))).toBe(true);
    const ajenos = ["ingreso.ts", "p0a.ts", "sesion.ts", "textos.ts"].map((f) => join(carpeta, f));
    for (const f of [...ajenos, join(raiz, "src", "campana", "google.ts")]) expect(delSello.has(f), rel(f)).toBe(false);
    // google.ts lo baja solo bajarElBotonDeLasCampanas, que nombra solo montarIngreso (en ingreso.ts), que llama solo P0a.
    const sinDefinir = (f: string, nombre: string): string => sinComentarios(leer(f)).replace(new RegExp(String.raw`function\s+${nombre}\s*\(`, "g"), "");
    const nombran = (nombre: string): string[] => sinPruebas.filter((f) => new RegExp(String.raw`\b${nombre}\b`).test(sinDefinir(f, nombre))).map(rel);
    const llaman = (nombre: string): string[] => sinPruebas.filter((f) => new RegExp(String.raw`\b${nombre}\s*\(`).test(sinDefinir(f, nombre))).map(rel);
    expect(nombran("bajarElBotonDeLasCampanas")).toEqual(["src/llave/ingreso.ts"]);
    expect(llaman("montarIngreso")).toEqual(["src/llave/p0a.ts"]);
  });

  it("ningún archivo de src/campana importa algo de src/llave: la página de participar no cambia", () => {
    const campana = archivosTs(join(raiz, "src", "campana")).filter((f) => !f.endsWith(".test.ts"));
    const malos = campana.flatMap((f) => importsDe(leer(f)).filter((i) => /(^|\/)llave\//.test(i) && resolver2(f, i).startsWith(carpeta)).map((i) => `${rel(f)}: ${i}`));
    expect(malos).toEqual([]);
  });
});

describe("la puerta es chica: sin el SDK, sin el código de la cuenta y sin ninguna red", () => {
  const puerta = PUERTA_DE_LA_LLAVE.map((f) => join(carpeta, f));

  it("cada archivo de la puerta existe e importa solo la puerta o lo chico del sitio", () => {
    for (const f of puerta) {
      expect(existsSync(f), rel(f)).toBe(true);
      for (const i of estaticos(leer(f))) {
        // `../ui/salir-de-la-llave`: el olvido de la sesión al cerrar la del sitio, chico y sin importar nada (18-dic).
        // `../ingreso/las-de-antes`: lo de antes de cada persona del ingreso propio, que `esDe` pregunta detrás de su bandera, chico y
        // sin importar nada (#557).
        const permitido = (i.startsWith("./") && PUERTA_DE_LA_LLAVE.includes(`${i.slice(2)}.ts`)) || i === "../navegador" || i === "../ui/salir-de-la-llave" || i === "../ingreso/las-de-antes";
        expect(permitido, `${rel(f)}: ${i}`).toBe(true);
      }
    }
  });

  it("lo de antes del ingreso propio, que la puerta admite, no importa nada: si importara algo, eso entraría por la puerta", () => {
    expect(importsDe(leer(join(raiz, "src", "ingreso", "las-de-antes.ts")))).toEqual([]);
  });

  it("no trae el código de la cuenta ni ningún verificador", () => {
    for (const f of puerta) {
      const t = leer(f);
      for (const nada of ["c514d35ea67e", "CC7EKIHQ", "CB7HENHJ", "stellar-sdk"]) expect(t, `${rel(f)}: ${nada}`).not.toContain(nada);
    }
  });
});

describe("cada parte del módulo toma la fila de su armado", () => {
  it("cada fila la importa solo el punto de entrada de su red (y redes.ts), y ningún archivo del módulo importa redes.ts", () => {
    const malos: string[] = [];
    const quienes: Record<string, string[]> = {
      "./fila-principal": ["src/llave/modulo-principal.ts", "src/llave/redes.ts"],
      "./fila-de-prueba": ["src/llave/modulo-de-prueba.ts", "src/llave/redes.ts"],
      "./modulo-principal": ["src/llave/carga.ts"],
      "./modulo-de-prueba": ["src/llave/carga.ts"],
      "./redes": [],
    };
    // La ayuda de las pruebas no es del módulo (la importan solo las pruebas: lo mira la prueba de abajo).
    for (const f of sinPruebas.filter((x) => !x.endsWith(`${sep}ayuda-de-pruebas.ts`))) {
      const nombre = rel(f);
      for (const i of importsDeCodigo(leer(f))) {
        const permitidos = quienes[i];
        if (permitidos && !permitidos.includes(nombre)) malos.push(`${nombre}: ${i}`);
      }
    }
    expect(malos).toEqual([]);
  });

  it("el grafo de cada red no alcanza la fila de la otra: ni su código ni su fuente viajan en ese armado", () => {
    const principal = alcanzados([join(carpeta, "modulo-principal.ts")]);
    const deLaPrueba = alcanzados([join(carpeta, "modulo-de-prueba.ts")]);
    expect(principal.has(join(carpeta, "fila-principal.ts"))).toBe(true);
    expect(principal.has(join(carpeta, "fila-de-prueba.ts"))).toBe(false);
    expect(deLaPrueba.has(join(carpeta, "fila-de-prueba.ts"))).toBe(true);
    expect(deLaPrueba.has(join(carpeta, "fila-principal.ts"))).toBe(false);
    for (const f of [...principal, ...deLaPrueba]) expect(rel(f), "el módulo no trae redes.ts").not.toBe("src/llave/redes.ts");
  });

  it("fallaria sigue exigiendo codigoContrato, y el contrato dice que el portero lo manda siempre", () => {
    const contrato = sinComentarios(leer(join(carpeta, "contrato-portero.ts")));
    expect(contrato).toMatch(/case "fallaria":\s*return solo\(\["codigoContrato"\]\) \?\? \(esEntero\(o\.codigoContrato, 0, 9999\) \? null : "codigoContrato"\);/);
    expect(leer(join(carpeta, "contrato-portero.ts"))).toContain("El portero (paquete D) lo tiene que mandar SIEMPRE con codigoContrato");
  });

  it("la ayuda de las pruebas la importan solo las pruebas, y en-el-build.ts no importa nada", () => {
    const conAyuda = archivosTs(join(raiz, "src")).filter((f) => !f.endsWith(".test.ts") && importsDe(leer(f)).some((i) => /ayuda-de-pruebas$/.test(i) && resolver2(f, i).startsWith(carpeta)));
    expect(conAyuda.map(rel)).toEqual([]);
    expect(importsDe(leer(join(carpeta, "en-el-build.ts")))).toEqual([]);
    // El armado lee las reglas y, para frenar el hueco y comparar la variable, la fila de la red principal (que no importa más
    // que sus constantes).
    const config = leer(join(raiz, "vite.config.ts"));
    expect([...config.matchAll(/from\s*"\.\/src\/llave\/([^"]+)"/g)].map((m) => m[1])).toEqual(["en-el-build", "fila-principal"]);
    expect(importsDe(leer(join(carpeta, "fila-principal.ts")))).toEqual(["../stellar/deployments.json", "./red-base"]);
    expect(importsDe(leer(join(carpeta, "red-base.ts")))).toEqual([]);
    expect(config).toMatch(/plugins:\s*\[\s*pruebaDeLlave\(\),\s*llaveDelSitio\(\),/);
  });

  it("los archivos de la carpeta no dejan rutas de una máquina ni nombres de trabajo privados", () => {
    const palabras = ["Tinkazo" + "_Privado", "bita" + "cora", "." + "cla" + "ude", "worktree" + " de", "llave" + "-e/"];
    for (const f of deLaCarpeta.filter((x) => !x.endsWith("aislamiento.test.ts"))) {
      const t = leer(f);
      expect(t, rel(f)).not.toMatch(/C:[/\\]Nic/);
      for (const p of palabras) expect(t, `${rel(f)}: ${p}`).not.toContain(p);
    }
  });
});

const resolver2 = (desde: string, spec: string): string => resolve(dirname(desde), spec);

/** Una dirección con la versión `version`, 32 bytes de llave y su suma de control bien hecha (CRC16-XModem), en base32. */
function deOtraVersion(version: number): string {
  const datos = new Uint8Array(35);
  datos[0] = version;
  datos.fill(1, 1, 33);
  let crc = 0;
  for (const b of datos.subarray(0, 33)) {
    crc ^= b << 8;
    for (let i = 0; i < 8; i++) crc = crc & 0x8000 ? ((crc << 1) ^ 0x1021) & 0xffff : (crc << 1) & 0xffff;
  }
  datos[33] = crc & 0xff;
  datos[34] = crc >> 8;
  const letras = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
  let bits = "";
  for (const b of datos) bits += b.toString(2).padStart(8, "0");
  return Array.from({ length: bits.length / 5 }, (_, i) => letras[parseInt(bits.slice(i * 5, i * 5 + 5), 2)]).join("");
}

/** El desplegador de la red principal, escrito a mano: si la fila cambia (otra cuenta o el hueco), estas pruebas fallan. */
const DESPLEGADOR_PRINCIPAL = "GAQYOFGLTRFHXKQ3RNJMC64XFULFB4ZYD2C3LBF7WZCG4FWKMSK5XQ66";

describe("las reglas del armado de la llave", () => {
  /** Las reglas con la fila de la red principal como hoy, con su desplegador escrito, salvo que se pase otra. */
  const reglas = (env: Record<string, string | undefined>, principal: string | null = DESPLEGADOR_PRINCIPAL): string[] => problemasDeLaLlave(env, principal);
  const cuenta = (n: number): string => StrKey.encodeEd25519PublicKey(new Uint8Array(32).fill(n));

  it("la bandera: vacía, 0 o false la apagan; 1 o prueba la prenden; otro valor frena", () => {
    for (const apagada of [undefined, "", "0", "false"]) {
      const env = apagada === undefined ? {} : { VITE_LLAVE: apagada };
      expect(reglas(env), String(apagada)).toEqual([]);
      expect(llaveEnElArmado(env), String(apagada)).toBe(false);
    }
    expect(reglas({ VITE_LLAVE: "1" })).toEqual([]);
    expect(reglas({ VITE_LLAVE: "prueba" })).toEqual([]);
    for (const mala of ["true", "mainnet", "PRUEBA", " 1", "False", "no", "00"]) {
      const problemas = reglas({ VITE_LLAVE: mala });
      expect(problemas, mala).toHaveLength(1);
      // El mensaje dice qué valores valen y cómo apagarla.
      expect(problemas[0], mala).toContain("0 o false (apagada)");
      expect(problemas[0], mala).toContain("ponela en 0");
    }
    // El permiso por horas (issue 850): 1 o nada, y solo con la llave.
    for (const nada of ["", "0", "false"]) expect(reglas({ VITE_LLAVE: "1", VITE_PERMISO: nada })).toEqual([]);
    for (const ingreso of ["1", "piloto"]) expect(reglas({ VITE_LLAVE: "1", VITE_INGRESO_PROPIO: ingreso, VITE_PERMISO: "1" })).toEqual([]);
    expect(reglas({ VITE_PERMISO: "1" })).toHaveLength(1);
    // Sin el ingreso propio frenaba igual, más tarde y sin decir por qué.
    for (const ingreso of [undefined, "", "0"]) expect(reglas({ VITE_LLAVE: "1", VITE_INGRESO_PROPIO: ingreso, VITE_PERMISO: "1" })).toEqual([expect.stringContaining("VITE_INGRESO_PROPIO")]);
    expect(reglas({ VITE_LLAVE: "1", VITE_PERMISO: "si" })).toHaveLength(1);
    expect(llaveEnElArmado({ VITE_LLAVE: "1" })).toBe(true);
    expect(llaveEnElArmado({ VITE_LLAVE: "prueba" })).toBe(true);
    expect(llaveEnElArmado({ VITE_LLAVE: "x" })).toBe(false);
  });

  it("prueba se arma solo en local: con VERCEL_ENV puesto (producción, vista previa o cualquiera) frena el armado", () => {
    for (const vercel of ["production", "preview", "development"]) {
      const problemas = reglas({ VITE_LLAVE: "prueba", VERCEL_ENV: vercel });
      expect(problemas, vercel).toHaveLength(1);
      expect(problemas[0], vercel).toContain("vista previa");
    }
    expect(reglas({ VITE_LLAVE: "prueba", VERCEL_ENV: "" })).toEqual([]);
    expect(reglas({ VITE_LLAVE: "prueba", VERCEL_ENV: "  " })).toEqual([]);
    // La de la red principal sí se arma en Vercel.
    expect(reglas({ VITE_LLAVE: "1", VERCEL_ENV: "production" })).toEqual([]);
    expect(reglas({ VITE_LLAVE: "1", VERCEL_ENV: "preview" })).toEqual([]);
  });

  it("apagada, ni el RP ID ni el desplegador se miran: el armado es el de siempre", () => {
    const delKit = ["GAAH4OT36RRCCAGKARGPN2HLHT2NOBVFHO", "4GUHA6CF7UKQ4MMV24WQ4N"].join("");
    for (const apagada of [undefined, "", "0", "false"]) {
      const base = apagada === undefined ? {} : { VITE_LLAVE: apagada };
      for (const resto of [{ VITE_LLAVE_DESPLEGADOR: "C".repeat(56) }, { VITE_LLAVE_DESPLEGADOR: delKit }, { VITE_LLAVE_DESPLEGADOR: cuenta(3) }, { VITE_LLAVE_RP_ID: "otro.example" }]) {
        expect(reglas({ ...base, ...resto }, cuenta(9)), `${String(apagada)} ${JSON.stringify(resto)}`).toEqual([]);
      }
    }
    // Prendida, sí: no tiene la forma de una cuenta G, y con 1 además no es la escrita en la fila.
    const prendida = reglas({ VITE_LLAVE: "1", VITE_LLAVE_DESPLEGADOR: "C".repeat(56) });
    expect(prendida).toHaveLength(2);
    expect(prendida[0]).toContain("no tiene la forma de una cuenta G");
    expect(prendida[1]).toContain("src/llave/fila-principal.ts");
    expect(reglas({ VITE_LLAVE: "prueba", VITE_LLAVE_DESPLEGADOR: "C".repeat(56) })).toHaveLength(1);
  });

  it("con 1 y la fila de la red principal de hoy, con su desplegador escrito, el armado sale sin frenar ni avisar", () => {
    expect(FILA_PRINCIPAL.desplegador).toBe(DESPLEGADOR_PRINCIPAL);
    expect(problemasDeLaLlave({ VITE_LLAVE: "1" }, FILA_PRINCIPAL.desplegador)).toEqual([]);
    expect(problemasDeLaLlave({ VITE_LLAVE: "1", VITE_LLAVE_DESPLEGADOR: DESPLEGADOR_PRINCIPAL }, FILA_PRINCIPAL.desplegador)).toEqual([]);
    expect(problemasDeLaLlave({ VITE_LLAVE: "1", VITE_LLAVE_RP_ID: "tinkazo.app", VERCEL_ENV: "production" }, FILA_PRINCIPAL.desplegador)).toEqual([]);
    // El armado le pasa a las reglas el de la fila, y ya no tiene avisos que escribir en el registro.
    const config = readFileSync(resolve(raiz, "vite.config.ts"), "utf8");
    expect(config).toContain("const problemas = problemasDeLaLlave(env, FILA_PRINCIPAL.desplegador);");
    expect(config).not.toContain("avisosDeLaLlave");
    const plugin = config.slice(config.indexOf("function llaveDelSitio()"), config.indexOf("generateBundle", config.indexOf("function llaveDelSitio()")));
    expect(plugin).toContain("problemasDeLaLlave(env, FILA_PRINCIPAL.desplegador)");
    expect(plugin).not.toMatch(/this\.warn\(|avisos/);
  });

  it("con 1 y la fila de la red principal de vuelta en hueco, el armado frena", () => {
    for (const env of [{ VITE_LLAVE: "1" }, { VITE_LLAVE: "1", VITE_LLAVE_DESPLEGADOR: DESPLEGADOR_PRINCIPAL }, { VITE_LLAVE: "1", VERCEL_ENV: "production" }]) {
      const problemas = reglas(env, null);
      expect(problemas, JSON.stringify(env)).toHaveLength(1);
      expect(problemas[0], JSON.stringify(env)).toContain("src/llave/fila-principal.ts");
      expect(problemas[0], JSON.stringify(env)).not.toContain(DESPLEGADOR_PRINCIPAL);
    }
    // Con la red de prueba o apagada, la fila de la principal no cuenta.
    for (const otra of ["prueba", "", "0", "false"]) expect(reglas({ VITE_LLAVE: otra }, null), otra).toEqual([]);
  });

  it("con 1 y la cuenta ya escrita en la fila de la red principal, la variable tiene que ser esa misma", () => {
    const escrita = cuenta(5);
    expect(reglas({ VITE_LLAVE: "1", VITE_LLAVE_DESPLEGADOR: escrita }, escrita)).toEqual([]);
    expect(reglas({ VITE_LLAVE: "1" }, escrita)).toEqual([]);
    const otra = reglas({ VITE_LLAVE: "1", VITE_LLAVE_DESPLEGADOR: cuenta(6) }, escrita);
    expect(otra).toHaveLength(1);
    expect(otra[0]).toContain("src/llave/fila-principal.ts");
    // Con la fila en hueco frena por el hueco, y con prueba la fila de la principal no cuenta.
    const enHueco = reglas({ VITE_LLAVE: "1", VITE_LLAVE_DESPLEGADOR: cuenta(6) }, null);
    expect(enHueco).toHaveLength(1);
    expect(enHueco[0]).toContain("hueco");
    expect(reglas({ VITE_LLAVE: "prueba", VITE_LLAVE_DESPLEGADOR: cuenta(6) }, escrita)).toEqual([]);
    // La de hoy: la variable distinta de la escrita frena.
    expect(reglas({ VITE_LLAVE: "1", VITE_LLAVE_DESPLEGADOR: cuenta(6) })).toHaveLength(1);
  });

  it("el desplegador es una cuenta G con su suma de control, como la pide la llave en ejecución", () => {
    const buena = cuenta(7);
    expect(reglas({ VITE_LLAVE: "prueba", VITE_LLAVE_DESPLEGADOR: buena })).toEqual([]);
    // La misma con una letra cambiada: tiene la forma, pero la suma de control no da.
    const ultima = buena.at(-1) === "A" ? "B" : "A";
    const malaSuma = `${buena.slice(0, -1)}${ultima}`;
    expect(StrKey.isValidEd25519PublicKey(malaSuma)).toBe(false);
    const problemas = reglas({ VITE_LLAVE: "prueba", VITE_LLAVE_DESPLEGADOR: malaSuma });
    expect(problemas).toHaveLength(1);
    expect(problemas[0]).toContain("suma de control");
    expect(reglas({ VITE_LLAVE: "prueba", VITE_LLAVE_DESPLEGADOR: `G${"A".repeat(55)}` })).toHaveLength(1);
    // Lo que dice esCuentaG es lo que dice el SDK, sobre cuentas al azar fijas y sus cambios de una letra.
    let x = 0x5eed1e55;
    const azar = (): number => ((x = (Math.imul(x, 1103515245) + 12345) >>> 0), x);
    for (let i = 0; i < 120; i++) {
      const g = StrKey.encodeEd25519PublicKey(Uint8Array.from({ length: 32 }, () => azar() & 0xff));
      expect(esCuentaG(g), g).toBe(true);
      const donde = 1 + (azar() % 55);
      const letras = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
      const cambiada = `${g.slice(0, donde)}${letras[(letras.indexOf(g[donde] ?? "A") + 1 + (azar() % 31)) % 32]}${g.slice(donde + 1)}`;
      expect(esCuentaG(cambiada), cambiada).toBe(StrKey.isValidEd25519PublicKey(cambiada));
    }
    for (const nada of ["", "G", buena.toLowerCase(), StrKey.encodeContract(new Uint8Array(32).fill(1))]) expect(esCuentaG(nada), nada).toBe(false);
    // Una G con la suma de control bien hecha pero de otra versión (0x37): el SDK la rechaza, y esCuentaG también.
    const otraVersion = deOtraVersion(0x37);
    expect(otraVersion).toMatch(/^G[4-7]/);
    expect(StrKey.isValidEd25519PublicKey(otraVersion)).toBe(false);
    expect(esCuentaG(otraVersion)).toBe(false);
  });

  it("el RP ID es el de su red, y el desplegador nunca es el compartido del kit", () => {
    expect(reglas({ VITE_LLAVE: "1", VITE_LLAVE_RP_ID: "tinkazo.app" })).toEqual([]);
    expect(reglas({ VITE_LLAVE: "1", VITE_LLAVE_RP_ID: "tinkazo.vercel.app" })).toHaveLength(1);
    expect(reglas({ VITE_LLAVE: "prueba", VITE_LLAVE_RP_ID: "localhost" })).toEqual([]);
    expect(reglas({ VITE_LLAVE: "prueba", VITE_LLAVE_RP_ID: "127.0.0.1" })).toHaveLength(1);
    expect(reglas({ VITE_LLAVE: "prueba", VITE_LLAVE_DESPLEGADOR: "C".repeat(56) })).toHaveLength(1);
    const delKit = ["GAAH4OT36RRCCAGKARGPN2HLHT2NOBVFHO", "4GUHA6CF7UKQ4MMV24WQ4N"].join("");
    expect(StrKey.isValidEd25519PublicKey(delKit)).toBe(true);
    expect(reglas({ VITE_LLAVE: "prueba", VITE_LLAVE_DESPLEGADOR: delKit })).toHaveLength(1);
    // Ningún mensaje escribe el valor de una variable.
    for (const p of reglas({ VITE_LLAVE: "secreto-raro", VITE_LLAVE_RP_ID: "otro-raro", VITE_LLAVE_DESPLEGADOR: "valor-raro" })) expect(p).not.toMatch(/raro/);
    const escrita = cuenta(5);
    for (const p of reglas({ VITE_LLAVE: "1", VITE_LLAVE_DESPLEGADOR: cuenta(6) }, escrita)) {
      expect(p).not.toContain(cuenta(6));
      expect(p).not.toContain(escrita);
    }
  });

  it("las marcas del armado: la carpeta, la puerta y el módulo", () => {
    expect(esModuloDeLaLlave("C:\\sitio\\x\\src\\llave\\firma.ts")).toBe(true);
    expect(esModuloDeLaLlave("/x/src/llave/firma.ts?commonjs-proxy")).toBe(true);
    expect(esModuloDeLaLlave("/x/src/prueba-llave/flujo.ts")).toBe(false);
    expect(esModuloDeLaLlave("/x/src/llave-otra/firma.ts")).toBe(false);
    expect(esPuertaDeLaLlave("/x/src/llave/carga.ts")).toBe(true);
    expect(esPuertaDeLaLlave("/x/src/llave/firma.ts")).toBe(false);
    expect(esDelModuloDeLaLlave("/x/src/llave/firma.ts")).toBe(true);
    expect(esDelModuloDeLaLlave("/x/src/llave/carga.ts")).toBe(false);
    // El botón y la grabación de la llave viven fuera de la carpeta, pero son de la llave.
    expect(esDeLaLlaveFueraDeLaCarpeta("/x/src/ui/llave-sello.ts")).toBe(true);
    expect(esDeLaLlaveFueraDeLaCarpeta("C:\\sitio\\x\\src\\ui\\llave-sello.ts?import")).toBe(true);
    expect(esDeLaLlaveFueraDeLaCarpeta("/x/src/ui/llave-grabar.ts")).toBe(true);
    expect(esDeLaLlaveFueraDeLaCarpeta("C:\\sitio\\x\\src\\ui\\llave-grabar.ts?import")).toBe(true);
    expect(esDeLaLlaveFueraDeLaCarpeta("/x/src/ui/llave-sello.test.ts")).toBe(false);
    expect(esDeLaLlaveFueraDeLaCarpeta("/x/src/ui/llave-grabar.test.ts")).toBe(false);
    // Los sorteos de la llave en Mis sorteos y el cupón y la compra con la llave, igual.
    for (const archivo of ["llave-historia", "llave-comprado"]) {
      expect(esDeLaLlaveFueraDeLaCarpeta(`/x/src/ui/${archivo}.ts`), archivo).toBe(true);
      expect(esDeLaLlaveFueraDeLaCarpeta(`C:\\sitio\\x\\src\\ui\\${archivo}.ts?import`), archivo).toBe(true);
      expect(esDeLaLlaveFueraDeLaCarpeta(`/x/src/ui/${archivo}.ts?import`), archivo).toBe(true);
      expect(esDeLaLlaveFueraDeLaCarpeta(`/x/src/ui/${archivo}.test.ts`), archivo).toBe(false);
    }
    expect(esDeLaLlaveFueraDeLaCarpeta("/x/src/ui/grabar-sorteo.ts")).toBe(false);
    expect(esDeLaLlaveFueraDeLaCarpeta("/x/src/ui/freeze.ts")).toBe(false);
    expect(esDeLaLlaveFueraDeLaCarpeta("/x/src/llave/carga.ts")).toBe(false);
  });

  it("el armado vigila el botón y la grabación de la llave como al módulo: apagada no viajan, ninguna otra entrada los alcanza y no se bajan al abrir", () => {
    const config = readFileSync(resolve(raiz, "vite.config.ts"), "utf8").replace(/\r\n/g, "\n");
    const inicio = config.indexOf("function llaveDelSitio()");
    const plugin = config.slice(inicio, config.indexOf("\n}\n", inicio));
    expect(plugin).toMatch(/const sueltos = trozos\.flatMap\(\(t\) => modulos\(t, \(id\) => esDelModuloDeLaLlave\(id\) \|\| esDeLaLlaveFueraDeLaCarpeta\(id\)\)\);/);
    expect(plugin).toMatch(/const deLaLlave = modulos\(t, \(id\) => esModuloDeLaLlave\(id\) \|\| esDeLaLlaveFueraDeLaCarpeta\(id\)\);/);
    expect(plugin).toMatch(/const alAbrir = modulos\(t, \(id\) => esDelModuloDeLaLlave\(id\) \|\| esDeLaLlaveFueraDeLaCarpeta\(id\)\);/);
  });
});

describe("las pruebas no dependen del .env.local de quien las corre", () => {
  it("toda prueba que lee el entorno del armado de la llave lo limpia antes de cada caso y lo devuelve después", () => {
    const leenElEntorno = /\barmadoDeLlave\(\)|\bredDeLaLlave\(\)|\bdesplegadorDelArmado\(|\brpIdDelArmado\(|\bclienteDeGoogleDelArmado\(|\bcontextoDelArmado\(|\bcargarLlave\(|\bprecargarLlave\(/;
    const pruebas = deLaCarpeta.filter((f) => f.endsWith(".test.ts") && !f.endsWith(`${sep}aislamiento.test.ts`));
    const conEntorno = pruebas.filter((f) => leenElEntorno.test(sinComentarios(leer(f))));
    expect(conEntorno.map(rel).sort()).toEqual(["src/llave/carga.test.ts", "src/llave/cerrar-sesion.test.ts", "src/llave/redes.test.ts", "src/llave/rp.test.ts"]);
    for (const f of conEntorno) {
      const t = sinComentarios(leer(f));
      const antes = /^beforeEach\(\(\) => \{([\s\S]*?)^\}\);/m.exec(t)?.[1] ?? "";
      for (const v of ["VITE_LLAVE", "VITE_LLAVE_DESPLEGADOR", "VITE_LLAVE_RP_ID"]) expect(antes, `${rel(f)}: ${v}`).toContain(`vi.stubEnv("${v}", "")`);
      expect(t, rel(f)).toMatch(/^afterEach\(\(\) =>[\s\S]{0,40}vi\.unstubAllEnvs\(\)/m);
    }
  });

  it("la que arma el contexto o lee el cliente de Google del armado limpia también ese cliente antes de cada caso", () => {
    const leenElCliente = /\bcontextoDelArmado\(|\bclienteDeGoogleDelArmado\(/;
    const pruebas = deLaCarpeta.filter((f) => f.endsWith(".test.ts") && !f.endsWith(`${sep}aislamiento.test.ts`));
    const conCliente = pruebas.filter((f) => leenElCliente.test(sinComentarios(leer(f))));
    expect(conCliente.map(rel).sort()).toEqual(["src/llave/carga.test.ts"]);
    for (const f of conCliente) {
      const antes = /^beforeEach\(\(\) => \{([\s\S]*?)^\}\);/m.exec(sinComentarios(leer(f)))?.[1] ?? "";
      expect(antes, rel(f)).toContain('vi.stubEnv("VITE_GOOGLE_CLIENT_ID", "")');
    }
  });
});

describe("la revisión automática arma con la llave", () => {
  it("arma con VITE_LLAVE=1 y con prueba, y revisa cada dist con su --con-llave, en el trabajo de calidad", () => {
    const ci = readFileSync(resolve(raiz, ".github/workflows/ci.yml"), "utf8").replace(/\r\n/g, "\n");
    const calidad = ci.slice(ci.indexOf("\n  calidad:"), ci.indexOf("\n  sala:"));
    const carpetaDe = (bandera: string): string | undefined => new RegExp(String.raw`^\s*run: VITE_LLAVE=${bandera} [^\n]*pnpm exec vite build --outDir (\S+)$`, "m").exec(calidad)?.[1];
    const principal = carpetaDe("1");
    const local = carpetaDe("prueba");
    expect(principal).toBeTruthy();
    expect(local).toBeTruthy();
    expect(principal).not.toBe(local);
    expect(principal).not.toBe("dist");
    expect(calidad).toMatch(new RegExp(String.raw`^\s*run: node scripts/check-sin-prueba-de-llave\.mjs ${principal} --con-llave$`, "m"));
    expect(calidad).toMatch(new RegExp(String.raw`^\s*run: node scripts/check-sin-prueba-de-llave\.mjs ${local} --con-llave=prueba$`, "m"));
    // El armado local lleva el RP ID de su red.
    expect(calidad).toMatch(/run: VITE_LLAVE=prueba VITE_LLAVE_RP_ID=localhost pnpm exec vite build/);
  });
});
