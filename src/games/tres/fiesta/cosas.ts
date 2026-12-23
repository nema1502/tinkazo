/** Lo que se arma para la fiesta: el premio hecho objeto, la tarima, las luces que barren y el papel picado. En unidades del muñeco. */
import { AdditiveBlending, BoxGeometry, BufferGeometry, Color, DoubleSide, Float32BufferAttribute, InstancedMesh, Mesh, MeshBasicMaterial, MeshLambertMaterial, Object3D, PlaneGeometry, ShaderMaterial, SphereGeometry, type Group, type Material } from "three";
import type { Dibujo } from "../../../premios-vivos/dibujos";
import { PALETA } from "../../../premios-vivos/dibujos";
import { LADO, renglones } from "../../../premios-vivos/grilla";
import { HUESOS } from "../gente/cosas";
import { torno, unidad, type P3 } from "../gente/malla";
import { crearCosa, type Cosa } from "../gente/utileria";
import { hash } from "../ids";
import type { Grada } from "./tribuna";

/** El orden en que se dibuja: primero el mundo, después la luz de atrás y al final quienes festejan. */
export const ATRAS = 20, ADELANTE = 21;

/** Cuánto mide el premio como mucho, de alto y de ancho: uno angosto se agranda hasta llenar su alto. */
export const LADO_DEL_PREMIO = 34;

/**
 * El premio, en vinilo: el mismo dibujo de siempre con volumen, más gordo en el medio que en los bordes, y con cada cuadrito
 * redondeado. El cero está abajo, en el medio, por donde se lo levanta.
 */
export function crearPremio(cual: Dibujo): Cosa {
  const filas = renglones(cual), en = (x: number, y: number): string => filas[y]?.[x] ?? ".", hay = [...Array(LADO * LADO).keys()].filter((i) => en(i % LADO, (i / LADO) | 0) !== ".");
  const xs = hay.map((i) => i % LADO), ys = hay.map((i) => (i / LADO) | 0), x0 = Math.min(...xs), x1 = Math.max(...xs) + 1, y0 = Math.min(...ys), y1 = Math.max(...ys) + 1, lado = LADO_DEL_PREMIO / Math.max(x1 - x0, y1 - y0);
  const letras = [...new Set(filas.join(""))].filter((l) => l !== "."), colores = letras.map((l) => parseInt(PALETA[(l === "e" ? "k" : l) as keyof typeof PALETA].slice(1), 16));
  /** Cuántos cuadritos hay hasta el borde más cercano, hasta cuatro. */
  const adentro = (x: number, y: number): number => {
    for (let r = 1; r <= 4; r++) for (let i = -r; i <= r; i++) for (const [a, b] of [[i, -r], [i, r], [-r, i], [r, i]] as const) if (en(x + a, y + b) === ".") return r - 1;
    return 4;
  };
  /** Medio grosor de un cuadrito. Los ojos y la boca van apenas hundidos. Afuera, nada. */
  const grueso = (x: number, y: number): number => (en(x, y) === "." ? 0 : 0.95 + 0.42 * Math.sqrt(adentro(x, y)) - (adentro(x, y) && /[ke]/.test(en(x, y)) ? 0.14 : 0));
  const BISEL = 0.15;
  const cosa = crearCosa(colores, (t) => {
    const cx = (x0 + x1) / 2;
    for (const i of hay) {
      const x = i % LADO, y = (i / LADO) | 0, g = grueso(x, y);
      t.tinta = letras.indexOf(en(x, y));
      for (const cara of [1, -1] as const) {
        // `a` y `b` van de 0 a 1 adentro del cuadrito, y `n` es hacia dónde mira ese punto.
        const punto = (a: number, b: number, z: number, n: P3): number => t.vertice([(x + a - cx) * lado, (y1 - y - b) * lado, cara * z * lado], unidad([n[0], n[1], cara * n[2]]));
        const cuadro = (p: number, q: number, r: number, s: number): void => (cara > 0 ? t.cuadro(p, q, r, s) : t.cuadro(s, r, q, p));
        // La tapa, un poco inflada, y alrededor un bisel que cae hasta la altura del vecino.
        const m = BISEL, M = 1 - BISEL, esquinas = [[m, M], [M, M], [M, m], [m, m]] as const, fuera = [[0, 1], [1, 1], [1, 0], [0, 0]] as const;
        const [p, q, r, s] = esquinas.map(([a, b]) => punto(a, b, g, [(a - 0.5) * 0.5, (0.5 - b) * 0.5, 1])) as [number, number, number, number];
        cuadro(p, q, r, s);
        ([[0, 1, 0, 1], [1, 2, 1, 0], [2, 3, 0, -1], [3, 0, -1, 0]] as const).forEach(([d, h, nx, ny]) => {
          const vecino = grueso(x + nx, y + ny), baja = g - BISEL, n: P3 = [nx * 0.8, -ny * 0.8, 0.75], [da, db] = esquinas[d]!, [ha, hb] = esquinas[h]!, [fa, fb] = fuera[d]!, [ga, gb] = fuera[h]!;
          cuadro(punto(fa, fb, baja, n), punto(ga, gb, baja, n), punto(ha, hb, g, [nx * 0.4, -ny * 0.4, 1]), punto(da, db, g, [nx * 0.4, -ny * 0.4, 1]));
          // El costado, hasta donde empieza el vecino.
          const hasta = vecino ? vecino - BISEL : 0;
          if (hasta < baja) cuadro(punto(fa, fb, hasta, [nx, -ny, 0]), punto(ga, gb, hasta, [nx, -ny, 0]), punto(ga, gb, baja, [nx, -ny, 0.3]), punto(fa, fb, baja, [nx, -ny, 0.3]));
        });
      }
    }
  });
  // Brilla por su cuenta: es lo primero que se tiene que entender, también en un patio de noche.
  const { datos } = (cosa.malla.material as Material).userData as { datos: Float32Array };
  for (let k = 0; k < colores.length * 4; k++) if (k % 4 < 3) datos[HUESOS * 12 + k]! *= 1.7;
  return cosa;
}

/**
 * Por dónde se agarra un premio con las dos manos: a qué altura, cuánto mide ahí a cada lado, y cuánto está corrido su medio. Se elige
 * la altura donde los dos lados son más parejos: así cada mano toca el suyo.
 */
export function agarreDe({ malla }: Cosa): { readonly baja: number; readonly medio: number; readonly centro: number } {
  const p = malla.geometry.getAttribute("position"), hasta = new Map<number, [de: number, a: number]>();
  for (let i = 0; i < p.count; i++) {
    const y = Math.floor(p.getY(i)), [de, a] = hasta.get(y) ?? [0, 0];
    hasta.set(y, [Math.min(de, p.getX(i)), Math.max(a, p.getX(i))]);
  }
  let mejor = { baja: 5, medio: 8, centro: 0 }, vale = Infinity;
  for (let baja = 3; baja <= 8; baja++) {
    // La mano toca un trecho: lo que mide en promedio.
    const tramo = [-1, 0, 1, 2].map((d): [de: number, a: number] => hasta.get(baja + d) ?? [0, 0]), de = tramo.reduce((s, x) => s + x[0], 0) / 4, a = tramo.reduce((s, x) => s + x[1], 0) / 4, medio = (a - de) / 2, centro = (a + de) / 2;
    if (medio > 2 && Math.abs(centro) + baja * 0.1 < vale) {
      mejor = { baja, medio, centro };
      vale = Math.abs(centro) + baja * 0.1;
    }
  }
  return mejor;
}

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

/** Los focos del canto de una tarima, que corren alrededor. */
export function crearFocos(): { readonly malla: InstancedMesh; poner(tarimas: readonly { x: number; y: number; z: number; radio: number }[]): void; pintar(tau: number, fuerza: number): void; dispose(): void } {
  const CADA = 22, TOPE = 8 * CADA, geo = new SphereGeometry(1.35, 8, 6), mat = new MeshBasicMaterial({ color: 0xffffff }), malla = new InstancedMesh(geo, mat, TOPE), d = new Object3D(), c = new Color();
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
export function crearHaces(cuantos: number): { readonly grupo: Group | Object3D; pintar(tau: number, fuerza: number): void; dispose(): void } {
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
      // El ancho se recupera de la altura: así los bordes quedan suaves y no se nota que son dos triángulos.
      fragmentShader: "varying vec2 vUv;\nuniform vec3 uColor;\nuniform float uFuerza;\nvoid main() {\n  float y = vUv.y, borde = 1. - abs( vUv.x * 2. - 1. );\n  float luz = smoothstep( 0., .9, borde ) * pow( 1. - y, 1.6 ) * smoothstep( 0., .03, y );\n  gl_FragColor = vec4( uColor * luz * uFuerza, 1. );\n  #include <colorspace_fragment>\n}",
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
    pintar(tau, fuerza) {
      haces.forEach(({ m, material, k }, i) => {
        m.rotation.z = -k * 0.55 + 0.42 * Math.sin(tau * (0.5 + 0.11 * i) + i * 1.9);
        material.uniforms.uFuerza!.value = fuerza * (0.42 + 0.14 * Math.sin(tau * 1.3 + i * 2.4));
      });
    },
    dispose() {
      for (const x of sueltan) x.dispose();
    },
  };
}

const PAPELES = [0xffd24d, 0xfff6e9, 0xff5cb3, 0x22cdbb, 0x9b7bff, 0xff8b3d].map((c) => new Color(c));
/** El papel picado: cada tira cae una vez, se queda en el piso, y mucho después vuelve a salir de arriba. */
export function crearPapeles(cuantos: number): { readonly malla: InstancedMesh; pintar(tau: number, ancho: number): void; dispose(): void } {
  const geo = new PlaneGeometry(3.4, 2.3), mat = new MeshLambertMaterial({ side: DoubleSide }), malla = new InstancedMesh(geo, mat, cuantos), d = new Object3D(), CICLO = 26, CAE = 3.4, ALTO = 230;
  malla.frustumCulled = false;
  for (let i = 0; i < cuantos; i++) malla.setColorAt(i, PAPELES[i % PAPELES.length] as Color);
  return {
    malla,
    pintar(tau, ancho) {
      for (let i = 0; i < cuantos; i++) {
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
    depthWrite: false, blending: AdditiveBlending, uniforms: { uHora: { value: 0 }, uFuerza: { value: 0 } },
    vertexShader: `varying vec2 vP;
void main() {
  vP = position.xy;
  vec4 c = modelViewMatrix * vec4( 0., 0., 0., 1. );
  gl_Position = projectionMatrix * ( c + vec4( position.xy * ${radio.toFixed(1)} * length( modelMatrix[ 0 ].xyz ), 0., 0. ) );
}`,
    fragmentShader: `varying vec2 vP;
uniform float uHora, uFuerza;
void main() {
  float r = length( vP ), a = atan( vP.y, vP.x );
  float rayos = .5 + .5 * sin( a * 12. + uHora * .32 ) * sin( a * 7. - uHora * .23 + 1. );
  float borde = max( 0., 1. - r ), luz = exp( - r * 3.4 ) * .85 * borde + borde * borde * ( .06 + .4 * rayos );
  gl_FragColor = vec4( vec3( 1., .68, .24 ) * luz * uFuerza, 1. );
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
  for (let i = 0; i < tope * 2; i++) malla.setColorAt(i, c.setHex(i % 2 ? (FESTIVO[(i >> 1) % 4] as number) : 0x43335f));
  return {
    malla,
    poner(gradas) {
      malla.count = Math.min(tope, gradas.length) * 2;
      gradas.slice(0, tope).forEach(({ x, ancho, y, z, fondo, grosor }, i) => {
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
