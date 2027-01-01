import { InstancedMesh, Matrix4, Mesh, MeshBasicMaterial, PerspectiveCamera, PlaneGeometry, PointLight, Scene, WebGLRenderTarget, Color, type Object3D, type WebGLRenderer } from "three";
import { afterEach, describe, expect, it, vi } from "vitest";
import { CAPA, CONGELADAS_MAX, crearCamaraDeVineta, engancharVineta, type OpcionesDeCamara } from "./camara-3d";
import { VIVA_DESDE, vaViva, type EntradaVineta, type MarcoVivo } from "./tipos";

/** La cámara de la viñeta, con una placa de mentira que anota qué se dibuja y adónde. */
const video = vi.hoisted(() => ({ filma: false }));
vi.mock("../para-el-video", () => ({ enElVideo: () => video.filma }));
afterEach(() => void (video.filma = false));

interface Dibujo { a: "lienzo" | "toma"; escena: Object3D; seVen: string[] }
function placa() {
  const dibujos: Dibujo[] = [], limpio = new Color(0x112233);
  let destino: WebGLRenderTarget | null = null, programas = 0, fallaAl = -1, perdida = false, noArma = false;
  const armados = new Set<unknown>();
  const renderer = {
    autoClear: true, info: { autoReset: true, programs: [] as unknown[] }, shadowMap: { autoUpdate: true },
    getContext: () => ({ isContextLost: () => perdida }),
    getPixelRatio: () => 1, getClearColor: (c: Color) => c.copy(limpio), getClearAlpha: () => 1, setClearColor: (c: Color | number) => void limpio.set(c as never), clear: () => undefined,
    setRenderTarget: (t: WebGLRenderTarget | null) => void (destino = t),
    compile(x: Object3D) {
      if (noArma) throw new Error("no arma");
      x.traverse((o) => { const m = (o as Mesh).material; if (m && !armados.has(m)) { armados.add(m); programas++; } });
      renderer.info.programs = Array.from({ length: programas });
    },
    render(escena: Object3D, camara: PerspectiveCamera) {
      if (dibujos.length === fallaAl) throw new Error("se perdió");
      const seVen: string[] = [];
      escena.traverseVisible((o) => { if ((o as Mesh).isMesh && o.layers.test(camara.layers)) seVen.push(`${o.name}${(o as InstancedMesh).isInstancedMesh ? ` x${(o as InstancedMesh).count}` : ""}`); });
      dibujos.push({ a: destino ? "toma" : "lienzo", escena, seVen });
    },
  };
  return { renderer: renderer as unknown as WebGLRenderer, dibujos, limpio, get destino() { return destino; }, rompe: (n: number) => void (fallaAl = n), pierde: (si: boolean) => void (perdida = si), noArme: () => void (noArma = true) };
}
function mundo() {
  const p = placa(), escena = new Scene(), luz = new PointLight(), forma = new PlaneGeometry(1, 1);
  const deTodos = new InstancedMesh(forma, new MeshBasicMaterial(), 6), suya = new Mesh(forma, new MeshBasicMaterial()), vuelve = vi.fn();
  deTodos.name = "de todos";
  suya.name = "muñeco";
  for (let i = 0; i < 6; i++) deTodos.setMatrixAt(i, new Matrix4().makeTranslation(i, 0, 0));
  escena.add(deTodos, suya, luz);
  escena.background = new Color(0x445566);
  const o: OpcionesDeCamara = {
    renderer: p.renderer, escena, luces: [luz], suave: false, fondo: () => ({ cielo: 1, horizonte: 2, piso: 3 }), todas: () => [deTodos, suya],
    retratar: (quien) => (quien > 5 ? null : { piezas: [{ de: deTodos, desde: quien, cuantas: 1 }, { malla: suya, recortar: () => vuelve }], mira: [quien, 0, 0], cara: [quien, 1, 0], alto: 2, lado: 0, sube: 0 }),
  };
  return { ...p, p, o, escena, deTodos, suya, luz, vuelve };
}
const marco = (mas: Partial<MarcoVivo> = {}): MarcoVivo => ({ clave: "0:0", quien: 2, x: 300, y: 200, w: 120, h: 90, escala: 1, alfa: 1, cerca: 0, radio: 8, ...mas });
const PANTALLA = { w: 800, h: 600 };
/** Con sus programas ya armados, como llega a la primera viñeta. */
function lista(m = mundo()) {
  const c = crearCamaraDeVineta(m.o);
  for (let i = 0; i < 8; i++) c.cuadro({ marcos: [], preparar: true }, PANTALLA, true);
  return { ...m, c, cuadro: (e: EntradaVineta | null, renueva = true) => { m.p.dibujos.length = 0; return c.cuadro(e, PANTALLA, renueva); } };
}

describe("la cámara de la viñeta", () => {
  it("sin viñeta no dibuja nada: el cuadro es el de siempre", () => {
    const m = lista();
    for (const e of [null, { marcos: [] }]) {
      expect(m.cuadro(e).size).toBe(0);
      expect(m.dibujos).toEqual([]);
    }
  });
  it("en veinte cuadros seguidos se pinta en todos, también en los que no se renueva: nunca se ve la escena en ese lugar", () => {
    const m = lista();
    for (let i = 0; i < 20; i++) {
      expect([...m.cuadro({ marcos: [marco()] }, i % 2 === 0)]).toEqual(["0:0"]);
      expect(m.dibujos.map((d) => d.a)).toEqual(i % 2 === 0 ? ["toma", "lienzo"] : ["lienzo"]);
    }
  });
  it("adentro va solo esa persona con lo suyo, y la escena queda como estaba", () => {
    const m = lista(), antes = { fondo: m.escena.background, limpio: m.limpio.getHex() };
    m.cuadro({ marcos: [marco()] });
    expect(m.dibujos[0]!.seVen.sort()).toEqual([" x1", "muñeco"]);
    expect(m.vuelve).toHaveBeenCalledTimes(1);
    expect(m.escena.background).toBe(antes.fondo);
    expect(m.limpio.getHex()).toBe(antes.limpio);
    expect(m.p.destino).toBeNull();
    expect([m.o.renderer.shadowMap.autoUpdate, m.o.renderer.autoClear, m.o.renderer.info.autoReset, m.escena.matrixWorldAutoUpdate]).toEqual([true, true, true, true]);
    // La cámara de siempre no ve la copia, ni la malla quedó en la capa de la viñeta.
    const otra = new PerspectiveCamera(), seVen: string[] = [];
    m.escena.traverseVisible((o) => { if ((o as Mesh).isMesh && o.layers.test(otra.layers)) seVen.push(o.name); });
    expect(seVen.sort()).toEqual(["de todos", "muñeco"]);
    expect(m.suya.layers.isEnabled(CAPA)).toBe(false);
    expect(m.deTodos.count).toBe(6);
  });
  it("si el dibujo falla a la mitad, igual deja todo como estaba", () => {
    const m = lista();
    m.dibujos.length = 0;
    m.rompe(0);
    expect(() => m.c.cuadro({ marcos: [marco()] }, PANTALLA, true)).toThrow("se perdió");
    expect(m.p.destino).toBeNull();
    expect(m.vuelve).toHaveBeenCalledTimes(1);
    expect(m.o.renderer.shadowMap.autoUpdate).toBe(true);
    expect(m.o.renderer.autoClear).toBe(true);
  });
  it("si no puede armar un programa, el juego sigue dibujando en el lienzo", () => {
    const m = mundo(), c = crearCamaraDeVineta(m.o);
    // El primero es el de la hoja, que va al lienzo. El que falla es de una persona, contra la textura chica.
    c.cuadro({ marcos: [], preparar: true }, PANTALLA, true);
    m.noArme();
    expect(() => { for (let i = 0; i < 4; i++) c.cuadro({ marcos: [], preparar: true }, PANTALLA, true); }).toThrow("no arma");
    expect(m.p.destino).toBeNull();
  });
  it("con la placa perdida no hay ninguna pintada, así va el retrato, y cuando vuelve se dibuja de nuevo", () => {
    const m = lista();
    expect(m.cuadro({ marcos: [marco()] }).size).toBe(1);
    m.pierde(true);
    expect(m.cuadro({ marcos: [marco()] }).size).toBe(0);
    expect(m.dibujos).toEqual([]);
    m.pierde(false);
    // Lo que había en la textura ya no está: se vuelve a dibujar aunque no toque renovar.
    expect(m.cuadro({ marcos: [marco()] }, false).size).toBe(1);
    expect(m.dibujos.map((d) => d.a)).toEqual(["toma", "lienzo"]);
  });
  it("cuando el juego arma otro mundo, las copias del anterior se van de la escena", () => {
    const m = lista(), son = (): number => m.escena.children.length, antes = son();
    m.cuadro({ marcos: [marco()] });
    expect(son()).toBe(antes + 1);
    m.escena.remove(m.deTodos);
    m.cuadro({ marcos: [] });
    expect(son()).toBe(antes - 1);
  });
  it("arma sus programas de a uno y antes de la primera. Si no llegó, va el retrato hasta que estén", () => {
    const m = mundo(), c = crearCamaraDeVineta(m.o), cuantos = (): number => m.o.renderer.info.programs?.length ?? 0;
    let antes = 0;
    for (let i = 0; i < 6; i++) {
      const puestas = c.cuadro({ marcos: [marco()] }, PANTALLA, true);
      expect(cuantos() - antes).toBeLessThanOrEqual(1);
      if (cuantos() < 3) expect(puestas.size).toBe(0);
      antes = cuantos();
    }
    expect(antes).toBe(3);
    expect(c.cuadro({ marcos: [marco()] }, PANTALLA, true).size).toBe(1);
  });
  it("de alguien que no se ve no hay toma, y va su retrato", () => {
    const m = lista();
    expect(m.cuadro({ marcos: [marco({ quien: 9 })] }).size).toBe(0);
  });
  it("congelada deja de renovarse y se queda aunque nadie la pinte, hasta que la suelten. Tres a la vez como mucho", () => {
    const m = lista();
    for (let i = 0; i < 5; i++) {
      m.cuadro({ marcos: [marco({ clave: `f${i}`, quien: i })] });
      expect(m.c.congelar(`f${i}`), `la ${i}`).toBe(i < CONGELADAS_MAX);
    }
    m.cuadro({ marcos: [] });
    expect(m.c.guardadas).toBe(CONGELADAS_MAX);
    // Se pinta la que quedó, sin volver a dibujar a nadie. También si ya no está en la escena.
    expect([...m.cuadro({ marcos: [marco({ clave: "f1", quien: 9 })] })]).toEqual(["f1"]);
    expect(m.dibujos.map((d) => d.a)).toEqual(["lienzo"]);
    m.c.soltar("f1");
    expect(m.c.guardadas).toBe(CONGELADAS_MAX - 1);
    expect(m.c.congelar("no hay")).toBe(false);
  });
  it("al cerrar no queda nada sin soltar", () => {
    const sueltas = vi.spyOn(WebGLRenderTarget.prototype, "dispose"), hijos = (e: Scene): number => e.children.length, m = mundo(), habia = hijos(m.escena), l = lista(m);
    l.cuadro({ marcos: [marco(), marco({ clave: "0:1", quien: 3 })] });
    l.c.congelar("0:0");
    expect(l.c.guardadas).toBe(2);
    l.c.destruir();
    expect(l.c.guardadas).toBe(0);
    expect(hijos(m.escena)).toBe(habia);
    // Las dos tomas y la chica contra la que se arman los programas.
    expect(sueltas).toHaveBeenCalledTimes(3);
    sueltas.mockRestore();
  });
});

describe("la viñeta enchufada en un dibujante", () => {
  const armar = (nivel: "alta" | "media" | "baja" | "minima", juego: "race" | "wheel" = "race") => {
    const m = mundo(), v = engancharVineta({ juego, nivel: () => nivel, camara: () => m.o });
    for (let i = 0; i < 8; i++) v.cuadro({ marcos: [], preparar: true }, PANTALLA);
    m.dibujos.length = 0;
    return { m, v, tomas: (): number => { for (let i = 0; i < 20; i++) v.cuadro({ marcos: [marco()] }, PANTALLA); return m.dibujos.filter((d) => d.a === "toma").length; } };
  };
  it("en la calidad alta se renueva en cada cuadro, y en las otras uno de cada dos", () => {
    expect(armar("alta").tomas()).toBe(20);
    expect(armar("media").tomas()).toBeLessThanOrEqual(11);
    expect(armar("baja").tomas()).toBeLessThanOrEqual(11);
  });
  it("en la mínima, en un juego que no la tiene y en el video no va nunca", () => {
    expect(armar("minima").tomas()).toBe(0);
    expect(armar("alta", "wheel").tomas()).toBe(0);
    const a = armar("alta");
    video.filma = true;
    expect(a.tomas()).toBe(0);
    expect(a.v.vivas.size).toBe(0);
    expect(a.v.camara).toBeNull();
  });
  it("si falla, el show sigue: no lanza nada, suelta lo suyo y desde ahí va el retrato", () => {
    const avisa = vi.spyOn(console, "warn").mockImplementation(() => undefined), { m, v } = armar("alta");
    m.rompe(0);
    v.cuadro({ marcos: [marco()] }, PANTALLA);
    expect(avisa).toHaveBeenCalledTimes(1);
    expect(v.vivas.size).toBe(0);
    expect(v.camara).toBeNull();
    m.rompe(-1);
    v.cuadro({ marcos: [marco()] }, PANTALLA);
    expect(v.vivas.size).toBe(0);
    avisa.mockRestore();
  });
  it("desde qué nivel va viva se dice en un solo lugar", () => {
    expect(vaViva("race", "baja")).toBe(true);
    expect(vaViva("race", "minima")).toBe(false);
    expect(vaViva("wheel", "alta")).toBe(false);
    expect(Object.keys(VIVA_DESDE).sort()).toEqual(["race", "salar", "toborochi"]);
  });
  it("mientras no se anuncia ninguna viñeta no arma nada", () => {
    const camara = vi.fn(), v = engancharVineta({ juego: "race", nivel: () => "alta", camara });
    v.cuadro(null, PANTALLA);
    v.cuadro({ marcos: [] }, PANTALLA);
    expect(camara).not.toHaveBeenCalled();
    v.destruir();
  });
});
