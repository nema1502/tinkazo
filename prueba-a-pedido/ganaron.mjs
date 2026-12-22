// La noche entera: N premios, uno por uno, y al final todos juntos. JUEGO, NW, VISTA, TAUS del final.
import { readFileSync, writeFileSync } from "node:fs";
const s = readFileSync(new URL("./fiesta.mjs", import.meta.url), "utf8");
const nuevo = s.replace(/for \(const \[i, tau\] of TAUS\.entries\(\)\) \{[\s\S]*?\n    \}\n/, `
    await p.eval("setInterval(() => { delete document.body.dataset.demo; }, 50); 1");
    const NW = Number(process.env.NW || 3);
    for (let k = 0; k < NW; k++) {
      const ok = await p.waitFor("document.querySelector('.sg-gano.sg-lista') && (document.querySelector('.sg-abajo #btn-again-sin') || document.querySelector('#sg-ver-todos') || " + (k === NW - 1) + ")", 280000);
      await sleep(1500);
      await p.screenshot(join(salida, juego + "-" + vista + "-noche-" + (k + 1) + ".png"));
      info.push({ k, ok: ok.ok, lienzos: await p.eval("document.querySelectorAll('#tres-canvas').length"), enMundo: await p.eval("!!document.querySelector('.sg-en-el-mundo')"), seg: Math.round((Date.now() - t0) / 1000) });
      if (!ok.ok) break;
      await p.eval("(document.querySelector('#sg-ver-todos') || document.querySelector('.sg-abajo #btn-again-sin'))?.click()");
      await sleep(2500);
    }
    await p.waitFor("document.querySelector('.sg-todos.sg-lista')", 60000);
    await sleep(6000);
    await p.screenshot(join(salida, juego + "-" + vista + "-noche-todos.png"));
    info.push({ todos: await p.eval("JSON.stringify([document.querySelector('.sg-todos')?.className, [...document.querySelectorAll('.sg-tabla li')].map((l) => { const r = l.getBoundingClientRect(); return [l.innerText, r.x|0, r.y|0, r.width|0, r.height|0]; })])") });
`).replace("const meta = g >= 0 && k < taus.length ? g + taus[k] * 1000 : Infinity;", "const meta = Infinity;").replace("(g >= 0 ? 60 : corre ?", "(document.querySelector('.sg-gano, .sg-todos') ? 60 : corre ?");
writeFileSync(new URL("./noche-armado.mjs", import.meta.url), nuevo);
await import("./noche-armado.mjs");
