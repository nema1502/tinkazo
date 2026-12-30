#!/usr/bin/env node
/**
 * Smoke test del sitio con Chrome headless, sin dependencias.
 *
 * Uso:  node scripts/smoke.mjs <url> [--wait "<expresión JS>"] [--selector | --escena] [--timeout 40000]
 *
 * Abre la URL, espera hasta que la expresión sea verdadera (por defecto: hay
 * una tarjeta de ganador) y luego imprime un resumen del DOM y los errores de
 * consola. Sale con código 1 si la condición no se cumple a tiempo o si hubo
 * excepciones o errores de consola. --escena exige el dibujo de ?demo= y que
 * el show llegue a la corona. --selector recorre desde la URL base todos los
 * juegos del selector y los que están en observación, uno por vez, y termina
 * con una línea por juego. Con --json, el resumen.
 *
 * Para revisar un juego a fondo, usá `scripts/audit-game.mjs`.
 */
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { demos, erroresDeHumo, observarDibujo, resumenDelSelector } from "./lib/humo.mjs";
import { launch } from "./lib/browser.mjs";
import { emitirJson } from "./lib/resumen.mjs";

const args = process.argv.slice(2);
const url = args.find((a) => !a.startsWith("--"));
if (!url) {
  console.error("uso: node scripts/smoke.mjs <url> [--wait <js>] [--selector | --escena] [--timeout <ms>]");
  process.exit(2);
}
const opt = (name, def) => {
  const i = args.indexOf(name);
  return i >= 0 && args[i + 1] ? args[i + 1] : def;
};
const waitExpr = opt("--wait", "document.querySelectorAll('.winner-name').length > 0");
const timeoutMs = Number(opt("--timeout", "40000"));

if (args.includes("--selector")) {
  const urls = demos(url);
  const codigos = urls.map((demo) => spawnSync(process.execPath, [fileURLToPath(import.meta.url), demo, "--escena", "--timeout", String(timeoutMs)], { stdio: "inherit" }).status);
  const checks = resumenDelSelector(urls, codigos);
  for (const c of checks) console.log(`${c.ok ? "OK" : "FALLA"} ${c.name}${c.detail ? `: ${c.detail}` : ""}`);
  emitirJson({ auditor: "smoke", objetivo: url, checks });
  process.exit(checks.every((c) => c.ok) ? 0 : 1);
}
const juego = args.includes("--escena") ? new URL(url).searchParams.get("demo") : null;
if (args.includes("--escena") && !juego) {
  console.error("--escena requiere una URL con ?demo=<juego>");
  process.exit(2);
}
const browser = await launch();
try {
  const page = await browser.open(juego ? "about:blank" : url);
  if (juego) {
    await page.send("Page.addScriptToEvaluateOnNewDocument", { source: `(${observarDibujo})()` });
    await page.send("Page.navigate", { url });
  }
  const { ok, elapsed } = await page.waitFor(waitExpr, timeoutMs);
  const summary = JSON.parse(
    await page.eval(`JSON.stringify({
      title: document.title,
      lang: document.documentElement.lang,
      entities: document.getElementById('entities')?.textContent || '',
      proof: document.getElementById('proof')?.textContent || '',
      drawBtn: document.getElementById('btn-draw')?.textContent || '',
      winners: [...document.querySelectorAll('.winner-name')].map(e => e.textContent),
      drandLink: document.getElementById('drand-link')?.getAttribute('href') || '',
      footer: document.querySelector('[data-i="footL"]')?.textContent || '',
      whatsapp: document.getElementById('btn-whatsapp')?.getAttribute('href') || '',
      email: document.getElementById('btn-email')?.getAttribute('href') || '',
    })`),
  );
  const visto = juego ? await page.eval("window.__humoVisto || null") : null;
  const corona = juego ? await page.eval("!!document.getElementById('race-canvas')?.dataset.corona") : false;
  const errores = erroresDeHumo(juego, { visto, corona, consola: page.consoleErrors, avisos: page.consoleWarnings, excepciones: page.exceptions });
  const bien = ok && errores.length === 0;
  if (juego) console.log("  escena:", visto ?? "sin dibujo", corona ? "con corona" : "sin corona");
  console.log(`${bien ? "OK" : ok ? "ERROR" : "TIMEOUT"} tras ${(elapsed / 1000).toFixed(1)} s · ${url}`);
  for (const [k, v] of Object.entries(summary)) {
    console.log(`  ${k}: ${Array.isArray(v) ? JSON.stringify(v) : String(v).slice(0, 160)}`);
  }
  if (errores.length) console.log("  por qué:", errores.slice(0, 5));
  if (page.exceptions.length) console.log("  excepciones:", page.exceptions.slice(0, 3));
  if (page.consoleErrors.length) console.log("  console.error:", page.consoleErrors.slice(0, 3));
  emitirJson({
    auditor: "smoke",
    objetivo: url,
    checks: [{ name: "el sorteo termina sin errores y cumple la espera solicitada", ok: bien, detail: ok ? errores.slice(0, 2).join(" | ") : `no terminó en ${timeoutMs / 1000} s` }],
  });
  process.exitCode = bien ? 0 : 1;
} finally {
  await browser.close();
}
