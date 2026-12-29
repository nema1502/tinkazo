/**
 * El plató: donde se filma todo lo que no es el juego. Un solo lienzo de WebGL para las tres escenas, con la misma arena, la misma
 * gente y el mismo acabado (el resplandor de las luces y los bordes oscuros). Nada sale de un reloj ni del azar.
 */

import {
  AdditiveBlending, BoxGeometry, BufferGeometry, CanvasTexture, CircleGeometry, ConeGeometry, DirectionalLight, DoubleSide, Float32BufferAttribute, Group, HemisphereLight,
  InstancedMesh, Matrix4, Mesh, MeshBasicMaterial, MeshLambertMaterial, NearestFilter, Object3D, PCFShadowMap, PerspectiveCamera, PlaneGeometry, PointLight, Quaternion, Scene,
  SRGBColorSpace, Vector3, WebGLRenderer, Color,
} from "three";
import type { Vestuario } from "../games/tres/gente/a-medida";
import { crearGente, posar } from "../games/tres/gente/gente";
import type { Clave } from "../personajes/clave";
import { azar, COLOR, entre01, lienzoNuevo } from "./lienzo";
import type { Medida, Pincel } from "./tipos";

type P3 = readonly [x: number, y: number, z: number];

/** Lo que mide un plató se cuenta en las unidades de los muñecos: una persona tiene 56 de alto (`ALTO`). */
export interface Plato {
  readonly medida: Medida;
  /** Con qué ropa va la gente, si el juego del sorteo viste a todos: así quien ganó es el mismo que corrió. */
  readonly vestuario?: Vestuario | undefined;
  /**
   * Dibuja una escena entera en el lienzo del video, con su resplandor (`brillo`, de 0 a 1). `aSalvo`, las puntas de algo que va con sus
   * propios colores, como el logo de una marca: ahí no llegan el resplandor ni los bordes oscuros.
   */
  pintar(c: Pincel, escena: Scene, camara: PerspectiveCamera, brillo?: number, aSalvo?: readonly (readonly [number, number])[] | null): void;
  /** Para el aparato que no llega: sin sombras y con menos puntos. */
  aliviar(): void;
  /** Este mismo plató para una sola escena: lo que ella guarda se suelta con el suyo, sin esperar a que termine el video. */
  aparte(): Plato;
  /** Lo que hay que soltar al terminar. */
  guardar<T extends { dispose(): void }>(x: T): T;
  /** Una textura dibujada a mano. */
  textura(ancho: number, alto: number, dibujar: (c: Pincel) => void, enCuadritos?: boolean): CanvasTexture;
  soltar(): void;
}

export function abrirPlato(medida: Medida, vestuario?: Vestuario): Plato {
  const { ancho, alto } = medida, renderer = new WebGLRenderer({ antialias: true, alpha: false, powerPreference: "high-performance" });
  renderer.setPixelRatio(1);
  renderer.setSize(ancho, alto, false);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = PCFShadowMap;
  // Las cartas cortan a cada persona donde empieza su nombre (`cuerpos.ts`).
  renderer.localClippingEnabled = true;
  // El resplandor: la imagen achicada, solo lo que más brilla, sumada encima.
  const luz = lienzoNuevo(Math.round(ancho / 10), Math.round(alto / 10)), bordes = lienzoNuevo(Math.round(ancho / 4), Math.round(alto / 4)), b = bordes.lienzo;
  const g = bordes.c.createRadialGradient(b.width / 2, b.height / 2, Math.min(b.width, b.height) * 0.42, b.width / 2, b.height / 2, Math.hypot(b.width, b.height) * 0.56);
  g.addColorStop(0, "rgba(10,5,24,0)");
  g.addColorStop(1, "rgba(10,5,24,.78)");
  bordes.c.fillStyle = g;
  bordes.c.fillRect(0, 0, b.width, b.height);
  let aliviado = false;
  /** Dónde se junta lo que hay que soltar: el plató entero tiene la suya, y cada escena que lo pide, otra. */
  const juntar = (alSoltar: () => void): Plato => {
    const basura = new Set<{ dispose(): void }>(), guardar = <T extends { dispose(): void }>(x: T): T => {
      basura.add(x);
      return x;
    };
    return {
      ...comun, guardar,
      aparte() {
        const suyo = juntar(() => undefined);
        guardar({ dispose: () => suyo.soltar() });
        return suyo;
      },
      textura(w, h, dibujar, enCuadritos = false) {
        const { lienzo, c } = lienzoNuevo(w, h);
        dibujar(c);
        const t = new CanvasTexture(lienzo);
        // El dibujo también ocupa: un lienzo que nadie vacía se queda con sus megas hasta que el navegador se acuerde.
        guardar({ dispose() { t.dispose(); lienzo.width = lienzo.height = 0; } });
        t.colorSpace = SRGBColorSpace;
        t.anisotropy = 8;
        if (enCuadritos) t.magFilter = NearestFilter;
        return t;
      },
      soltar() {
        for (const x of basura) x.dispose();
        basura.clear();
        alSoltar();
      },
    };
  };
  const comun: Pick<Plato, "medida" | "vestuario" | "pintar" | "aliviar"> = {
    medida, vestuario,
    pintar(c, escena, camara, brillo = 0.5, aSalvo = null) {
      // Con la placa ocupada el navegador puede soltar la escena: dibujaría en blanco sin decir nada.
      if (renderer.getContext().isContextLost()) throw new Error("la placa de video soltó la escena");
      if (aliviado) escena.traverse((o) => { if (o instanceof DirectionalLight) o.castShadow = false; });
      camara.aspect = ancho / alto;
      camara.updateProjectionMatrix();
      renderer.render(escena, camara);
      c.drawImage(renderer.domElement, 0, 0, ancho, alto);
      if (aSalvo) {
        c.save();
        c.beginPath();
        c.rect(0, 0, ancho, alto);
        aSalvo.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y)));
        c.closePath();
        c.clip("evenodd");
      }
      if (brillo > 0) resplandor(c, renderer.domElement, luz, medida, brillo);
      c.imageSmoothingEnabled = true;
      c.drawImage(b, 0, 0, ancho, alto);
      if (aSalvo) c.restore();
      c.imageSmoothingEnabled = false;
    },
    aliviar() {
      aliviado = true;
      renderer.setPixelRatio(0.6);
    },
  };
  return juntar(() => {
    renderer.dispose();
    renderer.forceContextLoss();
    for (const { lienzo } of [luz, bordes]) lienzo.width = lienzo.height = 0;
  });
}

/** Suma encima lo que más brilla de una imagen, borroso. Con lienzos y no con filtros, que no todos los navegadores tienen. */
export function resplandor(c: Pincel, de: HTMLCanvasElement, chico: ReturnType<typeof lienzoNuevo>, { ancho, alto }: Medida, fuerza: number): void {
  const { lienzo, c: l } = chico;
  l.globalCompositeOperation = "copy";
  l.imageSmoothingEnabled = true;
  l.drawImage(de, 0, 0, lienzo.width, lienzo.height);
  // Multiplicada por ella misma, lo que no brilla se apaga.
  l.globalCompositeOperation = "multiply";
  l.drawImage(lienzo, 0, 0);
  l.drawImage(lienzo, 0, 0);
  c.save();
  c.globalCompositeOperation = "lighter";
  c.imageSmoothingEnabled = true;
  c.imageSmoothingQuality = "high";
  c.globalAlpha = fuerza;
  c.drawImage(lienzo, 0, 0, ancho, alto);
  c.restore();
}

/* ------------------------------------------------------------------- la arena */

export interface Arena {
  readonly escena: Scene;
  /** La luz de adelante, para apagarla o encenderla. */
  readonly foco: DirectionalLight;
  readonly contra: PointLight;
  /** Todo lo que se mueve solo. `fuerza` va de 0 a 1: cuánto se mueven y brillan las luces. */
  mover(t: number, fuerza: number): void;
}

/** El tejido del piso, en rombos escalonados como los del aguayo. */
const ROMBO = ["...a...", "..aba..", ".abcba.", "abcdcba", ".abcba.", "..aba..", "...a..."];

export function armarArena(p: Plato, o: { readonly cenit: string; readonly medio: string; readonly horizonte: string; readonly piso: string; readonly haces: readonly string[] }): Arena {
  const escena = new Scene();
  escena.background = p.textura(8, 512, (c) => {
    const g = c.createLinearGradient(0, 0, 0, 512);
    for (const [k, color] of [[0, o.cenit], [0.42, o.medio], [0.62, o.horizonte], [0.7, o.medio], [1, o.cenit]] as const) g.addColorStop(k, color);
    c.fillStyle = g;
    c.fillRect(0, 0, 8, 512);
  });
  escena.add(new HemisphereLight(0xbfb2ff, 0x5a2a6e, 1.5));
  const foco = new DirectionalLight(0xfff2dd, 2.3);
  foco.position.set(-120, 260, 240);
  foco.castShadow = true;
  foco.shadow.mapSize.set(1024, 1024);
  Object.assign(foco.shadow.camera, { left: -260, right: 260, top: 260, bottom: -160, near: 10, far: 800 });
  foco.shadow.bias = -0.002;
  foco.shadow.normalBias = 0.6;
  p.guardar(foco);
  const contra = new PointLight(new Color(o.haces[0] ?? "#ffffff"), 90_000, 0, 2);
  contra.position.set(0, 150, -170);
  escena.add(foco, contra);

  const piso = new Mesh(p.guardar(new CircleGeometry(520, 64)), p.guardar(new MeshLambertMaterial({ map: p.textura(2048, 2048, (c) => {
    c.scale(2, 2);
    const g = c.createRadialGradient(512, 512, 0, 512, 512, 512);
    g.addColorStop(0, o.piso);
    g.addColorStop(0.55, o.medio);
    g.addColorStop(1, o.cenit);
    c.fillStyle = g;
    c.fillRect(0, 0, 1024, 1024);
    // Aros de rombos, cada uno en su color.
    const colores: Readonly<Record<string, string>> = { a: COLOR.magenta, b: COLOR.naranja, c: COLOR.turquesa, d: COLOR.crema };
    for (const [radio, cuantos, u] of [[150, 18, 6], [262, 30, 6], [400, 44, 7]] as const) for (let i = 0; i < cuantos; i++) {
      c.save();
      c.translate(512, 512);
      c.rotate((i / cuantos) * Math.PI * 2);
      c.globalAlpha = 0.78;
      ROMBO.forEach((fila, y) => [...fila].forEach((q, x) => {
        const color = colores[q];
        if (!color) return;
        c.fillStyle = color;
        c.fillRect((x - 3.5) * u, radio + (y - 3.5) * u, u, u);
      }));
      c.restore();
    }
    c.strokeStyle = "rgba(246,239,226,.35)";
    c.lineWidth = 3;
    for (const r of [112, 200, 330, 470]) {
      c.beginPath();
      c.arc(512, 512, r, 0, Math.PI * 2);
      c.stroke();
    }
  }, true) })));
  piso.rotation.x = -Math.PI / 2;
  piso.receiveShadow = true;
  escena.add(piso);

  // Los haces de luz, que barren desde atrás.
  const cono = p.guardar(new ConeGeometry(46, 620, 20, 1, true));
  cono.translate(0, -310, 0);
  const degrade = p.textura(4, 128, (c) => {
    const g = c.createLinearGradient(0, 0, 0, 128);
    g.addColorStop(0, "#ffffff");
    g.addColorStop(0.5, "#555555");
    g.addColorStop(1, "#000000");
    c.fillStyle = g;
    c.fillRect(0, 0, 4, 128);
  });
  const haces = Array.from({ length: 8 }, (_, i) => {
    const m = new Mesh(cono, p.guardar(new MeshBasicMaterial({ color: o.haces[i % o.haces.length], map: degrade, transparent: true, blending: AdditiveBlending, depthWrite: false, side: DoubleSide, opacity: 0.2 })));
    m.position.set((i - 3.5) * 92, 400, -330 - (i % 2) * 40);
    escena.add(m);
    return m;
  });
  // Las chispas que flotan, siempre las mismas.
  const chispas = new InstancedMesh(p.guardar(new BoxGeometry(1, 1, 1)), p.guardar(new MeshBasicMaterial({ transparent: true, blending: AdditiveBlending, depthWrite: false })), 90), d = new Object3D(), color = new Color();
  for (let i = 0; i < 90; i++) chispas.setColorAt(i, color.set(o.haces[i % o.haces.length] ?? "#ffffff"));
  chispas.frustumCulled = false;
  p.guardar(chispas);
  escena.add(chispas);
  return {
    escena, foco, contra,
    mover(t, fuerza) {
      haces.forEach((h, i) => {
        h.rotation.set(0.62 + 0.16 * Math.sin(t * 1.1 + i), 0, 0.42 * Math.sin(t * (0.9 + 0.13 * i) + i * 1.9));
        (h.material as MeshBasicMaterial).opacity = (0.1 + 0.3 * fuerza) * (0.7 + 0.3 * Math.sin(t * 5 + i * 2));
      });
      for (let i = 0; i < 90; i++) {
        d.position.set((azar(i, 71) - 0.5) * 560 + Math.sin(t + i) * 8, (azar(i, 72) * 300 + t * (8 + 26 * azar(i, 73))) % 300, (azar(i, 74) - 0.6) * 460);
        d.rotation.set(t + i, t * 1.3 + i, 0);
        d.scale.setScalar(0.8 + 2.2 * azar(i, 75) * (0.5 + 0.5 * Math.sin(t * 4 + i)));
        d.updateMatrix();
        chispas.setMatrixAt(i, d.matrix);
      }
      chispas.instanceMatrix.needsUpdate = true;
    },
  };
}

/* ------------------------------------------------------------------- la gente */

export interface LugarDeLaGente {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  /** Cuánto mide, contra una persona de verdad. */
  readonly talla: number;
  /** Cuánto queda en penumbra, de 0 a 1: los de atrás, más. */
  readonly penumbra: number;
}

/**
 * El público, en 3D: cada quien con su muñeco, una sola vez. Se llenan primero los lugares de adelante, del medio para afuera. Si sobran
 * quedan vacíos: nadie va de relleno. `mover`: `salta` es cuándo pasó algo, y desde ahí festejan. `mira`: lo que siguen con la cabeza.
 */
export function armarGente(p: Plato, caras: readonly (Clave | null)[], lugares: readonly LugarDeLaGente[], salvo: Iterable<number> = []): { readonly grupo: Group; mover(t: number, salta: number, fuerza?: number, mira?: P3): void } {
  const grupo = new Group(), fuera = new Set([...salvo].map((i) => caras[i])), quienes = [...new Set(caras)].filter((k): k is Clave => k !== null && !fuera.has(k)).slice(0, lugares.length);
  if (!quienes.length) return { grupo, mover: () => undefined };
  const puestos = [...lugares].sort((a, b) => b.z - a.z || Math.abs(a.x) - Math.abs(b.x)).slice(0, quienes.length), sala = p.guardar(crearGente(quienes, { distancia: "lejos", vestuario: p.vestuario }));
  sala.malla.castShadow = false;
  puestos.forEach((l, i) => sala.oscurecer(i, l.penumbra));
  grupo.add(sala.malla);
  return {
    grupo,
    mover(t, salta, fuerza = 1, mira) {
      puestos.forEach((l, i) => {
        const pasa = t - salta - azar(i, 51) * 0.14, festeja = pasa > 0, vuela = festeja ? Math.abs(Math.sin(pasa * (6.6 + azar(i, 52)))) * 9 * fuerza * l.talla : 0;
        sala.poner(i, l.x, l.y + vuela, l.z, -l.x * 0.0011, l.talla);
        posar(sala, festeja ? "festeja" : i % 3 ? "alienta" : "aplaude", t + 3, i, { ...(festeja && { desde: "alienta", k: entre01(pasa / 0.18) }), ...(mira && { mira, atento: 0.8 }) });
      });
      sala.fin();
    },
  };
}

/* ------------------------------------------------------------------- los papelitos y el golpe en el piso */

const PAPELES = [COLOR.amarillo, "#fff6e9", COLOR.amarillo, COLOR.magenta, COLOR.turquesa, COLOR.lila, COLOR.naranja];

/** Los papelitos, en tres profundidades: atrás, al medio y casi pegados a la cámara. Salen todos de un golpe y después caen. */
export function armarPapelitos(p: Plato, cuantos: number): { readonly malla: InstancedMesh; mover(t: number): void } {
  const malla = new InstancedMesh(p.guardar(new PlaneGeometry(6, 4)), p.guardar(new MeshBasicMaterial({ side: DoubleSide })), cuantos), d = new Object3D(), color = new Color();
  for (let i = 0; i < cuantos; i++) malla.setColorAt(i, color.set(PAPELES[i % PAPELES.length] ?? "#ffffff"));
  malla.frustumCulled = false;
  p.guardar(malla);
  return {
    malla,
    mover(t) {
      malla.visible = t >= 0;
      if (!malla.visible) return;
      for (let i = 0; i < cuantos; i++) {
        const plano = i % 3, a = azar(i, 81) * Math.PI * 2, v = 90 + azar(i, 82) * 190, aire = 1 - Math.exp(-2.4 * Math.max(0, t));
        const z = [-120, 20, 190][plano] ?? 0, ancho = [330, 210, 90][plano] ?? 200;
        // Los de adelante van por los costados: ninguno tapa una cara.
        const lado = azar(i, 83) - 0.5, de = lado + (plano === 2 ? Math.sign(lado) * 0.7 : 0);
        const x = Math.cos(a) * v * aire * (plano === 2 ? 0.5 : 1) + de * ancho * aire + Math.sin(t * 2.2 + i) * 7;
        const sube = 40 + (120 + azar(i, 84) * 190) * aire, y = t < 0 ? -500 : sube - 12 * t * t - t * (24 + 30 * azar(i, 85)) + (azar(i, 86) < 0.4 ? 90 : 0);
        d.position.set(x, y, z + (azar(i, 87) - 0.5) * 80);
        d.rotation.set(t * (3 + azar(i, 88) * 5) + i, t * 2 + i, azar(i, 89) * 6);
        d.scale.setScalar(plano === 2 ? 0.45 : 1);
        d.updateMatrix();
        malla.setMatrixAt(i, d.matrix);
      }
      malla.instanceMatrix.needsUpdate = true;
    },
  };
}

/** Lo que salta cuando algo pega en el piso: la onda que se abre y los cascotes. `k` va de 0 a 1. */
export function armarGolpe(p: Plato, color: string): { readonly grupo: Group; mover(x: number, z: number, k: number, fuerza?: number): void } {
  const grupo = new Group(), onda = new Mesh(p.guardar(anillo()), p.guardar(new MeshBasicMaterial({ color, transparent: true, blending: AdditiveBlending, depthWrite: false, side: DoubleSide })));
  const N = 70, cascotes = new InstancedMesh(p.guardar(new BoxGeometry(1, 1, 1)), p.guardar(new MeshLambertMaterial({ color: 0xffffff })), N), m = new Matrix4(), q = new Quaternion(), eje = new Vector3(0.6, 0.7, 0.4).normalize(), en = new Vector3(), talla = new Vector3(), tinta = new Color();
  for (let i = 0; i < N; i++) cascotes.setColorAt(i, tinta.set(i % 3 ? COLOR.crema : color));
  cascotes.frustumCulled = false;
  p.guardar(cascotes);
  grupo.add(onda, cascotes);
  return {
    grupo,
    mover(x, z, k, fuerza = 1) {
      grupo.visible = k > 0 && k < 1;
      if (!grupo.visible) return;
      onda.position.set(x, 1.2, z);
      onda.scale.setScalar((20 + 250 * (1 - (1 - k) ** 3)) * fuerza);
      (onda.material as MeshBasicMaterial).opacity = (1 - k) ** 1.4;
      for (let i = 0; i < N; i++) {
        const a = azar(i, 91) * Math.PI * 2, r = (24 + 150 * azar(i, 92) * (1 - (1 - k) ** 2)) * fuerza, sube = (50 + 170 * azar(i, 93)) * fuerza;
        en.set(x + Math.cos(a) * r, Math.max(1, 4 * sube * k * (1 - k)), z + Math.sin(a) * r);
        m.compose(en, q.setFromAxisAngle(eje, k * 14 + i), talla.setScalar((2 + 7 * azar(i, 94)) * (1 - k) * fuerza));
        cascotes.setMatrixAt(i, m);
      }
      cascotes.instanceMatrix.needsUpdate = true;
    },
  };
}

/** Un aro en el piso, de radio 1, que se apaga hacia adentro. */
function anillo(): BufferGeometry {
  const pos: number[] = [], N = 64;
  for (let i = 0; i < N; i++) {
    const [a, b] = [(i / N) * Math.PI * 2, ((i + 1) / N) * Math.PI * 2], P = (r: number, w: number): number[] => [Math.cos(w) * r, 0, Math.sin(w) * r];
    pos.push(...P(0.86, a), ...P(1, b), ...P(1, a), ...P(0.86, a), ...P(0.86, b), ...P(1, b));
  }
  const g = new BufferGeometry();
  g.setAttribute("position", new Float32BufferAttribute(pos, 3));
  return g;
}

/** Una cámara que mira de un punto a otro, con el horizonte inclinado `cae` grados y el temblor de un golpe. */
export function apuntar(c: PerspectiveCamera, de: readonly [number, number, number], a: readonly [number, number, number], lente: number, cae = 0, tiembla: readonly [number, number] = [0, 0]): void {
  c.fov = lente;
  c.near = 4;
  c.far = 2400;
  c.position.set(de[0] + tiembla[0], de[1] + tiembla[1], de[2]);
  c.up.set(0, 1, 0);
  c.lookAt(a[0] + tiembla[0] * 0.4, a[1] + tiembla[1] * 0.4, a[2]);
  c.rotateZ((cae * Math.PI) / 180);
  c.updateMatrixWorld();
}

export interface Encuadre {
  /** El medio de lo que se mira y lo que mide, en unidades del plató. */
  readonly mira: readonly [number, number, number];
  readonly ancho: number;
  readonly alto: number;
  /** Dónde tiene que quedar, en píxeles del video. */
  readonly en: { readonly x: number; readonly y: number; readonly ancho: number; readonly alto: number };
  readonly lente: number;
  /** De qué costado y de qué altura se mira, en grados. */
  readonly gira?: number;
  readonly sube?: number;
  readonly cae?: number;
  readonly tiembla?: readonly [number, number];
}

/** Pone la cámara para que algo caiga justo en un lugar de la pantalla. Devuelve cuántos píxeles mide una unidad ahí. */
export function encuadrar(c: PerspectiveCamera, m: Medida, { mira, ancho, alto, en, lente, gira = 0, sube = 0, cae = 0, tiembla }: Encuadre): number {
  const px = Math.min(en.ancho / ancho, en.alto / alto), lejos = m.alto / px / 2 / Math.tan((lente * Math.PI) / 360), a = (gira * Math.PI) / 180, e = (sube * Math.PI) / 180;
  c.setViewOffset(m.ancho, m.alto, m.ancho / 2 - (en.x + en.ancho / 2), m.alto / 2 - (en.y + en.alto / 2), m.ancho, m.alto);
  apuntar(c, [mira[0] + Math.sin(a) * Math.cos(e) * lejos, mira[1] + Math.sin(e) * lejos, mira[2] + Math.cos(a) * Math.cos(e) * lejos], mira, lente, cae, tiembla);
  return px;
}

/** El temblor de un golpe: fuerte y corto. `t` corre desde el golpe. */
export function temblor(t: number, fuerza: number, dura = 0.4): readonly [number, number] {
  if (t < 0 || t > dura) return [0, 0];
  const k = (1 - t / dura) ** 2 * fuerza;
  return [Math.sin(t * 87) * k, Math.cos(t * 71) * k];
}
