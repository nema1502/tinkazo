// Lo comun a los guiones de lo-que-pasa: una situacion que falla no corta a las demas, y cada mirada escribe lo que se ve.
import { s, dormir, sinClave } from "./base.mjs";
export const P = "";
export const resultados = [];
export async function sit(nombre, fn, seg = 420) {
  console.log(`\n##### ${s()} SITUACION: ${nombre}`);
  let t;
  try {
    await Promise.race([fn(), new Promise((_, no) => { t = setTimeout(() => no(new Error(`paso de ${seg} s`)), seg * 1000); })]);
    resultados.push(`termino: ${nombre}`);
  } catch (e) { resultados.push(`CORTADA: ${nombre}: ${e.message}`); console.log(s(), "CORTADA", e.message); }
  clearTimeout(t);
}
/** Foto mas lo que se lee, lo que se toca, y lo que esta abierto. */
export async function mira(p, foto, que = "") {
  await p.foto(P + foto).catch((e) => console.log("sin foto", e.message));
  const t = await p.texto().catch((e) => ["(sin texto) " + e.message]), b = await p.botones().catch(() => []);
  const est = await p.valor(`JSON.stringify({ sellada: document.body.hasAttribute('data-mundo-despues'), show: document.getElementById('stadium')?.style.display === 'block', escena: !!document.querySelector('.sg'), lista: !!document.querySelector('.sg.sg-lista'), dialogo: [...document.querySelectorAll('dialog[open]')].map(e => e.getAttribute('aria-label') || e.className).join(','), sigue: document.getElementById('mundo-sigue')?.checkVisibility() ? document.getElementById('mundo-sigue').textContent.trim() : '', aviso: document.getElementById('sig-aviso')?.textContent ?? '', gente: (document.getElementById('ta')?.value ?? '').split('\\n').filter(Boolean).length, ruta: location.pathname + location.search })`).catch(() => "?");
  console.log(`--- ${s()} [${p.nombre}] ${foto} ${que}\n  estado: ${sinClave(est)}\n  se lee: ${sinClave(t.slice(0, 160).join(" / "))}\n  se toca: ${sinClave(b.map((x) => x.replace(/ \[[-\d, x]+\]/, "")).filter((x) => !/^(Tinkazo|Prueba Se borra|Mostrar en la|Sonido|Tu cuenta:|Entrar con|Editar todo|Mostrar la lista|Un nombre$|Sumar$|Pegar|Con QR|Luma|Jugar varias|Turnos|Amigo secreto|Juego anterior|Juego siguiente)/.test(x)).slice(0, 60).join(" ; "))}`);
}
/** Los avisos que aparecen y se van: se guardan solos con su hora. */
export const vigilar = (p) => p.p.send("Page.addScriptToEvaluateOnNewDocument", { source: `(() => { globalThis.__av = []; const ya = new Set(); setInterval(() => { for (const e of document.querySelectorAll('[role=status],[role=alert],[aria-live],.toast,.aviso')) { const t = (e.textContent || '').replace(/\\s+/g, ' ').trim(); const v = e.checkVisibility?.({ opacityProperty: true, visibilityProperty: true }) && e.getBoundingClientRect().width > 4; const k = (e.id || e.className) + '|' + t + v; if (t && !ya.has(k)) { ya.add(k); __av.push(((performance.now()) / 1000).toFixed(1) + (v ? ' VE ' : ' oye ') + '(' + (e.id || e.className) + ') ' + t.slice(0, 160)); } } }, 200); })()` });
export const avisos = async (p) => console.log(`  avisos [${p.nombre}]:`, sinClave((await p.valor("JSON.stringify((globalThis.__av ?? []).splice(0))").catch(() => "?"))));
/** Dos toques seguidos en el mismo lugar, a 120 ms. */
export async function doble(p, que, espera = 1500) {
  const r = await p.tocar(que, { espera: 120 });
  if (!r) { console.log("  doble: no esta", String(que)); return null; }
  await p.en(r.x, r.y);
  await dormir(espera);
  return r;
}
export const nombres = (p) => p.valor("(document.getElementById('ta')?.value ?? '').split('\\n').filter(Boolean).join(', ')");
export const premiosPuestos = (p) => p.valor("[...document.querySelectorAll('[id^=mundo-premio],.mu-premio')].filter(e => e.checkVisibility()).map(e => (e.getAttribute('aria-label') || e.textContent).replace(/\\s+/g,' ').trim()).filter(Boolean).slice(0,20).join(' ; ')");
export function fin(nav) {
  console.log("\n===== RESULTADOS\n" + resultados.join("\n"));
  console.log("roto:", JSON.stringify(nav.roto(), null, 1));
}
