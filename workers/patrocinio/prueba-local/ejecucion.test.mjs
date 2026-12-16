/**
 * Lo que la preparación y el previo hacen de verdad al correrlos, no lo que dice su texto: `--privado` a una ruta versionada
 * no crea nada, un error con secretos sale tapado (también los que la corrida acaba de generar) y el previo corrido solo tapa
 * con los secretos de su carpeta.
 *
 * Corren en una copia de los guiones dentro de `.wrangler/` (que git ignora), con su propio `.prueba.json`, así nunca tocan los
 * archivos de prueba de esta máquina. Y con una precarga que reemplaza el `fetch` antes que nada: ningún pedido sale, y el
 * error que devuelve trae a propósito un secreto, para ver que no llega a la consola.
 */
import { spawn } from "node:child_process";
import { chmodSync, cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { Keypair } from "@stellar/stellar-sdk";
import { afterEach, describe, expect, it } from "vitest";
import { RAIZ } from "../../../scripts/lib/wrangler-local.mjs";

const borrar = [];
afterEach(() => {
  while (borrar.length) rmSync(borrar.pop(), { recursive: true, force: true });
});

/** Una copia de la preparación, el previo y lo que importan, en `.wrangler/`, con una precarga que no deja salir nada. */
function copia() {
  mkdirSync(join(RAIZ, ".wrangler"), { recursive: true });
  const c = mkdtempSync(join(RAIZ, ".wrangler", "prueba-ejecucion-"));
  borrar.push(c);
  const guiones = (desde, hacia) => {
    mkdirSync(join(c, hacia), { recursive: true });
    for (const f of readdirSync(join(RAIZ, desde))) if (f.endsWith(".mjs") && !f.includes(".test.")) cpSync(join(RAIZ, desde, f), join(c, hacia, f));
  };
  guiones(join("workers", "patrocinio", "prueba-local"), join("workers", "patrocinio", "prueba-local"));
  guiones(join("scripts", "lib"), join("scripts", "lib"));
  for (const f of ["preparar-testnet.mjs", "testnet.mjs"]) cpSync(join(RAIZ, "workers", "patrocinio", f), join(c, "workers", "patrocinio", f));
  const portero = join(c, "workers", "patrocinio");
  // El error de todo pedido trae el secreto que diga el entorno, y el adminToken del .prueba.json de la copia si ya existe.
  const precarga = join(c, "sin-red.mjs");
  writeFileSync(
    precarga,
    [
      'import { existsSync, readFileSync } from "node:fs";',
      `const prueba = ${JSON.stringify(join(portero, ".prueba.json"))};`,
      "globalThis.fetch = async () => {",
      '  const nuevo = existsSync(prueba) ? JSON.parse(readFileSync(prueba, "utf8")).adminToken : "";',
      '  throw new Error(`sin red en la prueba: ${process.env.SECRETO_DE_LA_PRUEBA ?? ""} ${nuevo}`);',
      "};",
      "",
    ].join("\n"),
  );
  return { portero, precarga };
}

/** Corre un guion de la copia con la precarga y un entorno mínimo. Devuelve el código y todo lo que escribió. */
function correr({ precarga }, guion, argumentos, extra = {}) {
  return new Promise((listo) => {
    const hijo = spawn(process.execPath, [`--import=${pathToFileURL(precarga).href}`, guion, ...argumentos], {
      env: { PATH: process.env.PATH ?? "", SystemRoot: process.env.SystemRoot ?? "", ...extra },
      stdio: ["ignore", "pipe", "pipe"],
      windowsHide: true,
    });
    let salida = "";
    hijo.stdout.on("data", (d) => (salida += d));
    hijo.stderr.on("data", (d) => (salida += d));
    hijo.on("close", (codigo) => listo({ codigo, salida }));
  });
}

describe("la preparación al correrla", () => {
  it("con --privado a una ruta versionada sale con 1 sin crear nada: ni la carpeta, ni el resumen, ni .prueba.json", async () => {
    const c = copia();
    const carpeta = join(RAIZ, "docs", `privado-de-prueba-${Date.now()}`);
    const r = await correr(c, join(c.portero, "preparar-testnet.mjs"), ["--privado", join(carpeta, "testnet.md")]);
    expect(r.codigo, r.salida).toBe(1);
    expect(r.salida).toMatch(/--privado: .* dentro de un repositorio y git no la ignora/);
    expect(existsSync(carpeta)).toBe(false);
    expect(existsSync(join(c.portero, ".prueba.json"))).toBe(false);
  });

  it("con --privado seguido de otra opción sale con 1 sin crear nada", async () => {
    const c = copia();
    const r = await correr(c, join(c.portero, "preparar-testnet.mjs"), ["--privado", "--llave"]);
    expect(r.codigo, r.salida).toBe(1);
    expect(r.salida).toMatch(/es otra opción, no la ruta del resumen/);
    expect(existsSync(join(c.portero, ".prueba.json"))).toBe(false);
  });

  it("un error tapa también lo que la corrida acaba de generar (el adminToken nuevo) y no escribe el resumen", async () => {
    const c = copia();
    const afuera = mkdtempSync(join(tmpdir(), "resumen-de-la-prueba-"));
    borrar.push(afuera);
    const resumen = join(afuera, "testnet.md");
    const r = await correr(c, join(c.portero, "preparar-testnet.mjs"), ["--privado", resumen]);
    expect(r.codigo, r.salida).toBe(1);
    // Las semillas se anotaron antes del grifo; el grifo falló con el adminToken nuevo en su mensaje.
    const anotado = JSON.parse(readFileSync(join(c.portero, ".prueba.json"), "utf8"));
    expect(anotado.adminToken).toMatch(/^[0-9a-f]{48}$/);
    expect(r.salida).toMatch(/sin red en la prueba/);
    expect(r.salida).toContain("[secreto]");
    expect(r.salida).not.toContain(anotado.adminToken);
    for (const s of [anotado.fria, anotado.worker, anotado.pollarDePrueba]) expect(r.salida).not.toContain(s);
    expect(existsSync(resumen)).toBe(false);
  }, 60_000);
});

describe("el previo al correrlo solo", () => {
  it("tapa con los secretos de su carpeta lo que trae un error", async () => {
    const c = copia();
    const secreto = "un secreto de la prueba con espacios 123";
    writeFileSync(join(c.portero, ".dev.vars"), `ADMIN_TOKEN="${secreto}"\n`);
    const k = () => Keypair.random();
    writeFileSync(join(c.portero, ".prueba.json"), JSON.stringify({ patrocinadora: k().publicKey(), fria: k().secret(), worker: k().secret(), pollarDePrueba: k().secret(), adminToken: "a".repeat(48) }));
    const r = await correr(c, join(c.portero, "prueba-local", "previo.mjs"), ["--hoy"], { SECRETO_DE_LA_PRUEBA: secreto });
    expect(r.codigo, r.salida).toBe(2);
    expect(r.salida).toMatch(/previo: no se pudo leer la red de prueba/);
    expect(r.salida).toContain("[secreto]");
    expect(r.salida).not.toContain(secreto);
  });
});

describe("el redactor de la preparación conoce lo que la corrida genera, apenas lo genera", () => {
  it("un error antes de que la clave nueva llegue a un archivo de prueba la muestra tapada", async () => {
    const c = copia();
    const anotada = join(c.portero, "..", "..", "clave-vista.txt");
    // La precarga mira la clave nueva al nacer (los 24 bytes de randomBytes) y hace fallar la escritura de .prueba.json con
    // ella en el mensaje: así la clave no está en ningún archivo de prueba, y solo el redactor que la sumó al nacer la tapa.
    const precarga = join(c.portero, "..", "..", "clave-al-nacer.mjs");
    writeFileSync(
      precarga,
      [
        'import crypto from "node:crypto";',
        'import fs from "node:fs";',
        'import { syncBuiltinESMExports } from "node:module";',
        "const azar = crypto.randomBytes;",
        "let clave = null;",
        "crypto.randomBytes = (...a) => {",
        "  const b = azar(...a);",
        '  if (a[0] === 24 && typeof a[1] !== "function") {',
        '    clave = b.toString("hex");',
        `    fs.writeFileSync(${JSON.stringify(anotada)}, clave);`,
        "  }",
        "  return b;",
        "};",
        "const renombrar = fs.renameSync;",
        "fs.renameSync = (de, a) => {",
        '  if (String(a).endsWith(".prueba.json")) throw new Error(`no se pudo escribir .prueba.json, con la clave ${clave}`);',
        "  return renombrar(de, a);",
        "};",
        "syncBuiltinESMExports();",
        'globalThis.fetch = async () => { throw new Error("sin red en la prueba"); };',
        "",
      ].join("\n"),
    );
    const r = await correr({ precarga }, join(c.portero, "preparar-testnet.mjs"), []);
    expect(r.codigo, r.salida).toBe(1);
    const clave = readFileSync(anotada, "utf8");
    expect(clave).toMatch(/^[0-9a-f]{48}$/);
    expect(r.salida).toMatch(/no se pudo escribir \.prueba\.json, con la clave \[secreto\]/);
    expect(r.salida).not.toContain(clave);
    // Ni .prueba.json ni su temporal quedaron: la clave no está en ningún archivo de prueba.
    expect(readdirSync(c.portero).filter((f) => f.startsWith(".prueba"))).toEqual([]);
  });
});

/**
 * Una red de prueba falsa, como precarga: el grifo, el RPC (la cuenta, el envío y el estado de una transacción) y el Horizon
 * de la red de prueba contestan como si todo saliera bien, sin salir de la máquina. El Horizon lee las llaves de la base del
 * `.prueba.json` que la preparación anotó antes de pedir nada, así la comprobación de los pesos pasa como en la red de verdad.
 */
function redFalsa(prueba) {
  return [
    'import { readFileSync } from "node:fs";',
    'import { Keypair, xdr } from "@stellar/stellar-sdk";',
    `const PRUEBA = ${JSON.stringify(prueba)};`,
    "const enviadas = new Map();",
    'const json = (x) => new Response(JSON.stringify(x), { status: 200, headers: { "content-type": "application/json" } });',
    "globalThis.fetch = async (entrada, init = {}) => {",
    "  const url = new URL(String(entrada && entrada.url ? entrada.url : entrada));",
    '  if (url.origin === "https://friendbot.stellar.org") return json({ hash: "ok" });',
    '  if (url.origin === "https://horizon-testnet.stellar.org") {',
    '    const p = JSON.parse(readFileSync(PRUEBA, "utf8"));',
    "    const f = Keypair.fromSecret(p.fria).publicKey();",
    "    const w = Keypair.fromSecret(p.worker).publicKey();",
    "    return json({ signers: [{ key: p.patrocinadora, weight: 0 }, { key: f, weight: 2 }, { key: w, weight: 1 }], thresholds: { low_threshold: 1, med_threshold: 2, high_threshold: 2 } });",
    "  }",
    '  if (url.origin === "https://soroban-testnet.stellar.org") {',
    '    const pedido = JSON.parse(typeof init.body === "string" ? init.body : new TextDecoder().decode(init.body));',
    '    const responder = (result) => json({ jsonrpc: "2.0", id: pedido.id, result });',
    '    if (pedido.method === "getLedgerEntries") {',
    "      const clave = pedido.params.keys[0];",
    '      const k = xdr.LedgerKey.fromXDR(clave, "base64");',
    '      const cuenta = typeof k.account === "function" ? k.account().accountId() : k.account.accountId;',
    '      const dato = xdr.LedgerEntryData.account(new xdr.AccountEntry({ accountId: cuenta, balance: xdr.Int64.fromString("100000000000"), seqNum: xdr.Int64.fromString("1"), numSubEntries: 0, inflationDest: null, flags: 0, homeDomain: "", thresholds: Buffer.from([1, 0, 0, 0]), signers: [], ext: xdr.AccountEntryExt.v0() })).toXDR("base64");',
    "      return responder({ latestLedger: 1000, entries: [{ key: clave, xdr: dato, lastModifiedLedgerSeq: 1 }] });",
    "    }",
    '    if (pedido.method === "sendTransaction") {',
    '      const hash = String(enviadas.size + 1).padStart(64, "0");',
    "      enviadas.set(hash, pedido.params.transaction);",
    '      return responder({ status: "PENDING", hash, latestLedger: 1000, latestLedgerCloseTime: "1700000000" });',
    "    }",
    '    if (pedido.method === "getTransaction") {',
    '      const resultado = new xdr.TransactionResult({ feeCharged: xdr.Int64.fromString("100"), result: xdr.TransactionResultResult.txSuccess([]), ext: xdr.TransactionResultExt.v0() }).toXDR("base64");',
    '      const meta = xdr.TransactionMeta.v2(new xdr.TransactionMetaV2({ txChangesBefore: [], operations: [], txChangesAfter: [] })).toXDR("base64");',
    '      return responder({ status: "SUCCESS", txHash: pedido.params.hash, latestLedger: 1000, latestLedgerCloseTime: "1700000000", oldestLedger: 1, oldestLedgerCloseTime: "1600000000", ledger: 999, createdAt: "1700000000", applicationOrder: 1, feeBump: false, envelopeXdr: enviadas.get(pedido.params.hash), resultXdr: resultado, resultMetaXdr: meta });',
    "    }",
    "  }",
    '  throw new Error("la red falsa no conoce " + url.origin + url.pathname);',
    "};",
    "",
  ].join("\n");
}

describe("el camino de éxito de --privado", () => {
  it("escribe el resumen solo en su ruta, la base en la carpeta del portero, todo solo para su dueño, también al rehacerlo", async () => {
    const c = copia();
    const red = join(c.portero, "..", "..", "red-falsa.mjs");
    writeFileSync(red, redFalsa(join(c.portero, ".prueba.json")));
    const afuera = mkdtempSync(join(tmpdir(), "resumen-exito-"));
    borrar.push(afuera);
    // La carpeta del resumen todavía no existe: la crea la preparación.
    const carpeta = join(afuera, "resumenes");
    const resumen = join(carpeta, "testnet.md");
    const antes = new Set(readdirSync(c.portero));
    const r = await correr({ precarga: red }, join(c.portero, "preparar-testnet.mjs"), ["--privado", resumen]);
    expect(r.codigo, r.salida).toBe(0);
    expect(r.salida).toContain(`resumen guardado en ${resumen}`);
    // Lo que escribió: el resumen, solo en su carpeta, y la base y su .dev.vars en la carpeta del portero, sin temporales.
    expect(readdirSync(carpeta)).toEqual(["testnet.md"]);
    expect(readdirSync(c.portero).filter((f) => !antes.has(f)).sort()).toEqual([".dev.vars", ".prueba.json"]);
    const base = JSON.parse(readFileSync(join(c.portero, ".prueba.json"), "utf8"));
    expect(base.estadoBase).toBeUndefined();
    const texto = readFileSync(resumen, "utf8");
    expect(texto).toContain(base.patrocinadora);
    expect(texto).toContain(base.adminToken);
    // Solo para su dueño, donde el sistema lo comprueba (en Windows el modo no se aplica: ahí lo cuida la ruta).
    if (process.platform !== "win32") for (const f of [resumen, join(c.portero, ".prueba.json"), join(c.portero, ".dev.vars")]) expect(statSync(f).mode & 0o777, f).toBe(0o600);
    // Ninguna semilla en lo que imprimió.
    expect(r.salida).not.toMatch(/S[A-Z2-7]{55}/);

    // Si el resumen ya existía con otro modo, al rehacer la base queda nuevo y otra vez solo para su dueño.
    chmodSync(resumen, 0o644);
    const r2 = await correr({ precarga: red }, join(c.portero, "preparar-testnet.mjs"), ["--rehacer", "--privado", resumen]);
    expect(r2.codigo, r2.salida).toBe(0);
    const otra = JSON.parse(readFileSync(join(c.portero, ".prueba.json"), "utf8"));
    expect(otra.patrocinadora).not.toBe(base.patrocinadora);
    expect(readFileSync(resumen, "utf8")).toContain(otra.patrocinadora);
    expect(readdirSync(carpeta)).toEqual(["testnet.md"]);
    if (process.platform !== "win32") expect(statSync(resumen).mode & 0o777).toBe(0o600);
  }, 60_000);
});
