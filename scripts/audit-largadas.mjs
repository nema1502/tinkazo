#!/usr/bin/env node
/**
 * Auditor de las largadas (`src/games/largadas/`): que nada atraviese nada, que nada flote y que nada quede cortado.
 *
 * Abre la vitrina en Chrome, le da a la carta el tamaño que se pida y lee la escena de three.js que se dibujó: los puntos de cada
 * pieza en el mundo, ya con su giro y su lugar. Con eso mide, en varias horas:
 *
 * 1. **choques**: cuánto se mete una figura en otra (los gorros, las patas, el palo y las banderitas incluidos), contra su alto;
 * 2. **piso**: cuánto flota o se hunde lo que está parado, contra el piso que tiene debajo;
 * 3. **sombra**: que cada figura parada tenga la suya en los pies, y que no haya una sombra de nadie;
 * 4. **borde**: que ninguna figura quede cortada por el borde de la carta;
 * 5. **tapa**: que una figura no le tape la cabeza a la de atrás (o la cara a la flor de al lado, o a la ranita de atrás).
 *
 * Las figuras se reconocen por la marca `userData.figura` que les pone cada juego. Las llamas, por su grupo. La gente que va toda en una
 * malla con huesos dice dónde está cada una con `userData.siluetas`: los puntos del cuerpo y de la cabeza de cada persona, en la escena.
 *
 * Uso:
 *   pnpm build && pnpm preview &
 *   node scripts/audit-largadas.mjs [--base http://localhost:4173] [--juegos sapo,trompo] [--n 0,2,5,12,25,60]
 *     [--tamanos 390x462,994x768,1280x720,1920x1080] [--temas dark,light] [--servir]
 *
 * `--servir` levanta y cierra su propio `vite preview`. Mira la geometría y no la placa: anda igual sin placa de video. Sale con 1 si
 * algo pasa su tope.
 */
import { spawn } from "node:child_process";
import { launch, sleep } from "./lib/browser.mjs";
import { adentroDe, cajaDe, contornoDe, cuantoSeMeten, seTocan, unirCajas } from "./lib/cuerpos.mjs";
import { SELECTOR } from "./lib/juegos.mjs";

const args = process.argv.slice(2);
const opt = (nombre, def) => (args.includes(nombre) ? (args[args.indexOf(nombre) + 1] ?? def) : def);
const base = opt("--base", "http://localhost:4173").replace(/\/$/, "");
const juegos = opt("--juegos", SELECTOR.join(",")).split(",");
const cuantos = opt("--n", "0,2,5,12,25,60").split(",").map(Number);
const tamanos = opt("--tamanos", "390x462,994x768,1280x720,1920x1080").split(",").map((t) => t.split("x").map(Number));
const temas = opt("--temas", "dark").split(",");
const HORAS = [0.3, 1.05, 2.1, 3.3, 5.4, 7.3, 13.9, 21.7];

/** Hasta cuánto se perdona, contra el alto de la figura (la más chica de las dos en un choque). */
export const TOPES = { choque: 0.01, piso: 0.02, tapa: 0.4, borde: 1.5 };
/** Lo que está parado en el piso, y tiene que tener su sombra. */
const PARADAS = new Set(["llama", "trompo", "persona", "publico", "chico", "tronco"]);
/** Lo que no puede quedar tapado, y qué parte de arriba es la que importa. */
const A_LA_VISTA = { llama: 0.3, trompo: 0.35, persona: 0.3, flor: 1, ranita: 0.5, rana: 1, pinata: 1, chico: 0.4 };
/** Lo que por naturaleza llega de un borde al otro. */
const SIN_BORDE = new Set(["guirnalda"]);
/** Lo que es una sola cosa: el tronco entra en su copa y la ranita, en su agujero. */
const JUNTAS = new Set(["copa|tronco", "agujero|ranita"]);

/** Corre en la página: los puntos de cada pieza de cada figura, el piso debajo de lo que está parado y las sombras. */
function mirarLaEscena(paradas) {
  const placa = window.__vitrina.placa();
  if (!placa.__mirada) {
    const dibujar = placa.render;
    placa.render = (escena, camara) => {
      window.__cuadro = { escena, camara };
      return dibujar.call(placa, escena, camara);
    };
    placa.__mirada = true;
  }
  return (hora) => {
    window.__vitrina.foto(hora);
    const { escena, camara } = window.__cuadro;
    const cuantas = window.__vitrina.figuras();
    // Las llamas de la carrera no llevan marca: son los grupos de un mismo padre, uno por persona, con muchas piezas cada uno.
    escena.traverse((o) => {
      if (o.children.length !== cuantas || cuantas < 2 || !o.children.every((c) => c.isGroup && !c.userData.figura)) return;
      const piezas = o.children.map((c) => { let k = 0; c.traverse((m) => { if (m.isMesh) k++; }); return k; });
      if (Math.min(...piezas) > 14) o.children.forEach((c) => { c.userData.figura = "llama"; });
    });
    const M = (a, b) => {
      const r = new Array(16);
      for (let c = 0; c < 4; c++) for (let f = 0; f < 4; f++) r[c * 4 + f] = a[f] * b[c * 4] + a[4 + f] * b[c * 4 + 1] + a[8 + f] * b[c * 4 + 2] + a[12 + f] * b[c * 4 + 3];
      return r;
    };
    const propios = new Map();
    /** Los puntos distintos de una geometría. */
    const puntosDe = (g) => {
      let p = propios.get(g);
      if (!p) {
        const pos = g.getAttribute("position"), vistos = new Set();
        p = [];
        for (let i = 0; i < pos.count; i++) {
          const v = [pos.getX(i), pos.getY(i), pos.getZ(i)], k = v.map((x) => x.toFixed(4)).join();
          if (!vistos.has(k)) { vistos.add(k); p.push(...v); }
        }
        propios.set(g, p);
      }
      return p;
    };
    const mover = (p, m) => {
      const r = new Array(p.length);
      for (let i = 0; i < p.length; i += 3) for (let e = 0; e < 3; e++) r[i + e] = m[e] * p[i] + m[4 + e] * p[i + 1] + m[8 + e] * p[i + 2] + m[12 + e];
      return r;
    };
    /**
     * La gente de vinilo es una sola malla y sus huesos los mueve la placa (`src/games/tres/gente/vinilo.ts`): acá se hace la misma cuenta.
     * Cada persona es una figura, y cada hueso, una pieza.
     */
    const gente = (o, datos, tipo) => {
      const g = o.geometry, pos = g.getAttribute("position").array, hueso = g.getAttribute("hueso").array, quien = g.getAttribute("quien").array, ind = g.index.array;
      let personas = 0;
      for (const q of quien) personas = Math.max(personas, q + 1);
      const fila = datos.length / personas, usados = new Set(ind.subarray(0, Math.min(ind.length, g.drawRange.count))), piezas = new Map();
      for (const i of usados) {
        const f = quien[i] * fila, k = hueso[4 * i + 2] / 255, a = f + hueso[4 * i] * 12, b = f + hueso[4 * i + 1] * 12;
        if (!datos[a] && !datos[a + 1] && !datos[a + 2]) continue;
        const p = [0, 4, 8].map((e) => [0, 1, 2, 3].reduce((s, c) => s + (datos[a + e + c] * (1 - k) + datos[b + e + c] * k) * (c < 3 ? pos[3 * i + c] : 1), 0));
        const llave = quien[i] + "|" + hueso[4 * i];
        if (!piezas.has(llave)) piezas.set(llave, []);
        piezas.get(llave).push(...p);
      }
      for (const [llave, p] of piezas) {
        const v = mover(p, o.matrixWorld.elements), clave = tipo + " " + (Number(llave.split("|")[0]) + 1);
        // Quien quedaría cortado por el borde no se dibuja: está reducido a un punto.
        if (Math.hypot(...[0, 1, 2].map((e) => { const l = v.filter((_, i) => i % 3 === e); return Math.max(...l) - Math.min(...l); })) < 1e-3) continue;
        if (!figuras.has(clave)) figuras.set(clave, { tipo, clave, piezas: [], piso: null });
        figuras.get(clave).piezas.push(v.map((x) => Math.round(x * 1e5) / 1e5));
      }
    };
    const figuras = new Map(), suelos = [], sombras = [], quienes = new Map();
    const visible = (o) => { for (let x = o; x; x = x.parent) if (!x.visible) return false; return true; };
    escena.traverse((o) => {
      if (!o.isMesh || !visible(o) || !o.material || o.material.visible === false) return;
      if (o.userData.siluetas) {
        o.userData.siluetas().forEach((piezas, i) => figuras.set(`persona ${i + 1}`, { tipo: "persona", clave: `persona ${i + 1}`, piezas, piso: null }));
        return;
      }
      const mat = o.material, nitida = !(mat.transparent && mat.opacity < 0.95);
      const veces = o.isInstancedMesh ? o.count : 1;
      const matriz = (i) => (o.isInstancedMesh ? M(o.matrixWorld.elements, [...o.instanceMatrix.array.slice(i * 16, i * 16 + 16)]) : o.matrixWorld.elements);
      if (!nitida) {
        // La de algo fijo del lugar (una maceta, un poste) ya tiene dueño y no es de ninguna figura: su vista la marca con `fija`.
        if (o.userData.fija) return;
        // Una sombra: chata, transparente y casi negra.
        const c = mat.color;
        if (c && c.r + c.g + c.b < 0.12) for (let i = 0; i < veces; i++) {
          const v = mover(puntosDe(o.geometry), matriz(i));
          if (Math.hypot(v[0] - v[3], v[1] - v[4], v[2] - v[5]) > 1e-6) sombras.push(v);
        }
        return;
      }
      if (mat.side === 1) return;
      let dueno = o;
      while (dueno && !dueno.userData.figura) dueno = dueno.parent;
      if (!dueno) {
        // Los muñecos de la gente son una sola malla con sus huesos: los mueve la placa y acá no se los puede medir. Piso tampoco son.
        if (!o.isInstancedMesh && !(mat.fog === false) && !o.geometry.getAttribute("hueso")) suelos.push(o);
        return;
      }
      const tipo = dueno.userData.figura;
      if (mat.userData?.datos && o.geometry.getAttribute("quien")) {
        gente(o, mat.userData.datos, tipo);
        return;
      }
      for (let i = 0; i < veces; i++) {
        let id = i;
        if (dueno !== o || !o.isInstancedMesh) {
          if (!quienes.has(dueno)) quienes.set(dueno, [...quienes.keys()].filter((d) => d.userData.figura === tipo).length);
          id = quienes.get(dueno);
        } else if (o.userData.de) id = o.userData.de(i);
        const v = mover(puntosDe(o.geometry), matriz(i));
        // Una pieza sin tamaño está apagada.
        if (Math.hypot(v[0] - v.at(-3), v[1] - v.at(-2), v[2] - v.at(-1)) < 1e-6 && Math.hypot(v[0] - v[3], v[1] - v[4], v[2] - v[5]) < 1e-6) continue;
        const clave = `${tipo} ${id + 1}`;
        if (!figuras.has(clave)) figuras.set(clave, { tipo, clave, piezas: [], piso: null });
        figuras.get(clave).piezas.push(v.map((x) => Math.round(x * 1e5) / 1e5));
      }
    });
    // El piso de cada figura parada: lo más alto que tiene debajo de su punto más bajo.
    for (const f of figuras.values()) {
      if (!paradas.includes(f.tipo)) continue;
      let bajo = [0, Infinity, 0], alto = -Infinity;
      for (const p of f.piezas) for (let i = 0; i < p.length; i += 3) {
        if (p[i + 1] < bajo[1]) bajo = [p[i], p[i + 1], p[i + 2]];
        alto = Math.max(alto, p[i + 1]);
      }
      const tope = bajo[1] + (alto - bajo[1]) * 0.1;
      for (const s of suelos) {
        const g = s.geometry, pos = g.getAttribute("position"), ind = g.index, m = s.matrixWorld.elements, total = ind ? ind.count : pos.count;
        const v = (k) => { const i = ind ? ind.getX(k) : k; return mover([pos.getX(i), pos.getY(i), pos.getZ(i)], m); };
        for (let k = 0; k < total; k += 3) {
          const a = v(k), b = v(k + 1), c = v(k + 2);
          const area = (b[0] - a[0]) * (c[2] - a[2]) - (c[0] - a[0]) * (b[2] - a[2]);
          if (Math.abs(area) < 1e-9) continue;
          const s1 = ((bajo[0] - a[0]) * (c[2] - a[2]) - (c[0] - a[0]) * (bajo[2] - a[2])) / area;
          const s2 = ((b[0] - a[0]) * (bajo[2] - a[2]) - (bajo[0] - a[0]) * (b[2] - a[2])) / area;
          if (s1 < 0 || s2 < 0 || s1 + s2 > 1) continue;
          const y = a[1] + s1 * (b[1] - a[1]) + s2 * (c[1] - a[1]);
          if (y <= tope && (f.piso === null || y > f.piso)) f.piso = y;
        }
      }
    }
    const lienzo = document.querySelector(".vit-vivo canvas");
    return JSON.stringify({ figuras: [...figuras.values()], sombras, vp: M(camara.projectionMatrix.elements, camara.matrixWorldInverse.elements), w: lienzo.clientWidth, h: lienzo.clientHeight });
  };
}

/** Lo que se mide de un cuadro: por cada cosa, lo peor y de quién. */
export function medir({ figuras, sombras, vp, w, h }) {
  const peor = { choque: [0, ""], piso: [0, ""], sombra: [0, ""], borde: [0, ""], tapa: [0, ""] };
  const anotar = (que, cuanto, quien) => { if (cuanto > peor[que][0]) peor[que] = [cuanto, quien]; };
  const enPantalla = (p) => {
    const r = [];
    for (let i = 0; i < p.length; i += 3) {
      const q = [0, 1, 3].map((f) => vp[f] * p[i] + vp[4 + f] * p[i + 1] + vp[8 + f] * p[i + 2] + vp[12 + f]);
      r.push([((q[0] / q[2] + 1) / 2) * w, ((1 - q[1] / q[2]) / 2) * h, q[2]]);
    }
    return r;
  };
  for (const f of figuras) {
    f.cajas = f.piezas.map(cajaDe);
    f.caja = unirCajas(f.cajas);
    // Una flor o un aro son chatos: su tamaño es el mayor de sus lados.
    f.alto = f.tipo === "flor" || f.tipo === "agujero" || f.tipo === "argolla" ? Math.max(f.caja[3] - f.caja[0], f.caja[4] - f.caja[1]) : f.caja[4] - f.caja[1];
    f.vistas = f.piezas.map(enPantalla);
    f.contornos = f.vistas.map((v) => ({ c: contornoDe(v), cerca: Math.min(...v.map((q) => q[2])), x: [Math.min(...v.map((q) => q[0])), Math.max(...v.map((q) => q[0]))] }));
  }
  for (let a = 0; a < figuras.length; a++) for (let b = a + 1; b < figuras.length; b++) {
    const A = figuras[a], B = figuras[b];
    if (JUNTAS.has([A.tipo, B.tipo].sort().join("|")) || (A.tipo === "guirnalda" && B.tipo === "guirnalda") || !seTocan(A.caja, B.caja)) continue;
    const menor = Math.min(A.alto, B.alto);
    A.piezas.forEach((p, i) => {
      if (!seTocan(A.cajas[i], B.caja)) return;
      B.piezas.forEach((q, j) => { if (seTocan(A.cajas[i], B.cajas[j])) anotar("choque", cuantoSeMeten(p, q) / menor, `${A.clave} con ${B.clave}`); });
    });
  }
  const conDueno = new Set();
  for (const f of figuras) {

    sombras.forEach((s, i) => { const c = cajaDe(s); if (c[0] < f.caja[3] && f.caja[0] < c[3] && c[2] < f.caja[5] && f.caja[2] < c[5]) conDueno.add(i); });
    if (PARADAS.has(f.tipo)) {
      // El centro de lo que toca el piso: los puntos de abajo de todo.
      const pies = [];
      for (const p of f.piezas) for (let i = 0; i < p.length; i += 3) if (p[i + 1] < f.caja[1] + f.alto * 0.04) pies.push([p[i], p[i + 2]]);
      const pie = [0, 1].map((e) => pies.reduce((s, q) => s + q[e], 0) / pies.length);
      const suya = sombras.map(cajaDe).filter((c) => pie[0] > c[0] && pie[0] < c[3] && pie[1] > c[2] && pie[1] < c[5]);
      if (suya.length === 0) f.sinSombra = true;
      // El piso es el que tiene debajo o, donde el piso va pintado de fondo, el de su sombra.
      const piso = f.piso ?? Math.max(-Infinity, ...suya.map((c) => (Math.abs(c[1] - f.caja[1]) < f.alto * 0.1 ? c[1] - f.alto * 0.004 : -Infinity)));
      f.alPiso = Number.isFinite(piso) ? (f.caja[1] - piso) / f.alto : 1;
    }

    if (!SIN_BORDE.has(f.tipo)) for (const v of f.vistas) for (const [x, y] of v) anotar("borde", Math.max(-x, x - w, -y, y - h), f.clave);
    const parte = A_LA_VISTA[f.tipo];
    if (!parte) continue;
    const desde = f.caja[4] - (f.caja[4] - f.caja[1]) * parte;
    let miradas = 0, tapadas = 0;
    f.piezas.forEach((p, i) => f.vistas[i].forEach((q, k) => {
      if (p[k * 3 + 1] < desde) return;
      miradas++;
      if (figuras.some((o) => o !== f && !(o.tipo === "copa") && !JUNTAS.has([o.tipo, f.tipo].sort().join("|")) && o.contornos.some((c) => c.cerca < q[2] * 0.998 && q[0] > c.x[0] && q[0] < c.x[1] && adentroDe(q, c.c)))) tapadas++;
    }));
    anotar("tapa", miradas ? tapadas / miradas : 0, f.clave);
  }
  const sueltas = sombras.length - conDueno.size;
  if (sueltas > 0) peor.sombra = [sueltas, "sombras de nadie"];
  return { peor, figuras };
}

async function auditar() {
  const srv = args.includes("--servir") ? spawn(process.execPath, ["node_modules/vite/bin/vite.js", "preview", "--port", new URL(base).port, "--strictPort"], { stdio: "ignore" }) : null;
  if (srv) for (let i = 0; i < 60; i++) {
    try {
      if ((await fetch(base)).ok) break;
    } catch {
      /* todavía no levantó */
    }
    await sleep(500);
  }
  const navegador = await launch({ width: 1920, height: 1080, extra: ["--enable-unsafe-swiftshader", "--use-angle=swiftshader"] });
  const fallas = [];
  try {
    for (const tema of temas) for (const n of cuantos) {
      const p = await navegador.open("about:blank");
      await p.send("Emulation.setDeviceMetricsOverride", { width: 1920, height: 1080, deviceScaleFactor: 1, mobile: false });
      await p.send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: "no-preference" }] });
      await p.send("Page.navigate", { url: `${base}/?vitrina=1&motor=3d&auditar=vitrina&lang=es&theme=${tema}#sortear` });
      if (!(await p.waitFor("document.readyState === 'complete' && document.getElementById('ta') && document.querySelector('.vit-punto')", 60_000)).ok) throw new Error("la vitrina no apareció");
      const medidas = async ([w, h]) => {
        await p.send("Runtime.evaluate", { expression: `document.documentElement.style.setProperty("--aud-w", "${Number(w)}px"); document.documentElement.style.setProperty("--aud-h", "${Number(h)}px")` });
        await sleep(250);
      };
      await p.eval(`(() => { const s = document.createElement("style"); s.textContent = 'body[data-vista="app"] main #sec-participants .ficha-escena.vitrina{position:fixed!important;left:0!important;top:0!important;width:var(--aud-w)!important;height:var(--aud-h)!important;max-width:none!important;max-height:none!important;min-height:0!important;z-index:9999;display:block!important}'; document.head.append(s); })()`);
      await medidas(tamanos[0]);
      const nombres = Array.from({ length: n }, (_, i) => `Persona ${i + 1}`);
      await p.eval(`(() => { const ta = document.getElementById("ta"); ta.value = ${JSON.stringify(nombres.join("\n"))}; ta.dispatchEvent(new Event("input", { bubbles: true })); })()`);
      // La carta se rearma con la gente nueva medio segundo después de la última letra, con la página quieta.
      await sleep(3500);
      for (const juego of juegos) {
        const boton = `document.querySelector('.vit-punto[data-juego="${juego}"]')`;
        if (!(await p.eval(`!!${boton} && !${boton}.disabled && ${boton}.getAttribute("aria-disabled") !== "true"`))) continue;
        await p.eval(`${boton}.click()`);
        if (!(await p.waitFor(`window.__vitrina?.juego() === "${juego}" && document.querySelector(".vit-vivo.listo canvas")`, 20_000)).ok) {
          console.log(`  --    ${juego.padEnd(10)} ${String(n).padStart(2)} personas  sin 3D: no se ofrece con esta cantidad`);
          continue;
        }
        for (const t of tamanos) {
          await medidas(t);
          const peor = {}, alPiso = new Map(), sinSombra = new Set();
          let figuras = 0;
          await p.eval(`(() => { window.__mirar = (${mirarLaEscena.toString()})(${JSON.stringify([...PARADAS])}); })()`);
          for (const hora of HORAS) {
            const m = medir(JSON.parse(await p.eval(`window.__mirar(${hora})`)));
            figuras = m.figuras.filter((f) => f.tipo !== "guirnalda").length;
            for (const [k, v] of Object.entries(m.peor)) if (!peor[k] || v[0] > peor[k][0]) peor[k] = [...v, hora];
            for (const f of m.figuras) {
              if (f.sinSombra) sinSombra.add(f.clave);
              if (f.alPiso !== undefined) alPiso.set(f.clave, [...(alPiso.get(f.clave) ?? []), f.alPiso]);
            }
          }
          // Un saltito no es flotar: cuenta la hora en que más cerca del piso estuvo, y que nunca se hunda.
          for (const [quien, v] of alPiso) {
            const hunde = -Math.min(...v), flota = Math.min(...v.map(Math.abs));
            for (const [que, cuanto] of [["se hunde", hunde], ["flota", flota]]) if (cuanto > peor.piso[0]) peor.piso = [cuanto, `${quien} ${que}`];
          }
          if (sinSombra.size) peor.sombra = [sinSombra.size, `sin sombra: ${[...sinSombra].slice(0, 2).join(", ")}`];
          const mal = [];
          if (figuras === 0) mal.push("ninguna figura");
          if (peor.choque[0] > TOPES.choque) mal.push("choque");
          if (peor.piso[0] > TOPES.piso) mal.push("piso");
          if (peor.sombra[0] > 0) mal.push("sombra");
          if (peor.borde[0] > TOPES.borde) mal.push("borde");
          if (peor.tapa[0] > TOPES.tapa) mal.push("tapa");
          const pct = ([v, q]) => `${(v * 100).toFixed(1)} %${v > 0.0005 && q ? ` (${q})` : ""}`;
          console.log(`${mal.length ? " FALLA" : "  bien"}  ${juego.padEnd(10)} ${String(n).padStart(2)} personas ${t.join("x").padEnd(9)} ${tema.padEnd(5)} choque ${pct(peor.choque)}, piso ${pct(peor.piso)}, sombra ${peor.sombra[0] ? peor.sombra[1] : "bien"}, borde ${Math.max(0, peor.borde[0]).toFixed(0)} px${peor.borde[0] > TOPES.borde ? ` (${peor.borde[1]})` : ""}, tapa ${pct(peor.tapa)}`);
          for (const m of mal) fallas.push(`${juego} ${m}`);
        }
      }
      if (p.exceptions.length) fallas.push(`errores en la página: ${p.exceptions[0].slice(0, 160)}`);
      await p.send("Page.navigate", { url: "about:blank" });
    }
  } finally {
    await navegador.close();
    srv?.kill();
  }
  const cuenta = new Map();
  for (const f of fallas) cuenta.set(f, (cuenta.get(f) ?? 0) + 1);
  console.log(fallas.length ? `\n${fallas.length} fallas:\n${[...cuenta].map(([f, c]) => `  ${f}: ${c}`).join("\n")}` : "\ntodo bien");
  process.exit(fallas.length ? 1 : 0);
}

await auditar();
