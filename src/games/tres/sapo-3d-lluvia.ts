import {
  AdditiveBlending, BufferGeometry, Color, DoubleSide, DynamicDrawUsage, Float32BufferAttribute, Group, InstancedBufferAttribute, InstancedBufferGeometry, InstancedMesh, Matrix4, Mesh,
  MeshBasicMaterial, NormalBlending, PlaneGeometry, ShaderMaterial,
} from "three";
import { hash } from "./ids";
import type { Nivel3D } from "./calidad";
import type { Basura } from "./motor";
import { FOCOS, type Tema } from "./sapo-3d-luz";
import { texturaBlanda } from "./sapo-3d-texturas";

/**
 * La lluvia del patio del sapo, y todo lo que trae: las nubes que se juntan mientras las ranitas cantan, las gotas, los anillos que
 * dejan en el piso y en la mesa, los focos largos en el ladrillo mojado y, de día, el arcoíris.
 *
 * Es una función de la hora y nada más. No sabe quién ganó: quien la llama dice cuánto llueve y desde cuándo.
 */

const PISO = -0.98;
/** La caja de aire donde caen las gotas: por delante y por detrás de la mesa, en las medidas del patio. */
const AIRE = { x: 4.8, z0: 0.35, z1: 7.4, y1: 2.9 } as const;

export interface CuantoLlueve {
  /** De 0 a 1: cuánto llueve. */
  llueve: number;
  /** De 0 a 1: cuánto se nubló. */
  nublado: number;
  /** De 0 a 1: cuánto se mojó el piso. */
  mojado: number;
  /** De 0 a 1: cuánto se ve el arcoíris. De noche no hay. */
  arcoiris: number;
}

/** Una onda en una superficie: un croar que cruza la mesa, o el salpicón de una ranita en la fuente. */
export interface Onda {
  x: number;
  y: number;
  z: number;
  /** El radio de ahora y lo que se ve. */
  r: number;
  alfa: number;
  /** 1: la luz dorada de un croar. 0: agua. */
  oro: number;
}

export interface Lluvia {
  /** Lo que va con el patio. */
  grupo: Group;
  /** Lo que va con el cielo. */
  cielo: Group;
  cuadro(t: number, c: CuantoLlueve, ondas: readonly Onda[]): void;
  /** La calidad bajó en medio del show: desde el cuadro que sigue llueve con menos gotas, sin rearmar nada. */
  aligerar(nivel: Nivel3D): void;
}

/** Cuántas gotas caen y cuántos anillos dejan, según la calidad. */
const GOTAS: Record<Nivel3D, number> = { alta: 520, media: 260, baja: 90, minima: 40 };
const ANILLOS: Record<Nivel3D, number> = { alta: 46, media: 26, baja: 12, minima: 8 };
const justo = (n: Nivel3D): boolean => n === "baja" || n === "minima";

export function armarLluvia(b: Basura, tema: Tema, nivel: Nivel3D): Lluvia {
  const noche = tema === "oscuro", grupo = new Group(), cielo = new Group(), blanda = texturaBlanda(b);
  const enLoJusto = justo(nivel), cuantas = GOTAS[nivel];

  /* ---------------------------------------------------------------- las gotas */
  const raya = new PlaneGeometry(1, 1), gotas = b.add(new InstancedBufferGeometry());
  gotas.index = raya.index;
  gotas.setAttribute("position", raya.getAttribute("position"));
  gotas.setAttribute("uv", raya.getAttribute("uv"));
  const suya = new Float32Array(cuantas * 4);
  for (let i = 0; i < cuantas; i++) suya.set([-AIRE.x + 2 * AIRE.x * hash(i, 501), AIRE.z0 + (AIRE.z1 - AIRE.z0) * hash(i, 502), hash(i, 503), 0.8 + 0.4 * hash(i, 504)], i * 4);
  gotas.setAttribute("gota", new InstancedBufferAttribute(suya, 4));
  gotas.instanceCount = cuantas;
  const matGotas = b.add(new ShaderMaterial({
    transparent: true, depthWrite: false, side: DoubleSide, blending: noche ? AdditiveBlending : NormalBlending,
    uniforms: { uHora: { value: 0 }, uFuerza: { value: 0 }, uColor: { value: new Color(noche ? 0x9fb8ff : 0xffffff) }, uTibia: { value: new Color(noche ? 0xffc583 : 0xeafaff) } },
    vertexShader: `attribute vec4 gota;
uniform float uHora, uFuerza;
varying vec2 vUv;
varying float vTibia, vHay;
void main() {
  vUv = uv;
  float alto = ${(AIRE.y1 - PISO).toFixed(2)}, y = ${AIRE.y1.toFixed(2)} - mod( gota.z * alto + uHora * 5.6 * gota.w, alto );
  vHay = step( gota.z * .999, uFuerza ) * smoothstep( ${PISO.toFixed(2)}, ${(PISO + 0.12).toFixed(2)}, y );
  // Cerca de los focos la gota se pone tibia.
  vTibia = exp( - abs( gota.y - .42 ) * .55 ) * smoothstep( -.4, 1., y );
  vec3 p = vec3( gota.x + ( position.y * .035 - ( y + 1. ) * .06 ) + position.x * .019, y + position.y * ( .3 + .16 * gota.w ), gota.y );
  vec4 enCamara = modelViewMatrix * vec4( p, 1. );
  // La que pasa pegada a la cámara no se dibuja: sería una franja blanca de arriba abajo.
  vHay *= smoothstep( .8, 2.2, - enCamara.z / length( modelViewMatrix[ 0 ].xyz ) );
  gl_Position = projectionMatrix * enCamara;
}`,
    fragmentShader: `uniform vec3 uColor, uTibia;
varying vec2 vUv;
varying float vTibia, vHay;
void main() {
  float a = smoothstep( 0., .5, vUv.x ) * smoothstep( 1., .5, vUv.x ) * smoothstep( 1., .15, vUv.y ) * smoothstep( 0., .06, vUv.y );
  gl_FragColor = vec4( mix( uColor, uTibia, vTibia ), a * vHay * ${noche ? ".8" : ".9"} );
  #include <colorspace_fragment>
}`,
  }));
  const lluvia = new Mesh(gotas, matGotas);
  lluvia.frustumCulled = false;
  lluvia.renderOrder = 7;
  lluvia.visible = false;
  grupo.add(lluvia);

  /* ---------------------------------------------------------------- las ondas */
  let caen = ANILLOS[nivel], conBrillo = true;
  const MAX = caen + 40;
  const gOnda = b.add(new PlaneGeometry(2, 2).rotateX(-Math.PI / 2)), dato = new InstancedBufferAttribute(new Float32Array(MAX * 2), 2).setUsage(DynamicDrawUsage);
  gOnda.setAttribute("onda", dato);
  const matOnda = b.add(new ShaderMaterial({
    transparent: true, depthWrite: false, blending: AdditiveBlending,
    uniforms: { uAgua: { value: new Color(noche ? 0xa9bcff : 0xffffff) }, uOro: { value: new Color(0xffc96a) } },
    vertexShader: "attribute vec2 onda; varying vec2 vP, vO; void main() { vP = position.xz; vO = onda; gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4( position, 1. ); }",
    fragmentShader: `uniform vec3 uAgua, uOro;
varying vec2 vP, vO;
void main() {
  float r = length( vP ), a = smoothstep( .72, .9, r ) * smoothstep( 1., .93, r ) + vO.y * .28 * smoothstep( .2, .9, r ) * smoothstep( 1., .9, r );
  gl_FragColor = vec4( mix( uAgua, uOro, vO.y ), a * vO.x );
  #include <colorspace_fragment>
}`,
  }));
  const ondas = new InstancedMesh(gOnda, matOnda, MAX);
  ondas.frustumCulled = false;
  ondas.renderOrder = 3;
  ondas.count = 0;
  b.add({ dispose: () => ondas.dispose() });
  grupo.add(ondas);

  /* ---------------------------------------------------------------- el piso mojado */
  const reflejo = blanda && !enLoJusto ? new InstancedMesh(b.add(new PlaneGeometry(2, 2).rotateX(-Math.PI / 2)), b.add(new MeshBasicMaterial({ color: noche ? 0xff9a48 : 0xdff4ff, map: blanda, transparent: true, blending: AdditiveBlending, depthWrite: false, opacity: 0 })), noche ? FOCOS.length : 7) : null;
  if (reflejo) {
    b.add({ dispose: () => reflejo.dispose() });
    reflejo.frustumCulled = false;
    reflejo.renderOrder = 2;
    const m = new Matrix4();
    for (let i = 0; i < reflejo.count; i++) {
      const f = noche ? (FOCOS[i] as readonly [number, number, number]) : ([-4.8 + i * 1.6, 0, 1.2 + 3 * hash(i, 521)] as const);
      m.makeScale(noche ? 0.2 : 0.75, 1, noche ? 2.5 : 0.5).setPosition(f[0], PISO + 0.012, noche ? f[2] + 2.3 : f[2]);
      reflejo.setMatrixAt(i, m);
    }
    grupo.add(reflejo);
  }

  /* ---------------------------------------------------------------- las nubes */
  const NUBES = 13, nubes = blanda && !enLoJusto ? new InstancedMesh(b.add(new PlaneGeometry(2, 2)), b.add(new MeshBasicMaterial({ color: noche ? 0xa79ac8 : 0xb9c9d6, map: blanda, transparent: true, opacity: 0, fog: false, depthWrite: false })), NUBES) : null;
  if (nubes) {
    b.add({ dispose: () => nubes.dispose() });
    nubes.frustumCulled = false;
    nubes.renderOrder = -6;
    cielo.add(nubes);
  }

  /* ---------------------------------------------------------------- el arcoíris */
  let arco: Mesh<BufferGeometry, MeshBasicMaterial> | null = null;
  if (!noche) {
    const COLORES = [0xb084f5, 0x6c8cff, 0x46c9e8, 0x5fd68a, 0xffe066, 0xff9d4d, 0xff5f7e], N = 48, pos: number[] = [], col: number[] = [], idx: number[] = [], c = new Color(), R = 0.36, G = 0.013;
    for (let i = 0; i <= N; i++) {
      const a = (i / N) * Math.PI, ca = Math.cos(a), sa = Math.sin(a), apaga = Math.min(1, Math.sin(a) * 3.2);
      for (let k = 0; k <= COLORES.length + 1; k++) {
        const r = R + (k - 0.5) * G, borde = k === 0 || k === COLORES.length + 1;
        pos.push(ca * r, sa * r, 0);
        c.setHex(COLORES[Math.min(COLORES.length - 1, Math.max(0, k - 1))] as number);
        col.push(c.r, c.g, c.b, borde ? 0 : apaga);
        if (i < N && k <= COLORES.length) {
          const q = i * (COLORES.length + 2) + k, w = q + COLORES.length + 2;
          idx.push(q, w, q + 1, q + 1, w, w + 1);
        }
      }
    }
    const g = b.add(new BufferGeometry());
    g.setAttribute("position", new Float32BufferAttribute(pos, 3));
    g.setAttribute("color", new Float32BufferAttribute(col, 4));
    g.setIndex(idx);
    arco = new Mesh(g, b.add(new MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0, side: DoubleSide, fog: false, depthWrite: false })));
    const rumbo = 0.02;
    arco.position.set(Math.sin(rumbo) * 850, -0.12 * 850, -Math.cos(rumbo) * 850);
    arco.scale.setScalar(850);
    arco.renderOrder = -5;
    arco.frustumCulled = false;
    arco.visible = false;
    cielo.add(arco);
  }

  const m = new Matrix4(), parte = (x: number): number => x - Math.floor(x);
  return {
    grupo,
    cielo,
    aligerar(n) {
      gotas.instanceCount = Math.min(gotas.instanceCount, GOTAS[n]);
      caen = Math.min(caen, ANILLOS[n]);
      conBrillo &&= !justo(n);
    },
    cuadro(t, c, propias) {
      const u = matGotas.uniforms as Record<"uHora" | "uFuerza", { value: number }>;
      u.uHora.value = t;
      u.uFuerza.value = c.llueve;
      lluvia.visible = c.llueve > 0.001;
      let n = 0;
      const poner = (x: number, y: number, z: number, r: number, alfa: number, oro: number): void => {
        if (n >= MAX || alfa <= 0.004 || r <= 0) return;
        ondas.setMatrixAt(n, m.makeScale(r, 1, r).setPosition(x, y, z));
        dato.setXY(n++, alfa, oro);
      };
      for (const o of propias) poner(o.x, o.y, o.z, o.r, o.alfa, o.oro);
      // Los anillos de las gotas en el piso, cada uno en su lugar y a su hora.
      if (c.llueve > 0) for (let i = 0; i < caen; i++) {
        const vida = t * (1.5 + 0.7 * hash(i, 511)) + hash(i, 512), k = parte(vida), v = Math.floor(vida);
        if (hash(i, 513) > c.llueve) continue;
        poner(-5 + 10 * hash(i, 514 + v), PISO + 0.016, 0.7 + 7 * hash(i, 777 + v) ** 1.3, 0.03 + 0.13 * k, 0.6 * (1 - k) ** 1.5, 0);
      }
      ondas.count = n;
      ondas.instanceMatrix.needsUpdate = true;
      dato.needsUpdate = true;
      if (reflejo) {
        reflejo.visible = conBrillo && c.mojado > 0.01;
        (reflejo.material as MeshBasicMaterial).opacity = (noche ? 0.42 : 0.34) * c.mojado;
      }
      if (nubes) {
        nubes.visible = conBrillo && c.nublado > 0.01;
        (nubes.material as MeshBasicMaterial).opacity = (noche ? 0.8 : 0.62) * c.nublado;
        for (let i = 0; i < NUBES; i++) {
          const a = -0.75 + (1.5 * i) / (NUBES - 1) + 0.05 * hash(i, 531) + 0.05 * Math.sin(t * 0.05 + i) + (1 - c.nublado) * (i % 2 ? 0.35 : -0.35), y = 0.07 + 0.11 * hash(i, 532), w = 0.12 + 0.1 * hash(i, 533);
          m.makeRotationY(-a).scale({ x: w * 840, y: w * 0.36 * 840, z: 1 } as never).setPosition(Math.sin(a) * 840, y * 840, -Math.cos(a) * 840);
          nubes.setMatrixAt(i, m);
        }
        nubes.instanceMatrix.needsUpdate = true;
      }
      if (arco) {
        arco.visible = c.arcoiris > 0.01;
        arco.material.opacity = 0.82 * c.arcoiris;
      }
    },
  };
}
