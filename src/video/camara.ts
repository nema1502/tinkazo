/**
 * La cámara del video adentro del cuarto. Los juegos no se enteran: ponen la suya como siempre y, justo antes de dibujar, esta la
 * lleva a otro lado mirando lo mismo.
 */

import { PerspectiveCamera, Scene, Vector3, type Object3D } from "three";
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

/** Lo más cerca del piso que va la cámara, contra lo lejos que está de lo que mira. */
const DEL_PISO = 0.07;
/** De abajo se mira hasta el ras del piso. Más abajo el piso no se dibuja, y parada la imagen mostraba el borde del escenario y un vacío. */
export function sobreElPiso(v: Mirada): Mirada {
  const [x, y, z] = v.pos, minimo = DEL_PISO * Math.hypot(x - v.mira[0], y - v.mira[1], z - v.mira[2]);
  return y >= minimo ? v : { ...v, pos: [x, minimo, z] };
}

/** Alguien en el escenario: dónde está y cuánto mide. */
export interface EnEscena {
  readonly persona: number;
  readonly en: Punto;
  readonly alto: number;
}
const alMedio = (x: readonly number[]): number => [...x].sort((a, b) => a - b)[x.length >> 1] ?? 0;

/** Los que siguen parados: quien se cae o se va apagando mide cada vez menos, y de tan cerca la cámara terminaría metida adentro. */
export function losParados(todos: readonly EnEscena[]): EnEscena[] {
  const entero = Math.max(...todos.map((f) => f.alto));
  return todos.filter((f) => f.alto >= 0.45 * entero);
}

/** Los que van juntos, sin los que quedaron lejos: los echados, los que ya salieron. */
export function losDelGrupo(todos: readonly EnEscena[]): number[] {
  const c = [0, 1, 2].map((i) => alMedio(todos.map((f) => f.en[i] ?? 0))), lejos = todos.map((f) => Math.hypot(...f.en.map((x, i) => x - (c[i] ?? 0)))), tope = 2.3 * Math.max(alMedio(lejos), alMedio(todos.map((f) => f.alto)));
  return todos.filter((_, i) => (lejos[i] ?? 0) <= tope).map((f) => f.persona);
}

/** La toma puesta sobre el grupo y, si pide que entren todos, cuántas figuras de alto hay que ver para eso. */
function sobreElGrupo(van: readonly EnEscena[], t: Toma, aspecto: number): { desde: (cuadro: number) => Mirada; hacen: number } {
  const medio = (i: 0 | 1 | 2): number => { const x = van.map((f) => f.en[i]); return (Math.min(...x) + Math.max(...x)) / 2; }, alto = alMedio(van.map((f) => f.alto)) || 1;
  const mira: Punto = [medio(0), t.grupo === "piso" ? alto * 0.55 : medio(1), medio(2)];
  // De frente y con un lente de 90 grados se ve el doble de lo que hay hasta la cámara: así `cuadro` son figuras.
  const desde = (cuadro: number): Mirada => llevar({ pos: [mira[0], mira[1], mira[2] + alto / 2], mira, fov: 90 }, { ...t, cuadro }), v = desde(t.cuadro);
  if (!t.entran) return { desde, hacen: t.cuadro };
  // Lo lejos que hay que ir para que nadie quede cortado al costado: lo de cada uno, más lo que ya está de cerca.
  const hacia = v.mira.map((x, i) => x - (v.pos[i] ?? 0)), lejos = Math.hypot(...hacia), [ax = 0, , az = 0] = hacia.map((x) => x / lejos), piso = Math.hypot(ax, az) || 1, abre = Math.tan((v.fov * RAD) / 2) * aspecto;
  const hace = Math.max(...van.map((f) => {
    const dx = f.en[0] - v.mira[0], dz = f.en[2] - v.mira[2];
    return (Math.abs((dx * -az + dz * ax) / piso) + f.alto * 0.55) / abre - (dx * ax + dz * az);
  }));
  return { desde, hacen: (t.cuadro * hace) / lejos };
}

/** La toma del grupo: mira al medio de todos y no de uno. `aspecto`: el ancho de la imagen, contra su alto. */
export function alGrupo(van: readonly EnEscena[], t: Toma, aspecto = 1): Mirada {
  const { desde, hacen } = sobreElGrupo(van, t, aspecto);
  return desde(Math.max(t.cuadro, Math.min(t.entran ?? 0, hacen)));
}

/**
 * Los que entran sin alejarse más de lo que la toma deja: se van sacando los que quedaron más lejos de los demás. Con todos
 * adentro, el medio entre dos que se separaron es un pedazo de piso vacío. Se elige por dónde están, nunca por quiénes son.
 */
export function losQueEntran(van: readonly EnEscena[], t: Toma, aspecto = 1): readonly EnEscena[] {
  let quedan = van;
  while (t.entran && quedan.length > 1 && sobreElGrupo(quedan, t, aspecto).hacen > t.entran + 1e-6) {
    const n = quedan.length, [mx, mz] = ([0, 2] as const).map((i) => quedan.reduce((a, f) => a + f.en[i], 0) / n) as [number, number], lejos = quedan.map((f) => Math.hypot(f.en[0] - mx, f.en[2] - mz));
    // De dos sale siempre el mismo: si no, la cámara iría de uno a otro.
    const sale = n === 2 ? 1 : lejos.indexOf(Math.max(...lejos));
    quedan = quedan.filter((_, i) => i !== sale);
  }
  return quedan;
}

/** La toma puesta sobre una pieza del juego que está en `en` y mide `radio` del medio al borde: `cuadro` son altos de ella. */
export const aLaCosa = (en: Punto, radio: number, t: Toma): Mirada => llevar({ pos: [en[0], en[1], en[2] + radio], mira: en, fov: 90 }, t);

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
  let toma: Toma | null = null, apagada = false, grupo: Set<number> | null = null, iba: Mirada | null = null;
  const miran = new WeakMap<PerspectiveCamera, Vector3>(), mirar = PerspectiveCamera.prototype.lookAt as (this: PerspectiveCamera, x: number, y: number, z: number) => void;
  PerspectiveCamera.prototype.lookAt = function (this: PerspectiveCamera, x: Vector3 | number, y?: number, z?: number): void {
    const v = typeof x === "number" ? new Vector3(x, y ?? 0, z ?? 0) : x.clone();
    miran.set(this, v);
    mirar.call(this, v.x, v.y, v.z);
  };
  const punta = new Vector3(), derecho = new Vector3(), medida = new Vector3();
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
  const alDibujar: Scene["onBeforeRender"] = function (this: Scene, _r, _e, c): void {
    this.visible = !apagada;
    // Lo que marca a alguien adentro de un juego, y lo que de tan cerca lo taparía todo, no sale en el video.
    const cual = toma?.cosa;
    let cosa: Object3D | null = null;
    this.traverse((x) => {
      if (x.userData["fueraDelVideo"]) x.visible = false;
      if (cual && x.userData["figura"] === cual && x.visible) cosa = x;
    });
    const camara = c instanceof PerspectiveCamera ? c : null, mira = camara && miran.get(camara);
    if (apagada || !toma || !camara || !mira) return;
    let v: Mirada | null = null;
    if (toma.grupo) {
      const todos = losParados(enEscena(camara, mira, toma.grupo));
      // Quiénes son se decide al empezar el plano: así la cámara no salta si alguien se queda atrás.
      grupo ??= new Set(losDelGrupo(todos));
      const siguen = todos.filter((f) => grupo?.has(f.persona)), juntos = new Set(losDelGrupo(siguen));
      let van: readonly EnEscena[] = siguen.filter((f) => juntos.has(f.persona));
      const entran = losQueEntran(van, toma, camara.aspect);
      // Quien quedó afuera no vuelve en ese plano: la cámara no va y viene. Con los dos últimos sí, que se acercan para el final.
      if (van.length > 2) for (const f of van) if (!entran.includes(f)) grupo.delete(f.persona);
      van = entran;
      if (van.length) v = alGrupo(van, toma, camara.aspect);
      // Cuando alguien sale volando el medio cambia de golpe: la cámara llega de a poco.
      if (v && iba) v = entreMiradas(iba, v, 0.25);
      iba = v;
    }
    if (cosa) {
      // Lo que mide de fondo: con cada palo la piñata se aplasta de alto y de ancho, y la cámara no late con ella.
      const { matrixWorld } = cosa as Object3D, { x, y, z } = punta.setFromMatrixPosition(matrixWorld);
      v = aLaCosa([x, y, z], medida.setFromMatrixScale(matrixWorld).z, toma);
      // Se hamaca: la cámara la sigue de a poco, y se nota que se mueve.
      if (iba) v = entreMiradas(iba, v, 0.25);
      iba = v;
    }
    v ??= llevar({ pos: [camara.position.x, camara.position.y, camara.position.z], mira: [mira.x, mira.y, mira.z], fov: camara.fov }, toma.grupo || toma.cosa ? { ...toma, cuadro: 0.7 } : toma);
    v = sobreElPiso(v);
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
  // Un juego puede tener algo suyo para ese mismo momento, como el cielo del sapo, que sigue a la cámara. Puesto en su escena taparía lo
  // de acá, y ninguna toma se aplicaba: va después, con la cámara del video ya en su lugar.
  const delJuego = new WeakMap<Scene, Scene["onBeforeRender"]>();
  const conLoDelJuego: Scene["onBeforeRender"] = function (this: Scene, ...x): void {
    alDibujar.apply(this, x);
    delJuego.get(this)?.apply(this, x);
  };
  Object.defineProperty(Scene.prototype, "onBeforeRender", {
    configurable: true,
    get: () => conLoDelJuego,
    set(this: Scene, suyo: Scene["onBeforeRender"]) {
      delJuego.set(this, suyo);
    },
  });
  return {
    mirar(otra, corte) {
      toma = otra;
      if (corte) grupo = iba = null;
    },
    apagar: (si) => void (apagada = si),
  };
}
