// Fotos del stand, Jugar en celulares, Con QR y el registro de un equipo, contra una sala levantada acá mismo. Uso: node .tmp-agente/fotos-stand.mjs <antes|despues>
import { spawn } from "node:child_process";
import { mkdirSync } from "node:fs";
import { resolve } from "node:path";
import { arrancar, dormir } from "./base.mjs";
import { levantar, SALA } from "../workers/sala/prueba-local/servidor.mjs";
const P = (process.argv[2] ?? "despues") + "-", SOLO = process.argv[3] ?? "";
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
await caso("stand", async () => {
  const compu = await nav.persona("compu", { aparato: "compu" }); await herramienta(compu); await compu.toca(/Con QR/); await dormir(900); await ver(compu, "01-con-qr");
  await compu.toca(/Rondas de stand/); await dormir(3000); await compu.toca(/Mostrar el QR/); await dormir(4000);
  const g = JSON.parse(await compu.valor("sessionStorage.getItem('tinkazo.sala')")).sala, url = `${sala.base}/${g.id}?t=60#${g.clave}`, ing = url.replace("?t=60", "?t=60&lang=en");
  for (const [k, a, n, o] of [["ana", "suyo", "Ana Quispe", {}], ["largo", "iphone", LARGO, {}], ["noche", "chico", "Beto Rojas", { tema: "dark" }], ["english", "minimo", "Carla Paz", {}]]) {
    const x = cel[k] = await nav.persona(k, { aparato: a, ...o }); await x.p.send("Page.navigate", { url: k === "english" ? ing : url }); await dormir(2500); if (k !== "largo") await ver(x, "02-abre-" + k); await anotar(x, n); await ver(x, "03-anotado-" + k);
  }
  await ver(compu, "04-compu-los-ve"); await compu.toca(/Empezar la ronda/); await dormir(5500); await ver(compu, "05-ronda");
  for (const k of ["ana", "noche"]) await ver(cel[k], "06-corre-" + k);
  const tarde = cel.tarde = await nav.persona("tarde", { aparato: "suyo" }); await tarde.p.send("Page.navigate", { url }); await dormir(2500); await anotar(tarde, "Dani Flores"); await dormir(1500); await ver(tarde, "07-tarde");
  // A qué hora lo ve cada quien.
  const vio = {}, mirar = setInterval(async () => { for (const [k, x] of Object.entries({ compu, ...cel })) if (!vio[k] && await x.valor(k === "compu" ? "!!document.querySelector('.sg.sg-lista .pantalla-nombre')" : "/^(Sali|En la última)|was picked$|You were/m.test(document.getElementById('hecho')?.innerText ?? '')").catch(() => false)) vio[k] = Date.now(); }, 100);
  await compu.llega("document.querySelector('.sg.sg-lista .pantalla-nombre')", 150); await dormir(7000); clearInterval(mirar);
  di("después de la compu, en ms:", JSON.stringify(Object.fromEntries(Object.entries(vio).map(([k, v]) => [k, v - vio.compu]))));
  await ver(compu, "08-fin"); for (const k in cel) await ver(cel[k], "09-fin-" + k); di("oye:", (await cel.ana.oido()).join(" | ").slice(0, 700));
  await compu.toca(".sg #stand-otra"); await dormir(12000); await ver(cel.tarde, "10-otra-tarde"); await ver(compu, "11-otra-compu");
  await compu.llega("document.querySelector('.sg.sg-lista .pantalla-nombre')", 150); await dormir(6500); for (const k in cel) await ver(cel[k], "12-fin2-" + k);
});
await caso("celulares", async () => {
  const y = await nav.persona("juega", { aparato: "compu" }); await herramienta(y);
  await y.valor(`(() => { const b = window.btoa; window.btoa = (t) => { if (t.includes('"clave"')) window.__datos = t; return b(t); }; })()`);
  await y.toca(/Con QR/); await dormir(900); await y.toca(/Jugar en celulares/); await dormir(1500); await ver(y, "20-panel"); await y.toca(/Abrir la sala|Mostrar el QR/); await dormir(3500); await ver(y, "21-vacia");
  const datos = await y.valor("window.__datos"), url = `${Q()}#participante=${Buffer.from(datos, "latin1").toString("base64url")}`;
  for (const [k, a, n] of [["j-uno", "suyo", "Ana Quispe"], ["j-dos", "iphone", LARGO]]) { const x = cel[k] = await nav.persona(k, { aparato: a }); await x.ir(url, 4000); await anotar(x, n); if (k === "j-uno") { await dormir(1500); await ver(y, "22-con-uno"); } await dormir(1500); await ver(x, "23-anotado-" + k); }
  await dormir(2000); await ver(y, "24-con-dos"); di(JSON.stringify(await y.botones()));
  if (!(await y.tocar(/Sortear de ejemplo/))) { di("Sortear está apagado"); return; }
  await dormir(6000); await ver(y, "25-salio"); for (const k of ["j-uno", "j-dos"]) await ver(cel[k], "26-" + k);
  await y.tocar(/Otra ronda/); await dormir(8000); await ver(y, "27-otra"); await ver(cel["j-uno"], "28-otra-j-uno");
  const x = await nav.persona("j-tarde", { aparato: "suyo" }); await x.ir(url, 4000); await anotar(x, "Dani Flores"); await dormir(2000); await ver(x, "29-tarde"); await y.toca(/Sortear de ejemplo/); await dormir(8000); await ver(y, "30-salio-2"); await ver(x, "31-tarde-fin"); await ver(cel["j-uno"], "32-j-uno-fin");
});
await caso("qr en celular", async () => { const y = await nav.persona("organiza", { aparato: "suyo" }); await herramienta(y); await y.tocar("#mundo-traer"); await dormir(1200); await y.toca(/Con QR/); await dormir(1200); await ver(y, "40-qr-celular"); if (await y.tocar(/Un sorteo que cuenta/)) { await dormir(1200); await ver(y, "41-cuenta"); } });
await caso("equipo", async () => {
  // El registro de un equipo se arma con la sala y la cuenta de prueba, en el armado visto como el sitio.
  const y = await nav.persona("equipos", { aparato: "compu" }); await y.herramienta(); await y.entrar(); await y.toca(/Con QR/); await dormir(900); await y.toca(/Equipos con cupón/); await dormir(5000); await y.tocar(/Todos/); await y.toca(/Abrir el registro/); await dormir(7000);
  const s = JSON.parse(await y.valor("sessionStorage.getItem('tinkazo.equipos.sala') ?? 'null'"))?.sala, e = await nav.persona("equipo", { aparato: "suyo" }); await e.ir(`/equipos.html?sala=${s.id}&red=prueba#${s.clave}`, 6000);
  await ver(e, "50-equipo"); await e.toca("#eqp-nombre"); await e.escribir("Los Cóndores"); await e.toca(/Anotar al equipo/); await dormir(1200); await ver(e, "51-sin-integrantes"); di("foco:", await e.valor("document.activeElement?.id + ' ' + document.activeElement?.textContent?.slice(0,60)"));
  for (const [i, n] of ["Ana Quispe", "Beto Rojas"].entries()) { await e.toca("#eqp-i" + i); await e.escribir(n); } await e.toca(/Anotar al equipo/); await dormir(4000); await ver(e, "52-anotado");
});
console.log("roto:", JSON.stringify(nav.roto(), null, 1)); await nav.cerrar(); vp.kill(); await sala.apagar(); process.exit(mal ? 1 : 0);
