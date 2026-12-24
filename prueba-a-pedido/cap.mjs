// Las guías como se ven, con Chrome sin ventana: cap.mjs <guias> <vistas> <temas> <idiomas> [carpeta] [movimiento]
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { enLaPagina, launch, sleep } from "../scripts/lib/browser.mjs";
import { servirComoVercel } from "../scripts/lib/servidor-vercel.mjs";
const EN = { "premios-para-sorteos": "door-prize-ideas", "sorteo-en-una-fiesta": "door-prize-drawing", "carrera-con-nombres": "llama-race-name-picker", "tombola-con-nombres": "printable-name-slips" };
const [guias, vistas = "412x785,1280x800", temas = "dark", idiomas = "es", carpeta = "capturas", mov = "reduce"] = process.argv.slice(2);
const salida = `.tmp-agente/${carpeta}`; mkdirSync(salida, { recursive: true });
const s = await servirComoVercel({ dist: "dist", vercel: JSON.parse(readFileSync("vercel.json", "utf8")) });
const c = await launch({ port: 9395, width: 1300, height: 1000, exige3D: false });
const informe = [];
for (const g of guias.split(",")) for (const v of vistas.split(",")) for (const tema of temas.split(",")) for (const i of idiomas.split(",")) {
  const [w, h, z = "1"] = v.split("x"), W = Math.round(w / z), H = Math.round(h / z), clave = `${g}-${v}-${tema}-${i}`;
  const p = await c.open("about:blank");
  try {
    await p.send("Emulation.setDeviceMetricsOverride", { width: W, height: H, deviceScaleFactor: Number(z), mobile: W < 900 && z === "1" });
    await p.send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-color-scheme", value: tema }, { name: "prefers-reduced-motion", value: mov }] });
    await p.send("Page.navigate", { url: `${s.base}${i === "en" ? "/en" : ""}/blog/${i === "en" ? EN[g] : g}?theme=${tema}` });
    if (!(await p.waitFor("document.readyState === 'complete' && document.querySelector('.bl-mundo')", 60_000)).ok) throw new Error("no cargó");
    await sleep(700);
    const primera = await enLaPagina(p, () => {
      const t = document.querySelector(".bl-mundo .bl-tecla")?.getBoundingClientRect(), h1 = document.querySelector("h1").getBoundingClientRect();
      return { tecla: t ? [Math.round(t.top), Math.round(t.bottom)] : null, h1: [Math.round(h1.top), Math.round(h1.bottom)], alto: innerHeight, tema: document.documentElement.dataset.theme };
    });
    writeFileSync(`${salida}/${clave}-0.webp`, Buffer.from((await p.send("Page.captureScreenshot", { format: "webp", quality: 82 }, 60_000)).data, "base64"));
    const mal = await enLaPagina(p, async () => {
      document.querySelectorAll("img[loading=lazy]").forEach((x) => { x.loading = "eager"; });
      for (let y = 0; y < document.body.scrollHeight; y += innerHeight * 0.6) { scrollTo(0, y); await new Promise((r) => setTimeout(r, 120)); }
      scrollTo(0, 0); await new Promise((r) => setTimeout(r, 300));
      const m = [], q = (e) => `${e.tagName.toLowerCase()}${e.id ? "#" + e.id : ""}.${(e.getAttribute("class") || "").split(" ").join(".")} "${(e.textContent || "").trim().slice(0, 40)}"`;
      if (document.documentElement.scrollWidth > innerWidth) m.push(`desborda ${document.documentElement.scrollWidth} de ${innerWidth}`);
      for (const x of document.images) if (!x.naturalWidth) m.push(`imagen rota ${x.getAttribute("src")}`);
      for (const e of document.querySelectorAll("main *")) {
        const r = e.getBoundingClientRect(); if (!r.width || !r.height) continue;
        const cs = getComputedStyle(e);
        if (cs.visibility === "hidden") continue;
        if (e.matches("a, button, select, input, textarea, summary") && (r.height < 44 || r.width < 44)) m.push(`toque ${Math.round(r.width)}x${Math.round(r.height)} ${q(e)}`);
        const texto = [...e.childNodes].some((n) => n.nodeType === 3 && n.data.trim());
        if (texto && !(e instanceof SVGElement)) {
          if (parseFloat(cs.fontSize) < 14) m.push(`letra ${cs.fontSize} ${q(e)}`);
          if (e.scrollWidth > e.clientWidth + 2 && cs.display !== "inline" && !e.classList.contains("solo-lector")) m.push(`cortado ${e.scrollWidth}>${e.clientWidth} ${q(e)}`);
          if ((r.right > innerWidth + 1 || r.left < -1) && r.width > 2) m.push(`afuera ${Math.round(r.left)}..${Math.round(r.right)} ${q(e)}`);
        }
      }
      return [...new Set(m)].slice(0, 25);
    });
    const alto = await p.eval("document.documentElement.scrollHeight");
    const tope = 2400; // se corta en pedazos
    for (let y = 0, n = 1; y < alto; y += tope, n++) writeFileSync(`${salida}/${clave}-${n}.webp`, Buffer.from((await p.send("Page.captureScreenshot", { format: "webp", quality: 80, captureBeyondViewport: true, clip: { x: 0, y, width: W, height: Math.min(tope, alto - y), scale: 1 } }, 90_000)).data, "base64"));
    informe.push({ clave, alto, primera, mal }); console.log(clave, alto, JSON.stringify(primera), mal.length ? "\n   " + mal.join("\n   ") : "limpia");
  } catch (e) { console.log("FALLO", clave, e.message); informe.push({ clave, fallo: e.message }); }
  await p.send("Page.close", {}, 5000).catch(() => {});
}
writeFileSync(`${salida}/informe.json`, JSON.stringify(informe, null, 1));
await c.close(); await s.cerrar(); process.exit(0);
