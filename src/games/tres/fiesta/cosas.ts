/** Lo que se arma para la fiesta: la tarima, las luces que barren y el papel picado. En unidades del muñeco. */
import { AdditiveBlending, BoxGeometry, type BufferAttribute, BufferGeometry, Color, DoubleSide, Float32BufferAttribute, InstancedMesh, Mesh, MeshBasicMaterial, MeshLambertMaterial, Object3D, PlaneGeometry, ShaderMaterial, SphereGeometry, type Group, type Material } from "three";
import { torno } from "../gente/malla";
import { crearCosa, type Cosa } from "../gente/utileria";
import { hash } from "../ids";
import { ADELANTE, type Lugar } from "./pasos";
import type { Grada } from "./tribuna";

/** El orden en que se dibuja: primero el mundo, después la luz de atrás y al final quienes festejan (`ADELANTE`). */
export const ATRAS = 20;

/**
 * Otra igual, con la misma forma y el mismo vinilo: en el golpe no hay que moldear nada. `alDia`, en cada cuadro: si la placa no pudo
 * con el vinilo, la primera cambia de material sola y las demás la siguen.
 */
export function gemela(de: Cosa): Cosa & { alDia(): void } {
  const malla = new Mesh(de.malla.geometry, de.malla.material), alDia = (): void => {
    malla.material = de.malla.material;
    malla.customDepthMaterial = de.malla.customDepthMaterial as Material;
  }, destruir = (): void => void malla.removeFromParent();
  alDia();
  malla.frustumCulled = false;
  malla.castShadow = malla.receiveShadow = true;
  return { malla, alDia, alumbrar: () => undefined, destruir, dispose: destruir };
}

const FESTIVO = [0xff5cb3, 0x22cdbb, 0xff8b3d, 0x9b7bff, 0xfff3e2] as const;
/** La tarima de quien ganó: redonda, de `alto`, con las rayas de un aguayo en el canto. */
export function crearTarima(radio: number, alto: number): Cosa {
  return crearCosa([0x2f2348, ...FESTIVO], (t) => {
    const canto = (desde: number, hasta: number, r: number): void => t.superficie(torno([[desde, r, r], [(desde + hasta) / 2, r + 0.35, r + 0.35], [hasta, r, r]]), 56, 3);
    // El canto, en bandas. El último color es la tapa, clara para que quien ganó no se pierda contra ella.
    [1, 5, 2, 5, 3, 4].forEach((tinta, i, todas) => {
      t.tinta = tinta;
      const paso = (alto - 1.6) / todas.length;
      canto(i * paso, (i + 1) * paso, radio);
    });
    t.tinta = 5;
    t.superficie(torno([[alto - 1.7, radio, radio], [alto - 1.2, radio + 1.5, radio + 1.5], [alto - 0.3, radio + 1.3, radio + 1.3], [alto, radio - 0.6, radio - 0.6]]), 56, 6);
    t.tinta = 0;
    t.superficie(torno([[alto, radio - 0.5, radio - 0.5], [alto + 0.02, radio * 0.5, radio * 0.5], [alto + 0.03, 0, 0]]), 48, 3);
    t.tinta = 1;
    t.superficie(torno([[alto + 0.06, radio * 0.8, radio * 0.8], [alto + 0.1, radio * 0.76, radio * 0.76], [alto + 0.06, radio * 0.72, radio * 0.72]]), 48, 3);
  });
}

/** Los focos del canto de cada tarima, que corren alrededor. `tarimas`, cuántas puede haber como mucho: a ninguna le faltan. */
export function crearFocos(tarimas = 24): { readonly malla: InstancedMesh; poner(tarimas: readonly { x: number; y: number; z: number; radio: number }[]): void; pintar(tau: number, fuerza: number): void; dispose(): void } {
  const CADA = 22, TOPE = tarimas * CADA, geo = new SphereGeometry(1.35, 8, 6), mat = new MeshBasicMaterial({ color: 0xffffff }), malla = new InstancedMesh(geo, mat, TOPE), d = new Object3D(), c = new Color();
  malla.frustumCulled = false;
  // Con sus colores desde el principio: si llegaran con el golpe, la placa tendría que armar otro sombreador justo ahí.
  for (let i = 0; i < TOPE; i++) malla.setColorAt(i, c.setHex(0));
  let n = 0;
  return {
    malla,
    poner(tarimas) {
      n = 0;
      for (const { x, y, z, radio } of tarimas) {
        const suyos = Math.min(CADA, Math.round(radio * 0.7));
        for (let i = 0; i < suyos && n < TOPE; i++, n++) {
          const a = (i / suyos) * Math.PI * 2;
          d.position.set(x + Math.sin(a) * (radio + 1.6), y - 1, z + Math.cos(a) * (radio + 1.6));
          d.updateMatrix();
          malla.setMatrixAt(n, d.matrix);
        }
      }
      malla.count = n;
      malla.instanceMatrix.needsUpdate = true;
    },
    pintar(tau, fuerza) {
      const corre = Math.floor(tau * 7);
      for (let i = 0; i < n; i++) malla.setColorAt(i, c.setHex((i + corre) % 3 ? 0xa8671f : 0xfff0b8).multiplyScalar(0.25 + 0.95 * fuerza));
      if (malla.instanceColor) malla.instanceColor.needsUpdate = true;
    },
    dispose() {
      malla.dispose();
      geo.dispose();
      mat.dispose();
    },
  };
}

/** Haces de luz que salen de atrás de la gente y barren el cielo. Son láminas que se suman: no agregan ninguna luz a la escena. */
export function crearHaces(cuantos: number): { readonly grupo: Group | Object3D; pintar(tau: number, fuerza: number, van?: number): void; dispose(): void } {
  const grupo = new Object3D(), LARGO = 520, geo = new BufferGeometry(), sueltan: { dispose(): void }[] = [geo];
  // Un abanico angosto abajo y ancho arriba, con el cero en el piso.
  geo.setAttribute("position", new Float32BufferAttribute([-4, 0, 0, 4, 0, 0, 62, LARGO, 0, -62, LARGO, 0], 3));
  geo.setAttribute("uv", new Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 1], 2));
  geo.setIndex([0, 1, 2, 0, 2, 3]);
  const haces = Array.from({ length: cuantos }, (_, i) => {
    const material = new ShaderMaterial({
      transparent: true, depthWrite: false, side: DoubleSide, blending: AdditiveBlending,
      uniforms: { uColor: { value: new Color(FESTIVO[i % 4]) }, uFuerza: { value: 0 } },
      vertexShader: "varying vec2 vUv;\nvoid main() {\n  vUv = uv;\n  gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1. );\n}",
      // El ancho se recupera de la altura: así los bordes quedan suaves y no se nota que son dos triángulos. Abajo nace de a poco: de
      // golpe, el rayo se veía cortado en el aire.
      fragmentShader: "varying vec2 vUv;\nuniform vec3 uColor;\nuniform float uFuerza;\nvoid main() {\n  float y = vUv.y, borde = 1. - abs( vUv.x * 2. - 1. );\n  float luz = smoothstep( 0., .9, borde ) * pow( 1. - y, 1.6 ) * smoothstep( 0., .24, y );\n  gl_FragColor = vec4( uColor * luz * uFuerza, 1. );\n  #include <colorspace_fragment>\n}",
    });
    const m = new Mesh(geo, material), k = cuantos > 1 ? i / (cuantos - 1) - 0.5 : 0;
    m.position.set(k * 420, 0, -150 - 40 * (i % 2));
    m.renderOrder = -2;
    m.frustumCulled = false;
    grupo.add(m);
    sueltan.push(material);
    return { m, material, k };
  });
  return {
    grupo,
    // `van`: con cuántos, si el aparato ya no puede con todos. Los que quedan siguen repartidos.
    pintar(tau, fuerza, van = cuantos) {
      haces.forEach(({ m, material, k }, i) => {
        m.visible = van > 0 && i % Math.ceil(cuantos / van) === 0;
        m.rotation.z = -k * 0.55 + 0.42 * Math.sin(tau * (0.5 + 0.11 * i) + i * 1.9);
        material.uniforms.uFuerza!.value = fuerza * (0.42 + 0.14 * Math.sin(tau * 1.3 + i * 2.4));
      });
    },
    dispose() {
      for (const x of sueltan) x.dispose();
    },
  };
}

/** Cuántas chispas tiene cada premio. */
const CHISPAS = 7;
/**
 * El brillo de cada premio en la mano: un resplandor tibio atrás y unas chispas de cuatro puntas que nacen y se apagan alrededor, de a
 * una. `cuantos`, los premios que puede haber como mucho. Se arma antes y no se ve hasta que hay un premio.
 */
export function crearBrillos(cuantos: number): { readonly malla: Mesh; poner(premios: readonly (Lugar & { readonly mide: number; readonly fuerza: number })[], tau: number): void; dispose(): void } {
  const pos: number[] = [], color: number[] = [], abanico = (n: number, radio: (i: number) => number, luz = 1): void => {
    for (let i = 0; i < n; i++) for (const [j, k] of [[0, 0], [i + 1, 1], [i, 1]] as const) {
      const a = (j / n) * Math.PI * 2, r = k * radio(j % n);
      pos.push(r * Math.sin(a), r * Math.cos(a), 0);
      color.push(...[0, 0, 0].fill((1 - k) * luz));
    }
  };
  // Uno adentro del otro: se apaga de a poco y no se le ve el borde.
  for (const [r, luz] of [[1, 0.1], [0.72, 0.18], [0.46, 0.42]] as const) abanico(18, () => r, luz);
  const halo = pos.length / 3;
  abanico(8, (i) => (i % 2 ? 0.2 : 1));
  const geo = new BufferGeometry(), total = pos.length / 3, porPremio = halo + CHISPAS * (total - halo), P = new Float32Array(cuantos * porPremio * 3), C = new Float32Array(P.length);
  geo.setAttribute("position", new Float32BufferAttribute(P, 3));
  geo.setAttribute("color", new Float32BufferAttribute(C, 3));
  const en = geo.getAttribute("position") as BufferAttribute, tinta = geo.getAttribute("color") as BufferAttribute, mat = new MeshBasicMaterial({ vertexColors: true, transparent: true, blending: AdditiveBlending, depthWrite: false, fog: false }), malla = new Mesh(geo, mat);
  geo.setDrawRange(0, 0);
  malla.frustumCulled = false;
  malla.renderOrder = ADELANTE;
  const una = (de: number, desde: number, hasta: number, x: number, y: number, z: number, mide: number, [r, g, b]: readonly number[], luz: number): number => {
    for (let i = desde; i < hasta; i++, de++) {
      en.setXYZ(de, x + pos[3 * i]! * mide, y + pos[3 * i + 1]! * mide, z);
      tinta.setXYZ(de, color[3 * i]! * r! * luz, color[3 * i]! * g! * luz, color[3 * i]! * b! * luz);
    }
    return de;
  };
  return {
    malla,
    poner(premios, tau) {
      let de = 0;
      // Con uno solo la cámara está cerca, y el mismo halo dejaba en blanco medio mundo. Con varios, la gente está en las gradas de atrás:
      // más fuerte que esto les quemaba la cara.
      const luz = premios.length > 1 ? 0.42 : 0.15;
      premios.slice(0, cuantos).forEach(({ x, y, z, mide, fuerza }, i) => {
        de = una(de, 0, halo, x, y, z - 9, mide * (1.02 + 0.05 * Math.sin(tau * 2.6 + i)), [1, 0.6, 0.2], luz * fuerza);
        for (let c = 0; c < CHISPAS; c++) {
          // Cada una vive un ratito, y la que sigue sale en otro lado.
          const paso = tau / 1.15 + c / CHISPAS + i * 0.37, vez = Math.floor(paso), k = paso - vez, a = 2 * Math.PI * hash(i * 31 + c, 91 + (vez % 64)), lejos = mide * (0.58 + 0.3 * hash(c * 17 + vez, 92)) * (0.85 + 0.15 * k), crece = Math.sin(Math.PI * k);
          de = una(de, halo, total, x + lejos * Math.sin(a), y + lejos * Math.cos(a), z + 5, mide * (0.14 + 0.13 * hash(c + vez * 7, 93)) * crece, [1, 0.93, 0.7], 1.25 * crece * fuerza);
        }
      });
      geo.setDrawRange(0, de);
      // A la placa va solo lo de los premios que hay.
      for (const x of [en, tinta]) {
        x.clearUpdateRanges();
        x.addUpdateRange(0, 3 * de);
        x.needsUpdate = true;
      }
    },
    dispose: () => {
      geo.dispose();
      mat.dispose();
    },
  };
}

const PAPELES = [0xffd24d, 0xfff6e9, 0xff5cb3, 0x22cdbb, 0x9b7bff, 0xff8b3d].map((c) => new Color(c));
/**
 * El papel picado: cada tira cae una vez, se queda en el piso, y mucho después vuelve a salir de arriba. `van`: cuántas, si el aparato ya no
 * puede con todas. Antes de su hora ninguna se ve.
 */
export function crearPapeles(cuantos: number): { readonly malla: InstancedMesh; pintar(tau: number, ancho: number, van?: number): void; dispose(): void } {
  const geo = new PlaneGeometry(3.4, 2.3), mat = new MeshLambertMaterial({ side: DoubleSide }), malla = new InstancedMesh(geo, mat, cuantos), d = new Object3D(), CICLO = 26, CAE = 3.4, ALTO = 230;
  malla.frustumCulled = false;
  for (let i = 0; i < cuantos; i++) malla.setColorAt(i, PAPELES[i % PAPELES.length] as Color);
  return {
    malla,
    pintar(tau, ancho, van = cuantos) {
      malla.count = Math.min(cuantos, van);
      for (let i = 0; i < malla.count; i++) {
        // La mitad sale con el golpe, y la otra mitad se reparte: nunca deja de caer.
        const sale = 0.75 + (i % 2 ? hash(i, 81) * 2.6 : hash(i, 81) * CICLO), t = tau - sale, dura = CAE * (0.8 + 0.5 * hash(i, 82));
        if (t < 0) d.scale.setScalar(0);
        else {
          const c = (t % CICLO) / dura, k = Math.min(1, c), x = (hash(i, 83) - 0.5) * ancho, z = 60 - hash(i, 84) * 230, a = hash(i, 85) * 6.28, vuela = 1 - k;
          d.position.set(x + Math.sin(c * 5 + a) * 13 * Math.min(1, vuela * 4), 0.5 + 0.02 * (i % 20) + ALTO * vuela, z + Math.cos(c * 4 + a) * 9 * Math.min(1, vuela * 4));
          // En el piso queda acostada, un poco torcida.
          if (k < 1) d.rotation.set(a + t * 5.1, a * 2 + t * 3.3, t * 2.2);
          else d.rotation.set(-Math.PI / 2 + 0.16 * Math.sin(a * 3), 0.16 * Math.cos(a * 5), a);
          d.scale.setScalar(1);
        }
        d.updateMatrix();
        malla.setMatrixAt(i, d.matrix);
      }
      malla.instanceMatrix.needsUpdate = true;
    },
    dispose() {
      malla.dispose();
      geo.dispose();
      mat.dispose();
    },
  };
}

/** La luz de atrás de quien ganó: un sol que late, de cara a quien mira. A diferencia de `crearResplandor`, se agranda con su grupo. */
export function crearSol(radio: number): { readonly malla: Mesh; pintar(tau: number, fuerza: number): void; dispose(): void } {
  const geo = new PlaneGeometry(2, 2), material = new ShaderMaterial({
    // Se suma sobre el mundo y antes que la gente: a quien está parado atrás no lo lava.
    // Y se apaga antes de llegar al piso: la lámina lo cruza, y ahí el brillo se cortaba en una línea recta.
    depthWrite: false, blending: AdditiveBlending, uniforms: { uHora: { value: 0 }, uFuerza: { value: 0 }, uAlto: { value: 0 } },
    vertexShader: `varying vec2 vP;
varying float vAlto;
uniform float uAlto;
void main() {
  vP = position.xy;
  float escala = length( modelMatrix[ 0 ].xyz );
  vec4 c = modelViewMatrix * vec4( 0., 0., 0., 1. ) + vec4( position.xy * ${radio.toFixed(1)} * escala, 0., 0. );
  vAlto = uAlto + ( ( inverse( viewMatrix ) * c ).y - modelMatrix[ 3 ].y ) / escala;
  gl_Position = projectionMatrix * c;
}`,
    fragmentShader: `varying vec2 vP;
varying float vAlto;
uniform float uHora, uFuerza;
void main() {
  float r = length( vP ), a = atan( vP.y, vP.x );
  float rayos = .5 + .5 * sin( a * 12. + uHora * .32 ) * sin( a * 7. - uHora * .23 + 1. );
  float borde = max( 0., 1. - r ), luz = exp( - r * 3.4 ) * .85 * borde + borde * borde * ( .06 + .4 * rayos );
  gl_FragColor = vec4( vec3( 1., .68, .24 ) * luz * uFuerza * smoothstep( 0., 40., vAlto ), 1. );
  #include <colorspace_fragment>
}`,
  });
  const malla = new Mesh(geo, material);
  malla.renderOrder = ATRAS;
  malla.frustumCulled = false;
  return {
    malla,
    pintar(tau, fuerza) {
      material.uniforms.uHora!.value = tau;
      material.uniforms.uFuerza!.value = fuerza * (1 + 0.1 * Math.sin(tau * 4.6));
      material.uniforms.uAlto!.value = malla.position.y;
    },
    dispose() {
      geo.dispose();
      material.dispose();
    },
  };
}

/** Las gradas de la gente: cada escalón es una tabla oscura con el canto de un color de la fiesta. */
export function crearGradas(tope: number): { readonly malla: InstancedMesh; poner(gradas: readonly Grada[]): void; dispose(): void } {
  const geo = new BoxGeometry(1, 1, 1), mat = new MeshLambertMaterial(), malla = new InstancedMesh(geo, mat, tope * 2), d = new Object3D(), c = new Color();
  malla.frustumCulled = false;
  malla.receiveShadow = true;
  for (let i = 0; i < tope; i++) malla.setColorAt(2 * i + 1, c.setHex(FESTIVO[i % 4] as number));
  return {
    malla,
    poner(gradas) {
      malla.count = Math.min(tope, gradas.length) * 2;
      gradas.slice(0, tope).forEach(({ x, ancho, y, z, fondo, grosor, tinta = 0x43335f }, i) => {
        malla.setColorAt(2 * i, c.setHex(tinta));
        d.position.set(x, y - grosor / 2, z);
        d.scale.set(ancho, grosor, fondo);
        d.updateMatrix();
        malla.setMatrixAt(2 * i, d.matrix);
        d.position.set(x, y - 1.6, z + fondo / 2);
        d.scale.set(ancho + 1, 3.2, 1.6);
        d.updateMatrix();
        malla.setMatrixAt(2 * i + 1, d.matrix);
      });
      malla.instanceMatrix.needsUpdate = true;
      if (malla.instanceColor) malla.instanceColor.needsUpdate = true;
    },
    dispose() {
      malla.dispose();
      geo.dispose();
      mat.dispose();
    },
  };
}

/** La mancha oscura debajo de cada quien, para que nadie flote donde no hay sombras de verdad. */
export function crearPisadas(tope: number): { readonly malla: InstancedMesh; poner(i: number, x: number, y: number, z: number, radio: number): void; fin(n: number): void; dispose(): void } {
  const geo = new BufferGeometry(), mat = new MeshBasicMaterial({ color: 0x0b0716, transparent: true, opacity: 0.42, vertexColors: false, depthWrite: false }), LADOS = 18, pos = [0, 0, 0], idx: number[] = [];
  for (let i = 0; i < LADOS; i++) {
    const a = (i / LADOS) * Math.PI * 2;
    pos.push(Math.sin(a), 0, Math.cos(a));
    idx.push(0, i + 1, ((i + 1) % LADOS) + 1);
  }
  geo.setAttribute("position", new Float32BufferAttribute(pos, 3));
  geo.setIndex(idx);
  const malla = new InstancedMesh(geo, mat, tope), d = new Object3D();
  malla.frustumCulled = false;
  malla.renderOrder = -3;
  return {
    malla,
    poner(i, x, y, z, radio) {
      d.position.set(x, y + 0.35, z);
      d.scale.set(radio, 1, radio * 0.8);
      d.updateMatrix();
      malla.setMatrixAt(i, d.matrix);
    },
    fin(n) {
      malla.count = n;
      malla.instanceMatrix.needsUpdate = true;
    },
    dispose() {
      malla.dispose();
      geo.dispose();
      mat.dispose();
    },
  };
}
