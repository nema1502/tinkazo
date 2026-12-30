/**
 * Lo armado, como lo recibe quien lo instala: que se pueda importar, que sortee y compruebe igual que el protocolo, que el servidor
 * conteste por la entrada y la salida estándar, que el botón ande en una página y no pese de más, y que los ejemplos estén bien
 * escritos. El de una app que ya existe, además, corre. No sale a la red.
 *
 *   node packages/check-built.mjs     (después de armar los paquetes)
 */
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, statSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { gzipSync } from "node:zlib";
import { createHash } from "node:crypto";
import { JSDOM } from "jsdom";
import { runnerImport } from "vite";
import { checkExample, checkTypes } from "./check-example.mjs";

const here = fileURLToPath(new URL(".", import.meta.url));
const at = (...p) => join(here, ...p);

// La red de mentira de las pruebas y el armador de enlaces salen del código, no de lo armado: si el armado rompiera la cuenta, no
// podrían romperse igual los dos.
const source = async (path) => (await runnerImport(at(...path), { configFile: false, root: at("..") })).module;
const { redDeMentira } = await source(["pruebas", "red-de-mentira.ts"]);
const { decodeProof, encodeFragment } = await source(["..", "src", "protocol", "proof.ts"]);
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

checkTypes();
for (const file of ["index.js", "tinkazo.browser.js"]) {
  const built = await import(pathToFileURL(at("sdk", "dist", file)).href);
  const { Tinkazo, TinkazoError, keySigner } = built;
  await assert.rejects(Tinkazo.verify("nothing"), (e) => e instanceof TinkazoError && e.code === "receipt-unreadable");
  await assert.rejects(Tinkazo.connect({ network: "mainnet" }), (e) => e.code === "network-not-ready");
  assert.throws(() => keySigner("nothing"), (e) => e.code === "signer-failed");
  await drawsWell(Tinkazo);
  await checkExample(built, Object.assign(redDeMentira(), { proof: { decodeProof, encodeFragment } }), contract);
}
assert.match(readFileSync(at("sdk", "dist", "tinkazo.d.ts"), "utf8"), /^ {4}review\(options: SealOptions<AppPeople>\): void;$/m);
/** La entrada de antes de conectar es un archivo solo, sin ninguna escena de los juegos y sin nada que pida la red. */
async function reviewsOffline() {
  const code = readFileSync(at("sdk", "dist", "offline.js"), "utf8");
  assert.doesNotMatch(code, /\bimport\(|\bfetch\(/);
  const { reviewDraw, listGames, recommendGames } = await import(pathToFileURL(at("sdk", "dist", "offline.js")).href);
  const good = reviewDraw({ what: "A mug", people: [{ id: "u1", entries: 2 }, { id: "u2" }], winners: 1, codes: true });
  assert.deepEqual(good, { ok: true, people: 2, entries: 3, places: 1, order: false, warnings: [], errors: [] });
  assert.deepEqual(reviewDraw({ what: "A mug", people: ["Ana", "ana"], winners: 1 }).errors, [{ code: "name-repeated", positions: [2] }]);
  assert.deepEqual(recommendGames({ entries: 20, winners: 1 }).map((g) => g.id).sort(), listGames().filter((g) => !g.hidden).map((g) => g.id).sort());
}
await reviewsOffline();
/** El ejemplo de los veinte códigos, con los archivos armados que su guía dice que se copian. */
async function communityWorks() {
  const from = (...p) => import(pathToFileURL(at("sdk", ...p)).href);
  const [{ campaign, play }, offline, { Tinkazo }] = await Promise.all([from("examples", "community", "campaign.js"), from("dist", "offline.js"), from("dist", "tinkazo.browser.js")]);
  const net = redDeMentira();
  const wires = [{ fetch: net.fetch }, { clock: net.clock }];
  assert.equal(campaign(offline).id, "race");
  let saved;
  const run = () => play(() => Tinkazo.connect(...wires), (receipt) => Tinkazo.verify(receipt, ...wires), saved, (state) => void (saved = state));
  const first = await run();
  assert.deepEqual([first.winners.length, first.alternates.length], [2, 1]);
  assert.deepEqual(await run(), first);
  assert.equal(net.sorteos.length, 1);
}
await communityWorks();
for (const name of ["sdk", "mcp", "check"]) {
  const pack = JSON.parse(readFileSync(at(name, "package.json"), "utf8"));
  for (const f of pack.files) assert.ok(statSync(at(name, f)), `${name}/${f}`);
}
for (const f of readdirSync(at("sdk", "examples")).filter((f) => f.endsWith(".mjs"))) execFileSync(process.execPath, ["--check", at("sdk", "examples", f)]);

/**
 * El botón de packages/check, en una página. Son dos archivos: el primero baja con la página de otro, así que casi no pesa, y el segundo
 * recién cuando alguien toca. Los topes son los que dice su README.
 */
async function buttonWorks() {
  const files = { "tinkazo-check.js": 5_000, "tinkazo-check-more.js": 180_000 };
  assert.deepEqual(readdirSync(at("check", "dist")).sort(), [...Object.keys(files), "tinkazo-check.d.ts"].sort());
  for (const [file, most] of Object.entries(files)) {
    const weight = gzipSync(readFileSync(at("check", "dist", file)), { level: 9 }).length;
    console.log(`${file}: ${weight} bytes, up to ${most}`);
    assert.ok(weight < most, `${file} pesa ${weight} bytes comprimido, y el tope es ${most}`);
  }

  // Se copian sueltos a otro sitio: cada uno lleva arriba nuestra licencia, y el segundo la de lo ajeno que trae, enteras.
  const [button, more] = Object.keys(files).map((file) => readFileSync(at("check", "dist", file), "utf8"));
  const carries = (code, folder) => {
    const [notice, rest] = code.split("\n*/\n");
    assert.ok(notice.startsWith("/*!\n") && rest?.trim(), "le falta el aviso de arriba");
    const file = readdirSync(folder).find((f) => /^licen[cs]e/i.test(f));
    return notice.includes(readFileSync(join(folder, file), "utf8").replaceAll("\r\n", "\n").trim());
  };
  const stellar = realpathSync(at("..", "node_modules", "@stellar", "stellar-sdk"));
  const theirs = [stellar, join(stellar, "..", "js-xdr"), ...["curves", "hashes"].map((name) => at("..", "node_modules", "@noble", name))];
  for (const code of [button, more]) assert.ok(carries(code, at("..")), "le falta nuestra licencia");
  for (const folder of theirs) assert.ok(carries(more, folder), `a tinkazo-check-more.js le falta la licencia de ${folder}`);
  console.log("Notices:", [...more.matchAll(/^(@?[\w./-]+ \d+\.\d+\.\d+)$/gm)].map((m) => m[1]).join(", "));
  // El botón pide el otro con su huella: con uno nuevo, nunca se usa el viejo que quedó guardado.
  assert.ok(button.includes(createHash("sha256").update(more).digest("hex").slice(0, 10)), "el botón no nombra al otro archivo por su huella");

  const net = redDeMentira();
  const { Tinkazo } = await import(pathToFileURL(at("sdk", "dist", "index.js")).href);
  const tinkazo = await Tinkazo.connect({ fetch: net.fetch }, { clock: net.clock });
  const { receipt, winners } = await (await tinkazo.seal({ what: "2 places", people: ["Ana", "Beto", "Nora", "Hugo"], winners: 2 })).draw();

  const { window } = new JSDOM('<html lang="en"><body></body></html>');
  let shadow;
  const attach = window.Element.prototype.attachShadow;
  window.Element.prototype.attachShadow = function (op) {
    return (shadow = attach.call(this, op));
  };
  // jsdom no arma hojas de estilo desde el código.
  const page = { window, document: window.document, customElements: window.customElements, HTMLElement: window.HTMLElement, MutationObserver: window.MutationObserver, CustomEvent: window.CustomEvent, CSSStyleSheet: class { replaceSync() {} }, fetch: net.fetch };
  const before = Object.keys(page).map((k) => [k, Object.getOwnPropertyDescriptor(globalThis, k)]);
  for (const [k, value] of Object.entries(page)) Object.defineProperty(globalThis, k, { value, configurable: true, writable: true });
  try {
    await import(pathToFileURL(at("check", "dist", "tinkazo-check.js")).href);
    const otherList = `https://tinkazo.app/verificar.html#${await encodeFragment({ v: 2, names: ["Ana", "Beto"], round: 1, net: "testnet", contract, id: "1" })}`;
    const forget = () => (net.sorteos[0] = undefined);
    // La misma cuenta guarda la misma lista otra vez.
    const again = () => net.sorteos.push({ ...net.sorteos[0], id: 2, draw: undefined });
    // Al final, el mismo sorteo cuando el contrato ya no lo guarda y lo respalda el historial de la red: se lee con otra parte de la librería.
    for (const [link, status, marks, prepare] of [
      [receipt, "valid", "yes yes yes yes"],
      [otherList, "invalid", "no no no unknown"],
      [receipt, "valid", "unknown yes yes yes", again],
      [receipt, "valid", "yes yes yes yes", () => net.sorteos.pop() && forget()],
    ]) {
      prepare?.();
      net.pedidos.length = 0;
      const button = window.document.createElement("tinkazo-check");
      button.setAttribute("receipt", link);
      window.document.body.append(button);
      assert.equal(net.pedidos.length, 0, "pidió algo antes de que alguien toque");
      const result = new Promise((r) => button.addEventListener("tinkazo:checked", (e) => r(e.detail)));
      shadow.querySelector("button").click();
      assert.equal((await result).status, status);
      assert.equal([...shadow.querySelectorAll("li[data-mark]")].map((li) => li.dataset.mark).join(" "), marks);
      assert.deepEqual([...shadow.querySelectorAll("ol li")].map((li) => li.textContent), status === "valid" ? winners.map((w) => w.name) : []);
    }
  } finally {
    for (const [k, was] of before) was ? Object.defineProperty(globalThis, k, was) : delete globalThis[k];
    window.close();
  }
}
await buttonWorks();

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
console.log("The three packages work once built.");
