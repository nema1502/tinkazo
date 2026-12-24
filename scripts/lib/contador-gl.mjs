/**
 * Cuánto trabajo le pide el show a la placa de un celular, contado y no cronometrado.
 *
 * Los cuadros por segundo de una compu con placa no dicen nada de un celular. Lo que sí se puede comparar es el trabajo de cada cuadro:
 * llamadas de dibujo, triángulos, puntos que se pintan, texturas y datos que se suben, y programas que se arman con el show ya andando.
 * Sale igual con placa o sin ella, así que también corre en la CI.
 *
 * `contadorGL` se instala antes que la página (`Page.addScriptToEvaluateOnNewDocument`) y deja todo en `window.__celular`:
 *
 * - El navegador dice que es un celular de gama media: 4 GB (o los de `contar-gb` en la dirección), ocho núcleos y una placa con nombre de
 *   celular.
 * - El reloj es virtual: cada cuadro dibujado avanza `PASO_MS` de juego, tarde lo que tarde. Hay que fijar la calidad (`?calidad=`): para el
 *   gobernador, todos los cuadros tardan eso.
 * - Cada WebGL cuenta lo suyo, cuadro por cuadro.
 * - Dibujar de verdad es lo que tarda sin placa, y para contar no hace falta: solo se dibuja el cuadro al que se le cuentan los puntos y el
 *   de una foto. En los demás la llamada se anota y no se manda.
 * - Los puntos pintados se cuentan de a ratos con el esténcil: cada punto que se escribe suma uno, también el que después queda tapado.
 *
 * - Con `contar-armar` en la dirección, armar cada programa le suma esos ms al reloj virtual, como en un celular: sin eso todo se armaría en
 *   el mismo instante, y lo que se reparte en varios cuadros (`src/games/tres/armado.ts`) no se podría contar.
 * - Un error adentro de un cuadro no corta el conteo, y queda anotado en `errores`.
 *
 * Es una función que se basta sola: se manda como texto a la página.
 */
export function contadorGL() {
  const PASO_MS = 50, CADA_PINTADOS = 16;
  const pedido = new URLSearchParams(location.search), GB = Number(pedido.get("contar-gb")) || 4, ARMAR_MS = Number(pedido.get("contar-armar")) || 0;
  const poner = (o, k, v) => Object.defineProperty(o, k, { configurable: true, get: () => v });
  poner(Navigator.prototype, "deviceMemory", GB);
  poner(Navigator.prototype, "hardwareConcurrency", 8);
  const reloj = performance.now.bind(performance);
  const S = { cuadros: [], fase: "antes", lienzos: [], tareas: [], programas: [], errores: [] };
  window.__celular = S;
  document.addEventListener("tinkazo:show", (e) => {
    const m = e.detail?.momento ?? e.detail;
    if (typeof m === "string") S.fase = m;
  });
  try {
    new PerformanceObserver((l) => { for (const x of l.getEntries()) S.tareas.push([Math.round(x.startTime), Math.round(x.duration), S.fase]); }).observe({ type: "longtask", buffered: true });
  } catch { /* sin esa medida */ }

  /* ---------------------------------------------------------------- lo que hace cada WebGL */
  const deQuien = new WeakMap(), P = WebGL2RenderingContext.prototype;
  const nuevo = () => ({ llamadas: 0, tri: 0, instancias: 0, texB: 0, tex: 0, bufB: 0, buf: 0, prog: 0, lejos: 0, borrados: 0 });
  const pedir = HTMLCanvasElement.prototype.getContext;
  HTMLCanvasElement.prototype.getContext = function (tipo, o) {
    if (tipo !== "webgl2" && tipo !== "webgl") return pedir.call(this, tipo, o);
    const ya = deQuien.get(this);
    if (ya) return ya.gl;
    const { failIfMajorPerformanceCaveat: _nada, ...resto } = o ?? {};
    const gl = pedir.call(this, tipo, { ...resto, stencil: true });
    // Con el WebGL de antes nadie dibuja el show: solo se pregunta si hay.
    if (!gl || tipo === "webgl") return gl;
    const c = { gl, lienzo: this, pedido: { suavizado: resto.antialias !== false, guarda: !!resto.preserveDrawingBuffer }, ahora: nuevo(), fuera: null, texturas: new Map(), buferes: new Map(), activa: 0, atadas: new Map(), pinta: false, vivo: true, pintados: 0 };
    deQuien.set(this, c);
    deQuien.set(gl, c);
    S.lienzos.push(c);
    return gl;
  };
  const envolver = (nombre, f) => {
    const antes = P[nombre];
    P[nombre] = function (...a) {
      const c = deQuien.get(this);
      return c && !c.adentro ? f(c, a, () => antes.apply(this, a)) : antes.apply(this, a);
    };
  };
  const RENDERER = 0x1f01, SIN_MASCARA = 0x9246;
  // En los dos: el sitio pregunta por la placa con un lienzo suelto, antes de armar el del juego.
  for (const cual of [P, WebGLRenderingContext.prototype]) {
    const antes = cual.getParameter;
    cual.getParameter = function (que) { return que === RENDERER || que === SIN_MASCARA ? "Mali-G57 MC2" : antes.call(this, que); };
  }
  envolver("bindFramebuffer", (c, [donde, f], sigue) => {
    if (donde !== 0x8ca8) c.fuera = f;
    return sigue();
  });
  const triangulos = (modo, n) => (modo === 4 ? n / 3 : modo === 5 || modo === 6 ? Math.max(0, n - 2) : 0);
  const dibujo = (c, modo, n, veces, sigue) => {
    const x = c.ahora, gl = c.gl;
    x.llamadas++;
    x.tri += triangulos(modo, n) * veces;
    if (veces > 1) x.instancias += veces;
    if (c.fuera) x.lejos++;
    if (!c.pinta && !S.dibuja) return undefined;
    if (c.fuera) return sigue();
    if (!c.pinta || gl.isEnabled(gl.STENCIL_TEST)) return sigue();
    c.adentro = true;
    gl.enable(gl.STENCIL_TEST);
    gl.stencilMask(255);
    gl.stencilFunc(gl.ALWAYS, 0, 255);
    gl.stencilOp(gl.KEEP, gl.KEEP, gl.INCR);
    c.adentro = false;
    const r = sigue();
    c.adentro = true;
    gl.disable(gl.STENCIL_TEST);
    c.adentro = false;
    return r;
  };
  envolver("drawElements", (c, a, s) => dibujo(c, a[0], a[1], 1, s));
  envolver("drawArrays", (c, a, s) => dibujo(c, a[0], a[2], 1, s));
  envolver("drawElementsInstanced", (c, a, s) => dibujo(c, a[0], a[1], a[4], s));
  envolver("drawArraysInstanced", (c, a, s) => dibujo(c, a[0], a[2], a[3], s));
  envolver("drawRangeElements", (c, a, s) => dibujo(c, a[0], a[3], 1, s));
  envolver("clear", (c, a, sigue) => {
    if (!c.fuera) c.ahora.borrados++;
    if (c.pinta && !c.fuera) a[0] &= ~0x400;
    return sigue();
  });
  // De cada programa: en qué cuadro y etapa se armó, en qué lienzo, y de qué está hecho, para saber cuáles se podrían juntar.
  const textos = new WeakMap(), partes = new WeakMap();
  envolver("shaderSource", (_c, [s, t], sigue) => { textos.set(s, t); return sigue(); });
  envolver("attachShader", (_c, [p, s], sigue) => { partes.set(p, [...(partes.get(p) ?? []), textos.get(s) ?? ""]); return sigue(); });
  const huella = (t) => { let h = 5381; for (let i = 0; i < t.length; i++) h = ((h * 33) ^ t.charCodeAt(i)) >>> 0; return h.toString(36); };
  envolver("linkProgram", (c, a, sigue) => {
    c.ahora.prog++;
    virt += ARMAR_MS;
    const t = partes.get(a[0]) ?? [], defs = [...new Set(t.flatMap((x) => x.match(/^#define [A-Z_0-9]+(?: [\w.]+)?$/gm) ?? []).map((x) => x.slice(8)))];
    S.programas.push([S.cuadros.length, S.fase, c.lienzo.id, defs.filter((d) => /^(SHADER_NAME|USE_|NUM_|DOUBLE|FLIP|FLAT|OPAQUE|DECODE|TOON|STANDARD|PHYSICAL)/.test(d)).join(" "), t.map((x) => huella(x.replace(/^#define SHADER_NAME.*$/gm, ""))).join("-")]);
    return sigue();
  });

  /* texturas y búferes: lo que se sube y lo que queda en la placa */
  const POR_PUNTO = { 0x1908: 4, 0x1907: 3, 0x8d94: 1, 0x1903: 1, 0x8227: 2, 0x8d99: 4, 0x1902: 4, 0x84f9: 4 };
  const puntos = (formato, clase) => (POR_PUNTO[formato] ?? 4) * (clase === 0x1406 ? 4 : clase === 0x140b ? 2 : 1);
  const ancho = (x) => x?.videoWidth ?? x?.naturalWidth ?? x?.width ?? 0, alto = (x) => x?.videoHeight ?? x?.naturalHeight ?? x?.height ?? 0;
  const llave = (c, donde) => c.atadas.get(`${c.activa}|${donde >= 0x8515 && donde <= 0x851a ? 0x8513 : donde}`);
  envolver("activeTexture", (c, [t], s) => { c.activa = t; return s(); });
  envolver("bindTexture", (c, [d, t], s) => { c.atadas.set(`${c.activa}|${d}`, t); return s(); });
  const guarda = (c, donde, nivel, bytes) => {
    const t = llave(c, donde);
    if (!t) return;
    let m = c.texturas.get(t);
    if (!m) c.texturas.set(t, (m = new Map()));
    m.set(`${donde}|${nivel}`, bytes);
  };
  const sube = (c, bytes) => { c.ahora.tex++; c.ahora.texB += bytes; };
  envolver("texImage2D", (c, a, s) => {
    const corta = a.length <= 6;
    const [w, h, f, k] = corta ? [ancho(a[5]), alto(a[5]), a[3], a[4]] : [a[3], a[4], a[6], a[7]];
    const b = w * h * puntos(f, k);
    guarda(c, a[0], a[1], b);
    if (corta || a[8]) sube(c, b);
    return s();
  });
  envolver("texSubImage2D", (c, a, s) => {
    const corta = a.length <= 7;
    sube(c, corta ? ancho(a[6]) * alto(a[6]) * puntos(a[4], a[5]) : a[4] * a[5] * puntos(a[6], a[7]));
    return s();
  });
  envolver("texStorage2D", (c, a, s) => {
    let b = 0;
    for (let i = 0, w = a[3], h = a[4]; i < a[1]; i++, w = Math.max(1, w >> 1), h = Math.max(1, h >> 1)) b += w * h * (a[2] === 0x881a ? 8 : a[2] === 0x8814 ? 16 : 4);
    guarda(c, a[0], 0, a[0] === 0x8513 ? b * 6 : b);
    return s();
  });
  envolver("texStorage3D", (c, a, s) => { guarda(c, a[0], 0, a[3] * a[4] * a[5] * 4); return s(); });
  envolver("generateMipmap", (c, a, s) => {
    const m = c.texturas.get(llave(c, a[0]));
    if (m) m.set("mapas", (m.get(`${a[0]}|0`) ?? 0) / 3);
    return s();
  });
  envolver("deleteTexture", (c, a, s) => { c.texturas.delete(a[0]); return s(); });
  const cosa = (x) => (typeof x === "number" ? x : x?.byteLength ?? 0);
  envolver("bufferData", (c, a, s) => { const b = cosa(a[1]); c.ahora.buf++; c.ahora.bufB += typeof a[1] === "number" ? 0 : b; return s(); });
  envolver("bufferSubData", (c, a, s) => {
    const x = a[2], uno = x?.BYTES_PER_ELEMENT ?? 1;
    c.ahora.buf++;
    c.ahora.bufB += a[4] ? a[4] * uno : cosa(x) - (a[3] ?? 0) * uno;
    return s();
  });

  /* ---------------------------------------------------------------- los puntos pintados */
  const contar = (c) => {
    const gl = c.gl, w = gl.drawingBufferWidth, h = gl.drawingBufferHeight;
    if (!w || !h || gl.isContextLost()) return 0;
    c.adentro = true;
    const era = {
      p: gl.getParameter(gl.CURRENT_PROGRAM), v: gl.getParameter(gl.VERTEX_ARRAY_BINDING), f: gl.getParameter(gl.DRAW_FRAMEBUFFER_BINDING), l: gl.getParameter(gl.READ_FRAMEBUFFER_BINDING), vp: gl.getParameter(gl.VIEWPORT),
      cc: gl.getParameter(gl.COLOR_CLEAR_VALUE), cm: gl.getParameter(gl.COLOR_WRITEMASK), pb: gl.getParameter(gl.PIXEL_PACK_BUFFER_BINDING), on: [gl.BLEND, gl.DEPTH_TEST, gl.CULL_FACE, gl.SCISSOR_TEST, gl.STENCIL_TEST].map((k) => [k, gl.isEnabled(k)]),
    };
    if (!c.regla) {
      const sh = (tipo, texto) => { const s = gl.createShader(tipo); gl.shaderSource(s, texto); gl.compileShader(s); return s; };
      const p = gl.createProgram();
      gl.attachShader(p, sh(gl.VERTEX_SHADER, "#version 300 es\nvoid main(){ vec2 q = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2)); gl_Position = vec4(q * 2.0 - 1.0, 0.0, 1.0); }"));
      gl.attachShader(p, sh(gl.FRAGMENT_SHADER, "#version 300 es\nprecision lowp float; out vec4 o; void main(){ o = vec4(1.0); }"));
      gl.linkProgram(p);
      c.regla = { p, v: gl.createVertexArray(), b: null };
    }
    if (c.regla.b?.length !== w * h * 4) c.regla.b = new Uint8Array(w * h * 4);
    for (const [k] of era.on) gl.disable(k);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null);
    gl.viewport(0, 0, w, h);
    gl.colorMask(true, true, true, true);
    gl.useProgram(c.regla.p);
    gl.bindVertexArray(c.regla.v);
    gl.enable(gl.STENCIL_TEST);
    gl.stencilOp(gl.KEEP, gl.KEEP, gl.KEEP);
    let total = 0;
    for (let bit = 1; bit <= 64; bit <<= 1) {
      gl.clearColor(0, 0, 0, 1);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.stencilFunc(gl.EQUAL, bit, bit);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, c.regla.b);
      let n = 0;
      for (let i = 0; i < c.regla.b.length; i += 4) if (c.regla.b[i] > 127) n++;
      total += n * bit;
    }
    for (const [k, si] of era.on) (si ? gl.enable : gl.disable).call(gl, k);
    gl.useProgram(era.p);
    gl.bindVertexArray(era.v);
    gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, era.f);
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, era.l);
    gl.bindBuffer(gl.PIXEL_PACK_BUFFER, era.pb);
    gl.viewport(...era.vp);
    gl.clearColor(...era.cc);
    gl.colorMask(...era.cm);
    c.adentro = false;
    return total;
  };
  const limpiarEstencil = (c) => {
    const gl = c.gl;
    c.adentro = true;
    gl.stencilMask(255);
    gl.clearStencil(0);
    gl.clear(gl.STENCIL_BUFFER_BIT);
    c.adentro = false;
  };

  /* ---------------------------------------------------------------- el reloj */
  const RAF = window.requestAnimationFrame.bind(window), pedidos = new Map();
  let virt = reloj(), id = 0, basura = 0, memoria = performance.memory?.usedJSHeapSize ?? 0;
  window.requestAnimationFrame = (f) => { pedidos.set(++id, f); return id; };
  window.cancelAnimationFrame = (x) => void pedidos.delete(x);
  performance.now = () => virt;
  // El que se dibuja espera a la pantalla. Los demás no tienen nada que mostrar y van uno atrás del otro.
  const turno = new MessageChannel();
  const seguir = () => (S.pausa || S.dibuja || !pedidos.size || S.cuadros.length % 8 === 0 ? RAF(cuadro) : turno.port2.postMessage(0));
  turno.port1.onmessage = () => cuadro();
  const cuadro = () => {
    un();
    seguir();
  };
  const un = () => {
    if (S.pausa || !pedidos.size) return;
    const toca = S.cuadros.length % CADA_PINTADOS === 0;
    for (const c of S.lienzos) {
      c.ahora = nuevo();
      c.pinta = toca && c.lienzo.isConnected && !c.gl.isContextLost();
      if (c.pinta) limpiarEstencil(c);
    }
    const ahora = [...pedidos.values()];
    pedidos.clear();
    virt += PASO_MS;
    const t0 = reloj();
    for (const f of ahora) {
      try { f(virt); } catch (e) { S.errores.push(String(e?.stack ?? e).slice(0, 300)); console.error(e); }
    }
    const codigo = reloj() - t0;
    const mem = performance.memory?.usedJSHeapSize ?? 0;
    basura = Math.max(0, mem - memoria);
    memoria = mem;
    const gl = {};
    for (const c of S.lienzos) {
      if (!c.lienzo.isConnected && !c.ahora.llamadas) continue;
      const x = c.ahora;
      const vive = [...c.texturas.values()].reduce((n, m) => n + [...m.values()].reduce((a, b) => a + b, 0), 0);
      gl[c.lienzo.id || c.lienzo.className || "suelto"] = { ...x, w: c.lienzo.width, h: c.lienzo.height, vive, ...(c.pinta ? { pintados: x.llamadas ? contar(c) : 0 } : {}), ...c.pedido, nivel: c.lienzo.dataset.calidad };
      c.pinta = false;
    }
    S.cuadros.push({ fase: S.fase, t: virt, codigo, basura, mem, gl });
    // Las fotos: el show se queda quieto en el cuadro pedido (segundos desde que el juego larga, o desde el golpe) hasta que alguien le saque la foto.
    if (S.fase === "corre" && !S.largo) S.largo = virt;
    if (S.fase === "golpe" && !S.golpeo) S.golpeo = virt;
    const f = S.fotos?.[0];
    if (!f || toca) return;
    if (S.dibuja) S.pausa = !(S.dibuja = false);
    else S.dibuja = !!(f.golpe ? S.golpeo && virt - S.golpeo >= f.s * 1000 : S.largo && virt - S.largo >= f.s * 1000);
  };
  RAF(cuadro);
}

const orden = (xs) => [...xs].sort((a, b) => a - b);
const cuantil = (xs, q) => { const o = orden(xs); return o.length ? o[Math.min(o.length - 1, Math.floor(o.length * q))] : 0; };

/** De los cuadros de `window.__celular`, los números de una fase para un lienzo: la mediana y el peor 5 %. */
export function resumir(cuadros, lienzo) {
  const con = cuadros.map((c) => c.gl[lienzo]).filter((x) => x && x.llamadas > 0);
  if (!con.length) return null;
  const de = (k) => con.map((x) => x[k]);
  const pintados = con.filter((x) => x.pintados !== undefined).map((x) => x.pintados);
  const u = con.at(-1);
  return {
    cuadros: con.length, llamadas: cuantil(de("llamadas"), 0.5), llamadas95: cuantil(de("llamadas"), 0.95), tri: Math.round(cuantil(de("tri"), 0.5)), tri95: Math.round(cuantil(de("tri"), 0.95)),
    pintados: cuantil(pintados, 0.5), pintados95: cuantil(pintados, 0.95), subeTexKB: Math.round(de("texB").reduce((a, b) => a + b, 0) / 1024), subeTexVeces: de("tex").reduce((a, b) => a + b, 0),
    subeBufKB: Math.round(cuantil(de("bufB"), 0.5) / 1024), programas: de("prog").reduce((a, b) => a + b, 0), aparte: cuantil(de("lejos"), 0.5), texturasMB: +(u.vive / 1048576).toFixed(1), tamano: `${u.w}x${u.h}`, nivel: u.nivel, suavizado: u.suavizado, guarda: u.guarda,
  };
}
export const codigoDe = (cuadros) => ({ mediana: +cuantil(cuadros.map((c) => c.codigo), 0.5).toFixed(1), peor5: +cuantil(cuadros.map((c) => c.codigo), 0.95).toFixed(1), basuraKB: Math.round(cuadros.reduce((a, c) => a + c.basura, 0) / Math.max(1, cuadros.length) / 1024), memoriaMB: Math.round(Math.max(0, ...cuadros.map((c) => c.mem)) / 1048576) });
