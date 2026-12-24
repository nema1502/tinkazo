// Recorre las pantallas en un armado propio, con el servicio contestado por el navegador. node .tmp-agente/cap.mjs <aparatos> <temas> <idiomas> <que>
import { spawn, execFileSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { launch, sleep } from "../scripts/lib/browser.mjs";
const [aparatos = "cel", temas = "dark", idiomas = "es", cuales = "todas"] = process.argv.slice(2);
const AP = { cel: [412, 785, 2, true], iph: [390, 664, 2, true], min: [320, 568, 2, true], aco: [800, 360, 2, true], compu: [1366, 768, 1, false], zoom: [206, 392, 2, true] };
const FOTOS = new URL("./capturas-v3/", import.meta.url); mkdirSync(FOTOS, { recursive: true });
const PUERTO = 4179, SITIO = `http://localhost:${PUERTO}`, REV = "0b1c2d3e-4f50-4617-8293-a4b5c6d7e8f9";
const LUG = { hay: true, abreEl: "2027-01-01" }, ESP = { estado: "esperando", enlace: "https://verify.didit.me/session/x", vence: Date.now() + 36e5, lugares: LUG };
const LISTA = { estado: "lista", dia: "2026-12-24", nombre: "Mariel Rojas Poma", corto: "Mariel R.", mostrar: "completo", lugares: LUG }, ANT = { es: "Hacelo vos, y todo en este aparato. Si seguís en otro, al terminar entrá ahí con tu cuenta.", en: "Do it yourself, all on this device. If you switch to another one, sign in to your account there when you finish." }, NADA = { estado: "nada", antes: ANT, lugares: LUG }, no = (motivo) => ({ estado: "no", motivo, lugares: LUG });
const TK = `tk1.${"c".repeat(20)}.${"m".repeat(20)}`;
const servidor = spawn(process.execPath, ["node_modules/vite/bin/vite.js", "preview", "--port", String(PUERTO), "--strictPort"], { stdio: "ignore" });
let b;
const fin = async (c) => { try { await b?.close(); } catch {} try { servidor.kill(); } catch {} process.exit(c); };
setTimeout(() => { console.log("TOPE de la corrida"); void fin(3); }, 13 * 60e3).unref();
for (let i = 0; i < 60; i++) { try { if ((await fetch(SITIO)).ok) break; } catch {} await sleep(500); }
b = await launch({ port: 9713, width: 1366, height: 768, exige3D: false });
const informe = [];
async function abrir(ap, tema, idioma, { rutas, marcas = {}, sesion = true, url = "/", lista = "" }) {
  const [w, h, d, toque] = AP[ap], p = await b.open("about:blank");
  await p.send("Emulation.setDeviceMetricsOverride", { width: w, height: h, deviceScaleFactor: d, mobile: toque, screenWidth: w, screenHeight: h });
  if (toque) await p.send("Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 5 });
  await p.send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-color-scheme", value: tema }] });
  p.rutas = rutas; p.pedidos = [];
  p.ws.addEventListener("message", (ev) => {
    const m = JSON.parse(ev.data);
    if (m.method !== "Fetch.requestPaused") return;
    const { requestId, request } = m.params, u = new URL(request.url), cab = [{ name: "Access-Control-Allow-Origin", value: SITIO }, { name: "Access-Control-Allow-Headers", value: "Content-Type, Authorization" }, { name: "Access-Control-Allow-Methods", value: "GET, POST, DELETE, OPTIONS" }, { name: "Content-Type", value: "application/json" }];
    const contesta = (n, c) => void p.send("Fetch.fulfillRequest", { requestId, responseCode: n, responseHeaders: cab, body: Buffer.from(JSON.stringify(c)).toString("base64") }).catch(() => 0);
    if (request.method === "OPTIONS") return contesta(200, {});
    const r = `${request.method} ${u.pathname.replace("/v1/identidad", "") || "/"}${u.search}`;
    if (!u.pathname.startsWith("/v1/identidad")) return contesta(503, {});
    p.pedidos.push(r);
    const c = p.rutas[r]; if (c === "cuelga") return; if (c === "corte") return void p.send("Fetch.failRequest", { requestId, errorReason: "InternetDisconnected" }).catch(() => 0);
    if (c) contesta(...c);
  });
  await p.send("Fetch.enable", { patterns: [{ urlPattern: "https://pm.tinkazo.app/*" }, { urlPattern: "https://verify.didit.me/*" }] });
  const guarda = { "tinkazo.theme": tema, ...(sesion ? { "tinkazo.ingreso.sesion.mainnet": JSON.stringify({ sesion: TK, vence: Date.now() + 9e8, sujeto: "a".repeat(64), google: Date.now(), acepto: Date.now(), nombre: "Mariel Rojas Poma", foto: "", correo: "mariel@example.org" }) } : {}) };
  await p.send("Page.enable");
  await p.send("Page.addScriptToEvaluateOnNewDocument", { source: `if(!sessionStorage.cfya){sessionStorage.cfya=1;localStorage.clear();const g=JSON.parse(atob("${Buffer.from(JSON.stringify(guarda)).toString("base64")}"));for(const k in g)localStorage.setItem(k,g[k]);}` });
  const q = `${url}${url.includes("?") ? "&" : "?"}lang=${idioma}&theme=${tema}#sortear`;
  await p.send("Page.navigate", { url: SITIO + q });
  await p.waitFor("document.body.dataset.vista", 20000); await sleep(3500);
  return p;
}
const MIDE = `(() => { const W=innerWidth,H=innerHeight,r=[]; if(document.documentElement.scrollWidth>W+1) r.push("se corre de costado "+document.documentElement.scrollWidth);
 const v=[...document.querySelectorAll(".modal-back:not([inert]) .modal-card")].at(-1)||document.querySelector(".cf-renglon"); if(!v) return ["SIN VENTANA"]; const b=v.getBoundingClientRect(); if(b.top<-1||b.bottom>H+1||b.left<-1||b.right>W+1) r.push("la ventana se sale "+[b.left,b.top,b.right,b.bottom].map(Math.round));
 for(const c of [v,...v.querySelectorAll(".dlg-cuerpo")]) if(c.scrollHeight>c.clientHeight+2&&getComputedStyle(c).overflowY!=="visible") r.push("desliza "+(c.scrollHeight-c.clientHeight)+" en "+c.className.slice(0,40));
 for(const e of v.querySelectorAll("button,input:not([type=checkbox]):not([type=radio]),label")){const q=e.getBoundingClientRect(); if(q.width<2) continue; if(e.matches("button")&&(q.width<44||q.height<44)) r.push("chico "+Math.round(q.width)+"x"+Math.round(q.height)+" "+e.textContent.slice(0,20)); if(q.right>W+1||q.left<-1) r.push("sale "+e.textContent.slice(0,20)); if(e.scrollWidth>e.clientWidth+2&&e.matches("button")) r.push("cortado "+e.textContent.slice(0,24)); const x=q.left+q.width/2,y=q.top+q.height/2; if(y>0&&y<H){const a=document.elementFromPoint(x,y); if(a&&!e.contains(a)&&!a.contains(e)) r.push("tapado "+e.textContent.slice(0,20)+" por "+(a.className||a.tagName));}}
 for(const e of v.querySelectorAll("p,span,b,h3,label,small")){ if(e.closest("[aria-hidden=true]")||!e.textContent.trim()||e.firstElementChild) continue; const s=getComputedStyle(e),q=e.getBoundingClientRect(); if(q.width<2) continue; if(parseFloat(s.fontSize)<16) r.push("letra "+s.fontSize+" "+e.textContent.slice(0,20)); }
 return [...new Set(r)]; })()`;
const quien = (p) => p.eval("document.querySelector('.cf')?.dataset.pantalla || (document.querySelector('.in-cuenta') ? 'cuenta:' + (document.querySelector('.cf-caja')?.dataset.esta || '-') : 'nada')");
async function foto(p, n) { const { data } = await p.send("Page.captureScreenshot", { format: "jpeg", quality: 82 }); writeFileSync(new URL(`${n}.jpg`, FOTOS), Buffer.from(data, "base64")); }
async function listo(p, n) { await sleep(1300); console.log("   persona", await p.eval("(()=>{const x=[...document.querySelectorAll('.vn-persona')].at(-1);if(!x)return 'no';const c=getComputedStyle(x,'::after');return JSON.stringify([x.dataset.tejido??null,[...x.children].map(e=>e.tagName+'.'+(e.className.baseVal??e.className)+' '+e.width),document.querySelector('.cf-caja')?.dataset.pin,c.content,c.backgroundImage.slice(0,60),c.width,c.height,c.opacity,c.left,c.top,x.clientHeight,document.querySelectorAll('.vn-persona').length])})()")); const m = await p.eval(MIDE), q = await quien(p); informe.push([n, q, m]); console.log(n, "|", q, "|", m.join(" ; ")); await foto(p, n); }
const tuCuenta = async (p) => { await p.waitFor("document.querySelector('#wallet-box .cuenta-chip.dentro')", 15000); await p.eval("document.querySelector('#wallet-box .cuenta-chip.dentro').click()"); await p.waitFor("document.querySelector('.in-cuenta')", 15000); await sleep(2500);
  await p.eval(`(() => { const d=document.querySelector(".in-cuantos"); d.className="in-cuantos in-numero"; d.innerHTML=document.documentElement.lang==="en"?"<span>You have</span> <b>5 draws left</b>":"<span>Te quedan</span> <b>5 sorteos</b>"; document.querySelector(".in-eventos-boton").replaceChildren(); const m=document.querySelector("#in-mis-sorteos"); if(!document.querySelector("#in-mi-plata")){const c=m.cloneNode(true); c.id="in-mi-plata"; c.querySelector("b").textContent=document.documentElement.lang==="en"?"My dollars":"Mis dólares"; m.after(c);} const a=document.querySelector('.in-aparato'); if(a&&!a.firstChild){const x=document.createElement('button'); x.className='in-este'; x.textContent=document.documentElement.lang==='en'?'This phone is ready':'Este celular ya esta listo'; a.append(x);} })()`); };
const clic = (p, s) => p.eval(`(() => { const e = document.querySelector('${s}'); e?.click(); return !!e; })()`);
const marca = (p, o) => p.eval(`(() => { const k='tinkazo.confirmado', l=JSON.parse(localStorage.getItem(k)||'[]'); return l.length; })()`);
const CASOS = {
  cuenta: async (p) => { await tuCuenta(p); }, cuentano: async (p) => { await tuCuenta(p); await clic(p, ".cf-caja .cf-suelto"); },
  cuentamitad: async (p) => { await tuCuenta(p); }, cuentalista: async (p) => { await tuCuenta(p); },
  que: async (p) => { await tuCuenta(p); await clic(p, ".cf-caja .cf-tecla"); await p.waitFor("document.querySelector('.cf')", 9000); },
  nombre: async (p) => { await CASOS.que(p); await clic(p, ".cf input"); await clic(p, ".cf .cf-tecla"); },
  borrar: async (p) => { await CASOS.cuentalista(p); await clic(p, ".cf-chicos .cf-chata"); await sleep(600); await clic(p, ".cf .cf-suelto"); },
  mostrar: async (p) => { await CASOS.cuentalista(p); await clic(p, ".cf-chicos .cf-chata"); },
  vuelta: async () => {},
};
const VUELVE = `/?verificationSessionId=${REV}&status=Approved`;
const conAbrir = (r) => ({ rutas: { "GET /": [200, NADA], "POST /abrir": r }, hace: async (p) => { await CASOS.nombre(p); await clic(p, ".cf .cf-tecla"); } });
const conVuelta = (c) => ({ rutas: { "POST /vuelta": [200, c], "GET /": [200, c] }, url: VUELVE, hace: CASOS.vuelta });
const CON = { es: "¡Salió bien! Falta un paso: entrá con tu cuenta en el aparato donde sacaste las fotos. Si no podés, empezá de nuevo y hacé todo en uno solo.", en: "It worked! One step left: sign in to your account on the device where you took the photos. If you can't, start over and do it all on one device." };
const SIN = { es: "Salió bien, pero con esta conexión no pudimos terminar. No es por algo que hiciste. Probá de nuevo con otro wifi, con los datos del celular o con otro navegador.", en: "It worked, but we couldn't finish on this connection. You did nothing wrong. Try again on another Wi-Fi, on mobile data or in another browser." };
const NOV = { es: "Salió bien, pero faltó entrar con tu cuenta al terminar. Empezá de nuevo y hacé todo en un solo aparato.", en: "It worked, but you didn't sign in to your account when you finished. Start over and do it all on one device." };
const P = {
  cuenta: { rutas: { "GET /": [200, NADA] }, hace: CASOS.cuenta }, cuentano: { rutas: { "GET /": [200, NADA] }, hace: CASOS.cuentano }, cuentamitad: { rutas: { "GET /": [200, ESP] }, hace: CASOS.cuentamitad }, cuentalista: { rutas: { "GET /": [200, LISTA] }, hace: CASOS.cuentalista },
  cuentaespera: { ...conVuelta(ESP), hace: async (p) => { await p.waitFor("document.querySelector('.cf')", 9000); await clic(p, ".cf .cf-tecla"); await tuCuenta(p); } },
  que: { rutas: { "GET /": [200, NADA] }, hace: CASOS.que }, nombre: { rutas: { "GET /": [200, NADA] }, hace: CASOS.nombre },
  borrartodocon: { rutas: { "GET /": [200, LISTA] }, hace: async (p) => { await CASOS.borrar(p); await sleep(500); await clic(p, ".cf .cf-suelto"); } }, fuiyo: { rutas: { "POST /vuelta": [409, { motivo: "otra-cuenta" }] }, url: VUELVE, hace: async (p) => { await p.waitFor("document.querySelector('.cf[data-pantalla=otracuenta]')", 15000); await clic(p, ".cf .cf-tecla"); } },
  atras: { rutas: { "GET /": [200, NADA] }, hace: async (p) => { await CASOS.que(p); p.rutas["GET /"] = [200, ESP]; await p.eval("dispatchEvent(Object.assign(new Event('pageshow'),{persisted:true}))"); } },
  vuelta: { rutas: {}, url: VUELVE, hace: CASOS.vuelta }, espera: { ...conVuelta(ESP), hace: () => sleep(5500) }, volver: conVuelta({ estado: "volver", vence: 1, falta: "conexion", texto: CON, lugares: LUG }), comparar: conVuelta({ estado: "volver", vence: 1, falta: "comparar", texto: SIN, lugares: LUG }),
  nofue: conVuelta({ ...no("no-volviste"), texto: NOV }), hoyantes: { rutas: { "GET /": [200, { ...NADA, frenado: { que: "dia", texto: { es: "¡Se llenó por hoy! Volvé mañana.", en: "Full for today! Come back tomorrow." } } }] }, hace: async (p) => { await tuCuenta(p); await clic(p, ".cf-caja button"); await sleep(1500); } },
  quefalta: { rutas: { "GET /": [200, NADA] }, hace: async (p) => { await CASOS.que(p); await clic(p, ".cf .cf-tecla"); } }, mostrarnada: { rutas: { "GET /": [200, { ...LISTA, mostrar: "nada" }] }, hace: async (p) => { await tuCuenta(p); await clic(p, ".cf-chicos .cf-chata"); } }, borrartodo: { rutas: { "GET /": [200, { ...LISTA, nombre: null, corto: null }] }, hace: async (p) => { await tuCuenta(p); await clic(p, ".cf-chicos .cf-chata:last-child"); } },
  cuentavolver: { rutas: { "GET /": [200, { estado: "volver", vence: 1, falta: "conexion", texto: CON, lugares: LUG }] }, hace: CASOS.cuenta },
  momento: { ...conVuelta({ ...LISTA, mostrar: null }), hace: () => sleep(5000) }, mostrar: { rutas: { "GET /": [200, LISTA] }, hace: CASOS.mostrar }, borrar: { rutas: { "GET /": [200, LISTA] }, hace: CASOS.borrar },
  noseleyo: conVuelta(no("no-se-leyo")), cara: conVuelta(no("cara")), otronombre: conVuelta(no("otro-nombre")), vencido: conVuelta(no("vencido")), menor: conVuelta(no("menor")), mitad: conVuelta(no("abandono")),
  fiesta: { ...conVuelta({ ...LISTA, mostrar: null }), hace: async (p) => {
    await p.eval("(()=>{const mo=new MutationObserver(()=>{const m=document.querySelector('.cf-m');if(!m||window.__cf)return;window.__cf=1;const st=setTimeout;requestAnimationFrame(()=>{document.getAnimations().forEach(a=>{a.pause()});window.__va=m.dataset.va;});});mo.observe(document.body,{subtree:true,childList:true,attributes:true});})()");
    await p.waitFor("window.__cf", 9000); await sleep(300);
    const va = await p.eval("window.__va+' animaciones '+document.getAnimations().length"); console.log(p.nombre, va);
    for (const t of [300, 700, 1100, 1300, 1500, 1750, 2500]) { await p.eval("(()=>{const e=document.querySelector('.cf-m'),d=document.querySelector('.cf .dlg-pie');e.dataset.va=d.dataset.va='va';document.getAnimations().forEach(a=>{const n=a.animationName||'';if(!n.startsWith('cf-'))return;a.pause();a.currentTime="+t+";});})()"); await sleep(120); await foto(p, p.nombre + "-" + String(t).padStart(4, "0")); }
  } },
  renglon: { rutas: { "GET /": [200, NADA] }, url: "/?demo=race&instant=1&lead=3&n=12", hace: async (p) => {
    const { readdirSync } = await import("node:fs"), css = readdirSync("dist/assets").filter((f) => /^(renglon|tarjeta|lugar)-.*\.css$/.test(f)), pin = readdirSync("dist/assets").find((f) => /^prendedor/.test(f));
    const r = await p.waitFor("document.body.hasAttribute('data-mundo-salio')||document.querySelector('.sg')", 60000); console.log("salio", r.ok);
    await sleep(3000); await p.eval("(()=>{document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}));const x=document.querySelector('.sg [aria-label=Cerrar], .sg-x, .sg .cerrar');x&&x.click();return 1})()"); await sleep(2500);
    await p.eval("(()=>{for(const f of ["+css.map((f)=>"'"+f+"'").join()+"]){const l=document.createElement('link');l.rel='stylesheet';l.href='/assets/'+f;document.head.append(l);}const d=document.createElement('div');d.id='cf-renglon';d.className='cf-renglon';d.innerHTML='<button type=button class=cf-r-va><img class=cf-pin alt=\"\" src=/assets/"+pin+">¿Una carrera de noche? Verificá tu cuenta</button><button type=button class=cf-r-no aria-label=\"Ahora no\"><div class=cf-eq aria-hidden=true><svg viewBox=\"0 0 24 24\" fill=none stroke=currentColor stroke-width=3.4 stroke-linecap=round><path d=\"M5 5l14 14M19 5L5 19\"/></svg></div></button>';document.getElementById('tecla').prepend(d);return [...document.getElementById('tecla').children].map(e=>e.id||e.className).join()})()").then((x) => console.log(x)); await sleep(1500); console.log(await p.eval("(()=>{const e=document.getElementById('cf-renglon');if(!e)return 'no esta';const s=getComputedStyle(e),q=e.getBoundingClientRect();return JSON.stringify([s.display,s.visibility,s.opacity,s.position,[q.x,q.y,q.width,q.height],e.parentElement.id,[...document.body.attributes].map(a=>a.name+'='+a.value).join(' '),[...document.styleSheets].map(x=>(x.href||'').split('/').pop()).filter(x=>/renglon|tarjeta|lugar/.test(x))])})()"));
  } },
  otronombrecierra: { ...conVuelta(no("otro-nombre")), hace: async (p) => { await p.waitFor("document.querySelector('.cf[data-pantalla=otronombre]')", 15000); await p.eval("(()=>{const x=document.createElement('span');x.className='cf-antes';x.textContent=document.documentElement.lang==='en'?'This result closes. You will find it in My draws.':'Este resultado se cierra. Lo encontrás en Mis sorteos.';document.querySelector('.cf-adonde span').append(x)})()"); } },
  mitadviva: { rutas: { "GET /": [200, ESP] }, hace: async (p) => { await tuCuenta(p); } },
  cuentavencida: { rutas: { "GET /": [200, { ...ESP, enlace: null }] }, hace: async (p) => { await tuCuenta(p); } },
  primerrato: { rutas: { "GET /": "cuelga" }, hace: async (p) => { await p.waitFor("document.querySelector('#wallet-box .cuenta-chip.dentro')", 15000); await p.eval("document.querySelector('#wallet-box .cuenta-chip.dentro').click()"); await p.waitFor("document.querySelector('.in-cuenta .vn-persona')", 15000); const alto = () => p.eval("(()=>{const x=document.querySelector('.vn-persona'),c=document.querySelector('.cf-caja');return Math.round(x.getBoundingClientRect().height)+' caja '+(c?(c.hidden?'cerrada':'abierta')+' pin '+c.dataset.pin:'no')})()"); for (const t of [150, 700, 700, 2500]) { await sleep(t); console.log("   alto", await alto()); if (t === 700) await foto(p, p.nombre + "-a"); } } },
  celfin: { rutas: {}, url: VUELVE, sesion: false, hace: CASOS.vuelta }, otracuenta: { rutas: { "POST /vuelta": [409, { motivo: "otra-cuenta" }] }, url: VUELVE, hace: CASOS.vuelta },
  hoy: conAbrir([429, { motivo: "freno", que: "persona", texto: { es: "Por hoy ya probaste varias veces. Mañana podés intentar de nuevo.", en: "You've tried a few times today. You can try again tomorrow." } }]), lleno: conAbrir([503, { motivo: "sin-lugares", abreEl: "2027-01-01" }]), sinred: conAbrir("corte"),
};
try {
  for (const ap of aparatos.split(",")) for (const tema of temas.split(",")) for (const idioma of idiomas.split(",")) for (const n of cuales === "todas" ? Object.keys(P) : cuales.split(",")) {
    const c = P[n], nombre = `${ap}-${tema}-${idioma}-${n}`; let p;
    try { p = await abrir(ap, tema, idioma, c); p.nombre = nombre; await c.hace(p); await listo(p, nombre); if (p.exceptions.length) console.log("   errores:", p.exceptions.slice(0, 2).join(" / ").slice(0, 300)); }
    catch (e) { console.log(nombre, "FALLÓ", String(e).slice(0, 200)); if (p) await foto(p, `${nombre}-fallo`).catch(() => 0); }
    try { await p?.send("Page.close", {}, 3000); } catch {} try { p?.ws.close(); } catch {}
  }
} catch (e) { console.log("ROTO", e); }
await fin(0);
