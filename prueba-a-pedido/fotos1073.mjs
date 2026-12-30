import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { launch, sleep } from "../scripts/lib/browser.mjs";
import { servirComoVercel } from "../scripts/lib/servidor-vercel.mjs";
import { createServer } from "vite";
// Abre Chrome: va en la maquina de Windows, con sus letras.
const SAL = ".tmp-agente/fotos1073"; mkdirSync(SAL, { recursive: true });
setTimeout(() => { console.error("tope general"); process.exit(3); }, 900_000).unref();
const vite = await createServer({ server: { middlewareMode: true }, appType: "custom", logLevel: "error" });
const { noche } = await vite.ssrLoadModule("/src/comprobar-v3/ayuda-de-pruebas.ts");
const { escribirRecibo } = await vite.ssrLoadModule("/src/recibo-v3/recibo.ts");
const v3 = "#r" + Buffer.from(JSON.stringify(escribirRecibo(noche().recibo())), "utf8").toString("base64url");
await vite.close();
await servirComoVercel({ dist: "dist", vercel: JSON.parse(readFileSync("vercel.json", "utf8")), puerto: 4197 });
const SITIOS = [["antes", "https://tinkazo.app"], ["ahora", "http://127.0.0.1:4197"]];
const NOMBRES = ["Ana Quispe", "Beto Rojas", "Nora Vargas", "Rita Condori", "Pablo Arce", "Eva Luna Choque", "Maria Fernanda de los Angeles Gutierrez Villarroel", "Hugo Paz", "Sol Mamani", "Teo Suarez Aramayo"];
const lista = (n) => Array.from({ length: n }, (_, i) => `${NOMBRES[i % 10]} ${i + 1}`).join("\n");
const nav = await launch({ port: 9791, exige3D: false });
const hechas = [];
async function medida(p, w, h, tactil) {
  await p.send("Emulation.setDeviceMetricsOverride", { width: w, height: h, deviceScaleFactor: 1, mobile: tactil });
  await p.send("Emulation.setTouchEmulationEnabled", { enabled: tactil });
}
async function foto(p, tema, nombre) { await p.screenshot(`${SAL}/${nombre}.png`); hechas.push([tema, nombre]); }
async function paso(que, f) { try { await f(); } catch (e) { console.log(que, "FALLO", String(e).slice(0, 300)); } }
const MIDE = `(() => { const ol = document.querySelector(".vp-nombres, .sala-nombres"); if (!ol) return "sin lista"; const c = ol.getBoundingClientRect(); const r = [...ol.children].map((x) => x.getBoundingClientRect()); return JSON.stringify({ letra: ol.style.fontSize, tramos: ol.hasAttribute("data-tramos"), corre: ol.hasAttribute("data-corre"), top: Math.round(ol.scrollTop), fin: ol.scrollHeight - ol.clientHeight, enteras: r.filter((x) => x.top >= c.top - 1 && x.bottom <= c.bottom + 1 && x.right <= c.right + 1).length, primera: r.findIndex((x) => x.top >= c.top - 1), partidasArriba: r.filter((x) => x.top < c.top - 1 && x.bottom > c.top + 1).length, seSale: ol.scrollWidth - ol.clientWidth }); })()`;
try {
  for (const [q, b] of SITIOS) {
    // La lista en grande
    await paso(q + " lista", async () => {
      const p = await nav.open("about:blank");
      await medida(p, 1280, 720, false);
      await p.send("Page.navigate", { url: `${b}/?lang=es&theme=dark#sortear` });
      console.log(q, "herramienta", (await p.waitFor("document.body?.hasAttribute('data-mundo-vivo')", 50_000)).ok);
      await sleep(3000);
      const casos = [];
      for (const n of [2, 60, 200, 600]) for (const [w, h] of [[1280, 720], [1024, 768], [1920, 1080]]) casos.push([n, w, h]);
      if (q === "ahora") casos.push([200, 1093, 480]);
      for (const [n, w, h] of casos) await paso(`${q} ${n} ${w}`, async () => {
        await medida(p, w, h, false);
        await p.eval(`(() => { const ta = document.getElementById("ta"); ta.value = ${JSON.stringify(lista(n))}; ta.dispatchEvent(new Event("input", { bubbles: true })); ta.dispatchEvent(new Event("change", { bubbles: true })); return true; })()`);
        await sleep(1200);
        await p.eval(`document.getElementById("btn-sala").click()`);
        const r = await p.waitFor(`document.querySelectorAll(".vp-nombres li, .sala-nombres li").length === ${n}`, 20_000);
        await sleep(2300);
        console.log(q, n, `${w}x${h}`, r.ok, await p.eval(MIDE));
        await foto(p, "lista", `${q}-lista-${n}-${w}x${h}`);
        if (q === "ahora" && (w === 1280 || h === 480) && n >= 200) for (const k of [2, 3]) {
          await sleep(k === 2 ? 7_300 : 8_000);
          console.log(q, n, `tramo ${k}`, await p.eval(MIDE));
          await foto(p, "lista", `${q}-lista-${n}-${w}x${h}-tramo${k}`);
        }
        await p.eval(`document.querySelector(".vp [data-cerrar], .sala [data-cerrar]").click()`);
        await p.waitFor(`!document.querySelector(".vp, .sala")`, 8000);
        await sleep(300);
      });
      console.log(q, "errores", p.exceptions.join(" | ").slice(0, 400));
    });
    // La tarjeta de la clase
    for (const [w, h, tactil] of [[390, 844, true], [1366, 768, false]]) for (const tema of ["dark", "light"]) await paso(q + " clase", async () => {
      const p = await nav.open("about:blank");
      await medida(p, w, h, tactil);
      await p.send("Page.navigate", { url: `${b}/sorteo-en-clase?theme=${tema}&lang=es` });
      await p.waitFor(`document.readyState === "complete" && document.querySelector('[data-i="claseU1T"]')`, 30_000);
      await sleep(1500);
      const c = JSON.parse(await p.eval(`(() => { const t = document.querySelector('[data-i="claseU1T"]').closest("a, article"); document.documentElement.style.scrollBehavior = "auto"; t.scrollIntoView({ block: "center" }); const r = t.getBoundingClientRect(); return JSON.stringify({ x: r.x + r.width / 2, y: r.y + r.height / 2, es: t.tagName, w: r.width, h: r.height }); })()`));
      await sleep(1200);
      console.log(q, "clase", w, tema, JSON.stringify(c));
      await foto(p, "clase", `${q}-clase-${w}x${h}-${tema}`);
      if (q === "ahora" && !tactil) {
        const mouse = (type, extra = {}) => p.send("Input.dispatchMouseEvent", { type, x: c.x, y: c.y, ...extra });
        await mouse("mouseMoved"); await sleep(400); await foto(p, "clase", `${q}-clase-${w}x${h}-${tema}-al-pasar`);
        await mouse("mousePressed", { button: "left", clickCount: 1 }); await sleep(400); await foto(p, "clase", `${q}-clase-${w}x${h}-${tema}-al-apretar`);
        await p.send("Input.dispatchMouseEvent", { type: "mouseMoved", x: 5, y: 5 }); await p.send("Input.dispatchMouseEvent", { type: "mouseReleased", x: 5, y: 5, button: "left", clickCount: 1 });
        await p.eval(`(() => { const a = document.querySelector("a.ir-a-turnos"); a.blur(); a.focus({ focusVisible: true, preventScroll: true }); return true; })()`); await sleep(400); await foto(p, "clase", `${q}-clase-${w}x${h}-${tema}-foco`);
      }
    });
    // Turnos con el orden armado
    for (const [w, h, tactil] of [[390, 844, true], [1366, 768, false]]) await paso(q + " turnos", async () => {
      const p = await nav.open("about:blank");
      await medida(p, w, h, tactil);
      await p.send("Page.navigate", { url: `${b}/?modo=turnos&demo=wheel&instant=1&lead=3&n=12&lang=es&theme=dark` });
      const r = await p.waitFor(`document.querySelectorAll(".turnos-copiar").length > 0`, 60_000);
      await sleep(3500);
      console.log(q, "turnos", w, r.ok, await p.eval(`JSON.stringify({ tapa: [...document.querySelectorAll(".sala, .espera, .vp, dialog[open]")].map((e) => e.className), botones: [...document.querySelectorAll(".turnos-copiar")].map((b) => b.textContent), ancho: document.documentElement.scrollWidth - innerWidth })`));
      await foto(p, "turnos", `${q}-turnos-${w}x${h}-1`);
      await p.eval(`(() => { document.querySelector(".pantalla [data-cerrar]")?.click(); return true; })()`);
      await sleep(1500);
      console.log(q, "cerrado", w, await p.eval(`JSON.stringify({ tapa: [...document.querySelectorAll(".sala, .espera, .vp, dialog[open]")].map((e) => e.className), inerte: !!document.querySelector(".turnos-copiar").closest("[inert]"), seVen: [...document.querySelectorAll(".turnos-copiar")].map((b) => b.checkVisibility({ visibilityProperty: true })), caja: getComputedStyle(document.getElementById("winner-box")).display })`));
      await foto(p, "turnos", `${q}-turnos-${w}x${h}-1b`);
      await p.eval(`(() => { document.documentElement.style.scrollBehavior = "auto"; document.querySelector(".turnos-copiar").scrollIntoView({ block: "start" }); scrollBy(0, -110); return true; })()`);
      await sleep(900);
      await foto(p, "turnos", `${q}-turnos-${w}x${h}-2`);
      await p.eval(`(() => { [...document.querySelectorAll(".turnos-copiar")].at(-1).scrollIntoView({ block: "center" }); return true; })()`);
      await sleep(700);
      await foto(p, "turnos", `${q}-turnos-${w}x${h}-3`);
      if (q !== "ahora") return;
      // El toque de verdad, con una pestana vacia en lugar de WhatsApp: que lo copiado sea el orden.
      await p.send("Browser.grantPermissions", { permissions: ["clipboardReadWrite", "clipboardSanitizedWrite"], origin: b }).catch((e) => console.log("permiso", String(e)));
      await p.eval(`(() => { const abrir = window.open.bind(window); window.__abrio = []; window.open = (u, n) => { window.__abrio.push(new URL(u).host); return abrir("about:blank", n); }; return true; })()`);
      const toque = await p.send("Runtime.evaluate", { userGesture: true, awaitPromise: true, returnByValue: true, expression: `(async () => { const b = [...document.querySelectorAll(".turnos-copiar")].at(-1); b.focus(); const puede = document.activeElement === b; const cmd = document.execCommand.bind(document); document.execCommand = (x) => { const r = cmd(x); window.__cmd = [r, document.hasFocus(), document.activeElement?.tagName]; return r; }; b.click(); await new Promise((r) => setTimeout(r, 500)); return JSON.stringify({ puede, cmd: window.__cmd, dice: b.textContent, abrio: window.__abrio, foco: document.activeElement === b, escondida: document.hidden }); })()` });
      console.log(q, "toque", w, toque.result?.value ?? JSON.stringify(toque).slice(0, 300));
      if (!tactil) {
        await foto(p, "turnos", `${q}-turnos-${w}x${h}-4-tocado`);
        await p.send("Page.bringToFront");
        console.log("copiado:", await p.eval(`navigator.clipboard.readText().then((x) => x === [...document.querySelectorAll(".turnos-copiar")].at(-1).dataset.orden, (e) => String(e))`));
        // Nada deja abrir ni copiar: el aviso queda en su renglon.
        await p.eval(`(() => { window.open = () => null; document.execCommand = () => false; Object.defineProperty(navigator, "clipboard", { value: undefined, configurable: true }); const a = document.querySelector('a[data-turno="1"]'); if (!a) return "sin aviso"; a.href = "https://wa.me/?text=" + encodeURIComponent("Te toco el turno 2 de 12. https://tinkazo.app/c/ejemplo"); a.hidden = false; a.scrollIntoView({ block: "center" }); a.click(); return "ok"; })()`).then((x) => console.log("aviso", x));
        await sleep(700);
        await foto(p, "turnos", `${q}-turnos-${w}x${h}-5-aviso-a-mano`);
      }
    });
  }
  // El comprobante en papel
  await paso("papel", async () => {
    const p = await nav.open("about:blank");
    await medida(p, 1366, 768, false);
    await p.send("Page.navigate", { url: `${SITIOS[1][1]}/verificar.html${v3}` });
    await p.waitFor("document.body?.dataset.evento === 'listo'", 50_000);
    await sleep(2500);
    const cuenta = `JSON.stringify([document.querySelectorAll("main details").length, document.querySelectorAll("main details[open]").length])`;
    const antes = await p.eval(cuenta);
    await p.eval(`(() => { addEventListener("beforeprint", () => { window.__papel = ${cuenta}; }); return true; })()`);
    const { data } = await p.send("Page.printToPDF", { printBackground: false });
    writeFileSync(`${SAL}/ahora-comprobante.pdf`, Buffer.from(data, "base64"));
    console.log("papel", { antes, imprimiendo: await p.eval("window.__papel ?? 'no aviso'"), despues: await p.eval(cuenta) });
  });
  // El enlace a mano, en un navegador que no puede
  for (const [w, h, tactil] of [[390, 844, true], [1366, 768, false]]) await paso("a mano", async () => {
    const p = await nav.open("about:blank");
    await medida(p, w, h, tactil);
    await p.send("Page.addScriptToEvaluateOnNewDocument", { source: "Object.defineProperty(window, 'DecompressionStream', { value: undefined, configurable: true });" });
    await p.send("Page.navigate", { url: `${SITIOS[1][1]}/lista.html?lang=es&theme=dark#zAAAA` });
    await p.waitFor("document.querySelector('.otro-navegador button')", 30_000);
    await sleep(1500);
    await p.eval(`(() => { Object.defineProperty(navigator, "clipboard", { value: undefined, configurable: true }); document.execCommand = () => false; document.querySelector(".otro-navegador button").click(); return true; })()`);
    await sleep(600);
    console.log("a mano", w, await p.eval(`(() => { const r = document.querySelector(".otro-navegador input").getBoundingClientRect(); return JSON.stringify([r.width, r.height, document.documentElement.scrollWidth - innerWidth]); })()`));
    await foto(p, "enlace", `ahora-enlace-${w}x${h}`);
  });
  const temas = [...new Set(hechas.map(([t]) => t))], claves = (t) => [...new Set(hechas.filter(([x]) => x === t).map(([, n]) => n.replace(/^(antes|ahora)-/, "")))], hay = new Set(hechas.map(([, n]) => n));
  const html = `<!doctype html><meta charset="utf-8"><title>1073</title><style>body{background:#444;color:#fff;font:700 20px system-ui;margin:20px}div{display:grid;grid-template-columns:1fr 1fr;gap:12px;margin-bottom:26px}img{width:100%}</style><h1>Izquierda: publicado. Derecha: esta rama.</h1>` + temas.map((t) => `<h2>${t}</h2>` + claves(t).map((c) => `<p>${c}</p><div>${["antes", "ahora"].map((q) => (hay.has(`${q}-${c}`) ? `<img src="${q}-${c}.png">` : "<span>no hay</span>")).join("")}</div>`).join("")).join("");
  writeFileSync(`${SAL}/hoja.html`, html);
} finally { await nav.close(); }
process.exit(0);
