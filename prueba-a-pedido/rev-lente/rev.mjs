import { spawn } from "node:child_process";
import { mkdirSync } from "node:fs";
import { resolve } from "node:path";
import { arrancar, dormir } from "../base.mjs";
import { levantar, SALA } from "../../workers/sala/prueba-local/servidor.mjs";
const carpeta = resolve(`.wrangler/rev-${Date.now()}`); mkdirSync(carpeta, { recursive: true });
const sala = await levantar({ main: resolve(SALA, "src/index.ts"), persistir: resolve(carpeta, "almacen"), carpeta });
const vp = spawn(process.execPath, ["node_modules/vite/bin/vite.js", "preview", "--outDir", "dist-prod", "--port", "4393", "--strictPort", "--host", "127.0.0.1"], { stdio: "ignore" });
const SITIO = "http://localhost:4393";
for (let i = 0; i < 60; i++) { if (await fetch("http://127.0.0.1:4393/").then((r) => r.ok).catch(() => false)) break; await dormir(500); }
const nav = await arrancar(), t0 = Date.now(), di = (...a) => console.log(((Date.now() - t0) / 1000).toFixed(1), ...a);
for (const [M, idioma, tema] of [["dia", "es", "light"], ["noche", "en", "dark"]]) {
  const cel = {};
  const Q = `${SITIO}/?red=prueba&pace=rapido&sala=${encodeURIComponent(sala.base)}`;
  const herramienta = async (x) => { await x.ir(`${Q}#sortear`, 1500); await x.esperar("la herramienta", "document.body?.hasAttribute('data-mundo-vivo') && document.querySelector('#mundo-traer, #btn-freeze')", 80); };
  const ver = async (x, f) => { await x.foto(`revl-${M}-${f}`).catch((e) => di("sin foto", e.message)); di(`[${M}-${f}]`, (await x.texto()).slice(0, 34).join(" / ")); const e = await x.encimado(); if (e.length) di("   encimado:", JSON.stringify(e.slice(0, 8))); di("   botones:", JSON.stringify((await x.botones()).slice(0, 16))); };
  const anotar = async (x, n) => { await x.valor("[...document.querySelectorAll('input')].find((e) => e.checkVisibility())?.focus()"); await x.escribir(n); await dormir(300); await x.tocar(/Sumarme|Join/); await dormir(1800); };
  const persona = (n, aparato) => nav.persona(`${M}-${n}`, { aparato, idioma, tema });
  const caso = async (n, f) => { di("--", M, n); try { await f(); } catch (e) { di("MAL", M, n, e.message); } for (const x of nav.personas) await x.cerrar(); await dormir(1500); };
  await caso("stand", async () => {
    const compu = await persona("compu", "compu"); await herramienta(compu); await ver(compu, "00-inicio"); await compu.toca(/Con QR|Join by QR/); await dormir(900); await ver(compu, "01-con-qr");
    await compu.toca("#momento-qr-menu-stand"); await dormir(3000); await ver(compu, "02-stand"); await compu.toca(/Mostrar el QR|Show the QR/); await dormir(4000); await ver(compu, "03-qr");
    const g = JSON.parse(await compu.valor("sessionStorage.getItem('tinkazo.sala')")).sala, url = `${sala.base}/${g.id}?t=60&lang=${idioma}#${g.clave}`;
    for (const [k, n] of [["ana", "Ana Quispe"], ["beto", "Beto Rojas"]]) { const x = cel[k] = await persona(k, "suyo"); await x.p.send("Page.navigate", { url }); await dormir(2500); if (k === "ana") await ver(x, "04-abre"); await anotar(x, n); }
    await ver(cel.ana, "05-anotada"); await dormir(2000); await ver(compu, "06-compu-los-ve");
    await compu.toca(/Empezar la ronda|Start the round/); await dormir(6000); await ver(compu, "07-ronda"); await ver(cel.ana, "08-corre");
    const tarde = cel.tarde = await persona("tarde", "suyo"); await tarde.p.send("Page.navigate", { url }); await dormir(2500); await anotar(tarde, "Dani Flores"); await dormir(3000); await ver(tarde, "09-tarde");
    await compu.llega("document.querySelector('.sg.sg-lista .pantalla-nombre')", 150); await dormir(8000); await ver(compu, "10-fin"); for (const k of ["ana", "beto", "tarde"]) await ver(cel[k], "11-fin-" + k);
    await compu.toca(".sg #stand-otra"); await dormir(9000); await ver(compu, "12-otra"); await ver(cel.tarde, "13-otra-tarde"); await ver(cel.ana, "13-otra-ana");
    await compu.llega("document.querySelector('.sg.sg-lista .pantalla-nombre')", 150); await dormir(8000); await ver(compu, "14-fin2");
    await compu.valor("document.querySelector('.sg #btn-back, .sg [data-volver], .sg .sg-cerrar')?.click()"); await dormir(2000); await ver(compu, "15-volver");
    await compu.valor("document.getElementById('sala-nueva')?.click()"); await dormir(9000); await ver(compu, "16-nueva-compu"); await ver(cel.ana, "17-nueva-ana");
    await cel.ana.tocar(/Jugar otra vez|Play again/); await dormir(700); await ver(cel.ana, "18-otra-vez"); await cel.ana.tocar(/Sumarme|Join/); await dormir(5000); await ver(cel.ana, "19-adentro");
    await compu.valor("document.getElementById('sala-cerrar')?.click()"); await dormir(3000); await ver(compu, "20-cerrar-compu"); await dormir(12000); await ver(cel.ana, "21-cerro");
  });
  await caso("celulares", async () => {
    const y = await persona("juega", "compu"); await herramienta(y);
    await y.valor(`(() => { const b = window.btoa; window.btoa = (t) => { if (t.includes('"clave"')) window.__datos = t; return b(t); }; })()`);
    await y.toca(/Con QR|Join by QR/); await dormir(900); await y.toca("#momento-qr-menu-celulares"); await dormir(1500); await ver(y, "30-panel"); await y.toca(/Abrir la sala|Mostrar el QR|Show the QR/); await dormir(3500); await ver(y, "31-vacia");
    const datos = await y.valor("window.__datos"), url = `${Q}&lang=${idioma}&theme=${tema}#participante=${Buffer.from(datos, "latin1").toString("base64url")}`;
    const a = cel.ja = await persona("j-ana", "suyo"); await a.p.send("Page.navigate", { url }); await dormir(4500); await ver(a, "32-abre"); await anotar(a, "Ana Quispe"); await dormir(2000); await ver(y, "33-con-uno"); await ver(a, "34-adentro");
    const b = cel.jb = await persona("j-beto", "suyo"); await b.p.send("Page.navigate", { url }); await dormir(4500); await anotar(b, "Beto Rojas"); await dormir(3000); await ver(y, "35-con-dos");
    await y.toca(/Sortear de ejemplo|Run a sample draw/); await dormir(7000); await ver(y, "36-salio"); await ver(a, "37-fin-ana"); await ver(b, "37-fin-beto");
    const c = await persona("j-tarde", "suyo"); await c.p.send("Page.navigate", { url }); await dormir(5000); await ver(c, "38-tarde");
    await y.toca(/Otra ronda|Another round/); await dormir(9000); await ver(y, "39-otra-compu"); await ver(c, "40-otra-tarde"); await ver(a, "40-otra-ana");
    await anotar(c, "Dani Flores"); await dormir(3000); await y.toca(/Sortear de ejemplo|Run a sample draw/); await dormir(8000); await ver(y, "41-salio2"); await ver(c, "42-tarde-fin");
  });
  await caso("organiza en celular", async () => {
    const y = await persona("org-cel", "suyo"); await herramienta(y); await ver(y, "50-inicio"); await y.tocar("#mundo-traer"); await dormir(1200); if (!(await y.tocar("#momento-agregar-qr"))) await y.toca(/Con QR|Join by QR/); await dormir(1200); await ver(y, "51-con-qr");
    await y.toca("#momento-qr-menu-cuenta"); await dormir(1200); await ver(y, "52-cuenta");
    await y.valor("document.getElementById('momento-agregar-cerrar')?.click()"); await dormir(900); await y.tocar("#mundo-traer"); await dormir(1000); if (!(await y.tocar("#momento-agregar-qr"))) await y.toca(/Con QR|Join by QR/); await dormir(1000); await y.toca("#momento-qr-menu-celulares"); await dormir(1500); await y.toca(/Abrir la sala|Mostrar el QR|Show the QR/); await dormir(3500); await ver(y, "53-panel");
  });
  await caso("equipo", async () => {
    const y = await persona("equipos", "compu"); await y.herramienta(); await y.entrar(); await y.toca(/Con QR|Join by QR/); await dormir(900); await y.toca("#momento-qr-menu-equipos"); await dormir(5000); await y.tocar(/Todos|All/); await y.toca(/Abrir el registro|Open registration|Open the registration|Open sign/); await dormir(7000);
    const s = JSON.parse(await y.valor("sessionStorage.getItem('tinkazo.equipos.sala') ?? 'null'"))?.sala, e = await persona("equipo", "suyo"); await e.ir(`/equipos.html?sala=${s.id}&red=prueba#${s.clave}`, 6000);
    await ver(e, "60-equipo"); await e.toca(/Anotar al equipo|Register the team/); await dormir(1200); await ver(e, "61-sin-nombre"); await e.toca("#eqp-nombre"); await e.escribir("Los Condores"); await e.toca(/Anotar al equipo|Register the team/); await dormir(1200); await ver(e, "62-sin-integrantes");
    for (const [i, n] of ["Ana Quispe", "Beto Rojas"].entries()) { await e.toca("#eqp-i" + i); await e.escribir(n); } await e.toca(/Anotar al equipo|Register the team/); await dormir(5000); await ver(e, "63-anotado");
  });
}
console.log("roto:", JSON.stringify(nav.roto(), null, 1)); await nav.cerrar(); vp.kill(); await sala.apagar(); process.exit(0);
