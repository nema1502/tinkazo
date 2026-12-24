// Las fallas que se ven sin sellar, cada una dos veces con carga nueva y otra con el arreglo puesto encima.
import { navegador } from "../base.mjs";
import { S, abrir, avisos, cajas, cambiar, cargar, cuentaDePrueba, foto, hoja, mirar, paso, pegar, poner, premios, s, sleep, tocar } from "./lib.mjs";
const parte = Number(process.argv[2] || 1), b = await navegador(9820 + parte), H = "/?red=prueba#sortear";
const fin = (p) => p.send("Page.close").catch(() => {});
const estado = (p) => p.eval(`(() => { const f = document.getElementById("btn-freeze"); return JSON.stringify({ tecla: f?.innerText, apagada: f?.disabled, freno: f?.dataset.frenoMesa || "", ventana: [...document.querySelectorAll("dialog[open]")].map((d) => d.id + (d.checkVisibility() ? " se ve" : " no se ve") + (d.matches(":modal") ? " modal" : " suelta")) }); })()`);
try {
  if (parte === 1) {
    const ES = ["Polera", "Stickers", "Taza", "Termo", "Gorra", "Buzo", "Bolsa de tela", "Libreta", "Lapicera", "Medias"];
    for (const [v, aparato, idioma] of [[1, "suyo", "es"], [2, "compu", "es"], [3, "suyo", "en"]]) await paso("catálogo", async () => {
      const p = await abrir(b, H, { aparato, idioma, espera: 5000 }); await cargar(p, 16);
      await tocar(p, "#mundo-premio-mas", { espera: 1500 });
      const lista = v < 3 ? ES : ["T-shirt", "Stickers", "Mug", "Water bottle", "Cap", "Hoodie", "Tote bag", "Notebook", "Pen", "Socks"];
      for (const x of lista) { const t = await tocar(p, new RegExp("^\\|?\\s*(" + x + "\\|)?\\s*" + x + "\\s*$"), { espera: 800 }); console.log(v, aparato, idioma, x, t ? "tocado" : "NO ESTÁ", await p.eval("document.querySelector('dialog[open] .mu-num')?.textContent"), await avisos(p)); if (x === lista[7]) await foto(p, `${S}1-catalogo-${v}-ocho`); }
      console.log("   renglones:", await p.eval("JSON.stringify([...document.querySelectorAll('#mundo-premios-orden li')].map((l) => l.querySelector('.mu-asa b').textContent + ' ' + l.querySelector('input').value))"));
      await foto(p, `${S}1-catalogo-${v}-diez`); await tocar(p, "dialog[open] .mu-tecla", { espera: 1500 }); console.log("   afuera", await avisos(p), await estado(p));
      await tocar(p, "#btn-freeze", { espera: 2000 }); console.log("   tocando Sortear", await estado(p)); await foto(p, `${S}1-catalogo-${v}-sortear`); await fin(p);
    });
    // Escritos por una persona: cuántos entran.
    for (const [n, l] of [["comunes", ["Termo", "Mochila", "Parlante", "Taza", "Libro", "Gorra", "Entrada doble", "Cena para dos"]], ["largos", ["Entrada doble al concierto", "Cena para dos personas", "Curso de fotografia en linea", "Canasta de productos"]]]) await paso(n, async () => {
      const p = await abrir(b, H, { aparato: "suyo", espera: 5000 }); await cargar(p, 16); await tocar(p, "#mundo-premio-mas", { espera: 1300 });
      for (const x of l) { await tocar(p, "#mundo-premio-nombre", { espera: 250 }); await p.send("Input.insertText", { text: x }); await sleep(200); for (const type of ["keyDown", "keyUp"]) await p.send("Input.dispatchKeyEvent", { type, key: "Enter", code: "Enter", windowsVirtualKeyCode: 13, ...(type === "keyDown" ? { text: "\r" } : {}) }); await sleep(700); console.log(n, x, await avisos(p)); }
      await p.eval("document.querySelector('dialog[open] .mu-v-cuerpo').scrollTop = 0; true"); await sleep(300); await foto(p, `${S}11-nombres-${n}-ventana`);
      console.log("   se leen:", await p.eval("JSON.stringify([...document.querySelectorAll('#mundo-premios-orden input')].map((e) => [e.value, e.clientWidth, e.scrollWidth]))"));
      await tocar(p, "dialog[open] .mu-tecla", { espera: 1500 }); await foto(p, `${S}11-nombres-${n}-repisa`);
      await hoja(p, `@media (max-width: 699px) { .mu-tarjeta { grid-template-columns: 44px 58px minmax(0, 1fr) !important; row-gap: 0 !important; } .mu-tarjeta > :is(.mu-asa, .mu-cosa) { grid-row: 1 / span 2 !important; } .mu-cont { grid-column: 3 !important; padding-bottom: 3px; } } .mu-repisa:not(.mu-salieron) .mu-n { -webkit-line-clamp: 3 !important; }`);
      await sleep(600); await foto(p, `${S}11-nombres-${n}-repisa-arreglo`); await tocar(p, ".mu-repisa button", { espera: 1300 }); await p.eval("document.querySelector('dialog[open] .mu-v-cuerpo').scrollTop = 0; true"); await sleep(300);
      console.log("   con arreglo:", await p.eval("JSON.stringify([...document.querySelectorAll('#mundo-premios-orden input')].map((e) => [e.value, e.clientWidth, e.scrollWidth]))")); await foto(p, `${S}11-nombres-${n}-ventana-arreglo`); await fin(p);
    });
  }
  if (parte === 2) {
    const que = { nota: ".vp-nota", corto: ".vp-nom button", mandar: ".vp-tecla", cerrar: ".vp-x", evento: ".vp-evento", qr: ".vp-qr img", titulo: ".vp h2", cuantos: ".vp-cuantos b", premios: ".vp-premios li" };
    for (const v of [1, 2]) for (const aparato of ["chico-130", "a375-130", "iphone-130", "acostado-130", ...(v === 1 ? ["chico", "minimo", "suyo-130"] : [])]) await paso("en su celular " + aparato, async () => {
      const p = await abrir(b, H, { aparato, idioma: v === 1 ? "es" : "en", espera: 5000 }); await pegar(p, 60); await premios(p, ["Termo", "Mochila"]); await tocar(p, "dialog[open] .mu-tecla", { espera: 1000 });
      await tocar(p, "#mundo-cuantas", { espera: 1500 }); if (!(await tocar(p, /Que lo vean|Watch it on|on their phone|phones/i, { espera: 6000 }))) console.log("   NO ESTÁ el botón");
      await mirar(p, `4-celular-${v}-${aparato}`, que); console.log("   se baja:", await p.eval("(() => { const v = document.querySelector('.vp'); return v ? getComputedStyle(v).overflowY + ' ' + v.scrollHeight + ' de ' + v.clientHeight : 'no hay'; })()"));
      if (v === 1) { console.log("   cambio", await cambiar(p, ".vp-mandos", "/max-width: 260px|width <= 260px/", "(max-aspect-ratio: 1/1) and (max-width: 300px)"), "|", await cambiar(p, ".vp-premios", "/min-width: 261px|width >= 261px/", "(max-aspect-ratio: 1/1) and (max-height: 700px) and (min-width: 301px)")); await hoja(p, ""); await sleep(1200); await mirar(p, `4-celular-arreglo-${aparato}`, que); await p.eval("document.querySelector('.vp').scrollTo({ top: 9999, behavior: 'instant' }); true"); await sleep(400); await foto(p, `${S}4-celular-arreglo-${aparato}-abajo`); }
      await fin(p);
    });
  }
  if (parte === 3) {
    const que = { modos: "#modo-botones", amigo: "#btn-amigo", prueba: "#mesa-ficha-modo", pantalla: ".mu-pantalla", detalles: ".mu-detalles", cuenta: "#wallet-box", marca: ".wordmark", texto: ".wm-text", borra: "#mesa-ficha-modo small" };
    const arreglo = (p) => hoja(p, `@media (min-width: 1100px) and (max-width: 1439px), (min-width: 700px) and (max-width: 899px) { body[data-mundo-vivo] header :is(.mu-pantalla, .mu-detalles) { gap: 0; padding: 0; } body[data-mundo-vivo] header :is(.mu-pantalla, .mu-detalles) span { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); } }`);
    for (const v of [1, 2]) for (const aparato of ["c1108", "c1152", "ipad1180", "c1229", "c1280"]) await paso("cabecera " + aparato, async () => {
      const p = await abrir(b, H, { aparato, espera: 4500, tema: v === 1 ? "dark" : "light" }); await pegar(p, 12);
      await mirar(p, `5-cabecera-${v}-${aparato}-premios`, que); await tocar(p, "#btn-amigo", { espera: 1500 }); await mirar(p, `5-cabecera-${v}-${aparato}-amigo`, que);
      await arreglo(p); await sleep(500); console.log("   con arreglo", await cajas(p, que)); if (v === 1) await foto(p, `${S}5-cabecera-arreglo-${aparato}`); await fin(p);
    });
    for (const v of [1, 2]) await paso("con cuenta", async () => {
      const p = await abrir(b, H, { aparato: "tableta768", espera: 5000, tema: v === 1 ? "light" : "dark" }); await pegar(p, 12); await mirar(p, `6-sin-cuenta-${v}`, que);
      if (!(await cuentaDePrueba(p))) return; await mirar(p, `6-con-cuenta-${v}`, que);
      for (const a of ["tableta", "c1024", "c1108", "ipad1180"]) { await poner(p, a); await mirar(p, `6-con-cuenta-${v}-${a}`, que); }
      await poner(p, "tableta768"); await arreglo(p); await sleep(500); await mirar(p, `6-con-cuenta-${v}-arreglo`, que); await poner(p, "ipad1180"); await mirar(p, `6-con-cuenta-${v}-arreglo-ipad1180`, que); await fin(p);
    });
  }
  if (parte === 4) {
    const que = { tecla: "#mundo-traer, #btn-freeze", cuantas: "#mundo-cuantas", titulo: ".mu-letras", cabecera: "body > header", modos: "#modo-botones" };
    const alto = (p) => p.eval("(() => { const h = document.querySelector('.mu-hoja'); return h.scrollHeight + ' de ' + h.clientHeight + ' en ' + Math.round(h.scrollTop); })()");
    for (const v of [1, 2]) for (const aparato of ["chico-130", "acostado-130", "c985", "suyo-130", ...(v === 1 ? ["chico", "minimo", "acostado"] : [])]) await paso("no entra " + aparato, async () => {
      const p = await abrir(b, H, { aparato, espera: 5000 }); console.log(aparato, "vacía", await alto(p), await cajas(p, que));
      await pegar(p, 60); await premios(p, ["Termo", "Mochila", "Taza"]); await tocar(p, "dialog[open] .mu-tecla", { espera: 1200 }); await p.eval("document.querySelector('.mu-hoja').scrollTop = 0; true"); await sleep(300);
      console.log(aparato, "llena", await alto(p)); await mirar(p, `7-${v}-${aparato}-arriba`, que);
      await p.eval("document.querySelector('.mu-hoja').scrollTo({ top: 9999, behavior: 'instant' }); true"); await sleep(400); await mirar(p, `7-${v}-${aparato}-abajo`, que);
      if (v === 1) { await hoja(p, `body[data-mundo-vivo] main #sec-participants .mu-hoja > :is(.mu-tecla, .mu-cuantas, #momento-mesa#momento-mesa) { position: sticky !important; bottom: 0; z-index: 3; } @media (max-height: 600px) { .mu-abajo { display: none !important; } }`); await sleep(500); console.log("   arreglo", await alto(p)); await foto(p, `${S}7-arreglo-${aparato}-abajo`); await p.eval("document.querySelector('.mu-hoja').scrollTop = 0; true"); await sleep(300); await mirar(p, `7-arreglo-${aparato}-arriba`, que); }
      await fin(p);
    });
  }
  if (parte === 5) {
    for (const v of [1, 2]) for (const [n, sel] of [["luma", "#mundo-archivo"], ["qr", "#mundo-con-qr"]]) for (const como of ["como está", ...(v === 1 ? ["cerrando antes"] : [])]) await paso("girar", async () => {
      const k = `8-${n}-${v}${como === "como está" ? "" : "-arreglo"}`, p = await abrir(b, H, { aparato: "tableta-acostada", espera: 5000 });
      if (como !== "como está") await p.eval(`addEventListener("resize", () => { for (const d of document.querySelectorAll("#momento-lista dialog[open]")) d.close(); }, true); true`);
      await tocar(p, sel, { espera: 1500 }); console.log(k, "acostada", await estado(p)); await foto(p, `${S}${k}-a`);
      await poner(p, "tableta"); console.log("   parada", await estado(p)); await foto(p, `${S}${k}-b`);
      await poner(p, "tableta-acostada"); console.log("   acostada otra vez", await estado(p)); await foto(p, `${S}${k}-c`);
      console.log("   tocando la X:", JSON.stringify(await tocar(p, "dialog[open] .ghost[id$=cerrar], dialog[open] .momento-menu-cab button", { espera: 900 })), await estado(p));
      console.log("   se vuelve a abrir:", JSON.stringify(await tocar(p, sel, { espera: 1500 })), await estado(p)); await foto(p, `${S}${k}-d`); await fin(p);
    });
    // Al revés: con la tableta parada se abre desde Tu gente y se acuesta.
    await paso("de parada a acostada", async () => { const p = await abrir(b, H, { aparato: "tableta", espera: 5000 }); await tocar(p, "#mundo-traer", { espera: 1300 }); await tocar(p, "#mundo-con-qr", { espera: 1300 }); console.log("parada", await estado(p)); await poner(p, "tableta-acostada"); console.log("acostada", await estado(p)); await foto(p, `${S}8-desde-parada`); await fin(p); });
    const que = { titulo: "#mundo-gente h2", numero: "#mundo-gente .mu-v-cab .mu-num", lapiz: "#mundo-gente .mu-g-cab .mu-chip", cerrar: "#mundo-gente .mu-cerrar" };
    for (const v of [1, 2]) for (const [aparato, idioma, n] of [["chico-130", "es", 12], ["chico-130", "es", 300], ["suyo-130", "es", 300], ["minimo", "en", 300], ["minimo", "es", 300], ["chico", "en", 1200]]) await paso("contador", async () => {
      const k = `10-${v}-${aparato}-${idioma}-${n}`, p = await abrir(b, H, { aparato, idioma, espera: 4500 }); await pegar(p, n); await tocar(p, "#mundo-cuantas", { espera: 1500 }); await mirar(p, k, que);
      if (v === 1) { await hoja(p, `@media (max-width: 359px) { .mu-ventana .mu-g-cab { position: static; justify-content: flex-end; min-height: 0; } #mundo-gente .mu-v-cab > .mu-num { margin-right: 0; } }`); await sleep(500); await mirar(p, k + "-arreglo", que); } await fin(p);
    });
  }
} finally { await b.close(); }
console.log("listo", s());
