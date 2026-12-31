/**
 * El vinilo: el material de los muñecos. Es el de siempre del juego (`MeshLambertMaterial`, así que toma su luz, su sombra y su
 * niebla) con tres cosas más, que no usan texturas ni un entorno: el reflejo de una ventana de estudio, el filo de luz del borde y
 * la luz que atraviesa un poco el plástico donde empieza la sombra.
 *
 * Los huesos y los colores de cada persona viajan en una textura, una fila por persona. Por eso doscientas se dibujan de una vez.
 */
import { AdditiveBlending, BufferAttribute, DataTexture, FloatType, Mesh, MeshDepthMaterial, MeshLambertMaterial, PlaneGeometry, RGBADepthPacking, RGBAFormat, ShaderChunk, ShaderMaterial, type BufferGeometry, type WebGLProgramParametersWithUniforms, type WebGLRenderer } from "three";
import { HUESOS, TINTAS } from "./cosas";

/** Lo que ocupa una persona en la textura, en casillas de cuatro números: tres por hueso, una por color y dos de luz. */
export const FILA = HUESOS * 3 + TINTAS + 2;
/** Dónde está su luz: el punto y su fuerza, y en la casilla que sigue, cuánta penumbra tiene qué tan rápido se apaga la luz y cuánto lo atraviesa. */
export const LUZ = FILA - 2;
/** El color de la luz de una vela. */
export const BRASA = [1, 0.5, 0.19] as const;
/** Cuánto queda de la luz del lugar en plena penumbra. */
export const PENUMBRA = 0.36;

const HUESOS_GLSL = /* glsl */ `
attribute vec4 norma;
attribute vec4 hueso;
attribute float quien;
uniform highp sampler2D uGente;
varying vec4 vTinte;
varying float vLuz;
varying vec2 vBrasa;
vec4 suyo( int x ) {
  return texelFetch( uGente, ivec2( x, int( quien + .5 ) ), 0 );
}
mat4 unHueso( float h ) {
  int x = int( h + .5 ) * 3;
  return transpose( mat4( suyo( x ), suyo( x + 1 ), suyo( x + 2 ), vec4( 0., 0., 0., 1. ) ) );
}
mat4 losHuesos() {
  float k = hueso.z / 255.;
  mat4 m = unHueso( hueso.x );
  return k > 0. ? m * ( 1. - k ) + unHueso( hueso.y ) * k : m;
}
#include <common>`;

/**
 * El brillo. La ventana es un cuadro de luz arriba a la izquierda de quien mira, siempre en el mismo lugar. El dorado de quien ganó (`oro`)
 * refleja un cielo de atardecer, con su raya oscura en el horizonte, y se enciende en los bordes.
 */
const VINILO_GLSL = /* glsl */ `
outgoingLight = outgoingLight * vBrasa.y + diffuseColor.rgb * vec3( ${BRASA.join(", ")} ) * vBrasa.x;
{
  float mira = saturate( dot( normal, geometryViewDir ) );
  vec3 rebota = reflect( - geometryViewDir, normal ), cielo = ambientLightColor, sol = vec3( 0. );
  float punta = 0.;
  #if NUM_HEMI_LIGHTS > 0
    cielo += hemisphereLights[ 0 ].skyColor;
  #endif
  #if NUM_DIR_LIGHTS > 0
    vec3 haciaElSol = directionalLights[ 0 ].direction;
    float da = dot( normal, haciaElSol );
    sol = directionalLights[ 0 ].color;
    punta = pow( saturate( dot( normal, normalize( haciaElSol + geometryViewDir ) ) ), 40. );
    outgoingLight += diffuseColor.rgb * sol * vec3( .16, .06, .045 ) * ( 1. - smoothstep( 0., .75, abs( da ) ) );
  #endif
  float ventana = smoothstep( .36, .25, abs( dot( rebota, vec3( .778, 0., .628 ) ) ) ) * smoothstep( .46, .35, abs( dot( rebota, vec3( .39, .785, -.482 ) ) ) ) * step( 0., dot( rebota, vec3( -.495, .614, .614 ) ) );
  float filo = pow( 1. - mira, 3. ), arriba = normal.y * .5 + .5;
  vec3 brillo = ( cielo + sol ) * RECIPROCAL_PI * vBrasa.y;
  float oro = vTinte.a;
  vec3 metal = diffuseColor.rgb * mix( vec3( .6, .36, .1 ), vec3( 1.7, 1.5, .95 ), smoothstep( -.35, .8, rebota.y ) ) * ( .68 + .32 * smoothstep( .02, .26, abs( rebota.y - .1 ) ) );
  outgoingLight = mix( outgoingLight, outgoingLight * .5 + metal * brillo * .72, oro );
  outgoingLight += oro * vec3( 1., .6, .1 ) * ( .02 + .42 * pow( 1. - mira, 2.4 ) );
  outgoingLight += brillo * vLuz * ( ventana * ( .3 + .25 * oro ) + filo * ( .1 + .26 * arriba ) + punta * ( .12 + .35 * oro ) );
}
#include <opaque_fragment>`;

/** La luz de su vela, que le llega desde un punto y se apaga con la distancia, y la penumbra. */
const LUZ_GLSL = /* glsl */ `vLuz = norma.w;
  vec4 brasa = suyo( ${LUZ} ), noche = suyo( ${LUZ + 1} );
  vec3 haciaLaBrasa = brasa.xyz - transformed;
  float lejos = max( .001, length( haciaLaBrasa ) );
  vBrasa = vec2( brasa.w * max( 0., dot( normalize( objectNormal ), haciaLaBrasa / lejos ) * ( 1. - noche.z ) + noche.z ) / ( 1. + lejos * lejos * noche.y ), 1. - ${(1 - PENUMBRA).toFixed(2)} * noche.x );
#ifdef USE_INSTANCING_COLOR
  vBrasa.x *= instanceColor.r;
#endif`;

/** La sombra que se hace a sí mismo es más suave que la del piso: la cara nunca queda a oscuras debajo de un gorro. */
const LUCES = ShaderChunk.lights_fragment_begin.replace(/directLight\.color \*= \( directLight\.visible && receiveShadow \) \? (getShadow\( directionalShadowMap[^;]*?\)) : 1\.0;/, "directLight.color *= ( directLight.visible && receiveShadow ) ? mix( .42, 1., $1 ) : 1.0;");

export interface Vinilo {
  readonly datos: Float32Array;
  readonly textura: DataTexture;
  readonly material: MeshLambertMaterial;
  /** Con el que da sombra. */
  readonly sombra: MeshDepthMaterial;
  /** Si esta placa pudo con él: que haya lugar para la textura y que el sombreador se haya armado. */
  anda(renderer: WebGLRenderer): boolean;
}

export function crearVinilo(personas: number): Vinilo {
  const datos = new Float32Array(FILA * 4 * personas), textura = new DataTexture(datos, FILA, personas, RGBAFormat, FloatType);
  textura.needsUpdate = true;
  const conHuesos = (s: WebGLProgramParametersWithUniforms): void => {
    s.uniforms.uGente = { value: textura };
    s.vertexShader = s.vertexShader.replace("#include <common>", HUESOS_GLSL).replace("#include <begin_vertex>", `vec3 transformed = ( losHuesos() * vec4( position, 1. ) ).xyz;
vTinte = suyo( ${HUESOS * 3} + int( hueso.w + .5 ) );
vLuz = norma.w;`);
  };
  const material = new MeshLambertMaterial(), sombra = new MeshDepthMaterial({ depthPacking: RGBADepthPacking });
  material.userData.datos = datos;
  sombra.onBeforeCompile = conHuesos;
  material.onBeforeCompile = (s) => {
    conHuesos(s);
    s.vertexShader = s.vertexShader.replace("#include <beginnormal_vertex>", "mat4 suHueso = losHuesos();\nvec3 objectNormal = mat3( suHueso ) * norma.xyz;").replace("( losHuesos() * vec4( position, 1. ) )", "( suHueso * vec4( position, 1. ) )").replace("vLuz = norma.w;", LUZ_GLSL);
    s.fragmentShader = s.fragmentShader.replace("#include <common>", "varying vec4 vTinte;\nvarying float vLuz;\nvarying vec2 vBrasa;\n#include <common>")
      .replace("#include <color_fragment>", "diffuseColor.rgb = vTinte.rgb;")
      .replace("#include <lights_fragment_begin>", LUCES)
      .replace("#include <aomap_fragment>", "reflectedLight.indirectDiffuse *= vLuz;\nreflectedLight.directDiffuse *= .5 + .5 * vLuz;")
      .replace("#include <opaque_fragment>", VINILO_GLSL);
  };
  material.customProgramCacheKey = () => "vinilo";
  sombra.customProgramCacheKey = () => "vinilo sombra";
  const anda = ({ capabilities: c, info }: WebGLRenderer): boolean => c.maxVertexTextures > 0 && c.maxTextureSize >= Math.max(FILA, personas)
    && !(info.programs as unknown as { cacheKey: string; diagnostics?: { runnable: boolean } }[] | null)?.some((p) => p.cacheKey.includes("vinilo") && p.diagnostics?.runnable === false);
  return { datos, textura, material, sombra, anda };
}

/** Unos puntos seguidos de la geometría, todos de la misma persona: el primero, y el que sigue al último. */
export type Tramo = readonly [desde: number, hasta: number];

/**
 * La malla de unos muñecos, o de una cosa, con su vinilo. Si la placa no puede con él, desde el cuadro siguiente los huesos se mueven
 * sin ella (`mover`, que se llama en cada cuadro): es más lento y brilla menos, pero nadie desaparece. `tramos` dice qué puntos cambiaron, de
 * dónde a dónde, y con `todos`, cuáles se dibujan: se mueven y se suben a la placa solo esos. Sin decirlo, van todos.
 */
export function vestir(geo: BufferGeometry, v: Vinilo, tramos: (todos: boolean) => readonly Tramo[] = () => [[0, geo.attributes.quien!.count]]): { readonly malla: Mesh<BufferGeometry>; readonly mover: () => void } {
  const malla = new Mesh(geo, v.material), a = geo.attributes, d = v.datos;
  let mover = (): void => undefined;
  malla.customDepthMaterial = v.sombra;
  // Los huesos los mueve la placa: la caja de la geometría no dice dónde está cada uno.
  malla.frustumCulled = false;
  malla.onAfterRender = (renderer) => {
    if (renderer.getContext().isContextLost()) return;
    malla.onAfterRender = () => undefined;
    if (v.anda(renderer)) return;
    let reposo: ArrayLike<number>, norma: ArrayLike<number>, hueso: ArrayLike<number>, iguales: Uint32Array, quien: ArrayLike<number> | undefined, salida: BufferAttribute[];
    /** Los dos huesos de un punto, ya mezclados. Los puntos que siguen suelen llevar los mismos, y el mismo color: no se mezclan otra vez. */
    const m = new Float64Array(12);
    mover = () => {
      // La primera vez, y con una versión más de alguien (`acercar`), los puntos son otros.
      const nuevos = a.quien!.array !== quien;
      if (nuevos) {
        [reposo, norma, hueso, quien] = ["position", "norma", "hueso", "quien"].map((x) => a[x]!.array) as [Float32Array, Int8Array, Uint8Array, Float32Array];
        iguales = new Uint32Array((hueso as Uint8Array).buffer);
        salida = ["position", "normal", "color"].map((que) => {
          const x = new BufferAttribute(new Float32Array(quien!.length * 3), 3);
          geo.setAttribute(que, x);
          return x;
        });
      }
      // Si lo de antes no llegó a subir (la malla no se dibujó), va todo otra vez.
      const van = tramos(nuevos || !!salida[0]!.updateRanges.length), [P, N, C] = salida.map((x) => x.array) as [Float32Array, Float32Array, Float32Array];
      for (const x of salida) x.clearUpdateRanges();
      for (const [desde, hasta] of van) {
        const fila = quien![desde]! * FILA * 4, brasa = d[fila + LUZ * 4 + 3]! * 0.3, clara = 1 - (1 - PENUMBRA) * d[fila + (LUZ + 1) * 4]!;
        let antes = -1, tinta = 0;
        for (let v = desde; v < hasta; v++) {
          const i = 3 * v, j = 4 * v;
          if (iguales[v] !== antes) {
            antes = iguales[v]!;
            tinta = fila + (HUESOS * 3 + hueso[j + 3]!) * 4;
            const k = hueso[j + 2]! / 255;
            for (let c = 0; c < 12; c++) m[c] = d[fila + hueso[j]! * 12 + c]! * (1 - k) + d[fila + hueso[j + 1]! * 12 + c]! * k;
          }
          for (let f = 0; f < 3; f++) {
            P[i + f] = m[4 * f]! * reposo[i]! + m[4 * f + 1]! * reposo[i + 1]! + m[4 * f + 2]! * reposo[i + 2]! + m[4 * f + 3]!;
            N[i + f] = m[4 * f]! * norma[j]! + m[4 * f + 1]! * norma[j + 1]! + m[4 * f + 2]! * norma[j + 2]!;
            C[i + f] = d[tinta + f]! * ((norma[j + 3]! / 127) * clara + brasa * BRASA[f]!);
          }
        }
        for (const x of salida) x.addUpdateRange(3 * desde, 3 * (hasta - desde));
      }
      // Sin nada nuevo no se sube nada: sin tramos anotados subiría todo.
      if (van.length) for (const x of salida) x.needsUpdate = true;
    };
    mover();
    malla.material = new MeshLambertMaterial({ vertexColors: true });
    malla.customDepthMaterial = undefined as never;
  };
  return { malla, mover: () => mover() };
}

/**
 * El resplandor de quien ganó: un disco de luz con rayos suaves, siempre de cara a quien mira. Va detrás de la persona y es solo suyo.
 * `girar` lo mueve con la hora del juego.
 */
export function crearResplandor(radio: number): Mesh<PlaneGeometry, ShaderMaterial> {
  const material = new ShaderMaterial({
    transparent: true, depthWrite: false, blending: AdditiveBlending, uniforms: { uHora: { value: 0 }, uFuerza: { value: 1 } },
    // El radio no entra en el programa: un resplandor de cualquier tamaño usa el mismo, y el que se armó antes sirve.
    vertexShader: `varying vec2 vP;
void main() {
  vP = uv * 2. - 1.;
  vec4 c = modelViewMatrix * vec4( 0., 0., 0., 1. );
  gl_Position = projectionMatrix * ( c + vec4( position.xy, 0., 0. ) );
}`,
    fragmentShader: `varying vec2 vP;
uniform float uHora, uFuerza;
void main() {
  float r = length( vP ), a = atan( vP.y, vP.x );
  float rayos = .5 + .5 * sin( a * 14. + uHora * .35 ) * sin( a * 5. - uHora * .2 + 1. );
  float luz = exp( - r * 3.2 ) * .7 + pow( max( 0., 1. - r ), 1.8 ) * ( .1 + .42 * rayos );
  gl_FragColor = vec4( vec3( 1., .7, .24 ) * luz * smoothstep( 1., .7, r ) * smoothstep( -.38, .08, vP.y ) * uFuerza, 1. );
  #include <colorspace_fragment>
}`,
  });
  const m = new Mesh(new PlaneGeometry(2 * radio, 2 * radio), material);
  m.renderOrder = -1;
  m.frustumCulled = false;
  return m;
}
/** La hora del resplandor, para que los rayos giren despacio. */
export const girar = (r: Mesh<PlaneGeometry, ShaderMaterial>, t: number, fuerza = 1): void => {
  r.material.uniforms.uHora!.value = t;
  r.material.uniforms.uFuerza!.value = fuerza;
};
