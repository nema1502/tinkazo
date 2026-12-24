import * as Motor from "../logo-motor";
import type { Lienzo, Preparado, Receta } from "../logo-motor";
import { tx } from "./logo-ventana-textos";

/**
 * El marco de la ventana Tu logo: la placa quieta y la imagen que se mueve abajo, como la foto de perfil. Dibuja, anima y
 * entiende los gestos: arrastrar, dos dedos, la rueda, el pellizco del panel táctil, el doble toque, las flechas del
 * teclado y los botones. No sabe de ventanas ni de archivos: recibe la imagen acomodada y la receta, y avisa cuando algo
 * cambia. Nada lo explica con palabras: las flechas aparecen al tocar el logo, afuera de la placa, y las marcas de centro
 * al mover.
 */

const { ceñir } = Motor;
const suave = (t: number): number => 1 - (1 - ceñir(t, 0, 1)) ** 3;
/** Lo que tarda la primera vez en pasar de como vino a como quedó: enseña que se arregló sola y que se mueve. */
const ENTRADA = 560;
const pc = (n: number): string => n + (document.documentElement.lang === "en" ? "%" : " %");

type Herramienta = "mas" | "menos" | "girar" | "volver";
interface Vis { p: number; q: number; a: number; l: number; x: number; y: number; c: number[]; sin: number; f: number }
interface Dedo { x: number; y: number; b: Caja }
interface Caja { x: number; y: number; w: number; h: number; u: number; cy: number }
interface Gesto { de: Receta; dedos: Map<number, Dedo>; movio: boolean }

export interface OpcionesMarco {
  zona: HTMLElement;
  lienzo: HTMLCanvasElement;
  quieto: () => boolean;
  decir: (t: string) => void;
  alCambiar: (moviendo: boolean) => void;
  /** El primer gesto de mover: las flechas fijas ya enseñaron lo suyo. */
  alMover: () => void;
  /** Un botón del marco: cuenta como algo hecho a mano. */
  alTocar: () => void;
  /** La tecla cero: empezar de nuevo. Sin esto, vuelve a la receta con que salió sola. */
  alVolver?: () => void;
}

export interface Marco {
  cargar(nueva: Preparado<Lienzo> | null, ajustes?: Receta | null, entrar?: boolean): void;
  fijarFlechas(): void;
  soltarFlechas(): void;
  readonly fijas: boolean;
  poner(cambio: Partial<Receta>, dice?: string, o?: { libre?: boolean; golpe?: boolean }): void;
  herramienta(h: Herramienta): void;
  /** Muestra el logo girado unos grados más, sin cambiar nada: lo que se ve mientras se mueve la perilla de enderezar. */
  torcer(grados: number): void;
  redibujar(): void;
  readonly p: Preparado<Lienzo> | null;
  readonly s: Receta | null;
  /** La receta con que salió sola. */
  readonly base: Receta | null;
  readonly igual: boolean;
  readonly moviendo: boolean;
}

/**
 * La receta que llega de afuera (la de Tus logos, guardada en el navegador) con valores que se pueden dibujar: el giro de 0 a
 * 3 y números de verdad. Una dañada o de otra versión no cuelga la ventana: lo que no es un número vuelve a como salió sola.
 */
export function recetaSana(base: Receta, ajustes?: Partial<Receta> | null): Receta {
  const r = { ...base, ...(ajustes ?? {}) };
  const num = (v: unknown, b: number): number => (typeof v === "number" && Number.isFinite(v) ? v : b);
  const g = num(r.giro, base.giro);
  const { aire, esquinas, ...s } = r, sano: Receta = { ...s, giro: ((Math.round(g) % 4) + 4) % 4, zoom: num(r.zoom, base.zoom), x: num(r.x, base.x), y: num(r.y, base.y) };
  if (typeof aire === "number" && Number.isFinite(aire)) sano.aire = ceñir(aire, Motor.AIRES.min, Motor.AIRES.max);
  if (typeof esquinas === "number" && Number.isFinite(esquinas)) sano.esquinas = ceñir(esquinas, Motor.LAS_ESQUINAS.min, Motor.LAS_ESQUINAS.max);
  return sano;
}

export function crearMarco({ zona, lienzo: marco, quieto, decir, alCambiar, alMover, alTocar, alVolver }: OpcionesMarco): Marco {
  let p: Preparado<Lienzo> | null = null, s: Receta | null = null, base: Receta | null = null;
  let raf = 0, entrada = 0, giroTotal = 0, destino: Vis | null = null, gesto: Gesto | null = null, fantasma = 0, activo = false;
  let flechas = 0, ultimoToque = 0, fijas = false, g0 = 0, avisoT = 0, dicho: { zoom: number; x: number; y: number } | null = null;
  let torcido = 0, guias = { x: 0, y: 0 }, tema: { tono: string; magenta: string } | null = null;
  const vis: Vis = { p: 1, q: 0.12, a: 0, l: 1, x: 0, y: 0, c: [255, 255, 255], sin: 0, f: 0 };
  const dedos = new Map<number, Dedo>();
  // Los colores del tema se leen una vez, y otra vez si cambia el tema: no en cada cuadro.
  const colores = (): { tono: string; magenta: string } =>
    (tema ??= { tono: getComputedStyle(zona).getPropertyValue("--lv-tono").trim() || "#f4ead9", magenta: getComputedStyle(zona).getPropertyValue("--magenta").trim() || "#e93d9c" });
  new MutationObserver(() => {
    tema = null;
    dibujar();
  }).observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });

  /* ---------- Medidas ---------- */
  // Con alto de sobra las herramientas van abajo y la placa usa todo el ancho, en dos renglones si de a cuatro no entran (la letra al 200 %).
  // En un celular bajo van a los costados.
  const medir = (): { W: number; H: number; alta: boolean; dos: boolean; w: number; h: number; cy: number } => {
    const W = zona.clientWidth, H = zona.clientHeight, dos = W < 226 && H >= 260, alta = H >= 206, abajo = dos ? 104 : 48;
    return { W, H, alta, dos, w: Math.max(90, W - (alta ? 52 : 132)), h: Math.max(64, H - (alta ? abajo + 44 : 22)), cy: alta ? (H - abajo) / 2 : H / 2 };
  };
  /** Dónde van las herramientas, para la hoja de estilos. */
  const acomodar = (): void => {
    const m = medir();
    zona.classList.toggle("alta", m.alta);
    zona.classList.toggle("dos", m.dos);
  };
  function cajaPlaca(q: number): Caja {
    const m = medir(), e = Math.min(m.w / q, m.h, Math.sqrt((m.w * m.h * 0.8) / q)), w = e * q, h = e;
    return { x: (m.W - w) / 2, y: m.cy - h / 2, w, h, u: Math.min(w, h), cy: m.cy };
  }
  function meta(P: Preparado<Lienzo>, R: Receta): Vis {
    const g = Motor.plano(P, R), W = g.p >= 1 ? g.p : 1, H = g.p >= 1 ? 1 : 1 / g.p, l = Motor.lugar(P, R, W, H);
    return { p: g.p, q: R.forma === "circulo" ? 0.5 : g.sin ? 0.02 : R.esquinas ?? 0.12, a: giroTotal, l: R.giro % 2 ? l.h : l.w, x: R.x, y: R.y, c: g.sin || g.lleno ? vis.c : Motor.aRGB(R.fondo), sin: g.sin ? 1 : 0, f: g.lleno ? 1 : 0 };
  }
  function apuntar({ entrar = false, golpe = false } = {}): void {
    if (!p || !s) return;
    while (((giroTotal % 4) + 4) % 4 !== s.giro) giroTotal++;
    destino = meta(p, s);
    if (entrar || golpe || quieto()) Object.assign(vis, destino, { c: [...destino.c] });
    entrada = entrar && !quieto() ? performance.now() : entrar ? 0 : entrada;
    mover();
  }
  const mover = (): void => {
    if (!raf) raf = requestAnimationFrame(cuadro);
  };

  /* ---------- Dibujar ---------- */
  function cuadro(ahora: number): void {
    raf = 0;
    if (!p || !destino) return;
    let sigue = false;
    for (let i = 0; i < 3; i++) {
      const d = destino.c[i]! - vis.c[i]!;
      if (Math.abs(d) > 0.6) { vis.c[i]! += d * 0.26; sigue = true; } else vis.c[i] = destino.c[i]!;
    }
    for (const k of ["p", "q", "a", "l", "x", "y", "sin", "f"] as const) {
      const d = destino[k] - vis[k];
      if (Math.abs(d) > 0.0012) { vis[k] += d * (gesto && (k === "x" || k === "y" || k === "l") ? 1 : 0.26); sigue = true; } else vis[k] = destino[k];
    }
    if (entrada && ahora - entrada > ENTRADA) entrada = 0;
    dibujar(ahora);
    if (sigue || entrada) mover();
  }
  function dibujar(ahora = performance.now()): void {
    const { W, H, cy: medio } = medir(), dpr = Math.min(3, devicePixelRatio || 1), aw = Math.round(W * dpr), ah = Math.round(H * dpr);
    if (marco.width !== aw || marco.height !== ah) { marco.width = aw; marco.height = ah; }
    const c = marco.getContext("2d");
    if (!c) return;
    c.setTransform(dpr, 0, 0, dpr, 0, 0);
    c.clearRect(0, 0, W, H);
    c.imageSmoothingQuality = "high";
    if (!p || !s) return;
    const P = p, b = cajaPlaca(vis.p), img = Motor.plano(P, s).f, lw = vis.l * b.u, lh = (lw * img.height) / img.width;
    const cx = b.x + b.w / 2 + vis.x * b.u, cy = b.y + b.h / 2 + vis.y * b.u;
    const forma = (): void => { c.beginPath(); Motor.rr(c, b.x, b.y, b.w, b.h, vis.q * b.u); };
    const logo = (al: number): void => {
      c.save();
      c.globalAlpha = al;
      c.translate(cx, cy);
      c.rotate((vis.a * Math.PI) / 2 + (torcido * Math.PI) / 180);
      c.drawImage(Motor.nivel(img, lw * dpr), -lw / 2, -lh / 2, lw, lh);
      c.restore();
    };
    const t = entrada ? ceñir((ahora - entrada) / ENTRADA, 0, 1) : 1, ver = entrada ? suave((t - 0.35) / 0.5) : 1;
    const fondo = vis.f > 0.5 ? "#ffffff" : Motor.aHex(vis.c), hayPlaca = vis.sin < 0.5;
    if (hayPlaca) {
      c.save();
      c.globalAlpha = ver;
      c.shadowColor = "rgba(20,10,30,.24)";
      c.shadowBlur = 18 * dpr;
      c.shadowOffsetY = 4 * dpr;
      forma();
      c.fillStyle = fondo;
      c.fill();
      c.restore();
    }
    // Lo que queda afuera de la placa se ve tenue mientras se mueve: explica el recorte sin decirlo.
    const f = gesto?.movio ? 1 : fantasma;
    if (f > 0.01) logo(0.22 * f);
    c.save();
    forma();
    c.clip();
    c.globalAlpha = ver;
    if (!hayPlaca) {
      // Sin fondo es sin fondo. Solo si ahí el logo se pierde aparece, detrás, el cuadriculado de siempre.
      if (!P.info.propia && P.info.contorno.length && Motor.salva(P.info, colores().tono) < 0.8) {
        const claro = Motor.salva(P.info, Motor.OSCURO) > Motor.salva(P.info, Motor.BLANCO), m = 9;
        c.fillStyle = claro ? "#2b2340" : "#ffffff";
        c.fillRect(b.x, b.y, b.w, b.h);
        c.fillStyle = claro ? "#3a3053" : "#e9e1d4";
        for (let y = 0; y * m < b.h; y++) for (let x = y % 2; x * m < b.w; x += 2) c.fillRect(b.x + x * m, b.y + y * m, m, m);
      }
    } else {
      c.fillStyle = fondo;
      c.fillRect(b.x, b.y, b.w, b.h);
    }
    logo(ver);
    c.restore();
    if (entrada && t < 0.86) {
      // De la imagen como vino al logo acomodado. Enseña dos cosas a la vez: que se acomodó sola y que se mueve.
      const E = P.entera, r = E.width / E.height, m = medir(), h0 = Math.min(m.h, m.w / r), w0 = h0 * r, k = P.caja, todo = img === E;
      const w1 = todo ? lw : lw / (k[2] - k[0]), q = suave(t / 0.8), w = w0 + (w1 - w0) * q, h = w / r;
      const fx = todo ? 0 : (k[0] + k[2]) / 2 - 0.5, fy = todo ? 0 : (k[1] + k[3]) / 2 - 0.5;
      c.save();
      c.beginPath();
      Motor.rr(c, 6, 6, W - 12, H - 12, 12);
      c.clip();
      c.globalAlpha = 1 - suave((t - 0.42) / 0.42);
      c.drawImage(Motor.nivel(E, w * dpr), W / 2 - fx * w * q - w / 2, medio - fy * h * q - h / 2, w, h);
      c.restore();
    }
    // Las marcas de centro van afuera de la placa, dos cortas a cada lado: nunca pasan por encima del logo.
    if (gesto?.movio && (guias.x || guias.y)) {
      const a = 5, L = 13;
      c.strokeStyle = colores().magenta;
      c.lineWidth = 3;
      c.lineCap = "round";
      c.beginPath();
      if (guias.x) {
        const y0 = b.y - a;
        if (y0 > 3) { c.moveTo(W / 2, Math.max(2, y0 - L)); c.lineTo(W / 2, y0); }
        c.moveTo(W / 2, b.y + b.h + a);
        c.lineTo(W / 2, Math.min(H - 2, b.y + b.h + a + L));
      }
      if (guias.y) {
        const x0 = b.x - a;
        if (x0 > 3) { c.moveTo(Math.max(2, x0 - L), medio); c.lineTo(x0, medio); }
        const x1 = b.x + b.w + a;
        if (x1 < W - 3) { c.moveTo(x1, medio); c.lineTo(Math.min(W - 2, x1 + L), medio); }
      }
      c.stroke();
    }
  }
  function flechasEn(): void {
    if (!p || !s) return;
    const b = cajaPlaca(Motor.plano(p, s).p), v = zona.style;
    v.setProperty("--izq", b.x + "px");
    v.setProperty("--der", b.x + b.w + "px");
    v.setProperty("--arr", b.y + "px");
    v.setProperty("--aba", b.y + b.h + "px");
    v.setProperty("--cy", b.cy + "px");
  }
  function desvanecer(): void {
    if (quieto()) return;
    const t0 = performance.now(), f = (n: number): void => {
      fantasma = gesto ? 0 : Math.max(0, 1 - (n - t0) / 260);
      dibujar(n);
      if (fantasma > 0) requestAnimationFrame(f);
    };
    fantasma = 1;
    requestAnimationFrame(f);
  }

  /* ---------- Cambiar ---------- */
  function limitar(): void {
    if (!p || !s || !base) return;
    s.zoom = ceñir(s.zoom, 0.35, 8);
    const t = Motor.tope(p, s, base.zoom);
    s.x = ceñir(s.x, -t.x, t.x) || 0;
    s.y = ceñir(s.y, -t.y, t.y) || 0;
    if (Math.abs(s.x) < 1e-4) s.x = 0;
    if (Math.abs(s.y) < 1e-4) s.y = 0;
  }
  function poner(cambio: Partial<Receta>, dice = "", o: { libre?: boolean; golpe?: boolean } = {}): void {
    if (!p || !s) return;
    Object.assign(s, cambio);
    if (!o.libre) limitar();
    apuntar({ golpe: !!o.golpe });
    alCambiar(!!gesto?.movio);
    if (activo) flechasEn();
    if (dice) decir(dice);
  }
  /** Dice cómo quedó, no qué gesto se hizo: el tamaño o hacia dónde se corrió. Espera a que la mano se quede quieta. */
  function contar(): void {
    clearTimeout(avisoT);
    avisoT = window.setTimeout(() => {
      if (!s) return;
      const z = Math.round(s.zoom * 100), d = dicho ?? { zoom: 1, x: 0, y: 0 }, partes: string[] = [];
      if (z !== Math.round(d.zoom * 100)) partes.push(`${tx("tam")} ${pc(z)}`);
      if (s.x !== d.x || s.y !== d.y) {
        if (!s.x && !s.y) partes.push(tx("centrado"));
        else {
          if (s.x) partes.push(`${pc(Math.round(Math.abs(s.x) * 100))} ${s.x > 0 ? tx("der") : tx("izq")}`);
          if (s.y) partes.push(`${pc(Math.round(Math.abs(s.y) * 100))} ${s.y > 0 ? tx("aba") : tx("arr")}`);
        }
      }
      dicho = { zoom: s.zoom, x: s.x, y: s.y };
      if (partes.length) decir(partes.join(", "));
    }, 450);
  }
  /** El primer gesto: las flechas que estaban fijas para enseñar que se mueve ya no hacen falta. */
  function primerGesto(): void {
    if (fijas) { fijas = false; encender(false); }
    alMover();
  }
  /** Acerca dejando quieto el punto que está abajo del dedo o del puntero. */
  function acercar(k: number, px = 0, py = 0): void {
    if (!s) return;
    const z = ceñir(s.zoom * k, 0.35, 8), q = z / s.zoom;
    s.zoom = z;
    s.x = px + (s.x - px) * q;
    s.y = py + (s.y - py) * q;
  }
  function herramienta(h: Herramienta): void {
    if (!p || !s || !base) return;
    alTocar();
    if (h === "mas" || h === "menos") {
      const z = s.zoom;
      acercar(h === "mas" ? 1.15 : 1 / 1.15);
      if ((z < 0.999 && s.zoom > 1) || (z > 1.001 && s.zoom < 1) || Math.abs(s.zoom - 1) < 0.03) s.zoom = 1;
      poner({});
      contar();
    }
    if (h === "girar") poner({ giro: (s.giro + 1) % 4, x: -s.y, y: s.x }, `${tx("girado")} ${((s.giro + 1) % 4) * 90} ${tx("grados")}`);
    if (h === "volver") {
      poner({ ...base, aire: base.aire, esquinas: base.esquinas }, tx("volver"));
      dicho = { zoom: s.zoom, x: s.x, y: s.y };
    }
  }
  const empujar = (dx: number, dy: number, k = 0.04): void => {
    if (!s) return;
    poner({ x: s.x + dx * k, y: s.y + dy * k });
    contar();
  };

  /* ---------- Gestos ---------- */
  const punto = (e: { clientX: number; clientY: number }): Dedo => {
    const r = marco.getBoundingClientRect(), b = cajaPlaca(p && s ? Motor.plano(p, s).p : 1);
    return { x: (e.clientX - r.left - r.width / 2) / b.u, y: (e.clientY - r.top - b.cy) / b.u, b };
  };
  function encender(si: boolean): void {
    activo = si;
    if (si && p) flechasEn();
    zona.classList.toggle("activa", si);
    clearTimeout(flechas);
    if (si && !fijas) flechas = window.setTimeout(() => encender(false), 4000);
  }
  marco.addEventListener("pointerdown", (e) => {
    if (!p || !s || e.button) return;
    try {
      marco.setPointerCapture(e.pointerId);
    } catch {
      /* un puntero que ya se fue */
    }
    dedos.set(e.pointerId, punto(e));
    entrada = 0;
    gesto = { de: { ...s }, dedos: new Map(dedos), movio: !!gesto?.movio };
  });
  marco.addEventListener("pointermove", (e) => {
    if (!dedos.has(e.pointerId) || !gesto || !p || !s || !base) return;
    dedos.set(e.pointerId, punto(e));
    const a = [...dedos.values()], b = [...gesto.dedos.values()];
    if (a.length !== b.length) {
      // Con un segundo dedo en el medio de un arrastre, el gesto sigue desde donde estaba, sin saltos.
      gesto.dedos = new Map(dedos);
      gesto.de = { ...s };
      return;
    }
    const u = a[0]!.b.u, medio = (L: Dedo[]): { x: number; y: number } => ({ x: L.reduce((t, q) => t + q.x, 0) / L.length, y: L.reduce((t, q) => t + q.y, 0) / L.length });
    const A = medio(a), B = medio(b);
    const D = (L: Dedo[]): number => Math.hypot(L[0]!.x - L[1]!.x, L[0]!.y - L[1]!.y) || 0.01;
    if (!gesto.movio) {
      // Un arrastre empieza a los 4 px: menos es un toque. Con dos dedos, también el pellizco: un temblor no es un gesto.
      if (Math.hypot(A.x - B.x, A.y - B.y) * u < 4 && (a.length < 2 || Math.abs(D(a) - D(b)) * u < 4)) return;
      gesto.movio = true;
      zona.classList.add("moviendo");
      primerGesto();
      encender(false);
    }
    let z = gesto.de.zoom;
    if (a.length > 1) {
      z = ceñir((z * D(a)) / D(b), 0.35, 8);
      if (Math.abs(z - 1) < 0.035) z = 1;
    }
    const q = z / gesto.de.zoom, t = Motor.tope(p, { ...s, zoom: z }, base.zoom), g = { x: 0, y: 0 };
    // El borde de goma: si se empuja más allá del tope avanza un tercio, y al soltar vuelve.
    const goma = (v: number, l: number): number => (Math.abs(v) <= l ? v : Math.sign(v) * (l + (Math.abs(v) - l) * 0.35));
    let x = goma(A.x + (gesto.de.x - B.x) * q, t.x), y = goma(A.y + (gesto.de.y - B.y) * q, t.y);
    // Se imanta al centro a 6 px, en cada eje por separado.
    if (Math.abs(x) * u < 6) { x = 0; g.x = 1; }
    if (Math.abs(y) * u < 6) { y = 0; g.y = 1; }
    if (((g.x && !guias.x) || (g.y && !guias.y)) && typeof navigator.vibrate === "function") navigator.vibrate(6);
    guias = g;
    poner({ zoom: z, x, y }, "", { libre: true });
  });
  function soltar(e: PointerEvent): void {
    const fin = dedos.get(e.pointerId);
    if (!fin || !s) return;
    dedos.delete(e.pointerId);
    if (dedos.size) {
      // Queda un dedo: el gesto sigue desde ahí. Si nada se movió, sigue siendo un toque.
      gesto = { de: { ...s }, dedos: new Map(dedos), movio: !!gesto?.movio };
      return;
    }
    const movio = !!gesto?.movio, de = gesto?.de;
    gesto = null;
    zona.classList.remove("moviendo");
    if (movio) {
      // El navegador se quedó con el gesto, por ejemplo para deslizar la ventana con la letra al 200 %: el logo vuelve a donde estaba.
      if (e.type === "pointercancel" && de) Object.assign(s, de);
      desvanecer();
      poner({});
      contar();
      return;
    }
    if (e.type !== "pointerup") return;
    const ahora = performance.now(), px = fin.x / (fin.b.w / fin.b.u), py = fin.y / (fin.b.h / fin.b.u);
    if (ahora - ultimoToque < 320 && Math.hypot(px, py) < 0.3) {
      // Dos toques en el medio: centrar.
      ultimoToque = 0;
      poner({ x: 0, y: 0, zoom: 1 });
      contar();
      return;
    }
    ultimoToque = ahora;
    // Con las flechas a la vista, un toque en un costado empuja para ese lado: lo mismo que arrastrar, sin arrastrar.
    if (activo && Math.max(Math.abs(px), Math.abs(py)) > 0.3) {
      primerGesto();
      if (Math.abs(px) > Math.abs(py)) empujar(Math.sign(px), 0);
      else empujar(0, Math.sign(py));
    }
    encender(true);
  }
  marco.addEventListener("pointerup", soltar);
  marco.addEventListener("pointercancel", soltar);
  // La rueda se escucha solo sobre el logo. Firefox la manda en renglones y algunos ratones en páginas: todo pasa a puntos.
  marco.addEventListener(
    "wheel",
    (e) => {
      if (!p) return;
      e.preventDefault();
      const q = punto(e), k = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? 100 : 1;
      entrada = 0;
      primerGesto();
      acercar(Math.exp(-e.deltaY * k * (e.ctrlKey ? 0.01 : 0.0016)), ceñir(q.x, -1.5, 1.5), ceñir(q.y, -1, 1));
      poner({});
      contar();
    },
    { passive: false },
  );
  // Safari en una Mac: el pellizco del panel táctil llega como gesto y no como rueda. En un iPhone ya lo atienden los dedos.
  type Pellizco = Event & { scale: number; clientX: number; clientY: number };
  marco.addEventListener("gesturestart", (e) => {
    e.preventDefault();
    if (p && s && dedos.size < 2) { g0 = s.zoom; primerGesto(); }
  });
  marco.addEventListener("gesturechange", (e) => {
    e.preventDefault();
    if (!p || !s || !g0 || dedos.size > 1) return;
    const ev = e as Pellizco, q = punto(ev);
    acercar((g0 * ev.scale) / s.zoom, ceñir(q.x, -1.5, 1.5), ceñir(q.y, -1, 1));
    poner({});
  });
  marco.addEventListener("gestureend", (e) => {
    e.preventDefault();
    if (g0) contar();
    g0 = 0;
  });
  // Mantener apretado no abre el menú de la imagen.
  marco.addEventListener("contextmenu", (e) => e.preventDefault());
  marco.addEventListener("keydown", (e) => {
    if (!p) return;
    const f = ({ ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] } as Record<string, [number, number]>)[e.key];
    if (f) {
      e.preventDefault();
      primerGesto();
      encender(true);
      empujar(f[0], f[1], e.shiftKey ? 0.1 : 0.02);
      return;
    }
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const h = ({ "+": "mas", "=": "mas", "-": "menos", "0": "volver", r: "girar", R: "girar" } as Record<string, Herramienta>)[e.key];
    if (h) {
      e.preventDefault();
      if (h === "volver" && alVolver) alVolver();
      else herramienta(h);
    }
  });
  marco.addEventListener("focus", () => {
    if (p && marco.matches(":focus-visible")) encender(true);
  });

  return {
    cargar(nueva, ajustes, entrar = false) {
      // La imagen anterior ya no se dibuja: sus lienzos se sueltan ya, sin esperar al recolector.
      if (p && p !== nueva) Motor.soltarPreparado(p);
      p = nueva;
      base = nueva ? Motor.nuevo(nueva) : null;
      s = nueva && base ? recetaSana(base, ajustes) : null;
      // Una imagen que llega en pleno arrastre: el gesto de la anterior termina acá, con su marca.
      gesto = null;
      torcido = 0;
      dedos.clear();
      zona.classList.remove("moviendo");
      guias = { x: 0, y: 0 };
      g0 = 0;
      fijas = false;
      encender(false);
      dicho = s && { zoom: s.zoom, x: s.x, y: s.y };
      acomodar();
      if (p && s) {
        giroTotal = s.giro;
        apuntar({ entrar, golpe: !entrar });
      } else {
        entrada = 0;
        dibujar();
      }
    },
    /** Deja las cuatro flechas a la vista hasta el primer gesto: para una foto, o la primera vez en este navegador. */
    fijarFlechas() {
      if (!p) return;
      fijas = true;
      encender(true);
    },
    /** Algo hecho a mano que no es mover (acercar con el botón, la forma, el fondo, Listo): las flechas fijas ya enseñaron lo suyo. */
    soltarFlechas() {
      if (fijas) { fijas = false; encender(false); }
    },
    get fijas() {
      return fijas;
    },
    poner,
    herramienta,
    torcer(grados: number) {
      torcido = grados;
      dibujar();
    },
    redibujar() {
      acomodar();
      if (p) {
        apuntar({ golpe: !entrada });
        if (activo) flechasEn();
      } else dibujar();
    },
    get p() {
      return p;
    },
    get s() {
      return s;
    },
    get base() {
      return base;
    },
    get igual() {
      return !!p && !!s && !!base && Motor.igual(base, s);
    },
    get moviendo() {
      return !!gesto?.movio;
    },
  };
}
