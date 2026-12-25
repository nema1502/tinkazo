// En vivo: una compu organiza y un celular mira, en Prueba. Se cuelga la compu dos veces seguidas de 2 s a mitad del juego, y en el segundo premio se
// cuelga el celular. Con hora fija el juego se pone al día: los dos tienen que coronar a la misma persona, y el celular nunca antes que la compu.
import { GENTE, arrancar, dormir, s, sinClave } from "./base.mjs";
const nav = await arrancar();
let mal = 0;
const SHOW = "document.getElementById('stadium')?.style.display === 'block'";
const MIRA = `(() => { const W = window.__v = { corona: 0, arranco: 0, gaps: [] }; let a = 0; const v = (n) => { if (a && n - a > 700) W.gaps.push([Date.now(), Math.round(n - a)]); a = n; const e = document.querySelector("[data-arranco]"), c = document.querySelector("[data-corona]"); if (e && e.dataset.arranco !== String(W.arranco)) { W.arranco = +e.dataset.arranco; W.corona = 0; } if (c && !W.corona) W.corona = +c.dataset.corona; requestAnimationFrame(v); }; requestAnimationFrame(v); })()`;
const COLGAR = "new Promise((si) => { let n = 2; const c = () => { if (n-- > 0) { const f = performance.now() + 2000; while (performance.now() < f); requestAnimationFrame(c); } else si(Date.now()); }; requestAnimationFrame(c); })";
try {
  const compu = await nav.persona("la compu", { aparato: "compu" });
  await compu.p.send("Page.addScriptToEvaluateOnNewDocument", { source: MIRA });
  await compu.herramienta({ ritmo: "normal", extra: "&grande=1" });
  await compu.entrar();
  await compu.cargar(GENTE.slice(0, 8));
  await compu.premios(["Termo", "Polera"]);
  const enlace = await compu.enVivo();
  console.log(s(), "en vivo", sinClave(enlace));
  const cel = await nav.persona("el celular", { aparato: "suyo" });
  await cel.p.send("Page.addScriptToEvaluateOnNewDocument", { source: MIRA });
  await cel.ir(enlace, 4000);
  await cel.esperar("la espera del en vivo", "document.querySelector('#jv-soy-q')?.offsetParent", 60);
  for (const [n, quien, otro] of [[1, compu, cel], [2, cel, compu]]) {
    if (n === 1) console.log(s(), "sellado en", await compu.sortear(), "s");
    else await compu.siguiente();
    console.log(s(), "premio", n, "el juego en la compu:", await compu.verElJuego());
    if (!(await cel.llega(SHOW, 25))) console.log(s(), "premio", n, "el celular no abrió el juego");
    await dormir(7000);
    await quien.foto(`vivo-${n}-1-antes`);
    if (await quien.valor(SHOW)) { await quien.valor(COLGAR, 30); console.log(s(), "premio", n, "colgado dos veces 2 s:", quien.nombre); }
    else console.log(s(), "premio", n, quien.nombre, "no está en el juego: no se colgó");
    await dormir(1200);
    await quien.foto(`vivo-${n}-2-despues`);
    let gano = [];
    for (let k = 0; k < 3 && !gano.length; k++) gano = await compu.quienGano().catch((e) => (console.log(s(), "otra vez:", e.message), []));
    await compu.foto(`vivo-${n}-3-gano`);
    const igual = await cel.llega(`document.body.innerText.includes(${JSON.stringify(gano[0])})`, 40);
    await dormir(1500);
    await cel.foto(`vivo-${n}-3-gano-celular`);
    const a = await compu.valor("window.__v", 50), b = await cel.valor("window.__v", 50);
    console.log(s(), "premio", n, JSON.stringify({ gano, elCelularDiceLoMismo: igual, compu: a, celular: b, arrancoElCelularDespues_s: (b.arranco - a.arranco) / 1000, coronoElCelularDespues_s: (b.corona - a.corona) / 1000, largoCompu_s: (a.corona - a.arranco) / 1000, largoCelular_s: (b.corona - b.arranco) / 1000 }));
    if (!igual) mal = 1;
  }
} catch (e) { mal = 1; console.log(s(), "MAL", e.message); }
console.log("roto:", JSON.stringify(nav.roto()));
await nav.cerrar();
process.exit(mal);
