// Capturas de la línea del evento junto a la tecla, y de Precios y Términos, con un servicio de mentira.
import { createHash } from "node:crypto";
import { mkdirSync, writeFileSync } from "node:fs";
import { launch, sleep } from "../scripts/lib/browser.mjs";
import { leerVercel } from "../scripts/lib/politica-de-guiones.mjs";
import { servirComoVercel } from "../scripts/lib/servidor-vercel.mjs";
const SALIDA = ".tmp-agente/evento2";
mkdirSync(SALIDA, { recursive: true });
const srv = await servirComoVercel({ dist: "dist", vercel: leerVercel("vercel.json") });
const nav = await launch({ port: 9377, width: 1280, height: 900 });
const tope = setTimeout(() => { console.log("TOPE"); process.exit(3); }, 420000);
const H = 3600000;
const SITIO = "https://tinkazo.app";
const T = Date.now();
const nuevo = [{ hasta: 50, usa: 1 }, { hasta: 300, usa: 2 }];
const conTope = (quedan, faltaMs = null) => ({ quedan, max: 12, faltaMs });
const ESTADOS = {
  abre: { quedan: 5, evento: { horas: 12, tandas: 8, premios: 50, abierto: null, usa: nuevo, cortesia: 0, tope: conTope(12) } },
  entra: { quedan: 0, evento: { horas: 12, tandas: 8, premios: 50, abierto: { faltaMs: 10 * H, lleva: 2, quedan: 6 }, usa: [{ hasta: 40, usa: 0 }, ...nuevo], cortesia: 0, tope: conTope(10) } },
  otro: { quedan: 4, evento: { horas: 12, tandas: 8, premios: 50, abierto: { faltaMs: 8 * H, lleva: 8, quedan: 0 }, usa: nuevo, cortesia: 2, tope: conTope(4) } },
  tope: { quedan: 4, evento: { horas: 12, tandas: 8, premios: 50, abierto: { faltaMs: 8 * H, lleva: 8, quedan: 0 }, usa: nuevo, cortesia: 0, tope: conTope(0, 20 * H) } },
  dos: { quedan: 1, evento: { prendida: true, horas: 12, tandas: 8, premios: 50, abierto: null, usa: nuevo, cortesia: 0, tope: conTope(12) } },
  cero: { quedan: 0, evento: { horas: 12, tandas: 8, premios: 50, abierto: null, usa: nuevo, cortesia: 0, tope: conTope(12) } },
  antes: { quedan: 5, evento: null },
};
let cual = "abre";
const estado = () => ({ llaves: [], sorteos: { quedan: ESTADOS[cual].quedan, venceProximo: null }, cupoMes: { sellos: 1, max: 60, liberaEn: T + 9 * 24 * H }, regalo: { estado: cual === "cero" ? "disponible" : "dado" }, topes: { activas: 0, maxActivas: 4, puedeCrear: true, proximaEn: null }, ...(ESTADOS[cual].evento ? { evento: ESTADOS[cual].evento } : {}) });
const precios = () => ({ red: "mainnet", pago: false, alta: null, paquetes: [], recargoQr: null, bienvenida: 5, ...(cual === "antes" ? {} : { evento: { horas: 12, tandas: 8, tandasSinLlave: 2, premios: 50 } }) });
const p = await nav.open("about:blank");
const pedidos = [];
p.ws.addEventListener("message", (ev) => {
  const m = JSON.parse(ev.data);
  if (m.method !== "Fetch.requestPaused") return;
  const e = m.params;
  const u = new URL(e.request.url);
  // El sitio, en su propio dominio, servido del armado. Lo demás de afuera se corta: nada le habla a un servicio de verdad.
  if (u.origin === SITIO) {
    void fetch(srv.base + u.pathname + u.search).then(async (r) => p.send("Fetch.fulfillRequest", { requestId: e.requestId, responseCode: r.status, responseHeaders: [...r.headers].filter(([k]) => !/content-(encoding|length)|transfer/i.test(k)).map(([name, value]) => ({ name, value })), body: Buffer.from(await r.arrayBuffer()).toString("base64") })).catch(() => undefined);
    return;
  }
  if (u.host !== "pm.tinkazo.app") {
    void p.send("Fetch.failRequest", { requestId: e.requestId, errorReason: "ConnectionRefused" }).catch(() => undefined);
    return;
  }
  pedidos.push(`${e.request.method} ${u.pathname}${u.search}`);
  const cab = [["Access-Control-Allow-Origin", "*"], ["Access-Control-Allow-Headers", "Authorization, Content-Type"], ["Access-Control-Allow-Methods", "GET, POST, OPTIONS"], ["Content-Type", "application/json"]].map(([name, value]) => ({ name, value }));
  const cuerpo = u.pathname === "/v1/llave/estado" ? estado() : u.pathname === "/v1/alta/precios" ? precios() : u.pathname === "/v1/llave/comprado" ? { cupon: true, venta: false } : { motivo: "no-existe" };
  const codigo = e.request.method === "OPTIONS" ? 204 : cuerpo.motivo ? 404 : 200;
  void p.send("Fetch.fulfillRequest", { requestId: e.requestId, responseCode: codigo, responseHeaders: cab, ...(codigo === 204 ? {} : { body: Buffer.from(JSON.stringify(cuerpo)).toString("base64") }) }).catch(() => undefined);
});
await p.send("Fetch.enable", { patterns: [{ urlPattern: "http*://*" }] });
const sesion = { sesion: `tk1.eyJ2IjoxfQ.${"m".repeat(43)}`, vence: T + 25 * 24 * H, sujeto: "a".repeat(64), google: T - H, acepto: T - H, nombre: "Ana Prueba", foto: "", correo: "ana@example.org" };
const sal = "0".repeat(32);
const marca = `${sal}.${createHash("sha256").update(`tinkazo.llave.dueno.v1:${sal}:tk:${sesion.sujeto}`).digest("hex")}`;
const cuentas = [{ credentialId: "Y3JlZGVuY2lhbA", publicKey: Buffer.concat([Buffer.from([4]), Buffer.alloc(64, 7)]).toString("base64url"), cuenta: "CAS3J7GYLGXMF6TDJBBYYSE3HQ6BBSMLNUQ34T6TZMYMW2EVH34XOWMA", rpId: "tinkazo.app", etiqueta: "celular", nacimiento: { hash: "a".repeat(64), ledger: 1000, confianza: "plena" }, sembrada: T - H, dueno: marca }];
await p.send("WebAuthn.enable");
await p.send("WebAuthn.addVirtualAuthenticator", { options: { protocol: "ctap2", transport: "internal", hasResidentKey: true, hasUserVerification: true, isUserVerified: true } });
await p.send("Page.addScriptToEvaluateOnNewDocument", { source: `try{localStorage.setItem("tinkazo.ingreso.sesion.mainnet", ${JSON.stringify(JSON.stringify(sesion))});localStorage.setItem("tinkazo.llave.mainnet.cuentas", ${JSON.stringify(JSON.stringify(cuentas))})}catch{}` });
const medir = (w, h) => p.send("Emulation.setDeviceMetricsOverride", { width: w, height: h, deviceScaleFactor: w < 600 ? 2 : 1, mobile: w < 600 });
const foto = async (nombre) => {
  const { data } = await p.send("Page.captureScreenshot", { format: "png" }, 60000);
  writeFileSync(`${SALIDA}/${nombre}.png`, Buffer.from(data, "base64"));
};
const lista = Array.from({ length: 60 }, (_, i) => `Persona ${i + 1}`).join("\n");
try {
  for (const [w, h, tema] of [[390, 844, "light"], [1366, 768, "dark"]]) {
    for (const ficha of ["", "&ficha=momentos"]) {
      for (const c of ["entra", "tope", "dos", "cero"]) {
        if (ficha && (c === "cero" || c === "antes")) continue;
        cual = c;
        await medir(w, h);
        await p.send("Page.navigate", { url: `${SITIO}/?lang=es&theme=${tema}${ficha || "&ficha=clasica"}&v=${c}#sortear` });
        await p.waitFor("document.readyState==='complete' && !!document.getElementById('btn-freeze')", 40000);
        await sleep(2500);
        await p.eval(`(()=>{const t=document.getElementById('ta');t.value=${JSON.stringify(lista)};t.dispatchEvent(new Event('input',{bubbles:true}));t.dispatchEvent(new Event('change',{bubbles:true}));t.blur();const n=document.getElementById('nw');n.value='${c === "dos" ? 55 : 1}';n.dispatchEvent(new Event('input',{bubbles:true}));n.dispatchEvent(new Event('change',{bubbles:true}))})()`);
        await sleep(1500);
        const dice = await p.eval("(()=>{const l=document.getElementById('cupo-linea'),b=document.getElementById('btn-freeze');const r=l.getBoundingClientRect();return JSON.stringify({linea:l.style.display==='none'?null:l.textContent,corta:l.dataset.corta??null,ancho:Math.round(r.width),alto:Math.round(r.height),tecla:b.textContent.trim(),ficha:[...document.querySelectorAll('.mesa-ficha, [class*=mesa-ficha]')].map(x=>x.textContent.trim()).slice(0,3),desborde:document.documentElement.scrollWidth-innerWidth})})()");
        console.log(w, tema, ficha || "clasica", c, dice);
        await foto(`${w}-${ficha ? "momentos" : "clasica"}-${c}`);
      }
    }
    for (const [pagina, c] of [["precios", "abre"], ["precios", "antes"], ["terminos", "abre"]]) {
      cual = c;
      await p.send("Page.navigate", { url: `${SITIO}/${pagina}.html?lang=es&theme=${tema}&v=${c}` });
      await p.waitFor("document.readyState==='complete'", 40000);
      await sleep(1500);
      const dice = await p.eval("JSON.stringify({nota:document.querySelector('.lead')?.textContent.trim(),evento:document.getElementById('un-evento')?.textContent??null,desborde:document.documentElement.scrollWidth-innerWidth})");
      console.log(w, pagina, c, dice);
      if (pagina === "terminos") await p.eval("document.getElementById('un-evento')?.scrollIntoView({block:'center'})");
      await sleep(300);
      await foto(`${w}-${pagina}-${c}`);
    }
  }
  cual = "tope";
  await p.send("Page.navigate", { url: `${SITIO}/?lang=es&theme=dark&ficha=clasica#sortear` });
  await p.waitFor("document.readyState==='complete' && !!document.getElementById('btn-freeze')", 40000);
  await sleep(2500);
  await p.eval(`(()=>{const t=document.getElementById('ta');t.value='Ana\\nBeto\\nNora';t.dispatchEvent(new Event('input',{bubbles:true}));t.dispatchEvent(new Event('change',{bubbles:true}));t.blur()})()`);
  await sleep(1500);
  console.log("toque", await p.eval("document.getElementById('btn-freeze').textContent"));
  await p.eval("document.getElementById('btn-freeze').click()");
  await sleep(7000);
  console.log("despues", await p.eval("JSON.stringify({url:location.href,lista:document.getElementById('ta')?.value,modo:document.body.innerText.match(/Prueba|Oficial/g)?.slice(0,4)})"));
  await foto("1366-despues-del-toque");
  cual = "abre";
  await p.send("Page.navigate", { url: `${SITIO}/precios.html?lang=en&theme=light` });
  await sleep(2500);
  await foto("1366-precios-en");
  console.log([...new Set(pedidos)].join("\n"));
} finally { clearTimeout(tope); await nav.close(); await srv.cerrar(); }
