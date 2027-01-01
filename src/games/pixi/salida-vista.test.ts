import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SE_SALVA, SIN_COLOR, crearSalidas, tonoDeLaFicha, type CuadroDeSalidas } from "./salida-vista";
import type { PixiStage } from "./stage";
import type { Sale } from "./salida";

/** Lo que se dibujó: cada trazo de verdad, cada imagen nueva y cada cosa que se prendió o se apagó. Mover, estirar y teñir no cuenta. */
const cuenta = vi.hoisted(() => ({ trazos: 0, cosas: 0, imagenes: 0, cambios: 0 }));

vi.mock("./stage", () => ({ INK: 0x16161f, YELLOW: 0xffc629 }));
vi.mock("pixi.js", () => {
  class Punto { x = 1; y = 1; set(x: number, y = x): void { this.x = x; this.y = y; } }
  class Container {
    private seVe = true;
    get visible(): boolean { return this.seVe; }
    set visible(v: boolean) { if (v !== this.seVe) cuenta.cambios++; this.seVe = v; }
    destroyed = false; alpha = 1; rotation = 0; tint = 0xffffff; width = 100; height = 24;
    readonly position = new Punto(); readonly scale = new Punto(); readonly anchor = new Punto();
    readonly children: unknown[] = [];
    constructor() { cuenta.cosas++; }
    destroy(): void { this.destroyed = true; for (const c of this.children) (c as Container).destroy(); }
    addChild<T>(...c: T[]): T { this.children.push(...c); return c[0] as T; }
    addChildAt<T>(c: T): T { this.children.unshift(c); return c; }
  }
  class Sprite extends Container {}
  class Graphics extends Container {
    private t(): this { cuenta.trazos++; return this; }
    roundRect(): this { return this.t(); } poly(): this { return this.t(); } fill(): this { return this.t(); } stroke(): this { return this.t(); }
  }
  return { Container, Sprite, Graphics, CanvasSource: class {}, Texture: class { constructor() { cuenta.imagenes++; } destroy(): void {} } };
});

const sale = (quien: number, at: number): Sale => ({ quien, at, llega: 0.6 });
const salen = Array.from({ length: 24 }, (_, i) => sale(i, 3 + 2 * Math.floor(i / 2)));
const donde = (i: number): { x: number; arriba: number; pie: number; ancho: number } => ({ x: 20 + 14 * i, arriba: 400, pie: 460, ancho: 30 });

interface Pintado { tint: number; children: Pintado[] }
const tintes = (c: Pintado): number[] => [c.tint, ...c.children.flatMap(tintes)];

describe("la vista de una salida", () => {
  let suyo: number, hud: Pintado, deQuienesGanan: Pintado, chips: string[], hechas: { alpha: number; scale: { x: number } }[], pantalla: { k: number; parada: boolean; piso: number }, nueva: () => ReturnType<typeof crearSalidas>, vista: ReturnType<typeof crearSalidas>, pedidos: { cuida: number; donde: number };
  const cuadro = (t: number, conFicha = new Set(salen.map((s) => s.quien))): ReturnType<typeof vista.cuadro> => vista.cuadro({
    t, salen: salen.filter((s) => t >= s.at - 0.7), conFicha, donde: (i) => (pedidos.donde++, donde(i)), luz: () => ({ x: 30, y: 60, d: 10 }),
    zona: { x0: 8, y0: 8, x1: 382, y1: 780 }, contador: { x: 10, y: 10, w: 200, h: 60 }, cuida: () => (pedidos.cuida++, []),
  } satisfies CuadroDeSalidas);

  beforeEach(async () => {
    const { Container } = await import("pixi.js");
    vi.stubGlobal("document", { createElement: () => ({ getContext: () => null }) });
    suyo = 0x2255cc;
    hud = new Container() as unknown as Pintado;
    deQuienesGanan = new Container() as unknown as Pintado;
    chips = [];
    pantalla = { k: 1, parada: true, piso: 786 };
    hechas = [];
    pedidos = { cuida: 0, donde: 0 };
    nueva = () => crearSalidas({ hud, deQuienesGanan, u: () => pantalla.k, portrait: () => pantalla.parada, piso: () => pantalla.piso, onCleanup: () => undefined, chip: (n: string) => { chips.push(n); const c = new Container(); hechas.push(c); return c; } } as unknown as PixiStage,
      { nombre: (i) => `P${i}`, entero: (i) => `P${i}`, color: () => suyo });
    vista = nueva();
  });
  afterEach(() => vi.unstubAllGlobals());

  it("no dibuja nada de nuevo en cada cuadro: con todo ya en la pantalla solo se mueve", () => {
    for (let t = 0; t < 3.65; t += 0.033) cuadro(t);
    const antes = { ...cuenta };
    for (let t = 3.65; t < 3.75; t += 0.01) expect(cuadro(t).size).toBe(2);
    expect(cuenta.trazos).toBe(antes.trazos);
    expect(cuenta.imagenes).toBe(antes.imagenes);
    // Prender y apagar lo mismo en cada cuadro hace que la pantalla se arme entera de nuevo.
    expect(cuenta.cambios).toBe(antes.cambios);
  });

  it("no hace dos fichas en el mismo cuadro, y las tiene listas cuando a esa persona le toca", () => {
    let antes = 0;
    for (let t = 0; t < 27; t += 0.033) {
      cuadro(t);
      expect(chips.length - antes).toBeLessThanOrEqual(1);
      antes = chips.length;
    }
    expect(chips).toHaveLength(24);
  });

  it("no vuelve a mirar todo lo que hay alrededor si las fichas ya tienen su lugar", () => {
    for (let t = 0; t < 2.6; t += 0.033) cuadro(t);
    const antes = pedidos.cuida;
    for (let t = 2.6; t < 3.5; t += 0.033) cuadro(t);
    expect(antes).toBe(1);
    expect(pedidos.cuida).toBe(antes);
  });

  it("un nombre que ya no se llega a leer por lo chico no queda prendido: la ficha se va apagando mientras se achica", () => {
    let chicas = 0, enteras = 0;
    for (let t = 0; t < 27; t += 0.01) for (const quien of cuadro(t).keys()) {
      const f = hechas[chips.indexOf(`P${quien}`)] as (typeof hechas)[number];
      if (f.scale.x < 0.4) {
        chicas++;
        expect(f.alpha).toBeLessThan(0.5);
      } else if (f.scale.x > 0.8) {
        enteras++;
        expect(f.alpha).toBe(1);
      }
    }
    expect(chicas).toBeGreaterThan(20);
    expect(enteras).toBeGreaterThan(200);
  });

  it("si en el camino hay algo que se tiene que leer, la ficha se apaga donde está, sin irse hacia su persona", () => {
    const camino = (seApagaAhi?: () => boolean): { corre: number; alfa: number } => {
      const de = nueva(), ys: number[] = [], quien = salen[0] as Sale;
      hechas.length = 0;
      let alfa = 1;
      for (let t = 2.4; t < quien.at + quien.llega + 0.25; t += 0.02) {
        de.cuadro({ t, salen: [quien], conFicha: new Set([0]), donde, luz: () => ({ x: 30, y: 60, d: 10 }), zona: { x0: 8, y0: 8, x1: 382, y1: 780 }, contador: { x: 10, y: 10, w: 200, h: 60 }, cuida: () => [], ...(seApagaAhi ? { seApagaAhi } : {}) });
        const f = hechas[0] as unknown as { position: { y: number }; alpha: number };
        if (t > 2.6) ys.push(f.position.y);
        alfa = f.alpha;
      }
      return { corre: Math.max(...ys) - Math.min(...ys), alfa };
    };
    expect(camino().corre).toBeGreaterThan(5);
    expect(camino(() => true).corre).toBeLessThan(0.01);
    expect(camino(() => true).alfa).toBeLessThan(0.3);
  });

  it("al girar el celular las fichas se hacen de nuevo, del tamaño de esa pantalla, y las de antes se sueltan", () => {
    for (let t = 0; t < 3; t += 0.033) cuadro(t);
    const antes = [...hechas] as unknown as { destroyed: boolean }[];
    expect(antes.length).toBeGreaterThan(2);
    Object.assign(pantalla, { k: 0.54, parada: false });
    cuadro(3);
    expect(antes.every((c) => c.destroyed)).toBe(true);
    expect(hechas.length).toBeGreaterThan(antes.length);
    const deAhora = hechas.length;
    cuadro(3.01);
    expect(hechas.length - deAhora).toBeLessThanOrEqual(1);
  });

  it("con una frase larga del relator la ficha entera queda por encima, con su marco", () => {
    pantalla.piso = 380;
    for (let t = 0; t < 3.5; t += 0.033) for (const c of cuadro(t).values()) expect(c.y + c.h).toBeLessThanOrEqual(380);
  });

  it("el color cuenta qué pasó: el suyo mientras le toca, lo pierde cuando sale y va en verde si se salva. Nunca el amarillo de quien gana", () => {
    const suyo = 0x2255cc;
    expect(tonoDeLaFicha(-0.1, { llega: 0.6 }, suyo)).toBe(suyo);
    expect(tonoDeLaFicha(-0.1, { llega: 0.45, casi: true }, suyo)).toBe(suyo);
    expect(tonoDeLaFicha(0.1, { llega: 0.6 }, suyo)).toBe(SIN_COLOR);
    expect(tonoDeLaFicha(0.1, { llega: 0.45, casi: true }, suyo)).toBe(suyo);
    expect(tonoDeLaFicha(0.5, { llega: 0.45, casi: true }, suyo)).toBe(SE_SALVA);
  });

  it("mientras no se sabe si perdió, su farolito es de papel blanco para todas, y cuando se sabe toma su color", () => {
    const con = (x: Partial<Sale>): number[] => {
      vista.cuadro({ t: 9, salen: [{ quien: 1, at: 5, llega: 0.6, ...x }], conFicha: new Set(), donde, luz: () => ({ x: 30, y: 60, d: 10 }), zona: { x0: 8, y0: 8, x1: 382, y1: 780 }, contador: { x: 10, y: 10, w: 200, h: 60 }, cuida: () => [] });
      return tintes(hud);
    };
    expect(con({ neutra: true })).not.toContain(suyo);
    expect(con({ callada: true })).toContain(suyo);
  });

  it("a quien le tocó el amarillo sale con el claro de la marca: ni su ficha ni su farolito llevan el color de quien gana", () => {
    for (const [color, seVe] of [[0x2255cc, 0x2255cc], [0xffc629, 0xf6efe2], [0xffd24d, 0xf6efe2]] as const) {
      suyo = color;
      hud.children.length = 0;
      vista = nueva();
      const vistos = new Set<number>();
      for (let t = 0; t < 5; t += 0.05) {
        cuadro(t);
        for (const x of tintes(hud)) vistos.add(x);
      }
      expect(vistos.has(seVe)).toBe(true);
      expect([0xffc629, 0xffd24d].filter((x) => vistos.has(x))).toEqual([]);
    }
  });

  it("si lo que se mueve no es su persona, la ficha va con eso y su pico lo sigue, y cuando ya salió se va con su persona", () => {
    const ranita = { x: 300, arriba: 600, pie: 630, ancho: 30 }, s = sale(1, 3), lejos: number[] = [];
    let punta: typeof ranita | null = ranita;
    const cuadroDe = (t: number): void => void vista.cuadro({
      t, salen: [s], conFicha: new Set([1]), donde: () => ({ x: 60, arriba: 200, pie: 260, ancho: 30 }), senala: () => ({ ancla: ranita, punta }), luz: () => ({ x: 30, y: 60, d: 10 }),
      zona: { x0: 8, y0: 8, x1: 382, y1: 780 }, contador: { x: 10, y: 10, w: 200, h: 60 }, cuida: () => [],
    });
    const medio = (): { x: number; y: number } => ((c) => ({ x: c.position.x + 50 * c.scale.x, y: c.position.y }))(hechas[0] as unknown as { position: { x: number; y: number }; scale: { x: number } });
    for (let t = 2; t < 3; t += 0.03) cuadroDe(t);
    expect(Math.abs(medio().y - 615)).toBeLessThan(80);
    expect(Math.abs(medio().x - 300)).toBeLessThan(80);
    // En el salto el pico se estira detrás de la ranita, y al caer va a su persona.
    const pico = (): { rotation: number; scale: { y: number } } => (hud.children[1] as unknown as { children: { rotation: number; scale: { y: number } }[] }).children[0] as never;
    for (const x of [300, 160, 60]) {
      punta = { ...ranita, x, arriba: 500, pie: 530 };
      cuadroDe(3.2);
      lejos.push(pico().rotation);
    }
    expect(new Set(lejos).size).toBe(3);
    punta = null;
    for (let t = 3.6; t < 3.8; t += 0.02) cuadroDe(t);
    expect(medio().y).toBeLessThan(450);
  });

  it("quien sale sin que se sepa si perdió conserva su color", () => {
    for (const x of [-0.2, 0.2, 1]) expect(tonoDeLaFicha(x, { llega: 0.6, neutra: true }, 0x2255cc)).toBe(0x2255cc);
  });

  it("a quien no le entra el nombre grande le cae igual su luz", () => {
    const alumbran = (conHaz: Set<number>): number => {
      hud.children.length = 0;
      nueva().cuadro({ t: 5, salen: [{ quien: 1, at: 5, llega: 0.6 }], conFicha: new Set(), conHaz, donde, luz: () => ({ x: 30, y: 60, d: 10 }), zona: { x0: 8, y0: 8, x1: 382, y1: 780 }, contador: { x: 10, y: 10, w: 200, h: 60 }, cuida: () => [] });
      return ((hud.children[0] as Pintado).children as unknown as { visible: boolean; width: number }[]).filter((c) => c.visible && c.width > 10).length;
    };
    expect(alumbran(new Set())).toBe(0);
    // El haz, el piso y su borde.
    expect(alumbran(new Set([1]))).toBe(3);
  });

  it("con una cara abajo que se mueve de a un píxel, el farolito no salta de un lado al otro", () => {
    const { x, arriba } = donde(5), equis: number[] = [];
    for (let i = 0; i < 60; i++) {
      vista.cuadro({ t: 20 + i / 60, salen: [{ quien: 5, at: 5, llega: 0.6 }], conFicha: new Set(), donde, luz: () => ({ x: 30, y: 60, d: 10 }), zona: { x0: 8, y0: 8, x1: 382, y1: 780 }, contador: { x: 10, y: 10, w: 200, h: 60 }, cuida: () => [],
        libre: () => [{ x: x - 20 + (i % 2 ? 1 : -1), y: arriba - 6, w: 40, h: 40 }] });
      equis.push(((hud.children[0] as Pintado).children[0] as unknown as { position: { x: number } }).position.x);
    }
    expect(Math.abs((equis[0] as number) - x)).toBeGreaterThan(3);
    for (let i = 1; i < equis.length; i++) expect(Math.abs((equis[i] as number) - (equis[i - 1] as number)), `${i}`).toBeLessThan(3);
  });

  it("con el cartel de un celular, que apaga la interfaz, a quien está al lado de quien gana le queda su farolito, y al girar se suelta", () => {
    const final = (conElCartel?: Set<number>): void => void vista.cuadro({ t: 9, salen: [1, 2].map((quien) => ({ quien, at: 5, llega: 0.6, callada: true })), conFicha: new Set(), donde, luz: () => ({ x: 30, y: 60, d: 10 }), zona: { x0: 8, y0: 8, x1: 382, y1: 780 }, contador: { x: 10, y: 10, w: 200, h: 60 }, cuida: () => [], ...(conElCartel ? { conElCartel } : {}) });
    final();
    expect(deQuienesGanan.children).toHaveLength(0);
    final(new Set([2]));
    final(new Set([2]));
    const capa = deQuienesGanan.children[0] as unknown as { destroyed: boolean; children: { visible: boolean; alpha: number; position: { x: number } }[] };
    expect(deQuienesGanan.children).toHaveLength(1);
    expect(capa.children).toHaveLength(1);
    expect(capa.children[0]).toMatchObject({ visible: true, alpha: 1 });
    expect(capa.children[0]?.position.x).toBe(donde(2).x);
    Object.assign(pantalla, { k: 0.54, parada: false });
    final();
    expect(capa.destroyed).toBe(true);
  });

  it("mientras no sale nadie no pregunta dónde está nadie", () => {
    for (let t = 0; t < 2.2; t += 0.033) cuadro(t);
    expect(pedidos).toEqual({ cuida: 0, donde: 0 });
  });
});
