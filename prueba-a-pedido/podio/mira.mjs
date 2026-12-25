// Quien gano, en grande: el podio con premios distintos y la letra con 7 y 10, en 1920 y en 1366, con el enlace corto que tarda.
// Los enlaces cortos son de mentira: los contesta esta misma maquina. node .tmp-agente/podio/mira.mjs <3d|2d>
import { appendFileSync, mkdirSync } from "node:fs";
import jsQR from "jsqr";
import { arrancar, dormir, s, sinClave } from "../base.mjs";
const en2d = process.argv[2] === "2d", marca = en2d ? "2d" : "3d";
mkdirSync(".tmp-agente/salida", { recursive: true });
const digo = (...x) => { const r = `${s()} ${x.join(" ")}`; console.log(r); appendFileSync(`.tmp-agente/salida/mira-${marca}.txt`, r + "\n"); };
const GENTE = ["Mariel Valdivia", "Yalile Valdivia", "Karen Rojas", "Ana Quispe", "Beto Rojas", "Carla Rojas", "Carla Rojas", "Dani Flores", "Fito Mamani", "Gabi Soria", "Hugo Vaca", "Marta Arce", "Oscar Peña", "Luis Tapia"];
const DISTINTOS = ["Una bici", "Unos audífonos", "Un termo", "Una polera", "Un libro", "Una gorra", "Una taza", "Un paraguas", "Un parlante", "Una mochila"];
const TODOS = [
  { n: "tres", premios: DISTINTOS.slice(0, 3), juntos: true },
  { n: "siete-iguales", premios: Array(7).fill("Bicicleta con casco") },
  { n: "diez-distintos", premios: DISTINTOS, juntos: true },
  { n: "diez-largo", premios: Array(10).fill("Bicicleta de montaña rodado 29 con casco y candado incluidos") },
];
const casos = en2d ? [TODOS[0], TODOS[1], TODOS[2]] : TODOS;
let id = 0;
const nav = await arrancar({ extra: en2d ? ["--disable-3d-apis"] : [], responder: { "https://c.tinkazo.app/v1": { codigo: 201, tipo: "application/json", get cuerpo() { return JSON.stringify({ id: `abcdefg${id++ % 10}`, borrar: "x" }); } } } });
const letras = (x) => x.valor("(() => { const t = document.querySelector('.sg .sg-tabla'), v = [...document.querySelectorAll('.sg .sg-tabla > li')].map((li) => { const b = li.querySelector('.pantalla-nombre'), q = b.getBoundingClientRect(), p = li.querySelector('.sg-premio'); return `${b.textContent} (${p?.textContent.slice(0, 18) ?? ''}) letra ${Math.round(parseFloat(getComputedStyle(b).fontSize) * 10) / 10}, premio ${p ? Math.round(parseFloat(getComputedStyle(p).fontSize) * 10) / 10 : 0}, x ${Math.round(q.left + q.width / 2)}, y ${Math.round(q.top)} a ${Math.round(q.bottom)}`; }); return { clases: document.querySelector('.sg').className + ' | ' + t.className, barra: t.scrollHeight > t.clientHeight + 1, afuera: [...t.children].filter((li) => { const q = li.getBoundingClientRect(); return q.bottom > innerHeight || q.top < 0 || q.right > innerWidth || q.left < 0; }).length, v }; })()");
async function elQr(x) {
  const i = await x.valor("(async () => { const q = document.querySelector('.sg .sg-qr'); const c = q?.querySelector('img'); if (!c || q.hidden || !c.src) return null; const b = await createImageBitmap(c), l = document.createElement('canvas'); l.width = b.width + 80; l.height = b.height + 80; const k = l.getContext('2d'); k.fillStyle = '#fff'; k.fillRect(0, 0, l.width, l.height); k.drawImage(b, 40, 40); const d = k.getImageData(0, 0, l.width, l.height); let t = ''; for (let n = 0; n < d.data.length; n += 4) t += d.data[n] > 127 ? '1' : '0'; return { w: l.width, t, lado: Math.round(c.getBoundingClientRect().width) }; })()", 30);
  if (!i) return "no hay QR";
  const datos = new Uint8ClampedArray(i.t.length * 4);
  for (let n = 0; n < i.t.length; n++) { const v = i.t[n] === "1" ? 255 : 0; datos.set([v, v, v, 255], n * 4); }
  const r = jsQR(datos, i.w, i.t.length / i.w);
  return r ? `${i.lado} px, ${17 + 4 * r.version} cuadraditos por lado, ${(i.lado / (17 + 4 * r.version)).toFixed(1)} px cada uno, lleva a ${sinClave(r.data).slice(0, 40)}` : `${i.lado} px, el lector no lo leyó`;
}
const medida = async (x, w, h) => { await x.p.send("Emulation.setDeviceMetricsOverride", { width: w, height: h, deviceScaleFactor: 1, mobile: false, screenWidth: w, screenHeight: h }); await dormir(3500); };
const contar = async (x, c, donde) => { const l = await letras(x); digo(`${c.n} ${donde}: ${l.clases}. barra ${l.barra}, afuera ${l.afuera}\n   ${l.v.join("\n   ")}`); };
let mal = 0;
for (const c of casos) {
  try {
    const x = await nav.persona(c.n, { aparato: "fhd" });
    await x.herramienta(); await x.entrar(); await x.cargar(GENTE); await x.premios(c.premios);
    if (c.juntos) await x.toca(/Todos en un juego/, { espera: 1200 });
    await x.foto(`${marca}-${c.n}-0-lista`);
    await x.sortear();
    await x.verElJuego(200);
    const tarjeta = await x.valor("document.querySelector('.game-card')?.innerText.replace(/\\s+/g, ' ') ?? 'sin tarjeta'"); digo(`${c.n}, la tarjeta: ${tarjeta}`);
    await x.foto(`${marca}-${c.n}-1-tarjeta`);
    await x.bloquear(["*c.tinkazo.app*"]);
    await x.esperar("quiénes ganaron", "document.querySelector('.sg.sg-lista .pantalla-nombre')", 400);
    await dormir(8000);
    digo(`${c.n}, QR sin enlaces cortos: ${await elQr(x)}`);
    await x.foto(`${marca}-${c.n}-2-resultado-1920`, 92); await contar(x, c, "en 1920");
    if (c.n === "tres" && !en2d) { await x.toca(".sg-qr", { espera: 2500 }); await x.foto(`${marca}-${c.n}-3-qr-grande-antes`); }
    await x.bloquear([]);
    const t0 = Date.now(), cambio = await x.llega("(() => { const q = document.querySelector('.sg .sg-qr img'); globalThis.__antes ??= q.src; return q.src !== globalThis.__antes; })()", 45);
    digo(`${c.n}, el QR ${cambio ? "cambió" : "NO cambió"} ${((Date.now() - t0) / 1000).toFixed(0)} s después de volver los enlaces: ${await elQr(x)}`);
    if (c.n === "tres" && !en2d) { await dormir(800); await x.foto(`${marca}-${c.n}-3-qr-grande-despues`); await x.tecla("Escape"); await dormir(1200); }
    await medida(x, 1366, 768); await x.foto(`${marca}-${c.n}-4-resultado-1366`, 92); await contar(x, c, "en 1366"); digo(`${c.n} en 1366, QR: ${await elQr(x)}`);
    if (c.n === "tres" || c.n === "diez-distintos") { await medida(x, 412, 785); await x.foto(`${marca}-${c.n}-5-angosta`, 92); await contar(x, c, "en 412"); }
    await medida(x, 1920, 1080);
    if (c.n === "tres" && !en2d) { await x.toca(/Compartir$/, { espera: 9000 }); await x.foto(`${marca}-${c.n}-6-compartir`, 92); await x.tecla("Escape"); await dormir(1500); }
    await x.valor("document.querySelector('.sg-x')?.click()"); await dormir(2500); await x.foto(`${marca}-${c.n}-7-cerrado`);
    if (await x.tocar(/Ver a todos|En grande$/, { espera: 6000 })) { await x.foto(`${marca}-${c.n}-8-otra-vez-1920`, 92); await contar(x, c, "otra vez en 1920"); await medida(x, 1366, 768); await x.foto(`${marca}-${c.n}-9-otra-vez-1366`, 92); await contar(x, c, "otra vez en 1366"); }
    else digo(`${c.n}: no hay con qué volver a abrir`);
    await x.cerrar();
  } catch (e) { mal = 1; digo(`MAL ${c.n}: ${e.message}`); const x = nav.personas.at(-1); await x?.foto(`${marca}-${c.n}-corte`).catch(() => undefined); await x?.cerrar(); }
}
digo("roto:", JSON.stringify(nav.roto()).slice(0, 3000));
await nav.cerrar();
process.exit(mal);
