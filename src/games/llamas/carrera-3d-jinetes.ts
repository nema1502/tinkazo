import { MathUtils, Matrix4, Vector3, type Camera, type Object3D, type Scene } from "three";
import type { Clave } from "../../personajes/clave";
import { clavesDeLista } from "../../personajes/lista";
import { ALTO, ASIENTO, crearGente, posar, type Gente, type Pose } from "../tres/gente/gente";
import type { LugarDeFiesta } from "../tres/fiesta";
import type { RigLlama } from "./carrera-3d-llama";
import type { Corredora3D, Quienes3D } from "./carrera-3d-mapa";

/**
 * La gente de la carrera: cada quien monta su llama, y en las gradas de la meta alientan los que ya quedaron afuera. No hay nadie de relleno: cada
 * muñeco es alguien de la lista, con la cara que tiene ahí.
 *
 * No decide nada: quién corre, quién descansa y cuándo sale del plan. Todos van con el mismo detalle a la misma distancia, y el dorado es de quien
 * ganó, recién con el golpe. La postura es función de la hora. En un equipo justo cambia menos veces por segundo: ahí queda hasta un quinceavo de segundo
 * atrás de la de los demás, y nada más cambia.
 */

/** Cuánto mide quien monta, contra el muñeco entero, y dónde se sienta en el lomo, en unidades de la llama. */
export const TALLA = 0.74;
const LOMO = { x: -3, y: 51.5 };
/** Lo que mide alguien de pie en las gradas, en unidades del mundo. */
export const DE_PIE = 1.95;
/**
 * De frente, cuánto llega quien monta hacia un costado desde los pies de su llama, inclinado y con los brazos abiertos, en unidades de la llama: con esto
 * se abren los postes de la meta. Lo comprueba `carrera-nada-toca.test.ts`.
 */
export const SE_ASOMA = 36;
/** Cuántos segundos después de echarse su llama aparece alguien en las gradas: las gradas están lejos, y llega cuando la cámara ya no la ve. */
const LLEGA = 6;

export interface LugarEnGradas { x: number; y: number; z: number }

export interface Jinetes3D {
  /** Los lugares de las gradas, en el orden en que se ocupan. */
  sentar(lugares: readonly LugarEnGradas[]): void;
  /** Un cuadro. `veLasGradas`: si la cámara llega a verlas. `golpe`: si ya se sabe quién ganó. */
  /** `t` es la hora de las posturas, quieta si se pidió menos movimiento, y `hora` la del juego, que dice quién ya llegó a las gradas. */
  cuadro(e: { t: number; hora?: number; corren: readonly Corredora3D[]; rig(persona: number): RigLlama | undefined; veLasGradas: boolean; campeona: number; golpe: boolean; deFrente: boolean; camara: Camera; alto: number }): void;
  /** Dónde está quien monta, para la fiesta de quien ganó, o null si no se lo ve. */
  donde(persona: number, r: RigLlama | undefined): LugarDeFiesta | null;
  /** Deja de dibujarlo: desde acá lo lleva la fiesta. */
  sacar(persona: number): void;
  /** Mientras dura `pintar` se ve solo a esa persona. */
  sola(persona: number, pintar: () => void): void;
  /** Lo que se dibuja, para la foto de llegada. */
  readonly mallas: readonly Object3D[];
  liviana(on: boolean): void;
  destruir(): void;
}

interface Sala { gente: Gente; quienes: readonly number[]; lugar: Map<number, number>; visto: number[] }

/** Lo que hace con los brazos quien monta, en orden: así cada gesto tiene su número. */
const ARRIBA: readonly Pose[] = ["gana", "aplaude", "lamenta", "saluda"];
/** Cuántos se ven en las gradas en un equipo justo. */
export const GRADAS_JUSTAS = 40;

/**
 * De frente, para qué costado se asoma cada uno: los de una mitad de la pista para un lado y los de la otra para el otro, siempre hacia afuera. Así dos
 * vecinos nunca se inclinan uno contra el otro. Sale del carril y de nada más.
 */
export function ladosDeFrente(corren: readonly Pick<Corredora3D, "persona" | "y">[]): Map<number, -1 | 1> {
  const orden = [...corren].sort((a, b) => a.y - b.y || a.persona - b.persona);
  return new Map(orden.map((c, i) => [c.persona, 2 * i < orden.length - 1 ? -1 : 1]));
}

const NADIE = new Matrix4().makeScale(0, 0, 0);

/** Dónde terminan, en la lista de triángulos, los de las primeras `cuantos` personas: van uno atrás del otro. */
function hastaElDe(gente: Gente, cuantos: number): number {
  const g = gente.malla.geometry, quien = g.getAttribute("quien"), idx = g.getIndex();
  if (!idx || gente.cuantos <= cuantos) return Infinity;
  let a = 0, b = idx.count;
  while (a < b) {
    const m = (a + b) >> 1;
    if (quien.getX(idx.getX(m)) < cuantos) a = m + 1;
    else b = m;
  }
  return a;
}

export function crearJinetes(escena: Scene, q: Quienes3D, liviano: boolean): Jinetes3D {
  const claves = clavesDeLista(q.nombres).map((c, i) => c ?? (`${i + 1}` as Clave));
  const salas: Sala[] = [], de = new Map<number, Sala>();
  let justo = liviano, dorada = -1;
  for (const [k, grupo] of q.grupos.entries()) {
    const quienes = grupo.filter((p) => !de.has(p));
    if (!quienes.length) continue;
    // Las del grupo se ven de lejos y de cerca, hasta el primer plano de quien gana. Las de las tandas, siempre de lejos.
    const gente = crearGente(quienes.map((p) => claves[p] as Clave), k ? { distancia: "muylejos" } : { distancia: "lejos", cambia: true });
    const sala: Sala = { gente, quienes, lugar: new Map(quienes.map((p, i) => [p, i])), visto: quienes.map(() => NaN) };
    for (const p of quienes) de.set(p, sala);
    salas.push(sala);
    escena.add(gente.malla);
  }
  let gradas: { gente: Gente; quienes: { persona: number; desde: number }[]; lugares: LugarEnGradas[]; visto: number[]; hasta: number } | null = null;
  const m = new Matrix4(), giro = new Matrix4(), sacados = new Set<number>(), p3 = new Vector3();

  /** La hora de la postura: cada persona cambia la suya en otro cuadro, y en un equipo justo, menos veces. */
  const compas = (t: number, i: number, veces: number): number => (Math.floor(t * veces + i * 0.618) - i * 0.618) / veces;

  const montar = (s: Sala, c: Corredora3D, r: RigLlama, e: { t: number; campeona: number; golpe: boolean }, haciaDonde: number): void => {
    const i = s.lugar.get(c.persona) as number, kind = c.momento?.kind, p = c.momento?.p ?? 0;
    // Acompaña a medias el cabeceo de la llama, se echa adelante al subir y atrás al caer, y se inclina hacia donde dobla.
    const salta = kind === "salto" || kind === "malsalto" ? 0.3 * Math.cos(Math.PI * MathUtils.clamp(p, 0, 1)) : 0;
    const frena = kind === "piedra" || kind === "plantada" ? 0.35 * Math.sin(Math.PI * MathUtils.clamp(p * 2, 0, 1)) : 0;
    // De frente, el cuello de su llama le tapaba la cara a todos: cada uno se asoma para afuera (`ladosDeFrente`).
    const asoma = haciaDonde * (0.4 + 0.02 * Math.sin(c.andar.fase * Math.PI * 2));
    m.copy(r.cuerpo.matrixWorld).multiply(giro.makeTranslation(LOMO.x, LOMO.y, 0));
    m.multiply(giro.makeRotationZ(-0.5 * r.cuerpo.rotation.z - salta + frena)).multiply(giro.makeRotationX(MathUtils.clamp(c.andar.vira * 1.4, -0.3, 0.3) + asoma));
    m.multiply(giro.makeRotationY(Math.PI / 2)).multiply(giro.makeScale(TALLA, TALLA, TALLA));
    s.gente.montar(i, m);
    const tq = compas(e.t, i, justo ? 15 : 60);
    const gana = e.golpe && c.persona === e.campeona, arriba: Pose | undefined = gana ? "gana" : e.golpe ? "aplaude" : kind === "echada" && p > 1 ? (p < 5 ? "lamenta" : "saluda") : undefined;
    const clave = tq * 8 + (arriba ? (1 + ARRIBA.indexOf(arriba)) / 100 : 0);
    if (s.visto[i] === clave) return;
    s.visto[i] = clave;
    posar(s.gente, "monta", tq, i, arriba ? { arriba } : {});
  };

  return {
    mallas: salas.map((s) => s.gente.malla),
    liviana: (on) => void (justo = on),
    sentar(lugares) {
      const antes = gradas?.gente;
      const quienes = q.afuera.slice(0, lugares.length);
      if (!quienes.length) {
        antes?.destruir();
        return void (gradas = null);
      }
      const gente = crearGente(quienes.map((x) => claves[x.persona] as Clave), { distancia: "muylejos" });
      gente.malla.castShadow = false;
      escena.add(gente.malla);
      gradas = { gente, quienes, lugares: [...lugares], visto: quienes.map(() => NaN), hasta: hastaElDe(gente, GRADAS_JUSTAS) };
      antes?.destruir();
    },
    cuadro(e) {
      const { t, golpe } = e;
      const vistas = new Set<number>(), lados = e.deFrente && !golpe ? ladosDeFrente(e.corren.filter((c) => c.momento?.kind !== "echada")) : null;
      for (const c of e.corren) {
        const s = de.get(c.persona), r = e.rig(c.persona);
        // En la vista de frente las que descansan quedaron allá atrás, y quien las montaba ya está en las gradas.
        if (!s || !r || sacados.has(c.persona) || (e.deFrente && c.momento?.kind === "echada")) continue;
        vistas.add(c.persona);
        montar(s, c, r, e, lados?.get(c.persona) ?? 0);
      }
      const oro = golpe ? e.campeona : -1;
      if (oro !== dorada) {
        for (const [p, si] of [[dorada, false], [oro, true]] as const) de.get(p)?.gente.ganar(de.get(p)?.lugar.get(p) as number, si);
        dorada = oro;
      }
      for (const [k, s] of salas.entries()) {
        const hay = s.quienes.some((p) => vistas.has(p));
        s.gente.malla.visible = hay;
        if (!hay) continue;
        for (const [i, p] of s.quienes.entries()) if (!vistas.has(p)) s.gente.montar(i, NADIE);
        if (!k) s.gente.segun(e.camara, e.alto);
        s.gente.fin();
      }
      if (!gradas) return;
      const { gente, quienes, lugares, visto, hasta } = gradas, hora = e.hora ?? t;
      gente.malla.visible = e.veLasGradas && quienes.some((x) => hora >= x.desde + LLEGA);
      if (!gente.malla.visible) return;
      // Si el equipo empieza a andar justo en el medio de la carrera, los de más atrás se dejan de dibujar.
      gente.malla.geometry.setDrawRange(0, justo ? hasta : Infinity);
      quienes.forEach((x, i) => {
        const l = lugares[i] as LugarEnGradas, esta = hora >= x.desde + LLEGA, tq = esta ? compas(t, i, justo ? 6 : 15) : -1;
        const clave = golpe ? tq + 1e4 : tq;
        if (visto[i] === clave) return;
        visto[i] = clave;
        if (!esta) return gente.montar(i, NADIE);
        gente.poner(i, l.x, l.y, l.z, 0.25 * Math.sin(i * 2.4), DE_PIE / ALTO);
        // Alientan hasta el golpe, y después aplauden a quien ganó.
        posar(gente, golpe ? "aplaude" : i % 3 === 1 ? "saluda" : "alienta", tq, i);
      });
      gente.fin();
    },
    donde(persona, r) {
      if (!r || !de.has(persona)) return null;
      const escala = r.raiz.scale.x * TALLA;
      p3.set(LOMO.x, LOMO.y, 0).applyMatrix4(r.cuerpo.matrixWorld);
      return { x: p3.x, y: p3.y - ASIENTO * escala, z: p3.z, giro: Math.PI / 2, alto: ALTO * escala };
    },
    sacar: (persona) => void sacados.add(persona),
    sola(persona, pintar) {
      const suya = de.get(persona), i = suya?.lugar.get(persona);
      const antes = salas.map((s) => s.gente.malla.visible);
      salas.forEach((s) => void (s.gente.malla.visible = s === suya));
      const guardados = suya && i !== undefined ? suya.gente.soloA(i) : null;
      try {
        pintar();
      } finally {
        guardados?.();
        salas.forEach((s, k) => void (s.gente.malla.visible = antes[k] as boolean));
      }
    },
    destruir() {
      for (const s of salas) s.gente.destruir();
      gradas?.gente.destruir();
      gradas = null;
    },
  };
}
