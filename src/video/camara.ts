/**
 * La cámara del video adentro del cuarto. Los juegos no se enteran: ponen la suya como siempre y, justo antes de dibujar, esta la
 * lleva a otro lado mirando lo mismo.
 */

import { PerspectiveCamera, Scene, Vector3 } from "three";
import type { FiguraDelJuego } from "../games/para-el-video";
import type { Toma } from "./trato";

export type Punto = readonly [x: number, y: number, z: number];
/** Desde dónde mira una cámara, qué mira y su ángulo, en grados. */
export interface Mirada {
  readonly pos: Punto;
  readonly mira: Punto;
  readonly fov: number;
}

const RAD = Math.PI / 180;

/** La toma, alrededor de lo que mira `base`. Con otro lente se aleja o se acerca lo justo para que se vea lo mismo. */
export function llevar({ pos, mira, fov }: Mirada, t: Toma): Mirada {
  const [dx, dy, dz] = [pos[0] - mira[0], pos[1] - mira[1], pos[2] - mira[2]], lejos = Math.hypot(dx, dy, dz) || 1;
  const seVe = 2 * lejos * Math.tan((fov * RAD) / 2) * t.cuadro, radio = seVe / (2 * Math.tan((t.lente * RAD) / 2));
  const a = Math.atan2(dx, dz) + t.gira * RAD, e = t.sube * RAD, [costado, arriba] = t.corre ?? [0, 0];
  // Al costado es a la derecha de la pantalla, sobre el piso.
  const m: Punto = [mira[0] + Math.cos(a) * costado * seVe, mira[1] + arriba * seVe, mira[2] - Math.sin(a) * costado * seVe];
  return { pos: [m[0] + Math.sin(a) * Math.cos(e) * radio, m[1] + Math.sin(e) * radio, m[2] + Math.cos(a) * Math.cos(e) * radio], mira: m, fov: t.lente };
}

/** Alguien en el escenario: dónde está y cuánto mide. */
export interface EnEscena {
  readonly persona: number;
  readonly en: Punto;
  readonly alto: number;
}
const alMedio = (x: readonly number[]): number => [...x].sort((a, b) => a - b)[x.length >> 1] ?? 0;

/** Los que van juntos, sin los que quedaron lejos: los echados, los que ya salieron. */
export function losDelGrupo(todos: readonly EnEscena[]): number[] {
  const c = [0, 1, 2].map((i) => alMedio(todos.map((f) => f.en[i] ?? 0))), lejos = todos.map((f) => Math.hypot(...f.en.map((x, i) => x - (c[i] ?? 0)))), tope = 2.3 * Math.max(alMedio(lejos), alMedio(todos.map((f) => f.alto)));
  return todos.filter((_, i) => (lejos[i] ?? 0) <= tope).map((f) => f.persona);
}

/** Desde dónde se los ve de costado: de frente a la fila que forman, en radianes. De los dos lados, el más cerca de `cerca`. */
export function costadoDe(van: readonly EnEscena[], cerca: number): number {
  const n = van.length || 1, mx = van.reduce((a, f) => a + f.en[0], 0) / n, mz = van.reduce((a, f) => a + f.en[2], 0) / n;
  let xx = 0, zz = 0, xz = 0;
  for (const { en: [x, , z] } of van) {
    xx += (x - mx) ** 2;
    zz += (z - mz) ** 2;
    xz += (x - mx) * (z - mz);
  }
  if (xx + zz < 1e-9) return cerca;
  const a = -0.5 * Math.atan2(2 * xz, xx - zz);
  return a + Math.PI * Math.round((cerca - a) / Math.PI);
}

/** La toma del grupo: mira al medio de todos y no de uno. `aspecto`: el ancho de la imagen, contra su alto. `frente`: desde dónde se cuenta `gira`. */
export function alGrupo(van: readonly EnEscena[], t: Toma, aspecto = 1, frente = 0): Mirada {
  const medio = (i: 0 | 1 | 2): number => { const x = van.map((f) => f.en[i]); return (Math.min(...x) + Math.max(...x)) / 2; }, alto = alMedio(van.map((f) => f.alto)) || 1;
  const mira: Punto = [medio(0), t.grupo === "piso" ? alto * 0.55 : medio(1), medio(2)];
  // De frente y con un lente de 90 grados se ve el doble de lo que hay hasta la cámara: así `cuadro` son figuras.
  const desde = (cuadro: number): Mirada => llevar({ pos: [mira[0] + (Math.sin(frente) * alto) / 2, mira[1], mira[2] + (Math.cos(frente) * alto) / 2], mira, fov: 90 }, { ...t, cuadro }), v = desde(t.cuadro);
  if (!t.entran) return v;
  // Lo lejos que hay que ir para que nadie quede cortado al costado: lo de cada uno, más lo que ya está de cerca.
  const hacia = v.mira.map((x, i) => x - (v.pos[i] ?? 0)), lejos = Math.hypot(...hacia), [ax = 0, , az = 0] = hacia.map((x) => x / lejos), piso = Math.hypot(ax, az) || 1, abre = Math.tan((v.fov * RAD) / 2) * aspecto;
  const hace = Math.max(...van.map((f) => {
    const dx = f.en[0] - v.mira[0], dz = f.en[2] - v.mira[2];
    return (Math.abs((dx * -az + dz * ax) / piso) + f.alto * 0.55) / abre - (dx * ax + dz * az);
  }));
  return desde(Math.max(t.cuadro, Math.min(t.entran, (t.cuadro * hace) / lejos)));
}

/** A mitad de camino entre dos miradas. */
function entreMiradas(a: Mirada, b: Mirada, k: number): Mirada {
  const va = (x: Punto, y: Punto): Punto => [x[0] + (y[0] - x[0]) * k, x[1] + (y[1] - x[1]) * k, x[2] + (y[2] - x[2]) * k];
  return { pos: va(a.pos, b.pos), mira: va(a.mira, b.mira), fov: b.fov };
}

export interface CamaraDelCuarto {
  /** Desde dónde se dibujan los cuadros que siguen. Sin nada, desde donde mira el show. `corte`: empieza otro plano. */
  mirar(toma: Toma | null, corte: boolean): void;
  /** Mientras el juego se adelanta no hace falta dibujarlo. */
  apagar(si: boolean): void;
}

/** Deja puesta la cámara del video en la ventana del cuarto. `figuras`: quienes se ven, en píxeles de la página. */
export function ponerLaCamara(figuras: () => readonly FiguraDelJuego[]): CamaraDelCuarto {
  let toma: Toma | null = null, apagada = false, grupo: ReadonlySet<number> | null = null, frente: number | null = null, iba: Mirada | null = null;
  const miran = new WeakMap<PerspectiveCamera, Vector3>(), mirar = PerspectiveCamera.prototype.lookAt as (this: PerspectiveCamera, x: number, y: number, z: number) => void;
  PerspectiveCamera.prototype.lookAt = function (this: PerspectiveCamera, x: Vector3 | number, y?: number, z?: number): void {
    const v = typeof x === "number" ? new Vector3(x, y ?? 0, z ?? 0) : x.clone();
    miran.set(this, v);
    mirar.call(this, v.x, v.y, v.z);
  };
  const punta = new Vector3(), derecho = new Vector3();
  /** De la pantalla al escenario: donde el rayo toca el piso o, si están en el aire, el plano de lo que mira el show. */
  const enEscena = (c: PerspectiveCamera, mira: Vector3, apoyo: "piso" | "aire"): EnEscena[] => {
    c.getWorldDirection(derecho);
    const delante = derecho.dot(punta.copy(mira).sub(c.position)), alto = Math.max(1, innerHeight);
    return figuras().flatMap((f) => {
      const y = f.y + f.alto * (apoyo === "piso" ? 1 : 0.5);
      punta.set((f.x / Math.max(1, innerWidth)) * 2 - 1, 1 - (y / alto) * 2, 0.5).unproject(c).sub(c.position);
      const k = apoyo === "piso" ? -c.position.y / punta.y : delante / derecho.dot(punta);
      if (!Number.isFinite(k) || k <= 0) return [];
      punta.multiplyScalar(k);
      const lejos = derecho.dot(punta);
      return [{ persona: f.persona, en: [c.position.x + punta.x, c.position.y + punta.y, c.position.z + punta.z] as const, alto: (f.alto / alto) * 2 * lejos * Math.tan((c.fov * RAD) / 2) }];
    });
  };
  // Es lo último que corre antes de dibujar, con la escena ya acomodada.
  Scene.prototype.onBeforeRender = function (this: Scene, _r, _e, c): void {
    this.visible = !apagada;
    // Lo que marca a alguien adentro de un juego no sale en el video.
    for (const x of this.children) if (x.userData["delata"]) x.visible = false;
    const camara = c instanceof PerspectiveCamera ? c : null, mira = camara && miran.get(camara);
    if (apagada || !toma || !camara || !mira) return;
    let v: Mirada | null = null;
    if (toma.grupo) {
      const todos = enEscena(camara, mira, toma.grupo);
      // Quiénes son se decide al empezar el plano: así la cámara no salta si alguien se queda atrás.
      grupo ??= new Set(losDelGrupo(todos));
      const siguen = todos.filter((f) => grupo?.has(f.persona)), juntos = new Set(losDelGrupo(siguen)), van = siguen.filter((f) => juntos.has(f.persona));
      if (toma.deCostado && van.length > 1) {
        // Acompaña a la fila sin apuro: si se cruzan, no pega un salto.
        const va = costadoDe(van, frente ?? 0);
        frente = frente === null ? va : frente + Math.max(-0.05, Math.min(0.05, va - frente));
      }
      if (van.length) v = alGrupo(van, toma, camara.aspect, frente ?? 0);
      // Cuando alguien sale volando el medio cambia de golpe: la cámara llega de a poco.
      if (v && iba) v = entreMiradas(iba, v, 0.25);
      iba = v;
    }
    v ??= llevar({ pos: [camara.position.x, camara.position.y, camara.position.z], mira: [mira.x, mira.y, mira.z], fov: camara.fov }, toma.grupo ? { ...toma, cuadro: 0.7 } : toma);
    camara.clearViewOffset();
    camara.fov = v.fov;
    camara.near = 0.2;
    camara.position.set(...v.pos);
    camara.up.set(0, 1, 0);
    mirar.call(camara, ...v.mira);
    camara.rotateZ((toma.cae ?? 0) * RAD);
    camara.updateProjectionMatrix();
    camara.updateMatrixWorld();
  };
  return {
    mirar(otra, corte) {
      toma = otra;
      if (corte) grupo = frente = iba = null;
    },
    apagar: (si) => void (apagada = si),
  };
}
