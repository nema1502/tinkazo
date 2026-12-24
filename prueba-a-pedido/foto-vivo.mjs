// La foto del celular de quien mira, con el servicio de mentira de probar-juntos y la lista de ejemplo del sitio.
import { mkdirSync, writeFileSync, readFileSync } from "node:fs";
import { createServer } from "vite";
import { enLaPagina, launch, sleep } from "../scripts/lib/browser.mjs";
import { servicioLocal } from "../scripts/lib/servicio-enlaces-local.mjs";
const out = ".tmp-agente/vivo"; mkdirSync(out, { recursive: true });
setTimeout(() => { console.log("TOPE"); process.exit(3); }, 900000).unref();
const fuente = readFileSync("src/ejemplo.ts", "utf8"), bloque = fuente.slice(fuente.indexOf("SAMPLE = ["), fuente.indexOf("];"));
const NOMBRES = [...[...bloque.matchAll(/"([^"]+)"/g)].map((m) => m[1]), "Omar Choque"];
const CORTADOS = ["soroban", "rpc.ankr.com", "horizon", "friendbot", "lightsail", "p.tinkazo.app", "pm.tinkazo.app", "cuenta.tinkazo.app", "c.tinkazo.app", "pollar"].map((x) => `https://*${x}*`);
const servicio = await servicioLocal(8798); process.env.VITE_ENLACES = servicio.url;
const vite = await createServer({ server: { port: 4391, strictPort: true, hmr: false }, logLevel: "error" }); await vite.listen();
process.env.TINKAZO_GPU ??= "1";
const chrome = await launch({ port: 9771, exige3D: false }), base = "http://localhost:4391";
const ventana = async (width, height, dpr, mobile) => {
  const p = await chrome.open("about:blank", { ventana: true });
  await p.send("Network.enable"); await p.send("Network.setBlockedURLs", { urls: CORTADOS });
  await p.send("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: dpr, mobile, screenWidth: width, screenHeight: height });
  await p.send("Emulation.setFocusEmulationEnabled", { enabled: true }).catch(() => undefined);
  await p.send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: "no-preference" }] });
  return p;
};
const esperar = async (p, que, cond, ms = 60000) => { const r = await p.waitFor(cond, ms); if (!r.ok) { await p.screenshot(`${out}/trabado.png`).catch(() => 0); throw new Error(`no llegó: ${que} ${p.exceptions.slice(-3).join(" | ")}`); } };
try {
  for (const idioma of ["es", "en"]) {
    const sala = await ventana(1366, 768, 1, false);
    await sala.send("Page.navigate", { url: `${base}/?lang=${idioma}&theme=light&mundo=1#sortear` });
    await esperar(sala, "la herramienta", `document.body.dataset.vista === "app" && document.body.hasAttribute("data-mundo-listo") && document.getElementById("mundo-pantalla")`);
    await enLaPagina(sala, (x) => localStorage.setItem("tinkazo.evento", x), JSON.stringify({ nombre: idioma === "es" ? "Sorteo del grupo" : "Our group draw", noche: null, t: Date.now() }));
    await sleep(1500);
    await enLaPagina(sala, async (lista, dice) => {
      (await import("/src/ui/participants.ts")).setList(lista);
      const s = await import("/src/state.ts"), p = document.getElementById("prize"); s.app.game = "wheel"; p.value = dice; p.dispatchEvent(new Event("input"));
    }, NOMBRES.join("\n"), idioma === "es" ? "Una canasta" : "A gift basket");
    await esperar(sala, "Pantalla", `document.getElementById("mundo-pantalla").offsetParent`, 20000);
    await sala.eval(`document.getElementById("mundo-pantalla").click()`);
    await esperar(sala, "el QR", `document.querySelector(".vp-qr img")?.hidden === false`);
    const enlace = await sala.eval(`import("/src/juntos/sala.ts").then((m) => m.enlaceDeLaNoche())`);
    for (const tema of ["dark"]) {
      const c = await ventana(400, 700, 3, true);
      await c.send("Page.navigate", { url: enlace.replace("//localhost", `//omar${idioma}${tema}.localhost`).replace("#", `?lang=${idioma}&theme=${tema}#`) });
      await esperar(c, "el campo", `document.querySelector("#jv-soy-q")?.offsetParent`);
      await enLaPagina(c, () => { const q = document.getElementById("jv-soy-q"); q.focus(); q.value = "omar"; q.dispatchEvent(new Event("input")); });
      await esperar(c, "Omar", `[...document.querySelectorAll(".jv-soy-op b")].some((b) => b.textContent === "Omar Choque")`);
      await enLaPagina(c, () => document.querySelector(".jv-soy-op").click());
      await esperar(c, "hola", `document.getElementById("vivo")?.dataset.cara === "hola"`);
      for (const t of [9000, 12000, 16000]) {
        await sleep(t);
        const { data } = await c.send("Page.captureScreenshot", { format: "png" });
        writeFileSync(`${out}/${idioma}-${tema}-${t}.png`, Buffer.from(data, "base64"));
      }
      console.log(idioma, tema, await c.eval("document.getElementById('vivo').innerText.replace(/\\s+/g, ' ')"));
      await c.send("Page.close").catch(() => 0);
    }
    await sala.send("Page.close").catch(() => 0);
  }
} catch (e) { console.log("FALLA", e.stack); process.exitCode = 1; }
finally { await chrome.close(); await vite.close(); process.exit(process.exitCode ?? 0); }
