import {
  BufferGeometry, CatmullRomCurve3, DirectionalLight, DoubleSide, Float32BufferAttribute, HemisphereLight, IcosahedronGeometry, type InstancedMesh, type Material,
  LatheGeometry, Matrix4, Object3D, OrthographicCamera, PCFSoftShadowMap, Scene, SphereGeometry, TubeGeometry, Vector2, Vector3, WebGLRenderer,
} from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { crearTropilla, type RigLlama } from "./games/llamas/carrera-3d-llama";
import { hash, sinAzarDeTres } from "./games/tres/ids";
import { piezasDe } from "./muestra-llama-piezas";
import type { PoseDeLlama } from "./ui/llama-lanuda";

/**
 * Hace las imágenes de la llama que acompaña: la misma llama de la carrera (`games/llamas/carrera-3d-llama.ts`), posada con sus
 * articulaciones y con la luz de los retratos de los muñecos. Solo para desarrollo: el build del sitio no la incluye. La abre
 * `scripts/llama-a-imagen.mjs`.
 */

/** Cuánto entra en el cuadro, lo mismo para todas las poses: por eso la llama nunca cambia de tamaño. Y dónde queda el piso, desde abajo. */
const CUADRO = 138, PISO = 12;
/** Cuánto se mira desde arriba, en radianes. */
const CABECEO = 0.17;
const CREMA = 0xf3ead8, AGUAYO = 0xe93d9c;

/** Los giros van en radianes. Mira a +x: girar en z levanta lo de adelante, y girar en y con menos de cero mira a quien mira. */
interface Postura {
  /** Hacia dónde se para. */
  readonly giro: number;
  /** El cuerpo, de atrás para adelante. */
  readonly cuerpo?: number;
  /** El cuello y la cabeza: arriba o abajo, hacia el costado y ladeada. */
  readonly cuello?: readonly [alza: number, mira?: number, ladea?: number];
  readonly cabeza?: readonly [alza: number, mira?: number, ladea?: number];
  /** Cada oreja: hacia atrás y hacia afuera. La primera es la de adelante. */
  readonly orejas?: readonly (readonly [atras: number, afuera: number])[];
  readonly cola?: number;
  /** Las cuatro patas: atrás y adelante de las de atrás del dibujo, y después las de adelante del dibujo. La cadera y la rodilla. */
  readonly patas: readonly (readonly [cadera: number, rodilla: number, afuera?: number])[];
  /** Cuánto se despega del piso. */
  readonly vuela?: number;
  /** Echada, lo que va de la rodilla al piso queda debajo de ella: no se dibuja, porque una pezuña asomaba entre la lana. */
  readonly echada?: true;
  /** Cuánto suben las puntas de la boca. Sin nada, sonríe. */
  readonly boca?: number;
  /** Dónde va su gota de sudor, desde el centro de la cabeza. Con ella van también las cejas de quien está en apuros. */
  readonly gota?: readonly [number, number, number];
}

const POSTURAS: Readonly<Record<PoseDeLlama, Postura>> = {
  // De pie, mirando a quien llega, con la pata de adelante en alto, delante del pecho: se recorta contra el fondo y se ve también en chico.
  saluda: { giro: -0.2, cuerpo: 0.17, cuello: [0.08, -0.36], cabeza: [0, -0.72, 0.18], orejas: [[0.05, 0.3], [0.05, 0.3]], cola: -0.6, patas: [[-0.25, 0], [-0.13, -0.02], [-0.09, -0.06], [1.75, 0.45, 0.7]] },
  // El saltito: en el aire, con las patas abiertas.
  anima: { giro: -0.5, cuerpo: 0.16, cuello: [-0.12, -0.15], cabeza: [0.04, -0.55, 0.08], orejas: [[0.35, 0.4], [0.35, 0.4]], cola: -0.9, vuela: 13, patas: [[-0.85, -0.5], [0.85, -0.75], [-0.6, -0.7], [1.15, -0.9]] },
  // Echada, tranquila, con la cabeza ladeada.
  espera: { giro: -0.6, echada: true, cuello: [0.02, -0.15], cabeza: [-0.02, -0.6, 0.26], orejas: [[0, 0.25], [0.2, 0.55]], cola: 0.1, patas: [[1.36, -2.75], [1.36, -2.8], [1.36, -2.75], [1.36, -2.8]] },
  // En dos patas, con las otras dos en alto.
  festeja: { giro: -0.5, cuerpo: 0.72, cuello: [-0.56, -0.15], cabeza: [-0.06, -0.6, 0.1], orejas: [[-0.1, 0.45], [-0.1, 0.45]], cola: -1.1, patas: [[-0.62, -0.35], [1.35, 0.1], [-0.92, -0.2], [1.75, 0.2, 0.2]] },
  // Con las orejas caídas a los costados, la cabeza baja, las cejas en alto y una gota de sudor.
  preocupa: { giro: -0.55, cuello: [-0.7, -0.2], cabeza: [0.35, -0.75, 0.16], orejas: [[-0.1, 2], [-0.1, 1.5]], cola: 0.6, boca: -0.2, gota: [4.5, 21, -11], patas: [[0.08, -0.06], [0.1, -0.08], [-0.02, 0], [0.16, -0.14]] },
};

const guarda = { add: <T>(x: T): T => x };
const lienzo = (ancho: number, alto = ancho): [HTMLCanvasElement, CanvasRenderingContext2D] => {
  const l = Object.assign(document.createElement("canvas"), { width: ancho, height: alto }), c = l.getContext("2d", { willReadFrequently: true });
  if (!c) throw new Error("sin lienzo");
  c.imageSmoothingQuality = "high";
  return [l, c];
};

function posar(r: RigLlama, p: Postura): void {
  const gira = (o: { rotation: { set(x: number, y: number, z: number, orden: "YZX"): unknown } }, [alza, mira = 0, ladea = 0]: readonly [number, number?, number?]): void => void o.rotation.set(ladea, mira, alza, "YZX");
  r.raiz.rotation.y = p.giro;
  r.cuerpo.rotation.z = p.cuerpo ?? 0;
  gira(r.cuello, p.cuello ?? [0]);
  gira(r.cabeza, p.cabeza ?? [0]);
  r.orejas.forEach((o, i) => { const [atras, afuera] = p.orejas?.[i] ?? [0, 0.2]; o.rotation.set((i ? -1 : 1) * afuera, 0, atras); });
  r.cola.rotation.z = p.cola ?? 0;
  p.patas.forEach(([cadera, rodilla, afuera = 0], i) => {
    r.patas[i]?.cadera.rotation.set(-afuera, 0, cadera);
    r.patas[i]?.rodilla.rotation.set(0, 0, rodilla);
    r.patas[i]?.rodilla.scale.setScalar(p.echada ? 1e-3 : 1);
  });
}

const FINO = 1440;
const placa = sinAzarDeTres(() => new WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true }));
placa.setPixelRatio(1);
placa.setClearColor(0x000000, 0);
placa.shadowMap.enabled = true;
placa.shadowMap.type = PCFSoftShadowMap;
const escena = new Scene(), sol = new DirectionalLight(0xfff1dc, 2.05);
/** Un poco de luz de frente, para que la cara y el cuello no queden en sombra. */
const frente = new DirectionalLight(0xfff0e2, 0.55);
frente.position.set(40, 20, 200);
sol.position.set(-70, 95 + 50, 110);
sol.target.position.set(0, 50, 0);
sol.castShadow = true;
sol.shadow.mapSize.set(2048, 2048);
sol.shadow.radius = 5;
sol.shadow.normalBias = 0.9;
sol.shadow.intensity = 0.4;
Object.assign(sol.shadow.camera, { left: -80, right: 80, top: 80, bottom: -80, near: 1, far: 400 });
const tropilla = sinAzarDeTres(() => crearTropilla(guarda, { dx: 0, dz: 0, largo: 0, fuerza: 0 }, null)), rig = tropilla.crear({ pelaje: CREMA, manta: AGUAYO });
tropilla.grupo.add(rig.raiz);
escena.add(new HemisphereLight(0xfff4ea, 0xd0a9b4, 1.95), frente, sol, sol.target, tropilla.grupo);
const mallas = tropilla.grupo.children.filter((m): m is InstancedMesh => (m as InstancedMesh).isInstancedMesh);
for (const m of mallas) m.receiveShadow = m.userData.figura === "llama";

/**
 * De cerca la lana se ve hecha de rulos: bolitas blandas de su mismo color por toda la superficie, y cada mechón, una hilera que cae. Se
 * ponen acá sobre las piezas de la carrera, sin cambiarlas: allá la llama es chica y no hacen falta.
 */
function conRulos(geo: BufferGeometry, cuantos: number, radio: number, donde: (x: number, y: number, z: number) => boolean, semilla: number, cuelga: (raiz: Vector3) => boolean = () => true): BufferGeometry {
  const p = geo.getAttribute("position"), nor = geo.getAttribute("normal"), col = geo.getAttribute("color"), suelta = geo.getAttribute("suelta"), sumas: number[] = [], firmes: number[] = [], mechones: number[] = [];
  const [a, b, c, u, w] = Array.from({ length: 5 }, () => new Vector3()) as [Vector3, Vector3, Vector3, Vector3, Vector3];
  let total = 0;
  for (let t = 0; t < p.count; t += 3) {
    a.fromBufferAttribute(p, t), b.fromBufferAttribute(p, t + 1), c.fromBufferAttribute(p, t + 2);
    const firme = suelta.getX(t) + suelta.getX(t + 1) + suelta.getX(t + 2) === 0;
    (firme ? firmes : mechones).push(t, t + 1, t + 2);
    if (firme) sumas.push((total += u.subVectors(b, a).cross(w.subVectors(c, a)).length()));
  }
  const bolas: BufferGeometry[] = [], o = new Object3D(), arriba = new Vector3(0, 0, 1), puestas: Vector3[] = [];
  const bola = (en: Vector3, hacia: Vector3, r: readonly [number, number, number], tono: Vector3): void => {
    o.position.copy(en);
    o.quaternion.setFromUnitVectors(arriba, hacia);
    o.scale.set(...r);
    o.updateMatrix();
    const g = new IcosahedronGeometry(1, 3).applyMatrix4(o.matrix).deleteAttribute("uv"), n = g.getAttribute("position").count;
    g.setAttribute("color", new Float32BufferAttribute(Array.from({ length: n }, () => [tono.x, tono.y, tono.z]).flat(), 3));
    g.setAttribute("suelta", new Float32BufferAttribute(new Float32Array(n), 1));
    bolas.push(g);
  };
  for (let i = 0, van = 0; i < cuantos * 6 && van < cuantos; i++) {
    const busca = hash(i, semilla) * total, t = firmes[sumas.findIndex((s) => s >= busca) * 3] ?? 0, h = Math.sqrt(hash(i, semilla + 1)), k = hash(i, semilla + 2), r = radio * (0.75 + 0.5 * hash(i, semilla + 3));
    const en = (l: typeof p): Vector3 => new Vector3().addScaledVector(a.fromBufferAttribute(l, t), 1 - h).addScaledVector(b.fromBufferAttribute(l, t + 1), h * (1 - k)).addScaledVector(c.fromBufferAttribute(l, t + 2), h * k);
    const punto = en(p);
    if (!donde(punto.x, punto.y, punto.z) || puestas.some((q) => q.distanceToSquared(punto) < (r * 1.05) ** 2)) continue;
    van++;
    puestas.push(punto);
    bola(punto, en(nor).normalize(), [r, r * (0.85 + 0.3 * hash(i, semilla + 4)), r * 0.72], en(col).multiplyScalar(0.96 + 0.12 * hash(i, semilla + 5)));
  }
  // Un mechón es un cono de tres caras: la punta es lo más suelto, y la raíz, el medio de lo demás.
  for (let m = 0; m < mechones.length; m += 9) {
    const suyos = mechones.slice(m, m + 9), punta = suyos.reduce((x, y) => (suelta.getX(y) > suelta.getX(x) ? y : x)), raiz = new Vector3(), fin = new Vector3().fromBufferAttribute(p, punta), base = suyos.filter((i) => suelta.getX(i) < 0.99);
    for (const i of base) raiz.addScaledVector(a.fromBufferAttribute(p, i), 1 / base.length);
    if (!cuelga(raiz)) continue;
    const ancho = a.fromBufferAttribute(p, base[0] ?? punta).distanceTo(raiz), hacia = fin.clone().sub(raiz).normalize();
    for (const [k, r] of [[0.1, 0.92], [0.42, 0.78], [0.7, 0.56], [0.92, 0.34]] as const) bola(raiz.clone().lerp(fin, k), hacia, [ancho * r, ancho * r, ancho * r * 1.1], new Vector3().fromBufferAttribute(col, punta).multiplyScalar(1.06));
  }
  const firme = new BufferGeometry();
  for (const n of ["position", "normal", "color", "suelta"]) {
    const l = geo.getAttribute(n);
    firme.setAttribute(n, new Float32BufferAttribute(firmes.flatMap((i) => (l.itemSize === 1 ? [l.getX(i)] : [l.getX(i), l.getY(i), l.getZ(i)])), l.itemSize));
  }
  return mergeGeometries([alisar(firme), ...bolas]);
}
/** De cerca no se le ven los planos: en cada punto se juntan la dirección y el color de todos los que están en su lugar. */
function alisar(g: BufferGeometry): BufferGeometry {
  const p = g.getAttribute("position"), v = new Vector3(), donde = (i: number): string => [p.getX(i), p.getY(i), p.getZ(i)].map((q) => q.toFixed(2)).join();
  g.computeVertexNormals();
  for (const [de, cuantos] of [[g.getAttribute("normal"), false], [g.getAttribute("color"), true]] as const) {
    const suma = new Map<string, [Vector3, number]>();
    for (let i = 0; i < p.count; i++) {
      const s = suma.get(donde(i)) ?? [new Vector3(), 0];
      suma.set(donde(i), [s[0].add(v.fromBufferAttribute(de, i)), s[1] + 1]);
    }
    for (const [s, n] of suma.values()) cuantos ? s.divideScalar(n) : s.normalize();
    for (let i = 0; i < p.count; i++) { const s = suma.get(donde(i))?.[0]; if (s) de.setXYZ(i, s.x, s.y, s.z); }
  }
  return g;
}
/** Una pieza lisa de un color, o de uno por punto, para sumarla a las de la carrera. */
function lisa(g: BufferGeometry, tono: (x: number) => readonly [number, number, number]): BufferGeometry {
  const s = (g.index ? g.toNonIndexed() : g).deleteAttribute("uv"), p = s.getAttribute("position");
  s.setAttribute("color", new Float32BufferAttribute(Array.from({ length: p.count }, (_, i) => tono(p.getX(i))).flat(), 3));
  s.setAttribute("suelta", new Float32BufferAttribute(new Float32Array(p.count), 1));
  return s;
}
const SONRIE = 0.3;
/** El hocico de cerca, del mismo tamaño y en el mismo lugar que el de la carrera: el color se oscurece de a poco, y se ven la nariz y la boca. */
function hocico(boca: number): BufferGeometry[] {
  const [CX, CY] = [11.2, 2.2], R = [6.75, 4.5, 4.4] as const, tinta = (): readonly [number, number, number] => [0.035, 0.022, 0.024];
  const en = (y: number, z: number, sale = 1): Vector3 => { const v = new Vector3(1, y, z).normalize(); return new Vector3(CX + v.x * R[0] * sale, CY + v.y * R[1] * sale, v.z * R[2] * sale); };
  const raya = (puntos: Vector3[], r: number): BufferGeometry => lisa(new TubeGeometry(new CatmullRomCurve3(puntos), 24, r, 8), tinta);
  const oscuro = (x: number): readonly [number, number, number] => { const k = Math.max(0, Math.min(1, (x - 6.5) / 10)), s = k * k * (3 - 2 * k); return [1.02 - 0.5 * s, 0.95 - 0.58 * s, 0.88 - 0.6 * s]; };
  return [
    lisa(new SphereGeometry(1, 40, 28).scale(...R).translate(CX, CY, 0), oscuro),
    lisa(new SphereGeometry(1, 24, 16).scale(1.5, 1.25, 2).translate(CX + 5.7, CY + 2.1, 0), tinta),
    raya([en(0.2, 0), en(-0.12, 0), en(-0.42, 0)], 0.24),
    raya([-1, -0.75, -0.4, 0, 0.4, 0.75, 1].map((t) => en(-0.44 + boca * t * t, (boca < 0 ? 0.6 : 0.95) * t)), 0.27),
  ];
}
/** Lo que dice de lejos que está preocupada: las cejas, más altas del lado del hocico, y una gota de sudor. */
function enApuros([x, y, z]: readonly [number, number, number]): BufferGeometry[] {
  // La del lado que se ve de canto es más corta: entera, su punta salía de la cabeza.
  const cejas = [[1, 7.6, 5, 5.9, 10.5, 6.9], [-1, 7.7, 4.6, 6.7, 11.2, 5.8]].map(([lado = 1, x1, z1 = 0, x2, y2, z2 = 0]) => lisa(new TubeGeometry(new CatmullRomCurve3([new Vector3(8.6, 12, 2.6 * lado), new Vector3(x1, 11.9, z1 * lado), new Vector3(x2, y2, z2 * lado)]), 20, 0.68, 8), () => [0.05, 0.03, 0.03]));
  const perfil = Array.from({ length: 25 }, (_, i) => { const t = (i / 24) * Math.PI; return new Vector2(Math.sin(t) * Math.sin(t / 2) * 3.4, Math.cos(t) * 4.6); });
  return [...cejas, lisa(new LatheGeometry(perfil, 28).translate(x, y, z), () => [0.12, 0.62, 1.5])];
}
/** La cara de cerca: los ojos un poco más grandes, y los párpados levantados del lado del hocico, que es lo que la hace tierna. */
function conCaraTierna(g: BufferGeometry): BufferGeometry {
  const p = g.getAttribute("position"), col = g.getAttribute("color"), OJO = [6.4, 6.6, 5.5], PARPADO = [6, 9.1, 5], alza = 0.5, crece = 1.16;
  for (let i = 0; i < p.count; i++) {
    const tono = col.getX(i), lado = Math.sign(p.getZ(i));
    if (Math.abs(tono - 0.86) < 1e-4) {
      const x = p.getX(i) - PARPADO[0]!, y = p.getY(i) - PARPADO[1]!;
      p.setXY(i, PARPADO[0]! + x * Math.cos(alza) - y * Math.sin(alza), PARPADO[1]! + 0.9 + x * Math.sin(alza) + y * Math.cos(alza));
    } else if (tono > 8 || tono < 0.007) p.setXYZ(i, OJO[0]! + (p.getX(i) - OJO[0]!) * crece, OJO[1]! + (p.getY(i) - OJO[1]!) * crece, lado * (OJO[2]! + (Math.abs(p.getZ(i)) - OJO[2]!) * crece));
  }
  return g;
}
/** La cabeza de cada postura, con su boca. */
const caras = new Map<Postura, BufferGeometry>();
/** Cada triángulo firme en cuatro: con más puntos, la lana se puede apretar sin que un plano largo atraviese el collar. */
function partida(g: BufferGeometry): BufferGeometry {
  const suelta = g.getAttribute("suelta"), sale = new BufferGeometry();
  const trios = Array.from({ length: g.getAttribute("position").count / 3 }, (_, t) => 3 * t).flatMap((t): [number, number][] => {
    const [a, b, c] = [t, t + 1, t + 2], firme = !suelta.getX(a) && !suelta.getX(b) && !suelta.getX(c);
    return firme ? [[a, a], [a, b], [c, a], [a, b], [b, b], [b, c], [c, a], [b, c], [c, c], [a, b], [b, c], [c, a]] : [[a, a], [b, b], [c, c]];
  });
  for (const n of ["position", "normal", "color", "suelta"]) {
    const { array, itemSize } = g.getAttribute(n);
    sale.setAttribute(n, new Float32BufferAttribute(trios.flatMap(([i, j]) => Array.from({ length: itemSize }, (_, e) => ((array[i * itemSize + e] ?? 0) + (array[j * itemSize + e] ?? 0)) / 2)), itemSize));
  }
  return sale;
}
/** Hasta dónde llega la lana alrededor del cuello a cada altura del collar: debajo de la banda y de las borlas va apretada, y más abajo se abre. */
const cenida = (y: number): number => (y > 6 ? Infinity : y > -5 ? 7.4 : 7.4 + (-5 - y) * 1.1);
/** Aprieta la lana que está adentro del collar o de sus borlas. `alCuello` pasa cada punto a las medidas del cuello, como quedó posado. */
function apretada(g: BufferGeometry, alCuello: Matrix4): BufferGeometry {
  const p = g.getAttribute("position"), suelta = g.getAttribute("suelta"), vuelve = alCuello.clone().invert(), v = new Vector3();
  for (let i = 0; i < p.count; i++) {
    if (suelta.getX(i)) continue;
    v.fromBufferAttribute(p, i).applyMatrix4(alCuello);
    // Para atrás está el lomo, debajo del aguayo: eso no se toca.
    const lejos = Math.hypot(v.x, v.z), k = Math.min(1, Math.max(0, (v.x + 9) / 4)), hasta = Math.min(lejos, cenida(v.y)), mide = lejos ? 1 + (hasta / lejos - 1) * k : 1;
    v.set(v.x * mide, v.y, v.z * mide).applyMatrix4(vuelve);
    p.setXYZ(i, v.x, v.y, v.z);
  }
  return g;
}
/** Dónde está la banda del collar, en las medidas del cuello: ahí no va ningún rulo. */
const enLaBanda = (v: Vector3): boolean => v.y > -0.8 && v.y < 6 && v.x > -9 && Math.hypot(v.x, v.z) < 14;

const { cuerpo, cabeza, cuello, muslo, cana, cola, collar, oreja, pompon } = (volcar(), piezasDe(tropilla, rig));
/** El cuerpo sin sus rulos. Los lleva según la postura, porque el collar se inclina con el cuello. */
const liso = partida(partida(cuerpo.geometry));
let vestida: Postura | null = null;
function vestirCuerpo(p: Postura): void {
  if (vestida === p) return;
  vestida = p;
  rig.cuello.updateMatrix();
  const alCuello = rig.cuello.matrix.clone().invert(), v = new Vector3();
  if (cuerpo.geometry !== liso) cuerpo.geometry.dispose();
  // Debajo del aguayo tampoco van: asomarían por la tela. Y un mechón que nace a la altura de las borlas las taparía.
  cuerpo.geometry = conRulos(apretada(liso.clone(), alCuello), 900, 2.5, (x, y, z) => !(x > -20 && x < 10.5 && y > 29.5) && !enLaBanda(v.set(x, y, z).applyMatrix4(alCuello)), 200, (raiz) => { v.copy(raiz).applyMatrix4(alCuello); return v.x < -9 || v.y < -6.5; });
}
function deCerca(): void {
  cuello.geometry = conRulos(apretada(partida(cuello.geometry), new Matrix4()), 900, 2, (x, y, z) => !enLaBanda(new Vector3(x, y, z)), 300);
  cabeza.geometry = conRulos(conCaraTierna(cabeza.geometry), 260, 1.7, (x, y) => x < 0.5 || (x < 5 && y > 8.6), 400);
  muslo.geometry = conRulos(muslo.geometry, 170, 1.7, (_x, y) => y < 2, 500);
  cola.geometry = conRulos(cola.geometry, 150, 2, () => true, 600);
  const sinBoca = cabeza.geometry;
  for (const p of Object.values(POSTURAS)) caras.set(p, mergeGeometries([sinBoca, ...hocico(p.boca ?? SONRIE), ...(p.gota ? enApuros(p.gota) : [])]));
  pompon.geometry = conRulos(pompon.geometry, 60, 0.95, (_x, y) => y > 5.7, 700);
  // El collar, apenas más suelto: apoya en la lana y no adentro.
  collar.geometry.scale(1.07, 1, 1.07);
  // Y con su lado de adentro: sin él, por arriba se veían las borlas del otro lado.
  (collar.material as Material).side = DoubleSide;
  for (const m of [cana, collar, oreja]) alisar(m.geometry);
  // Una cabeza apenas más grande: a 70 píxeles la cara se tiene que leer.
  rig.cabeza.scale.setScalar(1.28);
}
sinAzarDeTres(deCerca);

/** De dónde a dónde llega la llama, como quedó posada. Con `hasta`, solo lo que está más abajo. */
function medidas(hasta = Infinity): { min: Vector3; max: Vector3 } {
  const min = new Vector3(Infinity, Infinity, Infinity), max = min.clone().negate(), v = new Vector3(), k = new Matrix4();
  for (const m of mallas) {
    if (m.userData.figura !== "llama") continue;
    const p = m.geometry.getAttribute("position");
    for (let i = 0; i < m.count; i++) {
      m.getMatrixAt(i, k);
      for (let j = 0; j < p.count; j++) {
        v.fromBufferAttribute(p, j).applyMatrix4(k);
        if (v.y > hasta) continue;
        min.min(v);
        max.max(v);
      }
    }
  }
  return { min, max };
}

function volcar(): void {
  rig.raiz.updateMatrixWorld(true);
  tropilla.volcar([rig]);
}

/** Para la llama en la postura, parada en el medio del cuadro. */
function parar(p: Postura): void {
  sinAzarDeTres(() => {
    cabeza.geometry = caras.get(p) ?? cabeza.geometry;
    rig.raiz.position.set(0, 0, 0);
    posar(rig, p);
    vestirCuerpo(p);
    volcar();
    const { min, max } = medidas();
    rig.raiz.position.set(-(min.x + max.x) / 2, (p.vuela ?? 0) - min.y, -(min.z + max.z) / 2);
    volcar();
  });
}
/** Una pose, en un cuadro de `lado` píxeles y sin fondo. */
function sacar(p: Postura, lado: number): HTMLCanvasElement {
  parar(p);
  sinAzarDeTres(() => {
    const camara = new OrthographicCamera(-CUADRO / 2, CUADRO / 2, CUADRO - PISO, -PISO, 1, 600);
    camara.position.set(0, Math.sin(CABECEO) * 300, Math.cos(CABECEO) * 300);
    camara.rotation.x = -CABECEO;
    placa.setSize(FINO, FINO, false);
    placa.render(escena, camara);
  });
  // Se achica de a mitades: así la lana queda fina y no con dientes.
  let de: HTMLCanvasElement = placa.domElement;
  for (let mide = FINO; ; ) {
    mide = Math.max(lado, Math.ceil(mide / 2));
    const [l, c] = lienzo(mide);
    c.drawImage(de, 0, 0, mide, mide);
    if (mide === lado) return l;
    de = l;
  }
}

/**
 * La sombra del piso, en un cuadro de 64: dónde está su medio, su ancho y su alto a cada lado, y cuánto se nota. Tiene el ancho de lo que la
 * llama pisa. No va en la imagen: la dibuja la página debajo, y así se queda en el piso cuando la llama salta.
 */
function sombra(p: Postura): number[] {
  parar(p);
  const { min, max } = medidas(p.vuela ? Infinity : 9), ancho = max.x - min.x + (p.vuela ? -10 : 22), k = 64 / CUADRO, hondo = Math.min(96, ancho * 1.05);
  return [32 + ((min.x + max.x) / 2) * k, 64 - PISO * k, (ancho / 2) * k, (hondo / 2) * Math.sin(CABECEO) * k, p.vuela ? 0.6 : 1].map((v) => Math.round(v * 10) / 10);
}

/** La imagen más linda que entra en `tope` bytes, en WebP. */
function comoWebp(l: HTMLCanvasElement, tope: number): string {
  for (let calidad = 0.94; calidad > 0.4; calidad -= 0.02) {
    const url = l.toDataURL("image/webp", calidad);
    if (!url.startsWith("data:image/webp")) throw new Error("este navegador no guarda WebP");
    if ((url.length - url.indexOf(",") - 1) * 0.75 <= tope) return url;
  }
  throw new Error(`no entra en ${tope} bytes`);
}
/** Cuánto tapa la llama en cada punto de una grilla: con eso se arma la silueta. */
function loQueTapa(l: HTMLCanvasElement, grilla: number): number[] {
  const [, c] = lienzo(grilla);
  c.drawImage(l, 0, 0, grilla, grilla);
  const { data } = c.getImageData(0, 0, grilla, grilla);
  return Array.from({ length: grilla * grilla }, (_, i) => data[4 * i + 3] ?? 0);
}

Object.assign(window, {
  muestraLlama: {
    poses: Object.keys(POSTURAS),
    /** Una pose de `lado` píxeles: la imagen, en no más de `tope` bytes. Sin tope sale sin pérdida, para mirarla. */
    imagen: (pose: PoseDeLlama, lado: number, tope?: number): string => { const l = sacar(POSTURAS[pose], lado); return tope ? comoWebp(l, tope) : l.toDataURL("image/png"); },
    sombra: (pose: PoseDeLlama): number[] => sombra(POSTURAS[pose]),
    tapa: (pose: PoseDeLlama, grilla: number): number[] => loQueTapa(sacar(POSTURAS[pose], grilla * 4), grilla),
  },
});
