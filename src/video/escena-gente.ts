/**
 * La gente, como la pantalla de elegir personaje de un juego de pelea: primero algunas caras solas y enormes, y después todas en
 * catarata, con cuántos son. Con mucha gente va una muestra: quien ganó siempre está y nada lo distingue de los demás.
 */

import { Color, Group, Mesh, MeshBasicMaterial, MeshLambertMaterial, PerspectiveCamera, PlaneGeometry, Scene, HemisphereLight, DirectionalLight, type BufferGeometry } from "three";
import type { Clave } from "../personajes/clave";
import { colorDePersona } from "../personajes/color";
import { CARAS_EN, CUANTOS_EN, DURA, TODOS_EN } from "./compas";
import { golpeDeLetra } from "./letrero";
import { azar, COLOR, entre01, medidor, medirLugar, mezcla } from "./lienzo";
import { apuntar, tela, temblor, type Plato } from "./plato";
import { TEXTOS_DEL_VIDEO } from "./textos";
import type { Escena, Pincel, SorteoDelVideo } from "./tipos";
import { ALTO_DE_PERSONA, cuerpoDePersona } from "./voxel";

/** Cuántas caras entran en la grilla. */
export const ENTRAN = { vertical: 20, horizontal: 18 };
/** Lo que tarda una carta en llegar desde la cámara hasta su lugar. */
const VUELO = 0.16;

/**
 * Quiénes se ven, mezclados. Están todos los que ganaron y se completa con los demás, elegidos por la ronda. El orden sale solo de
 * la ronda y de la persona: a quien ganó le toca cualquier lugar, igual que a los otros.
 */
export function muestraDe(personas: readonly number[], ganaron: readonly number[], entran: number, semilla: number): number[] {
  const suerte = (i: number, que: number): number => azar(i ^ semilla, que), van = new Set(ganaron.slice(0, entran));
  for (const i of [...personas].sort((a, b) => suerte(a, 101) - suerte(b, 101) || a - b)) if (van.size < entran) van.add(i);
  return [...van].sort((a, b) => suerte(a, 102) - suerte(b, 102) || a - b);
}

/** En cuántas columnas se reparten `n` cartas para que queden lo más grandes posible, y el ancho de cada una. */
function reparto(n: number, zona: { readonly ancho: number; readonly alto: number }, aire: number, alta: number): { readonly columnas: number; readonly w: number } {
  let mejor = { columnas: 1, w: 0 };
  for (let columnas = 1; columnas <= n; columnas++) {
    const filas = Math.ceil(n / columnas), w = Math.min((zona.ancho - aire * (columnas - 1)) / columnas, (zona.alto - aire * (filas - 1)) / filas / alta);
    if (w > mejor.w) mejor = { columnas, w };
  }
  return mejor;
}

export function escenaDeLaGente(s: SorteoDelVideo, p: Plato, caras: readonly (Clave | null)[], cortos: readonly string[]): Escena {
  const m = p.medida, vertical = m.alto > m.ancho, textos = TEXTOS_DEL_VIDEO[s.idioma], semilla = parseInt(s.ronda.randomness.slice(0, 8), 16) | 0;
  // Quien está dos veces en la lista se ve una sola.
  const vistas = new Set<string>(), unicas = s.participantes.flatMap((n, i) => (vistas.has(n) ? [] : (vistas.add(n), [i])));
  const suyo = (i: number): number => unicas.find((j) => s.participantes[j] === s.participantes[i]) ?? i;
  const van = muestraDe(unicas, s.ganaron.map((g) => suyo(g.persona)), vertical ? ENTRAN.vertical : ENTRAN.horizontal, semilla), solas = van.slice(0, CARAS_EN.length);
  const total = s.personas ?? s.participantes.length;

  // Un cuadrito del plató son cuatro píxeles del video, justo en el plano de las cartas.
  const PX = 4, lente = 30, lejos = m.alto / PX / 2 / Math.tan((lente * Math.PI) / 360), camara = new PerspectiveCamera(), escena = new Scene();
  const fondo = new Color(), X = (x: number): number => (x - m.ancho / 2) / PX, Y = (y: number): number => (m.alto / 2 - y) / PX;
  escena.background = fondo;
  escena.add(new HemisphereLight(0xffffff, 0x6a4a9a, 1.7));
  const sol = new DirectionalLight(0xfff4e2, 1.9);
  sol.position.set(-60, 90, 130);
  const contra = new DirectionalLight(0x9b7bff, 1.6);
  contra.position.set(90, 20, 30);
  escena.add(sol, contra);
  const rayas = p.textura(256, 256, (c) => {
    c.fillStyle = "#ffffff";
    c.fillRect(0, 0, 256, 256);
    c.fillStyle = "#d9d3ea";
    for (let i = -8; i < 16; i += 2) {
      c.beginPath();
      c.moveTo(i * 32, 256);
      c.lineTo(i * 32 + 32, 256);
      c.lineTo(i * 32 + 160, 0);
      c.lineTo(i * 32 + 128, 0);
      c.fill();
    }
  });
  const cuerpos = new Map<number, BufferGeometry>(), cuerpoDe = (i: number): BufferGeometry => cuerpos.get(i) ?? cuerpos.set(i, p.guardar(cuerpoDePersona(caras[i] ?? null, "grande"))).get(i) as BufferGeometry;
  const material = tela(p), plano = p.guardar(new PlaneGeometry(1, 1));

  /** Una carta: el color de la persona, su busto adelante y su nombre abajo. Mide `w` por `h` píxeles del video. */
  const carta = (i: number, w: number, h: number): Group => {
    const g = new Group(), color = colorDePersona(caras[i] ?? null), pie = Math.round(h * 0.2), arte = p.textura(256, Math.round((256 * h) / w), (c) => pintarCarta(c, 256, Math.round((256 * h) / w), color, cortos[i] ?? "", pie / h));
    const panel = new Mesh(plano, p.guardar(new MeshBasicMaterial({ map: arte, transparent: true })));
    panel.scale.set(w / PX, h / PX, 1);
    const busto = new Mesh(cuerpoDe(i), material), e = Math.min((w * 0.86) / PX / 48, ((h - pie) * 0.93) / PX / ALTO_DE_PERSONA);
    busto.scale.set(e, e, e * 0.8);
    busto.position.set(0, (-h / 2 + pie) / PX, 3 + 5 * e);
    g.add(panel, busto);
    return g;
  };

  const zona = vertical ? { x: 26, y: m.arriba + 146, ancho: m.ancho - 52, alto: m.alto - m.abajo - m.arriba - 134 } : { x: 470, y: 44, ancho: m.ancho - 510, alto: m.alto - 88 };
  const aire = 10, { columnas, w } = reparto(van.length, zona, aire, 1.2), filas = Math.ceil(van.length / columnas), h = w * 1.2;
  const alto = filas * h + (filas - 1) * aire, y0 = zona.y + (zona.alto - alto) / 2;
  const grilla = van.map((i, k) => {
    const f = Math.floor(k / columnas), enFila = Math.min(columnas, van.length - f * columnas), g = carta(i, w, h);
    g.userData = { x: X(zona.x + zona.ancho / 2 + ((k % columnas) - (enFila - 1) / 2) * (w + aire)), y: Y(y0 + f * (h + aire) + h / 2) };
    escena.add(g);
    return g;
  });
  // Atrás de todas, las mismas rayas a oscuras.
  const fondoDeTodas = new Mesh(plano, p.guardar(new MeshBasicMaterial({ map: rayas, color: "#3a2490" })));
  fondoDeTodas.scale.set((m.ancho / PX) * 1.7, (m.alto / PX) * 1.7, 1);
  fondoDeTodas.position.z = -60;
  escena.add(fondoDeTodas);
  const llegan = Math.min(0.055, 0.5 / Math.max(1, van.length));
  // Las que van solas: el busto enorme sobre rayas de su color.
  const grandes = solas.map((i) => {
    const g = new Group(), raya = new Mesh(plano, p.guardar(new MeshBasicMaterial({ map: rayas, color: colorDePersona(caras[i] ?? null) }))), busto = new Mesh(cuerpoDe(i), p.guardar(new MeshLambertMaterial({ vertexColors: true })));
    raya.scale.set((m.ancho / PX) * 1.5, (m.alto / PX) * 1.5, 1);
    raya.position.z = -26;
    const e = vertical ? (m.ancho * 0.96) / PX / 48 : (m.alto * 0.86) / PX / ALTO_DE_PERSONA;
    busto.scale.setScalar(e);
    busto.position.set(vertical ? 0 : X(430), vertical ? Y(m.alto - m.abajo - 70) : Y(m.alto + 20), 0);
    g.add(raya, busto);
    g.userData = { busto, raya, e };
    escena.add(g);
    return g;
  });
  const hasta = (k: number): number => CARAS_EN[k + 1] ?? TODOS_EN;

  return {
    segundos: DURA.gente,
    dibujar(c, t) {
      const juntos = t >= TODOS_EN, va = juntos ? -1 : Math.min(solas.length - 1, CARAS_EN.filter((en) => t >= en - 1e-6).length - 1), desde = CARAS_EN[va] ?? 0;
      let sacude: readonly [number, number] = [0, 0];
      grandes.forEach((g, k) => {
        g.visible = k === va;
        if (!g.visible) return;
        const { busto, raya, e } = g.userData as { busto: Mesh; raya: Mesh; e: number }, d = t - desde, lado = k % 2 ? 1 : -1, llega = entre01(d / 0.1), sigue = d / (hasta(k) - desde);
        const pasa = d > 0.1 ? 0.09 * Math.exp(-12 * (d - 0.1)) * Math.cos((d - 0.1) * 32) : 0;
        busto.scale.set(e * (1 + pasa + 0.06 * sigue), e * (1 - pasa + 0.06 * sigue), e);
        busto.position.x = (vertical ? 0 : X(430)) + lado * (1 - llega) ** 2 * 190;
        busto.rotation.y = lado * mezcla(0.42, 0.16, sigue);
        busto.rotation.z = lado * -0.05;
        raya.position.x = lado * (d * 60 - 12);
        sacude = temblor(d - 0.08, 3.4, 0.2);
      });
      let golpes = 0;
      fondoDeTodas.visible = juntos;
      fondoDeTodas.position.x = (t - TODOS_EN) * -26;
      grilla.forEach((g, k) => {
        const d = t - TODOS_EN - k * llegan;
        g.visible = juntos && d >= 0;
        if (!g.visible) return;
        const { x, y } = g.userData as { x: number; y: number }, q = entre01(d / VUELO), pasa = d - VUELO, e = pasa > 0 ? 1 + 0.1 * Math.exp(-13 * pasa) * Math.cos(pasa * 34) : 1, salta = t > CUANTOS_EN ? Math.max(0, Math.sin((t - CUANTOS_EN) * 12.6 - k * 0.35)) * 2.4 : 0;
        g.position.set(x * mezcla(0.5, 1, q), y * mezcla(0.5, 1, q) + salta, (1 - q * q) * 210);
        g.rotation.set(0, (1 - q) * (k % 2 ? 0.9 : -0.9), (1 - q) * (k % 2 ? 0.35 : -0.35));
        g.scale.setScalar(e);
        if (pasa > 0 && pasa < 0.09) golpes++;
      });
      fondo.set(juntos ? "#1d1140" : COLOR.noche);
      if (juntos) sacude = t < CUANTOS_EN ? temblor(golpes ? 0.02 : 1, 1.5) : temblor(t - CUANTOS_EN, 4.5, 0.35);
      const vuela = juntos ? (t - TODOS_EN) / (DURA.gente - TODOS_EN) : 0;
      apuntar(camara, [mezcla(-9, 7, vuela) * (juntos ? 1 : 0), 0, lejos * (juntos ? mezcla(1.04, 0.985, vuela) : 1)], [0, 0, 0], lente, 0, sacude);
      p.pintar(c, escena, camara, juntos ? 0.28 : 0.2);

      const i = solas[va];
      if (!juntos && i !== undefined) {
        const n = medirLugar(c, cortos[i] ?? "", { ancho: vertical ? m.ancho - 90 : 640, max: vertical ? 124 : 120, renglones: 2, alto: 250 }), lado = va % 2 ? 1 : -1;
        const x = vertical ? m.ancho / 2 : 900, y = vertical ? m.alto - m.abajo - 60 : m.alto / 2 + 90;
        n.lineas.forEach((linea, j) => golpeDeLetra(c, linea, x, y - (n.lineas.length - 1 - j) * n.px * 1.02, n.px, t - desde - 0.03, { giro: lado * 0.03 }));
        return;
      }
      // Cuántos son: el número pega con su golpe.
      const n = String(total), d = t - TODOS_EN;
      if (vertical) {
        // En un solo renglón, y el número más del doble: Entre 180 personas.
        const mide = medidor(c), AIRE = 0.34, NUMERO = 2.3, todo = mide(textos.entre) + mide(n) * NUMERO + mide(textos.personas(total)) + 2 * AIRE, px = Math.min(62, (m.ancho - 56) / todo), y = m.arriba + 112;
        let x = m.ancho / 2 - (todo * px) / 2;
        const va = (texto: string, veces: number): number => { const w = mide(texto) * px * veces, medio = x + w / 2; x += w + AIRE * px; return medio; };
        const [a, b, e] = [va(textos.entre, 1), va(n, NUMERO), va(textos.personas(total), 1)];
        golpeDeLetra(c, textos.entre, a, y, px, d, {});
        golpeDeLetra(c, textos.personas(total), e, y, px, t - CUANTOS_EN - 0.06, {});
        golpeDeLetra(c, n, b, y, px * NUMERO, t - CUANTOS_EN, { color: COLOR.turquesa, canto: "#0b5e57" });
      } else {
        golpeDeLetra(c, textos.entre, 240, 250, 74, d, {});
        golpeDeLetra(c, n, 240, 410, medirLugar(c, n, { ancho: 380, max: 180, renglones: 1 }).px, t - CUANTOS_EN, { color: COLOR.turquesa, canto: "#0b5e57" });
        golpeDeLetra(c, textos.personas(total), 240, 524, medirLugar(c, textos.personas(total), { ancho: 400, max: 78, renglones: 1 }).px, t - CUANTOS_EN - 0.06, {});
      }
    },
  };
}

/** El dibujo de una carta: el color de la persona con rayas, un marco claro y su nombre abajo. */
function pintarCarta(c: Pincel, w: number, h: number, color: string, nombre: string, pie: number): void {
  const alto = Math.round(h * pie);
  c.beginPath();
  c.roundRect(0, 0, w, h, 20);
  c.clip();
  c.fillStyle = color;
  c.fillRect(0, 0, w, h);
  c.fillStyle = "rgba(255,255,255,.16)";
  for (let i = -h; i < w + h; i += 56) {
    c.beginPath();
    c.moveTo(i, h);
    c.lineTo(i + 24, h);
    c.lineTo(i + 24 + h * 0.5, 0);
    c.lineTo(i + h * 0.5, 0);
    c.fill();
  }
  c.fillStyle = COLOR.noche;
  c.fillRect(0, h - alto, w, alto);
  const n = medirLugar(c, nombre, { ancho: w - 26, max: 40, renglones: 2, alto: alto - 8 }, 800);
  n.lineas.forEach((l, i) => {
    c.font = `800 ${n.px}px system-ui, -apple-system, "Segoe UI", Roboto, sans-serif`;
    c.textAlign = "center";
    c.textBaseline = "middle";
    c.fillStyle = COLOR.crema;
    c.fillText(l, w / 2, h - alto / 2 + (i - (n.lineas.length - 1) / 2) * n.px * 1.04);
  });
  c.strokeStyle = COLOR.crema;
  c.lineWidth = 12;
  c.beginPath();
  c.roundRect(0, 0, w, h, 20);
  c.stroke();
}
