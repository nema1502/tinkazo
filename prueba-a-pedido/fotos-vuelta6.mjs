// Fotos del stand, Jugar en celulares, Con QR y el registro de un equipo, contra una sala levantada acá mismo. Uso: node .tmp-agente/fotos-stand.mjs <antes|despues>
import { spawn } from "node:child_process";
import { mkdirSync } from "node:fs";
import { resolve } from "node:path";
import { arrancar, dormir } from "./base.mjs";
import { cifrarNombre, huellaNombre } from "../src/sala/cifra.ts";
import { levantar, SALA } from "../workers/sala/prueba-local/servidor.mjs";
const P = (process.argv[2] ?? "vuelta6") + "-", SOLO = process.argv[3] ?? "";
const carpeta = resolve(`.wrangler/fotos-${Date.now()}`); mkdirSync(carpeta, { recursive: true });
const sala = await levantar({ main: resolve(SALA, "src/index.ts"), persistir: resolve(carpeta, "almacen"), carpeta });
console.log("sala local en", sala.base);
const vp = spawn(process.execPath, ["node_modules/vite/bin/vite.js", "preview", "--outDir", "dist-prod", "--port", "4391", "--strictPort", "--host", "127.0.0.1"], { stdio: "ignore" });
const SITIO = "http://localhost:4391";
for (let i = 0; i < 60; i++) { if (await fetch("http://127.0.0.1:4391/").then((r) => r.ok).catch(() => false)) break; await dormir(500); }
const nav = await arrancar(), t0 = Date.now(), di = (...a) => console.log(((Date.now() - t0) / 1000).toFixed(1), ...a);
let mal = 0;
const caso = async (n, f) => { if (SOLO && !new RegExp(SOLO).test(n)) return; di("--", n); try { await f(); } catch (e) { mal++; di("MAL", n, e.message); } for (const x of nav.personas) await x.cerrar(); await dormir(1500); };
const LARGO = "María de los Ángeles Guadalupe Fernández de Córdova y Aramayo viuda de Peñaranda";
const Q = (extra = "") => `${SITIO}/?red=prueba&pace=rapido&sala=${encodeURIComponent(sala.base)}${extra}`;
const herramienta = async (x, extra = "") => { await x.ir(`${Q(extra)}#sortear`, 1500); await x.esperar("la herramienta", "document.body?.hasAttribute('data-mundo-vivo') && document.querySelector('#mundo-traer, #btn-freeze')", 80); };
const ver = async (x, foto) => { await x.foto(P + foto).catch((e) => di("sin foto", e.message)); di(`[${foto}]`, (await x.texto()).slice(0, 26).join(" / ")); const e = await x.encimado(); if (e.length) di("   encimado:", JSON.stringify(e.slice(0, 6))); };
const anotar = async (x, n) => { await x.valor("[...document.querySelectorAll('input')].find((e) => e.checkVisibility())?.focus()"); await x.escribir(n); await dormir(300); await x.tocar(/Sumarme|Join/); await dormir(1500); if (await x.valor("[...document.querySelectorAll('#b,.pv-entrar')].some((e) => e.checkVisibility())")) { await ver(x, "cortado-" + x.nombre); await x.tocar(/Sumarme|Join/); await dormir(1500); } };
const cel = {};
const muchos = async (id, clave, nombres) => { for (const n of nombres) { const r = await fetch(`${sala.base}/v1/sala/${id}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ d: await cifrarNombre(clave, n), h: await huellaNombre(clave, n), llave: Buffer.from(crypto.getRandomValues(new Uint8Array(16))).toString("base64url") }) }); if (r.status !== 201) di("alta", n, r.status); } };
const GENTE = ["Dr. José Quispe Mamani", "Familia Quispe Mamani", "Alejandra Peñaranda", "🎉 Hugo Villarroel", "Nora de la Cruz", "Los Kjarkas", "Rosa Fernández de Córdova", "Tito Mamani", "محمد عبد الله الأنصاري", "Daniela Montenegro", "Luis Rojas", "Sofía Vaca", "Marco Antonio Suárez", "Elena Choque", "Raúl Aguilera"];
const estaALaVista = (x) => x.valor("(() => { const b = document.querySelector('.ji-sellar'), r = b?.getBoundingClientRect(), c = document.querySelector('.ji-caja').getBoundingClientRect(); const q = document.querySelector('.ji-qr img').getBoundingClientRect(), f = document.querySelector('.ji-fijo').getBoundingClientRect(); return JSON.stringify({ qr: [Math.round(q.left), Math.round(q.top), Math.round(q.width), Math.round(q.bottom)], pie: Math.round(f.top), entero: q.bottom <= f.top + 1, arriba: Math.round(r.top), abajo: Math.round(r.bottom), alto: innerHeight, caja: Math.round(c.bottom), tapado: document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)?.className }); })()");
const escribe = (x, v) => x.valor(`(() => { const t = document.getElementById("ta"); t.value = ${"`"}${v}${"`"}; t.dispatchEvent(new Event("input", { bubbles: true })); return t.value; })()`);
await caso("mano", async () => {
  const compu = await nav.persona("compu", { aparato: "compu" }); await herramienta(compu); await compu.toca(/Con QR/); await dormir(900);
  await compu.toca(/Rondas de stand/); await dormir(3000); await compu.toca(/Mostrar el QR/); await dormir(4000);
  const g = JSON.parse(await compu.valor("sessionStorage.getItem('tinkazo.sala')")).sala, url = `${sala.base}/${g.id}?t=60#${g.clave}`;
  for (const [k, a, n] of [["juan", "suyo", "Juan"], ["peres", "iphone", "Jaun Peres"], ["chino", "chico", "李伟"]]) { const x = cel[k] = await nav.persona(k, { aparato: a }); await x.p.send("Page.navigate", { url }); await dormir(2500); await anotar(x, n); }
  await dormir(3000); await compu.valor("document.getElementById('sala-grande')?.click()"); await dormir(1000);
  di("cuadro:", JSON.stringify(await compu.valor("document.getElementById('ta').value")));
  // Quien atiende borra a Juan y escribe a Juana, corrige a Juan Pérez y cambia una letra del otro.
  for (const v of ["Jaun Peres\n李伟", "Juan Peres\n李伟", "Juan Pérez\n李伟", "Juan Pérez\n李玮", "Juan Pérez\n李玮\n", "Juan Pérez\n李玮\nJuan", "Juan Pérez\n李玮\nJuana"]) { await escribe(compu, v); await dormir(120); }
  await ver(compu, "60-compu"); await compu.toca(/Empezar la ronda/); await dormir(11000); for (const k of ["juan", "peres", "chino"]) await ver(cel[k], "61-corre-" + k);
  await compu.llega("document.querySelector('.sg.sg-lista .pantalla-nombre')", 150); await dormir(8000); for (const k of ["juan", "peres", "chino"]) await ver(cel[k], "62-fin-" + k); await ver(compu, "62-compu");
  // Se recarga la pantalla: los celulares siguen diciendo quién salió.
  await compu.p.send("Page.reload", {}); await dormir(12000); for (const k of ["juan", "peres", "chino"]) await ver(cel[k], "63-recarga-" + k); di("cuadro:", JSON.stringify(await compu.valor("document.getElementById('ta').value")));
  // Uno se suma mientras el QR se cierra.
  const otro = await nav.persona("ultimo", { aparato: "suyo" }); await otro.p.send("Page.navigate", { url }); await dormir(2500);
  di("cierra:", await compu.valor("(() => { const b = document.getElementById('sala-cerrar'); b?.click(); return !!b; })()")); await anotar(otro, "Nora Paz"); await dormir(8000);
  di("cuadro al cerrar:", JSON.stringify(await compu.valor("document.getElementById('ta').value"))); await ver(compu, "64-cerrado");
});
await caso("equipo", async () => {
  const e = await nav.persona("equipo", { aparato: "suyo" });
  await e.p.send("Page.addScriptToEvaluateOnNewDocument", { source: "(() => { const f = window.fetch; window.fetch = (u, i) => /\\/publico/.test(String(u?.url ?? u)) ? Promise.resolve(new Response(JSON.stringify({ config: { modo: 'cupon' }, equipos: 0, sinCuenta: true }), { status: 200 })) : f(u, i); })()" });
  await e.ir(`${SITIO}/equipos.html?sala=AbCd1234&red=prueba&servicio=${encodeURIComponent(sala.base)}#${"A".repeat(22)}`, 5000); await ver(e, "50-equipo");
  di(await e.valor("location.href"));
  await e.valor("document.getElementById('eqp-form').requestSubmit()"); await dormir(900); await ver(e, "51-sin-nombre");
  await e.valor("document.getElementById('eqp-nombre').value = 'Los Cóndores'; document.getElementById('eqp-i0').value = 'Ana Quispe'; document.getElementById('eqp-form').requestSubmit()"); await dormir(900); await ver(e, "52-falta-uno"); di("foco:", await e.valor("document.activeElement?.id"));
});
await caso("tele", async () => {
  const compu = await nav.persona("tele", { aparato: "compu" }); await herramienta(compu); await compu.toca(/Con QR/); await dormir(900);
  await compu.toca(/Rondas de stand/); await dormir(3000); await compu.toca(/Mostrar el QR/); await dormir(4000);
  const g = JSON.parse(await compu.valor("sessionStorage.getItem('tinkazo.sala')")).sala, mide = () => compu.valor("JSON.stringify((() => { const c = document.getElementById('mundo-stand-llegaron').getBoundingClientRect(); return { caja: [c.top, c.bottom], lado: document.getElementById('mundo-stand-llegaron').style.getPropertyValue('--l'), abajo: Math.max(...[...document.querySelectorAll('#mundo-stand-llegaron .mu-n')].map((x) => x.getBoundingClientRect().bottom)) }; })())");
  await muchos(g.id, g.clave, ["Ana Victoria Condori", "Juan Laura Mamani", "José Martín de la Vega"]); await dormir(3500); await ver(compu, "39-tele-3"); di(await mide());
  await muchos(g.id, g.clave, GENTE); await dormir(4000); await ver(compu, "40-tele-15"); di(await mide());
  await muchos(g.id, g.clave, ["Dra. Marta Paz", "Ing. Hugo Vaca", "Ana de la Vega", "De la Cruz Nora", "Los Amigos", ...["Beto", "Carla", "Dani", "Eva", "Felipe", "Gladys", "Iris", "Jorge", "Kevin", "Lidia", "Mario", "Olga", "Pablo", "Rita", "Saúl", "Teo", "Úrsula", "Víctor", "Wendy", "Ximena"].map((x) => x + " Rojas")]); await dormir(4000); await ver(compu, "41-tele-40"); di(await mide());
});
await caso("panel", async () => {
  for (const [k, a, o] of [["p-iphone", "iphone", {}], ["p-suyo", "suyo", {}]]) {
    const y = await nav.persona(k, { aparato: a, ...o }); await herramienta(y);
    await y.valor(`(() => { const b = window.btoa; window.btoa = (t) => { if (t.includes('"clave"')) window.__datos = t; return b(t); }; })()`);
    if (a !== "compu") { await y.tocar("#mundo-traer"); await dormir(1200); } await y.toca(/Con QR/);
    await dormir(900); await y.toca(/Jugar en celulares/); await dormir(1500); await y.toca(/Abrir la sala|Mostrar el QR/); await dormir(3500);
    await ver(y, "30-" + k + "-vacia"); di(k, await estaALaVista(y));
    const d = JSON.parse(Buffer.from(await y.valor("window.__datos"), "latin1").toString("utf8")); await muchos(d.id, d.clave, GENTE.slice(0, 10)); await dormir(3500); await ver(y, "31-" + k + "-diez"); di(k, await estaALaVista(y));
    await y.toca(/Sortear de ejemplo/); await dormir(5000); await ver(y, "32-" + k + "-salio"); di(k, await estaALaVista(y), await y.valor("document.activeElement?.className + ' / ' + document.activeElement?.getAttribute('aria-label')"));
    await y.toca(/Otra ronda/); await dormir(4000); await ver(y, "33-" + k + "-otra"); di(k, await estaALaVista(y), "scroll", await y.valor("document.querySelector('.ji-caja').scrollTop"));
  }
});
console.log("roto:", JSON.stringify(nav.roto(), null, 1)); await nav.cerrar(); vp.kill(); await sala.apagar(); process.exit(mal ? 1 : 0);
