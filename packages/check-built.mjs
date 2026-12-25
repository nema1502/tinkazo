/**
 * Lo armado, como lo recibe quien lo instala: que se pueda importar, que sortee y compruebe igual que el protocolo, que el servidor
 * conteste por la entrada y la salida estándar, y que los ejemplos estén bien escritos. El de una app que ya existe, además, corre. No sale a la red.
 *
 *   node packages/check-built.mjs     (después de armar los dos paquetes)
 */
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { runnerImport } from "vite";
import { checkExample } from "./check-example.mjs";

const here = fileURLToPath(new URL(".", import.meta.url));
const at = (...p) => join(here, ...p);

// La red de mentira de las pruebas y el armador de enlaces salen del código, no de lo armado: si el armado rompiera la cuenta, no
// podrían romperse igual los dos.
const source = async (path) => (await runnerImport(at(...path), { configFile: false, root: at("..") })).module;
const { redDeMentira } = await source(["pruebas", "red-de-mentira.ts"]);
const { encodeFragment } = await source(["..", "src", "protocol", "proof.ts"]);
const { contratosOficiales } = await source(["..", "src", "stellar", "oficiales.ts"]);
const vectors = JSON.parse(readFileSync(at("..", "docs", "vectors.json"), "utf8"));
const contract = contratosOficiales("testnet").find((c) => c.vigente).contractId;

/** Un sorteo entero, y los de docs/vectors.json sellados en la red: lo armado tiene que nombrar a las mismas personas. */
async function drawsWell(Tinkazo) {
  const net = redDeMentira();
  const wires = [{ fetch: net.fetch }, { clock: net.clock }];
  const tinkazo = await Tinkazo.connect(...wires);
  const result = await (await tinkazo.seal({ what: "2 places", people: ["Ana", "Beto", "Nora", "Hugo"], winners: 2 })).draw();
  const checked = await Tinkazo.verify(result.receipt, ...wires);
  assert.equal(checked.status, "valid");
  assert.deepEqual(checked.winners, result.winners);

  const { round, signature, randomness } = vectors.quicknet;
  for (const { k, winners } of vectors.cases) {
    // Quicknet empezó el 23 de agosto de 2023 y da una ronda cada tres segundos.
    const at = 1692803367 + (round - 1) * 3;
    const id = net.sorteos.length + 1;
    const seal = { id, organizer: tinkazo.address, listHash: vectors.list_hash, count: vectors.count, numWinners: k, round, sealedAt: at - 60, ledger: 1, meta: "x" };
    net.sorteos.push({ ...seal, draw: { signature, randomness, winners, drawnAt: at + 5 } });
    const proof = { v: 2, names: vectors.list, round, sealedAt: at - 60, prize: "x", net: "testnet", contract, id: String(id), signature };
    const verify = async (p) => Tinkazo.verify(`https://tinkazo.app/verificar.html#${await encodeFragment(p)}`, ...wires);
    const good = await verify(proof);
    assert.equal(good.status, "valid", `k=${k}: ${JSON.stringify(good.problems)}`);
    assert.deepEqual(good.winners.map((w) => w.name), winners.map((i) => vectors.list[i]), `k=${k}`);
    assert.equal((await verify({ ...proof, names: [...vectors.list].reverse() })).status, "invalid");
    // Alguien grabó a otra persona: la cuenta no da, y no se nombra a nadie.
    net.sorteos[id - 1].draw = { signature, randomness, winners: winners.map((i) => (i + 1) % vectors.count), drawnAt: at + 5 };
    const bad = await verify(proof);
    assert.equal(bad.status, "invalid", `k=${k}`);
    assert.deepEqual(bad.winners, []);
  }
}

for (const file of ["index.js", "tinkazo.browser.js"]) {
  const built = await import(pathToFileURL(at("sdk", "dist", file)).href);
  const { Tinkazo, TinkazoError, keySigner } = built;
  await assert.rejects(Tinkazo.verify("nothing"), (e) => e instanceof TinkazoError && e.code === "receipt-unreadable");
  await assert.rejects(Tinkazo.connect({ network: "mainnet" }), (e) => e.code === "network-not-ready");
  assert.throws(() => keySigner("nothing"), (e) => e.code === "signer-failed");
  await drawsWell(Tinkazo);
  await checkExample(built, redDeMentira(), contract);
}
assert.match(readFileSync(at("sdk", "dist", "tinkazo.d.ts"), "utf8"), /^ {4}review\(options: SealOptions<AppPeople>\): void;$/m);
for (const name of ["sdk", "mcp"]) {
  const pack = JSON.parse(readFileSync(at(name, "package.json"), "utf8"));
  for (const f of pack.files) assert.ok(statSync(at(name, f)), `${name}/${f}`);
}
for (const f of readdirSync(at("sdk", "examples")).filter((f) => f.endsWith(".mjs"))) execFileSync(process.execPath, ["--check", at("sdk", "examples", f)]);

// El cliente es una dependencia del servidor, no de esta carpeta: se busca desde ahí.
const from = createRequire(at("mcp", "package.json"));
const { Client } = await import(pathToFileURL(from.resolve("@modelcontextprotocol/client")).href);
const { StdioClientTransport } = await import(pathToFileURL(from.resolve("@modelcontextprotocol/client/stdio")).href);
const server = at("mcp", "dist", "tinkazo-mcp.js");
const folder = mkdtempSync(join(tmpdir(), "tinkazo-armado-"));
const client = new Client({ name: "check", version: "1" });
try {
  writeFileSync(join(folder, "people.txt"), "Ana Quispe\nBeto Rojas\nNora Paz\n");
  // Al leer una lista se empieza a preparar la cuenta. Acá no hay red a la que pedírsela.
  const offline = "data:text/javascript,globalThis.fetch=async()=>{throw new TypeError('no network')}";
  await client.connect(new StdioClientTransport({ command: process.execPath, args: ["--import", offline, server, "--folder", folder], stderr: "inherit" }));
  assert.deepEqual((await client.listTools()).tools.map((t) => t.name), ["search", "execute", "check"]);
  const call = async (name, args) => JSON.parse((await client.callTool({ name, arguments: args })).content[0].text);
  const list = await call("execute", { code: 'return await tinkazo.list("people.txt");' });
  assert.equal(list.value.count, 3);
  assert.ok(!JSON.stringify(list).includes("Quispe"));
  assert.ok((await call("search", { query: "draw winners" })).cards.length);
  assert.equal((await call("check", { draw: "people.txt" })).holds, false);
  assert.match((await call("execute", { code: "return await fetch('https://example.org');" })).error.message, /fetch/);
} finally {
  await client.close();
  rmSync(folder, { recursive: true, force: true });
}
assert.match(spawnSync(process.execPath, [server, "--version"], { encoding: "utf8" }).stdout, /^\d+\.\d+\.\d+\n$/);
console.log("The two packages work once built.");
