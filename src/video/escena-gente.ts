/**
 * La gente, como la pantalla de elegir personaje de un juego de pelea: primero algunas caras solas y enormes, y después todas en
 * catarata, con cuántos son. Con mucha gente va una muestra donde nada distingue a quien ganó de los demás.
 */

import { Color, DirectionalLight, Group, HemisphereLight, Mesh, MeshBasicMaterial, PerspectiveCamera, Plane, PlaneGeometry, Scene } from "three";
import { posar, type Pose } from "../games/tres/gente/gente";
import type { Clave } from "../personajes/clave";
import { colorDePersona } from "../personajes/color";
import { CARAS_EN, CUANTOS_EN, DURA, TODOS_EN } from "./compas";
import { armarPersona, cortar, type Cuerpo } from "./cuerpos";
import { golpeDeLetra } from "./letrero";
import { azar, COLOR, entre01, medidor, medirLugar, mezcla } from "./lienzo";
import { apuntar, temblor, type Plato } from "./plato";
import { TEXTOS_DEL_VIDEO } from "./textos";
import type { Escena, Pincel, SorteoDelVideo } from "./tipos";

/** Cuántas caras entran en la grilla. */
export const ENTRAN = { vertical: 20, horizontal: 18 };
/** Lo que tarda una carta en llegar desde la cámara hasta su lugar. */
const VUELO = 0.16;
/** En una carta entra de la cintura para arriba: a qué altura la corta su nombre, y cuánto se ve desde ahí, con lugar para un gorro. */
const CINTURA = 13;
const SE_VE = 51;
/** Lo que hace cada una de las que van solas, y lo que hacen en las cartas. */
const SOLAS: readonly Pose[] = ["saluda", "festeja", "senala", "alienta"];
const EN_CARTAS: readonly Pose[] = ["quieto", "saluda", "aplaude", "alienta"];
/** Lo que se adelanta la entrada de una cara sola: en el cuadro del golpe ya está ahí, y el golpe la aplasta. */
const YA_ESTA = 0.1;

/** De quienes ganaron, cuántos salen seguro en la muestra. */
const SEGURO = 3;

/**
 * Quiénes se ven, mezclados. Si ganó una persona, está siempre. Si ganaron varias salen hasta tres, elegidas por la ronda, o las que
 * tocarían por azar si son más: con todas adentro, casi media muestra serían ganadores y verse ahí lo diría. El orden sale solo de
 * la ronda y de la persona, así que a quien ganó le toca cualquier lugar.
 */
export function muestraDe(personas: readonly number[], ganaron: readonly number[], entran: number, semilla: number): number[] {
  const suerte = (i: number, que: number): number => azar(i ^ semilla, que), mezclar = (quienes: Iterable<number>): number[] => [...quienes].sort((a, b) => suerte(a, 101) - suerte(b, 101) || a - b), ganan = new Set(ganaron);
  const caben = Math.min(entran, personas.length), van = new Set(mezclar(ganan).slice(0, Math.max(SEGURO, Math.round((caben * ganan.size) / Math.max(1, personas.length)))));
  // Primero quienes no ganaron. Si no alcanzan para llenar, el resto de quienes sí: ahí están todos.
  for (const i of [...mezclar(personas.filter((x) => !ganan.has(x))), ...mezclar(ganan)]) if (van.size < caben) van.add(i);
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

/** Una carta puesta en su lugar de la grilla. */
interface Carta {
  readonly g: Group;
  readonly quien: Cuerpo;
  readonly corta: Plane;
  readonly x: number;
  readonly y: number;
}

export function escenaDeLaGente(s: SorteoDelVideo, plato: Plato, caras: readonly (Clave | null)[], cortos: readonly string[]): Escena {
  const p = plato.aparte(), m = p.medida, vertical = m.alto > m.ancho, textos = TEXTOS_DEL_VIDEO[s.idioma], semilla = parseInt(s.ronda.randomness.slice(0, 8), 16) | 0;
  // Quien está dos veces en la lista se ve una sola.
  const vistas = new Set<string>(), unicas = s.participantes.flatMap((n, i) => (vistas.has(n) ? [] : (vistas.add(n), [i])));
  const suyo = (i: number): number => unicas.find((j) => s.participantes[j] === s.participantes[i]) ?? i;
  const van = muestraDe(unicas, s.ganaron.map((g) => suyo(g.persona)), vertical ? ENTRAN.vertical : ENTRAN.horizontal, semilla), solas = van.slice(0, CARAS_EN.length);
  const total = s.personas ?? s.participantes.length;

  // Una unidad del plató son cuatro píxeles del video, justo en el plano de las cartas.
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
  const plano = p.guardar(new PlaneGeometry(1, 1));

  /** Una carta: el color de la persona, su muñeco adelante, de la cintura para arriba, y su nombre abajo. Mide `w` por `h` píxeles del video. */
  const carta = (i: number, w: number, h: number): Carta => {
    const g = new Group(), color = colorDePersona(caras[i] ?? null), pie = Math.round(h * 0.2), arte = p.textura(256, Math.round((256 * h) / w), (c) => pintarCarta(c, 256, Math.round((256 * h) / w), color, cortos[i] ?? "", pie / h));
    const panel = new Mesh(plano, p.guardar(new MeshBasicMaterial({ map: arte, transparent: true })));
    panel.scale.set(w / PX, h / PX, 1);
    const quien = armarPersona(p, caras[i] ?? null), e = Math.min((w * 0.96) / PX / 44, ((h - pie) * 0.96) / PX / SE_VE);
    quien.grupo.scale.setScalar(e);
    quien.grupo.position.set(0, (-h / 2 + pie) / PX - CINTURA * e, 12 * e);
    g.add(panel, quien.grupo);
    return { g, quien, corta: new Plane(), x: 0, y: 0 };
  };

  const zona = vertical ? { x: 26, y: m.arriba + 146, ancho: m.ancho - 52, alto: m.alto - m.abajo - m.arriba - 134 } : { x: 470, y: 44, ancho: m.ancho - 510, alto: m.alto - 88 };
  const aire = 10, { columnas, w } = reparto(van.length, zona, aire, 1.2), filas = Math.ceil(van.length / columnas), h = w * 1.2;
  const alto = filas * h + (filas - 1) * aire, y0 = zona.y + (zona.alto - alto) / 2;
  const grilla = van.map((i, k) => {
    const f = Math.floor(k / columnas), enFila = Math.min(columnas, van.length - f * columnas), una = carta(i, w, h);
    escena.add(una.g);
    return { ...una, x: X(zona.x + zona.ancho / 2 + ((k % columnas) - (enFila - 1) / 2) * (w + aire)), y: Y(y0 + f * (h + aire) + h / 2) };
  });
  // Atrás de todas, las mismas rayas a oscuras.
  const fondoDeTodas = new Mesh(plano, p.guardar(new MeshBasicMaterial({ map: rayas, color: "#3a2490" })));
  fondoDeTodas.scale.set((m.ancho / PX) * 1.7, (m.alto / PX) * 1.7, 1);
  fondoDeTodas.position.z = -60;
  escena.add(fondoDeTodas);
  const llegan = Math.min(0.055, 0.5 / Math.max(1, van.length));
  // Las que van solas: enormes, del pecho para arriba, sobre rayas de su color. Lo de abajo queda afuera del cuadro.
  const grandes = solas.map((i) => {
    const g = new Group(), raya = new Mesh(plano, p.guardar(new MeshBasicMaterial({ map: rayas, color: colorDePersona(caras[i] ?? null) }))), quien = armarPersona(p, caras[i] ?? null);
    raya.scale.set((m.ancho / PX) * 1.8, (m.alto / PX) * 1.8, 1);
    raya.position.z = -90;
    const e = vertical ? 4.4 : 3.3;
    quien.grupo.position.set(vertical ? 0 : X(400), Y(m.alto + 24) - (vertical ? 0 : 10 * e), 0);
    g.add(raya, quien.grupo);
    escena.add(g);
    return { g, quien, raya, e };
  });
  const hasta = (k: number): number => CARAS_EN[k + 1] ?? TODOS_EN;

  return {
    segundos: DURA.gente,
    soltar: () => p.soltar(),
    dibujar(c, t) {
      const juntos = t >= TODOS_EN, va = juntos ? -1 : Math.min(solas.length - 1, CARAS_EN.filter((en) => t >= en - 1e-6).length - 1), desde = CARAS_EN[va] ?? 0;
      let sacude: readonly [number, number] = [0, 0];
      grandes.forEach(({ g, quien: { grupo: busto, sala }, raya, e }, k) => {
        g.visible = k === va;
        if (!g.visible) return;
        const d = t - desde, lado = k % 2 ? 1 : -1, sigue = d / (hasta(k) - desde);
        const pasa = 0.13 * Math.exp(-12 * d) * Math.cos(d * 32);
        busto.scale.set(e * (1 + pasa + 0.06 * sigue), e * (1 - pasa + 0.06 * sigue), e);
        busto.rotation.y = lado * mezcla(0.42, 0.16, sigue);
        busto.rotation.z = lado * -0.05;
        raya.position.x = lado * (d * 60 - 12);
        if (sala) {
          posar(sala, SOLAS[k % SOLAS.length] ?? "saluda", t * 1.2 + k, 0, { animo: "fiesta" });
          sala.fin();
        }
        sacude = temblor(d, 3.4, 0.2);
      });
      let golpes = 0;
      fondoDeTodas.visible = juntos;
      fondoDeTodas.position.x = (t - TODOS_EN) * -26;
      grilla.forEach(({ g, quien, corta, x, y }, k) => {
        // Las primeras ya llegaron cuando pega el golpe.
        const d = t - TODOS_EN + VUELO - k * llegan;
        g.visible = juntos && d >= 0;
        if (!g.visible) return;
        const q = entre01(d / VUELO), pasa = d - VUELO, e = pasa > 0 ? 1 + 0.1 * Math.exp(-13 * pasa) * Math.cos(pasa * 34) : 1, salta = t > CUANTOS_EN ? Math.max(0, Math.sin((t - CUANTOS_EN) * 12.6 - k * 0.35)) * 2.4 : 0;
        g.position.set(x * mezcla(0.5, 1, q), y * mezcla(0.5, 1, q) + salta, (1 - q * q) * 210);
        g.rotation.set(0, (1 - q) * (k % 2 ? 0.9 : -0.9), (1 - q) * (k % 2 ? 0.35 : -0.35));
        g.scale.setScalar(e);
        if (quien.sala) {
          posar(quien.sala, EN_CARTAS[(k * 3) % EN_CARTAS.length] ?? "quieto", t + k * 0.37, 0, { animo: "contento" });
          quien.sala.fin();
          cortar(quien, CINTURA, corta);
        }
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
        n.lineas.forEach((linea, j) => golpeDeLetra(c, linea, x, y - (n.lineas.length - 1 - j) * n.px * 1.02, n.px, t - desde + YA_ESTA, { giro: lado * 0.03 }));
        return;
      }
      // Cuántos son: el número pega con su golpe.
      const n = String(total), d = t - TODOS_EN + YA_ESTA;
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
