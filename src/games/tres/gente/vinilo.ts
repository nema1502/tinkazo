/**
 * El vinilo: el material de los muñecos. Es el de siempre del juego (`MeshLambertMaterial`, así que toma su luz, su sombra y su
 * niebla) con tres cosas más, que no usan texturas ni un entorno: el reflejo de una ventana de estudio, el filo de luz del borde y
 * la luz que atraviesa un poco el plástico donde empieza la sombra.
 *
 * Los huesos y los colores de cada persona viajan en una textura, una fila por persona. Por eso doscientas se dibujan de una vez.
 */
import { AdditiveBlending, BufferAttribute, DataTexture, FloatType, Mesh, MeshDepthMaterial, MeshLambertMaterial, NearestFilter, PlaneGeometry, RGBADepthPacking, RGBAFormat, ShaderChunk, ShaderMaterial, type BufferGeometry, type WebGLProgramParametersWithUniforms, type WebGLRenderer } from "three";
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
mat4 unHueso( float h ) {
  ivec2 p = ivec2( int( h + .5 ) * 3, int( quien + .5 ) );
  return transpose( mat4( texelFetch( uGente, p, 0 ), texelFetch( uGente, p + ivec2( 1, 0 ), 0 ), texelFetch( uGente, p + ivec2( 2, 0 ), 0 ), vec4( 0., 0., 0., 1. ) ) );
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
  float sombreado = 1., punta = 0.;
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
  vec4 brasa = texelFetch( uGente, ivec2( ${LUZ}, int( quien + .5 ) ), 0 ), noche = texelFetch( uGente, ivec2( ${LUZ + 1}, int( quien + .5 ) ), 0 );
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
  textura.minFilter = textura.magFilter = NearestFilter;
  textura.needsUpdate = true;
  const conHuesos = (s: WebGLProgramParametersWithUniforms): void => {
    s.uniforms.uGente = { value: textura };
    s.vertexShader = s.vertexShader.replace("#include <common>", HUESOS_GLSL).replace("#include <begin_vertex>", `vec3 transformed = ( losHuesos() * vec4( position, 1. ) ).xyz;
vTinte = texelFetch( uGente, ivec2( ${HUESOS * 3} + int( hueso.w + .5 ), int( quien + .5 ) ), 0 );
vLuz = norma.w;`);
  };
  const material = new MeshLambertMaterial(), sombra = new MeshDepthMaterial({ depthPacking: RGBADepthPacking });
  material.userData = { datos };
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

/**
 * La malla de unos muñecos, o de una cosa, con su vinilo. Si la placa no puede con él, desde el cuadro siguiente los huesos se mueven
 * sin ella (`mover`, que se llama en cada cuadro): es más lento y brilla menos, pero nadie desaparece.
 */
export function vestir(geo: BufferGeometry, v: Vinilo): { readonly malla: Mesh<BufferGeometry>; readonly mover: () => void } {
  const malla = new Mesh(geo, v.material), a = geo.attributes, d = v.datos;
  let mover = (): void => undefined;
  malla.customDepthMaterial = v.sombra;
  // Los huesos los mueve la placa: la caja de la geometría no dice dónde está cada uno.
  malla.frustumCulled = false;
  malla.onAfterRender = (renderer) => {
    if (renderer.getContext().isContextLost()) return;
    malla.onAfterRender = () => undefined;
    if (v.anda(renderer)) return;
    let reposo!: Float32Array, norma!: Int8Array, hueso!: Uint8Array, quien!: Float32Array, salida!: [BufferAttribute, BufferAttribute, BufferAttribute];
    const tomar = (): void => {
      [reposo, norma, hueso, quien] = [a.position!, a.norma!, a.hueso!, a.quien!].map((x) => x.array) as [Float32Array, Int8Array, Uint8Array, Float32Array];
      salida = ["position", "normal", "color"].map((que) => {
        const x = new BufferAttribute(new Float32Array(quien.length * 3), 3);
        geo.setAttribute(que, x);
        return x;
      }) as typeof salida;
    };
    tomar();
    mover = () => {
      // Con una versión más de alguien (`acercar`), los puntos son otros.
      if (a.quien!.array !== quien) tomar();
      const n = quien.length;
      for (let i = 0; i < n; i++) {
        const fila = quien[i]! * FILA * 4, k = hueso[4 * i + 2]! / 255, h = fila + hueso[4 * i]! * 12, o = fila + hueso[4 * i + 1]! * 12, tinta = fila + (HUESOS * 3 + hueso[4 * i + 3]!) * 4, luz = (norma[4 * i + 3]! / 127) * (1 - (1 - PENUMBRA) * d[fila + (LUZ + 1) * 4]!);
        for (let f = 0; f < 3; f++) {
          const en = (c: number): number => d[h + 4 * f + c]! * (1 - k) + d[o + 4 * f + c]! * k, por = (x: ArrayLike<number>, j: number): number => en(0) * x[j]! + en(1) * x[j + 1]! + en(2) * x[j + 2]!;
          salida[0].array[3 * i + f] = por(reposo, 3 * i) + en(3);
          salida[1].array[3 * i + f] = por(norma, 4 * i);
          salida[2].array[3 * i + f] = d[tinta + f]! * (luz + d[fila + LUZ * 4 + 3]! * 0.3 * BRASA[f]!);
        }
      }
      for (const x of salida) x.needsUpdate = true;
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
