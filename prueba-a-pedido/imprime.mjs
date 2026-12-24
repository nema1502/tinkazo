// Lo que sale de la impresora, las 24 combinaciones, el teclado y los papelitos, con Chrome sin ventana.
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { enLaPagina, launch, sleep } from "../scripts/lib/browser.mjs";
import { servirComoVercel } from "../scripts/lib/servidor-vercel.mjs";
const EN = { "premios-para-sorteos": "door-prize-ideas", "sorteo-en-una-fiesta": "door-prize-drawing", "carrera-con-nombres": "llama-race-name-picker", "tombola-con-nombres": "printable-name-slips" };
const salida = resolve(".tmp-agente/pdf"); mkdirSync(salida, { recursive: true });
const s = await servirComoVercel({ dist: "dist", vercel: JSON.parse(readFileSync("vercel.json", "utf8")) });
const c = await launch({ port: 9396, width: 1300, height: 900, exige3D: false });
const abre = async (ruta, w = 1280, h = 800) => {
  const p = await c.open("about:blank");
  await p.send("Emulation.setDeviceMetricsOverride", { width: w, height: h, deviceScaleFactor: 1, mobile: w < 900 });
  await p.send("Page.navigate", { url: s.base + ruta });
  if (!(await p.waitFor("document.readyState === 'complete' && document.querySelector('.bl-mundo')", 60_000)).ok) throw new Error("no carga " + ruta);
  await sleep(600); return p;
};
const HOJAS = { a4: [8.27, 11.69], carta: [8.5, 11] };
for (const g of ["premios-para-sorteos", "sorteo-en-una-fiesta"]) for (const i of ["es", "en"]) for (const w of [1280, 412]) {
  const p = await abre(`${i === "en" ? "/en" : ""}/blog/${i === "en" ? EN[g] : g}`, w);
  for (const [n, [pw, ph]] of Object.entries(HOJAS)) {
    const { data } = await p.send("Page.printToPDF", { paperWidth: pw, paperHeight: ph, printBackground: false, preferCSSPageSize: false, marginTop: 0.4, marginBottom: 0.4, marginLeft: 0.4, marginRight: 0.4 }, 90_000);
    writeFileSync(`${salida}/${g}-${i}-${n}-${w}.pdf`, Buffer.from(data, "base64"));
  }
  const b = await enLaPagina(p, () => { let n = 0; window.print = () => { n++; }; const x = document.querySelector("[data-imprimir]"); x.click(); return [x.textContent, n]; });
  console.log("boton de imprimir", g, i, w, JSON.stringify(b));
  await p.send("Page.close", {}, 5000).catch(() => {});
}
{ // Las 24 combinaciones de lugar y gasto
  const p = await abre("/blog/premios-para-sorteos");
  const r = await enLaPagina(p, () => {
    const d = [...document.querySelectorAll('[id^="d-"]')], g = [...document.querySelectorAll('[id^="g-"]')], o = [];
    for (const a of d) for (const b of g) { a.click(); b.click(); o.push(`${a.id}+${b.id}: ${[...document.querySelectorAll(".pr-lista > li")].filter((x) => x.getBoundingClientRect().height).length}`); }
    d[0].click(); g[0].click(); return o;
  });
  console.log("combinaciones", r.length, r.join(", "));
  // El teclado: Tab hasta el primer grupo y flecha
  await enLaPagina(p, () => { document.querySelector(".bl-mundo .bl-tecla").focus(); });
  const tab = async (k, code) => { await p.send("Input.dispatchKeyEvent", { type: "keyDown", key: k, code: k, windowsVirtualKeyCode: code }); await p.send("Input.dispatchKeyEvent", { type: "keyUp", key: k, code: k, windowsVirtualKeyCode: code }); await sleep(120); };
  const donde = () => enLaPagina(p, () => { const a = document.activeElement; return `${a.tagName}#${a.id} ${a.checked ?? ""} ${getComputedStyle(a.nextElementSibling ?? a).outlineStyle}`; });
  const paso = []; await tab("Tab", 9); paso.push(await donde()); await tab("ArrowRight", 39); paso.push(await donde()); await tab("Tab", 9); paso.push(await donde()); await tab("ArrowRight", 39); paso.push(await donde()); await tab("Tab", 9); paso.push(await donde());
  console.log("teclado", paso.join(" | "));
  await p.send("Page.close", {}, 5000).catch(() => {});
}
for (const i of ["es", "en"]) { // Los papelitos
  const p = await abre(`${i === "en" ? "/en/blog/printable-name-slips" : "/blog/tombola-con-nombres"}`, 412, 785);
  await p.send("Page.setDownloadBehavior", { behavior: "allow", downloadPath: salida }).catch((e) => console.log(e.message));
  await enLaPagina(p, () => document.querySelector("textarea").focus());
  await p.send("Input.insertText", { text: Array.from({ length: 30 }, (_, n) => `${["Maya", "Omar", "Rosa", "Hugo", "Paula", "Beto"][n % 6]} ${["Rojas", "Ortiz", "Poma", "Choque", "Vargas"][n % 5]}`).join("\n") });
  await sleep(400);
  console.log("papelitos", i, JSON.stringify(await enLaPagina(p, () => { const t = document.querySelector("[data-bajar]"); t.click(); return [document.querySelector("[data-estado]").textContent, t.textContent, document.querySelector("canvas").getAttribute("aria-label")]; })));
  await sleep(4000);
  await p.send("Emulation.setDeviceMetricsOverride", { width: 412, height: 785, deviceScaleFactor: 2, mobile: true });
  await enLaPagina(p, () => document.querySelector("#papelitos").scrollIntoView()); await sleep(500);
  for (const y of [0, 1]) { writeFileSync(`${salida}/papelitos-${i}-${y}.png`, Buffer.from((await p.send("Page.captureScreenshot", { format: "png" })).data, "base64")); await enLaPagina(p, () => scrollBy(0, 640)); await sleep(300); }
  await p.send("Page.close", {}, 5000).catch(() => {});
}
for (const g of ["premios-para-sorteos", "sorteo-en-una-fiesta", "carrera-con-nombres", "tombola-con-nombres"]) { // Lo que oye un lector de pantalla
  const p = await abre(`/blog/${g}`);
  const { nodes } = await p.send("Accessibility.getFullAXTree", {}, 60_000);
  const sin = nodes.filter((n) => !n.ignored && ["link", "button", "textbox", "radio", "image", "figure", "table"].includes(n.role?.value) && !n.name?.value && !["figure", "table"].includes(n.role.value));
  console.log("lector", g, nodes.length, "sin nombre:", sin.map((n) => n.role.value).join(",") || "ninguno", "| teclas:", nodes.filter((n) => !n.ignored && ["link", "button", "textbox", "radio", "radiogroup", "group"].includes(n.role?.value)).map((n) => n.name?.value).join(" / ").slice(0, 900));
  await p.send("Page.close", {}, 5000).catch(() => {});
}
console.log(readdirSync(salida).join(" "));
await c.close(); await s.cerrar(); process.exit(0);
