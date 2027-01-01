import {
  AdditiveBlending, BufferAttribute, BufferGeometry, Color, DoubleSide, DynamicDrawUsage, Group, InstancedMesh, Matrix4, Mesh, MeshBasicMaterial, MeshLambertMaterial, MeshPhongMaterial,
  Object3D, PlaneGeometry, Points, Quaternion, ShaderMaterial, Vector3,
} from "three";
import type { Clave } from "../../personajes/clave";
import { clavesDeLasLineas } from "../../quien-es-quien";
import {
  ALTO, AL_COSTADO, AL_LADO, BAILE, BANCA, DE_PEGAR, DESPUES_DE_PEGAR, MISTURA, PARADA, REMOLINO, TOPE_AL_FRENTE, Viaje, aLasManos, alFrente, alMedio, cambioDePalo, dejarElMedio, clamp, enElAire, enElBaile, enElRemolino, estrellaAlEntrar, gestoDeMistura, hayTiempoDeRelevo, papelEnElAire, puntasDelRelevo, relevosDe, repartir, siguienteEspera, suave, RELEVO,
  type Anda, type Lugar, type Punto, type Relevo,
} from "../pixi/pinata-ronda";
import { PASE, conElPalo, type Pase } from "../pixi/pinata-plan";
import { EN_PENUMBRA } from "../pixi/salida";
import type { Nivel3D } from "./calidad";
import { crearGente, crearResplandor, girar, piezasQueFaltan, posar, ATRAPA, GOLPE, SUELTA, type ComoPosa, type Distancia, type Gente, type OpcionesDeGente, type Pose } from "./gente/gente";
import type { Postura } from "./gente/poses";
import { crearPalo, crearVenda } from "./gente/utileria";
import { hash } from "./ids";
import { COLORES_FOCOS, moldeConLuz } from "./pinata-3d-casa";
import { mezclar, por, rgb, type Molde, type P3 } from "./pinata-3d-molde";
import { pintarBrillo, pintarSombra } from "./pinata-3d-papel";
import { geometriaCaramelo, geometriaEstrella, textura, type Ctx } from "./pinata-3d-piezas";
import type { EntradaPinata } from "./pinata-3d-tipos";

/**
 * La gente de la lista en el patio, sus dulces y las estrellas.
 *
 * Cada muñeco es alguien de la lista. Espera en su lugar mirando la piñata. Cuando un palo suelta su dulce, salta, lo ataja y se le
 * prende en las manos hasta el final. Quien pega también es de la lista: si le cae el suyo, le pasa el palo a alguien que todavía no lo tiene y se queda
 * con su lugar. Las últimas personas salen al frente, y cuando la piñata se abre
 * corren al medio: ahí bajan las estrellas y el último dulce.
 *
 * En una pantalla parada no entra toda la gente. Quien ya tiene su dulce baja de un salto y se va corriendo con él, y recién entonces entra quien esperaba su
 * lugar (`relevar`). La cantidad de gente no cambia: nadie desaparece ni aparece de golpe.
 *
 * Todo sale de la hora del juego y de las cuentas puras de `pixi/pinata-ronda.ts`, en unidades del patio. Nada se acumula: a la misma hora,
 * el mismo cuadro. En la calidad baja y en la mínima, quien solo espera puede ir un instante atrás (`RITMO`). Acá no se sabe quién gana: para quién es cada estrella lo dice el 2D cuando ya baja a sus manos.
 */

/** Cuántas personas se ven en cada calidad, en una pantalla ancha y en una parada, sin contar a quien pega. */
export const SE_VEN = { alta: [64, 18], media: [48, 18], baja: [20, 14], minima: [12, 9] } as const;
/**
 * Con qué calidad se armó el patio de cada lista. De ahí sale cuánta gente entra, y no cambia más en ese show, aunque la calidad baje o la
 * vista se arme otra vez porque se perdió la placa de video: nadie que ya estaba desaparece a mitad del juego.
 */
const SE_ARMO = new WeakMap<readonly string[], Nivel3D>();
/**
 * En la calidad baja y en la mínima, si hay en el patio más gente de la que entra en esa calidad, cuántas veces por segundo se mueve cada
 * quien: mientras espera, cuando ya abraza su dulce y casi no se mueve, y en el festejo. Primero las de adelante, y después quienes no
 * entraban si el patio se armaba así. Quien salta, corre, pega o tiene una luz se mueve en cada cuadro, y las de adelante, también al festejar.
 */
const RITMO = { baja: [[Infinity, 8, Infinity], [10, 5, 15]], minima: [[12, 4, Infinity], [6, 3, 12]] } as const;
/** A cuántas de las que siguen para entrar en una pantalla parada se las deja listas, para que ninguna se moldee al entrar. */
const SE_PREPARAN = 40;
/** Cuántas personas de las que van a entrar comparten una malla. */
const EN_UN_BLOQUE = 4;
/** Cuántas de adelante van con todo el detalle. */
const DE_CERCA = 14;
/** Un dulce sin atajar es de papel crema, igual para todos. */
const CREMA = 0xfff0d6;
const DORADO = 0xffc24a;
/** El caramelo grande que baila con las estrellas: más cálido que los demás, encendido y sin quemarse. */
const GRANDE = { color: 0xffdc9a, brillo: 1.05, halo: 0.85 };
/** Lo que mide un dulce y una estrella, en unidades del patio, y un dulce en las manos, en las del muñeco. */
const DULCE = 14, ESTRELLA = 34, EN_MANO = 5.2;
/** Cuántos dulces dan la vuelta al entrar. */
const REMOLINO_TOPE = 64;
const LARGO_DEL_PALO = 50;
/** Hacia dónde mira quien pega: a la piñata, y un poco a la sala. Y cuánto se recuesta al pegar para arriba. */
const MIRA_QUIEN_PEGA = Math.PI / 2 - 0.62, RECLINA = 0.34;
/** Hasta dónde llegan los rayos de quien ganó, en las unidades de three.js: su dibujo no mira la escala del patio. */
const RAYOS = 9;
/** Cuánto dura el gesto de atajar, en segundos. */
const SALTO = 0.95;
/** Hasta cuándo sigue el último palo, el que la abre. */
const ULTIMO_PALO = 0.36;
/** Cuánto tarda quien pegaba en bajarse el dulce de la cabeza a las manos, cuando ya dio el palo. */
const TOMANDO = 0.25;
/** Cuántas luces y cuántas manchas del piso entran como mucho. */
const LUCES = 288, EN_EL_PISO = 96;
/** Cuántos papelitos de mistura vuelan a la vez y cuántos quedan en el piso, con todo el detalle, y cuántos echa cada quien como mucho. */
const VUELAN = 420, EN_EL_SUELO = 240, POR_MANO = 52;

/** Cuánto queda en penumbra quien atajó su dulce hace `ya` segundos. `corona` es cuánto pasó del golpe, o negativo. */
export const penumbraDeQuienAtajo = (ya: number, corona: number): number => EN_PENUMBRA * suave(ya, 0.2, 0.65) * (1 - suave(corona, 0, 0.3));

export interface Ronda {
  /** Un cuadro. `pin` es el centro de la piñata, en el patio, y `R` el radio de la olla. */
  actualizar(e: EntradaPinata, pin: Punto, R: number, luz: number): void;
  /** Los pies de alguien en el último cuadro, en el patio, hasta dónde llega su cabeza y en qué fila está. */
  dondeEsta(persona: number): (Punto & { arriba: number; fila: number }) | null;
  /** Dónde está quien tiene la estrella del primer lugar a la hora de `e`, y a qué escala. */
  destacada(e: EntradaPinata): (Punto & { esc: number }) | null;
  /** Dónde está alguien a la hora de `e`, hacia dónde mira y a qué escala, o null si no se lo ve. */
  parada(persona: number, e: EntradaPinata): (Punto & { giro: number; esc: number }) | null;
  /** Deja de dibujar a alguien, con su estrella: desde ahí lo lleva la fiesta. */
  sacar(persona: number): void;
  /** Dónde está quien ganó en la fiesta: ahí sigue cayendo la mistura. */
  tarima: Punto | null;
  /** Una estrella como la de adentro, para quien ganó. */
  estrella(): Mesh;
}

/** Alguien de la lista: con qué sala se lo mueve y cuál es su sitio. `raiz`: pega, pegó o va a pegar, y se mueve su malla entera. */
interface Muneco { sala: Gente; j: number; lugar: Lugar | null; raiz: boolean }
/** Un pase ya empezado: por dónde viene quien toma el palo y por dónde se va quien lo tenía. */
interface EnMarcha extends Pase { lugar: Lugar | null; deAtras: boolean; viene: Viaje; vuelve: Viaje }
/** Si alguien pega desde atrás de la piñata, por lo que alcanza su palo: quien lo agarra con la otra mano se para delante. */
const DE_ATRAS = 15;
/** A qué escala se cuenta a quien pasa el palo, que es más grande y sigue a la piñata: con un poco de aire. */
const AL_PASAR = 2.5;
/** Quien sale de la escena queda así: sin tamaño y lejos. */
const guardar = (m: Muneco): void => {
  if (m.raiz) m.sala.malla.visible = false;
  else m.sala.poner(m.j, 0, -9999, 0, 0, 1e-4);
};
/** Dónde está alguien ahora, hacia dónde mira, a qué escala, cuánto corre, y si sigue en su sitio. */
interface Aca extends Punto { giro: number; esc: number; corre: number; enSuSitio: boolean }

const quieta = (l: Lugar): Aca => ({ ...l, giro: -0.5 * Math.sign(l.x) * Math.min(1, Math.abs(l.x) / 340), corre: 0, enSuSitio: true });
/** Un brazo que baja a sostener algo contra el pecho, de 0 a 1. */
type Brazo = Postura["brazos"][number];
const EN_EL_PECHO: Brazo = { mano: [7.4, 18, 11.6], codo: [1, -0.6, -0.4], dedos: [-0.55, 0.35, 0.75], palma: [-0.55, 0.85, 0] };
/** La mano que se lleva a la venda quien pega, cuando el que casi sale es su dulce. */
const EN_LA_VENDA: Brazo = { mano: [11.2, 35.4, 13], fija: 1, tira: 0.78, codo: [0.35, -1, 0.75], dedos: [-0.1, 1, -0.12], palma: [-0.72, 0, -0.7] };
const llevar = (b: Brazo, a: Brazo, k: number): Brazo => ({ ...(k < 0.5 ? b : a), mano: [0, 1, 2].map((j) => (b.mano[j] as number) + ((a.mano[j] as number) - (b.mano[j] as number)) * k) as [number, number, number] });
/** Cuánto se subió la venda para mirar el dulce que casi sale quien pega, si es el suyo, de 0 a 1. */
const espia = (e: EntradaPinata, i: number): number => (e.rotura < 0 && e.ronda.asoma?.quien === i ? suave(e.ronda.asoma.cuanto, 0.1, 0.6) : 0);
const giroCorto = (a: number, b: number, k: number): number => a + Math.atan2(Math.sin(b - a), Math.cos(b - a)) * k;
/** Alguien en un viaje: mira hacia donde va, y al arrancar y al llegar, hacia donde miraba y hacia donde va a mirar. */
function enViaje(v: Viaje, t: number, antes: number, despues: number, esc0: number, esc1: number): Aca {
  const p = v.a(t), anda = p.k > 0 && p.k < 1;
  return {
    x: p.x, y: p.y, z: p.z, giro: giroCorto(p.k < 0.5 ? antes : despues, p.giro, anda ? suave(p.k, 0, 0.1) * (1 - suave(p.k, 0.86, 1)) : 0),
    esc: esc0 + (esc1 - esc0) * suave(p.k, 0, 1), corre: anda ? Math.min(1, Math.min(p.k, 1 - p.k) / 0.08) : 0, enSuSitio: false,
  };
}
/** Por dónde sale un dulce: por el lado de la olla que mira a su persona. */
const boca = (pin: Punto, R: number, hacia: number, i: number): Punto =>
  ({ x: pin.x + Math.sign(hacia - pin.x) * R * (0.25 + 0.35 * hash(i, 621)), y: pin.y - R * (0.35 + 0.35 * hash(i, 622)), z: pin.z + R * 0.55 });
/** Hacia la sala, por delante de quien mira: ahí va el dulce de quien no entra en la pantalla. */
const aLaSala = (i: number, parada: boolean): Punto => ({ x: (hash(i, 611) - 0.5) * (parada ? 260 : 900), y: -90, z: 560 });
/** Hasta dónde suben las luces y hasta dónde bajan bailando, según la pantalla. */
const alturas = (parada: boolean): { alto: number; bajo: number } => (parada ? { alto: 330, bajo: 210 } : { alto: 400, bajo: 258 });

/** `sigue`: el show ya venía, y esta vista reemplaza a la que perdió la placa de video. */
export function crearRonda(c: Ctx, patio: Group, sigue = false): Ronda {
  const { B, tema, motor } = c, noche = tema === "oscuro", grupo = new Group();
  patio.add(grupo);
  const justo = (): boolean => motor.ajustes.nivel === "baja" || motor.ajustes.nivel === "minima";
  const d = new Object3D(), H = new Matrix4(), col = new Color(), otro = new Color(), M = new Matrix4(), N = new Matrix4(), V = new Vector3(), W = new Vector3(), Q = new Quaternion(), T = new Vector3();

  /* ------------------------------------------------------------------ los dulces y las estrellas */
  const geoDulce = geometriaCaramelo(B), dulceSimple = geometriaCaramelo(B, true), matDulce = B.add(new MeshLambertMaterial({ color: 0xffffff, vertexColors: true, side: DoubleSide })), geoEstrella = geometriaEstrella(B);
  const matEstrella = B.add(new MeshPhongMaterial({ color: 0xffffff, vertexColors: true, specular: 0xffe9a8, shininess: 38, emissive: 0xffa51e, emissiveIntensity: 0.4 }));
  // La de quien ganó, en la fiesta: con las luces de ese lugar quedaba color ladrillo. Lleva su propia luz, y es amarilla mire donde mire.
  const matCorona = B.add(new MeshBasicMaterial({ color: new Color(1, 1.12, 0.62), vertexColors: true, fog: false, toneMapped: false }));
  let dulces: InstancedMesh | null = null, estrellas: InstancedMesh | null = null;
  const deMuchos = (m: InstancedMesh): InstancedMesh => {
    m.frustumCulled = false;
    m.count = 0;
    B.add({ dispose: () => m.dispose() });
    grupo.add(m);
    return m;
  };

  // El resplandor de cada dulce prendido y de cada estrella: puntos de luz, cada uno de su color y su tamaño.
  const brillo = textura(c, 128, 128, pintarBrillo), donde = new Float32Array(LUCES * 3), tinte = new Float32Array(LUCES * 3), mide = new Float32Array(LUCES), aire = B.add(new BufferGeometry());
  const atributos = [["position", new BufferAttribute(donde, 3)], ["tinte", new BufferAttribute(tinte, 3)], ["mide", new BufferAttribute(mide, 1)]] as const;
  for (const [nombre, a] of atributos) aire.setAttribute(nombre, a.setUsage(DynamicDrawUsage));
  const uAlto = { value: 1 };
  const halos = new Points(aire, B.add(new ShaderMaterial({
    transparent: true, depthWrite: false, blending: AdditiveBlending, uniforms: { uAlto },
    vertexShader: "attribute vec3 tinte; attribute float mide; uniform float uAlto; varying vec3 vT; void main() { vT = tinte; vec4 p = modelViewMatrix * vec4( position, 1. ); gl_Position = projectionMatrix * p; gl_PointSize = min( 900., mide * uAlto * projectionMatrix[ 1 ][ 1 ] / max( .01, - p.z ) ); }",
    fragmentShader: "varying vec3 vT; void main() { float r = length( gl_PointCoord - .5 ) * 2.; if ( r > 1. ) discard; float a = 1. - r; gl_FragColor = vec4( vT * ( .5 * exp( - r * r * 26. ) + .34 * a * a * a ), 1. ); }",
  })));
  halos.renderOrder = 5;
  halos.frustumCulled = false;
  grupo.add(halos);

  /* ------------------------------------------------------------------ el piso: sombras y charcos de luz */
  const plano = B.add(new PlaneGeometry(2, 2));
  plano.rotateX(-Math.PI / 2);
  const sombras = deMuchos(new InstancedMesh(plano, B.add(new MeshBasicMaterial({ color: 0x140a1c, map: textura(c, 64, 64, pintarSombra), transparent: true, opacity: noche ? 0.55 : 0.4, depthWrite: false })), EN_EL_PISO));
  const manchas = deMuchos(new InstancedMesh(plano, B.add(new MeshBasicMaterial({ map: brillo, transparent: true, opacity: noche ? 0.55 : 0.32, depthWrite: false, blending: AdditiveBlending })), EN_EL_PISO));
  sombras.renderOrder = 1;
  manchas.renderOrder = 2;
  const alPiso = (m: InstancedMesh, x: number, y: number, z: number, rx: number, rz: number, color?: number, cuanto = 1): void => {
    if (m.count >= EN_EL_PISO) return;
    d.matrix.makeScale(rx, 1, rz).setPosition(x, y, z);
    if (color !== undefined) m.setColorAt(m.count, col.setHex(color).multiplyScalar(cuanto));
    m.setMatrixAt(m.count++, d.matrix);
  };

  // El resplandor de quien ganó, solo suyo y recién con el golpe.
  const rayos = crearResplandor(RAYOS);
  B.add(rayos.geometry);
  B.add(rayos.material);
  rayos.visible = false;
  grupo.add(rayos);

  // La mistura, armada desde el principio: en el golpe solo se la suelta.
  const mistura = deMuchos(new InstancedMesh(B.add(new PlaneGeometry(1, 1)), B.add(new MeshBasicMaterial({ side: DoubleSide, fog: false })), VUELAN + EN_EL_SUELO));
  mistura.name = "mistura";
  for (let i = 0; i < VUELAN + EN_EL_SUELO; i++) mistura.setColorAt(i, col.setHex(COLORES_FOCOS[i % 5] as number));
  const papelito = (x: number, y: number, z: number, i: number, gira: number, tam: number): void => {
    d.position.set(x, y, z);
    d.rotation.set(gira ? i + gira * (5 + 5 * hash(i, 641)) : -Math.PI / 2, gira ? i * 2 + gira * 4 : 0, i * 1.7);
    d.scale.set(tam * (0.7 + 0.5 * hash(i, 642)), tam, 1);
    d.updateMatrix();
    mistura.setMatrixAt(mistura.count++, d.matrix);
  };

  /* ------------------------------------------------------------------ la gente */
  const matBancas = B.add(new MeshBasicMaterial({ vertexColors: true, fog: false }));
  let bancas: Mesh | null = null, claves: Clave[] = [], nombres: readonly string[] | null = null, armada = "", seArmo: Nivel3D = "alta", detalle: Nivel3D = "alta", sentados: number[] = [], conTodas = false, publico: Gente | null = null, entran: Gente | null = null;
  /** Quienes pegan en algún momento, cada quien con su malla, y de los pies a la punta del palo en el golpe, con escala 1: de ahí sale dónde se para. */
  let pegan = new Map<number, { sala: Gente; alcance: Vector3 }>();
  const gente = new Map<number, Muneco>(), adonde = new Map<number, Punto & { arriba: number; fila: number }>(), dorados = new Set<number>(), sacados = new Set<number>();
  /** A qué hora se movió por última vez cada quien, quiénes descansan en este cuadro, y dónde quedó el dulce de cada quien. */
  const movidos = new Map<number, number>(), descansan = new Set<number>(), enMano = new Map<number, Matrix4>();
  /** En una pantalla parada: quién está en cada lugar y desde cuándo puede dejarlo, quiénes ya tuvieron el suyo, los relevos ya decididos, y quién fue la última en entrar. */
  let asientos: { quien: number; lugar: Lugar; desde: number }[] = [], entro = -1;
  const pasaron = new Set<number>(), relevos: (Relevo & { sale: number; entra: number; lugar: Lugar })[] = [];
  /** A qué hora cae el dulce de cada quien (`caidas`). */
  let caen = new Map<number, number>();
  /** Quienes entran van en mallas de a varias, hechas recién cuando hacen falta: una por persona eran demasiados dibujos por cuadro para un celular. */
  let bloques: { sala: Gente; quienes: readonly number[] }[] = [];
  let tarima: Punto | null = null, corridos: Map<number, Viaje> | null = null, enElHueco = false, frente: Map<number, Viaje> | null = null, medio: { viajes: Map<number, Viaje>; esc: number } | null = null, retiro: Viaje | null = null, pases: EnMarcha[] = [];
  // En la escena fija con `?gente=0`, el patio solo: es la imagen del mundo sin WebGL, donde las personas se paran después (`scripts/capturas-mundo.mjs`).
  const url = new URLSearchParams(typeof location === "undefined" ? "" : location.search), sola = url.has("pose") && url.get("gente") === "0";
  const salas = (): (Gente | null)[] => [publico, entran, ...bloques.map((b) => b.sala), ...[...pegan.values()].map((p) => p.sala)], soltar = (): void => salas().forEach((s) => s?.destruir());
  const palo = B.add(crearPalo(LARGO_DEL_PALO)), venda = B.add(crearVenda(0xd81f45)), enLaCara = new Group();
  enLaCara.add(venda.malla);
  palo.malla.userData.que = "palo";
  venda.malla.userData.que = "venda";
  B.add({ dispose: soltar });
  /** Dónde está quien pega mientras la piñata cuelga, y si ya se lo puso alguna vez. */
  let buscaba = false;
  let pegaEn: Aca = { x: 0, y: 0, z: 0, giro: 0, esc: 1, corre: 0, enSuSitio: false };
  /** Quién tiene el palo ahora, dónde se pararía quien lo acaba de dar, y a quién lo sigue el palo (nadie, cuando va de una mano a la otra o ya cayó). */
  let escDe = 1, parado = false, pulso = 0, pega = 0, dejaEn = pegaEn, lleva: Gente | null = null;
  const darPalo = (s: Gente | null): void => {
    if (s === lleva) return;
    lleva?.soltar(palo.malla);
    lleva = s;
    if (s) s.sostener(0, palo.malla, "habil");
    else grupo.add(palo.malla);
  };

  const suDuena = (i: number): { sala: Gente; alcance: Vector3 } => pegan.get(i) as { sala: Gente; alcance: Vector3 };
  /** Con cuánto detalle va quien espera en el lugar `j`, del que mejor se ve al que peor. Quien salió al frente o al medio se ve grande: nunca va con el más simple. */
  const detalleDe = (j: number): Distancia => {
    const nivel = motor.ajustes.nivel, i = sentados[j] as number, alFrente = !!frente?.has(i) || !!medio?.viajes.has(i);
    if (nivel === "alta" ? j < DE_CERCA || alFrente : nivel === "media" && alFrente) return "cerca";
    return nivel === "alta" || alFrente || (nivel !== "minima" && j < 20) ? "lejos" : "muylejos";
  };
  /** Quien pega y quien entra tarde, siempre a la vista: con todo el detalle, y si la calidad baja, con el simple. */
  const deCerca = (): OpcionesDeGente => (justo() ? { distancia: "lejos" } : { distancia: "cerca", cambia: true });
  /**
   * Las versiones más simples, por si la calidad baja: quiénes y con qué detalle, y las piezas que faltan moldear. Va una por cuadro con el show ya
   * andando, así el primero no tarda más y, si la compu se cansa, en ese momento no queda nada que moldear.
   */
  let previstas: (readonly [quienes: readonly number[], detalle: Distancia])[] = [], piezas: (() => void)[] = [], miradas: unknown = null;
  const prever = (quienes: readonly number[], detalle: Distancia): void => {
    previstas.push([quienes, detalle]);
    miradas = null;
  };
  /** A quiénes de las que van a entrar ya se dejó listas. */
  const preparadas = new Set<number>();
  /**
   * Deja listas a las que siguen en la lista después de `desde`, como las elige `relevar`: las que `puede` entrar. Con mucha gente, a buena parte de las primeras les cae su
   * dulce antes de que les toque, y las que entran están más lejos. Va otra vez cada vez que entra un bloque.
   */
  const preparar = (desde: number, puede: (i: number) => boolean): void => {
    const van = new Set<number>();
    for (let i = desde; van.size < SE_PREPARAN; van.add(i)) if ((i = siguienteEspera((q) => puede(q) && !van.has(q), claves.length, i)) < 0) break;
    const nuevas = [...van].filter((i) => !preparadas.has(i));
    for (const i of nuevas) preparadas.add(i);
    if (nuevas.length) for (const con of conTodas ? (["lejos", "muylejos"] as const) : (["muylejos"] as const)) {
      // Se suman a lo que falta, sin volver a mirar a todas.
      previstas.push([nuevas, con]);
      if (miradas) piezas.push(...piezasQueFaltan(nuevas.map((i) => claves[i] as Clave), con));
    }
  };
  const adelantar = (): void => {
    // Los puntos son otros cuando llegan las formas propias de alguien: ahí se mira otra vez, porque sus piezas también son otras.
    const puntos = publico?.malla.geometry.getAttribute("position");
    if (!piezas.length && puntos && puntos !== miradas) {
      miradas = puntos;
      piezas = previstas.flatMap(([quienes, detalle]) => piezasQueFaltan(quienes.map((i) => claves[i] as Clave), detalle));
    }
    piezas.shift()?.();
  };
  /** Pone a cada quien con el detalle de la calidad de ahora. Si bajó: los mismos, en el mismo lugar y con la misma ropa, dibujados con menos detalle. */
  const aliviar = (): void => {
    detalle = motor.ajustes.nivel;
    movidos.clear();
    sentados.forEach((_, j) => publico?.acercar(j, detalleDe(j)));
    // Quienes pegan y quienes entraron tarde, también.
    if (justo()) for (const s of salas()) if (s !== publico && !bloques.some((b) => b.sala === s)) for (let j = 0; j < (s?.cuantos ?? 0); j++) s?.acercar(j, "lejos");
    for (const b of bloques) b.quienes.forEach((i, j) => b.sala.acercar(j, detalleDelRelevo(i)));
  };
  /** Con cuánto detalle va quien entró en un relevo: en las gradas se ve chico. Si corre al medio se ve grande, igual que quien estaba desde el principio (`detalleDe`). */
  const detalleDelRelevo = (i: number): Distancia => {
    const nivel = motor.ajustes.nivel, alMedio = !!medio?.viajes.has(i);
    return alMedio && !justo() ? "cerca" : nivel === "minima" && !alMedio ? "muylejos" : "lejos";
  };
  const armar = (e: EntradaPinata): void => {
    const r = e.ronda, parada = e.w < e.h, nivel = motor.ajustes.nivel, nueva = `${parada}|${r.pega}|${(r.pases ?? []).map((p) => p.a).join()}`;
    if (nombres !== r.nombres) {
      nombres = r.nombres;
      seArmo = (sigue && SE_ARMO.get(nombres)) || nivel;
      SE_ARMO.set(nombres, seArmo);
      claves = clavesDeLasLineas(nombres).map((k, i) => k ?? (`${i + 1}` as Clave));
      armada = "";
    }
    if (nueva === armada) {
      if (nivel !== detalle) aliviar();
      return;
    }
    armada = nueva;
    bancas?.geometry.dispose();
    bancas?.removeFromParent();
    bancas = new Mesh(B.add(moldeDeBancas(tema, parada).geometria()), matBancas);
    bancas.frustumCulled = false;
    grupo.add(bancas);
    darPalo(null);
    palo.malla.removeFromParent();
    enLaCara.removeFromParent();
    // Se sueltan al final, con la gente nueva ya armada: así los moldes de cada quien no se hacen otra vez en el medio del show.
    const deAntes = salas();
    relevos.length = 0;
    bloques = [];
    publico = entran = frente = medio = retiro = corridos = null;
    enElHueco = false;
    pegan = new Map();
    pases = [];
    gente.clear();
    // Al girar la pantalla puede entrar menos gente: de quien ya no se ve no queda ni su lugar ni su nombre.
    adonde.clear();
    movidos.clear();
    dorados.clear();
    buscaba = false;
    const lugares = [...repartir(claves.length, r.pega, parada, SE_VEN[seArmo][parada ? 1 : 0])];
    sentados = lugares.map(([i]) => i);
    asientos = parada ? lugares.map(([quien, lugar]) => ({ quien, lugar, desde: 0 })) : [];
    entro = -1;
    caen = new Map((r.caidas ?? []).map((c) => [c.quien, c.at]));
    pasaron.clear();
    for (const i of [r.pega, ...sentados]) pasaron.add(i);
    conTodas = nivel !== "minima";
    [previstas, piezas] = [[], []];
    preparadas.clear();
    if (lugares.length) {
      const sala = (publico = crearGente(sentados.map((i) => claves[i] as Clave), { distancia: detalleDe, cambia: true }));
      sala.malla.name = "gente";
      grupo.add(sala.malla);
      lugares.forEach(([i, lugar], j) => gente.set(i, { sala, j, lugar, raiz: false }));
    }
    // Quien va a pegar más adelante ya está hecho, y hasta su turno se lo ve en su lugar, con los demás.
    const conPalo = [r.pega, ...(r.pases ?? []).map((p) => p.a)];
    if (!justo()) prever([...conPalo, ...(nivel === "alta" ? sentados.slice(0, DE_CERCA) : [])], "lejos");
    if (conTodas) prever(sentados, "muylejos");
    // En una pantalla parada, también quienes van a entrar cuando otra persona les deje su lugar.
    if (parada) {
      // La primera en entrar lo hace después de que alguien atajó y se fue.
      const desde = Math.min(Infinity, ...caen.values()) + RELEVO.festeja + RELEVO.todo;
      preparar(-1, (i) => !pasaron.has(i) && !((caen.get(i) ?? Infinity) < desde));
    }
    for (const i of conPalo) {
      const suya = crearGente([claves[i] as Clave], deCerca()), alcance = new Vector3();
      suya.malla.rotation.order = "YXZ";
      suya.malla.userData.figura = "chico";
      grupo.add(suya.malla);
      // El alcance se mide una vez: con el gesto en el golpe, recostado y mirando a la piñata.
      suya.poner(0, 0, 0, 0);
      posar(suya, "pega", 0, 0, { avance: GOLPE });
      alcance.set(0, LARGO_DEL_PALO - 9, 0).applyMatrix4(suya.agarre(0, "habil", M)).applyMatrix4(N.makeRotationX(-RECLINA)).applyMatrix4(N.makeRotationY(MIRA_QUIEN_PEGA));
      suya.malla.visible = i === r.pega;
      pegan.set(i, { sala: suya, alcance });
    }
    aliviar();
    pega = r.pega;
    gente.set(pega, { sala: suDuena(pega).sala, j: 0, lugar: null, raiz: true });
    darPalo(suDuena(pega).sala);
    suDuena(pega).sala.sostener(0, enLaCara, "cabeza");
    for (const s of deAntes) s?.destruir();
  };

  /** Suma a quienes no se veían y tienen que entrar. Una sola vez. */
  const sumar = (quienes: readonly number[]): void => {
    const faltan = quienes.filter((i) => !gente.has(i));
    if (!faltan.length || entran) return;
    const sala = (entran = crearGente(faltan.map((i) => claves[i] as Clave), deCerca()));
    if (!justo()) prever(faltan, "lejos");
    grupo.add(sala.malla);
    faltan.forEach((i, j) => gente.set(i, { sala, j, lugar: null, raiz: false }));
  };
  /** Quien se acerca a la cámara va con el mejor detalle que aguanta la compu. Si se armó con lo mínimo, sigue como estaba: ahí no se moldea nada a mitad del juego. */
  const acercar = (quienes: readonly number[]): void => {
    if (conTodas) for (const i of quienes) {
      const m = gente.get(i);
      movidos.delete(i);
      if (m && m.sala === publico) m.sala.acercar(m.j, detalleDe(m.j));
      else if (m && relevos.some((x) => x.entra === i)) m.sala.acercar(m.j, detalleDelRelevo(i));
    }
  };

  /** Dónde está alguien a la hora `t`, o null si todavía no se lo ve. */
  const lugarDe = (i: number, t: number): Aca | null => {
    const m = gente.get(i), v = medio?.viajes.get(i), f = frente?.get(i), l = m?.lugar;
    let a: Aca | null = l ? quieta(l) : m?.raiz && i === pega ? pegaEn : null;
    for (const x of relevos) {
      // Quien se va con su dulce, hasta que salió de la pantalla, y quien entra a su lugar, desde que aparece por el costado.
      if (x.sale === i && t >= x.va.desde) a = t < x.va.desde + x.va.dura ? enViaje(x.va, t, quieta(x.lugar).giro, Math.sign(x.lugar.x) * 1.2, x.lugar.esc, x.lugar.esc) : null;
      if (x.entra === i && t < x.viene.desde + x.viene.dura) a = t >= x.viene.desde ? enViaje(x.viene, t, -Math.sign(x.lugar.x) * 1.2, quieta(x.lugar).giro, x.lugar.esc, x.lugar.esc) : null;
    }
    for (const p of pases) {
      if (p.a === i && t >= p.at && t < p.at + PASE.arrima) {
        // Llega al lado, toma el palo y se arrima.
        const v = enViaje(p.viene, t, p.lugar ? quieta(p.lugar).giro : 0, MIRA_QUIEN_PEGA, p.lugar?.esc ?? BANCA.esc, escDe), k = suave(t, p.at + PASE.seArrima, p.at + PASE.arrima);
        // Al lado de donde está de verdad quien pegó, que siguió a la piñata, y sin salirse de la pantalla.
        const como = parado ? "parada" : "ancha", cual = p.deAtras ? "atras" : "adelante", lado = AL_LADO[como][cual], de = DE_PEGAR[como][cual], borde = parado ? -186 : -420, junto = v.x + Math.max(borde - lado.x, dejaEn.x - de.x) * suave(t, p.at + PASE.sale, p.at + PASE.llega);
        a = { ...v, x: junto + (pegaEn.x - junto) * k, y: v.y + (pegaEn.y - v.y) * k, z: v.z + (pegaEn.z - v.z) * k };
      } else if (p.de === i && t >= p.at + PASE.da && t < p.at + PASE.enSuLugar) {
        // Sale de donde pegó, y no de un punto fijo: los primeros pasos llevan esa diferencia.
        const v = enViaje(p.vuelve, t, MIRA_QUIEN_PEGA, p.lugar ? quieta(p.lugar).giro : 0, escDe, p.lugar?.esc ?? BANCA.esc), k = 1 - suave(t, p.at + PASE.seVa + 0.1, p.at + PASE.enSuLugar - 0.15), de = DE_PEGAR[parado ? "parada" : "ancha"][p.deAtras ? "atras" : "adelante"];
        a = { ...v, x: v.x + (dejaEn.x - de.x) * k, z: v.z + (dejaEn.z - de.z) * k };
      }
    }
    if (i === pega && retiro) a = enViaje(retiro, t, pegaEn.giro, 0.55, pegaEn.esc, pegaEn.esc);
    if (f && t >= f.desde) a = enViaje(f, t, a?.giro ?? 0, -0.32 * Math.sign(f.a(Infinity).x), a?.esc ?? BANCA.esc, BANCA.esc);
    const esc = medio?.esc ?? 1;
    if (v && t >= v.desde) a = enViaje(v, t, a?.giro ?? 0, 0, a?.esc ?? esc, esc);
    const s = corridos?.get(i);
    return s && t >= s.desde ? enViaje(s, t, a?.giro ?? 0, -0.4 * Math.sign(s.a(Infinity).x), a?.esc ?? esc, enElHueco && parado ? PARADA.esc : a?.esc ?? esc) : a;
  };

  /** Los pases del palo, cada uno a su hora: quien sigue deja su lugar, y cuando ya tiene el palo, ese lugar es de quien pegaba. */
  const turnar = (e: EntradaPinata): void => {
    for (const p of (e.ronda.pases ?? []).slice(Math.max(0, pases.length - 1))) {
      if (e.t < p.at) break;
      if (!pases.some((x) => x.a === p.a)) {
        const m = gente.get(p.a), lugar = m?.lugar ?? null;
        if (m) guardar(m);
        const deAtras = suDuena(p.de).alcance.z > DE_ATRAS;
        pases.push({ ...p, lugar, deAtras, ...cambioDePalo(lugar, parado, p.at, PASE, deAtras) });
        gente.set(p.a, { sala: suDuena(p.a).sala, j: 0, lugar: null, raiz: true });
      }
      const deja = gente.get(p.de);
      if (e.t >= p.at + PASE.da && deja) deja.lugar = pases.find((x) => x.a === p.a)?.lugar ?? null;
    }
    pega = conElPalo(e.ronda.pega, e.ronda.pases ?? [], e.t);
  };

  /** La malla de quien va a entrar y de las que le siguen en la lista, que todavía no se ven. */
  const otroBloque = (primera: number, esperan: (i: number) => boolean): (typeof bloques)[number] => {
    const quienes = [primera];
    while (quienes.length < EN_UN_BLOQUE) {
      const i = siguienteEspera((q) => esperan(q) && !quienes.includes(q) && !bloques.some((b) => b.quienes.includes(q)), claves.length, quienes.at(-1) as number);
      if (i < 0) break;
      quienes.push(i);
    }
    const sala = crearGente(quienes.map((i) => claves[i] as Clave), { distancia: (j) => detalleDelRelevo(quienes[j] as number), cambia: true }), b = { sala, quienes };
    grupo.add(sala.malla);
    quienes.forEach((_, j) => guardar({ sala, j, lugar: null, raiz: false }));
    bloques.push(b);
    preparar(quienes.at(-1) as number, (q) => esperan(q) && !bloques.some((x) => x.quienes.includes(q)));
    return b;
  };
  /**
   * En una pantalla parada, el lugar de quien ya tiene su dulce pasa a quien todavía espera, siguiendo la lista. Se decide a su hora y con lo que se sabía a esa
   * hora: si la vista se arma otra vez en el medio del show (gira la pantalla, se pierde la placa), salen los mismos relevos. No mira quién gana, que acá no se sabe.
   */
  const relevar = (e: EntradaPinata): void => {
    const r = e.ronda, turnos = r.pases ?? [], fin = Math.min(e.rotura >= 0 ? e.t - e.rotura : Infinity, r.faltan ? r.desde : Infinity);
    if (!asientos.length || pasaron.size >= claves.length) return;
    /** A qué hora puede dejar su lugar quien está en él. El de quien se fue a pegar es de quien le dio el palo, que se queda. */
    const libre = (a: (typeof asientos)[number]): number => {
      const llega = r.llega[a.quien] ?? -1, en = llega < 0 ? Infinity : Math.max(a.desde, llega + RELEVO.festeja);
      return turnos.some((p) => p.a === a.quien && p.at <= en) ? Infinity : en;
    };
    for (;;) {
      const a = asientos.reduce<(typeof asientos)[number] | null>((q, x) => (libre(x) < (q ? libre(q) : Infinity) ? x : q), null), en = a ? libre(a) : Infinity;
      if (!a || en > e.t || en >= fin) return;
      const faltaba = (i: number): boolean => (r.sale[i] ?? -1) < 0 || (r.sale[i] as number) > en;
      if (!hayTiempoDeRelevo(claves.reduce((q, _, i) => q + +faltaba(i), 0), r.estrellas, claves.length)) return;
      // Las que pueden irse casi a la misma hora y por el mismo costado van juntas.
      const juntas = asientos.filter((x) => Math.sign(x.lugar.x) === Math.sign(a.lugar.x) && libre(x) <= en + RELEVO.juntas).sort((x, y) => libre(x) - libre(y));
      // Ni quien ya salió, ni quien ya está adentro, ni a quien le cae su dulce o tiene que ir a pegar antes de haber llegado.
      const puede = (q: number): boolean => !pasaron.has(q) && faltaba(q) && !((caen.get(q) ?? Infinity) < en + RELEVO.todo);
      let ultima = entro;
      const entran: number[] = [];
      for (const _ of juntas) {
        const i = siguienteEspera((q) => puede(q) && !entran.includes(q) && !turnos.some((p) => p.a === q && p.at < en + RELEVO.todo), claves.length, ultima);
        if (i >= 0) entran.push((ultima = i));
      }
      if (!entran.length) return;
      const salen = juntas.slice(0, entran.length), suLugar = (i: number): Lugar | null => asientos.find((x) => x.quien === i)?.lugar ?? null, andan: Anda[] = [
        ...relevos.flatMap((x) => [x.va, x.viene].map((v) => ({ v, esc: x.lugar.esc, desde: v.desde, hasta: v.desde + v.dura }))),
        ...turnos.filter((p) => p.at < en + RELEVO.todo && p.at + PASE.enSuLugar > en).flatMap((p) => {
          const { viene, vuelve } = cambioDePalo(suLugar(p.a), true, p.at, PASE, suDuena(p.de).alcance.z > DE_ATRAS);
          return [viene, vuelve].map((v) => ({ v, esc: AL_PASAR, desde: p.at, hasta: p.at + PASE.enSuLugar }));
        }),
      ], hechos = relevosDe(salen.map((x) => ({ lugar: x.lugar, desde: libre(x) })), en, andan, puntasDelRelevo(e.w / e.mundo.k, e.h / e.mundo.k));
      for (const [k, x] of salen.entries()) {
        const h = hechos[k];
        if (!h) {
          x.desde = Math.max(libre(x), en) + RELEVO.otraVez;
          continue;
        }
        const entra = entran.shift() as number, b = bloques.find((q) => q.quienes.includes(entra)) ?? otroBloque(entra, puede);
        relevos.push({ ...h, sale: x.quien, entra, lugar: x.lugar });
        gente.set(entra, { sala: b.sala, j: b.quienes.indexOf(entra), lugar: x.lugar, raiz: false });
        pasaron.add((entro = entra));
        Object.assign(x, { quien: entra, desde: h.viene.desde + h.viene.dura + RELEVO.festeja });
      }
    }
  };

  /** Arma los viajes de las últimas personas, una vez cada uno: cuando ya se sabe quiénes son, y cuando la piñata se abre. */
  const viajes = (e: EntradaPinata): void => {
    turnar(e);
    const r = e.ronda, parada = e.w < e.h, abrio = e.t - e.rotura;
    if (!frente && !parada && r.faltan && r.faltan.length <= TOPE_AL_FRENTE && r.faltan.length < r.nombres.length) {
      // Quien va a dar el que la abre se queda con el palo, o está yendo a tomarlo.
      const sigue = (r.pases ?? []).at(-1)?.a ?? r.pega, van = r.faltan.filter((i) => i !== sigue), andan = pases.filter((p) => e.t < p.at + PASE.enSuLugar);
      sumar(van);
      const lista = alFrente(van.map((i) => gente.get(i)?.lugar ?? null), r.desde + 0.12, 1.18, andan.flatMap((p) => [p.viene, p.vuelve]));
      frente = new Map(van.map((i, k) => [i, lista[k] as Viaje]));
      acercar(van);
    }
    if (medio || e.rotura < 0) return;
    // En una pantalla parada, a quien le toca una luz de la ola y no se lo veía entra corriendo.
    const van = [...new Set([...r.corren, ...(!r.corren.length && r.faltan ? r.faltan.filter((i) => !gente.has(i)) : [])])].sort((a, b) => a - b);
    sumar(van);
    const de = van.map((i, k) => {
      const p = lugarDe(i, abrio);
      return p ? { x: p.x, y: p.y, z: p.z, enSuSitio: p.enSuSitio } : { x: (k % 2 ? -1 : 1) * ((parada ? 260 : 800) + 40 * k), y: 0, z: 142, enSuSitio: false };
    });
    const { viajes: vs, esc } = alMedio(de, parada, abrio + 0.06, 0.82);
    medio = { viajes: new Map(van.map((i, k) => [i, vs[k] as Viaje])), esc };
    if (!medio.viajes.has(pega)) retiro = new Viaje({ x: pegaEn.x, y: 0, z: pegaEn.z }, [{ a: parada ? DESPUES_DE_PEGAR.parada : DESPUES_DE_PEGAR.ancha }], abrio + ULTIMO_PALO, 0.7);
    acercar(van);
  };

  /** Cuando empieza la fiesta, quienes quedaron en el medio y no ganaron se corren a los costados. */
  const despejar = (e: EntradaPinata): void => {
    if (corridos || !sacados.size) return;
    const t0 = e.t - e.corona, parada = e.w < e.h, al = parada ? AL_COSTADO.parada : AL_COSTADO.ancha;
    corridos = new Map();
    const quedan = [...(medio?.viajes.keys() ?? [])].filter((i) => !sacados.has(i)), solas = quedan.length === 1 && sacados.size === 1;
    for (const i of quedan) {
      const p = lugarDe(i, t0);
      if (!p) continue;
      if (solas) {
        enElHueco = true;
        corridos.set(i, dejarElMedio(p, parada, t0 + 0.05));
        continue;
      }
      const lado = Math.sign(p.x) || 1, va = parada && lado < 0 && retiro ? AL_COSTADO.juntoAQuienPego : al;
      corridos.set(i, new Viaje({ x: p.x, y: 0, z: p.z }, [{ a: { x: lado * va.x, y: 0, z: va.z } }], t0 + 0.05, 0.6));
    }
  };

  /** Lo que agarra alguien, en el patio. */
  const agarre = (m: Muneco, lado: "manos" | "habil" | "otra" | "cabeza", fuera: Matrix4): Matrix4 => {
    m.sala.agarre(m.j, lado, fuera);
    return m.raiz ? fuera.premultiply(m.sala.malla.matrix) : fuera;
  };
  /** Cuánto pasó de tener el dulce entre las dos manos a tenerlo en una, de 0 a 1: con el golpe, la otra echa mistura. */
  const enUnaMano = (e: EntradaPinata, i: number): number => {
    // A la hora en que se movió por última vez: así el dulce no se le adelanta a la mano de quien descansa.
    const corona = e.corona - (e.t - (movidos.get(i) ?? e.t));
    return e.ronda.luces.some((l) => l.para === i) ? 0 : suave(corona * e.ronda.ritmo, 0, 0.16 + 0.2 * hash(i, 601));
  };
  /** A qué hora dio el palo alguien a quien le cayó su dulce pegando, o nada si no pegaba. */
  const dioElPalo = (e: EntradaPinata, i: number): number | undefined => {
    const p = e.ronda.pases?.find((x) => x.de === i);
    return p && p.at + PASE.da;
  };
  /** Dónde queda el dulce de alguien, con su giro y su tamaño: en las manos, en una sola cuando la otra echa mistura, o en la cabeza de quien pega, que no lo ve venir, hasta que da el palo y lo toma. */
  const enLasManos = (m: Muneco, e: EntradaPinata, i: number, fuera: Matrix4): Matrix4 => {
    let suyo = enMano.get(i);
    if (suyo && descansan.has(i)) return fuera.copy(suyo);
    if (!suyo) enMano.set(i, (suyo = new Matrix4()));
    return fuera.copy(suyo.copy(buscarSusManos(m, e, i, fuera)));
  };
  const buscarSusManos = (m: Muneco, e: EntradaPinata, i: number, fuera: Matrix4): Matrix4 => {
    const dio = dioElPalo(e, i), enLaCabeza = dio === undefined ? 0 : 1 - suave(e.t, dio, dio + TOMANDO);
    if (enLaCabeza > 0) agarre(m, "cabeza", H).multiply(M.makeTranslation(0, 17.5, 0));
    if (enLaCabeza === 1) return fuera.copy(H).multiply(M.makeScale(EN_MANO, EN_MANO, EN_MANO));
    const alza = enUnaMano(e, i);
    agarre(m, "manos", fuera).multiply(M.makeTranslation(0, 2.4, 1.2));
    if (alza > 0) {
      const esc = fuera.getMaxScaleOnAxis();
      V.setFromMatrixPosition(fuera).lerp(W.setFromMatrixPosition(agarre(m, "otra", M)).setY(W.y + 4 * esc), alza);
      fuera.compose(V, Q, T.setScalar(esc));
    }
    if (enLaCabeza > 0) {
      const esc = fuera.getMaxScaleOnAxis();
      fuera.compose(V.setFromMatrixPosition(fuera).lerp(W.setFromMatrixPosition(H), enLaCabeza), Q, T.setScalar(esc));
    }
    return fuera.multiply(M.makeScale(EN_MANO, EN_MANO, EN_MANO));
  };

  /** Lo que hace alguien ahora. `propia` es la pose que trae puesta quien pega. */
  const actuar = (e: EntradaPinata, i: number, m: Muneco, aca: Aca, pin: Punto, medioDeLaRonda: Punto, propia: Pose | null = null, suComo: ComoPosa = {}): void => {
    const r = e.ronda, t = e.t, dio = dioElPalo(e, i), h = hash(i, 601), llega = r.llega[i] ?? -1, falta = r.faltan?.includes(i) ?? false, suya = r.luces.find((l) => l.para === i), palos = e.golpes ?? [], ultimo = palos[palos.length - 1]?.edad ?? -1;
    let pose: Pose = propia ?? "quieto", como: ComoPosa = suComo, mira: P3 = [pin.x, pin.y - 10, pin.z];
    const cambia = (a: Pose, k: number): void => {
      como = { desde: pose, k: clamp(k, 0, 1) };
      pose = a;
    };
    if (!propia) {
      // Mientras espera: hay quien alienta todo el tiempo y quien se entusiasma con cada palo.
      const dura = 0.8 + 0.7 * h;
      if (h < 0.34) pose = "alienta";
      else if (ultimo >= 0 && ultimo < dura) cambia("alienta", ultimo / 0.2);
      else if (ultimo >= 0 && ultimo < dura + 0.3) {
        pose = "alienta";
        cambia("quieto", (ultimo - dura) / 0.3);
      }
    }
    // Quien va a tomar el palo deja de alentar en el camino.
    if (!propia && r.pases?.some((x) => x.a === i && t > x.at + 0.5)) {
      pose = "quieto";
      como = {};
    }
    if (e.rotura >= 0 && falta) {
      // Las últimas miran bajar las luces, todas igual.
      pose = "quieto";
      como = {};
      mira = [medioDeLaRonda.x, medioDeLaRonda.y, medioDeLaRonda.z];
    }
    for (const o of e.rotura < 0 ? (r.miran ?? []) : []) {
      const el = o.id === i ? null : lugarDe(o.id, t);
      // A quien le toca se entusiasma mirando la piñata. Los demás lo miran.
      if (el) mira = [mira[0] + (el.x - mira[0]) * o.cuanto, mira[1] + (el.y + 0.8 * ALTO * el.esc - mira[1]) * o.cuanto, mira[2] + (el.z - mira[2]) * o.cuanto];
      else if (o.id === i && !propia && pose === "quieto") cambia("alienta", o.cuanto);
    }
    // El suyo casi sale: se agarra la cara, como en los otros juegos. Cuando vuelve a entrar sigue jugando, y alienta.
    if (r.asoma?.quien === i && !propia) cambia("lamenta", r.asoma.cuanto * 1.6);
    // Quien pega no suelta el palo: con la otra mano se sube la venda y mira, con la misma cara de susto.
    const mirando = propia ? espia(e, i) : 0;
    if (mirando > 0) como = { ...como, ...(mirando > 0.5 ? { animo: "triste" as const } : {}), arregla: (s) => void (s.brazos = [s.brazos[0], llevar(s.brazos[1], EN_LA_VENDA, mirando)]) };
    /** Salta, lo agarra en el aire justo a su hora, y se lo queda contra el pecho. */
    const ataja = (ya: number, ventana: number): void => {
      const avance = ATRAPA + ya / SALTO;
      if (avance >= 1) {
        pose = "sostiene";
        como = {};
      } else {
        const antes = pose;
        pose = "ataja";
        como = avance < 0.7 ? { avance, desde: antes === "ataja" ? "quieto" : antes, k: clamp((ya + ventana) / 0.16, 0, 1) } : { avance, desde: "sostiene", k: 1 - suave(avance, 0.7, 1) };
      }
    };
    if (llega >= 0 && t > llega - ATRAPA * SALTO && dio === undefined) ataja(t - llega, ATRAPA * SALTO);
    // A quien le cayó pegando, cuando ya dio el palo: lo toma y se queda con él, como los demás.
    if (dio !== undefined && t >= dio) {
      const k = suave(t, dio, dio + TOMANDO);
      pose = k < 1 ? "pega" : "sostiene";
      como = k < 1 ? { avance: 0, desde: "sostiene", k: 1 - k } : {};
    }
    if (suya) {
      // Hasta que las tocan, todas las últimas hacen lo mismo. Recién ahí, quien tiene una estrella la levanta.
      const ya = t - suya.llega;
      ataja(ya, BAILE.manos);
      if (suya.estrella && ya >= 0) {
        pose = "gana";
        como = {};
      }
      if (ya > 0.2) mira = [aca.x * 0.4, 130, 500];
    } else if (e.corona >= 0 && r.luces.length) {
      // Con el golpe todo el patio le echa mistura a quien ganó, con una mano: en la otra tiene su dulce. Entre puñado y puñado, festeja.
      const tau = e.corona * r.ritmo, k = gestoDeMistura(tau, h);
      if (k !== null) {
        const primera = tau < 1;
        como = k < 0.8 ? { avance: k, desde: primera ? pose : "festeja", k: k / 0.16 } : { avance: k, desde: "festeja", k: 1 - (k - 0.8) / 0.2 };
        pose = "tira";
      } else if (tau > MISTURA.desde + MISTURA.tarda) {
        pose = "festeja";
        como = {};
      }
      const gana = lugarDe(r.luces[0]?.para ?? -1, t);
      if (gana) mira = [gana.x, 150, gana.z];
    }
    if (aca.corre > 0) {
      if (pose === "pega") pose = "quieto";
      cambia("corre", aca.corre);
      // Corre con su dulce contra el pecho.
      if (dio !== undefined || (llega >= 0 && t >= llega)) como = { ...como, arriba: "sostiene" };
    }
    if (m.raiz) {
      V.set(...mira).applyMatrix4(N.copy(m.sala.malla.matrix).invert());
      mira = [V.x, V.y, V.z];
      m.sala.poner(0, 0, 0, 0);
    } else m.sala.poner(m.j, aca.x, aca.y, aca.z, aca.giro, aca.esc);
    // Con el dulce en una mano, esa va contra el pecho: en alto le tapaba la cara a quien tiene al lado.
    const baja = llega >= 0 && t >= llega && (dio === undefined || t >= dio) ? enUnaMano(e, i) : 0;
    if (baja > 0) como = { ...como, arregla: (s) => void (s.brazos = [s.brazos[0], llevar(s.brazos[1], EN_EL_PECHO, baja)]) };
    posar(m.sala, pose, t, m.j, { ...como, mira, atento: i === pega && e.rotura < 0.3 ? 0.15 : 0.9 });
  };

  /** Si en este cuadro alguien puede quedarse como estaba: en lo justo y con gente de más, quien está en su lugar sin nada que atajar (`RITMO`). */
  const descansa = (e: EntradaPinata, i: number, m: Muneco, aca: Aca): boolean => {
    const nivel = motor.ajustes.nivel, r = e.ronda, t = e.t, antes = movidos.get(i), llega = r.llega[i] ?? -1, ya = t - llega;
    // Quien entró por relevo va en otra malla, y descansa igual que quien le dejó el lugar.
    const puesto = m.sala === publico ? m.j : bloques.some((b) => b.sala === m.sala) ? asientos.findIndex((x) => x.quien === i) : -1;
    if ((nivel !== "baja" && nivel !== "minima") || puesto < 0 || !aca.enSuSitio || antes === undefined || t <= antes) return false;
    if ((llega >= 0 && ya > -0.6 && ya < 0.7) || r.asoma?.quien === i || r.luces.some((l) => l.para === i) || r.pases?.some((p) => p.a === i && t > p.at)) return false;
    // Si el patio se armó con esta calidad, o la lista es corta, no hay a quién hacerle lugar.
    const caben = SE_VEN[nivel][parado ? 1 : 0];
    if (sentados.length <= caben) return false;
    // Cada quien a su hora, para que no se muevan todos en el mismo cuadro.
    const ritmo = RITMO[nivel][puesto < caben ? 0 : 1][e.corona >= 0 ? 2 : llega >= 0 && ya > 0 ? 1 : 0], fase = hash(i, 607);
    return ritmo < Infinity && Math.floor(t * ritmo + fase) === Math.floor(antes * ritmo + fase);
  };
  /** Pone la malla entera de alguien donde va, y recostada si está pegando. */
  const ponerRaiz = (malla: Mesh, aca: Aca, reclina = 0, inclina = 0): void => {
    malla.visible = true;
    malla.position.set(aca.x, aca.y, aca.z);
    malla.rotation.set(reclina, aca.giro, inclina);
    malla.scale.setScalar(aca.esc);
    malla.updateMatrix();
  };
  /** Quien pega: da vueltas, busca la piñata a tientas, le pega y, cuando se abre, se levanta la venda y mira, o corre. Si le cae su dulce, le da el palo a otra persona. */
  const ponerQuienPega = (e: EntradaPinata, pin: Punto, R: number, medioDeLaRonda: Punto): void => {
    const ch = e.chico, g = ch.golpe, esc = (escDe = (127 / ALTO) * (e.mundo.ks / e.mundo.k));
    parado = e.w < e.h;
    turnar(e);
    if (e.rotura < ULTIMO_PALO || !buscaba) {
      buscaba = true;
      pulso = g ? suave(g.avance, 0.12, GOLPE - 0.06) * (1 - suave(g.avance, GOLPE + 0.1, 0.92)) : 0;
      // A un palo de donde cree que está. En el golpe, el paso y el salto justos para que la punta llegue a la olla. Si le erra, se queda corto.
      const cree = (ch.busca - e.w / 2) / e.mundo.k, puesto = (alcance: Vector3): Aca => {
        const x = cree + (pin.x - cree) * (g?.erra ? 0 : pulso) - R * 0.6 - alcance.x * esc;
        const sube = g ? Math.max(0, pin.y - R * 0.55 - alcance.y * esc) * (g.erra ? 0.28 : 1) * suave(g.avance, 0.26, GOLPE) * (1 - suave(g.avance, GOLPE + 0.03, 0.84)) : 0;
        return { x, y: sube + 2.4 * Math.abs(Math.sin(ch.paso)) * (ch.amp / 0.45) * esc, z: 12 - alcance.z * esc, giro: MIRA_QUIEN_PEGA + ch.vueltas * Math.PI * 2, esc, corre: 0, enSuSitio: false };
      };
      pegaEn = puesto(suDuena(pega).alcance);
      dejaEn = puesto(suDuena(pases.at(-1)?.de ?? pega).alcance);
    }
    viajes(e);
    const m = gente.get(pega) as Muneco, aca = lugarDe(pega, e.t) ?? pegaEn, corre = !!medio?.viajes.has(pega), pase = pases.find((p) => p.a === pega);
    ponerRaiz(m.sala.malla, aca, -RECLINA * pulso * (1 - suave(e.rotura, 0.15, ULTIMO_PALO)), ch.inclina * 0.9);
    // Con las dos manos en el palo desde que deja de dar vueltas, o desde que se lo dan, y hasta que la abre.
    const loTiene = pase ? suave(e.t, pase.at + PASE.da, pase.at + PASE.arrima) : suave(ch.vueltas, 2.6, 3);
    if (e.rotura < 0.8) actuar(e, pega, m, aca, pin, medioDeLaRonda, "pega", { avance: g?.avance ?? 0, desde: "quieto", k: loTiene * (1 - suave(e.rotura, 0.5, 0.78)) });
    else actuar(e, pega, m, aca, pin, medioDeLaRonda);
    // La venda pasa con el palo. Sube a la frente cuando la piñata se abre, o un momento si casi sale su dulce.
    const ve = Math.max(suave(e.rotura, 0.25, 0.5), espia(e, pega));
    if (enLaCara.parent !== m.sala.malla) {
      for (const x of pegan.values()) x.sala.soltar(enLaCara);
      m.sala.sostener(0, enLaCara, "cabeza");
    }
    venda.malla.position.set(0, 7.4 * ve, 0);
    venda.malla.rotation.set(-0.2 * ve, 0, 0);
    // Sus manos quedan libres: el palo cae siempre al piso, y si no corre al medio, después de terminar el golpe.
    const suelta = corre ? 0.06 : ULTIMO_PALO;
    if (e.rotura > suelta) {
      darPalo(null);
      const cae = suave(e.rotura, suelta, suelta + 0.36);
      palo.malla.position.setFromMatrixPosition(agarre(m, "habil", N)).lerp(V.set(pegaEn.x + 26, 4, pegaEn.z + 18), cae);
      palo.malla.rotation.set(0, 0.5, (-Math.PI / 2) * cae);
      palo.malla.scale.setScalar(pegaEn.esc);
    } else darPalo(pase && e.t < pase.at + PASE.toma ? null : m.sala);
  };
  /** El palo, de la mano de quien pegaba a la de quien sigue, con las dos ya en su pose. */
  const pasarPalo = (e: EntradaPinata): void => {
    const p = lleva || e.rotura >= 0 ? undefined : pases.find((x) => x.a === pega), da = p && gente.get(p.de), toma = p && gente.get(p.a);
    if (!p || !da || !toma) return;
    const k = suave(e.t, p.at + PASE.da, p.at + PASE.toma);
    agarre(da, "habil", N).decompose(palo.malla.position, palo.malla.quaternion, palo.malla.scale);
    agarre(toma, "habil", N).decompose(V, Q, T);
    palo.malla.position.lerp(V, k);
    palo.malla.quaternion.slerp(Q, k);
    palo.malla.scale.lerp(T, k);
    Q.identity();
  };

  return {
    actualizar(e, pin, R, luz) {
      adelantar();
      armar(e);
      const r = e.ronda, t = e.t, parada = e.w < e.h, n = r.nombres.length, entero = !justo();
      if (!dulces || !estrellas || dulces.instanceMatrix.count < n + 2) {
        dulces?.removeFromParent();
        estrellas?.removeFromParent();
        dulces = deMuchos(new InstancedMesh(geoDulce, matDulce, Math.max(REMOLINO_TOPE, n) + 2));
        dulces.name = "dulces";
        estrellas = deMuchos(new InstancedMesh(geoEstrella, matEstrella, Math.max(1, r.estrellas)));
      }
      const D = dulces, E = estrellas;
      if (motor.ajustes.nivel === "minima") D.geometry = dulceSimple;
      let nHalos = 0;
      D.count = E.count = sombras.count = manchas.count = 0;
      const halo = (p: Punto, color: number, cuanto: number, tam: number): void => {
        if (nHalos >= LUCES || cuanto <= 0) return;
        col.setHex(color).multiplyScalar(cuanto);
        donde.set([p.x, p.y, p.z], nHalos * 3);
        tinte.set([col.r, col.g, col.b], nHalos * 3);
        mide[nHalos++] = tam;
      };
      const dulce = (matriz: Matrix4, color = CREMA, prendido = 0, brilla = 1, base = CREMA): void => {
        if (D.count >= D.instanceMatrix.count) return;
        D.setMatrixAt(D.count, matriz);
        D.setColorAt(D.count++, col.setHex(base).multiplyScalar(brilla).lerp(otro.setHex(color).multiplyScalar(1.75), prendido));
      };
      const suelto = (p: Punto, gira: number, tam: number): Matrix4 => {
        d.position.set(p.x, p.y, p.z);
        d.rotation.set(gira * 1.7, gira * 1.1, gira);
        d.scale.setScalar(tam);
        d.updateMatrix();
        return d.matrix;
      };
      const estrella = (p: Punto, tam: number, giro: number, fuerza: number): void => {
        if (E.count >= E.instanceMatrix.count) return;
        d.position.set(p.x, p.y, p.z);
        // Se hamaca para los costados: siempre se le ve la cara.
        d.rotation.set(0.14 * Math.sin(giro * 0.7), 0.62 * Math.sin(giro * 0.8), 0.16 * Math.sin(giro));
        d.scale.setScalar(tam);
        d.updateMatrix();
        E.setMatrixAt(E.count++, d.matrix);
        halo(p, DORADO, 1.35 * fuerza, tam * 8.2);
      };
      const { alto, bajo } = alturas(parada), L = r.luces.length, medioDeLaRonda: Punto = { x: 0, y: e.rotura < 0 ? pin.y : enElBaile(0, 1, e.rotura, pin, alto, bajo).y, z: 50 };

      /* ---- la gente ---- */
      relevar(e);
      ponerQuienPega(e, pin, R, medioDeLaRonda);
      despejar(e);
      descansan.clear();
      for (const [i, m] of gente) {
        const aca = lugarDe(i, t), suelo = aca?.enSuSitio && m.lugar ? m.lugar.y : 0;
        if (!aca || sacados.has(i)) {
          adonde.delete(i);
          movidos.delete(i);
          guardar(m);
          continue;
        }
        if (i !== pega) {
          if (m.raiz) ponerRaiz(m.sala.malla, aca);
          if (descansa(e, i, m, aca)) descansan.add(i);
          else {
            movidos.set(i, t);
            actuar(e, i, m, aca, pin, medioDeLaRonda);
          }
        }
        adonde.set(i, { x: aca.x, y: aca.y, z: aca.z, arriba: aca.y + (ALTO + 7) * aca.esc, fila: aca.enSuSitio && m.lugar ? m.lugar.fila : 0 });
        const chica = 1 / (1 + Math.max(0, aca.y - suelo) / 90);
        alPiso(sombras, aca.x, suelo + 1, aca.z + 2, 21 * aca.esc * chica, 13 * aca.esc * chica);
      }
      // De una malla en la que ya se fueron todas, o todavía no entró nadie, no se dibuja nada.
      for (const b of bloques) b.sala.malla.visible = b.quienes.some((i) => adonde.has(i) && gente.get(i)?.sala === b.sala);
      pasarPalo(e);
      if (sola) {
        for (const s of salas()) if (s) s.malla.visible = false;
        sombras.count = 0;
      }

      /* ---- los dulces ---- */
      // Los que entran al principio, en remolino: uno por persona, menos los que son estrella.
      if (t > REMOLINO.desde && t < REMOLINO.hasta + REMOLINO.dura) {
        const m = Math.min(REMOLINO_TOPE, Math.max(0, n - r.estrellas));
        for (let j = 0; j < m; j++) {
          const p = enElRemolino(j, m, t);
          if (p) dulce(suelto({ x: pin.x + p.x, y: pin.y + R * 0.9 + p.y, z: pin.z + p.z }, t * 6 + j, DULCE));
        }
      }
      if (r.asoma) {
        const p = { x: pin.x + R * 0.12, y: pin.y - R * (0.62 + 0.62 * r.asoma.cuanto), z: pin.z + R * 0.72 };
        dulce(suelto(p, 0.35 * Math.sin(t * 11), DULCE * 1.25));
        halo(p, DORADO, 0.9, 120);
      }
      for (let i = 0; i < n; i++) {
        const sale = r.sale[i] ?? -1;
        if (sale < 0 || t < sale || sacados.has(i)) continue;
        const llega = r.llega[i] ?? sale, m = gente.get(i), k = (t - sale) / Math.max(1e-3, llega - sale);
        // Quien todavía no había entrado cuando le cayó no tiene manos donde ponerlo: el suyo también va hacia la sala.
        if (!m || (relevos.some((x) => x.entra === i && sale < x.viene.desde) && (k < 1 || !adonde.has(i)))) {
          if (k < 1 && (entero || i % 2)) dulce(suelto(enElAire(boca(pin, R, 0, i), aLaSala(i, parada), k, 120), t * 7 + i, DULCE));
          continue;
        }
        const aca = adonde.get(i), color = r.colores[i] ?? DORADO;
        // Ya se fue, y se llevó su dulce.
        if (!aca && relevos.some((x) => x.sale === i)) continue;
        const esc = m.lugar?.esc ?? pegaEn.esc;
        V.setFromMatrixPosition(enLasManos(m, e, i, N));
        const mano = { x: V.x, y: V.y, z: V.z };
        if (k < 1) {
          dulce(suelto(enElAire(boca(pin, R, mano.x, i), mano, k, 46 + 0.1 * Math.abs(mano.x - pin.x)), (1 - k) * (7 + 5 * hash(i, 612)), DULCE));
          continue;
        }
        const ya = t - llega, prende = suave(ya, 0, 0.14), late = 1 + 0.07 * Math.sin(t * 2.6 + i * 1.9), salta = 1 + 0.5 * Math.max(0, 1 - Math.abs(ya - 0.1) / 0.12), crece = 1 + 0.45 * (1 - Math.min(1, luz));
        dulce(N, color, prende);
        halo(mano, color, prende * (noche ? 1.15 : 0.8) * late * salta * crece, 33 * esc * (0.85 + 0.15 * salta));
        // Se le prende el dulce un instante y queda en penumbra: ya tiene lo suyo y no juega más. También quien pegaba. Con el golpe se vuelven a ver todos.
        const afuera = penumbraDeQuienAtajo(ya, e.corona * r.ritmo);
        if (descansan.has(i)) continue;
        m.sala.oscurecer(m.j, afuera);
        if (!aca || (m.raiz && t < (dioElPalo(e, i) ?? 0) + PASE.enSuLugar - PASE.da)) continue;
        if (!m.raiz) m.sala.alumbrar(m.j, 0.62 * prende * late * crece * (1 - afuera));
        if (entero && m.lugar && m.lugar.fila < 2) alPiso(manchas, aca.x, m.lugar.y + 1.6, aca.z + 20, 32 * esc, 18 * esc, color, 0.62 * prende * crece);
      }

      /* ---- las estrellas ---- */
      const K = r.estrellas, tam = ESTRELLA * (K === 1 ? 1.25 : K <= 3 ? 1 : 0.68) * (parada ? 0.8 : 1), enLaRonda = Math.min(K, 24);
      if (e.rotura < 0) for (let j = 0; j < enLaRonda; j++) {
        const p = estrellaAlEntrar(j, enLaRonda, t);
        if (p) estrella({ x: pin.x + p.x, y: pin.y + p.y * (R / 94), z: pin.z + p.z }, tam * p.tam, t * 2.1 + j, 1);
      }
      let primera: Punto | null = null;
      r.luces.forEach((l, j) => {
        if (sacados.has(l.para)) return;
        const m = l.para >= 0 ? gente.get(l.para) : undefined, ya = t - l.llega;
        let p = enElBaile(j, L, e.rotura, pin, alto, bajo);
        if (l.para >= 0) {
          const de = enElBaile(j, L, e.rotura - ya - BAILE.manos, pin, alto, bajo);
          if (m) V.setFromMatrixPosition(enLasManos(m, e, l.para, N));
          const a = m ? { x: V.x, y: V.y, z: V.z } : aLaSala(l.para, parada);
          p = m && ya >= 0 ? a : aLasManos(de, a, 1 + ya / BAILE.manos);
        }
        if (l.estrella) {
          if (ya < 0 || m) estrella({ x: p.x, y: p.y + (ya >= 0 ? tam * 0.7 : 0), z: p.z + (ya >= 0 ? 6 : 0) }, tam * (ya >= 0 ? 1.12 : 1), t * (ya >= 0 ? 1.4 : 3.4) + j, (noche ? 1.25 : 1) * (ya >= 0 ? 0.62 + 0.9 * Math.exp(-ya * 5) : 1));
        } else {
          const color = r.colores[l.para] ?? DORADO, prende = suave(ya, 0, 0.14);
          if (ya >= 0 && m) dulce(N, color, prende);
          // Con más luz se quema, y queda una mancha blanca. Con menos, se apaga, y parece una piedra.
          else if (ya < 0) dulce(suelto(p, 0.5 * Math.sin(t * 5), DULCE * 2.1), CREMA, 0, GRANDE.brillo, GRANDE.color);
          halo(p, ya >= 0 ? color : 0xffc98a, ya >= 0 ? 1.25 : GRANDE.halo, ya >= 0 ? 90 : 230);
        }
        if (j === 0) primera = p;
        if (m && ya >= 0 && l.estrella && !dorados.has(l.para)) {
          dorados.add(l.para);
          m.sala.ganar(m.j);
        }
      });
      // La luz que baja barre todas las caras por igual: no le da más a nadie.
      const p = primera as Punto | null;
      if (p) for (const i of medio?.viajes.keys() ?? []) {
        const m = gente.get(i), suya = r.luces.find((l) => l.para === i);
        if (!m || m.raiz) continue;
        if (suya && t >= suya.llega) m.sala.alumbrar(m.j, 0.8);
        else m.sala.alumbrar(m.j, 1.5 * suave(e.rotura, BAILE.sube, BAILE.baja - 0.3), [p.x, p.y, p.z + 30]);
      }
      // El resplandor de la primera, y su charco dorado en el piso.
      const L0 = r.luces[0], gana = L0 && L0.para >= 0 && t >= L0.llega ? adonde.get(L0.para) : undefined;
      rayos.visible = !!gana && entero;
      if (gana && L0) {
        const f = suave(t - L0.llega, 0, 0.22);
        rayos.position.set(gana.x, gana.y + (parada ? 104 : 130), gana.z - 46);
        girar(rayos, t, (noche ? 0.2 : 0.14) * f);
        alPiso(manchas, gana.x, 2, gana.z + 10, 190 * f + 1, 100 * f + 1, 0xffb63d, (noche ? 0.8 : 0.5) * f);
      }

      /* ---- la mistura ---- */
      mistura.count = 0;
      if (e.corona >= 0 && L0) {
        const tau = e.corona * r.ritmo, quienes = [...adonde].filter(([i]) => !r.luces.some((l) => l.para === i)), hay = Math.floor(VUELAN * motor.ajustes.particulas), cada = Math.min(POR_MANO, Math.floor(hay / Math.max(1, quienes.length))), sobran = entero ? 0 : hay - cada * quienes.length, ganan = r.luces.filter((l) => l.estrella && !sacados.has(l.para)).map((l) => adonde.get(l.para)).filter((p) => !!p);
        const llegan = ganan.length ? ganan : [{ x: 0, y: 0, z: 74 }];
        /** Sobre quién cae: sobre quienes ganaron, y en la fiesta, donde esté quien ganó. */
        const sobre = (i: number, salio: number): Punto => (tarima && salio > 0.3 ? tarima : (llegan[i % llegan.length] as Punto));
        // En lo justo, los que no alcanzan para otra vuelta los echan las primeras: con mucha gente era ninguno.
        for (const [k, [i, p]] of quienes.entries()) for (let q = 0; q < cada + (k < sobran ? 1 : 0); q++) {
          const id = i * 61 + q, v = papelEnElAire(tau, hash(i, 601), SUELTA + 0.12 * hash(id, 643));
          if (!v) continue;
          const g = sobre(id, v.salio), a = 6.2832 * hash(id, 644), lejos = 62 * Math.sqrt(hash(id, 645)), esc = parada ? 0.8 : 1;
          // Sube rápido, se frena arriba, y cae despacio, hamacándose.
          const f = 1 - (1 - v.k) ** 1.7, en = enElAire({ x: p.x, y: p.y + 110 * esc, z: p.z + 14 }, { x: g.x + Math.cos(a) * lejos * esc, y: g.y + 3, z: g.z + Math.sin(a) * lejos * 0.7 * esc }, f, 120 + 90 * hash(id, 646));
          papelito(en.x + 7 * Math.sin(v.k * 9 + id), en.y, en.z, id, 0.2 + v.k, 10);
        }
        // Lo que ya cayó, que queda alrededor.
        const suelo = Math.round(EN_EL_SUELO * Math.min(1, 0.25 + motor.ajustes.particulas));
        for (let j = 0; j < suelo; j++) {
          const cae = 1.2 + 6 * (j / EN_EL_SUELO);
          if (tau < cae) break;
          const g = sobre(j, cae - MISTURA.vuela), a = 6.2832 * hash(j, 647), lejos = 150 * hash(j, 648) ** 0.7 * (parada ? 0.6 : 1);
          papelito(g.x + Math.cos(a) * lejos, 1.4 + 0.004 * j, g.z + Math.sin(a) * lejos * 0.7, j, 0, 9 * suave(tau, cae, cae + 0.1));
        }
      }

      for (const s of salas()) if (s?.malla.visible) s.fin();
      for (const x of [D, E, sombras, manchas, mistura]) {
        x.instanceMatrix.needsUpdate = true;
        if (x.instanceColor) x.instanceColor.needsUpdate = true;
      }
      aire.setDrawRange(0, nHalos);
      for (const [, a] of atributos) a.needsUpdate = true;
      uAlto.value = (motor.renderer.domElement?.height ?? e.h) * 0.5 * grupo.getWorldScale(W).y;
      matEstrella.emissiveIntensity = 0.4 + 0.5 * (1 - luz);
      matBancas.color.setScalar(0.4 + 0.6 * luz);
    },
    dondeEsta: (i) => adonde.get(i) ?? null,
    destacada(e) {
      const l = e.ronda.luces[0];
      if (!l || l.para < 0 || !armada) return null;
      viajes(e);
      return lugarDe(l.para, e.t);
    },
    parada: (i, e) => (gente.has(i) ? lugarDe(i, e.t) : null),
    sacar: (i) => void sacados.add(i),
    get tarima() {
      return tarima;
    },
    set tarima(p) {
      tarima = p;
    },
    estrella: () => new Mesh(geoEstrella, matCorona),
  };
}

/** Las bancas de madera de la gente, con la luz del patio ya puesta: una por lado en una pantalla ancha, y unas gradas en una parada. */
export function moldeDeBancas(tema: "claro" | "oscuro", parada: boolean): Molde {
  const m = moldeConLuz(tema), madera = rgb(0x9a6238);
  const banca = (x0: number, x1: number, y: number, z0: number, z1: number, i: number): void => {
    const base = por(madera, 0.86 + 0.24 * hash(i, 631)), patas = Math.max(2, Math.round((x1 - x0) / 120));
    // El asiento, de dos tablas, el travesaño y las patas.
    for (const s of [0, 1]) m.caja(x0, y - 5, z0 + ((z1 - z0) * s) / 2 + 1, x1, y, z0 + ((z1 - z0) * (s + 1)) / 2 - 1, por(base, s ? 1.06 : 0.94), { sin: "z" });
    m.caja(x0 + 4, y - 11, z1 - 7, x1 - 4, y - 5, z1 - 4, por(base, 0.8), { sin: "zy" });
    for (let k = 0; k <= patas; k++) {
      const x = x0 + 8 + ((x1 - x0 - 16) * k) / patas;
      m.caja(x - 4, 0, z1 - 12, x + 4, y - 5, z1 - 5, por(base, 0.72), { sin: "zy" });
    }
    // El aguayo doblado encima.
    const c = mezclar(rgb([0xe6318f, 0x12a08e, 0xff8a1f][i % 3] as number), [1, 1, 1], 0.05), p = (x0 + x1) / 2 + (x1 - x0) * (hash(i, 632) - 0.5) * 0.4;
    m.cara([[p - 26, y + 0.6, z1 + 0.6], [p + 26, y + 0.6, z1 + 0.6], [p + 26, y + 0.6, z0 + 6], [p - 26, y + 0.6, z0 + 6]], c, { normal: [0, 1, 0] });
    m.cara([[p - 26, y - 14, z1 + 1], [p + 26, y - 14, z1 + 1], [p + 26, y + 0.6, z1 + 1], [p - 26, y + 0.6, z1 + 1]], por(c, 0.9), { normal: [0, 0.2, 1] });
  };
  for (const s of [-1, 1]) {
    if (parada) PARADA.y.forEach((y, f) => f && banca(s > 0 ? 70 : -200, s > 0 ? 226 : -92, y, (PARADA.z[f] as number) - 25, (PARADA.z[f] as number) + 24, f + (s > 0 ? 0 : 5)));
    else banca(s > 0 ? BANCA.x0 : -BANCA.x1, s > 0 ? BANCA.x1 : -BANCA.x0, BANCA.banca, BANCA.z1 - 24, BANCA.z1 + 26, s > 0 ? 1 : 4);
  }
  return m;
}
