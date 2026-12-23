// Las caras de la gente en cada lugar de la página, con el sitio construido.  CASOS=importar,comprobar  VISTAS=compu-dark,cel-light
import { mkdirSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { preview, runnerImport } from "vite";
import { Keypair } from "@stellar/stellar-sdk";
import { launch, sleep } from "../scripts/lib/browser.mjs";

const out = join(".tmp-agente", process.env.CARPETA || "caras");
mkdirSync(out, { recursive: true });
setTimeout(() => { console.log("TOPE"); process.exit(3); }, 20 * 60_000).unref();
const trae = async (f) => (await runnerImport(resolve(f), { configFile: false, logLevel: "silent" })).module;
const { encodeProof } = await trae("src/protocol/proof.ts");
const CADENA = "52db9ba70e0cc0f6eaf7803dd07447a1f5477735fd3f661792ba94600c84e971";
const RONDA = 1000000;
let firma = "";
for (let i = 0; i < 4 && !firma; i++) firma = await fetch(`https://api.drand.sh/${CADENA}/public/${RONDA}`).then((r) => r.json()).then((r) => r.signature, () => "");
console.log("firma", firma.length);
const COMUNES = ["Ana Quispe", "ANA QUISPE", "Aná Quispe", "Nora Paz", "Nóra Paz", "Beto Rojas", "Beto Rojas Nina", "BETO ROJAS", "Nora Choque", "Ana Mamani", "Beto Vargas", "Nora Nina"];
const gente = (n) => [...COMUNES, ...Array.from({ length: Math.max(0, n - 12) }, (_, i) => `${["Ana", "Nora", "Beto"][i % 3]} ${["Rojas", "Choque", "Paz", "Nina", "Mamani", "Flores", "Cruz"][i % 7]} ${["Arce", "Poma", "Soto", "Lima", "Ortiz"][i % 5]} ${i}`)].slice(0, n);
const csv = (n) => "nombre,correo\n" + gente(n).map((x, i) => `${x},p${i}@example.org`).join("\n");

const PUERTO = Number(process.env.PUERTO || 4377), base = `http://localhost:${PUERTO}`;
const sitio = await preview({ preview: { port: PUERTO, strictPort: true }, logLevel: "error" });
const b = await launch({ port: Number(process.env.CDP_PORT || 9877), exige3D: false });
const MEDIR = `window.__largas = []; try { new PerformanceObserver((l) => { for (const e of l.getEntries()) window.__largas.push([Math.round(e.startTime), Math.round(e.duration)]); }).observe({ type: 'longtask', buffered: true }); } catch {}`;
async function abrir(vista, camino, { antes = "", bloquear = [] } = {}) {
  const [v, tema] = vista.split("-"), cel = v !== "compu", [w, h] = { compu: [1366, 768], cel: [390, 844], chica: [320, 640] }[v];
  const p = await b.open("about:blank");
  await p.send("Emulation.setDeviceMetricsOverride", { width: w, height: h, deviceScaleFactor: cel ? 2 : 1, mobile: cel, screenWidth: w, screenHeight: h });
  await p.send("Emulation.setFocusEmulationEnabled", { enabled: true });
  await p.send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-color-scheme", value: tema }] });
  await p.send("Page.addScriptToEvaluateOnNewDocument", { source: MEDIR + antes });
  if (bloquear.length) { await p.send("Network.enable"); await p.send("Network.setBlockedURLs", { urls: bloquear }); }
  await p.send("Page.navigate", { url: `${base}${camino}${camino.includes("?") ? "&" : "?"}theme=${tema}&lang=es`.replace(/(#[^?&]*)([?&].*)$/, "$2$1") });
  p.foto = async (n) => { await p.screenshot(join(out, `${n}-${vista}.png`)); };
  p.que = async (js, ms = 60000) => { const r = await p.waitFor(js, ms); if (!r.ok) console.log("  NO LLEGÓ", js); return r.ok; };
  return p;
}
const EMBLEMAS = `[...document.querySelectorAll('img[src^="data:image/svg+xml"], .avatar-tinta')].filter((i) => /viewBox=%220%200%207%207|viewBox='0 0 7 7'|avatar-tinta|%23191919/.test(i.src || i.getAttribute('class') || '') && i.checkVisibility?.()).length`;
const herramienta = async (vista, o) => { const p = await abrir(vista, "/#sortear", o); await p.que("document.body.dataset.mundoListo === '1'"); await sleep(1500); return p; };
const subir = (p, n) => p.eval(`(async () => { const i = document.querySelector('#csv'); const dt = new DataTransfer(); dt.items.add(new File([${JSON.stringify(csv(n))}], 'invitados.csv', { type: 'text/csv' })); i.files = dt.files; window.__t0 = performance.now(); window.__largas = []; i.dispatchEvent(new Event('change', { bubbles: true })); return true; })()`);
const ESPERA_FILAS = "document.querySelectorAll('.imp-rows li').length > 0";

const CASOS = {
  async importar(v) {
    const p = await herramienta(v); await subir(p, 60); await p.que(ESPERA_FILAS); await sleep(4500); await p.foto("importar");
    await p.eval("document.querySelector('.imp-rows').scrollIntoView({ block: 'start' })"); await sleep(3500); await p.foto("importar-lista");
    console.log("  retratos", await p.eval("document.querySelectorAll('.imp-rows .mu-retrato').length"), "emblemas", await p.eval(EMBLEMAS));
    return p;
  },
  async medir(v) {
    for (const n of [12, 60, 200, 1000]) {
      const p = await herramienta(v); await subir(p, n); await p.que(ESPERA_FILAS);
      const t = await p.eval("Math.round(performance.now() - window.__t0)"); await sleep(3000); await p.eval("window.__antes = window.__largas; true");
      const toque = await p.eval("(async () => { window.__largas = []; const c = document.querySelectorAll('.imp-rows input[type=checkbox]')[3]; const a = performance.now(); c.click(); const b = performance.now(); await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))); return [Math.round(b - a), Math.round(performance.now() - a)]; })()");
      console.log(`  importar ${n}: a la vista en ${t} ms, tareas largas ${JSON.stringify(await p.eval("window.__antes"))}, con figura ${await p.eval("document.querySelectorAll('.imp-rows .cara-persona > .fig').length")}, un toque ${JSON.stringify(toque)} ms, tareas largas del toque ${JSON.stringify(await p.eval("window.__largas"))}`);
      await p.send("Page.close").catch(() => 0);
      const enlace = "/verificar.html#" + await encodeProof({ v: 2, names: gente(n), round: RONDA, signature: firma, prize: "Termo" });
      const q = await abrir(v, enlace); await q.que("document.querySelectorAll('#v-names > i').length > 0"); await sleep(5000);
      console.log(`  comprobar ${n}: renglones ${await q.eval("document.querySelectorAll('#v-names > i').length")}, con figura ${await q.eval("document.querySelectorAll('#v-names .s-carita > svg').length")}, tareas largas ${JSON.stringify(await q.eval("window.__largas"))}`);
      await q.eval("document.getElementById('v-names').scrollTop = 1e6; window.__largas = []; true"); await sleep(700);
      console.log(`    al fondo: el último tiene figura ${await q.eval("!!document.querySelector('#v-names > i:last-child .s-carita > svg')")}, tareas largas ${JSON.stringify(await q.eval("window.__largas"))}`);
      await q.send("Page.close").catch(() => 0);
    }
  },
  async comprobar(v) {
    const p = await abrir(v, "/verificar.html#" + await encodeProof({ v: 2, names: gente(60), round: RONDA, signature: firma, prize: "Termo" }));
    await p.que("document.querySelectorAll('#s-ganadores .s-alza').length > 0"); await sleep(5000); await p.foto("comprobar");
    await p.eval("(() => { const c = document.getElementById('v-buscar'); c.value = 'Beto Rojas Nina'; c.dispatchEvent(new Event('input', { bubbles: true })); c.scrollIntoView({ block: 'center' }); return true; })()"); await sleep(1500); await p.foto("comprobar-lista");
    console.log("  emblemas", await p.eval(EMBLEMAS), "gano", await p.eval("document.querySelector('#v-winners .winner-name')?.textContent"));
  },
  async mis(v) {
    const quien = Keypair.random();
    const h = Math.floor(Date.now() / 1000), l = gente(60), e = (o) => ({ organizer: quien.publicKey(), listHash: String(o.id).padStart(64, "a"), count: 60, numWinners: 1, round: 1000 + Number(o.id), sealedAt: h - 86400, drawTx: "a", sealTx: "b", names: l, ...o });
    const filas = [e({ id: "31", prize: "Termo", winners: ["ANA QUISPE"] }), e({ id: "32", prize: "Bici", winners: ["Aná Quispe", "Nóra Paz"], numWinners: 2 }), e({ id: "33", prize: "Polera", winners: ["Beto Rojas Nina"] })];
    const p = await abrir(v, "/?red=prueba#mis-sorteos", { antes: `if (!sessionStorage.s) { sessionStorage.s = 1; for (const r of ['testnet', 'mainnet']) localStorage.setItem('tinkazo.history.' + r, ${JSON.stringify(JSON.stringify(filas))}); localStorage.setItem('tinkazo.guest.secret.testnet', '${quien.secret()}'); localStorage.setItem('tinkazo.session.kind.testnet', 'guest'); }` });
    await p.que("document.querySelectorAll('.hist-card .vn-escena').length > 0", 30000); await sleep(1500); await p.foto("mis-sorteos");
  },
  async miscortado(v) {
    const quien = Keypair.random();
    const h = Math.floor(Date.now() / 1000), l = gente(60), e = (o) => ({ organizer: quien.publicKey(), listHash: String(o.id).padStart(64, "a"), count: 60, numWinners: 1, round: 1000 + Number(o.id), sealedAt: h - 86400, drawTx: "a", sealTx: "b", names: l, ...o });
    const filas = [e({ id: "31", prize: "Termo", winners: ["ANA QUISPE"] }), e({ id: "32", prize: "Bici", winners: ["Aná Quispe", "Nóra Paz"], numWinners: 2 }), e({ id: "33", prize: "Polera", winners: ["Beto Rojas Nina"], noCoincide: true })];
    const p = await abrir(v, "/?red=prueba#mis-sorteos", { bloquear: ["*/assets/gente-de-las-tarjetas-*"], antes: `if (!sessionStorage.s) { sessionStorage.s = 1; for (const r of ['testnet', 'mainnet']) localStorage.setItem('tinkazo.history.' + r, ${JSON.stringify(JSON.stringify(filas))}); localStorage.setItem('tinkazo.guest.secret.testnet', '${quien.secret()}'); localStorage.setItem('tinkazo.session.kind.testnet', 'guest'); }` });
    await p.que("document.querySelectorAll('.hist-card .vn-escena').length > 0", 30000); await sleep(1500); await p.foto("mis-cortado"); console.log("  faltan", await p.eval("document.querySelectorAll('[data-falta]').length"), "personas por tarjeta", await p.eval("JSON.stringify([...document.querySelectorAll('.hist-card')].map((c) => [c.querySelector('h3').textContent, c.querySelectorAll('.vn-persona').length]))"), "emblemas", await p.eval(EMBLEMAS));
  },
  async chip(v) {
    const quien = Keypair.random();
    const h = Math.floor(Date.now() / 1000), l = gente(60), e = (o) => ({ organizer: quien.publicKey(), listHash: String(o.id).padStart(64, "a"), count: 60, numWinners: 1, round: 1000 + Number(o.id), sealedAt: h - 86400, drawTx: "a", sealTx: "b", names: l, ...o });
    const filas = [e({ id: "31", prize: "Termo", winners: ["ANA QUISPE"] }), e({ id: "32", prize: "Bici", winners: ["Aná Quispe", "Nóra Paz"], numWinners: 2 }), e({ id: "33", prize: "Polera", winners: ["Beto Rojas Nina"] })];
    const p = await abrir(v, "/?red=prueba#mis-sorteos", { bloquear: ["*/assets/vestir-*"], antes: `if (!sessionStorage.s) { sessionStorage.s = 1; for (const r of ['testnet', 'mainnet']) localStorage.setItem('tinkazo.history.' + r, ${JSON.stringify(JSON.stringify(filas))}); localStorage.setItem('tinkazo.guest.secret.testnet', '${quien.secret()}'); localStorage.setItem('tinkazo.session.kind.testnet', 'guest'); }` });
    await p.que("document.querySelector('.cuenta-chip.dentro')", 30000); await sleep(1500); await p.foto("chip");
    console.log("  chip", await p.eval("document.querySelector('.cuenta-chip .cc-cara').innerHTML.slice(0, 160)"), "emblemas", await p.eval(EMBLEMAS));
    await p.eval("document.querySelector('.cuenta-chip.dentro').click()"); await p.que("document.querySelector('.acct-face')"); await sleep(800); await p.foto("tu-cuenta");
    console.log("  cuenta", await p.eval("document.querySelector('.acct-face').outerHTML.slice(0, 160)"));
    await p.eval("document.querySelector('main').insertAdjacentHTML('beforeend', '<div class=\"winner-card\"><span class=\"cara-persona\"></span></div>')");
    for (const [w, h] of [[1366, 768], [390, 844], [844, 390]]) { await p.send("Emulation.setDeviceMetricsOverride", { width: w, height: h, deviceScaleFactor: 1, mobile: false }); await sleep(400); console.log("  tarjeta", w, h, await p.eval("getComputedStyle(document.querySelector('.winner-card > .cara-persona')).width")); }
  },
  async mismuchos(v) {
    // Sesenta sorteos con listas distintas de 200, en un teléfono cuatro veces más lento.
    const quien = Keypair.random(), h = Math.floor(Date.now() / 1000);
    const filas = Array.from({ length: 60 }, (_, i) => { const l = gente(200).map((n) => n + " " + i); return { id: String(100 + i), organizer: quien.publicKey(), listHash: String(i).padStart(64, "a"), count: 200, numWinners: 1, round: 1000 + i, sealedAt: h - 86400 - i, drawTx: "a", sealTx: "b", names: l, prize: "Termo", winners: [l[i % 12]] }; });
    const p = await abrir(v, "/?red=prueba#mis-sorteos", { antes: `if (!sessionStorage.s) { sessionStorage.s = 1; for (const r of ['testnet', 'mainnet']) localStorage.setItem('tinkazo.history.' + r, ${JSON.stringify(JSON.stringify(filas))}); localStorage.setItem('tinkazo.guest.secret.testnet', '${quien.secret()}'); localStorage.setItem('tinkazo.session.kind.testnet', 'guest'); }` });
    await p.send("Emulation.setCPUThrottlingRate", { rate: 4 });
    await p.que("document.querySelectorAll('.hist-card .vn-escena').length > 0", 30000); await sleep(9000); await p.foto("mismuchos");
    console.log("  escenas", await p.eval("document.querySelectorAll('.hist-card .vn-escena').length"), "con gente", await p.eval("document.querySelectorAll('.hist-card .vn-escena .vn-persona').length"), "tareas largas", JSON.stringify(await p.eval("window.__largas")));
  },
  async lento(v) {
    // Un teléfono cuatro veces más lento: cargar 200 y destildar a alguien.
    for (const n of [60, 200, 300]) {
      const p = await herramienta(v); await p.send("Emulation.setCPUThrottlingRate", { rate: 4 }); await subir(p, n); await p.que(ESPERA_FILAS); await sleep(5000);
      const antes = await p.eval("window.__largas"); await p.eval("(() => { window.__largas = []; document.querySelectorAll('.imp-rows input[type=checkbox]')[3].click(); return true; })()"); await sleep(2500);
      console.log(`  lento ${n}: al abrir ${JSON.stringify(antes)}, al destildar ${JSON.stringify(await p.eval("window.__largas"))}`);
      await p.send("Page.close").catch(() => 0);
    }
  },
  async evento(v) {
    const { encodeEvento } = await trae("src/protocol/evento.ts"), n = gente(60), otra = [...n].reverse().slice(0, 40);
    const q = await abrir(v, "/evento.html#" + await encodeEvento("Feria de fin de anio", [{ v: 2, names: n, round: RONDA, signature: firma, prize: "Termo", ganadores: ["Nora Nina Arce 10"] }, { v: 2, names: otra, round: RONDA, signature: firma, prize: "Bici", ganadores: [otra[0]] }]));
    await q.que("document.querySelectorAll('#ev-lista .s-alza').length > 0", 20000); await sleep(4000); await q.foto("evento");
    await q.eval("document.querySelector('.ev-sorteo').scrollIntoView({ block: 'start' })"); await sleep(1500); await q.foto("evento-lista"); console.log("  emblemas", await q.eval(EMBLEMAS));
  },
  async celular(v) {
    const ahora = Math.floor((Date.now() / 1000 - 1692803367) / 3) + 300;
    const k = process.env.CONTRATO, q = await abrir(v, "/#espectador=" + Buffer.from(JSON.stringify({ v: 1, r: ahora, g: "race", p: "normal", w: 1, z: "Termo", n: gente(12), net: "testnet", k, i: "31", q: 0, h: 1 })).toString("base64url"));
    await q.que("document.querySelectorAll('.espera-nombres .cara-persona').length > 0", 20000); await sleep(3000); await q.foto("celular");
    // Donde no hay escena viva se ve la cinta: se la muestra y se mide el lugar de cada cara.
    await q.eval("document.querySelector('.espera.con-micro')?.classList.remove('con-micro'); document.querySelector('.espera-nombres').hidden = false; for (const e of document.querySelectorAll('.espera-cinta')) e.style.animation = 'none'; true"); await sleep(2500); await q.foto("cinta");
    console.log("  cara", await q.eval("(() => { const c = document.querySelector('.espera-nombres .cara-persona'), r = c.getBoundingClientRect(), e = getComputedStyle(c); return JSON.stringify([r.width, r.height, e.borderTopWidth, e.paddingLeft, e.backgroundColor]); })()"));
    console.log("  caras", await q.eval("document.querySelectorAll('.espera-nombres .cara-persona').length"), "con figura", await q.eval("document.querySelectorAll('.espera-nombres .cara-persona > .fig').length"), "emblemas", await q.eval(EMBLEMAS));
  },
  async perfil(v) {
    const n = 300, p = await herramienta(v); await p.send("Emulation.setCPUThrottlingRate", { rate: 4 });
    await p.send("Profiler.enable"); await p.send("Profiler.start"); const t0 = await p.eval("performance.now()");
    await subir(p, n); await p.que(ESPERA_FILAS); await sleep(7000);
    const { profile } = await p.send("Profiler.stop"), largas = await p.eval("window.__largas");
    console.log("  largas", JSON.stringify(largas), t0);
    const de = new Map(profile.nodes.map((x) => [x.id, x])), padre = new Map(); for (const x of profile.nodes) for (const h of x.children ?? []) padre.set(h, x.id);
    const nom = (x) => `${x.callFrame.functionName || "(anon)"}@${x.callFrame.url.split("/").pop().slice(0, 22)}:${x.callFrame.lineNumber}`;
    let t = 0; const muestras = profile.samples.map((id, i) => [id, (t += profile.timeDeltas[i]) / 1000 + t0, profile.timeDeltas[i] / 1000]);
    for (const [ini, dura] of largas) {
      const tot = new Map(), solo = new Map();
      for (const [id, cuando, d] of muestras) {
        if (cuando < ini - 5 || cuando > ini + dura + 5) continue;
        solo.set(nom(de.get(id)), (solo.get(nom(de.get(id))) ?? 0) + d);
        const vistos = new Set(); for (let k = id; k; k = padre.get(k)) { const m = nom(de.get(k)); if (!vistos.has(m)) { vistos.add(m); tot.set(m, (tot.get(m) ?? 0) + d); } }
      }
      const top = (m, c) => [...m].sort((a, b) => b[1] - a[1]).slice(0, c).map(([a, b]) => `${Math.round(b)} ${a}`).join("\n      ");
      console.log(`  == tarea de ${dura} en ${ini}\n   total:\n      ${top(tot, 45)}\n   solo:\n      ${top(solo, 14)}`);
    }
  },
  async lista(v) {
    const p = await herramienta(v);
    await p.eval(`(() => { const ta = document.getElementById('ta'); ta.value = ${JSON.stringify(gente(12).join("\n"))}; ta.dispatchEvent(new Event('input', { bubbles: true })); return true; })()`);
    await sleep(6000); await p.foto("lista");
    if (await p.eval("(() => { document.querySelector('#mundo-abrir-detalles')?.click(); return true; })()")) { await sleep(900); await p.eval("document.querySelector('#mundo-varias')?.click()"); await sleep(4000); await p.foto("participaciones"); await p.eval("document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); true"); }
    console.log("  emblemas", await p.eval(EMBLEMAS));
  },
  async logo(v) {
    const p = await herramienta(v);
    await p.eval("document.querySelector('#mundo-abrir-detalles')?.click()"); await sleep(900); await p.eval("document.querySelector('#mesa-ficha-logo')?.click()"); await sleep(5000); await p.foto("logo");
    await p.eval("[...document.querySelectorAll('.tablero.gana')].at(-1)?.closest('button')?.click()"); await sleep(1500); await p.foto("logo-gana");
    console.log("  tableros", await p.eval("document.querySelectorAll('.tablero .cara-persona').length"), "con figura", await p.eval("document.querySelectorAll('.tablero .cara-persona > .fig').length"), "emblemas", await p.eval(EMBLEMAS));
  },
  async mesa(v) {
    // La pantalla del mundo no llega a bajar: queda la mesa, y la gente sigue siendo la gente.
    const p = await herramienta(v, { bloquear: ["*/assets/mundo-*"] });
    await p.eval(`(() => { const ta = document.getElementById('ta'); ta.value = ${JSON.stringify(gente(12).join("\n"))}; ta.dispatchEvent(new Event('input', { bubbles: true })); ta.blur(); return true; })()`);
    await sleep(6000); await p.foto("mesa");
    console.log("  mundo", await p.eval("document.body.dataset.mundo ?? 'no'"), "caras", await p.eval("document.querySelectorAll('#ta-columnas .cara-persona > .fig').length"), "emblemas", await p.eval(EMBLEMAS));
  },
};
const solo = (process.env.CASOS || Object.keys(CASOS).join(",")).split(","), vistas = (process.env.VISTAS || "compu-dark,cel-light").split(",");
for (const c of solo) for (const v of c === "medir" || c === "lento" ? vistas.slice(0, 1) : vistas) {
  const t0 = Date.now();
  console.log(`== ${c} ${v}`);
  try { await Promise.race([CASOS[c](v), new Promise((_, no) => setTimeout(() => no(new Error("se pasó de su tiempo")), 170_000))]); } catch (e) { console.log("  FALLA", String(e?.stack || e).slice(0, 600)); }
  for (const p of b.pages ?? []) if (p.exceptions?.length) console.log("  excepciones", JSON.stringify(p.exceptions.splice(0)).slice(0, 500));
  console.log(`   ${Math.round((Date.now() - t0) / 1000)} s`);
}
writeFileSync(join(out, "listo.txt"), "si");
await b.close(); await sitio.close?.(); process.exit(0);
