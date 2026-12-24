import {
  Camera, Color, LinearFilter, Mesh, NoBlending, Object3D, OrthographicCamera, PlaneGeometry, Scene, ShaderMaterial, SRGBColorSpace, Vector2, WebGLRenderer, WebGLRenderTarget,
} from "three";
import { unaPorPrograma } from "../tres/armado";
import type { EstadoFoto } from "./foto-de-llegada";

/**
 * La foto de llegada en el 3D: la escena se dibuja una vez a una textura y después solo se la revela (`foto-de-llegada.ts` dice cuánto). Va adentro del
 * mismo lienzo, así sale igual en la pantalla, en el celular y en un video. Mientras dura no se vuelve a dibujar la carrera: en un equipo flojo es un
 * descanso.
 *
 * La que ganó se dibuja aparte, sola, recién cuando se enciende: hasta ahí no hay ni una textura que diga quién es.
 */
export interface Foto3D {
  /**
   * Deja listos la textura de la toma, el programa que la revela y los de toda la escena, antes de que haga falta: a una textura se dibuja con otros programas
   * que al lienzo, y armarlos en el cuadro del cruce lo trababa.
   */
  preparar(escena: Scene, camara: Camera): void;
  /**
   * Antes de eso, en un momento tranquilo de la carrera: un material por llamada, así los programas de la toma se arman de a poco y en la vista de frente
   * ya están. Lo que quede o aparezca después lo cubre `preparar`.
   */
  adelantar(escena: Scene, camara: Camera): void;
  pintar(escena: Scene, camara: Camera, foto: EstadoFoto, ganadora: Sola | undefined, luces: readonly Object3D[]): void;
  /** Sale de la foto: la próxima se vuelve a tomar. */
  olvidar(): void;
  destruir(): void;
}

/** Cómo se dibuja sola la que ganó: `dibujar` la deja a ella y a nadie más en `piezas`, y después vuelve a poner a todas. */
export interface Sola {
  piezas: readonly Object3D[];
  dibujar(pintar: () => void): void;
}

/** La capa en que se dibuja sola la que ganó. */
const SOLA = 7;

const VERTICE = "varying vec2 v; void main() { v = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }";
const FRAGMENTO = `
uniform sampler2D toma, sola;
uniform vec2 medida;
uniform float barra, entera, obturador, brilla, vuelve;
uniform vec3 oro;
varying vec2 v;
float gris(vec3 c) { return pow(clamp(dot(c, vec3(0.2126, 0.7152, 0.0722)), 0.0, 1.0), 0.4545); }
float grano(vec2 p) { return fract(sin(dot(floor(p), vec2(12.9898, 78.233))) * 43758.5453) - 0.5; }
void main() {
  vec3 color = texture2D(toma, v).rgb;
  float alto = medida.y / 720.0;
  // Lo que la luz todavía no pasó: a oscuras y movido, como una foto sin revelar.
  float x = barra * 1.16 - 0.08;
  float vista = max(entera, smoothstep(0.012, -0.012, v.x - x));
  float n = 0.0;
  for (int i = -3; i <= 3; i++) n += gris(texture2D(toma, v + vec2(float(i) * 7.0 * alto / medida.x, float(i) * 1.5 * alto / medida.y)).rgb);
  float nitida = smoothstep(0.04, 0.9, gris(color));
  float g = mix(smoothstep(0.1, 1.0, n / 7.0) * 0.3, nitida, vista);
  g += grano(v * medida / max(1.0, alto * 1.5)) * mix(0.05, 0.075, vista);
  vec2 c = v - 0.5;
  g *= 1.0 - dot(c, c) * mix(1.5, 0.75, vista);
  vec3 foto = mix(vec3(0.045, 0.04, 0.075), vec3(1.0, 0.975, 0.93), clamp(g, 0.0, 1.0));
  // La raya de luz: un filo blanco con su resplandor, más largo por donde ya pasó.
  float d = (v.x - x) * medida.x / alto;
  float enCurso = smoothstep(0.0, 0.03, barra) * (1.0 - smoothstep(0.96, 1.0, barra));
  float filo = exp(-abs(d) / 2.2) + 0.5 * exp(-abs(d) / (d < 0.0 ? 85.0 : 26.0));
  foto += vec3(1.0, 0.95, 0.84) * filo * enCurso;
  foto = mix(foto, vec3(1.0, 0.985, 0.95), obturador);
  // De la foto, que se pensó como se ve, a la luz con que trabaja el lienzo.
  foto = pow(clamp(foto, 0.0, 1.0), vec3(2.2));
  // Con el golpe la primera recupera su color, con un filo de oro, y todo lo demás se apaga un poco.
  foto *= 1.0 - 0.62 * brilla * (1.0 - vuelve);
  vec3 sale = mix(foto, color, vuelve);
  if (brilla > 0.0) {
    vec4 ella = texture2D(sola, v);
    float borde = 0.0, halo = 0.0;
    for (int i = 0; i < 12; i++) {
      float a = float(i) * 0.5235988;
      vec2 r = vec2(cos(a), sin(a)) / medida * alto;
      borde = max(borde, texture2D(sola, v + r * 4.5).a);
      halo += texture2D(sola, v + r * 12.0).a + texture2D(sola, v + r * 26.0).a * 0.7;
    }
    float solo = brilla * (1.0 - vuelve);
    sale += oro * (halo / 20.4) * 0.9 * solo * (1.0 - ella.a);
    sale = mix(sale, oro, borde * (1.0 - ella.a) * solo);
    sale = mix(sale, ella.rgb / max(ella.a, 0.001) * 1.12, ella.a * solo);
  }
  gl_FragColor = vec4(sale, 1.0);
  #include <colorspace_fragment>
}`;

export function crearFoto3D(renderer: WebGLRenderer, suave: boolean): Foto3D {
  let toma: WebGLRenderTarget | null = null, sola: WebGLRenderTarget | null = null;
  let lista = false;
  const medida = new Vector2();
  let compilada = false;
  /** Lo que `adelantar` todavía no compiló, y la textura chica contra la que lo hace: alcanza con que no sea el lienzo. */
  let pendientes: Object3D[] | null = null, chica: WebGLRenderTarget | null = null;
  const nueva = (): WebGLRenderTarget => {
    const t = new WebGLRenderTarget(medida.x, medida.y, { samples: suave ? 4 : 0, minFilter: LinearFilter, magFilter: LinearFilter });
    t.texture.colorSpace = SRGBColorSpace;
    return t;
  };
  const material = new ShaderMaterial({
    vertexShader: VERTICE, fragmentShader: FRAGMENTO, depthTest: false, depthWrite: false, blending: NoBlending,
    uniforms: { toma: { value: null }, sola: { value: null }, medida: { value: medida }, barra: { value: 0 }, entera: { value: 0 }, obturador: { value: 0 }, brilla: { value: 0 }, vuelve: { value: 0 }, oro: { value: new Color(0xffc629) } },
  });
  const forma = new PlaneGeometry(2, 2);
  const cuadro = new Mesh(forma, material);
  cuadro.frustumCulled = false;
  const lienzo = new Scene(), ojo = new OrthographicCamera(-1, 1, 1, -1, 0, 1);
  lienzo.add(cuadro);
  const antes = new Color();
  const u = material.uniforms as Record<string, { value: unknown }>;

  /** La textura de la toma, del tamaño del lienzo de ahora. */
  const reservar = (): WebGLRenderTarget => {
    const { x, y } = medida;
    renderer.getDrawingBufferSize(medida);
    if (toma && x === medida.x && y === medida.y) return toma;
    toma?.dispose();
    sola?.dispose();
    sola = null;
    lista = false;
    return (toma = nueva());
  };

  return {
    preparar(escena, camara) {
      const antes = toma, t = reservar();
      if (t !== antes) renderer.initRenderTarget(t);
      if (compilada) return;
      compilada = true;
      renderer.compile(lienzo, ojo);
      renderer.setRenderTarget(t);
      renderer.compile(escena, camara);
      renderer.setRenderTarget(null);
    },
    adelantar(escena, camara) {
      if (compilada) return;
      pendientes ??= unaPorPrograma(escena);
      if (!pendientes.length) return;
      renderer.setRenderTarget((chica ??= new WebGLRenderTarget(1, 1)));
      const armados = (): number => renderer.info.programs?.length ?? 0, antes = armados();
      // Uno nuevo por vez. Muchos materiales comparten programa, y esos pasan de largo: si no, quedaban veinte para el cuadro de la vista de frente.
      for (let uno = pendientes.pop(); uno; uno = pendientes.pop()) {
        // Con las luces y la niebla de la escena entera: con otras saldría otro programa.
        renderer.compile(uno, camara, escena);
        if (armados() > antes) break;
      }
      renderer.setRenderTarget(null);
    },
    pintar(escena, camara, foto, ganadora, luces) {
      const toma = reservar();
      // La carrera, una sola vez mientras está congelada. Con el golpe se mueve otra vez, y ahí empieza a volver el color.
      if (!lista || foto.vuelve > 0) {
        renderer.setRenderTarget(toma);
        renderer.render(escena, camara);
        lista = true;
      }
      if (foto.gana > 0 && ganadora) {
        renderer.getClearColor(antes);
        const alfa = renderer.getClearAlpha();
        for (const l of luces) l.layers.enable(SOLA);
        for (const x of ganadora.piezas) x.traverse((o) => o.layers.enable(SOLA));
        camara.layers.set(SOLA);
        renderer.setClearColor(0x000000, 0);
        // Recién acá: hasta que se enciende no hay ni una textura que diga quién es.
        sola ??= nueva();
        renderer.setRenderTarget(sola);
        renderer.clear();
        ganadora.dibujar(() => renderer.render(escena, camara));
        renderer.setClearColor(antes, alfa);
        camara.layers.set(0);
      }
      renderer.setRenderTarget(null);
      Object.assign(u.toma as object, { value: toma.texture });
      Object.assign(u.sola as object, { value: sola?.texture ?? null });
      for (const k of ["barra", "entera", "obturador", "vuelve"] as const) (u[k] as { value: unknown }).value = foto[k];
      (u.brilla as { value: unknown }).value = foto.gana;
      renderer.render(lienzo, ojo);
    },
    olvidar() {
      lista = false;
      toma?.dispose();
      sola?.dispose();
      toma = sola = null;
    },
    destruir() {
      toma?.dispose();
      sola?.dispose();
      chica?.dispose();
      toma = sola = chica = null;
      pendientes = null;
      material.dispose();
      forma.dispose();
    },
  };
}
