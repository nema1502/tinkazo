import { spawn } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
  DEL_SISTEMA,
  archivosEnvDe,
  argumentosDeDev,
  armarEnSeco,
  armarToml,
  VERSION_DE_WRANGLER,
  buscarWrangler,
  entornoDeWrangler,
  apagarYEsperar,
  colgantesEnWindows,
  cortarVerificadosEnWindows,
  descendientesEnWindows,
  levantarWrangler,
  procesosEnWindows,
  revisarArgumentosDeArmado,
  revisarArgumentosDeDev,
  revisarTomlContra,
  versionDe,
  revisarTomlDeCorrida,
  seguirProceso,
  textoDevVars,
  textoToml,
} from "./wrangler-local.mjs";
import { configuracionDePrueba } from "../../workers/sala/prueba-local/servidor.mjs";

const carpetas = [];
const temporal = () => {
  const c = mkdtempSync(join(tmpdir(), "wrangler-local-"));
  carpetas.push(c);
  return c;
};
afterEach(() => {
  while (carpetas.length) rmSync(carpetas.pop(), { recursive: true, force: true });
});

const FORZADAS = ["HOME", "USERPROFILE", "XDG_CONFIG_HOME", "WRANGLER_SEND_METRICS", "CLOUDFLARE_LOAD_DEV_VARS_FROM_DOT_ENV", "WRANGLER_CI_DISABLE_CONFIG_WATCHING", "NO_UPDATE_NOTIFIER", "CI", "FORCE_COLOR"];

describe("el entorno de wrangler es una lista blanca", () => {
  const sucio = {
    PATH: "/usr/bin",
    SystemRoot: "C:\\Windows",
    TEMP: "C:\\tmp",
    HOME: "/home/alguien",
    USERPROFILE: "C:\\Users\\alguien",
    APPDATA: "C:\\Users\\alguien\\AppData\\Roaming",
    CLOUDFLARE_API_TOKEN: "token-de-verdad",
    CLOUDFLARE_ACCOUNT_ID: "cuenta",
    CLOUDFLARE_ENV: "mainnet",
    CLOUDFLARE_INCLUDE_PROCESS_ENV: "true",
    CLOUDFLARE_LOAD_DEV_VARS_FROM_DOT_ENV: "true",
    CLOUDFLARE_API_KEY: "llave",
    WRANGLER_LOG: "debug",
    NODE_OPTIONS: "--require ./algo.cjs",
    POLLAR_SECRETO: "secreto",
    SESION_SECRETO: "otro-secreto",
    VITE_GOOGLE_CLIENT_ID: "cliente",
    HTTPS_PROXY: "http://proxy",
  };
  const env = entornoDeWrangler({ entorno: sucio, perfil: "/corrida/perfil" });

  it("pasa solo variables del sistema de la lista y las que fija la corrida", () => {
    for (const k of Object.keys(env)) expect(DEL_SISTEMA.includes(k) || FORZADAS.includes(k), k).toBe(true);
    expect(env.PATH).toBe("/usr/bin");
    expect(env.SystemRoot).toBe("C:\\Windows");
  });

  it("nunca una variable de Cloudflare, de wrangler, de Node, del sitio ni un secreto", () => {
    for (const k of ["CLOUDFLARE_API_TOKEN", "CLOUDFLARE_ACCOUNT_ID", "CLOUDFLARE_ENV", "CLOUDFLARE_INCLUDE_PROCESS_ENV", "CLOUDFLARE_API_KEY", "WRANGLER_LOG", "NODE_OPTIONS", "POLLAR_SECRETO", "SESION_SECRETO", "VITE_GOOGLE_CLIENT_ID", "HTTPS_PROXY"]) {
      expect(env, k).not.toHaveProperty(k);
    }
    expect(JSON.stringify(env)).not.toMatch(/token-de-verdad|secreto|cliente/);
  });

  it("apaga la lectura de los .env para las variables del Worker, aunque quien corre la tenga prendida", () => {
    expect(env.CLOUDFLARE_LOAD_DEV_VARS_FROM_DOT_ENV).toBe("false");
  });

  it("apaga la recarga por cambios del toml: wrangler no vuelve a leer el .dev.vars, que se borra apenas arranca", () => {
    expect(env.WRANGLER_CI_DISABLE_CONFIG_WATCHING).toBe("true");
  });

  it("wrangler corre con un perfil propio: no encuentra la sesión de Cloudflare de la máquina", () => {
    expect(env.HOME).toBe("/corrida/perfil");
    expect(env.USERPROFILE).toBe("/corrida/perfil");
    expect(env.XDG_CONFIG_HOME).toBe(join("/corrida/perfil", "config"));
    expect(() => entornoDeWrangler({ entorno: sucio })).toThrow(/perfil/);
  });
});

describe("nunca en remoto: los argumentos salen de una lista blanca", () => {
  const buenos = argumentosDeDev({ config: "C:\\x\\wrangler.portero.toml", puerto: 9711, inspector: 9712, persistir: "C:\\x\\almacen" });

  it("los que arma la corrida pasan, con --local y la dirección 127.0.0.1", () => {
    expect(() => revisarArgumentosDeDev(buenos)).not.toThrow();
    expect(buenos).toContain("--local");
    expect(buenos[buenos.indexOf("--ip") + 1]).toBe("127.0.0.1");
    expect(buenos.join(" ")).not.toContain("\\");
  });

  it.each([
    ["--remote"],
    ["-r"],
    ["--tunnel"],
    ["--tunnel-name", "x"],
    ["--env", "mainnet"],
    ["-e", "mainnet"],
    ["--var", "LLAVE:1"],
    ["--routes", "p.tinkazo.app"],
    ["--host", "p.tinkazo.app"],
    ["--local-upstream", "p.tinkazo.app"],
    ["--x-remote-bindings"],
    ["--experimental-remote-bindings"],
    ["--env-file", ".env.local"],
  ])("se niega con %s", (...extra) => {
    expect(() => revisarArgumentosDeDev([...buenos, ...extra])).toThrow(/no está en la lista/);
  });

  it("se niega a abrir el servidor fuera de esta máquina o sin --local", () => {
    const abierto = buenos.map((a, i) => (buenos[i - 1] === "--ip" ? "0.0.0.0" : a));
    expect(() => revisarArgumentosDeDev(abierto)).toThrow();
    expect(() => revisarArgumentosDeDev(buenos.filter((a) => a !== "--local"))).toThrow(/--local/);
    expect(() => revisarArgumentosDeDev(["deploy", ...buenos.slice(1)])).toThrow();
  });

  it("el armado es solo en seco, con su carpeta de salida y a lo sumo el entorno de la red principal", () => {
    const seco = ["deploy", "--dry-run", "--config", "C:/x/wrangler.toml", "--outdir", "C:/x/salida"];
    expect(() => revisarArgumentosDeArmado(seco)).not.toThrow();
    expect(() => revisarArgumentosDeArmado([...seco, "--env", "mainnet"])).not.toThrow();
    expect(() => revisarArgumentosDeArmado(seco.filter((a) => a !== "--dry-run"))).toThrow(/en seco/);
    expect(() => revisarArgumentosDeArmado([...seco, "--env", "staging"])).toThrow();
    expect(() => revisarArgumentosDeArmado([...seco, "--remote"])).toThrow();
    expect(() => revisarArgumentosDeArmado([...seco, "--env-file", ".env.local"])).toThrow();
    expect(() => revisarArgumentosDeArmado(["deploy", "--config", "C:/x/wrangler.toml", "--outdir", "C:/x/salida"])).toThrow();
  });
});

describe("el toml de una corrida", () => {
  const base = {
    nombre: "tinkazo-patrocinio-prueba-local",
    main: "C:\\repo\\workers\\patrocinio\\prueba-local\\entrada.mjs",
    compatibilidad: "2026-09-01",
    objetos: [{ name: "PATROCINIO", class_name: "Patrocinio" }],
    migraciones: [{ tag: "v1", new_sqlite_classes: ["Patrocinio"] }],
    vars: { RED: "testnet", LLAVE: "1", CON_COMILLAS: 'a"b\\c' },
  };

  it("se arma desde cero, sin cuenta, rutas ni dominio, con las rutas en barras normales y los valores escapados", () => {
    const toml = armarToml(base);
    expect(toml).toContain('main = "C:/repo/workers/patrocinio/prueba-local/entrada.mjs"');
    expect(toml).toContain("workers_dev = false");
    expect(toml).toContain('CON_COMILLAS = "a\\"b\\\\c"');
    expect(toml).not.toMatch(/account_id|routes|custom_domain|\[env/);
    expect(() => revisarTomlDeCorrida(toml)).not.toThrow();
  });

  it("no acepta un valor con salto de línea ni un nombre de variable raro", () => {
    expect(() => armarToml({ ...base, vars: { A: "uno\n[env.mainnet]" } })).toThrow(/salto/);
    expect(() => armarToml({ ...base, vars: { "a-b": "x" } })).toThrow(/nombre/);
    expect(() => textoToml("x\ry")).toThrow();
  });

  // Lo de arriba va antes de la primera sección; lo demás, al final (dentro de [vars] o en su propia sección).
  const arriba = (linea) => armarToml(base).replace('workers_dev = false\n', `workers_dev = false\n${linea}\n`);
  const alFinal = (linea) => `${armarToml(base)}\n${linea}\n`;
  it.each([
    ["la cuenta", arriba('account_id = "d97c"'), /la clave account_id en el primer nivel/],
    ["la cuenta con la clave entre comillas", arriba('"account_id" = "d97c"'), /no es una clave simple/],
    ["rutas en una tabla en línea", arriba('routes = [{ pattern = "p.tinkazo.app", custom_domain = true }]'), /la clave routes/],
    ["un entorno", alFinal('[env.mainnet]\nname = "x"'), /la sección "\[env\.mainnet\]"/],
    ["un entorno con espacios dentro de los corchetes", alFinal('[ env.mainnet ]\nname = "x"'), /la sección "\[ env\.mainnet \]"/],
    ["un entorno con el nombre entre comillas", alFinal('["env"]\nname = "x"'), /la sección/],
    ["un entorno con claves con puntos", arriba('env.mainnet.name = "x"'), /no es una clave simple/],
    ["workers_dev prendido", armarToml(base).replace("workers_dev = false", "workers_dev = true"), /el valor de workers_dev/],
    ["la sección [dev] en línea", arriba('dev = { ip = "0.0.0.0" }'), /la clave dev/],
    ["la sección [dev]", alFinal('[dev]\nip = "0.0.0.0"'), /la sección "\[dev\]"/],
    ["un enlace a otro Worker desde un objeto", armarToml(base).replace('class_name = "Patrocinio"', 'class_name = "Patrocinio"\nscript_name = "otro"'), /la clave script_name/],
    ["un enlace que sale de la máquina", alFinal('[[services]]\nbinding = "S"'), /la sección "\[\[services\]\]"/],
    ["un enlace remoto", alFinal('[[kv_namespaces]]\nbinding = "K"\nremote = true'), /la sección "\[\[kv_namespaces\]\]"/],
    ["una variable que no es texto", alFinal('ALGO = { a = 1 }'), /el valor de ALGO/],
    ["una variable en varias líneas", alFinal('ALGO = """\nvarias\n"""'), /el valor de ALGO/],
  ])("se niega con %s", (_, toml, motivo) => {
    expect(() => revisarTomlDeCorrida(toml)).toThrow(motivo);
  });

  it("no muestra los valores en lo que dice", () => {
    expect(() => revisarTomlDeCorrida(arriba('account_id = "valor-que-no-se-muestra"'))).toThrow(expect.objectContaining({ message: expect.not.stringContaining("valor-que-no-se-muestra") }));
  });

  it("el mismo lector con otra lista: un texto exacto, verdadero o falso, y las rutas solo en su forma", () => {
    const lista = { "": { main: { exacto: "src/index.ts" }, routes: "ruta" }, "[observability]": { enabled: "booleano" } };
    const pasa = (t) => expect(() => revisarTomlContra(t, lista, "el de prueba"), t).not.toThrow();
    const noPasa = (t) => expect(() => revisarTomlContra(t, lista, "el de prueba"), t).toThrow(/el de prueba trae lo que no está permitido/);
    pasa('main = "src/index.ts" # el de siempre\nroutes = [{ pattern = "p.tinkazo.app", custom_domain = true }]\n[observability]\nenabled = true');
    pasa('routes = [{pattern="a.example",custom_domain=true}, { pattern = "b.example", custom_domain = true }]');
    for (const t of [
      'main = "src/otro.ts"',
      'main = "src/index.tsx"',
      "main = 'src/index.ts'",
      'main = "src/\\u0069ndex.ts"',
      'routes = [{ pattern = "p.tinkazo.app", custom_domain = true, zone_name = "x" }]',
      'routes = [{ pattern = "p.tinkazo.app" }]',
      'routes = { pattern = "p.tinkazo.app", custom_domain = true }',
      'routes = ["p.tinkazo.app"]',
      "[observability]\nenabled = 1",
    ])
      noPasa(t);
  });

  it("el de la sala, hecho de su configuración de verdad, pasa la revisión (lleva el correo, que en local no sale)", () => {
    const toml = configuracionDePrueba({ main: "C:/repo/workers/sala/prueba-local/entrada.mjs", extra: { VIDA_PRUEBA_MS: "600000" } });
    expect(() => revisarTomlDeCorrida(toml)).not.toThrow();
    expect(toml).toContain("[[send_email]]");
  });

  it("los secretos van a .dev.vars, uno por línea, solo con caracteres que el lector de wrangler lee tal cual", () => {
    const texto = textoDevVars({ SESION_SECRETO: "abc-_=", CLAVE: "SABCDEF234567", LISTA: "GAAA,GBBB" });
    expect(texto).toContain('SESION_SECRETO="abc-_="\n');
    expect(texto).toContain('LISTA="GAAA,GBBB"\n');
    for (const malo of ['x"y', "a\\b", "a#b", "a b", "$OTRA", "uno\ndos"]) expect(() => textoDevVars({ OTRO: malo }), malo).toThrow(/base64url/);
    expect(() => textoDevVars({ "mal nombre": "x" })).toThrow();
  });
});

describe("ningún .env en la carpeta de la corrida", () => {
  it("los encuentra a todos: .env, .env.local y cualquier .env.<algo>", () => {
    const c = temporal();
    for (const f of [".env", ".env.local", ".env.mainnet", ".dev.vars", "wrangler.toml"]) writeFileSync(join(c, f), "X=1\n");
    expect(archivosEnvDe(c).sort()).toEqual([".env", ".env.local", ".env.mainnet"]);
    expect(archivosEnvDe(join(c, "no-existe"))).toEqual([]);
  });

  it("con un .env.local en la carpeta, ni la corrida ni el armado arrancan (antes de buscar wrangler)", async () => {
    const c = temporal();
    writeFileSync(join(c, ".env.local"), "CLOUDFLARE_API_TOKEN=x\n");
    const toml = armarToml({ nombre: "x", main: "x.mjs", compatibilidad: "2026-09-01" });
    await expect(levantarWrangler({ toml, carpeta: c, persistir: join(c, "almacen"), entorno: { PATH: "" } })).rejects.toThrow(/\.env\.local/);
    expect(() => armarEnSeco({ config: join(c, "wrangler.toml"), outdir: join(c, "salida"), carpeta: c, entorno: { PATH: "" } })).toThrow(/\.env\.local/);
  });
});

/**
 * Un wrangler de mentira: anota desde qué carpeta arrancó, qué variables recibió (los nombres, y el valor de algunas que no son
 * secretas) y con qué argumentos. Con `dev` deja eso en un archivo de su carpeta y abre el puerto pedido; con `deploy` lo
 * imprime.
 */
const WRANGLER_DE_MENTIRA = `
import { createServer } from "node:http";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
const args = process.argv.slice(2);
const e = process.env;
const devVars = join(process.cwd(), ".dev.vars");
// Del .dev.vars, solo los nombres: como wrangler, lo lee al arrancar.
const secretos = existsSync(devVars) ? [...readFileSync(devVars, "utf8").matchAll(/^([A-Z_][A-Z0-9_]*)=/gm)].map((m) => m[1]) : null;
const info = { cwd: process.cwd(), nombres: Object.keys(e), home: e.HOME, perfil: e.USERPROFILE, dotenv: e.CLOUDFLARE_LOAD_DEV_VARS_FROM_DOT_ENV, recarga: e.WRANGLER_CI_DISABLE_CONFIG_WATCHING, secretos, args };
if (args[0] === "dev") {
  writeFileSync(join(process.cwd(), "info-de-mentira.json"), JSON.stringify(info));
  createServer((req, res) => res.end("ok")).listen(Number(args[args.indexOf("--port") + 1]), "127.0.0.1");
} else {
  console.log(JSON.stringify(info));
  console.log("--dry-run: exiting now.");
}
`;

describe("wrangler arranca parado en la carpeta de la corrida", () => {
  const mismaRuta = (a, b) => {
    const n = (x) => realpathSync.native(x).toLowerCase();
    return n(a) === n(b);
  };
  const preparar = () => {
    const c = temporal();
    const falso = join(c, "wrangler-de-mentira.mjs");
    writeFileSync(falso, WRANGLER_DE_MENTIRA);
    // Un .env.local en la carpeta de arriba de la corrida: no puede entrar por ningún lado.
    writeFileSync(join(c, ".env.local"), "CANARIO_DEL_ANCESTRO=1\nCLOUDFLARE_API_TOKEN=x\n");
    const entorno = { ...Object.fromEntries(DEL_SISTEMA.filter((k) => process.env[k] !== undefined).map((k) => [k, process.env[k]])), WRANGLER_JS: falso, CLOUDFLARE_API_TOKEN: "no-pasa", CANARIO_DE_QUIEN_CORRE: "no-pasa" };
    return { c, entorno };
  };

  it("wrangler dev: la carpeta de la corrida, el perfil propio y solo las variables de la lista", async () => {
    const { c, entorno } = preparar();
    const carpeta = join(c, "corrida");
    const toml = armarToml({ nombre: "x", main: "x.mjs", compatibilidad: "2026-09-01" });
    const s = await levantarWrangler({ toml, carpeta, persistir: join(carpeta, "almacen"), entorno, esperaMs: 30_000 });
    try {
      const info = JSON.parse(readFileSync(join(carpeta, "info-de-mentira.json"), "utf8"));
      expect(mismaRuta(info.cwd, carpeta)).toBe(true);
      expect(mismaRuta(info.home, join(carpeta, "perfil"))).toBe(true);
      expect(info.dotenv).toBe("false");
      for (const n of ["CLOUDFLARE_API_TOKEN", "CANARIO_DE_QUIEN_CORRE", "CANARIO_DEL_ANCESTRO", "WRANGLER_JS"]) expect(info.nombres, n).not.toContain(n);
      expect(info.args).toEqual(expect.arrayContaining(["dev", "--local", "--ip", "127.0.0.1"]));
    } finally {
      await s.apagar();
    }
  });

  it("el .dev.vars está cuando wrangler arranca y se borra apenas el Worker contesta", async () => {
    const { c, entorno } = preparar();
    const carpeta = join(c, "corrida");
    const toml = armarToml({ nombre: "x", main: "x.mjs", compatibilidad: "2026-09-01" });
    const s = await levantarWrangler({ toml, secretos: { SECRETO_DE_LA_CORRIDA: "abc123" }, carpeta, persistir: join(carpeta, "almacen"), entorno, esperaMs: 30_000 });
    try {
      const info = JSON.parse(readFileSync(join(carpeta, "info-de-mentira.json"), "utf8"));
      expect(info.secretos).toEqual(["SECRETO_DE_LA_CORRIDA"]);
      expect(info.recarga).toBe("true");
      expect(existsSync(join(carpeta, ".dev.vars"))).toBe(false);
    } finally {
      await s.apagar();
    }
  });

  /** Si el proceso `pid` sigue vivo (en Windows y fuera, sin mandarle nada). */
  const vivo = (pid) => {
    try {
      process.kill(pid, 0);
      return true;
    } catch (e) {
      return e?.code === "EPERM";
    }
  };

  it("apagar espera que wrangler termine de verdad: cuando se cumple, el proceso ya no está y su salida se cumplió", async () => {
    const { c, entorno } = preparar();
    const carpeta = join(c, "corrida");
    const toml = armarToml({ nombre: "x", main: "x.mjs", compatibilidad: "2026-09-01" });
    const s = await levantarWrangler({ toml, carpeta, persistir: join(carpeta, "almacen"), entorno, esperaMs: 30_000 });
    expect(vivo(s.pid)).toBe(true);
    let salio = false;
    s.salida.then(() => (salio = true));
    const r = await s.apagar();
    expect(r.terminado).toBe(true);
    expect(salio).toBe(true);
    expect(vivo(s.pid)).toBe(false);
    // Apagar dos veces no le manda nada a nadie: ya terminó.
    expect((await s.apagar()).terminado).toBe(true);
  });

  it.skipIf(process.platform === "win32")("si wrangler no termina con el corte de siempre, se lo corta a la fuerza por su número", async () => {
    const { c, entorno } = preparar();
    const terco = join(c, "wrangler-terco.mjs");
    writeFileSync(terco, `${WRANGLER_DE_MENTIRA}
process.on("SIGTERM", () => {});
`);
    const carpeta = join(c, "corrida");
    const toml = armarToml({ nombre: "x", main: "x.mjs", compatibilidad: "2026-09-01" });
    const s = await levantarWrangler({ toml, carpeta, persistir: join(carpeta, "almacen"), entorno: { ...entorno, WRANGLER_JS: terco }, esperaMs: 30_000 });
    const r = await s.apagar({ esperaMs: 700 });
    expect(r).toEqual({ terminado: true, forzado: true });
    expect(vivo(s.pid)).toBe(false);
  });

  it("cuando apagar se cumple, terminó también lo que el proceso abrió debajo (como workerd, que tiene el almacén)", async () => {
    // Un proceso que abre otro y dice su número: el de abajo no termina solo.
    const abre = 'const c = require("node:child_process").spawn(process.execPath, ["-e", "setInterval(() => {}, 1000)"], { stdio: "ignore" }); console.log(c.pid); setInterval(() => {}, 1000);';
    const hijo = spawn(process.execPath, ["-e", abre], { stdio: ["ignore", "pipe", "ignore"], detached: process.platform !== "win32", windowsHide: true });
    const proceso = seguirProceso(hijo);
    const nieto = await new Promise((listo) => hijo.stdout.once("data", (d) => listo(Number(String(d).trim()))));
    try {
      expect(vivo(nieto)).toBe(true);
      proceso.anotarDebajo();
      const r = await proceso.apagar({ esperaMs: 10_000 });
      expect(r.terminado).toBe(true);
      expect(vivo(hijo.pid)).toBe(false);
      expect(vivo(nieto)).toBe(false);
    } finally {
      for (const p of [nieto, hijo.pid]) if (vivo(p)) process.kill(p, "SIGKILL");
    }
  });

  it("sin la salida del proceso no da por terminado y dice que no terminó", async () => {
    const hijo = spawn(process.execPath, ["-e", "setInterval(() => {}, 1000)"], { stdio: "ignore", detached: process.platform !== "win32", windowsHide: true });
    await new Promise((listo) => hijo.once("spawn", listo));
    const nunca = new Promise(() => {});
    try {
      const r = await apagarYEsperar(hijo.pid, nunca, { esperaMs: 200, forzadoMs: 200 });
      expect(r.terminado).toBe(false);
      expect(r.forzado).toBe(true);
    } finally {
      if (hijo.exitCode === null && hijo.signalCode === null) hijo.kill("SIGKILL");
    }
  });

  /** Un proceso de Node que no termina solo, con la salida como promesa. */
  const quieto = (opciones = {}) => {
    const p = spawn(process.execPath, ["-e", "setInterval(() => {}, 1000)"], { stdio: "ignore", windowsHide: true, ...opciones });
    return { p, salida: new Promise((listo) => p.once("exit", listo)) };
  };
  /**
   * Un proceso que abre otro y dice su número: el de abajo no termina solo. Fuera de Windows, los dos en el grupo del de arriba.
   * En Windows el de abajo nace separado: si no, Node lo ata al de arriba y muere con él, y lo que se prueba es el huérfano.
   */
  const conNieto = async () => {
    const abre = 'const c = require("node:child_process").spawn(process.execPath, ["-e", "setInterval(() => {}, 1000)"], { stdio: "ignore", detached: process.platform === "win32", windowsHide: true }); console.log(c.pid); setInterval(() => {}, 1000);';
    const hijo = spawn(process.execPath, ["-e", abre], { stdio: ["ignore", "pipe", "ignore"], detached: process.platform !== "win32", windowsHide: true });
    const proceso = seguirProceso(hijo);
    const nieto = await new Promise((listo) => hijo.stdout.once("data", (d) => listo(Number(String(d).trim()))));
    return { hijo, proceso, nieto };
  };
  const matarSiVive = (...pids) => {
    for (const p of pids) if (p && vivo(p)) process.kill(p, "SIGKILL");
  };

  it("lo que cuelga de un proceso en Windows: solo desde una raíz verificada, y solo lo nacido después que su padre", () => {
    const mapa = new Map([
      [100, { padre: 1, creado: "50" }],
      [200, { padre: 100, creado: "40" }], // un número de padre reusado: nació antes que el padre
      [300, { padre: 100, creado: "60" }],
      [400, { padre: 300, creado: "70" }],
      [500, { padre: 999, creado: "80" }], // huérfano de una raíz que ya no está
    ]);
    expect(descendientesEnWindows(100, mapa, "50").map((d) => d.pid).sort()).toEqual([300, 400]);
    expect(descendientesEnWindows(100, mapa, "50")).toContainEqual({ pid: 400, creado: "70" });
    // El número 100 es hoy de otro proceso (otra hora de nacimiento): no hay raíz, no se recorre nada.
    expect(descendientesEnWindows(100, mapa, "45")).toEqual([]);
    // Una raíz que ya no está, o sin su hora de nacimiento: tampoco.
    expect(descendientesEnWindows(999, mapa, "10")).toEqual([]);
    expect(descendientesEnWindows(100, mapa, null)).toEqual([]);
    expect(descendientesEnWindows(100, null, "50")).toBeNull();
  });

  it("si la raíz ya salió y lo que abrió sigue vivo, el apagado corta lo anotado por su número y su hora de nacimiento", async () => {
    const { hijo, proceso, nieto } = await conNieto();
    try {
      proceso.anotarDebajo();
      // Muere solo el de arriba: lo de abajo queda huérfano y vivo.
      process.kill(hijo.pid, "SIGKILL");
      await proceso.salida;
      expect(vivo(nieto)).toBe(true);
      const r = await proceso.apagar({ esperaMs: 10_000 });
      expect(r.terminado).toBe(true);
      expect(vivo(nieto)).toBe(false);
    } finally {
      matarSiVive(nieto, hijo.pid);
    }
  });

  it("con la raíz viva, lo que cuelga de ella se lee antes de cortarla: sin nada anotado, igual se corta", async () => {
    const { hijo, proceso, nieto } = await conNieto();
    try {
      // Sin anotarDebajo: lo único que lo encuentra es la lista leída antes de cortar la raíz.
      const r = await proceso.apagar({ esperaMs: 10_000 });
      expect(r.terminado, r.aviso).toBe(true);
      expect(vivo(hijo.pid)).toBe(false);
      expect(vivo(nieto)).toBe(false);
    } finally {
      matarSiVive(nieto, hijo.pid);
    }
  });

  it("el orden del corte en Windows: la lista primero, después la raíz por su manejador, después lo de abajo verificado", async () => {
    const pasos = [];
    const mapa = new Map([
      [100, { padre: 1, creado: "50" }],
      [300, { padre: 100, creado: "60" }],
    ]);
    const anotado = [];
    await apagarYEsperar(100, Promise.resolve(), {
      windows: true,
      raizCreada: "50",
      leerProcesos: () => (pasos.push("lista"), mapa),
      cortarRaiz: () => pasos.push("raíz"),
      cortarVerificados: (lista) => (pasos.push(`abajo ${lista.map((d) => d.pid).join(",")}`), {}),
      anotar: (lista) => anotado.push(...lista),
      vivo: () => true,
      esperaMs: 100,
      forzadoMs: 100,
    });
    expect(pasos.slice(0, 3)).toEqual(["lista", "raíz", "abajo 300"]);
    expect(anotado).toContainEqual({ pid: 300, creado: "60" });
  });

  it("solo se descubre debajo de un padre verificado vivo en la misma lectura; lo de un padre ausente o reusado es dudoso", () => {
    const mapa = new Map([
      [100, { padre: 1, creado: "50" }], // la raíz, viva y con su hora
      [300, { padre: 100, creado: "60" }],
      [400, { padre: 300, creado: "70" }], // nieta, debajo de una hija descubierta en esta lectura
      [200, { padre: 100, creado: "40" }], // nacida antes que la raíz: de otro con ese número
      [700, { padre: 600, creado: "90" }], // hija de 600, que ya no está en la lista: no se puede saber de quién es
      [800, { padre: 500, creado: "95" }], // hija de 500, cuyo número es hoy de otro proceso (nacido en 92)
      [500, { padre: 2, creado: "92" }],
      [910, { padre: 900, creado: "99" }], // hija de 900, anotado y ausente, pero ya anotada con su misma hora: no es dudosa
    ]);
    const r = colgantesEnWindows(mapa, [
      { pid: 100, creado: "50" },
      { pid: 600, creado: "80" },
      { pid: 500, creado: "81" },
      { pid: 900, creado: "85" },
      { pid: 910, creado: "99" },
    ]);
    expect(r.colgantes.map((d) => d.pid).sort()).toEqual([300, 400]);
    expect(r.dudosos.map((d) => d.pid).sort()).toEqual([700, 800]);
  });

  it("si la raíz sigue viva al releer, lo que nació mientras tanto se descubre y se corta", async () => {
    const raiz = quieto();
    const nuevo = quieto();
    try {
      let lecturas = 0;
      // Antes del corte, la raíz sin nada debajo; al releer, la raíz todavía vive (el corte no es instantáneo) con un hijo nuevo.
      const antes = new Map([[raiz.p.pid, { padre: 1, creado: "100" }]]);
      const despues = new Map([
        [raiz.p.pid, { padre: 1, creado: "100" }],
        [nuevo.p.pid, { padre: raiz.p.pid, creado: "150" }],
      ]);
      const cortados = [];
      const r = await apagarYEsperar(raiz.p.pid, raiz.salida, {
        windows: true,
        raizCreada: "100",
        leerProcesos: () => (++lecturas === 1 ? antes : despues),
        cortarRaiz: () => raiz.p.kill("SIGKILL"),
        cortarVerificados: (lista) => {
          for (const d of lista) {
            cortados.push(d.pid);
            process.kill(d.pid, "SIGKILL");
          }
          return Object.fromEntries(lista.map((d) => [d.pid, "cortado"]));
        },
        esperaMs: 5_000,
        forzadoMs: 300,
      });
      expect(r, r.aviso).toEqual({ terminado: true, forzado: false });
      expect(cortados).toEqual([nuevo.p.pid]);
      await nuevo.salida;
      expect(vivo(nuevo.p.pid)).toBe(false);
    } finally {
      matarSiVive(nuevo.p.pid, raiz.p.pid);
    }
  });

  it("con la raíz ya muerta, un hijo nacido después que ella con el padre ausente no se corta: va a dudosos y no se da por terminado", async () => {
    const raiz = quieto();
    const posterior = quieto();
    try {
      let lecturas = 0;
      // Al releer, la raíz ya no está, y aparece un proceso que dice tenerla de padre: puede ser un huérfano de la corrida o el
      // hijo de un proceso ajeno que reusó ese número y ya murió. No hay forma de saberlo: no se toca.
      const antes = new Map([[raiz.p.pid, { padre: 1, creado: "100" }]]);
      const despues = new Map([[posterior.p.pid, { padre: raiz.p.pid, creado: "150" }]]);
      const cortados = [];
      const r = await apagarYEsperar(raiz.p.pid, raiz.salida, {
        windows: true,
        raizCreada: "100",
        leerProcesos: () => (++lecturas === 1 ? antes : despues),
        cortarRaiz: () => raiz.p.kill("SIGKILL"),
        cortarVerificados: (lista) => (cortados.push(...lista.map((d) => d.pid)), Object.fromEntries(lista.map((d) => [d.pid, "cortado"]))),
        esperaMs: 5_000,
        forzadoMs: 300,
      });
      expect(cortados).toEqual([]);
      expect(r.terminado).toBe(false);
      expect(r.aviso).toMatch(new RegExp(`el proceso ${posterior.p.pid} cuelga de un proceso de la corrida que ya no está vivo`));
      expect(vivo(posterior.p.pid)).toBe(true);
    } finally {
      matarSiVive(posterior.p.pid, raiz.p.pid);
    }
  });

  it("un número de la corrida reusado por un proceso ajeno que ya murió dejando un hijo vivo: el hijo no se corta", async () => {
    const raiz = quieto();
    const hijoDelAjeno = quieto();
    try {
      // workerd (anotado, 200) murió; su número lo tomó un proceso ajeno (300), que abrió un hijo (310) y murió también. En la
      // lista queda solo el hijo, que dice tener de padre al número de workerd.
      const workerd = { pid: 424_242, creado: "200" };
      const mapa = new Map([
        [raiz.p.pid, { padre: 1, creado: "100" }],
        [hijoDelAjeno.p.pid, { padre: workerd.pid, creado: "310" }],
      ]);
      const cortados = [];
      const r = await apagarYEsperar(raiz.p.pid, raiz.salida, {
        windows: true,
        raizCreada: "100",
        conocidos: () => [workerd],
        leerProcesos: () => mapa,
        cortarRaiz: () => raiz.p.kill("SIGKILL"),
        cortarVerificados: (lista) => (cortados.push(...lista.map((d) => d.pid)), Object.fromEntries(lista.map((d) => [d.pid, "cortado"]))),
        esperaMs: 5_000,
        forzadoMs: 300,
      });
      expect(cortados).toEqual([]);
      expect(r.terminado).toBe(false);
      expect(r.aviso).toMatch(new RegExp(`el proceso ${hijoDelAjeno.p.pid} cuelga de un proceso de la corrida`));
      expect(vivo(hijoDelAjeno.p.pid)).toBe(true);
    } finally {
      matarSiVive(hijoDelAjeno.p.pid, raiz.p.pid);
    }
  });

  it("un corte que da otro o no-esta quiere decir que lo de la corrida ya terminó: no avisa ni deja de dar por terminado", async () => {
    for (const que of ["otro", "no-esta"]) {
      // El número sigue vivo, pero es de otro proceso: no es asunto de la corrida.
      const r = await apagarYEsperar(100, Promise.resolve(), {
        windows: true,
        raizCreada: "50",
        leerProcesos: () =>
          new Map([
            [100, { padre: 1, creado: "50" }],
            [300, { padre: 100, creado: "60" }],
          ]),
        cortarRaiz: () => {},
        cortarVerificados: (lista) => Object.fromEntries(lista.map((d) => [d.pid, que])),
        vivo: (n) => n === 300,
        esperaMs: 300,
        forzadoMs: 300,
      });
      expect(r, que).toEqual({ terminado: true, forzado: false });
    }
  });

  it("si siguen naciendo procesos debajo pasado el tope de lecturas, no se da por terminado", async () => {
    let lecturas = 0;
    const r = await apagarYEsperar(100, Promise.resolve(), {
      windows: true,
      raizCreada: "50",
      // Cada lectura trae un hijo nuevo de la raíz.
      leerProcesos: () => {
        lecturas++;
        return new Map([
          [100, { padre: 1, creado: "50" }],
          [1000 + lecturas, { padre: 100, creado: String(60 + lecturas) }],
        ]);
      },
      cortarRaiz: () => {},
      cortarVerificados: (lista) => Object.fromEntries(lista.map((d) => [d.pid, "cortado"])),
      vivo: () => false,
      rondas: 2,
      esperaMs: 100,
      forzadoMs: 100,
    });
    expect(r.terminado).toBe(false);
    expect(r.aviso).toMatch(/siguieron naciendo procesos debajo de wrangler después de 2 lecturas/);
  });

  it("uno que no se pudo cortar y sigue vivo va al aviso con su número y su motivo", async () => {
    const raiz = quieto();
    const terco = quieto();
    try {
      const mapa = new Map([
        [raiz.p.pid, { padre: 1, creado: "100" }],
        [terco.p.pid, { padre: raiz.p.pid, creado: "150" }],
      ]);
      const r = await apagarYEsperar(raiz.p.pid, raiz.salida, {
        windows: true,
        raizCreada: "100",
        leerProcesos: () => mapa,
        cortarRaiz: () => raiz.p.kill("SIGKILL"),
        // El corte verificado no puede con él (como un proceso que no deja abrirse).
        cortarVerificados: (lista) => Object.fromEntries(lista.map((d) => [d.pid, "denegado"])),
        esperaMs: 300,
        forzadoMs: 300,
      });
      expect(r.terminado).toBe(false);
      expect(r.aviso).toMatch(new RegExp(`el proceso ${terco.p.pid} sigue vivo y no se pudo cortar \\(denegado\\)`));
      expect(vivo(terco.p.pid)).toBe(true);
    } finally {
      matarSiVive(terco.p.pid, raiz.p.pid);
    }
  });

  it.skipIf(process.platform !== "win32")("en Windows, el corte verificado distingue el número que no corre del que no deja abrirse", () => {
    // 4 es el proceso del sistema: no deja leer su hora de nacimiento. Con una hora que no es la suya, tampoco se cortaría.
    const r = cortarVerificadosEnWindows([
      { pid: 4, creado: "1234567" },
      { pid: 999_999, creado: "1234567" },
    ]);
    expect(r).toEqual({ 4: "denegado", 999999: "no-esta" });
  });

  it("un número de wrangler reusado por un proceso ajeno con hijos: no se corta a ninguno, y no se da por terminado", async () => {
    const ajeno = quieto();
    const hijoDelAjeno = quieto();
    try {
      const llamadas = [];
      // El número de wrangler es hoy del proceso ajeno (otra hora de nacimiento), que tiene un hijo nacido después.
      const mapa = new Map([
        [ajeno.p.pid, { padre: 4, creado: "900" }],
        [hijoDelAjeno.p.pid, { padre: ajeno.p.pid, creado: "950" }],
      ]);
      const r = await apagarYEsperar(ajeno.p.pid, Promise.resolve(), {
        windows: true,
        salio: () => true,
        raizCreada: "100",
        conocidos: () => [],
        leerProcesos: () => mapa,
        cortarVerificados: (lista, o) => llamadas.push([lista.map((d) => d.pid), o.forzar]),
        esperaMs: 200,
        forzadoMs: 200,
      });
      expect(llamadas).toEqual([]);
      // Sin la raíz y sin nada anotado no hay cómo saber si quedó algo de la corrida: no se da por terminado.
      expect(r.terminado).toBe(false);
      expect(r.aviso).toMatch(/nunca se leyó lo que colgaba de él/);
      // El hijo del proceso ajeno cuelga del número de la corrida: se avisa, no se corta.
      expect(r.aviso).toMatch(new RegExp(`el proceso ${hijoDelAjeno.p.pid} cuelga de un proceso de la corrida que ya no está vivo o cuyo número es hoy de otro`));
      expect(vivo(ajeno.p.pid)).toBe(true);
      expect(vivo(hijoDelAjeno.p.pid)).toBe(true);
    } finally {
      matarSiVive(hijoDelAjeno.p.pid, ajeno.p.pid);
    }
  });

  it("en el corte forzado se corta por su número lo que sobrevivió al primero, si sigue siendo el mismo proceso", async () => {
    const arriba = quieto();
    const abajo = quieto();
    try {
      // El de arriba ya salió; el de abajo ignora el primer corte y solo cae con el forzado.
      arriba.p.kill("SIGKILL");
      await arriba.salida;
      const mapa = new Map([[abajo.p.pid, { padre: arriba.p.pid, creado: "5" }]]);
      const llamadas = [];
      const cortarVerificados = (lista, { forzar = false } = {}) => {
        llamadas.push([lista.map((d) => d.pid), forzar]);
        if (forzar) for (const d of lista) process.kill(d.pid, "SIGKILL");
        return Object.fromEntries(lista.map((d) => [d.pid, forzar ? "cortado" : "fallo"]));
      };
      const r = await apagarYEsperar(arriba.p.pid, arriba.salida, { windows: true, salio: () => true, raizCreada: "1", conocidos: () => [{ pid: abajo.p.pid, creado: "5" }], leerProcesos: () => mapa, cortarVerificados, esperaMs: 300, forzadoMs: 10_000 });
      expect(r).toEqual({ terminado: true, forzado: true });
      expect(llamadas).toEqual([
        [[abajo.p.pid], false],
        [[abajo.p.pid], true],
      ]);
      expect(vivo(abajo.p.pid)).toBe(false);
    } finally {
      matarSiVive(abajo.p.pid, arriba.p.pid);
    }
  });

  it("uno anotado que ya no es el mismo proceso (otra hora de nacimiento) no se corta", async () => {
    const arriba = quieto();
    const otro = quieto();
    try {
      arriba.p.kill("SIGKILL");
      await arriba.salida;
      const llamadas = [];
      const r = await apagarYEsperar(arriba.p.pid, arriba.salida, {
        windows: true,
        salio: () => true,
        raizCreada: "1",
        conocidos: () => [{ pid: otro.p.pid, creado: "5" }],
        leerProcesos: () => new Map([[otro.p.pid, { padre: 4, creado: "9" }]]),
        cortarVerificados: (lista, o) => llamadas.push([lista.map((d) => d.pid), o.forzar]),
        esperaMs: 300,
        forzadoMs: 300,
      });
      expect(r.terminado).toBe(true);
      expect(llamadas).toEqual([]);
      expect(vivo(otro.p.pid)).toBe(true);
    } finally {
      matarSiVive(otro.p.pid, arriba.p.pid);
    }
  });

  it.skipIf(process.platform !== "win32")("en Windows, cortarVerificadosEnWindows corta solo al número con su misma hora de nacimiento", async () => {
    const uno = quieto();
    const otro = quieto();
    try {
      await new Promise((r) => setTimeout(r, 300));
      const mapa = procesosEnWindows();
      const r = cortarVerificadosEnWindows([
        { pid: uno.p.pid, creado: mapa.get(uno.p.pid).creado },
        { pid: otro.p.pid, creado: String(BigInt(mapa.get(otro.p.pid).creado) - 100_000n) },
      ]);
      expect(r).toEqual({ [uno.p.pid]: "cortado", [otro.p.pid]: "otro" });
      await uno.salida;
      expect(vivo(otro.p.pid)).toBe(true);
    } finally {
      matarSiVive(uno.p.pid, otro.p.pid);
    }
  });

  it("sin la hora de nacimiento de la raíz, o sin la lista de procesos, no se da por terminado: la raíz se corta por su manejador y nada más", async () => {
    for (const caso of [
      { raizCreada: null, leerProcesos: () => new Map(), aviso: /hora de nacimiento de wrangler/ },
      { raizCreada: "1", leerProcesos: () => null, aviso: /no se pudo leer la lista de procesos/ },
    ]) {
      const uno = quieto();
      const anotado = quieto();
      try {
        const llamadas = [];
        const r = await apagarYEsperar(uno.p.pid, uno.salida, {
          windows: true,
          raizCreada: caso.raizCreada,
          conocidos: () => [{ pid: anotado.p.pid, creado: "5" }],
          leerProcesos: caso.leerProcesos,
          cortarVerificados: (lista) => llamadas.push(lista),
          cortarRaiz: () => uno.p.kill("SIGKILL"),
          esperaMs: 5_000,
          forzadoMs: 300,
        });
        expect(r.terminado).toBe(false);
        expect(r.aviso).toMatch(caso.aviso);
        expect(vivo(uno.p.pid)).toBe(false);
        expect(llamadas).toEqual([]);
        expect(vivo(anotado.p.pid)).toBe(true);
      } finally {
        matarSiVive(uno.p.pid, anotado.p.pid);
      }
    }
  });

  it.skipIf(process.platform !== "win32")("si la lista de procesos no contesta al nacer, se reintenta y el seguimiento queda sin verificar", async () => {
    const uno = quieto();
    try {
      let lecturas = 0;
      const proceso = seguirProceso(uno.p, { leerProcesos: () => (lecturas++, null), intentos: 3 });
      expect(lecturas).toBe(3);
      expect(proceso.raizCreada).toBeNull();
      const r = await proceso.apagar({ esperaMs: 5_000, forzadoMs: 300 });
      expect(r.terminado).toBe(false);
      expect(r.aviso).toMatch(/hora de nacimiento de wrangler/);
      // La raíz igual se cortó por su manejador.
      expect(vivo(uno.p.pid)).toBe(false);
    } finally {
      matarSiVive(uno.p.pid);
    }
  });

  it("fuera de Windows no se le manda nada a un grupo que ya no existe si wrangler ya salió", async () => {
    const uno = quieto({ detached: process.platform !== "win32" });
    uno.p.kill("SIGKILL");
    await uno.salida;
    const llamadas = [];
    const r = await apagarYEsperar(uno.p.pid, uno.salida, { windows: false, salio: () => true, cortar: (pid, o) => llamadas.push([pid, o.forzar]), esperaMs: 300, forzadoMs: 300 });
    expect(r.terminado).toBe(true);
    expect(llamadas).toEqual([]);
  });

  it("un corte en pleno arranque, cuando ya nació lo de abajo, no deja nada vivo", async () => {
    const { c, entorno } = preparar();
    // Un wrangler que abre otro proceso (como workerd), anota su número de una vez y nunca contesta. En Windows el de abajo nace
    // separado: si no, muere con el de arriba y no habría nada que probar.
    const conHijo = join(c, "wrangler-con-hijo.mjs");
    writeFileSync(
      conHijo,
      [
        'import { spawn } from "node:child_process";',
        'import { renameSync, writeFileSync } from "node:fs";',
        'const h = spawn(process.execPath, ["-e", "setInterval(() => {}, 1000)"], { stdio: "ignore", detached: process.platform === "win32", windowsHide: true });',
        'writeFileSync("hijo.pid.tmp", String(h.pid));',
        'renameSync("hijo.pid.tmp", "hijo.pid");',
        "setInterval(() => {}, 1000);",
      ].join("\n"),
    );
    const carpeta = join(c, "corrida");
    const archivoDelHijo = join(carpeta, "hijo.pid");
    const toml = armarToml({ nombre: "x", main: "x.mjs", compatibilidad: "2026-09-01" });
    let naciente = null;
    let nieto = 0;
    const arranque = levantarWrangler({ toml, carpeta, persistir: join(carpeta, "almacen"), entorno: { ...entorno, WRANGLER_JS: conHijo }, esperaMs: 60_000, alNacer: (p) => (naciente = p) });
    // El rechazo del arranque se mira abajo: nunca queda suelto.
    const fin = arranque.then(
      () => "abrió",
      (e) => String(e?.message ?? e),
    );
    try {
      // Como un Ctrl+C cuando lo de abajo ya nació: se espera a que exista, con tope, sin un temporizador fijo.
      const hasta = Date.now() + 30_000;
      while (!(naciente && existsSync(archivoDelHijo)) && Date.now() < hasta) await new Promise((r) => setTimeout(r, 50));
      expect(naciente, "wrangler no nació").not.toBeNull();
      expect(existsSync(archivoDelHijo), "lo de abajo no nació a tiempo").toBe(true);
      nieto = Number(readFileSync(archivoDelHijo, "utf8"));
      expect(nieto).toBeGreaterThan(0);
      const r = await naciente.apagar({ esperaMs: 10_000 });
      expect(await fin).toMatch(/terminó con/);
      expect(r.terminado, r.aviso).toBe(true);
      expect(vivo(nieto)).toBe(false);
    } finally {
      // Pase lo que pase: la raíz se apaga por su manejador, el arranque termina, y lo de abajo (que abrió la prueba) por su número.
      if (naciente) await naciente.apagar({ esperaMs: 5_000 });
      await fin;
      matarSiVive(nieto);
    }
  });

  it("un corte en pleno arranque lo apaga y lo espera: alNacer lo entrega apenas nace, y el .dev.vars se borra", async () => {
    const { c, entorno } = preparar();
    const lento = join(c, "wrangler-que-no-abre.mjs");
    writeFileSync(lento, "setInterval(() => {}, 1000);\n");
    const carpeta = join(c, "corrida");
    const toml = armarToml({ nombre: "x", main: "x.mjs", compatibilidad: "2026-09-01" });
    let naciente = null;
    let apagado = null;
    const arranque = levantarWrangler({
      toml,
      secretos: { SECRETO_DE_LA_CORRIDA: "abc123" },
      carpeta,
      persistir: join(carpeta, "almacen"),
      entorno: { ...entorno, WRANGLER_JS: lento },
      esperaMs: 60_000,
      alNacer: (p) => {
        naciente = p;
        // Como el corredor ante un Ctrl+C: apaga lo que nació sin esperar a que abra.
        apagado = p.apagar();
      },
    });
    await expect(arranque).rejects.toThrow(/terminó con/);
    expect(naciente?.pid).toBeGreaterThan(0);
    expect((await apagado).terminado).toBe(true);
    expect(vivo(naciente.pid)).toBe(false);
    expect(existsSync(join(carpeta, ".dev.vars"))).toBe(false);
  });

  it("con redactar, lo que escribe wrangler llega tapado al registro", async () => {
    const { c, entorno } = preparar();
    const parlanchin = join(c, "wrangler-que-habla.mjs");
    writeFileSync(parlanchin, `console.log("arranca con SECRETO-DE-LA-CORRIDA-123 en la salida");\nconsole.error("y en errores SECRETO-DE-LA-CORRIDA-123");\n${WRANGLER_DE_MENTIRA}`);
    const carpeta = join(c, "corrida");
    const toml = armarToml({ nombre: "x", main: "x.mjs", compatibilidad: "2026-09-01" });
    const s = await levantarWrangler({ toml, carpeta, persistir: join(carpeta, "almacen"), entorno: { ...entorno, WRANGLER_JS: parlanchin }, esperaMs: 30_000, redactar: (l) => l.split("SECRETO-DE-LA-CORRIDA-123").join("[secreto]") });
    await s.apagar();
    let registro = "";
    for (let i = 0; i < 40 && !registro.includes("y en errores"); i++) {
      registro = readFileSync(s.registro, "utf8");
      await new Promise((r) => setTimeout(r, 50));
    }
    expect(registro).toContain("arranca con [secreto] en la salida");
    expect(registro).toContain("y en errores [secreto]");
    expect(registro).not.toContain("SECRETO-DE-LA-CORRIDA-123");
  });

  it("si wrangler no arranca, el .dev.vars se borra igual", async () => {
    const { c, entorno } = preparar();
    const falla = join(c, "wrangler-que-falla.mjs");
    writeFileSync(falla, "process.exit(3);\n");
    const carpeta = join(c, "corrida");
    const toml = armarToml({ nombre: "x", main: "x.mjs", compatibilidad: "2026-09-01" });
    await expect(levantarWrangler({ toml, secretos: { SECRETO_DE_LA_CORRIDA: "abc123" }, carpeta, persistir: join(carpeta, "almacen"), entorno: { ...entorno, WRANGLER_JS: falla }, esperaMs: 30_000 })).rejects.toThrow(/terminó con 3/);
    expect(existsSync(join(carpeta, ".dev.vars"))).toBe(false);
  });

  it("con el puerto ocupado no arranca, y el .dev.vars nunca se escribe", async () => {
    const { c, entorno } = preparar();
    const ocupado = createServer();
    await new Promise((listo) => ocupado.listen(0, "127.0.0.1", listo));
    const carpeta = join(c, "corrida");
    const toml = armarToml({ nombre: "x", main: "x.mjs", compatibilidad: "2026-09-01" });
    try {
      await expect(levantarWrangler({ toml, secretos: { SECRETO_DE_LA_CORRIDA: "abc123" }, carpeta, persistir: join(carpeta, "almacen"), entorno, puerto: ocupado.address().port })).rejects.toThrow(/ocupado/);
      expect(existsSync(join(carpeta, ".dev.vars"))).toBe(false);
    } finally {
      await new Promise((listo) => ocupado.close(listo));
    }
  });

  it("el armado en seco también arranca en su carpeta, no en la del toml", () => {
    const { c, entorno } = preparar();
    const carpeta = join(c, "armado");
    const r = armarEnSeco({ config: join(c, "otra", "wrangler.toml"), outdir: join(carpeta, "salida"), carpeta, entorno });
    expect(r.codigo).toBe(0);
    const info = JSON.parse(r.salida.split("\n")[0]);
    expect(mismaRuta(info.cwd, carpeta)).toBe(true);
    for (const n of ["CLOUDFLARE_API_TOKEN", "CANARIO_DE_QUIEN_CORRE", "CANARIO_DEL_ANCESTRO"]) expect(info.nombres, n).not.toContain(n);
  });
});

describe("qué wrangler", () => {
  it("prefiere WRANGLER_JS si existe", () => {
    const c = temporal();
    const js = join(c, "wrangler.js");
    writeFileSync(js, "");
    expect(buscarWrangler({ raiz: c, entorno: { WRANGLER_JS: js } })).toBe(js);
  });

  /** Una versión de wrangler en la memoria de npx de la carpeta `c`. */
  const ponerEn = (c) => (hash, version) => {
    const d = join(c, "_npx", hash, "node_modules", "wrangler");
    mkdirSync(join(d, "bin"), { recursive: true });
    writeFileSync(join(d, "bin", "wrangler.js"), "");
    writeFileSync(join(d, "package.json"), JSON.stringify({ version }));
    return join(d, "bin", "wrangler.js");
  };

  it("de la memoria de npx toma la versión con que se publica, aunque haya una más nueva", () => {
    const c = temporal();
    const poner = ponerEn(c);
    poner("a", "4.999.0");
    const fijada = poner("b", VERSION_DE_WRANGLER);
    poner("c", "4.998.0");
    expect(buscarWrangler({ raiz: join(c, "sin-node-modules"), entorno: { npm_config_cache: c }, casa: join(c, "casa") })).toBe(fijada);
    expect(versionDe(fijada)).toBe(VERSION_DE_WRANGLER);
  });

  it("si esa no está, toma la versión 4 más nueva, comparando números y no letras", () => {
    const c = temporal();
    const poner = ponerEn(c);
    poner("a", "4.9.0");
    const nueva = poner("b", "4.10.0");
    poner("c", "3.99.0");
    expect(buscarWrangler({ raiz: join(c, "sin-node-modules"), entorno: { npm_config_cache: c }, casa: join(c, "casa") })).toBe(nueva);
  });
});
