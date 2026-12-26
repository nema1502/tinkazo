import { SITIO, arrancar, dormir, s, sinClave } from "./base.mjs";
const di = (...a) => console.log(s(), ...a);
const nav = await arrancar();
const COMAS = "Ana Quispe, Beto Rojas, Carla Paz, Dani Flores, Eva Luna";
const CHAT = "[26/12/26, 10:15:02] Ana Quispe: Yo quiero\n[26/12/26, 10:15:40] Beto Rojas: Me anoto\n[26/12/26, 10:16:02] Carla Paz: yo también porfa\n[26/12/26, 10:17:11] Dani Flores: Dani Flores\n[26/12/26, 10:18:11] Ana Quispe: gracias!";
const LISTA = "Anotados para el sorteo:\n- Fito Mamani\n- Gabi Soria\n- Hugo Vaca\n- Ana Quispe";
const DESP = "Ana Quispe, Beto Rojas, Carla Paz, Dani Flores\nEva Luna, Fito Mamani, Gabi Soria";
const PAGA = "Quiénes van?\n1) Ana Quispe ✅\n2) Beto Rojas ✅\n3) Carla Paz ❌\n4) Dani Flores ✅\n5) Eva Luna, Fito Mamani";
const MIRA = `(() => { const v = (e) => { const r = e.getBoundingClientRect(); return r.width > 1 && r.height > 1 && e.checkVisibility({ opacityProperty: true, visibilityProperty: true }) && !e.closest('[inert]'); };
 const libre = (e) => { const r = e.getBoundingClientRect(); const a = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return a && (e.contains(a) || a.contains(e)); };
 const c = document.querySelector('.importer'), d = document.getElementById('lista-cuidado'), q = document.querySelector('.part-pregunta:not([hidden])');
 const principales = [...document.querySelectorAll('button, a')].filter((b) => v(b) && libre(b)).filter((b) => { const m = getComputedStyle(b).backgroundColor.match(/\\d+/g); return m && +m[0] > 180 && +m[1] < 110 && +m[2] > 90; }).map((b) => b.innerText.replace(/\\s+/g, ' ') + (b.disabled ? ' (apagado)' : ''));
 return { cuadro: document.getElementById('ta')?.value, ventana: c && { filas: [...c.querySelectorAll('.imp-rows li')].map((l) => (l.querySelector('input')?.checked ? '+' : '-') + l.innerText.replace(/\\n/g, ' ')), pide: c.querySelector('.imp-pide')?.innerText, usar: c.querySelector('.imp-use')?.innerText }, debajo: d && !d.hidden ? d.innerText : null, preguntas: [...document.querySelectorAll('.part-pregunta')].filter(v).map((e) => e.innerText.replace(/\\n/g, ' | ')), tecla: document.getElementById('btn-freeze')?.innerText, principales, campo: document.getElementById('mundo-pegar')?.value }; })()`;
const APARATOS = [["pc", { aparato: "compu" }], ["cel", { aparato: "suyo" }], ["pcEN", { aparato: "compu", idioma: "en", tema: "dark" }], ["celEN", { aparato: "suyo", idioma: "en", tema: "dark" }]];
const CUALES = (process.argv[2] || "pc,cel,pcEN,celEN").split(",");
for (const [n, o] of APARATOS.filter(([n]) => CUALES.includes(n))) {
  const x = await nav.persona(n, o), en = o.idioma === "en", cel = o.aparato === "suyo";
  let paso = 0;
  const mira = async (nombre) => { const f = `${n}-${String(++paso).padStart(2, "0")}-${nombre}`; await x.foto(f); di(`[${f}]`, JSON.stringify(await x.valor(MIRA))); const e = await x.encimado(); if (e.length) di("  encimado", JSON.stringify(e.slice(0, 8))); };
  const abrir = async () => { if (cel && !(await x.valor("!!document.querySelector('.mu-pegar, [data-mu-pegar]') && false"))) { const ya = await x.valor("[...document.querySelectorAll('button')].some((b) => /^\\s*(Pegar|Paste)\\s*$/.test(b.innerText) && b.getBoundingClientRect().height > 1)"); if (!ya) { const r = await x.tocar(en ? /Bring your people|people/i : /Traé a tu gente|Tu gente/, { espera: 1500 }); if (!r) await x.toca("#mundo-traer", { espera: 1500 }); } } };
  const pegar = async (t) => { await x.valor(`navigator.clipboard.writeText(${JSON.stringify(t)}).then(() => 1)`, 30); await abrir(); await x.toca(en ? /^[^|]*\|?\s*Paste\s*$/ : /^[^|]*\|?\s*Pegar\s*$/, { espera: 2500 }); };
  const usar = async () => { if (await x.valor("!!document.querySelector('.importer .imp-use') && document.querySelector('.importer .imp-use').getBoundingClientRect().height > 1")) { await x.toca(".imp-use", { espera: 1800 }); return true; } return false; };
  const listo = async () => { if (cel) { await x.tocar(en ? /^Done$/ : /^Listo$/, { espera: 1200 }); } };
  const vaciar = async () => { await x.poner("#ta", ""); await dormir(800); };
  const paso_ = async (etiqueta, f) => { try { await f(); } catch (e) { di("!!!!", n, etiqueta, sinClave(e.message)); await x.foto(`${n}-error-${etiqueta}`); } };
  try {
    await nav.nav.send("Browser.grantPermissions", { permissions: ["clipboardReadWrite", "clipboardSanitizedWrite"], origin: SITIO, browserContextId: x.contexto });
    await x.herramienta(); await x.entrar(); await x.p.send("Page.bringToFront");
    await mira("vacio");
    await paso_("comas", async () => { await pegar(COMAS); await mira("comas"); if (await usar()) await mira("comas-usada"); if (await x.valor("!!document.getElementById('lista-cuidado-varias')?.getBoundingClientRect().height")) { await x.toca("#lista-cuidado-varias", { espera: 1500 }); await mira("comas-varias"); } });
    await paso_("sumar-chat", async () => { await pegar(CHAT); await mira("chat"); if (await usar()) await mira("chat-usada"); });
    await paso_("sumar-lista", async () => { await pegar(LISTA); await mira("lista"); if (await usar()) await mira("lista-usada"); });
    await paso_("sorteo", async () => { await listo(); await mira("antes-de-sortear"); await x.sortear(); await mira("sellada"); await x.quienGano(); await mira("resultado"); });
    await paso_("desparejos", async () => { await x.herramienta(); await dormir(1500); await mira("vuelvo"); await vaciar(); await pegar(DESP); await mira("desp"); await usar(); await listo(); await mira("desp-cerrada"); await x.toca("#btn-freeze", { espera: 1500 }); await mira("desp-toco-sortear"); });
    await paso_("paga", async () => { await x.herramienta(); await dormir(1500); await vaciar(); await pegar(PAGA); await mira("paga"); await usar(); await mira("paga-usada"); await listo(); await x.toca("#btn-freeze", { espera: 1500 }); await mira("paga-toco-sortear"); });
    di("errores", n, JSON.stringify(x.errores.slice(0, 5)));
  } catch (e) { di("!!!!", n, sinClave(e.message)); }
  await x.cerrar();
}
console.log("ROTO:", JSON.stringify(nav.roto()).slice(0, 2000));
await nav.cerrar(); process.exit(0);
