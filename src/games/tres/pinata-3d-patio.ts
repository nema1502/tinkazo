import {
  AdditiveBlending, BufferGeometry, Color, DoubleSide, Float32BufferAttribute, Group, IcosahedronGeometry, InstancedMesh, Mesh, MeshBasicMaterial,
  Object3D, PlaneGeometry, Points, PointsMaterial, RepeatWrapping, type Material,
} from "three";
import { hash } from "./ids";
import { COLORES_FOCOS, TORTA, moldeDeLaCasa, moldeDeLaTorta, moldeDelPiso, pintarLadrillos } from "./pinata-3d-casa";
import { estrellas, lucesDeLejos, moldeDeLejos, moldeDelCielo, moldeDeNubes, moldeDeTorre } from "./pinata-3d-lejos";
import { HORAS, conAire, rgb, type Relojes } from "./pinata-3d-molde";
import { pintarBrillo, pintarNube, pintarPicado } from "./pinata-3d-papel";
import { coloresPicos, textura, type Ctx } from "./pinata-3d-piezas";
import type { EntradaPinata } from "./pinata-3d-tipos";

/**
 * El patio de la fiesta: el cielo de la tarde, los cerros y los techos de Sucre, la casa de arcos blancos, la mesa con la torta y,
 * arriba, las tiras de papel picado y los focos de colores. Las piezas se arman en `pinata-3d-casa.ts` y `pinata-3d-lejos.ts` con la
 * luz ya puesta. Acá se las dibuja, se cuelga lo que depende de la pantalla y se mueve el aire.
 *
 * Todo va en un grupo que mide un píxel de un diseño de 720 de alto por unidad: al cambiar la pantalla cambia la escala y no se
 * rearma nada.
 */

const TIRAS = 3;
const BANDERINES = 44;
const CABLES = 2;
const FOQUITOS = 26;
const ANCHO = 2480;
/** De la primera a la última tira, hacia atrás. La más cercana ya queda detrás de la piñata, se meza como se meza. */
const Z_TIRA = [-150, -300, -480] as const;
const Z_CABLE = [-225, -430] as const;
/** Cuánto mide en el mundo de three.js un punto de `d` unidades de diámetro: la placa no cuenta la lente. */
const tamPunto = (d: number): number => d / 30 / Math.tan((18 * Math.PI) / 180);

export interface Patio {
  /** Cuelga lo que depende de la pantalla y pone la luz del momento: 1 es la de siempre, y apenas menos mientras bailan las estrellas. */
  actualizar(e: EntradaPinata, luz: number): void;
  /** El grupo del patio, en sus unidades, para sumarle la gente. */
  readonly grupo: Group;
}

export function crearPatio(c: Ctx, r: Relojes): Patio {
  const { B, tema, escenario } = c, noche = tema === "oscuro", h = HORAS[tema];
  const grupo = new Group();
  escenario.add(grupo);
  /** Lo que se apaga cuando la luz baja, con su color de siempre. */
  const conLuz: { m: MeshBasicMaterial | PointsMaterial; c: Color; minimo: number }[] = [];
  const luzDe = <M extends MeshBasicMaterial | PointsMaterial>(m: M, minimo = 0): M => {
    B.add(m as Material);
    conLuz.push({ m, c: m.color.clone(), minimo });
    return m;
  };
  const poner = (g: BufferGeometry, m: Material, orden: number, padre: Group = grupo): Mesh => {
    const x = new Mesh(B.add(g), m);
    x.renderOrder = orden;
    x.frustumCulled = false;
    padre.add(x);
    return x;
  };

  /* ------------------------------------------------------------------ el cielo y lo que queda lejos */
  // Todo lo de lejos gira junto alrededor de quien mira: en una pantalla parada, el sol queda justo detrás de la piñata.
  const lejos = new Group(), fondo = new Group();
  lejos.position.z = 950;
  fondo.position.z = -950;
  lejos.add(fondo);
  grupo.add(lejos);
  poner(moldeDelCielo(tema).geometria(), luzDe(new MeshBasicMaterial({ vertexColors: true, fog: false, depthWrite: false }), 0.5), -9, fondo);
  const nube = textura(c, 512, 128, (cx) => pintarNube(cx, 512, 128, h.nube, h.nubeLuz));
  if (nube) {
    const g = moldeDeNubes(), uv: number[] = [];
    for (let i = 0; i < g.triangulos / 2; i++) uv.push(0, 0, 1, 0, 1, 1, 0, 0, 1, 1, 0, 1);
    const geo = g.geometria();
    geo.setAttribute("uv", new Float32BufferAttribute(uv, 2));
    poner(geo, luzDe(new MeshBasicMaterial({ map: nube, transparent: true, depthWrite: false, fog: false, opacity: 0.8 }), 0.5), -8, fondo);
  }
  const brillo = textura(c, 128, 128, pintarBrillo);
  const puntos = (pos: number[], color: number, tam: number, padre: Group, orden: number, minimo = 0.3): Points<BufferGeometry, PointsMaterial> => {
    const g = B.add(new BufferGeometry());
    g.setAttribute("position", new Float32BufferAttribute(pos, 3));
    const p = new Points(g, luzDe(new PointsMaterial({ color, size: tam, sizeAttenuation: false, map: brillo, transparent: true, depthWrite: false, blending: AdditiveBlending, fog: false }), minimo));
    p.renderOrder = orden;
    p.frustumCulled = false;
    padre.add(p);
    return p;
  };
  if (noche) puntos(estrellas(), 0xfff2dc, 5, fondo, -8);
  const matFijo = luzDe(new MeshBasicMaterial({ vertexColors: true, side: DoubleSide, fog: false }));
  poner(moldeDeLejos(tema).geometria(), matFijo, -6, fondo);
  if (noche) puntos(lucesDeLejos(), 0xffc06a, 6, fondo, 2);
  const torre = poner(moldeDeTorre(tema).geometria(), matFijo, -4);

  /* ------------------------------------------------------------------ el piso y la casa */
  const ladrillos = textura(c, 512, 512, pintarLadrillos);
  if (ladrillos) {
    ladrillos.wrapS = ladrillos.wrapT = RepeatWrapping;
    ladrillos.anisotropy = Math.min(8, c.motor.renderer.capabilities.getMaxAnisotropy());
  }
  const { molde, uv } = moldeDelPiso(tema), geoPiso = molde.geometria();
  geoPiso.setAttribute("uv", new Float32BufferAttribute(uv, 2));
  // El piso va después de lo de lejos, que sigue por debajo de él, y antes que todo lo demás. No escribe profundidad: el chico, que pisa los ladrillos más acá de su línea, no queda
  // hundido en ellos.
  poner(geoPiso, luzDe(new MeshBasicMaterial({ vertexColors: true, map: ladrillos, fog: false, depthWrite: false })), -3);
  const matAire = luzDe(conAire(new MeshBasicMaterial({ vertexColors: true, side: DoubleSide, fog: false }), r));
  poner(moldeDeLaCasa(tema).geometria(), matAire, 0);
  const torta = poner(moldeDeLaTorta(tema).geometria(), matAire, 0);

  /* ------------------------------------------------------------------ el papel picado */
  const picado = textura(c, 512, 160, (cx) => pintarPicado(cx, 512, 160));
  const geoBandera = B.add(new PlaneGeometry(1, 1, 1, 4));
  geoBandera.translate(0, -0.5, 0);
  const matPicado = luzDe(new MeshBasicMaterial({ map: picado, alphaTest: 0.5, side: DoubleSide, fog: false }));
  matPicado.onBeforeCompile = (s) => {
    s.uniforms.uT = r.t;
    // Cada papel usa uno de los cuatro dibujos, y se mece de abajo: el hilo lo sujeta de arriba.
    s.vertexShader = `uniform float uT;\n${s.vertexShader
      .replace("#include <uv_vertex>", `#include <uv_vertex>
#ifdef USE_MAP
  vMapUv = vec2((vMapUv.x + mod(float(gl_InstanceID), 4.0)) * 0.25, vMapUv.y);
#endif`)
      .replace("#include <begin_vertex>", `#include <begin_vertex>
  {
    float cae = -position.y, fase = float(gl_InstanceID) * 1.7;
    float viento = sin(uT * 0.8 + instanceMatrix[3].x * 0.006) * 0.5 + 0.5;
    transformed.z += cae * cae * (0.1 + 0.34 * viento) * sin(uT * 2.1 + fase) + cae * 0.3 * viento;
    transformed.x += cae * 0.07 * sin(uT * 1.5 + fase * 0.7 + cae * 2.0);
  }`)}`;
  };
  matPicado.customProgramCacheKey = () => "pinata-picado";
  const banderas = new InstancedMesh(geoBandera, matPicado, BANDERINES * TIRAS);
  const picos = coloresPicos(tema), col = new Color(), blanco = new Color(0xffffff);
  for (let f = 0; f < TIRAS; f++) for (let i = 0; i < BANDERINES; i++) {
    banderas.setColorAt(f * BANDERINES + i, col.setHex(picos[(i + f * 2) % 7] as number).multiplyScalar((noche ? 0.62 : 0.76) * (0.92 + 0.16 * hash(i, f + 300))));
  }
  banderas.userData.figura = "guirnalda";
  banderas.renderOrder = 1;

  /* ------------------------------------------------------------------ los focos de colores */
  const focoSimple = B.add(new IcosahedronGeometry(1)), focos = new InstancedMesh(B.add(new IcosahedronGeometry(1, 2)), luzDe(new MeshBasicMaterial({ fog: false }), 0.6), CABLES * FOQUITOS);
  for (let i = 0; i < CABLES * FOQUITOS; i++) focos.setColorAt(i, col.setHex(COLORES_FOCOS[i % 5]!).lerp(blanco, noche ? 0.45 : 0.2));
  for (const x of [banderas, focos]) {
    x.frustumCulled = false;
    B.add({ dispose: () => x.dispose() });
    if (x.instanceColor) x.instanceColor.needsUpdate = true;
    grupo.add(x);
  }
  // El resplandor de cada foco. De día están prendidos, pero apenas se nota.
  const posBrillo = new Float32BufferAttribute(new Float32Array(CABLES * FOQUITOS * 3), 3), geoBrillo = B.add(new BufferGeometry());
  geoBrillo.setAttribute("position", posBrillo);
  geoBrillo.setAttribute("color", new Float32BufferAttribute(Array.from({ length: CABLES * FOQUITOS }, (_, i) => rgb(COLORES_FOCOS[i % 5]!)).flat(), 3));
  const resplandor = new Points(geoBrillo, luzDe(new PointsMaterial({
    size: tamPunto(noche ? 118 : 60), vertexColors: true, map: brillo, transparent: true, opacity: noche ? 0.8 : 0.25, depthWrite: false, blending: AdditiveBlending, fog: false,
  }), 0.5));
  resplandor.frustumCulled = false;
  resplandor.renderOrder = 3;
  grupo.add(resplandor);

  // Los hilos del papel y los cables de los focos: una cinta finita cada uno.
  const TRAMOS = 96, posHilos = new Float32BufferAttribute(new Float32Array((TIRAS + CABLES) * TRAMOS * 18), 3), geoHilos = B.add(new BufferGeometry());
  geoHilos.setAttribute("position", posHilos);
  const hilos = new Mesh(geoHilos, luzDe(new MeshBasicMaterial({ color: noche ? 0x2a1c38 : 0x6b5648, side: DoubleSide, fog: false })));
  hilos.frustumCulled = false;
  hilos.userData.figura = "guirnalda";
  grupo.add(hilos);

  /* ------------------------------------------------------------------ el aire */
  // Lucecitas que flotan despacio, y mixtura que sigue cayendo.
  const N_AIRE = 46, posAire: number[] = [], faseAire: number[] = [];
  for (let i = 0; i < N_AIRE; i++) {
    posAire.push(-760 + 1520 * hash(i, 401), 40 + 330 * hash(i, 402), -420 + 620 * hash(i, 403));
    faseAire.push(8 + 18 * hash(i, 404), 6.2832 * hash(i, 405));
  }
  const motas = puntos(posAire, noche ? 0xffc27a : 0xffe9bd, 9, grupo, 4, 0.5);
  motas.geometry.setAttribute("aire", new Float32BufferAttribute(faseAire, 2));
  conAire(motas.material, r);
  motas.material.opacity = noche ? 0.55 : 0.4;

  const N_MIX = 70, matMix = luzDe(new MeshBasicMaterial({ side: DoubleSide, fog: false }));
  matMix.onBeforeCompile = (s) => {
    s.uniforms.uT = r.t;
    s.vertexShader = `uniform float uT;\n${s.vertexShader.replace("#include <begin_vertex>", `#include <begin_vertex>
  {
    float i = float(gl_InstanceID), f = fract(sin(i * 12.9898) * 43758.5453), g = uT * (1.6 + f * 1.4) + i;
    float y = 470.0 - mod(uT * (26.0 + 22.0 * f) + i * 71.0, 470.0);
    transformed = vec3(position.x, position.y * cos(g), position.y * sin(g));
    transformed.xy = mat2(cos(i), sin(i), -sin(i), cos(i)) * transformed.xy;
    transformed += vec3(sin(uT * 0.7 + i) * 16.0, y, cos(uT * 0.5 + i) * 10.0);
  }`)}`;
  };
  matMix.customProgramCacheKey = () => "pinata-mixtura";
  const mixtura = new InstancedMesh(B.add(new PlaneGeometry(5.4, 5.4)), matMix, N_MIX);
  const d = new Object3D();
  for (let i = 0; i < N_MIX; i++) {
    d.position.set(-700 + 1400 * hash(i, 411), 0, -400 + 470 * hash(i, 412));
    d.updateMatrix();
    mixtura.setMatrixAt(i, d.matrix);
    mixtura.setColorAt(i, col.setHex(COLORES_FOCOS[i % 5]!));
  }
  mixtura.frustumCulled = false;
  mixtura.renderOrder = 2;
  B.add({ dispose: () => mixtura.dispose() });
  grupo.add(mixtura);

  let clave = "", luzAntes = NaN;
  /** Cuánto cuelga un hilo en `x`: tramos de `largo`, corridos para que ningún nudo caiga sobre la piñata. */
  const caida = (x: number, largo: number, corre: number, panza: number): number => {
    const u = ((((x + corre) / largo) % 1) + 1) % 1;
    return 4 * panza * u * (1 - u);
  };

  const colgar = (e: EntradaPinata): void => {
    const m = e.mundo, k = m.k, parada = e.w < e.h;
    grupo.scale.setScalar(k);
    grupo.position.set(e.w / 2, 0, 0);
    lejos.rotation.y = parada ? 0.2 : 0;
    torre.position.x = parada ? 262 : 905;
    torta.position.x = parada ? TORTA.angosta : TORTA.ancha;
    // Arriba de la piñata, como siempre.
    const arriba = (m.piso - Math.max(m.top + 8 * k, m.restY - 1.75 * m.R - 150 * k)) / k;
    const altura = (tira: number, x: number): number => arriba - 6 * tira - caida(x, 640, 150 + 210 * tira, 44 + 8 * tira);
    const cable = (n: number, x: number): number => arriba - 34 - 14 * n - caida(x, 820, 300 + 390 * n, 58);
    const paso = ANCHO / BANDERINES;
    for (let f = 0; f < TIRAS; f++) for (let i = 0; i < BANDERINES; i++) {
      const x = -ANCHO / 2 + (i + 0.5) * paso;
      d.position.set(x, altura(f, x), Z_TIRA[f]!);
      d.rotation.set(0, 0, Math.atan2(altura(f, x + 8) - altura(f, x - 8), 16));
      d.scale.set(paso * 0.93, 62, 62);
      d.updateMatrix();
      banderas.setMatrixAt(f * BANDERINES + i, d.matrix);
    }
    banderas.instanceMatrix.needsUpdate = true;
    d.rotation.set(0, 0, 0);
    for (let n = 0; n < CABLES; n++) for (let i = 0; i < FOQUITOS; i++) {
      const x = -ANCHO / 2 + ((i + 0.5) / FOQUITOS) * ANCHO, j = n * FOQUITOS + i, y = cable(n, x) - 9;
      d.position.set(x, y, Z_CABLE[n]!);
      d.scale.set(6.4, 8, 6.4);
      d.updateMatrix();
      focos.setMatrixAt(j, d.matrix);
      posBrillo.setXYZ(j, x, y, Z_CABLE[n]! + 6);
    }
    focos.instanceMatrix.needsUpdate = posBrillo.needsUpdate = true;
    let v = 0;
    for (let n = 0; n < TIRAS + CABLES; n++) {
      const y = (x: number): number => (n < TIRAS ? altura(n, x) : cable(n - TIRAS, x));
      const z = n < TIRAS ? Z_TIRA[n]! : Z_CABLE[n - TIRAS]!, g = n < TIRAS ? 1.1 : 1.6;
      for (let i = 0; i < TRAMOS; i++) {
        const a = -ANCHO / 2 + (i / TRAMOS) * ANCHO, b = -ANCHO / 2 + ((i + 1) / TRAMOS) * ANCHO, ya = y(a), yb = y(b);
        for (const [px, py] of [[a, ya - g], [b, yb - g], [b, yb + g], [a, ya - g], [b, yb + g], [a, ya + g]] as const) posHilos.setXYZ(v++, px, py, z);
      }
    }
    posHilos.needsUpdate = true;
  };

  return {
    grupo,
    actualizar(e, luz) {
      const m = e.mundo, nueva = `${e.w}|${e.h}|${m.k}|${m.R}|${m.top}|${m.restY}|${m.piso}`;
      if (nueva !== clave) {
        clave = nueva;
        colgar(e);
      }
      // En la calidad mínima un foco mide pocos puntos: con menos caras se ve igual.
      if (c.motor.ajustes.nivel === "minima") focos.geometry = focoSimple;
      if (luz !== luzAntes) {
        luzAntes = luz;
        for (const x of conLuz) x.m.color.copy(x.c).multiplyScalar(x.minimo + (1 - x.minimo) * luz);
      }
      const cuanto = c.motor.ajustes.particulas;
      mixtura.count = Math.round(N_MIX * Math.min(1, 0.25 + cuanto));
      motas.geometry.setDrawRange(0, Math.round(N_AIRE * Math.min(1, 0.2 + cuanto)));
    },
  };
}
