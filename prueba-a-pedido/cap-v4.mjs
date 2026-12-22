import { spawn } from "node:child_process";
import { mkdir } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { launch, sleep } from "../scripts/lib/browser.mjs";
setTimeout(() => { console.log("tope de 10 minutos"); process.exit(1); }, 600000).unref();
const dir = fileURLToPath(new URL("./v4/", import.meta.url));
await mkdir(dir, { recursive: true });
const srv = spawn(process.execPath, ["node_modules/vite/bin/vite.js", "preview", "--port", "4394", "--strictPort"], { stdio: "ignore" });
for (let i = 0; i < 60; i++) { try { if ((await fetch("http://localhost:4394/")).ok) break; } catch {} await sleep(500); }
const br = await launch({ port: 9394, width: 1440, height: 900, extra: ["--enable-unsafe-swiftshader", "--use-angle=swiftshader"] });
const p = await br.open("about:blank");
await p.send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: "no-preference" }] });
const GENTE = ["Ana Flores", "Beto Rojas", "Nora Quispe", "Luz Vargas", "Leo Mamani", "Eva Soliz", "Teo Rios", "Ada Paz", "Ivo Cruz", "Mia Lara", "Gus Vera", "Zoe Luna"];
const carta = async (f) => {
  const r = await p.eval("(() => { const q = document.getElementById('ficha-escena').getBoundingClientRect(); return { x: q.x, y: q.y, width: q.width, height: q.height }; })()");
  const { data } = await p.send("Page.captureScreenshot", { format: "png", clip: { ...r, scale: 2 }, captureBeyondViewport: false });
  const { writeFile } = await import("node:fs/promises");
  await writeFile(`${dir}${f}.png`, Buffer.from(data, "base64"));
};
try {
  for (const [lang, theme] of [["es", "dark"], ["en", "light"]]) {
    await p.send("Page.navigate", { url: `http://localhost:4394/?vitrina=1&motor=3d&auditar=vitrina&lang=${lang}&theme=${theme}#sortear` });
    await p.waitFor("document.readyState === 'complete' && document.querySelector('.vit-punto')", 40000);
    const poner = (n) => p.eval(`(() => { const ta=document.getElementById('ta'); ta.value=${JSON.stringify(GENTE)}.slice(0,${n}).join('\\n'); ta.dispatchEvent(new Event('input',{bubbles:true})); })()`);
    await poner(3);
    await p.eval("document.querySelector('.vit-punto[data-juego=\"race\"]').click()");
    for (const n of lang === "es" ? [2, 3, 4, 5, 6, 7, 8, 10, 12] : [3, 6]) {
      await poner(n);
      await sleep(900);
      const ok = (await p.waitFor(`window.__vitrina?.figuras() === ${n} && document.querySelector('.vit-actual .vit-vivo.listo canvas')`, 40000)).ok;
      if (!ok) { console.log(lang, n, "no llegó", JSON.stringify(await p.eval("({ v: !!window.__vitrina, juego: window.__vitrina?.juego(), figuras: window.__vitrina?.figuras(), app: document.getElementById('ficha-escena').className, elegido: document.getElementById('ficha-escena').dataset.juego })"))); await carta(`${lang}-mal-${n}`); continue; }
      const m = await p.eval(`(() => {
        const caja = document.getElementById('ficha-escena'), c = caja.getBoundingClientRect(), f = [...caja.querySelectorAll('.vit-nombres span')].map((s) => s.getBoundingClientRect().bottom - c.top);
        let peor = -99, hora = 0, menos = 99;
        for (let t = 0; t < 30; t += 0.1) { __vitrina.foto(t); __vitrina.lugares().forEach((q, i) => { const d = (f[i] ?? 0) - q.y; if (d > peor) { peor = d; hora = t; } menos = Math.min(menos, d); }); }
        __vitrina.foto(hora);
        return { carta: [c.width, c.height].map(Math.round).join('x'), nombres: f.length, peor: f.length ? +peor.toFixed(1) : null, menos: f.length ? +menos.toFixed(1) : null, alto: Math.round(__vitrina.lugares()[0].alto), hora: +hora.toFixed(1) };
      })()`);
      console.log(lang, n, JSON.stringify(m));
      await carta(`${lang}-carrera-${n}`);
      await p.eval("__vitrina.seguir()");
    }
    // Lo que baja el nombre, después de cambiar el idioma y el ancho.
    await sleep(4500);
    const baja = () => p.eval("(() => { const c = document.querySelector('#ficha-escena .vit-actual'); return [c.style.getPropertyValue('--vit-baja'), c.querySelector('.vit-frase').offsetHeight + 4]; })()");
    console.log(lang, "baja", JSON.stringify(await baja()));
    await p.eval("document.getElementById('ficha-escena').style.maxWidth='300px'"); await sleep(600);
    console.log(lang, "baja angosta", JSON.stringify(await baja())); await carta(`${lang}-angosta`);
    await p.eval("document.getElementById('ficha-escena').style.maxWidth=''"); await sleep(600);
    // Lo que el navegador le da al lector de una miniatura y de las flechas.
    const { nodes } = await p.send("Accessibility.getFullAXTree");
    const dichos = nodes.filter((n) => n.role?.value === "button" && /, \d (de|of) 7|Juego |game$|Sorprend|Surprise/.test(n.name?.value ?? "")).map((n) => [n.name.value, n.description?.value ?? ""]);
    console.log(lang, "lector", JSON.stringify(dichos));
    if (p.exceptions.length) console.log("excepciones", p.exceptions.splice(0).slice(0, 3));
  }
} finally { await br.close(); srv.kill(); }
process.exit(0);
