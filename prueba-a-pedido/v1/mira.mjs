// El podio con dos filas, la lista apretada quieta, los nombres largos y los botones en un celular bajo. node .tmp-agente/v1/mira.mjs <3d|2d>
import { appendFileSync, mkdirSync } from "node:fs";
import { arrancar, dormir, s } from "../base.mjs";
const en2d = process.argv[2] === "2d", marca = en2d ? "v2d" : "v3d";
mkdirSync(".tmp-agente/salida", { recursive: true });
const digo = (...x) => { const r = `${s()} ${x.join(" ")}`; console.log(r); appendFileSync(`.tmp-agente/salida/${marca}.txt`, r + "\n"); };
const GENTE = ["Mariel Valdivia", "Yalile Valdivia", "Karen Rojas", "Ana Quispe", "Beto Rojas", "Dani Flores", "Fito Mamani", "Gabi Soria", "Hugo Vaca", "Marta Arce", "Oscar Peña", "Luis Tapia", "Nora Gil", "Olga Mita"];
const LARGOS = ["Mariel Valdivia", "Yalile Valdivia", "Karen Rojas", "Rodrigo Gutiérrez", "Rodrigo Gutiérrez", "Maximiliano Paz", "Fernanda Montenegro", "Gabriela Fernández", "Alejandro Villarroel"];
const COSAS = ["Una bici", "Unos audífonos", "Un termo", "Una polera", "Un libro", "Una gorra", "Una taza", "Un paraguas", "Un parlante", "Una mochila"];
const CASOS = en2d
  ? [{ n: "nueve", aparato: "compu", premios: COSAS.slice(0, 9) }, { n: "siete-largos", aparato: "compu", gente: LARGOS, premios: COSAS.slice(0, 7) }, { n: "diez-quieto", aparato: "compu", menos: true, premios: COSAS, medidas: [[1920, 1080], [320, 480], [195, 422]] }]
  : [{ n: "cinco", aparato: "suyo", premios: COSAS.slice(0, 5) }, { n: "ocho", aparato: "suyo", premios: COSAS.slice(0, 8) }, { n: "nueve", aparato: "fhd", premios: COSAS.slice(0, 9) }];
let id = 0;
const nav = await arrancar({ extra: en2d ? ["--disable-3d-apis"] : [], responder: { "https://c.tinkazo.app/v1": { codigo: 201, tipo: "application/json", get cuerpo() { return JSON.stringify({ id: `abcdefg${id++ % 10}`, borrar: "x" }); } } } });
const contar = async (x, donde) => digo(`${donde}: ${await x.valor("(() => { const t = document.querySelector('.sg .sg-tabla'), a = document.querySelector('.sg .sg-abajo'), f = document.querySelector('.sg #again-acciones'); return document.querySelector('.sg').className + ' | ' + t.className + ' | botones ' + getComputedStyle(a).display + ' ' + (f ? getComputedStyle(f).display : '') + ' ' + [...a.querySelectorAll('button, summary')].filter((b) => b.checkVisibility()).map((b) => { const q = b.getBoundingClientRect(); return `${b.textContent.trim().slice(0, 14)} ${Math.round(q.left)},${Math.round(q.top)} ${Math.round(q.width)}x${Math.round(q.height)}`; }).join('; ') + '\\n' + [...t.children].map((li) => { const b = li.querySelector('.pantalla-nombre'), q = b.getBoundingClientRect(), m = li.querySelector('.sg-quien')?.getBoundingClientRect(); return `   ${b.textContent} (${li.querySelector('.sg-premio')?.textContent}) letra ${Math.round(parseFloat(getComputedStyle(b).fontSize) * 10) / 10} x ${Math.round(q.left + q.width / 2)} y ${Math.round(q.top)}, su lugar ${m ? `${Math.round(m.left)},${Math.round(m.top)}` : '-'}, muñeco ${[...li.querySelectorAll('.sg-quien > *')].map((e) => { const r = e.getBoundingClientRect(); return `${Math.round(r.left)},${Math.round(r.top)}`; }).join(' ')}`; }).join('\\n'); })()")}`);
let mal = 0;
for (const c of CASOS) {
  let x;
  try {
    x = await nav.persona(c.n, { aparato: c.aparato, menosMovimiento: !!c.menos });
    await x.herramienta(); await x.entrar(); await x.cargar(c.gente ?? GENTE); await x.premios(c.premios); await dormir(3000);
    await x.foto(`${marca}-${c.n}-antes`, 92);
    const toque = await x.valor("(() => { const b = [...document.querySelectorAll('button, label')].find((e) => /Todos en un juego/.test(e.textContent)); if (!b) return 'no hay'; const q = b.getBoundingClientRect(), a = document.elementFromPoint(q.left + q.width / 2, q.top + q.height / 2); b.click(); return `${Math.round(q.top)} a ${Math.round(q.bottom)} de ${innerHeight}, ${b.contains(a) ? 'libre' : 'tapado por ' + (a?.id || a?.className)}`; })()"); digo(`${c.n}, Todos en un juego: ${toque}`); await dormir(1200);
    await x.sortear(); await x.verElJuego(200);
    await x.esperar("quiénes ganaron", "document.querySelector('.sg.sg-lista .pantalla-nombre')", 400);
    await dormir(9000);
    await x.foto(`${marca}-${c.n}`, 92); await contar(x, c.n);
    for (const [w, h] of c.medidas ?? []) {
      await x.p.send("Emulation.setDeviceMetricsOverride", { width: w, height: h, deviceScaleFactor: w < 700 ? 2 : 1, mobile: false, screenWidth: w, screenHeight: h }); await dormir(3500);
      await x.foto(`${marca}-${c.n}-${w}x${h}`, 92); await contar(x, `${c.n} en ${w}x${h}`);
    }
  } catch (e) { mal = 1; digo(`MAL ${c.n}: ${e.message}`); await x?.foto(`${marca}-${c.n}-corte`).catch(() => undefined); }
  await x?.cerrar();
}
digo("roto:", JSON.stringify(nav.roto()).slice(0, 2000));
await nav.cerrar();
process.exit(mal);
