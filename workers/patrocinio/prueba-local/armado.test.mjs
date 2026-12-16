import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { Keypair } from "@stellar/stellar-sdk";
import { afterEach, describe, expect, it } from "vitest";
import { armarElPortero, revisarArmado, secretosDeLaMaquina, semillasEn } from "./armado.mjs";

const AQUI = dirname(fileURLToPath(import.meta.url));
const carpetas = [];
afterEach(() => {
  while (carpetas.length) rmSync(carpetas.pop(), { recursive: true, force: true });
});

const LIMPIO = {
  archivos: [{ ruta: "index.js", texto: 'const env = {}; env.LLAVE_PRUEBA === "1"; fetch("https://soroban-testnet.stellar.org");' }],
  salida: ["Your Worker has access to the following bindings:", 'env.RED ("testnet")      Environment Variable', 'env.LLAVE ("0")          Environment Variable', "--dry-run: exiting now."].join("\n"),
};

describe("la revisión del armado en seco", () => {
  it("un armado limpio no tiene problemas, aunque el código nombre la variable LLAVE_PRUEBA (la lee config-llave)", () => {
    expect(revisarArmado(LIMPIO)).toEqual([]);
  });

  it.each([
    ["las rutas de prueba", 'if (url.pathname.startsWith("/__prueba/")) {}', /__prueba/],
    ["la audiencia de prueba", 'const aud = "prueba.tinkazo.invalid";', /audiencia de prueba/],
    ["la carpeta de la corrida", 'import "./prueba-local/entrada.mjs";', /carpeta de la corrida local/],
    ["el emisor de tokens", "async function armarToken(p) {}", /emisor de tokens/],
    ["una semilla de Stellar", `const k = "${Keypair.random().secret()}";`, /semilla de Stellar/],
  ])("encuentra %s en el código armado", (_, extra, motivo) => {
    const p = revisarArmado({ ...LIMPIO, archivos: [{ ruta: "index.js", texto: `${LIMPIO.archivos[0].texto}\n${extra}` }] });
    expect(p.join(" | ")).toMatch(motivo);
    expect(p.join(" | ")).toMatch(/^index\.js trae/);
  });

  it("encuentra un secreto de los archivos de prueba sin mostrarlo", () => {
    const secreto = "a3f9".repeat(12);
    const p = revisarArmado({ ...LIMPIO, archivos: [{ ruta: "index.js", texto: `x("${secreto}")` }], secretos: [secreto] });
    expect(p).toEqual(["index.js trae un secreto de los archivos de prueba"]);
    expect(p.join()).not.toContain(secreto);
  });

  it.each([
    ["la audiencia de prueba como variable", 'env.GOOGLE_CLIENT_ID ("prueba.tinkazo.invalid")   Environment Variable', /audiencia de prueba/],
    ["LLAVE_PRUEBA como variable", 'env.LLAVE_PRUEBA ("1")   Environment Variable', /LLAVE_PRUEBA está escrita como variable/],
    ["un secreto escrito como variable", 'env.CLAVE_SELLADORAS ("SABC")   Environment Variable', /CLAVE_SELLADORAS está escrita como variable/],
    ["la semilla de la renta escrita como variable", 'env.CLAVE_RENTA ("SABC")   Environment Variable', /CLAVE_RENTA está escrita como variable/],
    ["una semilla en lo que lista", `env.OTRA ("${Keypair.random().secret()}")   Environment Variable`, /semilla/],
  ])("encuentra %s en lo que dijo wrangler", (_, linea, motivo) => {
    expect(revisarArmado({ ...LIMPIO, salida: `${LIMPIO.salida}\n${linea}` }).join(" | ")).toMatch(motivo);
  });

  it("revisa también el wrangler.toml: una semilla con cualquier nombre, LLAVE_PRUEBA o la audiencia de prueba", () => {
    const toml = (linea) => ({ ruta: "wrangler.toml", texto: `[vars]\nRED = "testnet"\n${linea}\n` });
    expect(revisarArmado({ ...LIMPIO, config: toml('LLAVE = "0"') })).toEqual([]);
    expect(revisarArmado({ ...LIMPIO, config: toml(`OTRA = "${Keypair.random().secret()}"`) }).join()).toMatch(/wrangler\.toml trae una semilla/);
    expect(revisarArmado({ ...LIMPIO, config: toml('LLAVE_PRUEBA = "1"') }).join()).toMatch(/wrangler\.toml nombra LLAVE_PRUEBA/);
    expect(revisarArmado({ ...LIMPIO, config: toml('GOOGLE_CLIENT_ID = "prueba.tinkazo.invalid"') }).join()).toMatch(/wrangler\.toml trae la audiencia de prueba/);
  });

  it("con la red dicha, exige la lista de variables de esa red: si wrangler no la imprime, no se miró nada", () => {
    expect(revisarArmado({ ...LIMPIO, red: "testnet" })).toEqual([]);
    expect(revisarArmado({ ...LIMPIO, red: "mainnet" }).join()).toMatch(/no trae la lista de variables con env\.RED de mainnet/);
    expect(revisarArmado({ ...LIMPIO, salida: "--dry-run: exiting now.", red: "testnet" }).join()).toMatch(/no trae la lista de variables/);
  });

  it.each(["OTRO_TOKEN", "MI_CLAVE", "API_KEY", "JWK_DE_PRUEBA", "UN_SECRETO", "PASSWORD"])("marca %s como variable aunque no esté en la lista de secretos", (nombre) => {
    expect(revisarArmado({ ...LIMPIO, salida: `${LIMPIO.salida}\nenv.${nombre} ("x")   Environment Variable` }).join()).toMatch(new RegExp(`${nombre} parece un secreto`));
  });

  it("un secreto cargado como secreto, no como variable, no es problema", () => {
    expect(revisarArmado({ ...LIMPIO, salida: `${LIMPIO.salida}\nenv.CLAVE_SELLADORAS ("(hidden)")   Secret` })).toEqual([]);
  });

  it("las semillas se reconocen por su suma de control, no por su forma", () => {
    const buena = Keypair.random().secret();
    const mala = `${buena.slice(0, -1)}${buena.endsWith("A") ? "B" : "A"}`;
    expect(semillasEn(`${buena} ${mala}`)).toEqual([buena]);
  });
});

describe("el armado con la raíz, la casa y el portero inyectados", () => {
  /**
   * Carpetas propias de la prueba: una raíz y una casa vacías (dónde se busca wrangler), el portero con una copia del
   * wrangler.toml de verdad, la carpeta del armado y un entorno sin WRANGLER_JS ni la memoria de npx. Nada depende de lo que
   * tenga esta máquina, y nada queda en el repositorio.
   */
  const preparar = () => {
    const c = mkdtempSync(join(tmpdir(), "armado-raiz-"));
    carpetas.push(c);
    const raiz = join(c, "raiz");
    const portero = join(c, "portero");
    for (const d of [raiz, join(c, "casa"), portero]) mkdirSync(d);
    copyFileSync(join(AQUI, "..", "wrangler.toml"), join(portero, "wrangler.toml"));
    const dicho = [];
    const opciones = { portero, raiz, casa: join(c, "casa"), entorno: { PATH: process.env.PATH ?? "", SystemRoot: process.env.SystemRoot ?? "" }, carpeta: join(c, "armado"), decir: (t) => dicho.push(t), avisar: (t) => dicho.push(t) };
    /** Un wrangler de mentira en la raíz inyectada, con el código que se le pase. */
    const conWrangler = (codigo) => {
      const bin = join(raiz, "node_modules", "wrangler", "bin");
      mkdirSync(bin, { recursive: true });
      writeFileSync(join(bin, "wrangler.js"), codigo);
    };
    return { c, opciones, dicho: () => dicho.join("\n"), conWrangler };
  };

  it("sin wrangler sale con 2 (no se pudo armar), no con 1 (algo apareció)", () => {
    const { opciones, dicho } = preparar();
    expect(armarElPortero(opciones)).toBe(2);
    expect(dicho()).toMatch(/testnet: no se pudo armar en seco: No hay wrangler a mano/);
    expect(dicho()).toMatch(/mainnet: no se pudo armar en seco: No hay wrangler a mano/);
  });

  it("busca wrangler en la raíz inyectada, no en la de esta máquina", () => {
    const { opciones, dicho, conWrangler } = preparar();
    conWrangler('console.log("wrangler de la raiz inyectada");\n');
    expect(armarElPortero(opciones)).toBe(2);
    expect(dicho()).toMatch(/testnet: wrangler no armó en seco \(salió con 0\)\. Lo que dijo:\nwrangler de la raiz inyectada/);
  });

  it("si wrangler falla, lo que dijo se muestra tapado: ni semillas, ni sesiones, ni tokens, ni valores de los archivos de prueba", () => {
    const { opciones, dicho, conWrangler } = preparar();
    const semilla = Keypair.random().secret();
    const deDevVars = "admin-de-la-maquina-0123456789";
    writeFileSync(join(opciones.portero, ".dev.vars"), `ADMIN_TOKEN=${deDevVars}\n`);
    writeFileSync(join(opciones.portero, ".prueba.json"), JSON.stringify({ worker: semilla }));
    const sesion = "tk1.eyJwIjoxfQ.mac-de-una-sesion";
    conWrangler(`console.error(${JSON.stringify(`X [ERROR] env.CLAVE (${semilla}) no vale; ADMIN_TOKEN=${deDevVars}; Authorization: Bearer ${sesion}`)});\nprocess.exit(1);\n`);
    expect(armarElPortero(opciones)).toBe(2);
    const t = dicho();
    expect(t).toMatch(/testnet: wrangler no armó en seco \(salió con 1\)\. Lo que dijo:\nX \[ERROR\] env\.CLAVE \(\[secreto\]\) no vale/);
    for (const x of [semilla, deDevVars, sesion]) expect(t, x).not.toContain(x);
  });

  it("con el toml fuera de la lista blanca sale con 1, sin correr wrangler", () => {
    const { c, opciones, dicho, conWrangler } = preparar();
    const marca = join(c, "wrangler-corrio");
    conWrangler(`require("node:fs").writeFileSync(${JSON.stringify(marca)}, "");\n`);
    const ruta = join(opciones.portero, "wrangler.toml");
    const malo = readFileSync(ruta, "utf8").replace('main = "src/index.ts"', 'main = "src/index.ts"\nbuild = { command = "node otro.mjs" }');
    expect(malo).toContain("build = {");
    writeFileSync(ruta, malo);
    expect(armarElPortero(opciones)).toBe(1);
    expect(dicho()).toMatch(/FALLA el wrangler\.toml del portero trae lo que no está permitido: la clave build en el primer nivel/);
    expect(existsSync(marca)).toBe(false);
  });
});

describe("los secretos de la máquina", () => {
  it("salen de .prueba.json y de .dev.vars, sin las cuentas públicas ni los textos cortos", () => {
    const c = mkdtempSync(join(tmpdir(), "armado-secretos-"));
    carpetas.push(c);
    const s = Keypair.random();
    writeFileSync(join(c, ".prueba.json"), JSON.stringify({ aviso: "SOLO TESTNET", patrocinadora: s.publicKey(), worker: s.secret(), adminToken: "f".repeat(48), llave: { selladoras: { clave: "x".repeat(56) } } }));
    writeFileSync(join(c, ".dev.vars"), `# comentario\nCLAVE_PATROCINADOR=${s.secret()}\nOTRO="${"z".repeat(30)}"\nCORTO=abc\n`);
    const v = secretosDeLaMaquina(c);
    expect(v).toContain(s.secret());
    expect(v).toContain("f".repeat(48));
    expect(v).toContain("x".repeat(56));
    expect(v).toContain("z".repeat(30));
    expect(v).not.toContain(s.publicKey());
    expect(v).not.toContain("SOLO TESTNET");
    expect(v).not.toContain("abc");
  });
});
