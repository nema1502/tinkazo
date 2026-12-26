// La misma demostración en main y en esta copia, a la vez y con la misma ronda: ganan los mismos, así que las capturas tienen que ser iguales.
import { mkdirSync, writeFileSync } from "node:fs";
import { arrancar, dormir, s } from "./base.mjs";
const DIR = new URL("./iguales/", import.meta.url); mkdirSync(DIR, { recursive: true });
const A = await arrancar({ dist: process.env.DIST_A ?? "dist-main", puerto: 9711 }), B = await arrancar({ dist: process.env.DIST_B ?? "dist-prod", puerto: 9712 });
const captura = async (x) => (await x.p.send("Page.captureScreenshot", { format: "png" }, 60_000)).data;
const FUN = `async function (a, b) {
  const leer = async (d) => { const r = Uint8Array.from(atob(d), (c) => c.charCodeAt(0)), i = await createImageBitmap(new Blob([r], { type: "image/png" })), c = new OffscreenCanvas(i.width, i.height), g = c.getContext("2d"); g.drawImage(i, 0, 0); return g.getImageData(0, 0, i.width, i.height); };
  const p = await leer(a), q = await leer(b); if (p.width !== q.width || p.height !== q.height) return "otra medida";
  let n = 0, x0 = 1e9, y0 = 1e9, x1 = 0, y1 = 0; for (let i = 0; i < p.data.length; i += 4) if (Math.abs(p.data[i] - q.data[i]) + Math.abs(p.data[i+1] - q.data[i+1]) + Math.abs(p.data[i+2] - q.data[i+2]) > 24) { n++; const k = i / 4, X = k % p.width, Y = (k - X) / p.width; x0 = Math.min(x0, X); x1 = Math.max(x1, X); y0 = Math.min(y0, Y); y1 = Math.max(y1, Y); }
  return n + " de " + p.data.length / 4 + (n ? " en " + [x0, y0, x1, y1] : ""); }`;
let mal = 0;
const QUIENES = "[...document.querySelectorAll('.sg .pantalla-nombre')].map((e) => e.textContent.trim())";
for (const aparato of (process.env.APARATOS_QUE ?? "compu,suyo").split(",")) for (const nw of (process.env.NW ?? "1,3,10").split(",").map(Number)) {
  let bien = false;
  for (let vez = 1; vez <= 4 && !bien; vez++) {
    const [x, y] = await Promise.all([A, B].map((n, i) => n.persona(`${aparato} ${nw} ${i ? "nueva" : "main"}`, { aparato, menosMovimiento: true })));
    try {
      await Promise.all([x, y].map((z) => z.ir(`/?demo=race&red=prueba&mundo=1&nw=${nw}&lead=30`, 500)));
      await Promise.all([x, y].map((z) => z.esperar("quien ganó", "document.querySelector('.sg.sg-lista .pantalla-nombre')", 240)));
      let paso = 0;
      console.log("hojas:", ...(await Promise.all([x, y].map((z) => z.valor("[...document.querySelectorAll('link[rel=stylesheet]')].map((l) => l.href.split('/').pop().replace(/-[^-]*$/, '')).join(' < ')")))).map((h) => "\n   " + h));
      const mirar = async (que) => {
        await dormir(9000);
        const [qa, qb] = [await x.valor(QUIENES), await y.valor(QUIENES)];
        if (String(qa) !== String(qb)) throw new Error(`otra ronda: ${qa} y ${qb}`);
        const [a, b] = await Promise.all([captura(x), captura(y)]), n = `${aparato}-${nw}-${++paso}-${que}`;
        const { result } = await y.p.send("Runtime.evaluate", { expression: "globalThis" });
        const r = await y.p.send("Runtime.callFunctionOn", { objectId: result.objectId, functionDeclaration: FUN, arguments: [{ value: a }, { value: b }], awaitPromise: true, returnByValue: true }, 60_000);
        const dif = r.result?.value ?? JSON.stringify(r.exceptionDetails).slice(0, 300);
        console.log(s(), n, "distintos:", dif, "| ganan:", String(qb).slice(0, 80));
        writeFileSync(new URL(`${n}-main.png`, DIR), Buffer.from(a, "base64")); writeFileSync(new URL(`${n}-nueva.png`, DIR), Buffer.from(b, "base64"));
        // Lo mismo sin el lienzo en 3D, que mueve a la gente según el instante: textos, botones, listas y colores tienen que ser idénticos.
        const tapar = (v) => Promise.all([x, y].map((z) => z.valor(`document.querySelectorAll("#tres-canvas").forEach((c) => (c.style.visibility = "${v}"))`)));
        await tapar("hidden"); await dormir(600);
        const [c, d] = await Promise.all([captura(x), captura(y)]);
        await tapar("");
        const q = await y.p.send("Runtime.callFunctionOn", { objectId: result.objectId, functionDeclaration: FUN, arguments: [{ value: c }, { value: d }], awaitPromise: true, returnByValue: true }, 60_000), sin3D = q.result?.value ?? "?";
        console.log("      sin el 3D:", sin3D);
        if (!/^0 de/.test(sin3D)) { mal++; writeFileSync(new URL(`${n}-sin3d-main.png`, DIR), Buffer.from(c, "base64")); writeFileSync(new URL(`${n}-sin3d-nueva.png`, DIR), Buffer.from(d, "base64")); }
      };
      await mirar("gano");
      if (nw > 1) {
        // La tira de juegos abierta, y el botón que saca todos los que faltan juntos, con su segundo toque.
        await Promise.all([x, y].map((z) => z.valor("document.querySelector('.cj-carta')?.click()")));
        await mirar("tira");
        await Promise.all([x, y].map((z) => z.valor("document.querySelector('.cj-carta')?.click()")));
        const juntos = () => Promise.all([x, y].map((z) => z.valor("(() => { const b = document.querySelector('.sg-juntos'); b?.click(); return !!b; })()")));
        const hay = await juntos();
        await mirar("seguro");
        if (hay.every(Boolean)) { await juntos(); await dormir(4000); await Promise.all([x, y].map((z) => z.esperar("los que faltaban", "document.querySelector('.sg.sg-lista.sg-todos .pantalla-nombre')", 200))); await mirar("juntos"); }
        const todos = await Promise.all([x, y].map((z) => z.valor("(() => { const b = document.getElementById('sg-ver-todos'); b?.click(); return !!b; })()")));
        console.log("ver todos:", todos);
        if (todos.every(Boolean)) await mirar("todos");
      }
      // Y el lugar, con la escena cerrada.
      await Promise.all([x, y].map((z) => z.valor("document.querySelector('.sg-x')?.click()")));
      await mirar0(x, y, `${aparato}-${nw}-lugar`);
      bien = true;
    } catch (e) { console.log(s(), aparato, nw, "vez", vez, e.message); }
    await x.cerrar(); await y.cerrar();
  }
  if (!bien) mal++;
}
async function mirar0(x, y, n) {
  await dormir(6000);
  const [a, b] = await Promise.all([captura(x), captura(y)]), { result } = await y.p.send("Runtime.evaluate", { expression: "globalThis" });
  const r = await y.p.send("Runtime.callFunctionOn", { objectId: result.objectId, functionDeclaration: FUN, arguments: [{ value: a }, { value: b }], awaitPromise: true, returnByValue: true }, 60_000), dif = r.result?.value ?? "?";
  console.log(s(), n, "distintos:", dif);
  writeFileSync(new URL(`${n}-main.png`, DIR), Buffer.from(a, "base64")); writeFileSync(new URL(`${n}-nueva.png`, DIR), Buffer.from(b, "base64"));
  if (!/^0 de/.test(dif)) mal++;
}
console.log("roto en main:", JSON.stringify(A.roto()).slice(0, 1500), "\nroto en la nueva:", JSON.stringify(B.roto()).slice(0, 1500));
await A.cerrar(); await B.cerrar();
console.log(mal ? `hay ${mal} distintas` : "todas iguales");
process.exit(0);
