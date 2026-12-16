import { spawn } from "node:child_process";
import { readFileSync } from "node:fs";
import { createServer } from "node:http";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { Keypair, rpc } from "@stellar/stellar-sdk";
import { afterEach, describe, expect, it } from "vitest";
import { ANFITRIONES_DE_PRUEBA, conGrifo, crearFetchDePrueba, exigirPoliticaInstalada, instalarFetchDePrueba } from "./red-de-prueba.mjs";
import { crearCuentaDeSellar, crearCuentasDeLaLlave, sumarFrioAlDesplegador } from "./testnet-llave.mjs";

const AQUI = dirname(fileURLToPath(import.meta.url));
const sacar = [];
/** La misma dirección con un usuario adelante, como la escribiría alguien que quiere colarse. */
const conUsuario = (usuario, url) => Object.assign(new URL(url), { username: usuario }).href;
afterEach(() => {
  while (sacar.length) sacar.pop()();
});

/** Un `fetch` de mentira que anota cada pedido y contesta lo que diga `contestar`. */
function deMentira(contestar = () => Response.json({ ok: true })) {
  const pedidos = [];
  const f = async (entrada, init) => {
    pedidos.push({ url: String(entrada?.url ?? entrada), init });
    return contestar(entrada, init);
  };
  return { f, pedidos };
}

describe("la política de salidas de la preparación y del previo", () => {
  it("los anfitriones son los de la red de prueba, por origen exacto", () => {
    expect([...ANFITRIONES_DE_PRUEBA].sort()).toEqual(["https://friendbot.stellar.org", "https://horizon-testnet.stellar.org", "https://soroban-testnet.stellar.org"]);
  });

  it.each([
    ["el Horizon de la red principal", "https://horizon.stellar.org/accounts/G"],
    ["el RPC de la red principal", "https://mainnet.sorobanrpc.com"],
    ["la red de prueba sin https", "http://horizon-testnet.stellar.org/ledgers"],
    ["la red de prueba en otro puerto", "https://horizon-testnet.stellar.org:8443/ledgers"],
    ["un anfitrión que la imita", "https://horizon-testnet.stellar.org.example.com/"],
    ["la red de prueba con usuario en la dirección", conUsuario("quien", "https://horizon-testnet.stellar.org/")],
    ["una dirección que no se lee", "no es una url"],
  ])("rechaza antes de salir: %s", async (_, url) => {
    const { f, pedidos } = deMentira();
    await expect(crearFetchDePrueba(f)(url)).rejects.toThrow(/salida a la red de prueba/);
    expect(pedidos).toEqual([]);
  });

  it("a la red de prueba sale sin seguir redirecciones y con tope, también si quien llama pide seguirlas", async () => {
    const { f, pedidos } = deMentira();
    const r = await crearFetchDePrueba(f)("https://soroban-testnet.stellar.org", { method: "POST", redirect: "follow" });
    expect(r.status).toBe(200);
    expect(pedidos).toHaveLength(1);
    expect(pedidos[0].init.redirect).toBe("manual");
    expect(pedidos[0].init.method).toBe("POST");
    expect(pedidos[0].init.signal).toBeInstanceOf(AbortSignal);
  });

  it.each([301, 302, 303, 307, 308, 300, 399])("cualquier %i es un error, y el segundo pedido no sale", async (estado) => {
    const { f, pedidos } = deMentira(() => new Response(null, { status: estado, headers: { Location: "https://horizon.stellar.org/accounts/G" } }));
    await expect(crearFetchDePrueba(f)("https://horizon-testnet.stellar.org/accounts/G")).rejects.toThrow(new RegExp(`contestó ${estado} hacia https://horizon\\.stellar\\.org, y no se sigue`));
    expect(pedidos).toHaveLength(1);
  });

  it("instalada, cubre al SDK: una 307 del RPC hacia la red principal corta el pedido sin emitir el segundo", async () => {
    const { f, pedidos } = deMentira(() => new Response(null, { status: 307, headers: { Location: "https://mainnet.sorobanrpc.com" } }));
    sacar.push(instalarFetchDePrueba({ deVerdad: f }));
    exigirPoliticaInstalada();
    await expect(new rpc.Server("https://soroban-testnet.stellar.org").getLatestLedger()).rejects.toThrow();
    expect(pedidos.map((p) => new URL(p.url).origin)).toEqual(["https://soroban-testnet.stellar.org"]);
    expect(pedidos[0].init.redirect).toBe("manual");
    // Y un servidor de la red principal no llega a salir.
    await expect(new rpc.Server("https://mainnet.sorobanrpc.com").getLatestLedger()).rejects.toThrow(/no es de la red de prueba/);
    expect(pedidos).toHaveLength(1);
  });

  it("lo que manda transacciones por el SDK no corre sin la política instalada, y no anota nada antes", async () => {
    expect(() => exigirPoliticaInstalada()).toThrow(/no está instalada/);
    const guardadas = [];
    const guardar = (x) => guardadas.push(x);
    await expect(crearCuentasDeLaLlave({ patrocinadora: Keypair.random().publicKey(), guardar })).rejects.toThrow(/no está instalada/);
    await expect(sumarFrioAlDesplegador({ desplegador: { cuenta: Keypair.random().publicKey(), clave: Keypair.random().secret() }, patrocinadora: "G", friaDeLaPatrocinadora: "S", guardar })).rejects.toThrow(/no está instalada/);
    await expect(crearCuentaDeSellar({ etiqueta: "x", desplegador: Keypair.random().secret(), patrocinadora: "G", firmaPatrocinadora: "S", guardar })).rejects.toThrow(/no está instalada/);
    expect(guardadas).toEqual([]);
  });

  it("el previo y las lecturas de la llave usan la política por defecto: ningún fetch suelto", () => {
    for (const archivo of ["testnet-llave.mjs", "previo.mjs"]) {
      const codigo = readFileSync(join(AQUI, archivo), "utf8").replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[\s;])\/\/.*$/gm, "$1");
      expect(codigo, archivo).not.toMatch(/fetchFn = fetch\b/);
      expect(codigo, archivo).not.toMatch(/[^.\w]fetch\(/);
    }
  });
});

describe("el grifo, con tope por intento", () => {
  it("un grifo que acepta la conexión y no contesta cuenta como intento fallido, y al final lanza", async () => {
    let intentos = 0;
    const colgado = (url, init) =>
      new Promise((_, mal) => {
        intentos++;
        init.signal.addEventListener("abort", () => mal(init.signal.reason));
      });
    const antes = Date.now();
    await expect(conGrifo(Keypair.random(), { fetchFn: colgado, intentos: 3, esperaMs: 10, topeMs: 50 })).rejects.toThrow(/no fondeó G.{5} \(no contestó en 0 s\)/);
    expect(intentos).toBe(3);
    expect(Date.now() - antes).toBeLessThan(5_000);
  });

  it("toma una cuenta o un Keypair, y sale al primer 200", async () => {
    const kp = Keypair.random();
    const { f, pedidos } = deMentira((url) => (pedidos.length < 2 ? new Response("", { status: 500 }) : Response.json({})));
    await conGrifo(kp, { fetchFn: f, esperaMs: 1 });
    await conGrifo(kp.publicKey(), { fetchFn: f, esperaMs: 1 });
    expect(pedidos.map((p) => p.url)).toEqual(Array(3).fill(`https://friendbot.stellar.org/?addr=${kp.publicKey()}`));
  });
});

describe("la política en los programas que levanta el corredor", () => {
  it("permite además el portero local por origen exacto y los extra https, y nada más", async () => {
    const { f, pedidos } = deMentira();
    const g = crearFetchDePrueba(f, { locales: ["http://127.0.0.1:9937"], extra: ["https://api.drand.sh"] });
    await g("http://127.0.0.1:9937/v1/llave/estado");
    await g("https://api.drand.sh/x/public/1");
    expect(pedidos).toHaveLength(2);
    // Los dos llevan tope: el del portero local, holgado.
    for (const x of pedidos) expect(x.init.signal).toBeInstanceOf(AbortSignal);
    for (const url of ["http://127.0.0.1:9938/", "http://localhost:9937/", "https://127.0.0.1:9937/", "http://api.drand.sh/", "https://horizon.stellar.org/"]) {
      await expect(g(url), url).rejects.toThrow(/no es de la red de prueba/);
    }
    expect(pedidos).toHaveLength(2);
  });

  it.each([
    ["un local que no es de esta máquina", { locales: ["http://10.0.0.1:9937"] }],
    ["un local sin puerto", { locales: ["http://127.0.0.1"] }],
    ["un local con ruta", { locales: ["http://127.0.0.1:9937/v1"] }],
    ["un extra sin https", { extra: ["http://api.drand.sh"] }],
    ["un extra con usuario", { extra: [conUsuario("yo", "https://api.drand.sh")] }],
  ])("no arma la política con %s", (_, opciones) => {
    expect(() => crearFetchDePrueba(() => {}, opciones)).toThrow(/no es un origen permitido|no es una dirección/);
  });

  it("la precarga la instala antes del programa: el portero de la corrida sale y la red principal no", async () => {
    const servidor = createServer((_, res) => res.end("ok"));
    await new Promise((listo) => servidor.listen(0, "127.0.0.1", listo));
    const base = `http://127.0.0.1:${servidor.address().port}`;
    const programa = [
      "const r = [];",
      `r.push(await (await fetch(${JSON.stringify(base)} + "/")).text());`,
      'try { await fetch("https://horizon.stellar.org/"); r.push("salió"); } catch (e) { r.push(String(e.message).includes("no es de la red de prueba") ? "rechazada" : String(e.message)); }',
      "console.log(JSON.stringify(r));",
    ].join("\n");
    try {
      const salida = await new Promise((listo) => {
        const hijo = spawn(process.execPath, [`--import=${pathToFileURL(join(AQUI, "precarga-red.mjs")).href}`, "--input-type=module", "-e", programa], { env: { PATH: process.env.PATH ?? "", SystemRoot: process.env.SystemRoot ?? "", PRUEBA_PORTERO_LOCAL: base }, stdio: ["ignore", "pipe", "pipe"] });
        let t = "";
        hijo.stdout.on("data", (d) => (t += d));
        hijo.stderr.on("data", (d) => (t += d));
        hijo.on("close", () => listo(t));
      });
      expect(JSON.parse(salida.trim())).toEqual(["ok", "rechazada"]);
    } finally {
      await new Promise((listo) => servidor.close(listo));
    }
  });

  it("los topes: el del portero local y el de la red de prueba se eligen por separado, y uno que vence corta el pedido", async () => {
    const colgado = (url, init) => new Promise((_, mal) => init.signal.addEventListener("abort", () => mal(init.signal.reason)));
    const g = crearFetchDePrueba(colgado, { locales: ["http://127.0.0.1:9937"], topeMs: 10_000, topeLocalMs: 100 });
    await expect(g("http://127.0.0.1:9937/x")).rejects.toThrow();
    const h = crearFetchDePrueba(colgado, { locales: ["http://127.0.0.1:9937"], topeMs: 100, topeLocalMs: 10_000 });
    await expect(h("https://friendbot.stellar.org/?addr=G")).rejects.toThrow();
    // Una señal propia manda sobre el tope.
    const propia = new AbortController();
    const pedido = g("http://127.0.0.1:9937/y", { signal: propia.signal });
    propia.abort(new Error("la corté yo"));
    await expect(pedido).rejects.toThrow(/la corté yo/);
  });
});

describe("la política que instala la precarga", () => {
  it("lleva el tope holgado de 120 s para lo que no es el portero local, el portero de la corrida y drand", async () => {
    const programa = [
      `const m = await import(${JSON.stringify(pathToFileURL(join(AQUI, "red-de-prueba.mjs")).href)});`,
      "console.log(JSON.stringify(m.politicaDeEsteProceso()));",
    ].join("\n");
    const salida = await new Promise((listo) => {
      const hijo = spawn(process.execPath, [`--import=${pathToFileURL(join(AQUI, "precarga-red.mjs")).href}`, "--input-type=module", "-e", programa], { env: { PATH: process.env.PATH ?? "", SystemRoot: process.env.SystemRoot ?? "", PRUEBA_PORTERO_LOCAL: "http://127.0.0.1:9937" }, stdio: ["ignore", "pipe", "pipe"] });
      let t = "";
      hijo.stdout.on("data", (d) => (t += d));
      hijo.stderr.on("data", (d) => (t += d));
      hijo.on("close", () => listo(t));
    });
    expect(JSON.parse(salida.trim())).toEqual({ topeMs: 120_000, topeLocalMs: 120_000, locales: ["http://127.0.0.1:9937"], extra: ["https://api.drand.sh", "https://drand.cloudflare.com"] });
  });
});
