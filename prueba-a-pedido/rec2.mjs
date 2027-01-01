// Recorrido de revisión: stand, Jugar en celulares, Con QR y equipos, contra una sala levantada acá mismo.
import { spawn } from "node:child_process";
import { mkdirSync } from "node:fs";
import { resolve } from "node:path";
import { arrancar, dormir } from "./base.mjs";
import { levantar, SALA } from "../workers/sala/prueba-local/servidor.mjs";
const carpeta = resolve(`.wrangler/rev-${Date.now()}`); mkdirSync(carpeta, { recursive: true });
const sala = await levantar({ main: resolve(SALA, "src/index.ts"), persistir: resolve(carpeta, "almacen"), carpeta });
const vp = spawn(process.execPath, ["node_modules/vite/bin/vite.js", "preview", "--outDir", "dist-prod", "--port", "4391", "--strictPort", "--host", "127.0.0.1"], { stdio: "ignore" });
const SITIO = "http://localhost:4391";
for (let i = 0; i < 60; i++) { if (await fetch("http://127.0.0.1:4391/").then((r) => r.ok).catch(() => false)) break; await dormir(500); }
const nav = await arrancar(), t0 = Date.now(), di = (...a) => console.log(((Date.now() - t0) / 1000).toFixed(1), ...a);
const caso = async (n, f) => { di("--", n); try { await f(); } catch (e) { di("MAL", n, e.message); } for (const x of nav.personas) await x.cerrar(); await dormir(1500); };
const ver = async (x, foto) => { await x.foto(foto, 85).catch((e) => di("sin foto", e.message)); di(`[${foto}]`, (await x.texto()).slice(0, 40).join(" / ")); const e = await x.encimado(); if (e.length) di("   encimado:", JSON.stringify(e.slice(0, 5))); };
const herramienta = async (x) => { await x.ir(`${SITIO}/?red=prueba&pace=rapido&sala=${encodeURIComponent(sala.base)}#sortear`, 1500); await x.esperar("la herramienta", "document.body?.hasAttribute('data-mundo-vivo') && document.querySelector('#mundo-traer, #btn-freeze')", 80); };
const anotar = async (x, n) => { await x.valor("(() => { const i = [...document.querySelectorAll('input')].find((e) => e.checkVisibility()); if (i) { i.value=''; i.focus(); } })()"); await x.escribir(n); await dormir(300); await x.tocar(/Sumarme|Join|Count me/); await dormir(2000); };
const conQr = async (x) => { if (!(await x.valor("!!document.querySelector('#mundo-con-qr')?.checkVisibility()"))) { await x.tocar("#mundo-traer"); await dormir(1200); } await x.toca(/Con QR|Join by QR|With QR/i); await dormir(1200); };

const LARGO = "María de los Ángeles Guadalupe Fernández de Córdova y Aramayo viuda de Peñaranda";
for (const [V, org, part] of [["x", { aparato: "compu", tema: "light", idioma: "es" }, { aparato: "suyo", tema: "light", idioma: "es" }], ["y", { aparato: "suyo", tema: "dark", idioma: "en" }, { aparato: "suyo", tema: "dark", idioma: "en" }]]) {
  await caso("stand-extra-" + V, async () => {
    const o = await nav.persona("org", org); await herramienta(o); await conQr(o); await o.toca(/Rondas de stand|Booth rounds/i); await dormir(3500); await o.toca(/Mostrar el QR|Show the QR/i); await dormir(4500);
    const g = JSON.parse(await o.valor("sessionStorage.getItem('tinkazo.sala')")).sala, url = `${sala.base}/${g.id}?t=60&lang=${part.idioma}#${g.clave}`, cel = {};
    for (const [k, n] of [["a", "Ana Quispe"], ["l", LARGO]]) { const x = cel[k] = await nav.persona(k, part); await x.p.send("Page.navigate", { url }); await dormir(2800); await anotar(x, n); await ver(x, `${V}-1-${k}`); }
    await cel.a.tocar(/Corregir mi nombre|Correct my name/); await dormir(1000); await ver(cel.a, `${V}-2-corrige`);
    await dormir(2000); await ver(o, `${V}-3-org`);
    await o.toca(/Empezar la ronda|Start the round/i); await dormir(5000); await ver(cel.a, `${V}-4-corrige-en-ronda`);
    await o.llega("document.querySelector('.sg.sg-lista .pantalla-nombre')", 160); await dormir(8000); await ver(o, `${V}-5-fin`); await ver(cel.a, `${V}-6-a-fin`); await ver(cel.l, `${V}-7-l-fin`);
    await o.tocar(/Cambiar la lista|Change the list/i); await dormir(2500); await ver(o, `${V}-8-lista`); di(JSON.stringify(await o.botones()));
    if (await o.tocar(/Cerrar el QR|Close the QR/i)) { await dormir(600); await ver(o, `${V}-9-cerrando`); await dormir(5000); await ver(o, `${V}-10-cerrado`); await dormir(6000); await ver(cel.a, `${V}-11-a-cerrado`); await ver(cel.l, `${V}-12-l-cerrado`); }
  });
}
await caso("muchos", async () => {
  const o = await nav.persona("org", { aparato: "suyo", tema: "light", idioma: "es" }); await herramienta(o);
  await o.valor(`(() => { const b = window.btoa; window.btoa = (t) => { if (t.includes('"clave"')) window.__datos = t; return b(t); }; })()`);
  await conQr(o); await o.toca(/Jugar en celulares/); await dormir(2000); await o.tocar(/Mostrar el QR/); await dormir(4000); await ver(o, "z-1-vacia");
  const d = JSON.parse(Buffer.from(await o.valor("window.__datos"), "latin1").toString("utf8"));
  const cel = await nav.persona("p", { aparato: "suyo" }); await cel.ir(`${SITIO}/?red=prueba&sala=${encodeURIComponent(sala.base)}&lang=es&theme=light#participante=${Buffer.from(await o.valor("window.__datos"), "latin1").toString("base64url")}`, 4500); await anotar(cel, "Ana Quispe"); await dormir(2000); await ver(o, "z-2-uno");
  const { cifrarNombre, huellaNombre } = await import("../src/sala/cifra.ts");
  for (const n of ["Beto Rojas", "Carla Paz", "Dani Flores", "Eva Luna", "Fito Mamani", "Gabi Soria", LARGO]) await fetch(`${sala.base}/v1/sala/${d.id}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ d: await cifrarNombre(d.clave, n), h: await huellaNombre(d.clave, n), llave: Buffer.from(crypto.getRandomValues(new Uint8Array(16))).toString("base64url") }) });
  await dormir(4000); await ver(o, "z-3-ocho");
  await o.tocar(/Sortear de ejemplo/); await dormir(3000); await ver(o, "z-4-salio"); di("foco:", await o.valor("document.activeElement?.className"));
  await o.tocar(/Cerrar el QR/); await dormir(3000); await ver(o, "z-5-cerrado"); await ver(cel, "z-6-p");
});
for (const [k, aparato, tema, idioma] of [["cd", "compu", "light", "es"], ["mn", "suyo", "dark", "en"], ["md", "suyo", "light", "es"], ["cn", "compu", "dark", "en"]]) {
  await caso("equipo-" + k, async () => {
    const e = await nav.persona("e", { aparato, tema, idioma });
    await e.p.send("Page.addScriptToEvaluateOnNewDocument", { source: `(() => { const f = window.fetch, r = (x, s) => Promise.resolve(new Response(JSON.stringify(x), { status: s })); let hay = false; window.fetch = (u, i) => { const d = String(u?.url ?? u); if (window.__termino && /\\/v1\\/sala/.test(d)) return r({ error: "no-existe" }, 404); if (/\\/publico/.test(d)) return r({ config: { modo: "cupon" }, equipos: 0, sinCuenta: true }, 200); if (/\\/equipos$/.test(d)) { if (window.__cae) return r({ error: "llena" }, 409); if (window.__red) return Promise.reject(new TypeError("sin red")); hay = true; return new Promise((ok) => setTimeout(() => ok(r({ n: 1, estado: "aceptado" }, 201)), 2500)); } if (/\\/equipos\\//.test(d)) return hay ? r({ n: 1, estado: "aceptado" }, 200) : r({}, 404); return f(u, i); }; })()` });
    await e.ir(`${SITIO}/equipos.html?sala=AbCd1234&red=prueba&lang=${idioma}&theme=${tema}&servicio=${encodeURIComponent(sala.base)}#${"A".repeat(22)}`, 5000); await ver(e, `e-${k}-0-abre`);
    const toca = /Anotar|Sign up|Register|Enter the team|Add/i;
    await e.tocar("#eqp-enviar"); await dormir(1200); await ver(e, `e-${k}-1-vacio`);
    await e.toca("#eqp-nombre"); await e.escribir("Los Cóndores"); await e.tocar("#eqp-enviar"); await dormir(1200); await ver(e, `e-${k}-2-sin-integrantes`);
    await e.toca("#eqp-i0"); await e.escribir("Ana Quispe"); await e.toca("#eqp-i1"); await e.escribir("Beto Rojas");
    await e.valor("window.__red = true"); await e.tocar("#eqp-enviar"); await dormir(1500); await ver(e, `e-${k}-3-sin-red`); await e.valor("window.__red = false"); await e.tocar("#eqp-enviar", { espera: 400 }); await ver(e, `e-${k}-4-mandando`); await dormir(4000); await ver(e, `e-${k}-5-anotado`);
    await e.valor("window.__termino = true"); await dormir(18000); await ver(e, `e-${k}-6-termino`);
  });
}
console.log("roto:", JSON.stringify(nav.roto(), null, 1).slice(0, 4000)); await nav.cerrar(); vp.kill(); await sala.apagar(); process.exit(0);
