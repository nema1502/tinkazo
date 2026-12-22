// Fotos del banco. node .tmp-agente/fotos.mjs fila,noche,vueltas   (o "video" para los cuadros de la vuelta)
import { createServer } from "node:http";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { extname, join } from "node:path";
import { launch, sleep } from "../scripts/lib/browser.mjs";
const raiz = process.cwd(), dist = join(raiz, ".tmp-agente", "dist-banco"), salida = join(raiz, ".tmp-agente", "fotos"); mkdirSync(join(salida, "cuadros"), { recursive: true });
const TIPOS = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css" };
const servidor = createServer((q, r) => { const f = join(dist, decodeURIComponent(new URL(q.url, "http://a").pathname.replace(/^\/$/, "/index.html"))); if (!existsSync(f)) { r.writeHead(404); r.end(); return; } r.writeHead(200, { "content-type": TIPOS[extname(f)] ?? "application/octet-stream" }); r.end(readFileSync(f)); });
await new Promise((ok) => servidor.listen(4467, "127.0.0.1", ok));
setTimeout(() => { console.log("TOPE de 20 minutos"); process.exit(3); }, 1_200_000).unref();
const b = await launch({ port: Number(process.env.CDP_PORT || 9857), width: 1600, height: 900, exige3D: false });
const informe = [];
try {
  for (const pedido of (process.argv[2] || "fila").split(",")) {
    const [escena, extra = ""] = pedido.split("?"), video = escena === "video", [w, h] = video ? [1080, 1080] : [1600, 900], p = await b.open("about:blank"), t0 = Date.now();
    await p.send("Emulation.setDeviceMetricsOverride", { width: w, height: h, deviceScaleFactor: 1, mobile: false, screenWidth: w, screenHeight: h });
    await p.send("Page.navigate", { url: `http://127.0.0.1:4467/index.html?escena=${escena}&${extra}` });
    const listo = await p.waitFor("window.listo === true || window.fallo", 240000);
    const fallo = await p.eval("window.fallo || null");
    if (video) {
      const n = Number(process.env.CUADROS || 180), cada = Number(process.env.CADA || 1);
      for (let i = 0; i < n; i += cada) { await p.eval(`window.cuadro(${i} / 30)`); const { data } = await p.send("Page.captureScreenshot", { format: "jpeg", quality: 95 }); writeFileSync(join(salida, "cuadros", `c${String(i).padStart(3, "0")}.jpg`), Buffer.from(data, "base64")); }
    } else { await sleep(300); await p.screenshot(join(salida, `${escena}${extra ? "-" + extra.replace(/\W+/g, "") : ""}.png`)); }
    informe.push({ escena: pedido, listo: listo.ok, ms: Date.now() - t0, fallo, numeros: await p.eval("window.numeros || null"), exc: p.exceptions.slice(0, 3), err: p.consoleErrors.slice(0, 3) });
    await p.send("Page.close").catch(() => undefined);
  }
} catch (e) { informe.push({ error: String(e && e.stack || e) }); }
finally { writeFileSync(join(salida, "informe.json"), JSON.stringify(informe, null, 1)); console.log(JSON.stringify(informe, null, 1)); await b.close(); servidor.close(); }
process.exit(0);
