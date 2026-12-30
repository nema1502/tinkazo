import {
  AddEquation, AdditiveBlending, BufferAttribute, BufferGeometry, Color, ConeGeometry, CustomBlending, CylinderGeometry, DynamicDrawUsage, Float32BufferAttribute, Group, HalfFloatType, InstancedBufferAttribute,
  InstancedMesh, LinearFilter, type Material, Matrix4, Mesh, MeshBasicMaterial, MeshLambertMaterial, Object3D, PerspectiveCamera, Plane, OneFactor, PlaneGeometry, Points, ShaderMaterial, SphereGeometry,
  UnsignedByteType, Vector2, Vector3, Vector4, WebGLRenderTarget, DoubleSide, FrontSide, SrcAlphaFactor, ZeroFactor,
} from "three";
import { enElVideo } from "../para-el-video";
import { sigueEn, unaPorPrograma } from "../tres/armado";
import { hash } from "../tres/ids";
import { Cajas, geoPaja, geoRoca, tramosDeLaSoga, type Campo3D, type Guarda, type OpcionesCampo } from "./carrera-3d-altiplano";
import { armarArco, hocicoDe, type ArcoDeFiesta } from "./carrera-3d-fiesta";
import { juntar, manchaBlanda, vestir } from "./carrera-3d-llama";
import { escala3D, ZC, type Geometria3D } from "./carrera-3d-mapa";
import { ruido } from "./carrera-3d-telon";
import { SIN_REFLEJO, sinReflejo, type ContextoDeEdicion, type CuadroDeEdicion, type MundoDeEdicion } from "./carrera-edicion";
import { farolDePapel, fugazEn, luzDeNoche, ONDAS_POR_LLAMA, ondasDe } from "./carrera-salar";
import { AGUA_PIXEL, AGUA_VERTICE, CIELO_PIXEL, CIELO_VERTICE, crearCielo, imagenDeRuido, ONDA_PIXEL, ONDA_VERTICE, uniformesDelCielo } from "./carrera-salar-agua";

/**
 * El Salar de noche, en 3D: el agua que refleja el cielo, las llamas y a la gente, el farolito que cada llama lleva en la pechera, las ondas que deja
 * cada paso, los montones de sal, la guirnalda de luces, el arco de la meta y los faroles de papel de la fiesta.
 *
 * El reflejo del cielo es una cuenta en el piso (`carrera-salar-agua.ts`) y lo ve todo el mundo. El de las llamas y la gente es la misma escena mirada
 * desde abajo del agua, a media resolución, y va donde el aparato lo aguanta: ocupa el lugar del mapa de sombras de la carrera de siempre, que en un
 * espejo de noche no hace falta. En los demás, las luces igual se reflejan: una copia dada vuelta que comparte todo con la de arriba.
 */

type RGB = readonly [number, number, number];
const c01 = (v: number): number => Math.max(0, Math.min(1, v));
const suave = (v: number): number => c01(v) * c01(v) * (3 - 2 * c01(v));
const mezcla = (a: number, b: number, k: number): number => a + (b - a) * k;

/** Una luz que se suma a lo que tiene detrás sin contar como cuerpo: así en el espejo no tapa las estrellas con su recuadro. */
const SE_SUMA = { transparent: true, depthWrite: false, blending: CustomBlending, blendEquation: AddEquation, blendSrc: SrcAlphaFactor, blendDst: OneFactor, blendSrcAlpha: ZeroFactor, blendDstAlpha: OneFactor } as const;

/** Cuánto campo queda detrás de la pista: más que en el altiplano, que el Salar es enorme. */
const FONDO = 20;
/** Cuánta sal asoma en cada tramo y cuánto lo mueve el viento. */
const SECA: Readonly<Record<string, number>> = { corral: 0.42, cuesta: 0.85, barro: 0.1, piedras: 0.5, viento: 0.04, recta: 0 };
/** Dónde cuelga el farolito y hasta dónde baja, en unidades del dibujo de la llama y desde sus pies. */
const COLGANTE = { x: 29.5, y: 45, baja: 9.5 } as const;
const FAROL = { x: COLGANTE.x, y: COLGANTE.y - COLGANTE.baja } as const;
/** Dónde va cada pieza en la llama parada: con eso se sabe cuánto le llega de su farol. */
const EN_LA_LLAMA: Readonly<Record<string, readonly [x: number, y: number]>> = { cuerpo: [0, 0], cuello: [16, 42], cabeza: [20, 76], walqa: [17.4, 55.5] };
/** Cuántos faroles de papel suben, según lo que aguanta el aparato. */
const FAROLES = { alta: 84, media: 60, baja: 40, minima: 24 } as const;
const MAS_FAROLES = FAROLES.alta;

/** El farolito tejido: franjas de luz entre aros de lana, con su argolla arriba y su borla abajo. El cero es de donde cuelga. */
function geoFarolito(): BufferGeometry {
  const partes: BufferGeometry[] = [], R = 5.3, ALTO = 11, N = 5, y0 = -COLGANTE.baja - ALTO / 2;
  const radio = (k: number): number => R * (0.52 + 0.48 * Math.sin(Math.PI * c01(k)) ** 0.7);
  for (let i = 0; i < N; i++) {
    const a = i / N, b = (i + 1) / N, medio = 1 - Math.abs((a + b) / 2 - 0.5);
    const luce: RGB = [1.5 * medio + 0.5, 1.5 * medio + 0.45, 1.5 * medio + 0.4];
    partes.push(vestir(new CylinderGeometry(radio(b), radio(a), ALTO / N, 12, 1, true).translate(0, y0 + ALTO * ((a + b) / 2), 0), luce));
    // El aro tejido, más oscuro: así de lejos se ve un farol y no una pelota.
    if (i) partes.push(vestir(new CylinderGeometry(radio(a) + 0.35, radio(a) + 0.35, 0.75, 12, 1, true).translate(0, y0 + ALTO * a, 0), (_x, _y, z) => (Math.abs(z) > 3 ? [0.3, 0.26, 0.3] : [0.42, 0.36, 0.38])));
  }
  for (const [y, r] of [[y0, radio(0)], [y0 + ALTO, radio(1)]] as const) partes.push(vestir(new CylinderGeometry(r + 0.5, r + 0.5, 1, 12, 1).translate(0, y, 0), [0.24, 0.17, 0.17]));
  const cordon = COLGANTE.baja - ALTO / 2;
  partes.push(vestir(new CylinderGeometry(0.42, 0.42, cordon, 5, 1).translate(0, -cordon / 2, 0), [0.4, 0.34, 0.36]));
  partes.push(vestir(new ConeGeometry(1.5, 4.4, 7, 1).translate(0, y0 - 2.6, 0), [0.8, 0.7, 0.72], { caras: 0.15 }));
  return juntar(partes);
}

/** Un farol de papel: más ancho arriba, redondeado, con la llama que se adivina abajo. Mide cerca de 1 de radio y tiene el cero en el medio. */
function geoFarolDePapel(): BufferGeometry {
  const corte = [[-1.15, 0.62], [-0.8, 0.8], [0.1, 0.98], [0.75, 0.94], [1.1, 0.66], [1.22, 0]] as const, partes: BufferGeometry[] = [];
  const tinte = (y: number, x: number, z: number): RGB => {
    const abajo = 1 - suave((y + 1.1) / 2), costura = 0.86 + 0.14 * Math.abs(Math.cos(Math.atan2(z, x) * 4));
    return [(0.78 + 1.5 * abajo) * costura, (0.36 + 1.2 * abajo) * costura, (0.13 + 0.62 * abajo * abajo) * costura];
  };
  for (let i = 0; i < corte.length - 1; i++) {
    const [ya, ra] = corte[i] as readonly [number, number], [yb, rb] = corte[i + 1] as readonly [number, number];
    partes.push(vestir(new CylinderGeometry(rb, ra, yb - ya, 10, 1, true).translate(0, (ya + yb) / 2, 0), (x, y, z) => tinte(y, x, z)));
  }
  partes.push(vestir(new CylinderGeometry(0.6, 0.6, 0.06, 10, 1).translate(0, -1.12, 0), [2.4, 1.9, 1.1]));
  return juntar(partes);
}

/** La sal mojada del pie es más oscura: así lo que está apoyado en el espejo se separa de su reflejo, y no parece una sola cosa que flota. `seca`: a qué altura ya es blanca. */
const conPieMojado = (g: BufferGeometry, seca: number): BufferGeometry => {
  const p = g.getAttribute("position"), c = g.getAttribute("color");
  for (let i = 0; i < p.count; i++) {
    const t = suave(p.getY(i) / seca), pie = [0.4, 0.48, 0.68] as const;
    c.setXYZ(i, ...pie.map((v, k) => c.getComponent(i, k) * mezcla(v, 1, t)) as [number, number, number]);
  }
  return g;
};

/** Un montón de sal, como los que se dejan secar a la orilla: bajo, con la punta gastada y la falda despareja. Mide menos de 1 de alto y 1 de radio, con el pie en el cero. */
function geoMonton(): BufferGeometry {
  const g = new ConeGeometry(1, 1, 11, 4, true).translate(0, 0.5, 0), p = g.getAttribute("position");
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), h = p.getY(i), z = p.getZ(i), lejos = 1 - h, k = 1 + 0.3 * (ruido(x * 2.1 + 5, z * 2.1 + 8, 33) - 0.5) * lejos;
    // Arriba es redondo, y ninguna falda baja igual a la de al lado.
    p.setXYZ(i, x * k, 0.8 * h * (1 - 0.24 * h ** 3) * (1 + 0.24 * (ruido(x * 3 + 2, z * 3 + 1, 34) - 0.5)), z * k);
  }
  return conPieMojado(vestir(g, (_x, y) => { const t = 0.8 + 0.3 * y; return [t, t, t]; }, { caras: 0.06, blando: true }), 0.2);
}

/** Un cartel de luz que mira siempre a la cámara. El rojo, el verde y el azul de cada copia son su color. `enElAgua`: el de abajo del agua, que va antes que todo lo que está arriba. */
function materialDeHalo(b: Guarda, adelanta: number, fuerza = { value: 1 }, enElAgua = false): ShaderMaterial {
  return b.add(new ShaderMaterial({
    ...SE_SUMA, transparent: !enElAgua, depthTest: !enElAgua, side: enElAgua ? DoubleSide : FrontSide, uniforms: { uFuerza: fuerza, uAdelanta: { value: adelanta } },
    vertexShader: `uniform float uAdelanta;
varying vec2 v;
varying vec3 vColor;
void main() {
  v = uv;
  vColor = instanceColor;
  vec4 c = modelViewMatrix * instanceMatrix * vec4( 0., 0., 0., 1. );
  float mide = length( instanceMatrix[ 0 ].xyz );
  // Un poco hacia la cámara, así no lo corta el pecho de la llama.
  c.xyz -= normalize( c.xyz ) * uAdelanta * mide;
  gl_Position = projectionMatrix * ( c + vec4( position.xy * mide, 0., 0. ) );
}`,
    fragmentShader: `uniform float uFuerza;
varying vec2 v;
varying vec3 vColor;
void main() {
  float r = min( 1., length( v - .5 ) * 2. ), k = pow( 1. - r, 2.4 ) + .5 * exp( - r * r * 26. );
  gl_FragColor = vec4( vColor * k * uFuerza, 1. );
  #include <colorspace_fragment>
}`,
  }));
}

/** Motas blandas: el vapor de la respiración y las gotas. Cada una con su lugar, su tamaño, cuánto se ve y su color. */
class Motas {
  readonly puntos: Points;
  readonly foco = { value: 1 };
  private readonly pos: BufferAttribute;
  private readonly suyo: BufferAttribute;
  private readonly color: BufferAttribute;
  private n = 0;
  constructor(b: Guarda, private readonly max: number) {
    const g = b.add(new BufferGeometry());
    this.pos = new BufferAttribute(new Float32Array(max * 3), 3);
    this.suyo = new BufferAttribute(new Float32Array(max * 2), 2);
    this.color = new BufferAttribute(new Float32Array(max * 3), 3);
    g.setAttribute("position", this.pos);
    g.setAttribute("suyo", this.suyo);
    g.setAttribute("tinte", this.color);
    g.setDrawRange(0, 0);
    this.puntos = new Points(g, b.add(new ShaderMaterial({
      transparent: true, depthWrite: false, uniforms: { uFoco: this.foco },
      vertexShader: `attribute vec2 suyo;
attribute vec3 tinte;
uniform float uFoco;
varying float vAlfa;
varying vec3 vTinte;
void main() {
  vec4 mv = modelViewMatrix * vec4( position, 1. );
  vAlfa = suyo.y;
  vTinte = tinte;
  gl_PointSize = min( 160., suyo.x * uFoco / - mv.z );
  gl_Position = projectionMatrix * mv;
}`,
      fragmentShader: `varying float vAlfa;
varying vec3 vTinte;
void main() {
  float r = length( gl_PointCoord - .5 ) * 2.;
  gl_FragColor = vec4( vTinte, vAlfa * ( 1. - smoothstep( .2, 1., r ) ) );
  #include <colorspace_fragment>
}`,
    })));
    this.puntos.frustumCulled = false;
    this.puntos.renderOrder = 6;
  }
  vaciar(): void { this.n = 0; }
  poner(x: number, y: number, z: number, mide: number, alfa: number, c: RGB): void {
    if (this.n >= this.max || alfa < 0.01) return;
    this.pos.setXYZ(this.n, x, y, z);
    this.suyo.setXY(this.n, mide, alfa);
    this.color.setXYZ(this.n++, ...c);
  }
  fin(): void {
    this.puntos.geometry.setDrawRange(0, this.n);
    this.pos.needsUpdate = this.suyo.needsUpdate = this.color.needsUpdate = true;
  }
}

/** Una malla de copias que se mueven en cada cuadro, con su color. */
function copias(b: Guarda, geo: BufferGeometry, mat: Material, n: number): InstancedMesh {
  const m = new InstancedMesh(geo, mat, n);
  m.instanceMatrix.setUsage(DynamicDrawUsage);
  m.setColorAt(0, new Color(0xffffff));
  m.instanceColor?.setUsage(DynamicDrawUsage);
  m.frustumCulled = false;
  m.count = 0;
  b.add(m);
  return m;
}

export function crearMundoDelSalar(c: ContextoDeEdicion): MundoDeEdicion {
  const { escena, guarda: B, renderer, camara } = c;
  const cielo = crearCielo(renderer, B, { alta: 3584, media: 2816, baja: 2304, minima: 1536 }[c.ajustes().nivel]), comunes = uniformesDelCielo(cielo.imagen);
  const deAgua = { ...comunes, uRuido: { value: B.add(imagenDeRuido()) }, uEspejo: { value: null as unknown }, uHayEspejo: { value: 0 } };
  comunes.uTitila.value = c.quieto ? 0 : 1;
  const mancha = manchaBlanda(B);

  /* ---- el cielo ---- */
  const elCielo = new Mesh(B.add(new PlaneGeometry(2, 2)), B.add(new ShaderMaterial({ vertexShader: CIELO_VERTICE, fragmentShader: CIELO_PIXEL, uniforms: comunes, depthTest: false, depthWrite: false })));
  elCielo.frustumCulled = false;
  elCielo.renderOrder = -10;
  // Se dibuja en la pantalla: no está en ningún lugar del mundo.
  elCielo.userData.aparte = true;
  escena.add(sinReflejo(elCielo));
  const matAgua = B.add(new ShaderMaterial({ vertexShader: AGUA_VERTICE, fragmentShader: AGUA_PIXEL, uniforms: deAgua }));

  /* ---- el espejo: la escena mirada desde abajo del agua ---- */
  const ojo = new PerspectiveCamera(), medida = new Vector2(), mira = new Vector3(), plano = new Plane(), enOjo = new Vector4(), q = new Vector4(), antes = new Color();
  let espejo: WebGLRenderTarget | null = null;
  // Donde la carrera de siempre hace el mapa de sombras, y en su lugar. Dibuja más piezas que ese mapa, en un cuadro más chico: medido, el cuadro tarda lo mismo.
  // En el video no: ahí la cámara se mueve recién al dibujar, y el espejo ya estaría mirado desde el lugar de antes.
  const conEspejo = (): boolean => c.ajustes().sombras === "mapa" && !enElVideo();
  function elEspejo(): WebGLRenderTarget {
    renderer.getDrawingBufferSize(medida);
    const k = 0.6, w = Math.max(2, Math.round(medida.x * k)), h = Math.max(2, Math.round(medida.y * k));
    if (!espejo) {
      const fina = renderer.extensions?.has("EXT_color_buffer_float") || renderer.extensions?.has("EXT_color_buffer_half_float");
      espejo = B.add(new WebGLRenderTarget(w, h, { type: fina ? HalfFloatType : UnsignedByteType, minFilter: LinearFilter, magFilter: LinearFilter }));
      deAgua.uEspejo.value = espejo.texture;
    } else if (espejo.width !== w || espejo.height !== h) espejo.setSize(w, h);
    return espejo;
  }
  function reflejar(): void {
    // Si el título se saltó, lo que falte del cielo se pinta ahora: sin él, la noche sale negra.
    while (cielo.faja());
    renderer.getDrawingBufferSize(medida);
    comunes.uMide.value.copy(medida);
    deAgua.uHayEspejo.value = conEspejo() ? 1 : 0;
    if (!conEspejo()) return;
    const enEl = elEspejo();
    ojo.position.setFromMatrixPosition(camara.matrixWorld);
    camara.getWorldDirection(mira);
    ojo.position.y *= -1;
    mira.y *= -1;
    ojo.lookAt(mira.add(ojo.position));
    ojo.updateMatrixWorld();
    // El mismo lente, dado vuelta de arriba a abajo: por eso lo que se ve en un punto del agua está en el mismo punto del espejo, al revés.
    const e = ojo.projectionMatrix.copy(camara.projectionMatrix).elements;
    e[9] = -(e[9] as number);
    // Lo que está debajo del agua no se refleja: el corte cercano del lente es el agua misma.
    plano.set(mira.set(0, 1, 0), 0.01).applyMatrix4(ojo.matrixWorldInverse);
    enOjo.set(plano.normal.x, plano.normal.y, plano.normal.z, plano.constant);
    q.set((Math.sign(enOjo.x) + (e[8] as number)) / (e[0] as number), (Math.sign(enOjo.y) + (e[9] as number)) / (e[5] as number), -1, (1 + (e[10] as number)) / (e[14] as number));
    enOjo.multiplyScalar(2 / enOjo.dot(q));
    e[2] = enOjo.x;
    e[6] = enOjo.y;
    e[10] = enOjo.z + 1;
    e[14] = enOjo.w;
    ojo.projectionMatrixInverse.copy(ojo.projectionMatrix).invert();
    renderer.getClearColor(antes);
    const alfa = renderer.getClearAlpha();
    renderer.setClearColor(0x000000, 0);
    renderer.setRenderTarget(enEl);
    renderer.render(escena, ojo);
    renderer.setRenderTarget(null);
    renderer.setClearColor(antes, alfa);
  }

  /* ---- las luces dadas vuelta, para el aparato que no hace la pasada ---- */
  const baratos = sinReflejo(new Group());
  baratos.scale.y = -1;
  escena.add(baratos);
  let sinFondo: { malla: InstancedMesh; de: InstancedMesh; fija: boolean }[] = [];
  /** La copia dada vuelta de una malla de luces: comparte sus lugares y sus colores, y se pinta justo encima del agua y debajo de todo lo demás. */
  function enElAgua(de: InstancedMesh, fuerza: number, donde: Group = baratos, b: Guarda = B, suyo?: Material): void {
    const mat = suyo ?? b.add(new MeshBasicMaterial({ vertexColors: !!de.geometry.getAttribute("color"), color: new Color(fuerza, fuerza, fuerza), depthTest: false, depthWrite: false, fog: false, side: DoubleSide }));
    const m = new InstancedMesh(de.geometry, mat, 0);
    m.instanceMatrix = de.instanceMatrix;
    m.instanceColor = de.instanceColor;
    m.count = de.count;
    m.frustumCulled = false;
    m.renderOrder = -8;
    donde.add(sinReflejo(m));
    sinFondo.push({ malla: m, de, fija: donde !== baratos });
  }

  /* ---- lo que lleva cada llama ---- */
  const CABEN = 220, matLuz = B.add(new MeshBasicMaterial({ vertexColors: true, fog: false }));
  const farolitos = copias(B, B.add(geoFarolito()), matLuz, CABEN), geoCartel = B.add(new PlaneGeometry(2, 2));
  const halos = copias(B, geoCartel, materialDeHalo(B, 0.42), CABEN);
  halos.renderOrder = 5;
  const charcos = copias(B, B.add(new PlaneGeometry(2, 2).rotateX(-Math.PI / 2)), B.add(new MeshBasicMaterial({ transparent: true, depthWrite: false, blending: AdditiveBlending, fog: false, ...(mancha ? { map: mancha } : {}) })), CABEN);
  charcos.renderOrder = -2;
  const ONDAS = 420, geoOnda = B.add(new PlaneGeometry(2, 2).rotateX(-Math.PI / 2)), deOnda = new InstancedBufferAttribute(new Float32Array(ONDAS * 2), 2).setUsage(DynamicDrawUsage);
  geoOnda.setAttribute("aOnda", deOnda);
  const ondas = copias(B, geoOnda, B.add(new ShaderMaterial({ vertexShader: ONDA_VERTICE, fragmentShader: ONDA_PIXEL, uniforms: deAgua, transparent: true, depthWrite: false })), ONDAS);
  ondas.renderOrder = -3;
  const motas = new Motas(B, 900);
  escena.add(farolitos, halos, sinReflejo(charcos), sinReflejo(ondas), sinReflejo(motas.puntos));
  farolitos.userData.que = "farolito";
  // Del farolito, en el agua se ve su luz y no su forma: sin la llama reflejada al lado, un farol dado vuelta parecía otra cosa.
  enElAgua(halos, 1, baratos, B, materialDeHalo(B, 0, { value: 0.8 }, true));

  /* ---- los faroles de papel ---- */
  const matHalo = materialDeHalo(B, 0);
  /** Una hilera de luces mirada de punta se amontona en una sola mancha: cuanto más de costado se la ve, menos resplandor da cada una. */
  const deLaSoga = { value: 1 }, delArco = { value: 1 }, matHaloDeSoga = materialDeHalo(B, 0, deLaSoga);
  let arcoSeVe = 1;
  const papel = copias(B, B.add(geoFarolDePapel()), matLuz, MAS_FAROLES), halosDePapel = copias(B, geoCartel, matHalo, MAS_FAROLES);
  halosDePapel.renderOrder = 5;
  papel.userData.que = "farol de papel";
  papel.visible = halosDePapel.visible = false;
  escena.add(papel, halosDePapel);
  enElAgua(halosDePapel, 1, baratos, B, materialDeHalo(B, 0, { value: 0.8 }, true));

  /** Lo que titila en el arco y en la guirnalda. */
  let bombitas: InstancedMesh[] = [], ultimo = NaN;
  const m = new Matrix4(), giro = new Matrix4(), p = new Vector3(), d = new Object3D(), tinta = new Color(), blanco = new Color(1, 0.93, 0.82);
  const colores = new Map<number, { vidrio: Color; luz: RGB }>();
  const suColor = (persona: number): { vidrio: Color; luz: RGB } => {
    let x = colores.get(persona);
    if (!x) {
      const suyo = new Color(c.color(persona)), v = suyo.clone().lerp(blanco, 0.1).multiplyScalar(0.98), l = suyo.clone().lerp(blanco, 0.06);
      colores.set(persona, (x = { vidrio: v, luz: [l.r, l.g, l.b] }));
    }
    return x;
  };

  /** Una hilera de bombitas, cada una con su resplandor. */
  function hilera(fijo: Group, b: Guarda, lugares: readonly (readonly [x: number, y: number, z: number])[], radio: number, halo: number): InstancedMesh {
    const im = new InstancedMesh(b.add(new SphereGeometry(1, 8, 6)), b.add(new MeshBasicMaterial({ color: 0xffffff, fog: false })), lugares.length), brillo = new InstancedMesh(geoCartel, matHaloDeSoga, lugares.length);
    lugares.forEach(([x, y, z], i) => {
      d.position.set(x, y, z);
      d.rotation.set(0, 0, 0);
      d.scale.setScalar(radio);
      d.updateMatrix();
      im.setMatrixAt(i, d.matrix);
      im.setColorAt(i, tinta.setHex(luzDeNoche(i)));
      brillo.setMatrixAt(i, m.makeScale(halo, halo, halo).setPosition(x, y, z));
      brillo.setColorAt(i, tinta.setRGB(0.42 * tinta.r, 0.31 * tinta.g, 0.17 * tinta.b));
    });
    im.frustumCulled = brillo.frustumCulled = false;
    brillo.renderOrder = 5;
    b.add(im);
    b.add(brillo);
    fijo.add(im, brillo);
    return im;
  }

  function armarPiso(fijo: Group, b: Guarda, g: Geometria3D, zTop: number, zPista: number, zBot: number, xMin: number, xMax: number): void {
    const s = escala3D(g.u), zonas = g.zonas.map((z) => ({ a: z.desde * s, b: z.hasta * s, tipo: z.tipo }));
    const xs = [xMin - 700, xMin - 120], NX = Math.max(8, Math.min(360, Math.ceil((xMax - xMin) / 1.3)));
    for (let i = 0; i <= NX; i++) xs.push(mezcla(xMin, xMax, i / NX));
    xs.push(xMax + 120, xMax + 700);
    const zs = [zTop - 900, zTop - 90, zTop - 24, zTop - 8, zTop - 1.2, zTop + 0.2];
    for (let i = 1; i <= 6; i++) zs.push(mezcla(zTop + 0.2, zPista, i / 6));
    zs.push(zPista + 1.4, zPista + 9, zBot + 60, zBot + 400);
    const pos: number[] = [], suelo: number[] = [], idx: number[] = [], N = zs.length;
    xs.forEach((x, i) => zs.forEach((z, j) => {
      const xx = x + 2.6 * (ruido(x * 0.45, z * 0.5, 83) - 0.5), zona = zonas.find((k) => xx >= k.a && xx < k.b), pista = z > zTop - 1 && z < zPista + 1;
      // Al costado de la pista, la sal asoma en manchas y a lo lejos todo es agua.
      const afuera = 0.5 * suave((ruido(x * 0.055 + 9, z * 0.07 + 3, 91) - 0.45) * 3) * suave(1 - (Math.abs(z - (zTop + zPista) / 2) - 12) / 60);
      pos.push(x, 0, z);
      suelo.push(pista ? SECA[zona?.tipo ?? "recta"] ?? 0 : afuera, zona?.tipo === "viento" && pista ? 1 : 0.06);
      if (i < xs.length - 1 && j < N - 1) idx.push(i * N + j, i * N + j + 1, (i + 1) * N + j, (i + 1) * N + j, i * N + j + 1, (i + 1) * N + j + 1);
    }));
    const geo = b.add(new BufferGeometry());
    geo.setAttribute("position", new Float32BufferAttribute(pos, 3));
    geo.setAttribute("suelo", new Float32BufferAttribute(suelo, 2));
    geo.setIndex(idx);
    const piso = new Mesh(geo, matAgua);
    piso.frustumCulled = false;
    piso.renderOrder = -9;
    piso.userData.aparte = true;
    piso.userData.que = "agua";
    fijo.add(sinReflejo(piso));
  }

  function armar(fijo: Group, b: Guarda, g: Geometria3D, o: OpcionesCampo): Campo3D {
    const u = g.u, s = escala3D(u), X = (px: number): number => px * s, Z = (py: number): number => py * s * ZC, { zTop, zBot, andenes } = o;
    const xMin = X(g.F0 - g.corral - 900 * u), xMax = X(g.metaX + 1500 * u), zPista = Math.max(Z(g.y1 + 34 * u), Z(g.bordePista.abajo));
    const borde = (): number => zTop - FONDO;
    bombitas = [];
    sinFondo = sinFondo.filter((x) => !x.fija);
    ultimo = NaN;
    armarPiso(fijo, b, g, zTop, zPista, zBot, xMin, xMax);

    const sembrar = (geo: BufferGeometry, mat: Material, n: number, poner: (i: number) => Color | null): InstancedMesh | null => {
      if (!n) return null;
      const im = new InstancedMesh(geo, mat, n);
      for (let i = 0; i < n; i++) {
        d.rotation.set(0, 0, 0);
        d.scale.setScalar(1);
        const tinte = poner(i);
        d.updateMatrix();
        im.setMatrixAt(i, d.matrix);
        im.setColorAt(i, tinte ?? tinta.setHex(0xffffff));
      }
      im.frustumCulled = false;
      b.add(im);
      fijo.add(im);
      return im;
    };

    // Lo que hay en la pista está donde dice la lista y mide lo que dice: los bloques de sal son las rocas, y las matas llevan escarcha.
    const matSal = b.add(new MeshLambertMaterial({ vertexColors: true })), roca = b.add(conPieMojado(geoRoca(1), 0.55));
    const deLista = (tipo: "roca" | "mata" | "piedrita", geo: BufferGeometry, mat: Material, color: number, vario: number): void => {
      const items = g.rocas.filter((r) => r.tipo === tipo);
      const im = sembrar(geo, mat, items.length, (i) => {
        const r = items[i]!;
        d.position.set(X(r.x), tipo === "mata" ? X(r.alto) / 2 : 0, Z(r.y));
        d.rotation.set(0, r.giro, 0);
        d.scale.set(X(r.a), X(r.alto), X(r.b) * ZC);
        return tinta.setHex(color).multiplyScalar(1 - vario / 2 + vario * hash(i, 97));
      });
      if (im) im.userData.tipo = tipo;
    };
    deLista("mata", b.add(geoPaja(17, 0.95, -0.5, 0.17)), b.add(new MeshBasicMaterial({ vertexColors: true, side: DoubleSide })), 0x93a6d6, 0.3);
    deLista("roca", roca, matSal, 0xe6edff, 0.16);
    deLista("piedrita", roca, matSal, 0xf2f6ff, 0.1);

    // Los montones de sal, detrás de la pista, de a grupos.
    {
      const lugares: { x: number; z: number; h: number }[] = [];
      for (let x = xMin + 4, i = 0; x < xMax; i++) {
        x += 7 + 15 * hash(i, 421);
        const grupo = 2 + Math.floor(3.4 * hash(i, 422)), z = zTop - 5.5 - 9 * hash(i, 423);
        for (let k = 0; k < grupo; k++) {
          const px = x + (k - grupo / 2) * 2.7 + hash(i * 7 + k, 424), pz = z - 1.6 * hash(i * 7 + k, 425) * (k % 2 ? 1 : -1);
          if (andenes.some((a) => px > a.x0 - 3 && px < a.x1 + 3) || o.ocupado?.(px, pz)) continue;
          lugares.push({ x: px, z: Math.min(zTop - 4.4, pz), h: 0.85 + 0.75 * hash(i * 7 + k, 426) });
        }
      }
      const montones = sembrar(b.add(geoMonton()), matSal, lugares.length, (i) => {
        const l = lugares[i]!;
        d.position.set(l.x, -0.02, l.z);
        d.rotation.y = 6 * hash(i, 427);
        d.scale.set(l.h * 1.2, l.h, l.h * 1.08);
        return tinta.setHex(0xc3cfec).multiplyScalar(0.9 + 0.14 * hash(i, 428));
      });
      if (montones) {
        montones.userData.que = "montón de sal";
        // Están en la orilla, sobre su propia sal: dados vuelta en el agua parecían rombos que flotan.
        sinReflejo(montones);
      }
      // La orilla húmeda de cada uno: la sal que se corrió con el agua.
      const orilla = !mancha ? null : sembrar(b.add(new PlaneGeometry(2, 2).rotateX(-Math.PI / 2)), b.add(new MeshBasicMaterial({ color: 0x8fa2d6, map: mancha, transparent: true, opacity: 0.5, depthWrite: false })), lugares.length, (i) => {
        const l = lugares[i]!;
        d.position.set(l.x, 0.012, l.z + 0.05);
        d.rotation.y = 6 * hash(i, 429);
        d.scale.set(l.h * 2.1, 1, l.h * 1.9);
        return null;
      });
      if (orilla) {
        sinReflejo(orilla).renderOrder = -5;
        orilla.userData.que = "orilla de la sal";
      }
    }

    // El borde de atrás: terrones de sal, y los postes con su guirnalda de luces.
    sembrar(roca, matSal, Math.floor((xMax - xMin) / 1.5), (i) => {
      const r = hash(i, 103);
      d.position.set(xMin + i * 1.5 + 0.7 * hash(i, 101), 0, zTop - 0.12 + 0.16 * hash(i, 102));
      d.rotation.y = r * 30;
      d.scale.set(0.2 + 0.14 * r, 0.12 + 0.1 * r, 0.18 + 0.1 * r);
      return tinta.setHex(0xaebbe0);
    });
    {
      const paso = g.pasoPostes, xs: number[] = [], ALTO = 2.7, z = zTop - 0.05;
      for (let x = g.F0 + (Math.max(0, Math.floor((g.F0 - 400 * u) / paso)) + 0.5) * paso; x < g.metaX - 40 * u; x += paso * (1 - 0.6 * c01((x - g.Xs) / Math.max(1, g.metaX - g.Xs)))) xs.push(x * s);
      const tramos = tramosDeLaSoga(xs, o.huecoDeLaSoga), van = tramos.flat();
      if (van.length > 1) {
        const postes = sembrar(b.add(vestir(new CylinderGeometry(0.06, 0.09, ALTO, 6, 1).translate(0, ALTO / 2, 0), [0.24, 0.19, 0.22])), matSal, van.length, (i) => {
          d.position.set(van[i] as number, 0, z);
          return null;
        });
        if (postes) postes.userData.que = "postes de la soga";
        const soga = new Cajas(), luces: [number, number, number][] = [], cae = (k: number, largo: number): number => ALTO - 0.1 - Math.min(0.75, 0.085 * largo) * 4 * k * (1 - k);
        for (const tramo of tramos) tramo.forEach((xa, i) => {
          const xb = tramo[i + 1];
          if (xb === undefined) return;
          const largo = xb - xa, n = Math.max(3, Math.round(largo / 0.72)), punto = (k: number): Vector3 => new Vector3(mezcla(xa, xb, k), cae(k, largo), z);
          for (let k = 0; k < 6; k++) soga.vara(0x5a5f86, punto(k / 6), punto((k + 1) / 6), 0.03);
          for (let k = 0; k < n; k++) luces.push([mezcla(xa, xb, (k + 0.5) / n), cae((k + 0.5) / n, largo) - 0.12, z]);
        });
        soga.armar(fijo, b);
        const luz = hilera(fijo, b, luces, 0.095, 0.62);
        luz.userData.que = "lo que cuelga de la soga";
        bombitas.push(luz);
        const abajo = sinReflejo(new Group());
        abajo.scale.y = -1;
        fijo.add(abajo);
        enElAgua(luz, 0.5, abajo, b);
      }
    }
    return { borde, xMin, xMax, altura: () => 0, densidad: () => undefined };
  }

  /** El arco: el de la fiesta, con luces en el travesaño, en los postes y en festones que cuelgan. */
  function arco(fijo: Group, b: Guarda, x: number, largo: number): ArcoDeFiesta {
    const suyo = armarArco(fijo, b, x, largo), FESTONES = Math.max(4, Math.round(largo / 3)), POR = 9, EN_POSTE = 14, n = FESTONES * POR + EN_POSTE * 2;
    const mat = b.add(new MeshBasicMaterial({ color: 0xffffff, fog: false, transparent: true, depthWrite: false })), im = new InstancedMesh(b.add(new SphereGeometry(1, 8, 6)), mat, n);
    for (let i = 0; i < n; i++) im.setColorAt(i, tinta.setHex(luzDeNoche(i)));
    const deLasLuces = materialDeHalo(b, 0, delArco), brillo = new InstancedMesh(geoCartel, deLasLuces, n), deArriba = [...suyo.deArriba as Material[], mat, deLasLuces];
    for (let i = 0; i < n; i++) brillo.setColorAt(i, tinta.setHex(luzDeNoche(i)).setRGB(0.2 * tinta.r, 0.125 * tinta.g, 0.055 * tinta.b));
    im.frustumCulled = brillo.frustumCulled = false;
    brillo.renderOrder = 5;
    b.add(brillo);
    im.userData.que = "luces del arco";
    b.add(im);
    fijo.add(im, brillo);
    bombitas.push(im);
    let clave = "";
    return {
      ...suyo,
      // De costado se las ve de punta y quedarían delante de quien ganó. Contra el cielo, a media transparencia, cada plato y cada luz se veía a través
      // del otro: donde el travesaño de siempre queda apenas, acá se apaga del todo, y las luces con él.
      deArriba: [{ set opacity(v: number) {
        arcoSeVe = suave((v - 0.3) / 0.6);
        for (const x of deArriba) {
          x.opacity = arcoSeVe;
          x.visible = arcoSeVe > 0.01;
        }
      } }],
      adornar(zA, zB, y, k) {
        suyo.adornar(zA, zB, y, k);
        const nueva = `${zA}|${zB}|${y}|${k}`;
        if (nueva === clave) return;
        clave = nueva;
        const poner = (i: number, px: number, py: number, pz: number, r: number): void => {
          im.setMatrixAt(i, m.makeScale(r, r, r / k).setPosition(px, py, pz));
          brillo.setMatrixAt(i, m.makeScale(3.4 * r, 3.4 * r, 3.4 * r).setPosition(px, py, pz));
        };
        for (let f = 0; f < FESTONES; f++) for (let j = 0; j < POR; j++) {
          const a = (j + 0.5) / POR;
          poner(f * POR + j, x + 0.2, y - 0.62 - 0.62 * 4 * a * (1 - a), mezcla(zA, zB, (f + a) / FESTONES), 0.125);
        }
        for (let lado = 0; lado < 2; lado++) for (let j = 0; j < EN_POSTE; j++) {
          const vuelta = j * 1.9;
          poner(FESTONES * POR + lado * EN_POSTE + j, x + 0.17 * Math.cos(vuelta), 0.5 + ((y - 1) * j) / (EN_POSTE - 1), (lado ? zB : zA) + (0.27 * Math.sin(vuelta)) / k, 0.115);
        }
        im.instanceMatrix.needsUpdate = brillo.instanceMatrix.needsUpdate = true;
      },
    };
  }

  function lasLlamas(e: CuadroDeEdicion): void {
    let n = 0, o = 0;
    // Muchos faroles juntos se sumarían en una sola mancha blanca: entre más son, menos brilla cada uno.
    const juntos = 1 / (1 + Math.max(0, e.llamas.length - 8) / 26);
    motas.vaciar();
    for (const l of e.llamas) {
      if (n >= CABEN) break;
      const { rig, andar, escala: k } = l, { vidrio, luz } = suColor(l.persona), pasa = Math.sin(andar.fase * Math.PI * 4), corre = c01(l.velocidad);
      // Cuelga: se hamaca con el paso y no se inclina con el cuerpo.
      giro.makeRotationZ(-rig.cuerpo.rotation.z + 0.2 * corre * pasa + (e.t ? 0.05 * Math.sin(e.t * 1.7 + l.persona) : 0));
      m.copy(rig.cuerpo.matrixWorld).multiply(p3(COLGANTE.x, COLGANTE.y)).multiply(giro);
      farolitos.setMatrixAt(n, m);
      farolitos.setColorAt(n, vidrio);
      p.set(0, -COLGANTE.baja, 0).applyMatrix4(m);
      const late = 1 + (e.t ? 0.06 * Math.sin(e.t * 5.3 + l.persona * 2.1) + 0.04 * Math.sin(e.t * 8.9 + l.persona) : 0);
      halos.setMatrixAt(n, m.makeScale(27 * k, 27 * k, 27 * k).setPosition(p));
      halos.setColorAt(n, tinta.setRGB(luz[0], luz[1], luz[2]).multiplyScalar(0.44 * late * juntos));
      charcos.setMatrixAt(n, m.makeScale(38 * k, 1, 34 * k).setPosition(p.x, 0.03, p.z + 4 * k));
      charcos.setColorAt(n, tinta.multiplyScalar(0.9));
      n++;
      const raiz = rig.raiz.position;
      if (!l.echada) for (const w of ondasDe(andar.fase, l.velocidad, e.t, l.persona, comunes.uFina.value ? ONDAS_POR_LLAMA : 3)) {
        if (o >= ONDAS) break;
        const r = (34 + 6 * hash(l.persona, 402)) * k * (w.atras || w.fuerza > 0.45 ? 1 : 1.25);
        ondas.setMatrixAt(o, m.makeScale(r, 1, r * 0.92).setPosition(raiz.x - w.atras * l.pisa + (w.atras ? 6 * k : 0), 0.02 + 0.0004 * (o % 12), raiz.z + (w.atras ? w.lado * 5 * k : 0)));
        ondas.setColorAt(o, tinta.setRGB(luz[0], luz[1], luz[2]));
        deOnda.setXY(o++, w.edad, w.fuerza);
        // Las gotas que levanta cada pisada: suben, se abren y caen.
        const vuelo = w.atras * 1.9;
        if (w.atras && vuelo < 1 && raiz.y < 0.4) for (let i = 0; i < 5; i++) {
          const id = Math.floor(andar.fase * 2 - w.atras * 2 + 0.5) * 11 + i + l.persona * 97, sube = (13 + 15 * hash(id, 431)) * k;
          motas.poner(
            raiz.x - w.atras * l.pisa + (8 - (20 + 26 * hash(id, 432)) * vuelo) * k, sube * 4 * vuelo * (1 - vuelo) + 0.05, raiz.z + (w.lado * 5 + 26 * (hash(id, 433) - 0.5) * vuelo) * k,
            (2.6 + 2.6 * hash(id, 434)) * k, 0.85 * corre * (1 - vuelo * 0.6), [0.42 + 0.5 * luz[0], 0.55 + 0.4 * luz[1], 0.95 * 0.7 + 0.3 * luz[2]],
          );
        }
      }
      // El vapor de la respiración, de quien monta y de su llama, mientras no corre.
      const frio = 1 - suave((l.velocidad - 0.3) / 0.6);
      if (frio > 0.02 && !e.foto) {
        const b = e.boca(l.persona), hocico = hocicoDe(rig, p);
        for (const [cual, bx, by, bz, mide] of [[0, hocico.x, hocico.y, hocico.z, 26 * k], ...(b ? [[1, b.x, b.y, b.z, 0.36 * b.alto] as const] : [])] as const) {
          const v = (e.t || 1.1) / 2.7 + hash(l.persona, 441 + cual), edad = (v - Math.floor(v)) * 1.7;
          if (edad < 1) for (let i = 0; i < 4; i++) {
            const a = c01(edad - i * 0.07);
            motas.poner(bx + mide * (0.1 + 0.95 * a), by + mide * (0.34 * a * a + 0.05 * i), bz + mide * 0.12 * (hash(i, 445) - 0.5), mide * (0.18 + 0.6 * a), 0.3 * frio * (1 - a) * suave(a * 6), [0.72, 0.82, 1]);
          }
        }
      }
    }
    for (const x of [farolitos, halos, charcos]) {
      x.count = n;
      x.instanceMatrix.needsUpdate = true;
      if (x.instanceColor) x.instanceColor.needsUpdate = true;
    }
    ondas.count = o;
    ondas.instanceMatrix.needsUpdate = deOnda.needsUpdate = true;
    if (ondas.instanceColor) ondas.instanceColor.needsUpdate = true;
    motas.fin();
  }
  const suelto = new Matrix4(), p3 = (x: number, y: number): Matrix4 => suelto.makeTranslation(x, y, 0);

  /** La luz tibia del farolito en la lana de su llama. Va una sola vez en cada pieza, que es de esta vista: en cada cuadro no cuesta nada. */
  const conLuz = new WeakSet<BufferGeometry>();
  function alumbrar(tropilla: Object3D): void {
    tropilla.children.forEach((o, k) => {
      const geo = (o as Mesh).geometry as BufferGeometry | undefined;
      if (!geo || conLuz.has(geo) || o.userData.figura !== "llama") return;
      conLuz.add(geo);
      // La primera es el cuerpo. Las demás que están cerca del farol dicen cuál son.
      const lugar = EN_LA_LLAMA[(o.userData.que as string | undefined) ?? (k ? "" : "cuerpo")], col = geo.getAttribute("color"), pos = geo.getAttribute("position"), nor = geo.getAttribute("normal");
      if (!lugar || !col || !nor) return;
      const hacia = new Vector3(), n = new Vector3();
      for (let i = 0; i < pos.count; i++) {
        hacia.set(FAROL.x + 3 - lugar[0] - pos.getX(i), FAROL.y - lugar[1] - pos.getY(i), -pos.getZ(i));
        const lejos = hacia.length(), cuanta = Math.max(0, 0.35 + 0.65 * n.fromBufferAttribute(nor, i).dot(hacia.divideScalar(Math.max(1, lejos)))) / (1 + (lejos / 14) ** 2);
        col.setXYZ(i, col.getX(i) * (1 + 3.6 * cuanta), col.getY(i) * (1 + 2 * cuanta), col.getZ(i) * (1 + 0.5 * cuanta));
      }
      col.needsUpdate = true;
    });
  }

  /** Pone el cielo y su reflejo donde termina el piso, para la cámara como está ahora, y las luces según de qué lado se las mira. */
  function apoyar(e: CuadroDeEdicion): void {
    const { base, giro: hacia, avance } = e.horizonte();
    comunes.uBase.value = base;
    comunes.uCorre.value = 1.15 * Math.tanh(hacia * 1.1) - 0.5 * (avance - 0.5) + ((camara.aspect || 1) < 1 ? 0.3 : 0);
    deLaSoga.value = 0.08 + 0.92 * Math.abs(Math.cos(hacia)) ** 1.5;
    delArco.value = arcoSeVe * (0.07 + 0.93 * Math.abs(Math.sin(hacia)));
    motas.foco.value = medida.y / (2 * Math.tan((camara.fov * Math.PI) / 360));
  }

  /** Las luces respiran despacio, cada una a su tiempo, y nunca se apagan. */
  function respirar(t: number): void {
    const paso = Math.floor(t * 10);
    if (paso === ultimo) return;
    ultimo = paso;
    for (const im of bombitas) {
      for (let i = 0; i < im.count; i++) im.setColorAt(i, tinta.setHex(luzDeNoche(i)).multiplyScalar(0.94 + (c.quieto ? 0 : 0.14 * Math.sin(paso * 0.12 + i * 2.4))));
      if (im.instanceColor) im.instanceColor.needsUpdate = true;
    }
  }

  /** Las rayas del camino, de sal que apenas asoma: planas, a media transparencia y sin reflejo. Macizas parecían rieles puestos sobre el agua. */
  function pintarCal(rayas: Cajas, fijo: Group, b: Guarda): void {
    const malla = rayas.armar(fijo, b, b.add(new MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.42, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 })));
    if (!malla) return;
    malla.scale.y = 0.2;
    // Encima de las ondas y debajo de la luz de los faroles, que también las alumbra.
    sinReflejo(malla).renderOrder = -2.5;
    malla.userData.que = "cal";
  }

  return {
    armar, arco, pintarCal,
    // Todo es sal: casi blanca, y el azul se lo pone la noche. Lo que levanta el viento también.
    colores: { cal: 0x7f92cc, meta: 0xe3eaff, tierra: [0xa6acc2, 0x989fb8], piedra: 0xc6cce0, madera: 0x6a5a6e, efectos: { piedra: 0x8d9ac6, mellada: true, vuela: [0xb9c8f2, 0xe9f0ff], polvo: 0xa3b4e4, raya: 0xc6d5ff, capa: SIN_REFLEJO } },
    farol: { fuerza: 3.1, x: FAROL.x + 4, y: FAROL.y + 10, sentado: 0.5 },
    cuadro(e) {
      camara.layers.enable(SIN_REFLEJO);
      renderer.getDrawingBufferSize(medida);
      comunes.uHora.value = e.t;
      const f = c.quieto ? null : fugazEn(e.t);
      comunes.uFugaz.value.set(f?.x ?? 0, f?.y ?? 0, f?.lado ?? 1, f?.va ?? -1);
      comunes.uFina.value = c.ajustes().nivel === "alta" || c.ajustes().nivel === "media" ? 1 : 0;
      apoyar(e);
      // El video mira desde otro lado y mueve la cámara recién al dibujar: el cielo se apoya ahí de nuevo.
      if (enElVideo()) escena.onBeforeRender = (_r, _e, desde) => void (desde === camara && apoyar(e));
      alumbrar(e.tropilla);
      lasLlamas(e);
      respirar(e.t);
      const enCopias = !conEspejo();
      for (const { malla, de } of sinFondo) {
        malla.visible = enCopias && de.visible;
        malla.count = de.count;
      }
    },
    reflejar,
    aparte: {
      * programas() {
        yield cielo.pedir();
        if (!conEspejo()) return;
        // A una textura se dibuja con otros programas que a la pantalla: sin pedirlos acá, la placa los armaba todos juntos en el primer reflejo.
        const enEl = elEspejo();
        for (const o of unaPorPrograma(escena, (x) => x.layers.isEnabled(0))) if (sigueEn(escena, o)) {
          renderer.setRenderTarget(enEl);
          renderer.compile(o, camara, escena);
          renderer.setRenderTarget(null);
          yield o;
        }
      },
      * pintar(espera) {
        while (cielo.faja()) yield espera;
      },
    },
    fiesta: (lugar) => ({
      // Acá la luz es de vela y de luna: los haces de colores son de otra fiesta.
      sinHaces: true,
      cae(tau) {
        // Los haces y los focos de la tarima son luz: en el espejo taparían el agua con su recuadro.
        if (!papel.visible) escena.traverse((x) => {
          const suyo = (x as Mesh).material as Material | undefined;
          if (suyo?.blending === AdditiveBlending) x.layers.set(SIN_REFLEJO);
        });
        const cuantos = FAROLES[c.ajustes().nivel], { x, y, z, alto } = lugar();
        let n = 0;
        for (let i = 0; i < cuantos; i++) {
          const f = farolDePapel(i, c.quieto ? Math.max(tau, 14) : tau, camara.aspect);
          if (!f || f.tam <= 0.001) continue;
          const r = f.tam * alto * 0.5;
          d.position.set(x + f.x * alto, y + f.y * alto + r, z + f.z * alto);
          d.rotation.set(0.06 * Math.sin(f.gira), f.gira, 0.06 * Math.cos(f.gira * 1.3));
          d.scale.setScalar(r);
          d.updateMatrix();
          papel.setMatrixAt(n, d.matrix);
          papel.setColorAt(n, tinta.setRGB(1, 0.92 + 0.08 * hash(i, 451), 0.8 + 0.2 * hash(i, 452)).multiplyScalar(f.brilla));
          halosDePapel.setMatrixAt(n, m.makeScale(r * 4.2, r * 4.2, r * 4.2).setPosition(d.position));
          halosDePapel.setColorAt(n++, tinta.setRGB(0.5, 0.23, 0.07).multiplyScalar(f.brilla * (camara.aspect < 1 ? 0.62 : 1)));
        }
        for (const q of [papel, halosDePapel]) {
          q.visible = true;
          q.count = n;
          q.instanceMatrix.needsUpdate = true;
          if (q.instanceColor) q.instanceColor.needsUpdate = true;
        }
      },
    }),
    alCambiarNivel: () => undefined,
    soltar() {
      camara.layers.disable(SIN_REFLEJO);
      espejo = null;
    },
  };
}

