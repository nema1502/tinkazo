// El armado en seco de la sala (armado.mjs), con un wrangler de mentira: su wrangler.toml de verdad pasa, y lo que no puede ir no.
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it } from "vitest";
import { armarLaSala } from "./armado.mjs";

const TOML = readFileSync(join(dirname(fileURLToPath(import.meta.url)), "..", "wrangler.toml"), "utf8").replace(/\r\n/g, "\n");
const carpetas = [];
afterEach(() => {
  while (carpetas.length) rmSync(carpetas.pop(), { recursive: true, force: true });
});

/** Arma la sala con `toml` y un wrangler que lista `variables` y deja `codigo` armado. Todo en una carpeta propia. */
function armar({ toml = TOML, variables = ["PORTERO_URL"], codigo = "export default {}" } = {}) {
  const c = mkdtempSync(join(tmpdir(), "armado-sala-"));
  carpetas.push(c);
  const servicio = join(c, "servicio");
  const bin = join(c, "raiz", "node_modules", "wrangler", "bin");
  for (const d of [servicio, join(c, "casa"), bin]) mkdirSync(d, { recursive: true });
  writeFileSync(join(servicio, "wrangler.toml"), toml);
  writeFileSync(join(c, "raiz", "armado.json"), JSON.stringify({ variables, codigo }));
  writeFileSync(
    join(bin, "wrangler.js"),
    `const fs = require("node:fs"), path = require("node:path");
const raiz = path.join(__dirname, "..", "..", "..");
const { variables, codigo } = JSON.parse(fs.readFileSync(path.join(raiz, "armado.json"), "utf8"));
const args = process.argv.slice(2);
fs.writeFileSync(path.join(raiz, "corrio.json"), JSON.stringify(args));
const outdir = args[args.indexOf("--outdir") + 1];
fs.mkdirSync(outdir, { recursive: true });
fs.writeFileSync(path.join(outdir, "index.js"), codigo);
for (const v of variables) console.log("env." + v + ' ("x")      Environment Variable');
console.log("--dry-run: exiting now.");
`,
  );
  const dicho = [];
  const salida = armarLaSala({
    servicio,
    raiz: join(c, "raiz"),
    casa: join(c, "casa"),
    entorno: { PATH: process.env.PATH ?? "", SystemRoot: process.env.SystemRoot ?? "" },
    carpeta: join(c, "armado"),
    decir: (t) => dicho.push(t),
    avisar: (t) => dicho.push(t),
  });
  const corrio = join(c, "raiz", "corrio.json");
  return { salida, dicho: dicho.join("\n"), args: existsSync(corrio) ? JSON.parse(readFileSync(corrio, "utf8")) : null };
}

describe("el armado en seco de la sala", () => {
  it("con su wrangler.toml de verdad sale limpia, en seco y sin ningún entorno", () => {
    const r = armar();
    expect(r.dicho).toMatch(/^sala: 1 archivos, .*, limpio\nLa sala que se despliega sale limpia\.$/);
    expect(r.salida).toBe(0);
    expect(r.args.slice(0, 2)).toEqual(["deploy", "--dry-run"]);
    expect(r.args).not.toContain("--env");
  });

  it.each([
    ["otro programa", 'main = "src/index.ts"', 'main = "prueba-local/entrada.mjs"'],
    ["un build, que correría su comando", 'main = "src/index.ts"', 'main = "src/index.ts"\nbuild = { command = "node otro.mjs" }'],
    ["un entorno", "[vars]", '[env.otro]\nname = "x"\n\n[vars]'],
  ])("con %s en el toml sale con 1, sin correr wrangler", (_, de, a) => {
    const toml = TOML.replace(de, a);
    expect(toml).not.toBe(TOML);
    const r = armar({ toml });
    expect(r.salida).toBe(1);
    expect(r.dicho).toMatch(/FALLA el wrangler\.toml de la sala trae lo que no está permitido/);
    expect(r.args).toBeNull();
  });

  it.each(["SALA_SECRETO", "POLLAR_SECRETO", "CAMPANAS_LLAVE_AUTO", "LLAVE_CAMPANAS_PRUEBA", "VIDA_PRUEBA_MS"])("%s escrita como variable es una falla", (nombre) => {
    const r = armar({ variables: ["PORTERO_URL", nombre] });
    expect(r.salida).toBe(1);
    expect(r.dicho).toContain(`FALLA ${nombre} está escrita como variable`);
  });

  it("lo de la corrida local adentro del código es una falla, y sin la lista de variables no se miró nada", () => {
    expect(armar({ codigo: 'fetch("/__prueba/salidas")' }).dicho).toMatch(/FALLA index\.js trae las rutas __prueba/);
    expect(armar({ variables: [] }).dicho).toMatch(/FALLA lo que dijo wrangler no trae la lista de variables con env\.PORTERO_URL/);
  });
});
