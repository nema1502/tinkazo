import { ClampToEdgeWrapping, DataTexture, LinearFilter, Mesh, NoBlending, OrthographicCamera, PlaneGeometry, RepeatWrapping, Scene, ShaderMaterial, Vector2, Vector4, WebGLRenderTarget, type WebGLRenderer } from "three";
import { hash } from "../tres/ids";
import type { Guarda } from "./carrera-3d-altiplano";

/**
 * El cielo del Salar y su reflejo en el agua, en los programas de la placa de video.
 *
 * El cielo entero, con sus estrellas y sus cerros, se pinta una sola vez en una imagen, al armar la vista: en cada cuadro cuesta una sola lectura por punto.
 * Se dibuja en la pantalla, apoyado donde termina el piso, como el telón de la carrera de siempre. El agua es esa misma imagen dada vuelta alrededor de
 * esa línea: ninguna pasada más, así también la ve un celular justo.
 *
 * Las medidas del cielo van en medias pantallas: `p.y` es cuánto se levanta desde el horizonte.
 */

/** Cuánto cielo entra en la imagen de la Vía Láctea: de ancho y de alto, en medias pantallas. */
export const ANCHO_CIELO = 7.6, ALTO_CIELO = 2.4;

export const RUIDO = /* glsl */ `
float azar( vec2 p ) { vec3 q = fract( vec3( p.xyx ) * .1031 ); q += dot( q, q.yzx + 33.33 ); return fract( ( q.x + q.y ) * q.z ); }
vec3 azar3( vec2 p ) { vec3 q = fract( vec3( p.xyx ) * vec3( .1031, .1030, .0973 ) ); q += dot( q, q.yxz + 33.33 ); return fract( ( q.xxy + q.yzz ) * q.zyx ); }
float ruido( vec2 p ) {
  vec2 i = floor( p ), f = fract( p );
  f = f * f * ( 3. - 2. * f );
  return mix( mix( azar( i ), azar( i + vec2( 1., 0. ) ), f.x ), mix( azar( i + vec2( 0., 1. ) ), azar( i + vec2( 1., 1. ) ), f.x ), f.y );
}`;

/**
 * La Vía Láctea del invierno, con su centro y sus nubes oscuras, sobre el azul de la noche. Se pinta una sola vez, al armar la vista.
 */
const VIA_LACTEA = /* glsl */ `
varying vec2 v;
uniform float uPx;
${RUIDO}
/** Una capa de estrellas: una por casillero, si le toca. */
vec3 estrellas( vec2 q, float casillas, float cuantas, float radio, float semilla ) {
  vec2 g = q * casillas, i = floor( g );
  vec3 h = azar3( i + semilla );
  if ( h.z > cuantas ) return vec3( 0. );
  vec2 d = ( g - i - .22 - .56 * h.xy ) / casillas * uPx;
  float brilla = .35 + .65 * fract( h.z * 91.7 ), tam = max( .8, radio * ( .65 + .6 * brilla ) * max( 1., uPx / 450. ) ), r2 = dot( d, d ) / ( tam * tam );
  return mix( vec3( .62, .76, 1. ), vec3( 1., .86, .68 ), step( .72, h.x ) ) * brilla * ( exp( - r2 ) + .10 / ( 1. + r2 * .55 ) * step( r2, 60. ) * ( 1. - r2 / 60. ) );
}
/** El perfil de los cerros, desde el horizonte: las serranías bajas y el Tunupa, con su cráter abierto. */
float serrania( float x ) { return .020 + .040 * ruido( vec2( x * 2.1 + 3., 1. ) ) + .010 * ruido( vec2( x * 11., 5. ) ); }
float tunupa( float x ) {
  float a = x - .62, falda = .285 * exp( - pow( abs( a ) * 2.35, 1.22 ) );
  float crater = .040 * smoothstep( .12, 0., abs( a - .045 ) ) - .034 * smoothstep( .055, 0., abs( a + .03 ) );
  return falda + crater + ( .012 * ruido( vec2( x * 24., 2. ) ) + .006 * ruido( vec2( x * 61., 8. ) ) ) * smoothstep( 1.2, .2, abs( a ) );
}
/** La isla de los cactus, chata y larga: su loma y los cardones parados encima. */
float isla( float x ) {
  float a = x + .86, loma = .062 * sqrt( max( 0., 1. - pow( a / .40, 2. ) ) ) + .028 * smoothstep( .16, 0., abs( a - .06 ) );
  if ( loma <= 0. ) return 0.;
  float c = x * 26., i = floor( c ), f = c - i - .5, h = azar( vec2( i, 7. ) );
  float cardon = h > .30 ? ( .018 + .032 * fract( h * 17. ) ) * smoothstep( .16, .11, abs( f - .25 * ( h - .6 ) ) ) : 0.;
  // Los brazos del cardón, a media altura.
  float brazo = h > .58 ? ( .009 + .017 * fract( h * 29. ) ) * smoothstep( .07, .03, abs( abs( f - .25 * ( h - .6 ) ) - .24 ) ) : 0.;
  return loma + max( cardon, brazo ) * smoothstep( .40, .33, abs( a ) );
}
float nubes( vec2 p ) { float s = 0., a = .5; for ( int i = 0; i < 6; i ++ ) { s += a * ruido( p ); p = mat2( 1.6, 1.2, -1.2, 1.6 ) * p + 7.3; a *= .5; } return s; }
void main() {
  vec2 p = vec2( ( v.x - .5 ) * ${ANCHO_CIELO.toFixed(1)}, v.y * ${ALTO_CIELO.toFixed(1)} );
  // La noche: del resplandor del horizonte al azul más hondo.
  vec3 c = mix( vec3( .015, .060, .140 ), vec3( .0052, .0165, .072 ), smoothstep( 0., .28, p.y ) );
  c = mix( c, vec3( .0018, .0036, .026 ), smoothstep( .18, 1.1, p.y ) );
  // El verde del aire y, hacia un lado, el violeta: la noche nunca es de un solo azul.
  c += vec3( .0, .014, .015 ) * exp( - pow( ( p.y - .14 ) * 5., 2. ) ) * ( .5 + .8 * nubes( p * vec2( .9, 2. ) + 3. ) );
  c += vec3( .010, .002, .019 ) * exp( - pow( ( p.x + 1.5 ) * .7, 2. ) ) * smoothstep( 1.4, .2, p.y );
  // La banda, en diagonal: a lo largo y a lo ancho de ella.
  vec2 q = p - vec2( .10, .72 );
  float g = -.50, a = q.x * cos( g ) - q.y * sin( g ), d = q.x * sin( g ) + q.y * cos( g );
  d += .12 * ( nubes( vec2( a * 1.1, 2. ) ) - .5 ) + .03 * sin( a * 1.7 );
  float centro = exp( - a * a * 1.7 ), ancho = .125 + .115 * centro;
  float grumo = smoothstep( .24, .78, nubes( vec2( a * 2.6, d * 4.2 ) + 11. ) ), fino = smoothstep( .30, .74, nubes( vec2( a * 13., d * 17. ) + 5. ) );
  float banda = exp( - pow( d / ancho, 2. ) ), velo = exp( - pow( d / ( ancho * 2.5 ), 2. ) );
  // Las nubes oscuras que la parten a lo largo, con sus ramas: ahí se ve la llama negra del cielo andino.
  float rama = nubes( vec2( a * 3.1 + 4., d * 8.5 + 1.6 * grumo ) ), polvo = smoothstep( .43, .60, rama ) * exp( - pow( ( d + .012 ) / ( ancho * .62 ), 2. ) );
  float luce = banda * ( .10 + .62 * grumo + .55 * fino * grumo + .25 * fino );
  // Donde brilla poco es azul y violeta, y solo el corazón es tibio: así se lee como estrellas y no como humo.
  vec3 tinte = mix( vec3( .20, .33, 1. ), vec3( .80, .46, .94 ), smoothstep( .10, .42, luce * ( .5 + .8 * centro ) ) );
  tinte = mix( tinte, vec3( 1., .74, .54 ), smoothstep( .45, 1.05, luce * ( .35 + .95 * centro ) ) );
  c += tinte * pow( luce, 1.25 ) * ( .17 + .32 * centro ) * ( 1. - .97 * polvo );
  // El polvo de estrellas: miles, de un punto cada una.
  vec2 celda = floor( p * 330. );
  c += mix( vec3( .65, .78, 1. ), vec3( 1., .86, .70 ), azar( celda + 7. ) ) * pow( azar( celda ), 26. ) * banda * ( .25 + grumo ) * ( 1. - .85 * polvo ) * .8;
  c += vec3( .05, .09, .30 ) * velo * .085 * ( .25 + 1.2 * grumo );
  // Las nebulosas, rosadas y chicas, sobre la banda.
  c += vec3( .55, .10, .28 ) * smoothstep( .60, .80, nubes( p * 5.4 + 21. ) ) * banda * grumo * .20;
  c *= 1. - .5 * polvo;
  // Las estrellas, más chicas y más juntas donde pasa la banda.
  float junta = clamp( luce * .8, 0., 1. );
  vec3 e = ( estrellas( p, 3.7, .50, 1.35, 3. ) * 1.7 + estrellas( p + 9., 9.5, .50, .85, 17. ) * .75 + estrellas( p + 23., 25., .16 + .84 * junta, .62, 41. ) * ( .20 + .75 * junta ) ) * smoothstep( .05, .30, p.y );
  c = max( c, 0. ) + e * .58;
  // Los cerros, apenas más claros abajo, donde los moja el resplandor del agua.
  float queda = 1.;
  if ( p.y < .36 ) {
    float pelo = 1. / uPx, h1 = serrania( p.x ), h2 = tunupa( p.x ), h3 = isla( p.x );
    vec3 bruma = vec3( .014, .054, .128 );
    c = mix( c, mix( bruma, vec3( .0055, .015, .058 ), smoothstep( -.01, .07, p.y ) ), smoothstep( h1 + pelo, h1 - pelo, p.y ) );
    float sube = clamp( p.y / max( h2, .001 ), 0., 1. ), luna = smoothstep( .10, -.20, p.x - .62 + .20 * ( ruido( vec2( p.x * 15. + p.y * 9., p.y * 5. ) ) - .5 ) + .09 * ( ruido( vec2( p.x * 44. - p.y * 21., p.y * 12. ) ) - .5 ) );
    vec3 monte = mix( mix( bruma, vec3( .0050, .0115, .048 ), smoothstep( 0., .10, p.y ) ), vec3( .050, .085, .215 ), luna * smoothstep( .15, .9, sube ) * .8 );
    c = mix( c, monte, smoothstep( h2 + pelo, h2 - pelo, p.y ) );
    if ( h3 > 0. ) c = mix( c, mix( vec3( .0045, .011, .042 ), vec3( .0022, .0045, .020 ), smoothstep( 0., .06, p.y ) ), smoothstep( h3 + pelo, h3 - pelo, p.y ) );
    queda = smoothstep( -pelo, pelo, p.y - max( h1, max( h2, h3 ) ) );
  }
  // En raíz cuadrada y con un grano que no se ve: así un azul de noche entra en ocho bits sin quedar a escalones. Al lado, lo que titila.
  gl_FragColor = clamp( sqrt( vec4( c, dot( e, vec3( .33 ) ) * .42 * queda ) ) + ( azar( gl_FragCoord.xy ) - .5 ) / 255., 0., 1. );
}`;

/** En cuántas fajas se pinta el cielo: entero, de una vez, dejaba quieta a la placa de un celular. */
const FAJAS = 12;
export interface CieloPintado {
  readonly imagen: WebGLRenderTarget;
  /** Pide el programa y no espera a que esté. */
  pedir(): void;
  /** Pinta una faja. Devuelve si falta alguna. */
  faja(): boolean;
}

export function crearCielo(renderer: WebGLRenderer, b: Guarda, ancho = 2048): CieloPintado {
  const t = b.add(new WebGLRenderTarget(ancho, Math.round((ancho * ALTO_CIELO) / ANCHO_CIELO), { minFilter: LinearFilter, magFilter: LinearFilter, wrapS: ClampToEdgeWrapping, wrapT: ClampToEdgeWrapping, depthBuffer: false }));
  const mat = b.add(new ShaderMaterial({ vertexShader: "varying vec2 v; void main() { v = uv; gl_Position = vec4( position.xy, 0., 1. ); }", fragmentShader: VIA_LACTEA, uniforms: { uPx: { value: ancho / ANCHO_CIELO } }, depthTest: false, depthWrite: false, blending: NoBlending }));
  const plano = b.add(new PlaneGeometry(2, 2)), m = new Mesh(plano, mat), escena = new Scene();
  m.frustumCulled = false;
  escena.add(m);
  const ojo = new OrthographicCamera(-1, 1, 1, -1, 0, 1);
  let van = 0;
  const enLaImagen = (hacer: () => void): void => {
    const antes = renderer.getRenderTarget?.() ?? null;
    renderer.setRenderTarget(t);
    hacer();
    renderer.setRenderTarget(antes);
  };
  return {
    imagen: t,
    pedir: () => void (van < FAJAS && enLaImagen(() => void renderer.compile(escena, ojo))),
    faja() {
      if (van >= FAJAS) return false;
      const y = Math.round((t.height * van) / FAJAS);
      t.scissorTest = true;
      t.scissor.set(0, y, t.width, Math.round((t.height * (van + 1)) / FAJAS) - y);
      enLaImagen(() => renderer.render(escena, ojo));
      if (++van < FAJAS) return true;
      mat.dispose();
      plano.dispose();
      return false;
    },
  };
}

/** Cuatro ruidos suaves en una imagen que se repite cada 64 casilleros: el vaivén del agua y las manchas de la sal salen de leerla, que cuesta mucho menos que hacer la cuenta. */
const CASILLAS = 64, POR_CASILLA = 4;
export function imagenDeRuido(): DataTexture {
  const n = CASILLAS * POR_CASILLA, datos = new Uint8Array(n * n * 4), azar = Array.from({ length: 4 }, (_, c) => Float32Array.from({ length: CASILLAS * CASILLAS }, (_v, i) => hash(i, 601 + c)));
  const liso = (f: number): number => f * f * (3 - 2 * f);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const i = Math.floor(x / POR_CASILLA), j = Math.floor(y / POR_CASILLA), i2 = (i + 1) % CASILLAS, j2 = (j + 1) % CASILLAS, u = liso((x % POR_CASILLA) / POR_CASILLA), v = liso((y % POR_CASILLA) / POR_CASILLA);
    azar.forEach((a, c) => {
      const en = (p: number, q: number): number => a[q * CASILLAS + p] as number;
      datos[(y * n + x) * 4 + c] = 255 * ((en(i, j) * (1 - u) + en(i2, j) * u) * (1 - v) + (en(i, j2) * (1 - u) + en(i2, j2) * u) * v);
    });
  }
  const t = new DataTexture(datos, n, n);
  t.wrapS = t.wrapT = RepeatWrapping;
  t.minFilter = t.magFilter = LinearFilter;
  t.needsUpdate = true;
  return t;
}

/** Lo que el cielo y el agua comparten. Son números: nada se vuelve a armar en el medio del show. */
export const uniformesDelCielo = (cielo: WebGLRenderTarget) => ({
  uCielo: { value: cielo.texture },
  /** Lo que mide el dibujo, en puntos. */
  uMide: { value: new Vector2(1, 1) },
  /** Dónde se juntan el piso y el cielo, de -1 a 1. */
  uBase: { value: 0.6 },
  /** Cuánto se corre el cielo de costado. */
  uCorre: { value: 0 },
  uHora: { value: 0 },
  /** Cuánto titilan las estrellas: nada si se pidió menos movimiento. */
  uTitila: { value: 1 },
  /** La estrella fugaz (`fugazEn`): de dónde sale, hacia qué lado y cuánto lleva, o menos que cero si no hay ninguna. */
  uFugaz: { value: new Vector4(0, 0, 1, -1) },
  /** 1 donde alcanza para el temblor fino del agua. */
  uFina: { value: 1 },
});
export type UniformesDelCielo = ReturnType<typeof uniformesDelCielo>;

export const EL_CIELO = /* glsl */ `
uniform sampler2D uCielo;
uniform vec2 uMide;
uniform vec4 uFugaz;
uniform float uBase, uCorre, uHora, uTitila, uFina;
float azar( vec2 p ) { vec3 q = fract( vec3( p.xyx ) * .1031 ); q += dot( q, q.yzx + 33.33 ); return fract( ( q.x + q.y ) * q.z ); }
vec3 elCielo( vec2 p ) {
  vec2 q = vec2( p.x + uCorre, max( p.y, 0. ) );
  vec4 b = texture2D( uCielo, vec2( q.x / ${ANCHO_CIELO.toFixed(1)} + .5, q.y / ${ALTO_CIELO.toFixed(1)} ) );
  b *= b;
  // Cada estrella titila a su tiempo, según dónde está.
  vec3 c = b.rgb + vec3( .92, .96, 1. ) * b.a * ( 1. - uTitila * ( .5 + .5 * sin( uHora * 1.4 + q.x * 41. + q.y * 57. ) ) );
  if ( uFugaz.w >= 0. ) {
    vec2 va = vec2( uFugaz.z * .922, -.387 ), r = p - uFugaz.xy - va * uFugaz.w * .8;
    float largo = dot( r, va ), lejos = abs( dot( r, vec2( -va.y, va.x ) ) ) * uMide.y * .5;
    c += vec3( .9, .95, 1. ) * exp( - lejos * lejos / 1.6 ) * smoothstep( -.34, 0., largo ) * step( largo, 0. ) * sin( 3.1416 * uFugaz.w ) * 1.1;
  }
  return c;
}
/** De la luz a la pantalla, con un grano que no se ve: sin él los azules quedan a escalones. */
#define A_LA_PANTALLA gl_FragColor.rgb += ( azar( gl_FragCoord.xy ) - .5 ) / 300.;`;

export const CIELO_VERTICE = "void main() { gl_Position = vec4( position.xy, .9999, 1. ); }";
export const CIELO_PIXEL = /* glsl */ `${EL_CIELO}
void main() {
  vec2 n = gl_FragCoord.xy / uMide * 2. - 1.;
  if ( n.y < uBase - .004 ) discard;
  gl_FragColor = vec4( elCielo( vec2( n.x * uMide.x / uMide.y, n.y - uBase ) ), 1. );
  #include <colorspace_fragment>
  A_LA_PANTALLA
}`;

/** El agua: qué se ve en un punto del piso cuando el espejo se tuerce. La usan el piso entero y cada onda, que es el mismo espejo torcido. */
export const EL_REFLEJO = /* glsl */ `${EL_CIELO}
uniform sampler2D uEspejo;
uniform float uHayEspejo;
/** Lo que el agua devuelve en este punto, corrido lo que diga mueve: el cielo y, donde hay espejo, las llamas y la gente. */
vec3 devuelve( vec2 mueve, float cuanto, vec4 encima ) {
  vec2 n = gl_FragCoord.xy / uMide * 2. - 1.;
  float hondo = max( 0., uBase - n.y );
  mueve *= .25 + .75 * smoothstep( 0., .30, hondo );
  // De cerca se mira más derecho hacia abajo y el agua devuelve menos.
  vec3 c = elCielo( vec2( n.x * uMide.x / uMide.y, hondo ) + mueve ) * mix( .94, .74, smoothstep( .2, 1.6, hondo ) );
  c = mix( c, encima.rgb, encima.a );
  if ( uHayEspejo > .5 ) {
    vec4 e = texture2D( uEspejo, vec2( gl_FragCoord.x / uMide.x, 1. - gl_FragCoord.y / uMide.y ) + vec2( mueve.x * uMide.y / uMide.x, - mueve.y ) * .55 );
    // Los cuerpos tapan las estrellas y las luces se suman: por eso el color ya viene multiplicado por lo que tapa.
    c = c * ( 1. - e.a * .90 * cuanto ) + e.rgb * .80 * cuanto;
  }
  return c;
}`;

export const AGUA_VERTICE = /* glsl */ `
attribute vec2 suelo;
varying vec3 vMundo;
varying vec2 vSuelo;
void main() {
  vMundo = ( modelMatrix * vec4( position, 1. ) ).xyz;
  vSuelo = suelo;
  gl_Position = projectionMatrix * viewMatrix * vec4( vMundo, 1. );
}`;
export const AGUA_PIXEL = /* glsl */ `${EL_REFLEJO}
uniform sampler2D uRuido;
varying vec3 vMundo;
varying vec2 vSuelo;
vec4 ruido( vec2 p ) { return texture2D( uRuido, p / ${CASILLAS.toFixed(1)} ); }
/** Los hexágonos de la sal: cuánto falta para el borde (0 en el borde). */
float hexagono( vec2 p ) {
  const vec2 s = vec2( 1., 1.7320508 );
  vec2 a = p - s * ( floor( p / s ) + .5 ), b = p - s * ( floor( p / s - .5 ) + 1. );
  vec2 m = abs( dot( a, a ) < dot( b, b ) ? a : b );
  return .5 - max( m.x, dot( m, s * .5 ) );
}
void main() {
  if ( gl_FragCoord.y / uMide.y * 2. - 1. > uBase ) discard;
  vec2 p = vMundo.xz;
  // El vaivén: casi quieta, y más viva donde sopla.
  float t = uHora * uTitila, sopla = vSuelo.y;
  vec2 mueve = ( ruido( p * .55 + t * vec2( .16, .05 ) ).xy - .5 ) * .55;
  if ( uFina > .5 ) mueve += ( ruido( p * vec2( 1.7, 2.6 ) + t * vec2( - .42, .5 ) ).zw - .5 ) * ( .30 + 1.5 * sopla );
  // La sal, que se adivina debajo: sus bordes levantados, y entera donde el agua no la tapa.
  vec2 l = p + 1.5 * ( ruido( p * .34 ).yz - .5 );
  float fino = length( fwidth( l ) ), asoma = clamp( vSuelo.x + .35 * ( ruido( l * .23 + 5. ).x - .5 ), 0., 1. ), tapa = smoothstep( .35, .95, asoma );
  vec4 encima = vec4( 0. );
  if ( tapa > 0. ) encima = vec4( vec3( .058, .092, .220 ) * ( .72 + .30 * ruido( l * 3.1 ).x + .22 * ( uFina > .5 ? ruido( l * 11. ).y : .5 ) ), tapa * .62 );
  vec3 c = devuelve( mueve * .030, 1. - .55 * tapa, encima );
  if ( fino < .55 ) c += vec3( .026, .047, .108 ) * ( .42 + 1.1 * asoma ) * ( 1. - smoothstep( .004, .030 + .38 * fino, hexagono( l * .38 ) ) ) * ( 1. - smoothstep( .08, .55, fino ) ) * smoothstep( .15, .85, ruido( l * .8 + 3. ).w );
  gl_FragColor = vec4( c, 1. );
  #include <colorspace_fragment>
  A_LA_PANTALLA
}`;

/** Una onda: un anillo que se abre donde pisó una llama y tuerce lo que el agua refleja. `aOnda` es su edad, su fuerza y el color de su farol. */
export const ONDA_VERTICE = /* glsl */ `
attribute vec2 aOnda;
varying vec2 vOnda, vLugar;
varying vec3 vFarol;
void main() {
  vec4 m = modelMatrix * instanceMatrix * vec4( position, 1. );
  vOnda = aOnda;
  vLugar = uv * 2. - 1.;
  vFarol = instanceColor;
  gl_Position = projectionMatrix * viewMatrix * m;
}`;
export const ONDA_PIXEL = /* glsl */ `${EL_REFLEJO}
varying vec2 vOnda, vLugar;
varying vec3 vFarol;
void main() {
  float r = length( vLugar );
  if ( r > 1. || gl_FragCoord.y / uMide.y * 2. - 1. > uBase ) discard;
  float frente = .12 + .74 * sqrt( vOnda.x ), d = ( r - frente ) / .15, bulto = exp( - d * d ), ola = bulto * cos( d * 3.4 );
  float segunda = exp( - pow( ( r - frente * .58 ) / .10, 2. ) ) * .55;
  vec2 hacia = r > .001 ? vLugar / r : vec2( 0. );
  float f = vOnda.y, cuanto = clamp( bulto + segunda, 0., 1. ) * smoothstep( 1., .86, r );
  if ( cuanto < .01 ) discard;
  vec3 c = devuelve( hacia * ( ola + segunda ) * .085 * f, 1., vec4( 0. ) );
  // El lomo de la onda toma la luz de la luna de un lado y la del farol del otro.
  c += ( vec3( .22, .33, .66 ) * max( 0., ola * ( .55 - .45 * hacia.y ) ) + vFarol * .34 * max( 0., ola + segunda ) ) * f;
  gl_FragColor = vec4( c, cuanto * smoothstep( 0., .25, f ) );
  #include <colorspace_fragment>
  A_LA_PANTALLA
}`;
