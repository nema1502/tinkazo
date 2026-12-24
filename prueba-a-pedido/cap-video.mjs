// El botón del video, con un sorteo entero sin cuenta y con la política de contenido de producción.
// Levanta su propio servidor adentro del guion (createServer, en scripts/lib/servidor-vercel.mjs) y lo cierra.
//   sh -c "VITE_VIDEO_DESCARGA=1 VITE_MUNDO=1 pnpm exec vite build && node .tmp-agente/cap-video.mjs"
// VISTAS=cel,compu,chico,acostado,tablet TEMAS=dark,light PREMIOS=Termo LANGS=es N=12 CALIDAD3D= (vacío: el micro sin placa) PASOS=armar,mandar
import { execSync } from "node:child_process";
import { mkdirSync, readdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { launch, sleep } from "../scripts/lib/browser.mjs";
import { leerMp4 } from "../scripts/lib/mp4-leer.mjs";
import { servirComoVercel } from "../scripts/lib/servidor-vercel.mjs";
const raiz = process.cwd(), E = (k, d) => process.env[k] ?? d, salida = join(raiz, ".tmp-agente", E("CARPETA", "caps"));
mkdirSync(salida, { recursive: true });
const servidor = await servirComoVercel({ dist: join(raiz, process.env.DIST ?? "dist"), vercel: JSON.parse(readFileSync(join(raiz, "vercel.json"), "utf8")) }), base = servidor.base;
setTimeout(() => { console.log("TOPE de 22 minutos"); process.exit(3); }, 1_320_000).unref();
const T = { compu: [1366, 768, false, 1], cel: [390, 844, true, 2], chico: [320, 568, true, 2], acostado: [844, 390, true, 2], tablet: [768, 1024, true, 1], zoom: [683, 384, false, 2], tele: [1920, 1080, false, 1], z200: [681, 316, false, 2], medio: [960, 540, false, 1], lap: [1366, 600, false, 1], lap2: [1366, 650, false, 1], bajo: [568, 320, true, 2], tab: [768, 600, false, 1] };
const NOMBRES = "María Fernanda Gutiérrez Villarroel,Beto Mamani,Ana Lucía Quispe Rojas,Diego Armando Rojas Cruz,Elena Choque,Franco Vargas,Gabriela Villca Soto,Hugo Céspedes,Ivana Salazar,Jorge Vilca,Karen Gutiérrez,Lucas Huanca".split(",");
const gente0 = Array.from({ length: Number(E("N", "12")) }, (_, i) => (NOMBRES[i % 12] ?? "") + (i < 12 ? "" : ` ${Math.floor(i / 12) + 1}`));
const gente = process.env.LARGOS ? gente0.map((n, i) => i % 2 ? `Maria de los Angeles Fernandez Villarroel ${i + 1}` : `Juan Sebastian Gutierrez de la Fuente ${i + 1}`) : gente0;
const b = await launch({ port: Number(E("CDP_PORT", "9873")), width: 1440, height: 1000, exige3D: false, extra: process.env.TINKAZO_GPU === "1" ? [] : ["--use-angle=swiftshader"] });
let mal = 0, PICO = 0;
if (process.env.TINKAZO_GPU === "1") setInterval(async () => { try { const { webSocketDebuggerUrl } = await (await fetch(`http://127.0.0.1:${E("CDP_PORT", "9873")}/json/version`)).json(); const w = new WebSocket(webSocketDebuggerUrl); w.onopen = () => w.send(JSON.stringify({ id: 1, method: "SystemInfo.getProcessInfo" })); w.onmessage = (m) => { w.close(); const ids = JSON.parse(m.data).result.processInfo.filter((x) => /renderer|GPU/.test(x.type)).map((x) => x.id); const t = execSync(`powershell -NoProfile -Command "(Get-Process -Id ${ids.join(",")} -ErrorAction SilentlyContinue | Measure-Object PrivateMemorySize64 -Sum).Sum"`, { windowsHide: true }).toString(); PICO = Math.max(PICO, Number(t)); }; } catch { /* todavía no */ } }, 4000).unref();
const anotado = [];
try {
  for (const lang of E("LANGS", "es").split(",")) for (const v of E("VISTAS", "cel,compu").split(",")) for (const tema of E("TEMAS", "dark").split(",")) {
    const [w, h, cel, dpr] = T[v], premios = E("PREMIOS", "Termo").split(","), cual = `${v}-${tema === "dark" ? "noche" : "dia"}-${premios.length}${lang === "en" ? "-en" : ""}${E("X", "")}`;
    const p = await b.open("about:blank"), foto = (n) => p.screenshot(join(salida, `${cual}-${n}.png`)), js = (c) => p.eval(`(async () => { ${c}; return true; })()`);
    const hasta = async (que, ms, dice) => { const r = await p.waitFor(que, ms); if (!r.ok) { await foto("FALLO"); throw new Error(`${cual}: no llegó ${dice}. ${JSON.stringify(p.exceptions.slice(0, 3))} ${JSON.stringify([...new Set(p.consoleErrors)].slice(0, 6))}`); } };
    const clic = (sel) => js(`const e = document.querySelector(${JSON.stringify(sel)}); if (!e) throw new Error('falta'); e.click()`);
    const que = (dice) => js(`const e = [...document.querySelectorAll('.cmp-dlg button')].find((x) => x.checkVisibility() && x.textContent.trim() === ${JSON.stringify(dice)}); if (!e) throw new Error('falta ' + ${JSON.stringify(dice)}); e.click()`);
    const medir = async (n) => {
      const m = JSON.parse(await p.eval(`JSON.stringify((() => { const R = (e) => e.getBoundingClientRect(), d = document.querySelector('dialog[open]') ?? document.querySelector('.sg') ?? document.body, bs = [...d.querySelectorAll('button, summary')].filter((e) => e.checkVisibility() && R(e).width > 2 && !e.closest('.sg-tabla')), c = (e) => (e.getAttribute('aria-label') ?? e.textContent).trim().slice(0, 24), D = R(d), ts = [...d.querySelectorAll('.vd-dice, .pco-ve, .vd-tira, .pco-png')].filter((e) => e.checkVisibility({ visibilityProperty: true }) && R(e).width > 2), P = d.querySelector('.vd-mandos') ? { mandos: [Math.round(R(d.querySelector('.vd-mandos')).top), Math.round(R(d.querySelector('.vd-mandos')).bottom)] } : null; window.__P = P && JSON.stringify({ ...P, H: innerHeight, W: innerWidth });
        return { chicos: bs.filter((e) => R(e).height < 43.5 || R(e).width < 43.5).map(c), fuera: bs.filter((e) => !e.closest('.vd-cuales, .sg-tabla') && (R(e).left < D.left - 1 || R(e).right > D.right + 1 || R(e).top < D.top - 1 || R(e).bottom > Math.min(innerHeight, D.bottom) + 1)).map(c), pisan: bs.flatMap((a, i) => bs.slice(i + 1).filter((x) => !a.contains(x) && !x.contains(a) && !a.closest('.vd-cuales') && !x.closest('.vd-cuales') && R(a).left < R(x).right - 2 && R(x).left < R(a).right - 2 && R(a).top < R(x).bottom - 2 && R(x).top < R(a).bottom - 2).map((x) => c(a) + ' y ' + c(x))), textos: ts.flatMap((e) => [...(R(e).top < D.top - 1 || R(e).bottom > Math.min(innerHeight, D.bottom) + 1 ? [c(e) + ' fuera'] : []), ...bs.filter((x) => !x.closest('.vd-cuales') && R(e).left < R(x).right - 1 && R(x).left < R(e).right - 1 && R(e).top < R(x).bottom - 1 && R(x).top < R(e).bottom - 1).map((x) => c(e) + ' bajo ' + c(x))]), baja: d.scrollHeight - d.clientHeight }; })())`));
      const raro = Object.entries(m).filter(([, x]) => (Array.isArray(x) ? x.length : x > 1));
      if (raro.length) mal++;
      console.log(`${cual}-${n}`, raro.length ? `MAL ${JSON.stringify(Object.fromEntries(raro))}` : "bien", await p.eval('window.__P ?? ""'));
    };
    try {
      await p.send("Emulation.setDeviceMetricsOverride", { width: w, height: h, deviceScaleFactor: dpr, mobile: cel, screenWidth: w, screenHeight: h });
      await p.send("Emulation.setTouchEmulationEnabled", { enabled: cel, maxTouchPoints: cel ? 5 : 1 });
      await p.send("Emulation.setFocusEmulationEnabled", { enabled: true });
      await p.send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: E("QUIETO", "") ? "reduce" : "no-preference" }, { name: "pointer", value: cel ? "coarse" : "fine" }] });
      await p.send("Browser.setDownloadBehavior", { behavior: "allow", downloadPath: salida }).catch(() => p.send("Page.setDownloadBehavior", { behavior: "allow", downloadPath: salida }));
      await p.send("Page.addScriptToEvaluateOnNewDocument", { source: `try { sessionStorage.setItem('tinkazo.sin-cuenta', '1'); } catch {} window.__abre = []; ${E("DORMIDO", "") ? "Object.defineProperty(AudioContext.prototype, 'state', { get: () => 'suspended' }); AudioContext.prototype.resume = () => new Promise(() => {});" : ""} { const F = window.fetch.bind(window); window.fetch = (u, o) => (/c\\.tinkazo\\.app/.test(String(u?.url ?? u)) ? Promise.resolve(new Response(JSON.stringify({ id: 'Ab3dE6gH', borrar: 'x' }), { status: 201 })) : F(u, o)); } window.open = (u) => (window.__abre.push(u), {}); window.__trabada = 0; new PerformanceObserver((l) => { for (const e of l.getEntries()) window.__trabada = Math.max(window.__trabada, e.duration); }).observe({ type: 'longtask' }); ${E("SIN", "").split(",").filter(Boolean).map((k) => `Object.defineProperty(window, '${k}', { value: undefined });`).join(" ")} ${cel ? "navigator.canShare = () => true; navigator.share = async (d) => { window.__manda = { texto: d.text, archivo: d.files?.[0]?.name, pesa: d.files?.[0]?.size }; };" : ""}` });
      const demo = E("DEMO", "");
      await p.send("Page.navigate", { url: demo ? `${base}/?demo=${demo}&instant=1&lead=3&mundo=1&theme=${tema}&lang=${lang}&n=${gente.length}${E("EXTRA", "")}` : `${base}/?${E("SHOW", "") ? "" : "instant=1&"}lead=${E("LEAD", "6")}&mundo=1&juego=${E("JUEGO", "race")}&theme=${tema}&lang=${lang}${E("EXTRA", "")}#sortear` });
      if (demo) { await hasta("document.querySelector('.sg.sg-lista')", 60_000, "quien ganó"); await sleep(1500); await foto("0-demo"); await clic(".sg-x"); await sleep(900); await clic("#btn-proof"); await sleep(1500); await foto("0b-compartir"); await medir("0b-compartir"); await p.send("Page.close"); continue; }
      await hasta("document.body.hasAttribute('data-mundo-vivo') && document.getElementById('ta')", 60_000, "la mesa");
      await js(`const ta = document.getElementById('ta'); ta.value = ${JSON.stringify(gente.join("\n"))}; ta.dispatchEvent(new Event('input', { bubbles: true })); await new Promise((r) => setTimeout(r, 400))`);
      await js(`document.getElementById('mundo-premio-mas').click(); await new Promise((r) => setTimeout(r, 400)); for (const n of ${JSON.stringify(premios)}) { const e = document.getElementById('mundo-premio-nombre'); e.value = n; e.dispatchEvent(new Event('input', { bubbles: true })); e.form.requestSubmit(); await new Promise((r) => setTimeout(r, 500)); } document.querySelector('dialog[open] .mu-cerrar')?.click(); await new Promise((r) => setTimeout(r, 600))`);
      await clic("#btn-freeze");
      const LANZA = "[...document.querySelectorAll('.espera button, #btn-draw, #mundo-sigue')].find((x) => x.checkVisibility() && !x.disabled && /ortear|anzar|raw|aunch|tart|er el juego|atch/.test(x.textContent))";
      await hasta(`document.querySelector('.sg.sg-lista') || ${LANZA}`, 60_000, "el número");
      await js(`if (!document.querySelector('.sg.sg-lista')) ${LANZA}.click()`);
      for (let i = 0; i < premios.length; i++) {
        await hasta(`document.querySelector('.sg.sg-lista')`, Number(E("ESPERA_SHOW", "60000")), `quien ganó ${i + 1}`);
        await sleep(1200);
        const ver = await p.eval("!!document.getElementById('sg-ver-todos')");
        if (ver) { await clic("#sg-ver-todos"); await sleep(1500); break; }
        if (i < premios.length - 1) { await clic("#btn-again-sin"); await sleep(1500); }
      }
      await hasta(E("SIN", "").includes("VideoEncoder") ? "true" : "document.querySelector('.sg #btn-video')", 20_000, "el botón Video");
      await sleep(900); await foto("1-gano"); await medir("1-gano");
      if (E("SIN", "").includes("VideoEncoder")) { await sleep(1500); console.log("  sin codificador, Video:", await p.eval("!!document.getElementById('btn-video')")); await clic("#btn-proof"); await sleep(2500); await foto("1b-solo-foto"); console.log("  Foto o Video:", await p.eval("!!document.querySelector('.vd-que')")); await p.send("Page.close"); continue; }
      if (E("FOTO", "")) { await clic("#btn-proof"); await hasta("document.querySelector('.cmp-dlg [data-mandar]:not(:disabled)') && document.querySelector('.vd-que')", 40_000, "la foto"); await sleep(700); await foto("1c-foto"); await medir("1c-foto"); await clic('.cmp-dlg [data-cerrar]'); await sleep(600); }
      if (E("FRENAR", "")) await p.send("Emulation.setCPUThrottlingRate", { rate: Number(E("FRENAR")) });
      await p.eval("window.__trabada = 0"); await sleep(process.env.TINKAZO_GPU === '1' ? 5000 : 0); const reposo = PICO; PICO = 0;
      const cero = Date.now();
      if (E("ROMPE", "")) { await p.eval("(VideoEncoder.prototype.encode = () => { throw new Error('roto a proposito'); }, true)"); await clic("#btn-video"); await hasta("document.querySelector('.vd-panel[data-como=\"fallo\"]')", 60_000, "el fallo"); await sleep(600); await foto("f-fallo"); await medir("f-fallo"); await p.send("Page.close"); continue; }
      if (E("GESTO", "")) await p.send("Runtime.evaluate", { expression: "document.querySelector('#btn-video').click()", userGesture: true }); else await clic("#btn-video");
      await sleep(1300); await foto("2-abriendo"); await medir("2-abriendo");
      await hasta("document.querySelectorAll('.vd-tira .vd-salio').length >= 4 || document.querySelector('.vd-panel[data-como=\"listo\"], .vd-panel[data-como=\"fallo\"]')", Number(E("ESPERA", "240000")), "los cuadros");
      await foto("3-armando"); await medir("3-armando"); console.log('  barra:', await p.eval("(() => { const e = document.querySelector('.vd-cuales'); return getComputedStyle(e).scrollbarWidth + ' ' + (e.offsetHeight - e.clientHeight); })()"));
      if (E("BURBUJA", "1") === "1") {
        await que(lang === "es" ? "Seguir en la página" : "Back to the page"); await sleep(700); await foto("4-burbuja"); console.log('  burbuja en la escena:', await p.eval("!!document.querySelector('.sg > .vd-burbuja') && !!document.querySelector('.sg > .vd-aviso')"));
        await hasta("document.querySelector('.vd-burbuja.vd-ya')", Number(E("ESPERA", "240000")), "la burbuja lista"); await sleep(700); await foto("5-burbuja-lista");
        await clic(".vd-burbuja");
      }
      await hasta("document.querySelector('.vd-panel[data-como=\"listo\"] video')?.readyState >= 2", Number(E("ESPERA", "240000")), "el video");
      const tardo = (Date.now() - cero) / 1000;
      await p.send("Emulation.setCPUThrottlingRate", { rate: 1 });
      await js("const v = document.querySelector('.vd-panel video'); v.pause(); v.currentTime = 12; await new Promise((r) => setTimeout(r, 700))");
      await foto("6-listo"); await medir("6-listo");
      const antes = new Set(readdirSync(salida));
      await que(lang === "es" ? "Mandar" : "Send"); await sleep(500); await foto("7-mandado"); await medir("7-mandado"); await sleep(1100);
      if (cel) await que(lang === "es" ? "Bajar" : "Save");
      await sleep(2500);
      const bajo = readdirSync(salida).filter((x) => !antes.has(x) && x.endsWith(".mp4"));
      for (const x of bajo) { const m = leerMp4(readFileSync(join(salida, x))); renameSync(join(salida, x), join(salida, `${cual}.mp4`)); anotado.push({ cual, nombre: x, segundos: m.segundos, pistas: m.pistas.map((q) => q.codec), ancho: m.pistas.find((q) => q.tipo === "vide")?.ancho }); }
      if (!bajo.length) { mal++; console.log("  MAL: no se bajó ningún video"); }
      console.log(`  ${cual}: ${tardo.toFixed(1)} s, sin responder ${Math.round(await p.eval("window.__trabada"))} ms, procesos ${Math.round(reposo / 1e6)} a ${Math.round(PICO / 1e6)} MB, memoria ${Math.round((await p.eval("performance.memory?.usedJSHeapSize ?? 0")) / 1e6)} MB, manda ${JSON.stringify(await p.eval("window.__manda ?? null"))}, abre ${JSON.stringify((await p.eval("window.__abre")).map((u) => decodeURIComponent(u).slice(0, 120)))}`);
      // Pedirlo otra vez es en el acto, y la otra forma se arma.
      if (E("OTRA", "") === "1") {
        await que(await p.eval("document.querySelector('.vd-forma[aria-pressed=\"false\"]').textContent.trim()")); await sleep(900); await foto("8-otra-forma");
        await que(await p.eval("document.querySelector('.vd-forma[aria-pressed=\"false\"]').textContent.trim()")); await sleep(300);
        const ya = await p.eval("document.querySelector('.vd-panel').dataset.como"); if (ya !== "listo") { mal++; console.log("  MAL: volver a pedirlo no fue en el acto"); }
      }
      if (E("SONIDO", "")) { await js("document.querySelector('.vd-voz').click()"); await sleep(400); await foto("9-sonido"); await medir("9-sonido"); }
      if (E("AVISO", "")) {
        await clic('.cmp-dlg [data-cerrar]'); await sleep(900);
        const donde = "JSON.stringify([...document.querySelectorAll('.sg-abajo button, .sg-abajo summary')].filter((e) => e.checkVisibility()).map((e) => { const r = e.getBoundingClientRect(); return [Math.round(r.left), Math.round(r.top), Math.round(r.width)]; }))", antes = await p.eval(donde);
        await js("document.getElementById('compartir-aviso').textContent = 'No se pudo abrir Compartir. Fijate si hay internet y probá de nuevo.'"); await sleep(300);
        const igual = antes === (await p.eval(donde)), r = JSON.parse(await p.eval("JSON.stringify((() => { const r = document.getElementById('compartir-aviso').getBoundingClientRect(); return { l: r.left, r: r.right, t: r.top, b: r.bottom, W: innerWidth, H: innerHeight }; })())")), entra = r.l >= 0 && r.r <= r.W && r.t >= 0 && r.b <= r.H;
        if (!igual || !entra) mal++;
        console.log(`  aviso: los botones ${igual ? "no se mueven" : "SE MUEVEN"}, ${entra ? "entra" : "NO ENTRA " + JSON.stringify(r)}`); await foto("10-aviso"); await sleep(9500); const queda = await p.eval("getComputedStyle(document.getElementById('compartir-aviso')).visibility"); if (queda !== "hidden") mal++; console.log("  aviso a los nueve segundos:", queda);
      }
      if (p.exceptions.length || p.consoleErrors.length) console.log("  consola:", [...new Set([...p.exceptions, ...p.consoleErrors])].slice(0, 6).join(" | ").slice(0, 900));
    } catch (e) { mal++; console.log("  MAL", e.message); }
    await p.send("Page.close").catch(() => undefined);
  }
} finally { await b.close(); await servidor.cerrar(); }
console.log(JSON.stringify(anotado, null, 1));
writeFileSync(join(salida, "informe.json"), JSON.stringify(anotado));
console.log(mal ? `${mal} cosas mal` : "todo bien");
process.exit(mal ? 1 : 0);
