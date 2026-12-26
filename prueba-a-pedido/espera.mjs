// La espera con la lista sellada, sin lo que se suma al sellar y con eso, también al recargar. Mide si se ven los premios y si queda un hueco.
import { GENTE, arrancar, dormir, s } from "./base.mjs";
const nav = await arrancar();
let mal = 0;
const COMO = `(() => { const v = (q) => { const e = document.querySelector(q); return !!e && e.checkVisibility(); }, g = document.querySelector(".mu-publico"), r = document.getElementById("mundo-repisa"), t = document.getElementById("mundo-sigue"); return JSON.stringify({ lugar: document.body.hasAttribute("data-mundo-vivo"), sellada: document.body.hasAttribute("data-mundo-despues"), premios: r?.checkVisibility() ? [...r.querySelectorAll(".mu-n")].map((n) => n.textContent) : null, quietos: r?.hasAttribute("inert"), fila: v("#mundo-salieron"), micro: v(".mu-micro"), hueco: g ? getComputedStyle(g).paddingTop : null, tecla: t?.checkVisibility() ? Math.round(t.getBoundingClientRect().top) : null, nota: document.querySelector(".mu-nota")?.textContent }); })()`;
for (const [aparato, sin, n] of [["compu", true, 3], ["suyo", true, 3], ["minimo", true, 2], ["compu", false, 3], ["suyo", false, 3]]) {
  const pie = `v4-${aparato}-${sin ? "sin" : "con"}`;
  try {
    const x = await nav.persona(pie, { aparato });
    if (sin) x.cortar = /assets\/al-sellar-[^/]*\.js/;
    await x.herramienta();
    await x.entrar();
    await x.cargar(GENTE.slice(0, 16));
    await x.premios(["Termo", "Polera", "Bici"].slice(0, n));
    await x.valor("document.getElementById('btn-freeze').click()");
    await x.esperar("que quede sellada", "document.getElementById('mundo-sigue')?.checkVisibility()", 90);
    await dormir(1500);
    const mirar = async (que) => { const c = JSON.parse(await x.valor(COMO)); console.log(s(), pie, que, JSON.stringify(c)); await x.foto(`${pie}-${que}`); if (sin ? !(c.lugar && c.sellada && c.premios?.length === n && c.quietos && !c.fila && !c.micro && c.hueco === "0px" && c.tecla !== null) : !(c.premios === null && c.fila && c.micro && c.hueco !== "0px")) { mal = 1; console.log("MAL", pie, que); } };
    await mirar("sellada");
    const desde = Date.now();
    await x.p.send("Page.reload", {}, 40_000);
    await dormir(300);
    await x.esperar("el lugar de vuelta", "document.body?.hasAttribute('data-mundo-despues') && document.getElementById('mundo-sigue')?.checkVisibility()", 60);
    console.log(s(), pie, "volvió en", Date.now() - desde, "ms");
    await dormir(1500);
    await mirar("recargada");
    if (sin && aparato !== "minimo") {
      await x.verElJuego(240);
      await x.esperar("quien ganó", "document.querySelector('.sg.sg-lista .pantalla-nombre')", 260);
      await dormir(2500);
      await x.valor("document.querySelector('.sg-x')?.click()");
      await dormir(2000);
      console.log(s(), pie, "entre premios", await x.valor(COMO));
      await x.foto(`${pie}-entre`);
    }
    await x.cerrar();
  } catch (e) { mal = 1; console.log(s(), "MAL", pie, e.message); }
}
console.log("roto:", JSON.stringify(nav.roto(), null, 1).slice(0, 2500));
await nav.cerrar();
process.exit(mal);
