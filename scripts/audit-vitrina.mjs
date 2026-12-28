#!/usr/bin/env node
/**
 * Auditor de la vitrina de juegos (#626, `src/ui/vitrina/`): el juego en 3D, en vivo, adentro de la carta de elegir.
 *
 * Con cada juego que tiene su largada comprueba, en Chrome y con la placa de video:
 *
 * 1. aparece encima de su imagen, y la imagen sigue abajo;
 * 2. nadie avanza: están todos los de la lista y cada figura queda en su lugar, salvo el vaivén (15 % de su alto como mucho). La
 *    piñata y la ruleta no tienen figuras, porque la gente son los caramelos de adentro y los gajos: ahí se mira que no salga ninguna;
 * 3. los nombres van todos o ninguno, con letra de 16 px o más, adentro de la carta, sin pisarse entre ellos ni con las flechas, y
 *    ninguna cabeza se mete debajo del suyo cuando la figura se mueve;
 * 4. con la misma hora sale el mismo cuadro, y dibujarlo no usa `Math.random`;
 * 5. anda a 30 cuadros por segundo (28 o más, y 24 con el procesador cuatro veces más lento);
 * 6. volver a un juego ya visto no deja nada de más en la placa.
 *
 * Y de la vitrina entera: en el toque de Sellar se suelta el contexto de WebGL y no se baja nada más, después de montarla y
 * desmontarla 20 veces no queda ningún contexto vivo ni crece la memoria, y con movimiento reducido no baja lo que dibuja ni queda ningún contexto.
 * Las miniaturas miden 44 px o más también en una carta de 320 y de 360 px, y se llega a la última. El toque se imita con lo mismo que oye la vitrina (`?auditar=vitrina`), sin cuenta y sin sellar.
 *
 * Al final, el toque de verdad: en el ejemplo, que no graba nada, se toca Sellar con el 3D vivo. La vitrina se suelta, después
 * del toque no se bajan three.js ni el 3D del juego, y el show abre en 3D en su propio lienzo.
 *
 * Uso:
 *   pnpm build && pnpm preview &
 *   TINKAZO_GPU=1 CDP_PORT=<puerto> node scripts/audit-vitrina.mjs [--base http://localhost:4173] [--juegos race,sapo] [--sin-fps]
 *
 * `--sin-fps` saltea la medida de cuadros por segundo. Sin `TINKAZO_GPU=1` tampoco se mide: sin placa de video mediría la
 * computadora, no la vitrina.
 */
import { enLaPagina, launch, sleep } from "./lib/browser.mjs";
import { SELECTOR } from "./lib/juegos.mjs";

const args = process.argv.slice(2);
const opt = (nombre, def) => (args.includes(nombre) ? (args[args.indexOf(nombre) + 1] ?? def) : def);
const base = opt("--base", "http://localhost:4173").replace(/\/$/, "");
const juegos = opt("--juegos", SELECTOR.join(",")).split(",");
/** Los juegos sin una figura quieta por persona: en la piñata son los caramelos de adentro y en la ruleta, los gajos. */
const SIN_FIGURAS = new Set(["pinata", "wheel"]);
const conPlaca = process.env.TINKAZO_GPU === "1";
const conFps = conPlaca && !args.includes("--sin-fps");
const NOMBRES = ["Ana Flores", "Beto Rojas", "Nora Quispe", "Luz Vargas", "Leo Mamani", "Eva Soliz"];
const HORAS = [0.4, 3, 7.3, 13.9, 21.7];

const fallas = [];
const anotar = (que, bien, detalle = "") => {
  console.log(`${bien ? "  bien" : " FALLA"}  ${que}${detalle ? `  (${detalle})` : ""}`);
  if (!bien) fallas.push(que);
};

/** Lo que puede moverse una figura entre las horas que se miran, contra su alto. La que más se mece, la flor, anda por el 13 %. */
const VAIVEN = 0.15;
/**
 * Si en cada hora está cada una de las `cuantas` figuras, y ninguna se corrió de su lugar. Una figura que falta en alguna hora es
 * una falla, no una que no se movió.
 */
function nadieAvanza(lugares, cuantas) {
  const contadas = lugares.map((l) => l.length);
  if (lugares.length !== HORAS.length || contadas.some((n) => n !== cuantas)) return { bien: false, detalle: `tenían que ser ${cuantas} figuras y hay ${contadas.join(", ")}` };
  if (lugares.some((l) => l.some((q) => !q || !(q.alto > 0)))) return { bien: false, detalle: "una figura no está a la vista en alguna hora" };
  if (cuantas === 0) return { bien: true, detalle: "sin figuras, como tiene que ser" };
  const corridas = lugares[0].map((q, i) => {
    const lado = (k) => Math.max(...lugares.map((l) => l[i][k])) - Math.min(...lugares.map((l) => l[i][k]));
    return Math.max(lado("x"), lado("y")) / q.alto;
  });
  const mayor = Math.max(...corridas);
  return { bien: mayor <= VAIVEN, detalle: `lo que más se mueve: ${(mayor * 100).toFixed(0)} % de su alto, en ${cuantas} figuras` };
}

/** Los nombres de la carta, como quedaron en la página, contra las cabezas de cada figura en medio minuto de escena. */
const MIRAR_LOS_NOMBRES = `(() => {
  const caja = document.getElementById("ficha-escena"), c = caja.getBoundingClientRect(), fichas = [...caja.querySelectorAll(".vit-nombres span")];
  const zona = (el) => { const r = el.getBoundingClientRect(); return { x0: r.left - c.left, y0: r.top - c.top, x1: r.right - c.left, y1: r.bottom - c.top }; };
  const pisa = (a, b) => a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1;
  const z = fichas.map(zona), flechas = [...caja.querySelectorAll(".vit-flecha")].map(zona), letras = fichas.map((f) => parseFloat(getComputedStyle(f).fontSize));
  let debajo = 0;
  for (let t = 0; fichas.length && t < 30; t += 0.1) {
    window.__vitrina.foto(t);
    window.__vitrina.lugares().forEach((q, i) => { if (q && z[i]) debajo = Math.max(debajo, z[i].y1 - q.y); });
  }
  return {
    cuantos: fichas.length, textos: fichas.map((f) => f.textContent), letra: Math.min(...letras, 99), debajo,
    adentro: z.every((a) => a.x0 >= 0 && a.y0 >= 0 && a.x1 <= c.width && a.y1 <= c.height),
    pisados: z.filter((a, i) => flechas.some((b) => pisa(a, b)) || z.some((b, j) => j > i && pisa(a, b))).length,
  };
})()`;

if (!conFps) console.log("sin medir los cuadros por segundo");
const navegador = await launch({ width: 1440, height: 900, extra: conPlaca ? [] : ["--enable-unsafe-swiftshader", "--use-angle=swiftshader"] });
try {
  const p = await navegador.open("about:blank");
  // Cada contexto de WebGL que se pide y cada Math.random, anotados desde antes de que cargue la página.
  await p.send("Page.addScriptToEvaluateOnNewDocument", {
    source: `window.__gl = []; window.__azar = 0;
      const pedir = HTMLCanvasElement.prototype.getContext;
      HTMLCanvasElement.prototype.getContext = function (tipo, ...resto) { const c = pedir.call(this, tipo, ...resto); if (c && /webgl/.test(tipo) && !window.__gl.includes(c)) window.__gl.push(c); return c; };
      const azar = Math.random; Math.random = function () { window.__azar++; return azar(); };`,
  });
  const escribir = (nombres) => enLaPagina(p, (lista) => { const ta = document.getElementById("ta"); ta.value = lista; ta.dispatchEvent(new Event("input", { bubbles: true })); }, nombres.join("\n"));
  const abrir = async (reducido) => {
    await p.send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: reducido ? "reduce" : "no-preference" }] });
    await p.send("Page.navigate", { url: `${base}/?vitrina=1&motor=3d&auditar=vitrina&lang=es&theme=dark&r=${reducido ? 1 : 0}#sortear` });
    const listo = await p.waitFor("document.readyState === 'complete' && document.querySelector('.vit-punto')", 30_000);
    if (!listo.ok) throw new Error("la vitrina no apareció");
    await escribir(NOMBRES);
  };
  const vivos = () => p.eval("window.__gl.filter((g) => !g.isContextLost()).length");
  const elegir = async (juego) => {
    await p.eval(`document.querySelector('.vit-punto[data-juego="${juego}"]').click()`);
    return (await p.waitFor(`window.__vitrina?.juego() === "${juego}" && document.querySelector(".vit-actual .vit-vivo.listo canvas")`, 30_000)).ok;
  };

  await abrir(false);
  const antes = await vivos();
  const memoria = new Map();
  for (const juego of juegos) {
    console.log(`\n${juego}`);
    const ok = await elegir(juego);
    anotar("aparece el 3D encima de su imagen", ok && (await p.eval("!!document.querySelector('.vit-actual .vit-marco img')")));
    if (!ok) continue;
    await sleep(700);
    const r = await p.eval(`(() => {
      const v = window.__vitrina, azar = window.__azar;
      const lugares = ${JSON.stringify(HORAS)}.map((t) => { v.foto(t); return v.lugares(); });
      const a = v.foto(5), b = v.foto(9.4), c = v.foto(5);
      return { lugares, igual: a === c && a.length > 5000, distinto: a !== b, azar: window.__azar - azar };
    })()`);
    const { bien, detalle } = nadieAvanza(r.lugares, SIN_FIGURAS.has(juego) ? 0 : NOMBRES.length);
    anotar("están todos y nadie avanza", bien, detalle);
    anotar("con la misma hora, el mismo cuadro, y se mueve", r.igual && r.distinto);
    anotar("sin Math.random al dibujar", r.azar === 0, String(r.azar));
    memoria.set(juego, await p.eval("window.__vitrina.memoria()"));
  }

  // Los nombres, con pocos y con la lista de siempre: todos o ninguno.
  console.log("\nlos nombres");
  let conNombres = 0;
  for (const cuantos of [3, NOMBRES.length]) {
    const lista = NOMBRES.slice(0, cuantos);
    await escribir(lista);
    for (const juego of juegos) {
      const listo = (await elegir(juego)) && (SIN_FIGURAS.has(juego) || (await p.waitFor(`window.__vitrina.figuras() === ${cuantos}`, 30_000)).ok);
      await sleep(700);
      const n = await p.eval(MIRAR_LOS_NOMBRES);
      const suyos = n.textos.every((s, i) => s && lista[i]?.startsWith(s.replace(/[.]$/, "")));
      anotar(`${juego} con ${cuantos}: van todos o ninguno, cada uno el suyo`, listo && (n.cuantos === 0 || (!SIN_FIGURAS.has(juego) && n.cuantos === cuantos && suyos)), n.textos.join(", ") || "ninguno");
      if (!n.cuantos) continue;
      conNombres++;
      anotar(`${juego} con ${cuantos}: se leen, adentro de la carta y sin pisarse`, n.letra >= 16 && n.adentro && n.pisados === 0, `letra de ${n.letra}, ${n.pisados} pisados`);
      // Un píxel es el redondeo de la ficha.
      anotar(`${juego} con ${cuantos}: ninguna figura se mete debajo de su nombre`, n.debajo <= 1, `${n.debajo.toFixed(1)} px`);
    }
  }
  anotar("los nombres se vieron en algún juego", conNombres > 0, String(conNombres));

  console.log("\nla vitrina entera");
  for (const juego of [...juegos, ...juegos]) await elegir(juego);
  for (const juego of juegos) {
    await elegir(juego);
    const ahora = await p.eval("window.__vitrina.memoria()"), era = memoria.get(juego);
    anotar(`${juego}: volver no suma nada a la placa`, !!era && ahora.geometries <= era.geometries && ahora.textures <= era.textures, `${era?.geometries}/${era?.textures} y ${ahora.geometries}/${ahora.textures}`);
    // Recién acá: la primera vez, la página todavía está terminando de cargar.
    if (conFps) {
      for (const freno of [1, 4]) {
        await p.send("Emulation.setCPUThrottlingRate", { rate: freno });
        await sleep(400);
        const cuadros = await p.eval("(async () => { const a = window.__vitrina.cuadros(), t = performance.now(); await new Promise((r) => setTimeout(r, 2500)); return ((window.__vitrina.cuadros() - a) * 1000) / (performance.now() - t); })()");
        anotar(`${juego}: 30 cuadros por segundo${freno > 1 ? ` con el procesador ${freno} veces más lento` : ""}`, cuadros >= (freno > 1 ? 24 : 28), cuadros.toFixed(1));
      }
      await p.send("Emulation.setCPUThrottlingRate", { rate: 1 });
    }
  }
  anotar("un solo contexto para todos los juegos", (await vivos()) - antes === 1, String((await vivos()) - antes));
  // La carta angosta: cada miniatura sigue midiendo 44 px, la del juego elegido se ve y corriendo la fila se llega a la última.
  for (const ancho of [0, 360, 320]) {
    const m = await p.eval(`(async () => {
      const caja = document.getElementById("ficha-escena"), fila = caja.querySelector(".vit-puntos"), en = ${ancho} || Math.round(caja.getBoundingClientRect().width);
      caja.style.maxWidth = en + "px";
      const botones = [...fila.children], entera = (b) => { const a = b.getBoundingClientRect(), f = caja.getBoundingClientRect(); return a.left >= f.left - 1 && a.right <= f.right + 1; };
      const cuadro = () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
      const llevar = async (b) => { b.click(); await cuadro(); return entera(b); };
      const chica = Math.min(...botones.flatMap((b) => [b.getBoundingClientRect().width, b.getBoundingClientRect().height]));
      const ultima = await llevar(botones.at(-2)), primera = await llevar(botones[0]);
      fila.scrollLeft = 1e6;
      const sorpresa = entera(botones.at(-1));
      fila.scrollLeft = 0;
      caja.style.maxWidth = "";
      return { en, chica, bien: ultima && primera && sorpresa };
    })()`);
    anotar(`las miniaturas miden 44 px en una carta de ${m.en} px y se llega a todas`, m.chica >= 44 && m.bien, `la más chica, ${m.chica.toFixed(1)}`);
  }
  await elegir("race");
  const bajadas = await p.eval("performance.getEntriesByType('resource').length");
  await p.eval("window.__vitrina.sellar(true)");
  await sleep(1500);
  anotar("en el toque de Sellar se suelta el contexto y queda la imagen", (await vivos()) === antes && !(await p.eval("!!document.querySelector('.vitrina canvas')")));
  const despues = await p.eval("performance.getEntriesByType('resource').length");
  anotar("después del toque no se baja nada", despues === bajadas, String(despues - bajadas));
  await p.eval("window.__vitrina.sellar(false)");
  anotar("si el sello no sigue, vuelve", (await p.waitFor("document.querySelector('.vit-vivo.listo canvas')", 15_000)).ok);

  // Amigo secreto desmonta la vitrina y Premios la vuelve a montar.
  await elegir("race");
  const montada = await p.eval("window.__vitrina.memoria()");
  let peso = 0;
  for (let i = 0; i < 20; i++) {
    await p.eval(`document.querySelector('#btn-amigo')?.click()`);
    const sinNada = await p.waitFor("!document.querySelector('#ficha-escena canvas')", 5000);
    if (!sinNada.ok) break;
    await p.eval(`document.querySelector('#btn-modo-sorteo')?.click()`);
    if (!(await p.waitFor("document.querySelector('.vit-vivo.listo canvas')", 15_000)).ok) break;
    peso = i + 1;
  }
  anotar("se monta y se desmonta 20 veces", peso === 20, String(peso));
  const alFinal = await p.eval("window.__vitrina.memoria()");
  anotar("la memoria de la placa no crece", !!alFinal && alFinal.geometries <= montada.geometries && alFinal.textures <= montada.textures, `${montada.geometries}/${montada.textures} y ${alFinal?.geometries}/${alFinal?.textures}`);
  anotar("queda un solo contexto vivo", (await vivos()) - antes === 1, String((await vivos()) - antes));

  // Lo que dibuja la vitrina (`games/tres/caja.ts`) baja en su propio archivo, y solo se baja para crear su contexto.
  const bajoLaCaja = () => p.eval("performance.getEntriesByType('resource').some((r) => /^caja-.*[.]js$/.test(new URL(r.name).pathname.split('/').pop()))");
  anotar("el archivo que dibuja baja con el 3D", await bajoLaCaja());
  await abrir(true);
  // Más que lo que tarda en montarse con la página quieta: medio segundo del cambio, hasta dos de espera y la bajada.
  await sleep(8000);
  anotar("con movimiento reducido queda la imagen", await p.eval("!document.querySelector('.vitrina canvas') && !!document.querySelector('.vit-marco img')"));
  anotar("con movimiento reducido no baja lo que dibuja ni queda un contexto", !(await bajoLaCaja()) && (await vivos()) === 0, `${await vivos()} contextos`);
  // Si se pide con la escena viva, la imagen vuelve en el acto.
  await abrir(false);
  const antesDePedirlo = await p.waitFor("document.querySelector('.vit-vivo.listo canvas')", 30_000);
  await p.send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: "reduce" }] });
  await sleep(500);
  anotar("al pedir menos movimiento con la escena viva, vuelve la imagen", antesDePedirlo.ok && !(await p.eval("!!document.querySelector('.vitrina canvas')")) && (await vivos()) === 0);

  console.log("\nel toque de verdad, en el ejemplo");
  await p.send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: "no-preference" }] });
  // Con `grande=0`: mira el paso de la página, y la espera en grande lanzaría el sorteo sola antes de que nazca el botón.
  await p.send("Page.navigate", { url: `${base}/?vitrina=1&motor=3d&auditar=vitrina&lang=es&theme=dark&toque=1&grande=0` });
  await p.waitFor("document.readyState === 'complete' && document.querySelector('.hero [data-entrar-ensayo]')", 30_000);
  await sleep(1000);
  await p.eval("document.querySelector('.hero [data-entrar-ensayo]').click()");
  const viva = (await p.waitFor("document.body.dataset.ensayo === '1' && document.querySelector('.vit-vivo.listo canvas')", 30_000)).ok;
  anotar("la vitrina vive en el ejemplo", viva);
  if (viva) {
    const quedan = (await vivos()) - 1;
    await p.eval("window.__antes = performance.getEntriesByType('resource').length; document.getElementById('btn-freeze').click()");
    await sleep(300);
    anotar("al tocar Sellar se suelta", (await vivos()) === quedan && !(await p.eval("!!document.querySelector('.vitrina canvas')")));
    await p.waitFor("!document.getElementById('btn-draw').disabled", 60_000);
    const de3D = await p.eval("performance.getEntriesByType('resource').slice(window.__antes).map((r) => r.name.split('/').pop()).filter((n) => /^(three|caja|motor|vitrina|indice)-|-3d-/.test(n)).join(' ')");
    anotar("después del toque no se baja nada del 3D", de3D === "", de3D);
    await p.eval("document.getElementById('btn-draw').click()");
    anotar("el show abre en 3D en su propio lienzo", (await p.waitFor("document.getElementById('tres-canvas')", 45_000)).ok);
  }
  anotar("sin errores en la página", p.exceptions.length === 0, p.exceptions[0]?.slice(0, 200) ?? "");
} finally {
  await navegador.close();
}
console.log(fallas.length ? `\n${fallas.length} fallas` : "\ntodo bien");
process.exit(fallas.length ? 1 : 0);
