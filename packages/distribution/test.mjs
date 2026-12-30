// Después de armar sdk y check. Solo las dependencias se resuelven desde el registro.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { gzipSync } from "node:zlib";
import { runnerImport } from "vite";
import { testPage } from "./page.mjs";

const packages = join(import.meta.dirname, "..");
const project = mkdtempSync(join(tmpdir(), "tinkazo-pack-"));
const modules = join(project, "node_modules");
const license = readFileSync(join(packages, "../LICENSE"), "utf8");

function npm(...args) {
  return execFileSync("npm", [...args, "--ignore-scripts", "--no-audit", "--no-fund", "--no-update-notifier"], {
    cwd: project,
    env: { PATH: process.env.PATH, HOME: project, npm_config_registry: "https://registry.npmjs.org/", npm_config_globalconfig: join(project, "empty.npmrc") },
  });
}

function installed(pack) {
  const dest = join(modules, pack.name);
  const info = JSON.parse(readFileSync(join(dest, "package.json")));
  const lock = JSON.parse(readFileSync(join(project, "package-lock.json")));
  assert.equal(lock.packages[`node_modules/${pack.name}`].integrity, pack.integrity);
  assert.equal(info.private, true, pack.name);
  assert.equal(readFileSync(join(dest, "LICENSE"), "utf8"), license);
  console.log(pack.filename, pack.integrity);
  return { ...info, dist: join(dest, "dist") };
}

try {
  writeFileSync(join(project, "package.json"), JSON.stringify({ private: true, type: "module" }));
  const packs = JSON.parse(npm("pack", join(packages, "sdk"), join(packages, "check"), "--json", "--offline"));
  npm("install", ...packs.map(({ filename }) => `./${filename}`));
  const [sdk, check] = packs.map(installed);
  const files = new Map();
  for (const [pkg, file, phase, limit] of [
    [sdk, "index.js", "Node, sin dependencias"],
    [sdk, "tinkazo.browser.js", "inicial"],
    [sdk, "offline.js", "antes de conectar"],
    [check, "tinkazo-check.js", "inicial", 5000],
    [check, "tinkazo-check-more.js", "diferido", 180000],
  ]) {
    const code = readFileSync(join(pkg.dist, file));
    const gzip = gzipSync(code, { level: 9 }).length;
    const integrity = `sha384-${createHash("sha384").update(code).digest("base64")}`;
    const path = `/${pkg.name}/${pkg.version}/${file}`;
    console.log(path, phase, code.length, "bytes, gzip:", gzip, integrity);
    if (limit) assert.ok(gzip < limit);
    if (file === "index.js") continue;
    assert.ok(code.includes(license.trim()));
    files.set(file, { path, code, integrity });
  }

  const consumer = join(project, "example.mts");
  writeFileSync(consumer, `
    import * as sdk from "${sdk.name}";
    import * as web from "${sdk.name}/browser";
    import { reviewDraw, type DrawReview } from "${sdk.name}/offline";
    import "${check.name}";
    const button: HTMLElementTagNameMap["tinkazo-check"] = document.createElement("tinkazo-check");
    export const entries: (typeof sdk)[] = [sdk, web];
    export const review: DrawReview = reviewDraw({ what: "2 places", people: ["P-1", "P-2"], winners: 1 });
  `);
  execFileSync(join(packages, "../node_modules/.bin/tsc"), ["--strict", "--module", "nodenext", "--target", "es2022", "--noEmit", consumer], { cwd: project, stdio: "inherit" });
  // El botón necesita DOM. En Node solo se ejecutan las dos entradas del SDK.
  writeFileSync(consumer, `export { Tinkazo as node } from "${sdk.name}"; export { Tinkazo as web } from "${sdk.name}/browser";`);
  const entries = await import(pathToFileURL(consumer));
  const { redDeMentira } = (await runnerImport(join(packages, "pruebas/red-de-mentira.ts"), { configFile: false })).module;
  for (const Tinkazo of Object.values(entries)) {
    const net = redDeMentira();
    const options = [{ fetch: net.fetch }, { clock: net.clock }];
    const client = await Tinkazo.connect(...options);
    const result = await (await client.seal({ what: "2 places", people: Array.from({ length: 20 }, (_, i) => `P-${i}`), winners: 2, alternates: 1 })).draw();
    const checked = await Tinkazo.verify(result.receipt, ...options);
    assert.equal(checked.status, "valid");
    assert.deepEqual(checked.winners, result.winners);
    assert.deepEqual(checked.alternates, result.alternates);
  }
  await testPage(files, project);
} finally {
  rmSync(project, { recursive: true, force: true });
}
