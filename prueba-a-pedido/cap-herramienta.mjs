// Lo que ve quien organiza al volver a mitad del show, si el show falla, y en Mis sorteos. Con el ejemplo y con filas sembradas: no sella ni graba nada.
import { readFileSync } from "node:fs";
import { arrancar, dormir, s } from "./base.mjs";
const V = JSON.parse(readFileSync("docs/vectors.json", "utf8")), RED = V.quicknet.round;
const APARATOS = (process.env.APARATOS || "suyo,compu").split(",");
const nav = await arrancar();
const SHOW = "document.getElementById('stadium')?.style.display === 'block' && document.body.dataset.showMomento === 'corre'";
const LISTO = "!!document.querySelector('.sg.sg-lista .pantalla-nombre')";
const estado = (p) => p.valor(`JSON.stringify({ aparte: document.body.hasAttribute('data-show-aparte'), show: document.getElementById('stadium')?.style.display, momento: document.body.dataset.showMomento, tecla: document.getElementById('mundo-sigue')?.checkVisibility() ? document.getElementById('mundo-sigue').textContent.trim() : '', gano: document.getElementById('winner-box')?.style.display === 'block' ? document.querySelector('#winner-cards')?.textContent.replace(/\\s+/g, ' ').trim().slice(0, 60) : '', titulo: document.title, foco: document.activeElement?.id, tres: document.querySelector('.cortina h2')?.textContent ?? '', overflow: getComputedStyle(document.body).overflowY, sonido: document.getElementById('st-sound')?.textContent.trim() })`);
const di = async (p, que) => console.log(`${s()} [${p.nombre}] ${que}: ${await estado(p).catch((e) => e.message)}`);
async function paso(nombre, fn) {
  if (process.env.SOLO && !new RegExp(process.env.SOLO).test(nombre)) return;
  let t;
  try { await Promise.race([fn(), new Promise((_, no) => { t = setTimeout(() => no(new Error("tardó más de 150 s")), 150_000); })]); }
  catch (e) { console.log(`${s()} CORTADO ${nombre}: ${e.message}`); }
  clearTimeout(t);
}
for (const aparato of APARATOS) for (const idioma of ["es"]) {
  const k = `${aparato === "compu" ? "compu" : "celular"}`;
  await paso(`${k}: volver a mitad del show`, async () => {
    const p = await nav.persona(k, { aparato, tema: "dark", idioma });
    await p.ir("/?demo=race&pace=rapido", 1000);
    await p.esperar("el juego", SHOW, 60);
    await p.en(p.w / 2, p.h / 2);
    await dormir(2500);
    await p.foto(`${k}-1-jugando`); await di(p, "jugando");
    console.log("  atras:", await p.atras(1300));
    await p.foto(`${k}-2-volvi`); await di(p, "volví");
    console.log("  se lee:", (await p.texto()).slice(0, 40).join(" / "));
    console.log("  se oye:", (await p.oido()).slice(0, 30).join(" ; "));
    console.log("  otro atras:", await p.atras(600)); await di(p, "otro atrás");
    const r = await p.tocar(/^(Volver al show|\|Volver al show)/); console.log("  toca volver:", JSON.stringify(r));
    await dormir(700); await p.foto(`${k}-3-de-vuelta`); await di(p, "de vuelta");
    if (await p.llega(LISTO, 70)) { await dormir(1500); await p.foto(`${k}-4-gano`); }
    await di(p, "terminó");
    console.log("  encimado:", (await p.encimado()).slice(0, 8).join(" | "));
    await p.cerrar();
  });
  await paso(`${k}: termina aparte`, async () => {
    const p = await nav.persona(`${k} aparte`, { aparato, tema: "light", idioma });
    await p.ir("/?demo=pinata&pace=rapido", 1000);
    await p.esperar("el juego", SHOW, 60);
    await p.en(p.w / 2, p.h / 2);
    await dormir(1500);
    await p.atras(1300); await p.foto(`${k}-5-aparte-claro`); await di(p, "aparte");
    await p.valor("(globalThis.__dicho = [], setInterval(() => { const g = document.getElementById('winner-box')?.style.display === 'block', a = document.body.hasAttribute('data-show-aparte'); if (g && a) __dicho.push('dicho aparte'); }, 40), 1)");
    if (await p.llega(LISTO, 70)) { await dormir(1500); await p.foto(`${k}-6-termino-solo`); }
    await di(p, "terminó solo"); console.log("  dicho antes de volver:", await p.valor("JSON.stringify(__dicho.slice(0, 3))"));
    await p.cerrar();
  });
  await paso(`${k}: el show se cae`, async () => {
    const p = await nav.persona(`${k} falla`, { aparato, tema: "dark", idioma });
    await p.ir("/?demo=race&pace=rapido", 1000);
    await p.esperar("el juego", SHOW, 60);
    await dormir(1200);
    await p.valor("(['drawElements','drawElementsInstanced','drawArrays','drawArraysInstanced','clear','useProgram'].forEach((m) => { WebGL2RenderingContext.prototype[m] = () => { throw new Error('se cayó la placa'); }; }), 1)");
    for (const n of ["3", "2", "1"]) if (await p.llega(`document.querySelector('.cortina h2')?.textContent === '${n}'`, 12)) { await dormir(250); await p.foto(`${k}-7-falla-${n}`); await di(p, `falla ${n}`); }
    await dormir(2600); await p.foto(`${k}-8-falla-gano`); await di(p, "después de la falla");
    await p.cerrar();
  });
  await paso(`${k}: Mis sorteos`, async () => {
    const p = await nav.persona(`${k} mis sorteos`, { aparato, tema: "light", idioma });
    await p.herramienta({ extra: "&grifo=0" }); await p.entrar();
    const cuenta = await p.valor("(document.querySelector('#wallet-box .hello')?.title ?? '').split(': ').pop()");
    const ahora = Math.floor(Date.now() / 1000), una = { organizer: cuenta, count: V.list.length, numWinners: 1, round: RED };
    const gano = V.list[V.cases.find((c) => c.k === 1).winners[0]];
    const filas = [
      { ...una, listHash: V.list_hash, sealedAt: ahora - 300, prize: "Bicicleta", names: V.list, winners: [gano], vistos: 0, proof: "https://tinkazo.app/verificar.html#p=x" },
      { ...una, listHash: "b".repeat(64), sealedAt: ahora - 2000, prize: "Termo", id: "8", fromChain: true, winnerIdx: [3] },
      { ...una, listHash: "c".repeat(64), sealedAt: ahora - 200_000, prize: "Polera", winners: ["Nora Paz"], proof: "https://tinkazo.app/verificar.html#p=y" },
    ];
    await p.valor(`localStorage.setItem('tinkazo.history.testnet', ${JSON.stringify(JSON.stringify(filas))})`);
    await p.ir("/?red=prueba&grifo=0#mis-sorteos", 6000);
    await p.foto(`${k}-9-mis-sorteos`);
    const leer = () => p.valor("[...document.querySelectorAll('.hist-card')].map((c) => c.innerText.replace(/\\s+/g, ' ')).join(' || ')");
    console.log("  filas:", await leer(), "| quien ganó de verdad:", gano);
    console.log("  toca ver quien:", JSON.stringify(await p.tocar("Ver quién ganó"))); await dormir(500);
    await p.foto(`${k}-10-ver-quien`); console.log("  filas:", await leer());
    console.log("  toca ver el show:", JSON.stringify(await p.tocar("Ver el show")));
    console.log("  salió el show:", await p.llega("document.querySelector('.game-card') || document.getElementById('stadium')?.style.display === 'block'", 25));
    await dormir(1500); await p.foto(`${k}-11-ver-el-show`); await di(p, "ver el show");
    if (await p.llega(LISTO, 80)) { await dormir(1200); await p.foto(`${k}-12-lo-vio`); }
    await di(p, "lo vio");
    await dormir(1500);
    console.log("  anotado:", await p.valor("JSON.stringify(JSON.parse(localStorage.getItem('tinkazo.history.testnet')).map(({ prize, vistos, winners }) => ({ prize, vistos, winners })))"));
    await p.cerrar();
  });
}
console.log("roto:", JSON.stringify(nav.roto(), null, 1));
await nav.cerrar();
process.exit(0);
