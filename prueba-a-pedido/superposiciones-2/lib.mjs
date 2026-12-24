// Lo propio de esta segunda mirada: aparatos, la hoja de prueba con el arreglo y tocar como una persona.
import { APARATOS, abrir, encimado, escribir, foto, s, sleep, tecla, tocar } from "../base.mjs";
Object.assign(APARATOS, {
  "chico-130": [277, 492, 2.6, true], "a375-130": [288, 513, 2.6, true], "iphone-130": [300, 511, 3, true], "suyo-130": [317, 604, 3.4, true], "grande-130": [331, 717, 3, true], "acostado-130": [615, 277, 2.6, true],
  a375: [375, 667, 2, true], tableta768: [768, 1024, 2, true], ipad1180: [1180, 820, 2, true], c1024: [1024, 600, 1, false], c1108: [1108, 692, 1.3, false], c1152: [1152, 720, 1.25, false], c1229: [1229, 691, 1.25, false], c985: [985, 492, 1.3, false], c1280: [1280, 720, 1.5, false],
});
export const GENTE = ["Ana Rojas", "Luis Mamani", "Carla Choque", "Pedro Arce", "Rosa Quispe", "Bruno Paz", "Elena Vargas", "Diego Flores", "Lucia Romero", "Marcos Torrico", "Sofia Gutierrez", "Ivan Salazar", "Paola Fernandez", "Hugo Condori", "Nadia Villarroel", "Tomas Ribera"];
export const S = "superposiciones2-";
/** Cambia el aparato sin recargar, como girar o cambiar el agrandado. */
export async function poner(p, aparato) {
  const [w, h, d, toque] = APARATOS[aparato];
  await p.send("Emulation.setDeviceMetricsOverride", { width: w, height: h, deviceScaleFactor: d, mobile: toque, screenWidth: w, screenHeight: h });
  await p.send("Emulation.setTouchEmulationEnabled", { enabled: toque, maxTouchPoints: toque ? 5 : 1 });
  p.toque = toque; await sleep(1800);
}
/** La hoja publicada con una condición cambiada: [parte de la regla, condición de antes (expresión), condición nueva]. */
export const cambiar = (p, trozo, antes, nueva) => p.eval(`(() => { let n = []; for (const h of document.styleSheets) { let r; try { r = h.cssRules; } catch { continue; } for (const m of r) if (m.media && ${antes}.test(m.media.mediaText) && m.cssText.includes(${JSON.stringify(trozo)})) { n.push(m.media.mediaText); m.media.mediaText = ${JSON.stringify(nueva)}; } } return n.join(" || ") || "NO ESTABA"; })()`);
export const hoja = (p, css) => p.eval(`(() => { const e = document.createElement("style"); e.textContent = ${JSON.stringify(css)}; document.head.append(e); dispatchEvent(new Event("resize")); return true; })()`);
/** Las cajas de lo que se nombra, para saber quién pisa a quién con números. */
export const cajas = (p, o) => p.eval(`JSON.stringify(Object.fromEntries(Object.entries(${JSON.stringify(o)}).map(([k, q]) => [k, [...document.querySelectorAll(q)].filter((e) => e.checkVisibility()).slice(0, 4).map((e) => { const r = e.getBoundingClientRect(); return [r.left, r.top, r.right, r.bottom].map(Math.round).join(","); })])))`);
export async function mirar(p, nombre, o) { console.log(s(), nombre, o ? await cajas(p, o) : "", "|", JSON.stringify((await encimado(p)).slice(0, 14))); await foto(p, S + nombre, 78); }
/** La gente, escrita de a una como en la herramienta. En el celular se abre su ventana. */
export async function cargar(p, n) {
  const abierta = await p.eval("!![...document.querySelectorAll('.mu-escribe input')].find((e) => e.checkVisibility())");
  if (!abierta) await tocar(p, "#mundo-traer", { espera: 1300 });
  const r = await tocar(p, ".mu-escribe input", { espera: 400 }); if (!r) console.log("   no hay dónde escribir");
  for (const x of GENTE.slice(0, n)) { await escribir(p, x); await sleep(80); await tecla(p, "Enter"); await sleep(160); }
  await sleep(600);
  await tocar(p, "dialog[open] .mu-tecla, dialog[open] .mu-cerrar", { espera: 900 });
  console.log("   gente:", await p.eval("document.getElementById('ta').value.split('\\n').filter(Boolean).length"));
}
/** Mucha gente de una vez, como quien pega una lista. */
export const pegar = async (p, n) => { await p.eval(`(() => { const ta = document.getElementById("ta"); ta.value = ${JSON.stringify(Array.from({ length: n }, (_, i) => `${GENTE[i % 16]}${i >= 16 ? " " + (i + 1) : ""}`).join("\n"))}; ta.dispatchEvent(new Event("input", { bubbles: true })); return true; })()`); await sleep(1500); };
export async function premios(p, lista) {
  await tocar(p, "#mundo-premio-mas", { espera: 1300 });
  for (const x of lista) { await tocar(p, "#mundo-premio-nombre", { espera: 250 }); await escribir(p, x); await sleep(200); await tecla(p, "Enter"); await sleep(650); }
}
export const avisos = (p) => p.eval(`JSON.stringify([...document.querySelectorAll("p, span, div")].filter((e) => e.checkVisibility() && !e.children.length && /no entra|no alcanza|Acort|Sobra|does not fit|Shorten/i.test(e.textContent)).map((e) => e.textContent.trim()).slice(0, 4))`);
export async function cuentaDePrueba(p) {
  await tocar(p, "#wallet-box .cuenta-chip", { espera: 1500 });
  await tocar(p, ".login-otras[aria-expanded='false']", { espera: 800 });
  const t = await tocar(p, /[Cc]uenta de prueba|Test account/, { espera: 500 });
  const r = await p.waitFor("!document.querySelector('.modal-back') && !!document.querySelector('#wallet-box .hello, #wallet-box .cuenta-chip.dentro')", 120000);
  console.log(s(), "cuenta de prueba", JSON.stringify(t?.t), r.ok ? "adentro" : "NO ENTRÓ"); if (!r.ok) await foto(p, S + "no-entro");
  await sleep(1500); return r.ok;
}
export { APARATOS, abrir, encimado, escribir, foto, s, sleep, tecla, tocar };
export const paso = async (n, f) => { try { await f(); } catch (e) { console.log("!!", n, String(e.stack || e).slice(0, 300)); } };
