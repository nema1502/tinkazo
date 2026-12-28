/**
 * Lo que `scripts/audit-comprension.mjs` corre adentro de la página, antes de que cargue. No toca ningún juego: les da otro reloj y lee lo que quedó
 * dibujado.
 *
 * - **El reloj.** Cada cuadro de juego dura 1/64 s y se corren todos los que la máquina puede, así un show de medio minuto tarda segundos. Desde el
 *   golpe van con ese mismo reloj también las esperas (`setTimeout`) y las animaciones de los estilos: el anuncio de quien ganó se mide en segundos de
 *   verdad, y dos corridas dan lo mismo.
 * - **Durante el juego**, ocho veces por segundo: los nombres del lienzo (dónde, con qué letra, qué opacidad, si perdieron el color), el contador, y
 *   dónde está cada persona según lo que recibió la vista en 3D (`window.__aLaVista`, `src/games/a-la-vista.ts`). Al lado, lo que dice el plan
 *   (`window.__nino.verdad()`).
 * - **Desde el golpe**, en cada cuadro: con qué letra y qué opacidad está escrito cada nombre de quienes ganaron, donde se lo anuncia. En la escena de
 *   una persona es un lienzo, y se escucha lo que se escribe en él. Con varias es una lista de la página. También se anota si ahí se lee a alguien que
 *   no ganó. Si esa escena no se abre queda dicho (`cara`), y la corrida no vale: el cartel del estadio, que sale en su lugar, no es lo que ve la gente.
 *
 * Las opciones viajan en la dirección, que la página no mira: `romper` (`tarde`, `ilegible` o `colado`: rompe el anuncio de verdad, para comprobar que el auditor
 * se da cuenta) y `foto` (en qué segundo del juego, o `g1.5`: a cuánto del golpe, se para y se dibuja, para sacar una captura).
 */
import { crearReconocedor } from "./delatores-nombres.mjs";

/** Cuánto se mira después del golpe, en segundos: la escena fija se cierra sola un poco más tarde. */
export const DESPUES_S = 3;
/** Con `romper=tarde`, cuánto se esconde el nombre. */
export const TARDE_S = 1.3;

/** Corre entera en la página: no usa nada de afuera de su cuerpo. */
function grabar(crearReconocedor, DESPUES_S, TARDE_S) {
  const q = new URLSearchParams(location.search), romper = q.get("romper") ?? "", foto = q.get("foto") ?? "";
  const CUADRO = 1000 / 64, CADA = 8;
  const RAF = window.requestAnimationFrame.bind(window), espera = window.setTimeout.bind(window), noEsperes = window.clearTimeout.bind(window);
  const r1 = (v) => Math.round(v * 10) / 10, r3 = (v) => Math.round(v * 1000) / 1000;
  let virt = 0, id = 0, golpe = null, inicio = null, muestras = 0, dibuja = false, app = null, reconocer = null, anterior = -1;
  const cbs = new Map(), luego = new Map(), animadas = new Map();
  const rec = (window.__comprension = { listo: false, W: innerWidth, H: innerHeight, forma: null, duracion: null, golpe: null, muestras: [], cruce: null, final: null, despues: null, anuncio: [], colados: [], cara: false, fallas: 0, falla: null, errores: 0, error: null });
  const decir = (e) => String((e && e.stack) || e).slice(0, 400), delJuego = (e) => { rec.errores++; rec.error ??= decir(e); };

  /* --------------------------------------------------------------- el reloj */
  performance.now = () => virt;
  window.requestAnimationFrame = (cb) => (cbs.set(++id, cb), id);
  window.cancelAnimationFrame = (x) => void cbs.delete(x);
  window.setTimeout = (fn, ms = 0, ...a) => {
    if (golpe === null || typeof fn !== "function") return espera(fn, ms, ...a);
    luego.set(--anterior, { fn, a, en: virt + Math.max(0, Number(ms) || 0) });
    return anterior;
  };
  window.clearTimeout = (x) => (luego.has(x) ? void luego.delete(x) : noEsperes(x));

  /* ----------------------------------------------------- sin dibujar de más */
  for (const C of [window.WebGL2RenderingContext, window.WebGLRenderingContext]) {
    for (const f of C ? ["drawElements", "drawArrays", "drawElementsInstanced", "drawArraysInstanced"] : []) {
      const suya = C.prototype[f];
      if (suya) C.prototype[f] = function (...a) { return dibuja ? suya.apply(this, a) : undefined; };
    }
  }
  globalThis.__PIXI_APP_INIT__ = (a) => { app = a; };

  /* ------------------------------------------------- el nombre de quien ganó */
  const celular = innerWidth < innerHeight;
  // Entre la letra que se lee de cerca y la que se lee desde el fondo: así lo único que se rompe es leerlo desde el fondo.
  const LETRA_ROTA = celular ? 19 : 38;
  const enTarde = () => romper === "tarde" && golpe !== null && virt - golpe < TARDE_S * 1000;
  let escrito = [], enElLienzo = [];
  const letraDe = (font) => parseFloat(/(\d+(?:\.\d+)?)px/.exec(font)?.[1] ?? "0");
  const P = CanvasRenderingContext2D.prototype, escribir = P.fillText;
  P.fillText = function (s, ...a) {
    if (golpe === null || !this.canvas.classList?.contains("sg-lienzo")) return escribir.call(this, s, ...a);
    if (enTarde()) return undefined;
    const dpr = this.canvas.width / Math.max(1, this.canvas.clientWidth), font = this.font;
    if (romper === "ilegible" && letraDe(font) > LETRA_ROTA * dpr) this.font = font.replace(/\d+(?:\.\d+)?px/, `${LETRA_ROTA * dpr}px`);
    const m = this.getTransform();
    escrito.push({ s: String(s), alfa: this.globalAlpha, px: (letraDe(this.font) * Math.hypot(m.c, m.d)) / dpr });
    escribir.call(this, s, ...a);
    if (this.font !== font) this.font = font;
    return undefined;
  };
  const juntas = (s) => String(s).normalize("NFC").toLowerCase().replace(/\s+/g, "");
  /** El nombre en lo que se escribió en un cuadro, aunque vaya letra por letra o en dos renglones: la letra más chica y la opacidad más baja. */
  const enLoEscrito = (nombre) => {
    let todo = "";
    const de = [];
    escrito.forEach((e, k) => { for (const c of juntas(e.s)) { todo += c; de.push(k); } });
    const n = juntas(nombre), at = todo.lastIndexOf(n);
    if (at < 0) return null;
    const suyas = de.slice(at, at + n.length).map((k) => escrito[k]);
    return [r1(Math.min(...suyas.map((e) => e.px))), r3(Math.min(...suyas.map((e) => e.alfa)))];
  };
  /** Los nombres de la lista que se ven, con de quién son, su letra y su opacidad. */
  const enLaLista = () => {
    const hay = [];
    for (const el of document.querySelectorAll(".sg-todos .pantalla-nombre")) {
      const b = el.getBoundingClientRect(), cs = getComputedStyle(el);
      if (b.width < 2 || cs.visibility === "hidden" || b.x < -1 || b.y < -1 || b.right > innerWidth + 1 || b.bottom > innerHeight + 1) continue;
      let alfa = 1;
      for (let x = el; x; x = x.parentElement) alfa *= Number(getComputedStyle(x).opacity);
      const px = parseFloat(cs.fontSize) * (el.offsetWidth ? b.width / el.offsetWidth : 1);
      hay.push([juntas(el.textContent), [r1(px), r3(alfa)]]);
    }
    return hay;
  };
  /** Todos los textos de una parte del lienzo, con lo que cambia cómo se ven. */
  const textos = (nodo, alfa, tinte, hacer) => {
    if (!nodo || nodo.destroyed || !nodo.visible || nodo.renderable === false) return;
    const a = alfa * (nodo.alpha ?? 1), t = nodo.tint !== undefined && nodo.tint !== 0xffffff ? nodo.tint : tinte;
    if (a < 0.05) return;
    if (typeof nodo.text === "string" && nodo.style) hacer(nodo, a, t);
    else for (const h of nodo.children ?? []) textos(h, a, t, hacer);
  };
  const letraEn = (n) => (parseFloat(String(n.style.fontSize)) || 0) * Math.hypot(n.worldTransform.a, n.worldTransform.b);
  /** El más grande de los que no ganaron que se lee en el anuncio, con su letra y su opacidad. */
  const colado = (names, winners, lista) => {
    // Los de quienes ganaron se sacan primero, enteros: el de otra persona puede ser un pedazo de uno de ellos.
    let resto = escrito.map((e) => juntas(e.s)).join("");
    for (const i of winners) resto = resto.split(juntas(names[i])).join("|");
    const hay = [];
    names.forEach((nombre, i) => {
      const suyo = juntas(nombre);
      if (winners.includes(i) || !suyo || winners.some((g) => juntas(names[g]) === suyo)) return;
      const x = resto.includes(suyo) ? enLoEscrito(nombre) : lista.find(([de]) => de === suyo)?.[1];
      if (x) hay.push([i, ...x]);
    });
    return hay.sort((a, b) => b[1] - a[1])[0] ?? null;
  };
  /** `romper=colado`: alguien que no ganó sale en el anuncio, más grande que nadie. */
  const colar = (names, winners) => {
    const otro = names.find((_, i) => !winners.includes(i)), g = document.querySelector(".sg-gano canvas.sg-lienzo")?.getContext("2d"), uno = document.querySelector(".sg-todos .pantalla-nombre");
    if (g && escrito.length) {
      g.save();
      g.setTransform(1, 0, 0, 1, 0, 0);
      g.globalAlpha = 1;
      g.font = `${200 * (g.canvas.width / Math.max(1, g.canvas.clientWidth))}px sans-serif`;
      g.fillText(otro, 0, g.canvas.height / 2);
      g.restore();
    }
    if (uno && !document.querySelector(".sg-todos [data-colado]")) {
      const suyo = document.createElement("b");
      suyo.className = "pantalla-nombre";
      suyo.dataset.colado = "1";
      suyo.textContent = otro;
      suyo.style.cssText = "position:fixed;left:0;top:40%;font-size:60px;line-height:1;max-width:100vw;opacity:1;animation:none";
      uno.closest(".sg-todos").append(suyo);
    }
  };
  const estilo = document.createElement("style");
  const anunciar = () => {
    if (romper === "tarde") estilo.textContent = enTarde() ? ".sg-todos .pantalla-nombre{visibility:hidden!important}" : "";
    if (romper === "ilegible") estilo.textContent = `.sg-todos .pantalla-nombre{font-size:${LETRA_ROTA}px!important}`;
    if (romper && !estilo.isConnected) document.head.append(estilo);
    const { names, winners } = window.__pose, t = (virt - golpe) / CUADRO / 64;
    if (document.querySelector(".sg-gano, .sg-todos")) rec.cara = true;
    if (romper === "colado") colar(names, winners);
    const lista = enLaLista();
    // La escena no se pinta en todos los cuadros: en los que no, sigue a la vista lo último que se escribió.
    if (escrito.length) enElLienzo = winners.map((i) => enLoEscrito(names[i]));
    rec.anuncio.push([t, ...winners.map((i, k) => enElLienzo[k] ?? lista.find(([de]) => de === juntas(names[i]))?.[1] ?? null)]);
    const otra = colado(names, winners, lista);
    if (otra) rec.colados.push([t, ...otra]);
  };

  /** Los nombres de siempre y, además, los que van con la inicial y un número («Jorge M. 2»). */
  const conIniciales = (nombres, conocido) => (texto) => {
    const i = conocido(texto), [, uno, letra, numero] = /^(\S+) (\S)\. (\d+)$/u.exec(String(texto).trim()) ?? [];
    if (i >= 0 || !uno) return i;
    const suyos = nombres.flatMap((n, k) => (n.startsWith(`${uno} ${letra}`) && n.endsWith(` ${numero}`) ? [k] : []));
    return suyos.length === 1 ? suyos[0] : -1;
  };

  /* ---------------------------------------------------- lo que hay a la vista */
  const claro = (t) => (0.299 * ((t >> 16) & 255) + 0.587 * ((t >> 8) & 255) + 0.114 * (t & 255)) / 255;
  const oscura = (c) => claro(typeof c === "number" ? c : parseInt(String(c).replace("#", ""), 16) || 0) < 0.4;
  const contador = /^\s*(?:QUEDAN?|FALTAN?)\s+(\d+)/iu;
  function leerNombres(m) {
    const mejor = new Map(), capas = (app?.stage?.children ?? []).filter((c) => c.label !== "etiquetas"), otras = (app?.stage?.children ?? []).filter((c) => c.label === "etiquetas");
    for (const capa of [...capas.slice(1, 4), ...otras]) textos(capa, 1, 0xffffff, (n, a, t) => {
      const c = contador.exec(n.text);
      if (c) return void (a >= 0.5 && (m.quedan = Number(c[1])));
      const i = n.text && n.text.length <= 60 ? reconocer(n.text) : -1;
      if (i < 0) return;
      const b = n.getBounds(), px = letraEn(n);
      if (!mejor.has(i) || px * a > mejor.get(i)[4] * mejor.get(i)[5]) mejor.set(i, [i, r1(b.x + b.width / 2), r1(b.y + b.height / 2), r1(b.width), r1(px), r3(a), claro(t) < 0.9 ? 1 : 0, b.x >= 0 && b.y >= 0 && b.x + b.width <= innerWidth && b.y + b.height <= innerHeight ? 1 : 0, oscura(n.style.fill) ? 1 : 0]);
    });
    m.nombres = [...mejor.values()];
  }
  /**
   * Quién está adentro (1) y quién afuera (0), por juego. Quien no aparece no se sabe. Bolillas compara dónde quedaron dibujadas la canica y su dueño. En los
   * demás sale de lo último que la vista recibió para dibujar (el trompo en el ruedo, la ranita en su agujero, el dulce en la mano, la vela, la flor en la
   * copa): si lo recibe bien y lo dibuja mal, acá no se nota.
   */
  const CUERPOS = new Map(Object.entries({
    trompo: ({ entrada: e }) => e.trompos.map((x) => [x.id, x.sale ? 0 : Math.hypot(x.x - e.ruedo.cx, x.y - e.ruedo.cy) <= e.ruedo.r * 1.1 ? 1 : 0]),
    sapo: ({ entrada: e }) => (e.coro.publico?.mesa ?? []).flatMap((i, h) => (e.coro.mesa[h] ? [[i, e.coro.mesa[h].esta ? 1 : 0]] : [])),
    pinata: ({ entrada: e }) => e.ronda.nombres.map((_, i) => [i, e.ronda.sale[i] >= 0 && e.ronda.llega[i] <= e.t ? 0 : 1]),
    guajojo: ({ entrada: e }) => e.gente.map((g, i) => [i, g.hace >= 0 || g.vela < 0.4 ? 0 : 1]),
    toborochi: ({ entrada: e }) => e.flores.map((f, i) => [i, f.suelo || f.cae > 0.15 ? 0 : 1]),
    bolillas: ({ vista, entrada: e }) => (e.plan?.canicas ?? []).flatMap((i, s) => {
      const c = vista.pantallaDe(s), d = vista.pantallaDe(3000 + i);
      // En la mano o sobre su dueño, de la cabeza a las rodillas. En la sal, delante de sus pies, sigue en juego.
      const enLaMano = c && d && Math.abs(c.x - d.x) <= d.alto * 0.5 && c.y + c.alto / 2 >= d.y - d.alto * 0.45 && c.y + c.alto / 2 <= d.y + d.alto * 0.85;
      return c && d ? [[i, enLaMano ? 0 : 1]] : [];
    }),
  }));
  /** Dónde cae cada persona en la pantalla: el medio, lo de arriba y el alto. */
  const LUGAR = new Map(Object.entries({
    trompo: (v, i) => v.pantallaDe(i),
    sapo: (v, i, e) => v.pantallaDe(e.coro.publico?.mesa.indexOf(i) ?? -1),
    pinata: (v, i) => ((p) => p && { x: p.x, y: p.arriba, alto: p.pie - p.arriba })(v.dondeEsta(i)),
    bolillas: (v, i, e) => v.pantallaDe(e.plan?.canicas.indexOf(i) ?? -1),
  }));
  // Lo que viene en la dirección solo se compara: el nombre que se usa es el de esta lista, que son los juegos que acá se saben mirar.
  const pedido = q.get("pose") === "1" ? "race" : q.get("pose");
  const juego = ["race", "sapo", "trompo", "pinata", "wheel", "guajojo", "toborochi", "bolillas"].find((j) => j === pedido);
  function leerCuerpos(m) {
    if (juego === "race") {
      const tres = window.__tres;
      if (tres?.puestos?.length) m.puestos = tres.puestos.map((p) => [p.persona, r3(p.x)]);
      // Cuánto mide una llama en la pista, de la nariz a la cola: el hocico va a 40 del centro, y ella mide 74, un 45 % más grande en 3D.
      const narices = window.__encuadre?.muestras?.at(-1)?.narices, u = celular ? Math.min(innerWidth / 420, innerHeight / 900) : innerHeight / 720;
      if (tres?.puestos?.length && narices) m.cuerpo = r3((Math.max(...narices) / (30 * u) - Math.max(...tres.puestos.map((p) => p.x))) * (74 / 40) * 1.45);
      return;
    }
    const ve = window.__aLaVista?.();
    if (!ve?.vista || !ve.entrada) return;
    if (juego === "wheel") {
      const k = window.__ruleta3d?.gajoBajoLaFlecha, g = ve.entrada.gajos[k];
      if (!g) return;
      const n = ve.entrada.gajos.length, bajo = (ve.entrada.flechas ?? [0]).filter(Number.isInteger).map((f) => (((k + f) % n) + n) % n);
      const leidos = ve.vista.nombresLegibles();
      m.flechas = bajo.map((x) => {
        const gajo = ve.entrada.gajos[x], texto = gajo?.nombre || gajo?.cara || "", l = leidos.filter((y) => y.texto === texto).sort((a, b) => a.y - b.y)[0];
        return [reconocer(texto), l ? r1(l.letraPx) : 0, l ? r3(l.alfa) : 0, l && l.x >= 0 && l.y >= 0 && l.x + l.w <= innerWidth && l.y + l.h <= innerHeight ? 1 : 0, texto, x];
      });
      return;
    }
    const cuerposDe = CUERPOS.get(juego), lugarDe = LUGAR.get(juego) ?? ((v, k) => v.pantallaDe(k));
    m.cuerpos = (cuerposDe ? cuerposDe(ve) : []).map(([i, adentro]) => {
      const p = lugarDe(ve.vista, i, ve.entrada);
      return [i, adentro, p ? r1(p.x) : null, p ? r1(p.y) : null, p ? r1(p.alto) : null];
    });
    // Quién quedó señalado al final, donde nadie se va: la flor que se enciende, la pluma, la estrella.
    if (juego === "toborochi") m.senal = ve.entrada.flores.flatMap((f, i) => (f.brillo > 0 ? [i] : []));
    if (juego === "pinata") m.senal = ve.entrada.ronda.luces.flatMap((l) => (l.estrella && l.para >= 0 ? [l.para] : []));
  }
  /** La hora en segundos desde que arrancó el juego, en cuadros enteros: así dos corridas dan el mismo número, haya tardado lo que haya tardado en abrir. */
  const hora = (ms) => Math.round((ms - (inicio ??= ms)) / CUADRO) / 64;
  function mirar(t) {
    const v = window.__nino.verdad(), m = { t: r3(t), v: hora(virt), adelante: [...v.adelante.quienes], paso: [v.paso.tipo, v.paso.quien ?? -1, r3(v.paso.desde)] };
    leerNombres(m);
    leerCuerpos(m);
    return m;
  }

  /* -------------------------------------------------------------- el show */
  const desdeElGolpe = foto.startsWith("g") ? Number(foto.slice(1)) : null, enElJuego = foto && desdeElGolpe === null ? Number(foto) : null;
  /** Cuánto falta para la foto, en cuadros. */
  const faltaParaLaFoto = (t) => (desdeElGolpe !== null ? (golpe === null ? Infinity : desdeElGolpe * 64 - (virt - golpe) / CUADRO) : enElJuego !== null ? (enElJuego - t) * 64 : Infinity);
  function despuesDelCuadro() {
    const N = window.__nino, t = N ? N.t() : 0;
    if (!N || !window.__pose || !(t > 0)) return;
    reconocer ??= conIniciales(window.__pose.names, crearReconocedor(window.__pose.names));
    rec.forma ??= N.forma;
    rec.duracion ??= N.duracion;
    const falta = faltaParaLaFoto(t);
    if (falta <= 6) dibuja = true;
    if (falta <= 0) return void (rec.listo = true);
    if (golpe === null && document.getElementById("race-canvas")?.dataset.corona !== undefined) {
      golpe = virt;
      // El golpe es lo primero que cae: la luz, el acercamiento o el cartel.
      const { luz = Infinity, zoom = Infinity } = window.__golpe ?? {};
      rec.golpe = hora(Math.min(virt, luz * 1000, zoom * 1000));
      rec.corona = hora(virt);
      rec.final = mirar(t);
      rec.tGolpe = r3(t);
    }
    if (golpe === null) {
      // En una carrera, el cuadro en que alguien cruza: ahí se ve quién llegó primero, y después la foto queda a oscuras.
      if (rec.forma === "carrera" && !rec.cruce && N.verdad().paso.tipo === "gano") rec.cruce = mirar(t);
      if (muestras++ % CADA === 0) rec.muestras.push(mirar(t));
      return;
    }
    anunciar();
    // Quién quedó señalado se termina de encender un instante después del golpe.
    if (!rec.despues && virt - golpe >= 300) {
      rec.despues = {};
      leerCuerpos(rec.despues);
    }
    if (!foto && virt - golpe >= DESPUES_S * 1000) rec.listo = true;
  }
  function cuadro() {
    escrito = [];
    const lote = [...cbs.values()];
    cbs.clear();
    virt += CUADRO;
    if (golpe !== null) {
      for (const [k, x] of [...luego].filter(([, x]) => x.en <= virt).sort((a, b) => a[1].en - b[1].en)) {
        luego.delete(k);
        try { x.fn(...x.a); } catch (e) { delJuego(e); }
      }
      for (const a of document.getAnimations?.() ?? []) {
        if (!animadas.has(a)) {
          animadas.set(a, virt - CUADRO);
          a.pause();
        }
        a.currentTime = virt - animadas.get(a);
      }
    }
    for (const cb of lote) { try { cb(virt); } catch (e) { delJuego(e); } }
    try { despuesDelCuadro(); } catch (e) { rec.fallas++; rec.falla = decir(e); }
  }
  const canal = new MessageChannel(), corre = () => window.__nino && window.__nino.t() > 0;
  function bombear() {
    if (rec.listo) return;
    if (!corre()) {
      // Mientras el juego se arma, al paso de la página: hay cosas que bajan.
      for (let i = 0; i < 20 && cbs.size && !corre(); i++) cuadro();
      return void RAF(bombear);
    }
    const hasta = Date.now() + 24;
    do cuadro(); while (golpe === null && !rec.listo && Date.now() < hasta);
    canal.port2.postMessage(0);
  }
  canal.port1.onmessage = bombear;
  RAF(bombear);
}

export const GUION = `(${grabar.toString()})(${crearReconocedor.toString()}, ${DESPUES_S}, ${TARDE_S})`;
