import {
  Color, InstancedMesh, LinearFilter, Matrix4, Mesh, Object3D, OrthographicCamera, PerspectiveCamera, PlaneGeometry, Scene, ShaderMaterial, SRGBColorSpace, Vector2, Vector4, WebGLRenderTarget, type WebGLRenderer,
} from "three";
import { unaPorPrograma } from "../tres/armado";
import type { Game } from "../../state";
import { enElVideo } from "../para-el-video";
import type { Nivel3D } from "../tres/calidad";
import { ACERCA, vaViva, type EntradaVineta, type MarcoVivo } from "./tipos";

/**
 * La cámara de la viñeta: dibuja de cerca a una sola persona con lo suyo, en su propia textura, y la pinta en su lugar encima del juego.
 *
 * No conoce ningún motor. Recibe la placa, la escena, las luces, y una función que dice qué piezas son de alguien y adónde mirar. La enchufan los dos
 * dibujantes que hay, el de la carrera (`llamas/carrera-3d.ts`) y el de los demás juegos (`tres/motor.ts`), justo después de su cuadro.
 *
 * - La textura se pinta en todos los cuadros y se renueva en los que dice quien llama. Si se dibujara directo en el lienzo, en los otros se vería la
 *   escena grande y parpadearía.
 * - Adentro va solo esa persona con lo suyo, sin sombras y sobre un fondo simple: nadie la tapa y cuesta poco. De una pieza que comparte con todos se
 *   saca una copia de lo suyo, así nada de lo que ya está en la placa se vuelve a subir.
 * - A una textura se dibuja con otros programas que al lienzo. Se arman antes de la primera viñeta, de a uno (`preparar`).
 */

/** Una pieza de alguien: su parte de una malla que es de todos, o una malla que sabe dejar solo a esa persona mientras dura el dibujo. */
export type PiezaSuya =
  | { readonly de: InstancedMesh; readonly desde: number; readonly cuantas: number }
  | { readonly malla: Object3D; readonly recortar: () => () => void };

/** Quién va adentro y desde dónde se lo mira, en el mundo de la escena. */
export interface Retratada {
  readonly piezas: readonly PiezaSuya[];
  /** El punto al que mira de cuerpo entero y al que mira de cerca, y cuánto mide de alto lo que se ve de cuerpo entero. */
  readonly mira: readonly [x: number, y: number, z: number];
  readonly cara: readonly [x: number, y: number, z: number];
  readonly alto: number;
  /** De qué lado se la mira, en radianes: 0 es desde +z, y positivo va hacia +x. Y desde qué altura sobre el horizonte. */
  readonly lado: number;
  readonly sube: number;
}

export interface OpcionesDeCamara {
  readonly renderer: WebGLRenderer;
  readonly escena: Scene;
  /** Las luces de la escena: también alumbran acá. */
  readonly luces: readonly Object3D[];
  /** Los colores del lugar: el cielo arriba, donde se junta con el piso, y el piso. */
  readonly fondo: () => { readonly cielo: number; readonly horizonte: number; readonly piso: number };
  /** Todo lo que puede ir adentro, para armar sus programas antes. */
  readonly todas: () => readonly Object3D[];
  readonly retratar: (quien: number) => Retratada | null;
  /** Con suavizado de bordes. */
  readonly suave: boolean;
}

export interface CamaraDeVineta {
  /**
   * Un cuadro, con la escena ya dibujada en el lienzo de `w` por `h`. `renueva`: si toca volver a dibujar lo de adentro. Devuelve qué marcos quedaron
   * pintados: en los demás va el retrato quieto.
   */
  cuadro(e: EntradaVineta | null | undefined, pantalla: { readonly w: number; readonly h: number }, renueva: boolean): ReadonlySet<string>;
  /** Deja de renovar esa toma y se queda con ella, también si no se la pinta por un rato. Hasta `soltar`. */
  congelar(clave: string): boolean;
  soltar(clave: string): void;
  /** Cuántas texturas tiene guardadas. */
  readonly guardadas: number;
  destruir(): void;
}

/** La capa de lo que va adentro del marco. La de la foto de llegada es otra. */
export const CAPA = 9;
/** El lado más largo que puede medir una toma, en puntos, y el lente, en grados. */
const LADO_MAX = 720, LENTE = 24;
/** Un marco más angosto que esto se mira desde más lejos: en una viñeta partida entran los dos, la persona y lo que la lleva. */
const ANGOSTA = 0.95;
/** Cuántas fotos se guardan a la vez. */
export const CONGELADAS_MAX = 3;
const NADA: ReadonlySet<string> = new Set();

const VERTICE = `
uniform vec4 caja;
varying vec2 v;
void main() {
  v = uv;
  gl_Position = vec4( caja.xy + position.xy * caja.zw, 0., 1. );
}`;
const FRAGMENTO = `
uniform sampler2D toma;
uniform vec3 cielo, horizonte, piso;
uniform vec2 medida;
uniform float alfa, radio;
varying vec2 v;
void main() {
  vec4 ella = texture2D(toma, v);
  vec3 fondo = v.y > 0.3 ? mix(horizonte, cielo, smoothstep(0.3, 1.0, v.y)) : mix(piso, horizonte, 0.35 * smoothstep(0.1, 0.3, v.y));
  vec2 q = abs(v - 0.5) * medida - medida * 0.5 + radio;
  float afuera = length(max(q, 0.0)) - radio;
  float ve = alfa * (1.0 - smoothstep(-0.7, 0.7, afuera));
  if (ve <= 0.003) discard;
  gl_FragColor = vec4(fondo * (1.0 - ella.a) + ella.rgb, ve);
  #include <colorspace_fragment>
}`;

/** `quieta`: ya no se renueva. `fija`: se guarda aunque nadie la pinte, hasta que la suelten. */
interface Toma { textura: WebGLRenderTarget; hecha: boolean; quieta: boolean; fija: boolean }

export function crearCamaraDeVineta(o: OpcionesDeCamara): CamaraDeVineta {
  const { renderer, escena } = o;
  const tomas = new Map<string, Toma>(), copias = new Map<InstancedMesh, InstancedMesh>();
  const ojo = new PerspectiveCamera(LENTE, 1, 0.1, 100);
  ojo.layers.set(CAPA);
  for (const l of o.luces) l.layers.enable(CAPA);
  const material = new ShaderMaterial({
    vertexShader: VERTICE, fragmentShader: FRAGMENTO, transparent: true, depthTest: false, depthWrite: false, toneMapped: false,
    uniforms: { toma: { value: null }, caja: { value: new Vector4() }, medida: { value: new Vector2(1, 1) }, alfa: { value: 1 }, radio: { value: 0 }, cielo: { value: new Color() }, horizonte: { value: new Color() }, piso: { value: new Color() } },
  });
  const u = material.uniforms as { toma: { value: unknown }; caja: { value: Vector4 }; medida: { value: Vector2 }; alfa: { value: number }; radio: { value: number }; cielo: { value: Color }; horizonte: { value: Color }; piso: { value: Color } };
  const forma = new PlaneGeometry(2, 2), hoja = new Mesh(forma, material), lienzo = new Scene(), plano = new OrthographicCamera(-1, 1, 1, -1, 0, 1);
  hoja.frustumCulled = false;
  lienzo.add(hoja);
  /** Lo que falta armar, y la textura chica contra la que se arma: alcanza con que no sea el lienzo. */
  let pendientes: Object3D[] | null = null, chica: WebGLRenderTarget | null = null, lista = false;
  const m = new Matrix4(), color = new Color(), fondoDeAntes = new Color();

  /** Un programa nuevo por vez. Muchos materiales comparten programa, y esos pasan de largo. */
  const preparar = (): void => {
    if (lista) return;
    if (!pendientes) {
      const vistas = new Set<Object3D>();
      pendientes = o.todas().flatMap((x) => unaPorPrograma(x)).filter((x) => !vistas.has(x) && !!vistas.add(x));
      // La que pinta la toma va al lienzo, y también es un programa.
      pendientes.push(lienzo);
    }
    const armados = (): number => renderer.info.programs?.length ?? 0, antes = armados();
    for (let uno = pendientes.pop(); uno; uno = pendientes.pop()) {
      if (uno === lienzo) renderer.compile(lienzo, plano);
      else {
        renderer.setRenderTarget((chica ??= new WebGLRenderTarget(1, 1)));
        try {
          // Con las luces y la niebla de la escena entera: con otras saldría otro programa.
          renderer.compile(uno, ojo, escena);
        } finally {
          // También si falla: lo que sigue del juego se dibuja en el lienzo.
          renderer.setRenderTarget(null);
        }
      }
      if (armados() > antes) break;
    }
    lista = pendientes.length === 0;
  };

  const quitarCopia = (c: InstancedMesh): void => {
    c.removeFromParent();
    c.dispose();
  };
  /** Las copias de un mundo que ya no está. Al girar el celular el juego arma otro, con mallas nuevas. */
  const soltarViejas = (): void => {
    for (const [de, c] of copias) {
      let raiz: Object3D = de;
      while (raiz.parent) raiz = raiz.parent;
      if (raiz === escena) continue;
      quitarCopia(c);
      copias.delete(de);
    }
  };

  /** Lo que es de una persona en una malla de todos, en su propia copia. La forma y la pintura son las mismas. */
  const copiar = (p: Extract<PiezaSuya, { de: InstancedMesh }>): InstancedMesh => {
    let c = copias.get(p.de);
    if (!c || c.instanceMatrix.count < p.cuantas || !!c.instanceColor !== !!p.de.instanceColor) {
      if (c) quitarCopia(c);
      c = new InstancedMesh(p.de.geometry, p.de.material, p.cuantas);
      if (p.de.instanceColor) c.setColorAt(0, color.setHex(0xffffff));
      c.frustumCulled = false;
      c.matrixAutoUpdate = c.matrixWorldAutoUpdate = false;
      c.layers.set(CAPA);
      copias.set(p.de, c);
      escena.add(c);
    }
    c.geometry = p.de.geometry;
    c.material = p.de.material;
    c.renderOrder = p.de.renderOrder;
    // Con otra sombra sería otro programa, y ese no está armado.
    c.receiveShadow = p.de.receiveShadow;
    p.de.updateWorldMatrix(true, false);
    c.matrixWorld.copy(p.de.matrixWorld);
    for (let i = 0; i < p.cuantas; i++) {
      p.de.getMatrixAt(p.desde + i, m);
      c.setMatrixAt(i, m);
      if (p.de.instanceColor) {
        p.de.getColorAt(p.desde + i, color);
        c.setColorAt(i, color);
      }
    }
    c.count = p.cuantas;
    c.instanceMatrix.needsUpdate = true;
    if (c.instanceColor) c.instanceColor.needsUpdate = true;
    c.visible = true;
    return c;
  };

  const mirar = (r: Retratada, x: MarcoVivo): void => {
    const cerca = Math.max(0, Math.min(1, x.cerca)), k = 1 + (ACERCA - 1) * cerca, alto = (r.alto * Math.max(1, ANGOSTA / (x.w / Math.max(1, x.h)))) / k, dist = alto / 2 / Math.tan((LENTE * Math.PI) / 360), a = r.mira, b = r.cara;
    // Más angosto, arriba queda lugar para el globo.
    const [px, py, pz] = [a[0] + (b[0] - a[0]) * cerca, a[1] + (b[1] - a[1]) * cerca + (x.w / Math.max(1, x.h) < ANGOSTA ? 0.08 * alto : 0), a[2] + (b[2] - a[2]) * cerca], cs = Math.cos(r.sube);
    ojo.aspect = x.w / Math.max(1, x.h);
    ojo.near = dist * 0.2;
    ojo.far = dist * 5;
    ojo.position.set(px + dist * Math.sin(r.lado) * cs, py + dist * Math.sin(r.sube), pz + dist * Math.cos(r.lado) * cs);
    ojo.lookAt(px, py, pz);
    ojo.updateProjectionMatrix();
    ojo.updateMatrixWorld();
  };

  /** Dibuja a esa persona en su textura. Devuelve si había a quién. */
  const tomar = (t: Toma, x: MarcoVivo): boolean => {
    const r = o.retratar(x.quien);
    if (!r) return t.hecha;
    mirar(r, x);
    const suyas: InstancedMesh[] = [], vuelven: (() => void)[] = [];
    const alfa = renderer.getClearAlpha(), sombra = renderer.shadowMap.autoUpdate, mundo = escena.matrixWorldAutoUpdate, fondo = escena.background;
    renderer.getClearColor(fondoDeAntes);
    try {
      for (const p of r.piezas) {
        if ("de" in p) suyas.push(copiar(p));
        else {
          const { malla } = p, veia = malla.visible, deshacer = p.recortar();
          malla.visible = true;
          malla.layers.enable(CAPA);
          vuelven.push(() => {
            malla.layers.disable(CAPA);
            malla.visible = veia;
            deshacer();
          });
        }
      }
      // Ni la sombra de nadie se vuelve a calcular, ni se mueve nada de la escena: ya está todo en su lugar.
      renderer.shadowMap.autoUpdate = false;
      escena.matrixWorldAutoUpdate = false;
      escena.background = null;
      renderer.setClearColor(0x000000, 0);
      renderer.setRenderTarget(t.textura);
      renderer.clear();
      renderer.render(escena, ojo);
      t.hecha = true;
    } finally {
      renderer.setRenderTarget(null);
      renderer.setClearColor(fondoDeAntes, alfa);
      renderer.shadowMap.autoUpdate = sombra;
      escena.matrixWorldAutoUpdate = mundo;
      escena.background = fondo;
      for (const c of suyas) c.visible = false;
      for (const f of vuelven) f();
    }
    return true;
  };

  /** La toma de ese marco, del tamaño que se va a ver. Con otro tamaño de pantalla se hace otra. */
  const laToma = (x: MarcoVivo): Toma => {
    const pr = renderer.getPixelRatio(), achica = Math.min(1, LADO_MAX / Math.max(1, Math.max(x.w, x.h) * pr)), w = Math.max(1, Math.round(x.w * pr * achica)), h = Math.max(1, Math.round(x.h * pr * achica));
    const antes = tomas.get(x.clave);
    if (antes && (antes.quieta || (antes.textura.width === w && antes.textura.height === h))) return antes;
    antes?.textura.dispose();
    const textura = new WebGLRenderTarget(w, h, { samples: o.suave ? 4 : 0, minFilter: LinearFilter, magFilter: LinearFilter });
    textura.texture.colorSpace = SRGBColorSpace;
    const t: Toma = { textura, hecha: false, quieta: false, fija: false };
    tomas.set(x.clave, t);
    return t;
  };

  /** Deja de renovar una toma ya hecha. Más de `CONGELADAS_MAX` a la vez no se guardan. */
  const aquietar = (t: Toma): boolean => {
    if (!t.quieta && (!t.hecha || [...tomas.values()].filter((x) => x.quieta).length >= CONGELADAS_MAX)) return false;
    return (t.quieta = true);
  };
  const tirar = (clave: string): void => {
    tomas.get(clave)?.textura.dispose();
    tomas.delete(clave);
  };

  return {
    get guardadas() {
      return tomas.size;
    },
    cuadro(e, { w, h }, renueva) {
      // Sin contexto no se dibuja nada, y lo que había en las texturas se perdió: va el retrato hasta que vuelva.
      const perdido = renderer.getContext().isContextLost(), marcos = perdido ? NINGUNO : (e?.marcos ?? NINGUNO);
      soltarViejas();
      for (const [clave, t] of tomas) if (!t.fija && !marcos.some((x) => x.clave === clave)) tirar(clave);
      if (!marcos.length) {
        if (e?.preparar && !perdido) preparar();
        return NADA;
      }
      // Lo que cuenta la placa de este cuadro suma lo de la viñeta: no se pierde lo del juego.
      const cuenta = renderer.info.autoReset, limpia = renderer.autoClear, puestas = new Set<string>(), { cielo, horizonte, piso } = o.fondo();
      renderer.info.autoReset = false;
      try {
        // Si no hubo un rato tranquilo, se arma ahora lo que falte: de a uno y con el retrato mientras tanto.
        if (!lista) {
          preparar();
          if (!lista) return NADA;
        }
        u.cielo.value.setHex(cielo);
        u.horizonte.value.setHex(horizonte);
        u.piso.value.setHex(piso);
        for (const x of marcos) {
          const t = laToma(x);
          if ((!t.hecha || (renueva && !t.quieta)) && !tomar(t, x)) continue;
          if (x.congelada) aquietar(t);
          puestas.add(x.clave);
          if (x.alfa <= 0.003 || x.escala <= 0.003) continue;
          const mw = x.w * x.escala, mh = x.h * x.escala;
          u.toma.value = t.textura.texture;
          u.caja.value.set((2 * x.x) / w - 1, 1 - (2 * x.y) / h, mw / w, mh / h);
          u.medida.value.set(mw, mh);
          u.radio.value = Math.min(x.radio * x.escala, mw / 2, mh / 2);
          u.alfa.value = Math.min(1, x.alfa);
          renderer.autoClear = false;
          renderer.render(lienzo, plano);
          renderer.autoClear = limpia;
        }
        return puestas;
      } finally {
        renderer.autoClear = limpia;
        renderer.info.autoReset = cuenta;
      }
    },
    congelar(clave) {
      const t = tomas.get(clave);
      return !!t && aquietar(t) && (t.fija = true);
    },
    soltar: tirar,
    destruir() {
      for (const clave of [...tomas.keys()]) tirar(clave);
      for (const c of copias.values()) quitarCopia(c);
      copias.clear();
      chica?.dispose();
      chica = null;
      pendientes = null;
      material.dispose();
      forma.dispose();
    },
  };
}
const NINGUNO: readonly MarcoVivo[] = [];

/** La cámara ya enchufada en un dibujante. */
export interface VinetaEnchufada {
  /** Después de dibujar la escena en el lienzo. Con `null`, no hace nada: el cuadro es el de siempre. */
  cuadro(e: EntradaVineta | null | undefined, pantalla: { readonly w: number; readonly h: number }): void;
  /** Los marcos que quedaron pintados en el último cuadro. */
  readonly vivas: ReadonlySet<string>;
  readonly camara: CamaraDeVineta | null;
  destruir(): void;
}

/**
 * Lo que los dos dibujantes hacen igual: la cámara se arma con la primera viñeta que se anuncia, va viva desde el nivel que dice `VIVA_DESDE`, y si el
 * equipo no es de los fuertes lo de adentro se renueva uno de cada dos cuadros. Si algo falla queda el retrato, y el show sigue. El video filma este lienzo con sus propias cámaras: ahí no va nunca.
 */
export function engancharVineta(o: { readonly juego: Game; readonly nivel: () => Nivel3D; readonly camara: () => OpcionesDeCamara }): VinetaEnchufada {
  let camara: CamaraDeVineta | null = null, vivas = NADA, cuadros = 0, rota = false;
  return {
    get vivas() {
      return vivas;
    },
    get camara() {
      return camara;
    },
    cuadro(e, pantalla) {
      vivas = NADA;
      if (rota) return;
      if (!camara && (!e || (!e.marcos.length && !e.preparar))) return;
      const nivel = o.nivel();
      if (enElVideo() || !vaViva(o.juego, nivel)) {
        camara?.destruir();
        camara = null;
        return;
      }
      try {
        vivas = (camara ??= crearCamaraDeVineta(o.camara())).cuadro(e, pantalla, nivel === "alta" || cuadros++ % 2 === 0);
      } catch (error) {
        // Un adorno nunca corta el show: de acá en más va el retrato quieto.
        console.warn("[tinkazo] la viñeta viva no se pudo dibujar: va el retrato", error);
        rota = true;
        camara?.destruir();
        camara = null;
      }
    },
    destruir() {
      camara?.destruir();
      camara = null;
      vivas = NADA;
    },
  };
}
