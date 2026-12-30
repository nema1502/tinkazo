// El comprobante, el evento y anotarse con el nombre a la vista y el sello. Y los tres ataques.
import { arrancar, dormir, s, conTope } from "./mundo.mjs";
import { EJEMPLO_DE_ANTES } from "../../src/ejemplo.ts";
const LEGITIMO = { v: 2, names: EJEMPLO_DE_ANTES, round: 32769771, sealedAt: 1_791_112_632, prize: "Sorteo de demostración, con la lista de ejemplo", signature: "a578000ca42ffb367a21ff44fdde5e232b163afe064013242da2238110e550fbb90cb58eb747d0db00a2bfea3272f21c", net: "testnet", contract: "CD2SSHBU37BSPCLNB2XMOGRL3CLUAURIJAJSG2CZVFZRDTURSIDARENH", id: "165" };
const frag = (o) => "r" + Buffer.from(JSON.stringify(o), "utf8").toString("base64url");
const nav = await arrancar(), hecho = [];
let mal = 0;
// La dueña, ya verificada y con su nombre a la vista.
const yola = await nav.m.persona("f");
nav.m.sql.exec("SELECT 1");
const pedir = (metodo, ruta, cuerpo) => nav.m.mandar(ruta, { method: metodo, ip: "181.1.1.1", headers: { Origin: nav.m.sitio, "Content-Type": "application/json", Authorization: `Bearer ${yola.sesion}` }, ...(cuerpo ? { body: JSON.stringify(cuerpo) } : {}) });
console.log("abrir", (await pedir("POST", "/v1/identidad/abrir", { nombre: "Yola", apellido: "Mamani", idioma: "es", vuelta: "/", texto: "verificar-2026-12-24" })).texto.slice(0, 200));
const rev = nav.ultima(); rev.conexiones = ["181.1.1.1"]; nav.m.didit.terminar(rev, "Approved");
console.log("vuelta", (await pedir("POST", "/v1/identidad/vuelta", { revision: rev.id })).texto.slice(0, 200));
console.log("mostrar", (await pedir("POST", "/v1/identidad/mostrar", { como: "completo" })).texto.slice(0, 200));
nav.estado.duena = yola.id;
const SOLO = (process.argv[2] ?? "").split(",").filter(Boolean);
const caso = async (id, f) => {
  if (SOLO.length && !SOLO.some((q) => id.startsWith(q))) return;
  try { hecho.push(`BIEN ${id}: ${(await conTope(id, f, 140_000)) ?? ""}`); }
  catch (e) { mal = 1; hecho.push(`MAL ${id}: ${e.message}`); for (const x of nav.personas) await x.foto(`MAL-${id}`).catch(() => undefined); }
  for (const x of nav.personas.splice(0)) await x.cerrar();
  console.log(s(), hecho.at(-1));
};
const VEREDICTO = "document.querySelector('.verdict.ok, .verdict.partial, .verdict.bad')";
// Cuánto se corre lo que ya se veía cuando el cartel llega tarde.
const CORRIDAS = "(() => { window.__c = []; new PerformanceObserver((l) => { for (const e of l.getEntries()) for (const f of e.sources ?? []) window.__c.push((f.node?.className || f.node?.id || f.node?.tagName || '') + ' ' + Math.round(f.previousRect.top) + ' a ' + Math.round(f.currentRect.top)); }).observe({ type: 'layout-shift', buffered: true }); })()";
const comprobante = async (x, p = LEGITIMO) => { await x.ir(`/verificar.html#${frag(p)}`, 2500); await x.esperar("el veredicto", VEREDICTO, 60); await dormir(4500); };
const evento = async (x, p) => { await x.ir(`/evento.html#${frag({ v: 1, kind: "evento", titulo: "Fiesta de fin de año", sorteos: p.map((q) => ({ ...q, ganadores: ["Ana Vargas"] })) })}`, 2500); await x.esperar("el veredicto", VEREDICTO, 60); await dormir(5000); };
const MEDIR = "(() => { const r = (q) => { const e = document.querySelector(q)?.getBoundingClientRect(); return e ? [Math.round(e.top + scrollY), Math.round(e.bottom + scrollY)] : null; }; return JSON.stringify({ alto: innerHeight, veredicto: r('.verdict'), quien: r('.winner-card'), acciones: r('.s-acciones'), mandar: r('.firmado-mandar'), cartel: r('.quien-org'), adentro: !!document.querySelector('.verdict :is(.quien-org, .firmado-mandar)'), dice: document.querySelector('#verdict-detail')?.innerText }); })()";
const cartel = (x) => x.lee(".quien-org"), titulo = (x) => x.lee(".verdict h1");
for (const [aparato, o] of [["iphone", {}], ["compu", {}], ["iphone", { tema: "dark", idioma: "en" }], ["compu", { tema: "dark", idioma: "en" }], ["suyo", { letra: 200 }], ["minimo", {}], ["chico", {}], ["barras", {}], ["compu-chica", {}]]) {
  const que = `${aparato}-${o.tema ?? "light"}-${o.idioma ?? "es"}${o.letra ? "-200" : ""}`;
  await caso(`comprobante-${que}`, async () => {
    const x = await nav.persona("ella", { aparato, ...o });
    await comprobante(x);
    await x.foto(`comprobante-${que}`);
    const t = await titulo(x), c = await cartel(x);
    if (!/Firmado con Tinkazo|Signed with Tinkazo/.test(t) || !/Yola Mamani/.test(c)) throw new Error(`dice ${t} / ${c}`);
    const m = JSON.parse(await x.valor(MEDIR));
    console.log("MEDIDAS", que, JSON.stringify(m));
    if (m.adentro) throw new Error("algo entró en el veredicto");
    if (["chico", "barras"].includes(aparato) && !(m.quien?.[1] <= m.alto)) throw new Error("quien ganó no entra sin bajar: " + JSON.stringify(m));
    await x.valor("document.querySelector('.s-acciones')?.scrollIntoView({ block: 'start', behavior: 'instant' })"); await dormir(700); await x.foto(`acciones-${que}`); await x.valor("scrollTo(0, 0)");
    if (!o.letra && ["iphone", "compu"].includes(aparato)) {
      await x.toca(/Mandar el sello|Send the seal/, { espera: 1000 });
      await x.llega("document.querySelector('dialog[open] img')?.naturalWidth > 0", 60); await dormir(1500);
      await x.foto(`mandar-${que}`);
      const caja = await x.valor(`(async () => { const i = [...document.querySelectorAll("dialog[open] img")].find((e) => e.naturalWidth >= 1000); if (!i) return null; const c = document.createElement("canvas"); c.width = i.naturalWidth; c.height = i.naturalHeight; c.getContext("2d").drawImage(i, 0, 0); return c.toDataURL("image/jpeg", .85).split(",")[1]; })()`, 30);
      if (caja) (await import("node:fs")).writeFileSync(new URL(`./fotos/la-imagen-${que}.jpg`, import.meta.url), Buffer.from(caja, "base64"));
    }
    return `${t} / ${c} / ${JSON.stringify(await x.encimado())}`;
  });
}
await caso("comprobante-lector-y-teclado", async () => {
  const x = await nav.persona("ella", { aparato: "compu" });
  await comprobante(x);
  const oye = (await x.oido()).filter((l) => /Firmado|Quién lo|verificada|Desde el|Mandar el sello|lista se cerró/.test(l));
  await x.valor("document.querySelector('.firmado-mandar').focus()"); await x.tecla("Enter"); const abre = await x.llega("document.querySelector('dialog[open]')", 10); await x.tecla("Escape"); await dormir(600);
  return `${oye.join(" | ")} // con Enter abre: ${abre}, al cerrar el foco vuelve a: ${await x.valor("document.activeElement?.className ?? ''")}`;
});
for (const aparato of ["iphone", "chico", "compu"]) {
  await caso(`evento-${aparato}`, async () => { const x = await nav.persona("ella", { aparato }); await evento(x, [LEGITIMO]); await x.foto(`evento-${aparato}`); await x.valor("document.querySelector('.quien-org')?.scrollIntoView({ block: 'center', behavior: 'instant' })"); await dormir(700); await x.foto(`evento-lista-${aparato}`); if (await x.valor("!!document.querySelector('.verdict .quien-org')")) throw new Error("en el veredicto"); if (!/Yola Mamani/.test(await cartel(x))) throw new Error("sin nombre"); return `${await titulo(x)} / ${await cartel(x)}`; });
  await caso(`anotarse-${aparato}`, async () => {
    const x = await nav.persona("ella", { aparato, antes: `(() => { const pedir = window.fetch; window.fetch = async (u, o) => /\\/v1\\/sala\\/Ab12Cd34\\/campana$/.test(String(u)) ? new Response(JSON.stringify({ texto: JSON.stringify({ evento: "feria-2026", red: "mainnet", organizadora: "GBZXN7PIRZGNMHGA7MUUUF4GWPY5AYPV6LY4UV2GL6VJGIQRXFDNMADI" }) })) : pedir(u, o); })()` });
    await x.ir(`/participar.html?demo=campana&red=oficial&c=feria-2026&s=Ab12Cd34#${"k".repeat(22)}`, 9000);
    await x.foto(`anotarse-${aparato}`);
    console.log("pedidos", JSON.stringify(nav.estado.pedidos.slice(-6)), x.errores, await x.valor("location.href + ' ' + !!document.querySelector('#cmp-saber:not([hidden]) .cmp-izq') + ' ' + document.querySelector('.cmp')?.childElementCount + performance.getEntriesByType('resource').map((r) => r.name.split('/').pop()).filter((n) => /anotarse|cara|quien|cartel|campana/.test(n))"));
    const c = await cartel(x); if (!/Quién organiza.*Yola Mamani/.test(c)) throw new Error(`dice ${c}`);
    const v = await x.valor("JSON.stringify(['.cmp-contador', '.cmp-cierre', '.cmp-accion button', '.quien-org'].map((q) => { const r = document.querySelector((q === '.quien-org' ? '' : '#cmp-saber ') + q)?.getBoundingClientRect(); return q + ' ' + (r ? Math.round(r.top) + ' a ' + Math.round(r.bottom) : null); }))"); await x.valor("document.querySelector('.quien-org').scrollIntoView({ block: 'center', behavior: 'instant' })"); await dormir(600); await x.foto(`anotarse-cartel-${aparato}`);
    return `${c} // ${v} de ${x.h} // ${JSON.stringify(await x.encimado())} // el botón: ${await x.valor("(() => { const r = [...document.querySelectorAll('.cmp-accion button')].at(-1)?.getBoundingClientRect(); return r && Math.round(r.bottom) + ' de ' + innerHeight; })()")}`;
  });
}
// El nombre llega tarde: qué se corre de lo que ya se veía.
for (const [aparato, donde] of [["chico", "comprobante"], ["compu", "comprobante"], ["fhd", "comprobante"], ["chico", "anotarse"], ["grande", "anotarse"], ["compu", "anotarse"], ["chico", "evento"]]) await caso(`tarde-${donde}-${aparato}`, async () => {
  const x = await nav.persona("ella", { aparato, antes: `(() => { const pedir = window.fetch; window.fetch = async (u, o) => { u = String(u); if (/\\/v1\\/sala\\/Ab12Cd34\\/campana$/.test(u)) return new Response(JSON.stringify({ texto: JSON.stringify({ evento: "feria-2026", red: "mainnet", organizadora: "GBZXN7PIRZGNMHGA7MUUUF4GWPY5AYPV6LY4UV2GL6VJGIQRXFDNMADI" }) })); if (/identidad\\/de/.test(u)) await new Promise((r) => { window.__soltar = r; }); return pedir(u, { ...o, signal: undefined }); }; })()` });
  if (donde === "comprobante") await comprobante(x); else if (donde === "evento") { await x.ir(`/evento.html#${frag({ v: 1, kind: "evento", titulo: "Fiesta", sorteos: [{ ...LEGITIMO, ganadores: ["Ana Vargas"] }] })}`, 2500); await x.esperar("el veredicto", VEREDICTO, 60); await dormir(5000); }
  else await x.ir(`/participar.html?demo=campana&red=oficial&c=feria-2026&s=Ab12Cd34#${"k".repeat(22)}`, 9000);
  const LUGARES = "JSON.stringify(['.verdict', '.winner-card', '.s-placa', '#btn-compartir', '.firmado-mandar', '#ev-lista', '#cmp-saber h1', '#cmp-saber .cmp-contador', '#cmp-saber .cmp-accion button'].map((q) => { const r = document.querySelector(q)?.getBoundingClientRect(); return r ? q + ' ' + [r.left, r.top, r.width].map(Math.round) : null; }).filter(Boolean))";
  if (await cartel(x)) throw new Error("ya estaba");
  const antes = await x.valor(LUGARES); await x.valor("window.__soltar?.()"); await x.esperar("el cartel", "document.querySelector('.quien-org')", 20); await dormir(1200);
  const ahora = await x.valor(LUGARES); await x.foto(`tarde-${donde}-${aparato}`);
  if (antes !== ahora) throw new Error(`se corrió: ${antes} // ${ahora}`);
  return antes;
});
// 1. Un comprobante fabricado con el nombre de otra persona: su lista, sus datos, y el número de un sorteo de Yola.
await caso("ataque-fabricado", async () => {
  const x = await nav.persona("quien-ataca", { aparato: "compu" });
  await comprobante(x, { ...LEGITIMO, names: ["Beto Rojas", ...EJEMPLO_DE_ANTES.slice(1)], nombre: "Yola Mamani", organizer: "Yola Mamani", quien: "Yola Mamani", prize: "Un auto" });
  await x.foto("ataque-fabricado"); const todo = await x.valor("document.body.innerText.includes('Yola')");
  if (todo || (await cartel(x)) || /Firmado/.test(await titulo(x))) throw new Error("apareció");
  return `${await titulo(x)}, sin sello ni nombre`;
});
await caso("ataque-otro-contrato", async () => {
  const x = await nav.persona("quien-ataca", { aparato: "compu" });
  await comprobante(x, { ...LEGITIMO, contract: "CDIBBDORQC4KD2XKHEHUVJRMRBX2JUVN3WBGTPFRO632G6BBDJMMJUU3" });
  if ((await cartel(x)) || /Firmado/.test(await titulo(x))) throw new Error("apareció");
  return `${await titulo(x)}, sin sello ni nombre`;
});
// 2. La cuenta que selló es de otra persona, que no se verificó.
await caso("ataque-cuenta-ajena", async () => {
  const beto = await nav.m.persona("e"); nav.m.sql.exec("UPDATE cuentas_llave SET persona = ?", beto.id); nav.m.olvidarNombres();
  const x = await nav.persona("quien-mira", { aparato: "compu" });
  await comprobante(x); const c = await cartel(x), t = await titulo(x);
  nav.m.sql.exec("UPDATE cuentas_llave SET persona = ?", yola.id); nav.m.olvidarNombres();
  if (c) throw new Error(`dice ${c}`);
  return `${t}, y no dice de quién`;
});
// 3. El servicio contesta basura.
for (const [n, basura] of [["html", "<!doctype html><h1>Yola Mamani</h1>"], ["codigo", '{"nombre":"<img src=x onerror=document.title=1>","desde":"2026-12-24"}'], ["largo", JSON.stringify({ nombre: "Yola ".repeat(5000), desde: "2026-12-24" })], ["raro", '{"nombre":["Yola Mamani"],"desde":5}']]) await caso(`ataque-basura-${n}`, async () => {
  nav.estado.basura = basura;
  try { const x = await nav.persona("quien-mira", { aparato: "compu" }); await comprobante(x); if (await cartel(x)) throw new Error("dijo algo"); return `${await titulo(x)}, y no dice de quién`; } finally { nav.estado.basura = null; }
});
console.log("\n" + hecho.join("\n"));
console.log(JSON.stringify(nav.roto(), null, 1).slice(0, 2500));
await nav.cerrar();
process.exit(mal);
