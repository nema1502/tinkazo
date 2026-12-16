import { createHash } from "node:crypto";
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { revisarTomlDelPortero } from "./armado.mjs";

/**
 * Que nada de la corrida local llegue al portero que se despliega, y que ningún corredor lea los `.env`. Pruebas de texto: leen
 * los archivos, no los ejecutan. El armado en seco de `armado.mjs` mira lo mismo sobre lo que arma wrangler, y antes de armar
 * pasa el toml por la misma lista blanca.
 */
const AQUI = dirname(fileURLToPath(import.meta.url));
const RAIZ = resolve(AQUI, "..", "..", "..");
const PORTERO = resolve(AQUI, "..");
const rel = (ruta) => relative(RAIZ, ruta).split(sep).join("/");
const leer = (ruta) => readFileSync(ruta, "utf8").replace(/\r\n/g, "\n");

/** El código sin comentarios, para buscar sus imports (sin cortar las direcciones `https://` de los textos). */
const sinComentarios = (t) => t.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[\s;])\/\/.*$/gm, "$1");

/** Lo que importa un archivo: estáticos, reexportes, `import "x"` e `import("x")` con texto fijo. */
export function importsDe(texto) {
  const codigo = sinComentarios(texto);
  const salida = new Set();
  for (const re of [/\bfrom\s*["']([^"']+)["']/g, /\bimport\s*["']([^"']+)["']/g, /\bimport\s*\(\s*["']([^"']+)["']\s*\)/g]) for (const m of codigo.matchAll(re)) salida.add(m[1]);
  return [...salida];
}

/** El archivo al que lleva un import relativo, como lo resuelve el armado: tal cual, con extensión o como carpeta. */
function resolverRelativo(desde, especificador) {
  const base = resolve(dirname(desde), especificador);
  for (const c of [base, `${base}.ts`, `${base}.mjs`, `${base}.js`, `${base}.json`, join(base, "index.ts"), join(base, "index.mjs"), join(base, "index.js")]) if (existsSync(c) && statSync(c).isFile()) return c;
  return null;
}

/** Camina los imports desde `inicio`: los archivos propios alcanzados, los paquetes y lo que no se pudo resolver. */
export function caminar(inicio) {
  const archivos = new Set();
  const paquetes = new Set();
  const sinResolver = [];
  const pendientes = [inicio];
  while (pendientes.length) {
    const f = pendientes.pop();
    if (archivos.has(f)) continue;
    archivos.add(f);
    if (f.endsWith(".json")) continue;
    for (const esp of importsDe(leer(f))) {
      if (esp.startsWith(".")) {
        const r = resolverRelativo(f, esp);
        if (r) pendientes.push(r);
        else sinResolver.push(`${rel(f)}: ${esp}`);
      } else paquetes.add(esp);
    }
  }
  return { archivos: [...archivos], paquetes: [...paquetes], sinResolver };
}

/**
 * Los archivos que se llaman `-prueba` porque son de la red de prueba, no ayudas de prueba: los datos de esa red que usa el
 * portero desplegado en ella. Cada uno con su porqué; lo que traen se revisa igual abajo (ni `__prueba` ni la audiencia).
 */
export const DE_LA_RED_DE_PRUEBA = Object.freeze([
  // La fila de la red de prueba de la llave (paquete E): su frase, su RPC, su contrato y su verificador, los de producción.
  "src/llave/fila-de-prueba.ts",
]);

/** Lo que no puede estar en lo que importa el portero que se despliega. */
export function problemasDelGrafo({ archivos, paquetes }) {
  const problemas = [];
  for (const f of archivos.map(rel)) {
    if (/(^|\/)prueba-local\//.test(f)) problemas.push(`alcanza la carpeta de la corrida local: ${f}`);
    if (/\.test\.[cm]?[jt]s$/.test(f)) problemas.push(`alcanza una prueba: ${f}`);
    if ((/-prueba\.[cm]?[jt]s$/.test(f) && !DE_LA_RED_DE_PRUEBA.includes(f)) || /-falso\.[cm]?[jt]s$/.test(f)) problemas.push(`alcanza una ayuda de prueba: ${f}`);
    // Los datos de scripts/ pueden entrar (la línea base de la red es un JSON de ahí); el código de un guion, no.
    if (/^scripts\/.*\.[cm]?[jt]s$/.test(f)) problemas.push(`alcanza un guion: ${f}`);
  }
  for (const f of archivos.filter((x) => !x.endsWith(".json"))) {
    const t = leer(f);
    if (t.includes("__prueba")) problemas.push(`${rel(f)} nombra las rutas __prueba`);
    if (t.includes("prueba.tinkazo.invalid")) problemas.push(`${rel(f)} nombra la audiencia de prueba`);
    // La guarda de salidas de la corrida local solo ve `fetch`: una salida por otro lado no la vería.
    if (/\bnew\s+WebSocket\s*\(/.test(sinComentarios(t))) problemas.push(`${rel(f)} abre un WebSocket de salida, que la guarda de salidas no ve`);
  }
  for (const p of paquetes) {
    if (p.startsWith("node:")) problemas.push(`importa ${p}, que no es del Worker`);
    if (p === "cloudflare:sockets") problemas.push("importa cloudflare:sockets, que la guarda de salidas no ve");
  }
  return problemas;
}

describe("nada de la corrida local llega al portero que se despliega", () => {
  const indice = join(PORTERO, "src", "index.ts");
  const grafo = caminar(indice);
  const alcanzados = grafo.archivos.map(rel);

  it("la caminata recorre de verdad lo que importa src/index.ts, también lo compartido con el sitio", () => {
    expect(grafo.sinResolver).toEqual([]);
    expect(alcanzados.length).toBeGreaterThan(40);
    for (const f of ["workers/patrocinio/src/llave/index-llave.ts", "workers/patrocinio/src/llave/rutas-identidad.ts", "src/llave/contrato-portero.ts", "src/llave/redes.ts", "src/stellar/deployments.json"]) expect(alcanzados, f).toContain(f);
    expect(grafo.paquetes).toContain("cloudflare:workers");
  });

  it("no alcanza prueba-local, pruebas, ayudas de prueba, guiones ni módulos de Node, ni nombra __prueba o la audiencia de prueba", () => {
    expect(problemasDelGrafo(grafo)).toEqual([]);
  });

  it("la revisión del grafo encuentra cada cosa que tiene que encontrar", () => {
    const falso = (...p) => join(RAIZ, ...p);
    const conSocket = join(mkdtempSync(join(tmpdir(), "grafo-")), "con-socket.ts");
    writeFileSync(conSocket, 'export const abrir = () => new WebSocket("wss://otro.example");\n');
    const conTodo = {
      archivos: [...grafo.archivos, falso("workers", "patrocinio", "prueba-local", "salidas.mjs"), falso("workers", "patrocinio", "src", "sqlite-prueba.ts"), falso("workers", "patrocinio", "src", "red.test.ts"), falso("scripts", "lib", "autenticador-de-programa.mjs"), conSocket],
      paquetes: [...grafo.paquetes, "node:crypto", "cloudflare:sockets"],
    };
    const p = problemasDelGrafo(conTodo).join(" | ");
    expect(p).toMatch(/carpeta de la corrida local: workers\/patrocinio\/prueba-local\/salidas\.mjs/);
    expect(p).toMatch(/ayuda de prueba: workers\/patrocinio\/src\/sqlite-prueba\.ts/);
    expect(p).toMatch(/una prueba: workers\/patrocinio\/src\/red\.test\.ts/);
    expect(p).toMatch(/un guion: scripts\/lib/);
    expect(p).toMatch(/importa node:crypto/);
    expect(p).toMatch(/importa cloudflare:sockets/);
    expect(p).toMatch(/abre un WebSocket de salida/);
    rmSync(dirname(conSocket), { recursive: true, force: true });
    // La excepción de la red de prueba es por archivo: otro `-prueba` del mismo lugar sigue siendo una ayuda de prueba.
    expect(problemasDelGrafo({ archivos: [falso("src", "llave", "modulo-de-prueba.ts")], paquetes: [] }).join()).toMatch(/ayuda de prueba: src\/llave\/modulo-de-prueba\.ts/);
  });

  it("lo que se llama -prueba por ser de la red de prueba existe y no trae nada de la corrida local", () => {
    for (const f of DE_LA_RED_DE_PRUEBA) {
      const t = leer(join(RAIZ, f));
      for (const marca of ["__prueba", "prueba.tinkazo.invalid", "LLAVE_PRUEBA", "prueba-local", "armarToken"]) expect(t, `${f}: ${marca}`).not.toContain(marca);
    }
  });

  it("la lectura de imports no se engaña con comentarios ni direcciones, y ve los dinámicos y los reexportes", () => {
    const t = ['import a from "./a";', "// import b from './comentado';", "/* import c from './bloque'; */", 'const u = "https://x.example/y"; // de paso', 'export { d } from "./d";', 'import "./efecto";', 'const m = await import("./dinamico");'].join("\n");
    expect(importsDe(t).sort()).toEqual(["./a", "./d", "./dinamico", "./efecto"]);
  });

  it("el wrangler.toml despliega src/index.ts en las dos redes, y ningún entorno cambia el programa", () => {
    const toml = leer(join(PORTERO, "wrangler.toml"));
    const mains = [...toml.matchAll(/^\s*["']?main["']?\s*=\s*"([^"]+)"/gm)].map((m) => m[1]);
    expect(mains).toEqual(["src/index.ts"]);
    expect(toml).not.toMatch(/prueba-local|__prueba|prueba\.tinkazo\.invalid/);
  });

  it("el wrangler.toml pasa su lista blanca de secciones y claves, la misma que exige el armado en seco antes de armar", () => {
    expect(() => revisarTomlDelPortero(leer(join(PORTERO, "wrangler.toml")))).not.toThrow();
  });

  it("la lista blanca no se salta: nada que cambie el código armado, en ninguna sección, con espacios, comillas, puntos ni tablas en línea", () => {
    const toml = leer(join(PORTERO, "wrangler.toml"));
    const arriba = (linea) => toml.replace('main = "src/index.ts"\n', `main = "src/index.ts"\n${linea}\n`);
    const enMainnet = (linea) => toml.replace('[env.mainnet]\nname = "tinkazo-patrocinio-mainnet"\n', `[env.mainnet]\nname = "tinkazo-patrocinio-mainnet"\n${linea}\n`);
    const alFinal = (linea) => `${toml}\n${linea}\n`;
    const casos = [
      ["tsconfig", arriba('tsconfig = "tsconfig.prueba.json"')],
      ["minify", arriba("minify = true")],
      ["keep_names", arriba("keep_names = false")],
      ["otro main", toml.replace('main = "src/index.ts"', 'main = "prueba-local/entrada.mjs"')],
      ["main en un entorno", enMainnet('main = "src/index.ts"')],
      ["tsconfig en un entorno", enMainnet('tsconfig = "otro.json"')],
      ["minify en un entorno", enMainnet("minify = false")],
      ["alias en una tabla en línea", arriba('alias = { "./x" = "./prueba-local/salidas.mjs" }')],
      ["build en una tabla en línea", arriba('build = { command = "node otro.mjs" }')],
      ["dev en una tabla en línea", arriba('dev = { ip = "0.0.0.0" }')],
      ["vars en una tabla en línea", arriba('vars = { LLAVE_PRUEBA = "1" }')],
      ["una ruta con otra clave", toml.replace('routes = [{ pattern = "p.tinkazo.app", custom_domain = true }]', 'routes = [{ pattern = "p.tinkazo.app", custom_domain = true, zone_name = "x" }]')],
      ["[alias]", alFinal('[alias]\nx = "./y"')],
      ["[ alias ] con espacios", alFinal('[ alias ]\nx = "./y"')],
      ['["build"] con comillas', alFinal('["build"]\ncommand = "x"')],
      ["[env.mainnet.define]", alFinal('[env.mainnet.define]\nX = "1"')],
      ["[[ rules ]]", alFinal('[[ rules ]]\ntype = "ESModule"')],
      ["[[env.mainnet.rules]]", alFinal('[[env.mainnet.rules]]\ntype = "ESModule"')],
      ["build.command con puntos", arriba('build.command = "node otro.mjs"')],
      ['"no_bundle" con comillas', arriba('"no_bundle" = true')],
      ["base_dir", arriba('base_dir = "prueba-local"')],
      ["find_additional_modules", arriba("find_additional_modules = true")],
      ["upload_source_maps", arriba("upload_source_maps = true")],
      ["env.mainnet.no_bundle con puntos", arriba("env.mainnet.no_bundle = true")],
      ["otro entorno", alFinal('[env.staging]\nname = "x"')],
      ["un enlace a otro Worker", alFinal('[[services]]\nbinding = "S"\nservice = "otro"')],
      ["el objeto de otro Worker", toml.replace('[[env.mainnet.durable_objects.bindings]]\nname = "PATROCINIO"\nclass_name = "Patrocinio"', '[[env.mainnet.durable_objects.bindings]]\nname = "PATROCINIO"\nclass_name = "Patrocinio"\nscript_name = "otro"')],
      ["una variable de varias líneas", toml.replace('RED = "testnet"', 'RED = """\ntestnet"""')],
    ];
    for (const [que, t] of casos) {
      expect(t, `el caso "${que}" no cambió el toml`).not.toBe(toml);
      expect(() => revisarTomlDelPortero(t), que).toThrow(/el wrangler\.toml del portero trae lo que no está permitido/);
    }
    // Un comentario que nombra una sección, o una variable que se llama parecido, no cuentan.
    expect(() => revisarTomlDelPortero(alFinal("# [alias] en un comentario no cuenta"))).not.toThrow();
    expect(() => revisarTomlDelPortero(toml.replace('RED = "testnet"', 'RED = "testnet"\nBUILD_ID = "a"'))).not.toThrow();
  });

  it("los tsconfig.json que el armado toma solo no mandan un import a otro archivo: sin paths, baseUrl ni extends", () => {
    // Sin `tsconfig` en el toml (la lista blanca no lo deja), esbuild toma para cada archivo el tsconfig.json o jsconfig.json
    // más cercano, y sus `paths` y `baseUrl` llevarían un import a un archivo que la caminata no ve.
    const configs = new Set();
    for (const f of grafo.archivos) {
      for (let d = dirname(f); ; d = dirname(d)) {
        const c = ["tsconfig.json", "jsconfig.json"].map((n) => join(d, n)).find((x) => existsSync(x));
        if (c) {
          configs.add(c);
          break;
        }
        if (d === RAIZ || dirname(d) === d) break;
      }
    }
    expect(configs.size).toBeGreaterThan(0);
    for (const c of configs) {
      const j = JSON.parse(leer(c));
      expect(j.extends, rel(c)).toBeUndefined();
      expect(j.compilerOptions?.paths, rel(c)).toBeUndefined();
      expect(j.compilerOptions?.baseUrl, rel(c)).toBeUndefined();
    }
  });
});

/** Los corredores y lo que usan: todo lo que levanta o prepara una corrida local, de la sala y del portero. */
function corredores() {
  const enCarpeta = (...p) => readdirSync(join(RAIZ, ...p)).filter((f) => f.endsWith(".mjs") && !f.includes(".test.")).map((f) => join(RAIZ, ...p, f));
  return [
    ...enCarpeta("workers", "patrocinio", "prueba-local"),
    ...enCarpeta("workers", "sala", "prueba-local"),
    join(PORTERO, "probar-llave.mjs"),
    join(PORTERO, "probar-renta.mjs"),
    join(PORTERO, "probar.mjs"),
    join(PORTERO, "preparar-testnet.mjs"),
    join(PORTERO, "testnet.mjs"),
    join(RAIZ, "scripts", "lib", "wrangler-local.mjs"),
    join(RAIZ, "scripts", "lib", "autenticador-de-programa.mjs"),
  ];
}

/** Las formas de leer un archivo de entorno: con Node, con dotenv o pidiéndoselo a wrangler. */
const LEE_UN_ENV = [
  [/loadEnvFile/, "process.loadEnvFile"],
  [/parseEnv\s*\(/, "util.parseEnv"],
  [/\bdotenv\b/, "dotenv"],
  [/--env-file/, "--env-file"],
  [/(readFile|readFileSync|createReadStream|openSync)\s*\([^)]*\.env\b/, "leer un .env"],
  [/\.env\.local/, "el nombre .env.local"],
];

describe("ningún corredor lee .env.local", () => {
  it("ningún corredor tiene una forma de leer un archivo de entorno", () => {
    const lista = corredores();
    expect(lista.length).toBeGreaterThan(12);
    const malos = [];
    for (const f of lista) {
      const codigo = sinComentarios(leer(f));
      for (const [re, que] of LEE_UN_ENV) if (re.test(codigo)) malos.push(`${rel(f)}: ${que}`);
    }
    expect(malos).toEqual([]);
  });

  it("los corredores levantan wrangler solo por la biblioteca común, con su entorno en lista blanca", () => {
    for (const f of corredores()) {
      const codigo = sinComentarios(leer(f));
      if (/wrangler\.js|buscarWrangler\(\)/.test(codigo) && !f.endsWith("wrangler-local.mjs")) expect(codigo, rel(f)).not.toMatch(/spawn\([^)]*wrangler/);
    }
    const lib = sinComentarios(leer(join(RAIZ, "scripts", "lib", "wrangler-local.mjs")));
    const lanzamientos = [...lib.matchAll(/(spawn|execFileSync)\(process\.execPath[\s\S]*?\{([\s\S]*?)\}\s*\)/g)];
    expect(lanzamientos.length).toBe(2);
    for (const m of lanzamientos) {
      expect(m[2]).toMatch(/env:\s*entornoDeWrangler\(/);
      expect(m[2]).not.toMatch(/process\.env/);
      // Parado en la carpeta de la corrida: wrangler lee .env y .env.local de la carpeta desde donde arranca.
      expect(m[2]).toMatch(/cwd:\s*carpeta\b/);
    }
  });

  it("la lectura de corredores encuentra cada forma de leer un .env", () => {
    const casos = ['process.loadEnvFile(".env.local");', 'import "dotenv/config";', 'spawn("node", ["--env-file=.env", x]);', 'readFileSync(join(RAIZ, ".env"), "utf8");', 'const { parseEnv } = util; parseEnv(texto);'];
    for (const c of casos) expect(LEE_UN_ENV.some(([re]) => re.test(c)), c).toBe(true);
  });
});

describe("probar.mjs de hoy sin cambios", () => {
  it("es el mismo archivo de antes de la llave, y también lo que importa", () => {
    // Las huellas con saltos de línea LF, tomadas del commit sobre el que se armó la llave: probar.mjs y todo lo propio que
    // importa (la caminata de imports), porque un cambio en lo que importa cambia lo que prueba. La llave no los cambia: lo
    // nuevo va en probar-llave.mjs. Si un cambio que no es de la llave toca alguno, se actualiza su huella en ese mismo commit.
    const huellas = {
      "workers/patrocinio/probar.mjs": "4c1d728a51ef3d09b8816dd8f5267405dae8cf245d64ed5917af1201087de328",
      "workers/patrocinio/src/armar.ts": "a9600b32067dd620f9ebf46096e2c3a8eead5f8696324e1dc25dff7366901e1a",
      "workers/patrocinio/testnet.mjs": "0bd7727b627eeef4fcf070d780ffb7ee2ccd4ec9b920efb83fe4fd705318619d",
    };
    const cierre = caminar(join(PORTERO, "probar.mjs"));
    expect(cierre.archivos.map(rel).sort()).toEqual(Object.keys(huellas).sort());
    for (const f of cierre.archivos) expect(createHash("sha256").update(leer(f)).digest("hex"), rel(f)).toBe(huellas[rel(f)]);
  });
});
