// @vitest-environment node
import { BoxGeometry, DirectionalLight, Group, HemisphereLight, Mesh, PerspectiveCamera, Scene, Vector3, type BufferAttribute, type MeshBasicMaterial, type Object3D } from "three";
import { afterEach, describe, expect, it, vi } from "vitest";
import { clave, type Clave } from "../../../personajes/clave";
import { DIBUJOS, type Dibujo } from "../../../premios-vivos/dibujos";
import type { Pose3D } from "../camara";
import type { ConFiesta } from "../fiesta";
import { crearFiesta, techoDelPremio, type FiestaDelMundo } from "./escena";
import { crearPancarta, type TelaDibujada } from "./pancarta";
import { AIRE, altoConPancarta, BORDE, telaCon, type CajaEnPantalla, type CajaVista } from "./pancarta-lugar";
import { podiosDe, porFilaDe, separaDe, tardaEnSubir, tomaDe } from "./pasos";
import type { Encuadre } from "./puente";
import { anotarPancarta } from "./puesto-de-la-pancarta";
import { tribunaDe, type Limite } from "./tribuna";

const NOMBRES = Array.from({ length: 24 }, (_, i) => clave(`Persona ${i}`) as Clave), POSE: Pose3D = { pos: [0, 10, 30], mira: [0, 2, 0], fov: 0.6, giro: 0.1 };
const TELE: Encuadre = { W: 1920, H: 1080, libre: { x: 38, y: 13, w: 1844, h: 745 } }, VARIAS: Encuadre = { W: 1920, H: 1080, libre: { x: 0, y: 171, w: 1920, h: 520 } };
const abiertas: FiestaDelMundo[] = [];
afterEach(() => {
  anotarPancarta(null);
  for (const f of abiertas.splice(0)) f.soltar();
  vi.restoreAllMocks();
});

const seVe = vi.fn();
const tela = (p = 3, estorbos: readonly CajaEnPantalla[] = []): TelaDibujada => ({ lienzo: { width: 1024, height: Math.round(1024 / 2.9) } as HTMLCanvasElement, placa: { x: 0.1, y: 0.1, w: 0.8, h: 0.8 }, marco: [0.5, 0.02], p, estorbos: () => estorbos, seVe });
function sala(vista: ConFiesta = {}) {
  const escena = new Scene(), camara = new PerspectiveCamera(36, 1920 / 1080, 0.5, 4000), sol = new DirectionalLight(0xffffff, 2), ajustes = { nivel: "media" as "alta" | "media" | "baja" | "minima", particulas: 0.5, sombras: "ovalo" as const };
  escena.add(sol, sol.target, new HemisphereLight(0xffffff, 0x000000, 1));
  const fiesta = crearFiesta({ escena, camara, ajustes }, vista);
  abiertas.push(fiesta);
  const suyo = (): Group => escena.children.find((o) => o instanceof Group) as Group;
  return {
    fiesta, camara, ajustes, suyo,
    laTela: (): Mesh<Mesh["geometry"], MeshBasicMaterial> | undefined => {
      let hay: Object3D | undefined;
      suyo().traverse((o) => void ((o as Mesh<Mesh["geometry"], MeshBasicMaterial>).material?.map && (hay = o)));
      return hay as Mesh<Mesh["geometry"], MeshBasicMaterial> | undefined;
    },
    pinta: (tau: number, en: Encuadre) => {
      fiesta.hora(tau, en);
      fiesta.cuadro(POSE)?.();
    },
    foto: (): string => {
      const v: number[] = [...camara.matrixWorld.elements, ...camara.projectionMatrix.elements];
      suyo().updateMatrixWorld(true);
      suyo().traverse((o) => v.push(...o.matrixWorld.elements, o.visible ? 1 : 0, o.renderOrder));
      return v.map((x) => x.toFixed(5)).join();
    },
  };
}
const ganan = (n: number) => Array.from({ length: n }, (_, persona) => ({ persona, clave: NOMBRES[persona]!, premio: "termo" as const }));
/** La tela, sin las placas de la tarima: sus esquinas en la pantalla, en píxeles. */
function enPantalla({ laTela, camara, suyo }: ReturnType<typeof sala>, en: Encuadre): { x0: number; y0: number; x1: number; y1: number } {
  const p = laTela()!.geometry.getAttribute("position") as BufferAttribute, v = new Vector3(), xs: number[] = [], ys: number[] = [];
  suyo().updateMatrixWorld(true);
  camara.updateMatrixWorld();
  for (let i = 0; i < 25 * 7; i++) {
    v.set(p.getX(i), p.getY(i), p.getZ(i)).applyMatrix4(suyo().matrixWorld).project(camara);
    xs.push(((v.x + 1) / 2) * en.W);
    ys.push(((1 - v.y) / 2) * en.H);
  }
  return { x0: Math.min(...xs), y0: Math.min(...ys), x1: Math.max(...xs), y1: Math.max(...ys) };
}
/** El cuadro como lo ve la cámara: la fiesta deja el lente como estaba, y acá se mira antes. */
function mirar(s: ReturnType<typeof sala>, tau: number, en: Encuadre): ReturnType<typeof enPantalla> {
  s.fiesta.hora(tau, en);
  const deshacer = s.fiesta.cuadro(POSE), donde = enPantalla(s, en);
  deshacer?.();
  return donde;
}

describe("la pancarta en la fiesta", () => {
  it("sin logo no cambia nada: la fiesta es la misma, punto por punto", () => {
    const una = sala(), otra = sala();
    for (const s of [una, otra]) {
      s.fiesta.preparar(NOMBRES, ["termo"]);
      for (let i = 0; i < 300; i++) s.fiesta.cuadro(POSE)?.();
      s.fiesta.empezar(ganan(1), "sapo");
    }
    anotarPancarta(() => crearPancarta(tela()));
    // Recién anotada, con la fiesta ya empezada, tampoco aparece.
    for (const t of [0, 0.6, 2, 7]) {
      una.pinta(t, TELE);
      expect(una.laTela()).toBeUndefined();
    }
    anotarPancarta(null);
    for (const t of [0, 0.6, 2, 7]) otra.pinta(t, TELE);
    expect(una.foto()).toBe(otra.foto());
  });

  it("en el golpe no se ve, y antes del segundo ya está, entera y en su lugar", () => {
    const s = sala();
    anotarPancarta(() => crearPancarta(tela()));
    s.fiesta.preparar(NOMBRES, ["termo"]);
    for (let i = 0; i < 300; i++) s.fiesta.cuadro(POSE)?.();
    // La placa ya la conoce de antes: el cuadro del golpe no la carga.
    const antes = s.laTela();
    expect(antes).toBeDefined();
    seVe.mockClear();
    s.fiesta.empezar(ganan(1), "sapo");
    s.pinta(0, TELE);
    expect(s.laTela()).toBe(antes);
    expect(s.laTela()!.parent!.visible).toBe(false);
    s.pinta(0.4, TELE);
    expect(s.laTela()!.parent!.visible).toBe(false);
    s.pinta(0.9, TELE);
    expect(s.laTela()!.parent!.visible).toBe(true);
    const ya = mirar(s, 2, TELE), luego = mirar(s, 9, TELE);
    expect(seVe.mock.calls).toEqual([[true]]);
    for (const c of [ya, luego]) {
      expect(c.x0).toBeGreaterThan(0);
      expect(c.y0).toBeGreaterThan(0);
      // De la pantalla ocupa cerca de un quinto, y está al medio.
      expect((c.x1 - c.x0) / 1920).toBeGreaterThan(0.18);
      expect(Math.abs((c.x0 + c.x1) / 2 - 960)).toBeLessThan(45);
    }
  });

  it("con 1, 2, 3, 6 y 10 que ganan queda por encima de sus cabezas, y no toca el título", () => {
    for (const n of [1, 2, 3, 6, 10]) {
      const en = n > 1 ? VARIAS : TELE, titulo = { x: 0, y: 0, w: 640, h: 166 }, s = sala();
      anotarPancarta(() => crearPancarta(tela(3, n > 1 ? [titulo] : [])));
      s.fiesta.preparar(NOMBRES, ganan(n).map((g) => g.premio));
      s.fiesta.empezar(ganan(n), "sapo");
      s.pinta(1.4, en);
      const c = mirar(s, 4, en), podio = Math.min(...s.fiesta.podios().map((p) => p.y));
      expect(c.y0, `${n}`).toBeGreaterThan(0);
      if (n > 1) expect(c.x0, `${n}`).toBeGreaterThan(640);
      // Todo el cuerpo de quien está más arriba entra debajo del logo.
      expect(podio - c.y1, `${n}`).toBeGreaterThan(80);
    }
  });

  it("entran todos, y la cara de nadie queda detrás de la tela ni de sus palos", () => {
    for (const [pantalla, en] of Object.entries({ tele: TELE, celular: { W: 390, H: 844, libre: { x: 0, y: 64, w: 390, h: 410 } } })) for (const n of [2, 6, 12, 40, 60]) for (const g of [1, 3]) {
      const retrato = en.H > en.W, podio = podiosDe(g, porFilaDe(g, retrato), separaDe(g, retrato)), y = Math.max(...podio.map((p) => p.y)), ventana = en.H / (en.libre.h * 0.97), aspecto = (ventana * en.libre.w * 0.97) / en.H, p = crearPancarta(tela(3));
      const minimo = g === 1 ? 79 : 2 * Math.max(...podio.map((x) => Math.abs(x.x))) + separaDe(g, retrato) + 13;
      const pedir = (base: number, cajas?: (alto: number) => readonly CajaVista[], limite?: Limite) => tribunaDe(n, { base, minimo, ventana, aspecto, tope: Infinity, elevacion: 0.16, podio, conPremio: true, pancarta: cajas, limite });
      const t = p.acomodar(en, { base: Math.max(y + 91, minimo / aspecto), techo: y + techoDelPremio(g), podio, elevacion: 0.16, vuelta: 0.07, gente: null }, pedir), donde = p.enPantalla(t.alto), dice = `${pantalla}, ${n} miran y ganan ${g}`;
      expect(t.lugares, dice).toHaveLength(n);
      // Y quien ganó no queda chico por hacerle lugar.
      expect(t.alto / pedir(y + 91).alto, dice).toBeLessThan(1.21);
      p.dispose();
      // En un celular con mucha gente puede no entrar, y sigue el cartelito. En un televisor va siempre.
      if (!retrato) expect(donde, dice).not.toBeNull();
      if (!donde) continue;
      const toma = tomaDe(1.4, en, t, { elevacion: 0.16, vuelta: 0 }), c = new PerspectiveCamera((toma.fov * 180) / Math.PI, en.W / en.H, 0.5, 4000), v = new Vector3();
      c.position.set(toma.pos.x, toma.pos.y, toma.pos.z);
      c.lookAt(toma.mira.x, toma.mira.y, toma.mira.z);
      c.setViewOffset(en.W, en.H, -toma.corre[0], -toma.corre[1], en.W, en.H);
      c.updateMatrixWorld();
      for (const l of t.lugares) {
        if (l.z > donde.z) continue;
        const a = v.set(l.x, l.y + 43 * l.talla, l.z).project(c), x = ((a.x + 1) / 2) * en.W, yy = ((1 - a.y) / 2) * en.H;
        expect(x > donde.x0 && x < donde.x1 && yy > donde.y0 && yy < donde.y1, `${dice}: ${x.toFixed()} ${yy.toFixed()}`).toBe(false);
      }
    }
  });

  it("en un mundo angosto, como el de la carrera, no falta nadie de los que miran, y nadie queda diminuto por la marca", () => {
    let van = 0;
    for (const [pantalla, en] of Object.entries({ tele: TELE, varias: VARIAS, celular: { W: 390, H: 844, libre: { x: 0, y: 100, w: 390, h: 374 } } })) for (const tope of [401, 260, 190]) for (const n of [2, 6, 12, 24, 40, 60, 100]) for (const g of [1, 3]) for (const p of [3, 1]) {
      const retrato = en.H > en.W, podio = podiosDe(g, porFilaDe(g, retrato), separaDe(g, retrato)), y = Math.max(...podio.map((q) => q.y)), ventana = en.H / (en.libre.h * 0.97), aspecto = en.libre.w / en.libre.h, minimo = g === 1 ? 79 : 2 * Math.max(...podio.map((x) => Math.abs(x.x))) + separaDe(g, retrato) + 13, base = Math.max(y + 91, minimo / aspecto), pancarta = crearPancarta(tela(p));
      const pedir = (alto: number, cajas?: (alto: number) => readonly CajaVista[], limite?: Limite) => tribunaDe(n, { base: alto, minimo, ventana, aspecto, tope, elevacion: 0.16, podio, conPremio: true, pancarta: cajas, limite });
      const t = pancarta.acomodar(en, { base, techo: y + techoDelPremio(g), podio, elevacion: 0.16, vuelta: 0.07, gente: null }, pedir), sin = pedir(base), dice = `${pantalla}, mundo de ${tope}, ${n} miran, ganan ${g}, logo de ${p}`;
      const mide = (q: typeof t): number => Math.min(...q.lugares.map((l) => l.talla)) / q.alto;
      expect(t.lugares.length, dice).toBe(sin.lugares.length);
      if (sin.lugares.length) expect(mide(t) / mide(sin), dice).toBeGreaterThanOrEqual(0.75);
      if (pancarta.enPantalla(t.alto)) van++;
      pancarta.dispose();
    }
    // Y la marca sigue saliendo en la mayoría.
    expect(van).toBeGreaterThan(126);
  });

  it("si la marca no entra, la cámara gira como siempre, y el juego se entera", () => {
    const pos = (minimo: number | null): { camara: number[]; dijo: boolean[] } => {
      const dijo: boolean[] = [], s = sala({ fiesta: () => ({ lugar: { x: 0, y: 0, z: 0, giro: 0, alto: 56 }, conPancarta: (si) => void dijo.push(si) }) });
      anotarPancarta(minimo === null ? null : () => crearPancarta({ ...tela(), minimo: () => minimo }));
      s.fiesta.preparar(NOMBRES, ["termo"]);
      s.fiesta.empezar(ganan(1), "sapo");
      for (const t of [0, 1, 5]) s.pinta(t, TELE);
      return { camara: [...s.camara.matrixWorld.elements], dijo };
    }, sin = pos(null), noEntra = pos(9999), entra = pos(0);
    expect(noEntra.camara).toEqual(sin.camara);
    expect([sin.dijo.length, noEntra.dijo.at(-1), entra.dijo.at(-1)]).toEqual([0, false, true]);
    expect(entra.camara).not.toEqual(sin.camara);
  });

  it("si la gente llega después del golpe, el lugar no se busca otra vez, y al girar la pantalla sí", () => {
    const s = sala();
    let busca = 0;
    anotarPancarta(() => {
      const p = crearPancarta(tela());
      return { ...p, acomodar: (...a: Parameters<typeof p.acomodar>) => (busca++, p.acomodar(...a)) };
    });
    s.fiesta.preparar(NOMBRES, ["termo"]);
    s.fiesta.empezar(ganan(1), "sapo");
    const muchas = (): number => s.suyo().children.length;
    s.pinta(0, TELE);
    const antes = muchas();
    for (let t = 0.02; t < 1.2; t += 0.005) s.pinta(t, TELE);
    expect(muchas()).toBeGreaterThan(antes);
    expect(busca).toBe(1);
    s.pinta(2, { W: 390, H: 844, libre: { x: 0, y: 100, w: 390, h: 374 } });
    expect(busca).toBe(2);
    // Con los de toda la noche la página pone otro título: se acomoda de nuevo, aunque lo demás sea igual.
    s.fiesta.reunir(ganan(1));
    s.pinta(0, { W: 390, H: 844, libre: { x: 0, y: 100, w: 390, h: 374 } });
    expect(busca).toBe(3);
  });

  it("ningún premio llega a la tela con quien ganó parado, y ni en un salto toca el logo", () => {
    for (const n of [1, 3]) for (const premio of (Object.keys(DIBUJOS) as Dibujo[]).filter((_, i) => i % 3 === n % 3)) {
      const s = sala({ fiesta: () => ({ lugar: { x: 0, y: 0, z: 0, giro: 0, alto: 56 } }) }), podio = podiosDe(n, 8, 68)[0]!.y, v = new Vector3();
      s.ajustes.nivel = "baja";
      s.fiesta.empezar(ganan(n).map((g) => ({ ...g, premio })), "sapo");
      let arriba = 0;
      for (let t = 2.6; t < 6.6; t += 0.1) {
        s.pinta(t, n > 1 ? VARIAS : TELE);
        const suyo = s.suyo().children.find((o) => o.visible && (o as Mesh).geometry && Math.abs(o.scale.x - 1) > 0.01 && o.position.x > 0 && o.position.x < 34 && o.position.y > podio + 30) as Mesh | undefined;
        if (!suyo) continue;
        suyo.updateMatrix();
        const p = suyo.geometry.getAttribute("position") as BufferAttribute;
        for (let i = 0; i < p.count; i += 5) arriba = Math.max(arriba, v.set(p.getX(i), p.getY(i), p.getZ(i)).applyMatrix4(suyo.matrix).y - podio);
      }
      expect(arriba, premio).toBeGreaterThan(55);
      const en = n > 1 ? VARIAS : TELE, o = { W: en.W, H: en.H, libre: en.libre, estorbos: [], techo: podio + techoDelPremio(n), ganan: n, p: 3 }, t = telaCon(altoConPancarta(podio + 91, o), o)!;
      expect(arriba + podio, `${premio}, ganan ${n}`).toBeLessThan(t.y0 + (BORDE + AIRE.ancha) * (t.y1 - t.y0));
      s.fiesta.soltar();
      abiertas.pop();
    }
  });

  it("el logo no recibe la luz ni la niebla, y va después del brillo del premio: sus colores no cambian", () => {
    const s = sala();
    anotarPancarta(() => crearPancarta(tela()));
    s.fiesta.preparar(NOMBRES, ["termo"]);
    s.fiesta.empezar(ganan(1), "sapo");
    s.pinta(3, TELE);
    const { material, renderOrder } = s.laTela()!;
    expect(material.type).toBe("MeshBasicMaterial");
    expect([material.fog, material.toneMapped, material.color.getHex()]).toEqual([false, false, 0xffffff]);
    s.suyo().traverse((o) => void (o !== s.laTela() && expect(o.renderOrder).toBeLessThan(renderOrder)));
  });

  it("se suelta con la fiesta: las dos mallas, sus materiales y el dibujo", () => {
    const s = sala(), sueltos: string[] = [];
    anotarPancarta(() => crearPancarta(tela()));
    s.fiesta.preparar(NOMBRES, ["termo"]);
    s.fiesta.empezar(ganan(1), "sapo");
    s.pinta(3, TELE);
    const t = s.laTela()!, grupo = t.parent!;
    expect(grupo.children).toHaveLength(2);
    t.geometry.addEventListener("dispose", () => sueltos.push("tela"));
    t.material.addEventListener("dispose", () => sueltos.push("material"));
    t.material.map!.addEventListener("dispose", () => sueltos.push("dibujo"));
    (grupo.children[0] as Mesh).geometry.addEventListener("dispose", () => sueltos.push("palos"));
    s.fiesta.soltar();
    expect(sueltos.sort()).toEqual(["dibujo", "material", "palos", "tela"]);
    expect(grupo.parent).toBeNull();
  });

  it("a la misma hora, lo mismo, y en un aparato justo sigue, con la tela quieta", () => {
    const s = sala();
    anotarPancarta(() => crearPancarta(tela()));
    s.fiesta.preparar(NOMBRES, ["termo"]);
    s.fiesta.empezar(ganan(1), "sapo");
    const lugar = (): number[] => [...(s.laTela()!.geometry.getAttribute("position") as BufferAttribute).array];
    s.pinta(3, TELE);
    const una = lugar();
    s.pinta(5, TELE);
    expect(lugar()).not.toEqual(una);
    s.pinta(3, TELE);
    expect(lugar()).toEqual(una);
    s.ajustes.nivel = "minima";
    s.pinta(3, TELE);
    const quieta = lugar();
    s.pinta(5, TELE);
    expect(lugar()).toEqual(quieta);
    expect(s.laTela()!.parent!.visible).toBe(true);
  });

  it("mientras se ve se avisa, y al girar el celular, si ya no entra, vuelve el cartelito. Al cerrar, también", () => {
    const s = sala(), alto: Encuadre = { W: 390, H: 844, libre: { x: 0, y: 100, w: 390, h: 374 } }, acostado: Encuadre = { W: 844, H: 390, libre: { x: 17, y: 5, w: 810, h: 220 } };
    // En el acostado, el cartelito es más grande que lo que entra en la tela.
    anotarPancarta(() => crearPancarta({ ...tela(3), minimo: (W, H) => (W > H ? 40 : 28) }));
    s.fiesta.preparar(NOMBRES.slice(0, 4), ["termo"]);
    s.fiesta.empezar(ganan(1), "sapo");
    seVe.mockClear();
    s.pinta(0.2, alto);
    expect(seVe).not.toHaveBeenCalled();
    s.pinta(3, alto);
    expect(seVe.mock.calls).toEqual([[true]]);
    s.pinta(4, acostado);
    expect(s.laTela()!.parent!.visible).toBe(false);
    expect(seVe.mock.calls).toEqual([[true], [false]]);
    s.pinta(5, alto);
    expect(seVe.mock.calls.at(-1)).toEqual([true]);
    s.fiesta.soltar();
    expect(seVe.mock.calls.at(-1)).toEqual([false]);
    expect(seVe).toHaveBeenCalledTimes(4);
  });

  it("con varias personas llega con la última en subir, que ganó el primer lugar", () => {
    for (const [n, tarde] of [[1, 0], [2, 0.35], [4, 1.05], [6, 1.05]] as const) {
      const en = n > 1 ? VARIAS : TELE, s = sala();
      expect(tardaEnSubir(0, n)).toBeCloseTo(tarde, 6);
      anotarPancarta(() => crearPancarta(tela()));
      s.fiesta.preparar(NOMBRES, ganan(n).map((g) => g.premio));
      s.fiesta.empezar(ganan(n), "sapo");
      s.pinta(tarde + 0.45, en);
      expect(s.laTela()!.parent!.visible, `${n}, antes`).toBe(false);
      const llega = mirar(s, tarde + 0.88, en), quieta = mirar(s, tarde + 2, en);
      expect(s.laTela()!.parent!.visible, `${n}, después`).toBe(true);
      expect(Math.abs(llega.y1 - quieta.y1), `${n}`).toBeLessThan(60);
      // Con los de toda la noche ya estaba puesta.
      s.fiesta.reunir(ganan(n));
      s.pinta(0, en);
      expect(s.laTela()!.parent!.visible, `${n}, todos juntos`).toBe(true);
    }
  });

  it("al bajar no atraviesa a nadie de los que miran, ni pasa por los escalones", () => {
    let cerca = 0;
    for (const n of [6, 12, 24, 40, 60]) for (const g of [1, 3, 10]) for (const en of [TELE, VARIAS]) {
      const podio = podiosDe(g, porFilaDe(g, false), separaDe(g, false)), y = Math.max(...podio.map((p) => p.y)), ventana = en.H / (en.libre.h * 0.97), aspecto = en.libre.w / en.libre.h, minimo = g === 1 ? 79 : 2 * Math.max(...podio.map((x) => Math.abs(x.x))) + separaDe(g, false) + 13, p = crearPancarta(tela(3)), tarde = tardaEnSubir(0, g);
      const pedir = (base: number, cajas?: (alto: number) => readonly CajaVista[], limite?: Limite) => tribunaDe(n, { base, minimo, ventana, aspecto, tope: Infinity, elevacion: 0.16, podio, conPremio: true, pancarta: cajas, limite });
      const t = p.acomodar(en, { base: Math.max(y + 91, minimo / aspecto), techo: y + techoDelPremio(g), podio, elevacion: 0.16, vuelta: 0.07, gente: null }, pedir), donde = p.enPantalla(t.alto);
      if (!donde) continue;
      const [palos, laTela] = p.grupo.children as [Mesh, Mesh], dice = `${n} miran y ganan ${g}`;
      for (let tau = tarde + 0.5; tau < tarde + 1.3; tau += 0.04) {
        p.pintar(tau, { alto: t.alto, elevacion: 0.16, quieta: true, tarimas: [] });
        const q = laTela.geometry.getAttribute("position") as BufferAttribute, xs = Array.from({ length: 175 }, (_, i) => q.getX(i)), ys = Array.from({ length: 175 }, (_, i) => q.getY(i)), [x0, x1, y0] = [Math.min(...xs), Math.max(...xs), Math.min(...ys)], pie = palos.position.y;
        for (const l of t.lugares) if (Math.abs(l.z - donde.z) < 8 * l.talla + 2) {
          cerca++;
          const arriba = l.y + 58 * l.talla;
          expect(l.x + 10 * l.talla > x0 && l.x - 10 * l.talla < x1 && arriba > y0, `${dice}, la tela a los ${tau.toFixed(2)}`).toBe(false);
          for (const x of [x0 - 3, x1 + 3]) expect(Math.abs(l.x - x) < 10 * l.talla + 1.7 && arriba > pie, `${dice}, un palo a los ${tau.toFixed(2)}`).toBe(false);
        }
        for (const e of t.gradas) if (Math.abs(e.z - donde.z) < e.fondo / 2) expect(e.x + e.ancho / 2 > x0 && e.x - e.ancho / 2 < x1 && e.y > y0, `${dice}, el escalón a los ${tau.toFixed(2)}`).toBe(false);
      }
      p.dispose();
    }
    expect(cerca).toBeGreaterThan(100);
  });

  it("la tierra se junta en el piso y no baja con el palo", () => {
    const p = crearPancarta(tela(3)), podio = podiosDe(1);
    const t = p.acomodar(TELE, { base: 102, techo: 89, podio, elevacion: 0.16, vuelta: 0.07, gente: null }, (alto) => ({ lugares: [], gradas: [], alto, ancho: 300 })), palos = p.grupo.children[0] as Mesh, q = palos.geometry.getAttribute("position") as BufferAttribute;
    const masAbajo = (tau: number): number => {
      p.pintar(tau, { alto: t.alto, elevacion: 0.16, quieta: true, tarimas: [] });
      return palos.position.y + Math.min(...Array.from({ length: q.count }, (_, i) => q.getY(i)));
    };
    const entrando = masAbajo(0.6);
    expect(palos.position.y).toBeGreaterThan(20);
    expect(Math.abs(entrando)).toBeLessThan(2);
    const quieta = masAbajo(5);
    expect(Math.abs(quieta)).toBeLessThan(2);
    p.dispose();
  });

  it("la placa de la tarima va solo donde el logo se llega a leer", () => {
    const placa = (en: Encuadre, radio: number, alto: number, p: number): boolean => {
      const una = crearPancarta({ ...tela(p), placa: { x: 0.1, y: 0.1, w: 0.8, h: 0.8 } }), podio = podiosDe(1), t = una.acomodar(en, { base: 102, techo: 89, podio, elevacion: 0.16, vuelta: 0.07, gente: null }, (a) => ({ lugares: [], gradas: [], alto: a, ancho: 300 }));
      una.pintar(5, { alto: t.alto, elevacion: 0.16, quieta: true, tarimas: [{ x: 0, y: 11, z: 0, radio, alto }] });
      const q = (una.grupo.children[1] as Mesh).geometry.getAttribute("position") as BufferAttribute, ys = Array.from({ length: q.count - 175 }, (_, i) => q.getY(175 + i));
      una.dispose();
      return Math.max(...ys) > -100;
    };
    expect(placa(TELE, 31, 11, 3)).toBe(true);
    expect(placa({ W: 390, H: 844, libre: { x: 0, y: 100, w: 390, h: 374 } }, 31, 11, 3)).toBe(true);
    // En la tarima angosta de varios, en un celular acostado, quedaba una rayita de colores.
    expect(placa({ W: 844, H: 390, libre: { x: 0, y: 66, w: 844, h: 160 } }, 20.5, 20, 3)).toBe(false);
  });

  it("lo que lleva en la cabeza mide lo mismo prestado adentro de un mundo a otra escala", () => {
    const abajo = (escala: number): number => {
      const cosa = new Group(), pluma = new Mesh(new BoxGeometry(2, 30, 2)), mundo = new Group();
      pluma.position.y = 30;
      cosa.add(pluma);
      mundo.scale.setScalar(escala);
      mundo.position.y = 7;
      mundo.add(cosa);
      // El juego ya se dibujó.
      mundo.updateMatrixWorld(true);
      const s = sala({ fiesta: () => ({ lugar: { x: 0, y: 0, z: 0, giro: 0, alto: 56 }, obsequio: () => ({ cosa, donde: "cabeza" }) }) });
      anotarPancarta(() => crearPancarta(tela()));
      s.fiesta.preparar(NOMBRES.slice(0, 3), ["termo"]);
      s.fiesta.empezar(ganan(1), "sapo");
      return mirar(s, 3, TELE).y1;
    };
    const suelta = abajo(1);
    expect(abajo(1 / 34)).toBeCloseTo(suelta, 3);
    expect(abajo(12)).toBeCloseTo(suelta, 3);
  });

  it("los palos no atraviesan ningún escalón", () => {
    let cruzaban = 0;
    for (const n of [12, 24, 40, 60]) for (const g of [1, 3]) for (const en of [TELE, VARIAS]) {
      const podio = podiosDe(g, porFilaDe(g, false), separaDe(g, false)), y = Math.max(...podio.map((p) => p.y)), ventana = en.H / (en.libre.h * 0.97), aspecto = en.libre.w / en.libre.h, minimo = g === 1 ? 79 : 2 * Math.max(...podio.map((x) => Math.abs(x.x))) + separaDe(g, false) + 13, p = crearPancarta(tela(3));
      let suyas: ((alto: number) => readonly CajaVista[]) | undefined;
      const pedir = (base: number, cajas?: (alto: number) => readonly CajaVista[], limite?: Limite) => tribunaDe(n, { base, minimo, ventana, aspecto, tope: Infinity, elevacion: 0.16, podio, conPremio: true, pancarta: (suyas = cajas ?? suyas), limite });
      const t = p.acomodar(en, { base: Math.max(y + 91, minimo / aspecto), techo: y + techoDelPremio(g), podio, elevacion: 0.16, vuelta: 0.07, gente: null }, pedir), palos = suyas!(t.alto).flatMap((c) => c.palo ?? []);
      if (!p.enPantalla(t.alto)) continue;
      expect(palos).toHaveLength(2);
      for (const q of palos) {
        for (const e of t.gradas) expect(Math.abs(q.z - e.z) < e.fondo / 2 + 1.7 && Math.abs(q.x - e.x) < e.ancho / 2 + 1.7, `${n} miran y ganan ${g}`).toBe(false);
        // Y la prueba mira de verdad: sin saber de los palos, el mismo escalón los cruzaba.
        cruzaban += +t.gradas.some((e) => Math.abs(q.z - e.z) < e.fondo / 2 && t.gradas.some((o) => o !== e && o.y === e.y && Math.min(Math.abs(o.x - e.x)) < (o.ancho + e.ancho) / 2 + 6));
      }
      p.dispose();
    }
    expect(cruzaban).toBeGreaterThan(0);
  });

  it("en el golpe la gente se acomoda pocas veces: una sin ella y hasta tres con ella", () => {
    for (const p of [3, 1]) for (const n of [6, 12, 40, 60]) for (const g of [1, 3]) {
      const podio = podiosDe(g, porFilaDe(g, true), separaDe(g, true)), y = Math.max(...podio.map((q) => q.y)), en: Encuadre = { W: 390, H: 844, libre: { x: 0, y: 100, w: 390, h: 374 } }, ventana = 844 / (374 * 0.97), minimo = g === 1 ? 79 : 2 * Math.max(...podio.map((x) => Math.abs(x.x))) + separaDe(g, true) + 13, pancarta = crearPancarta(tela(p));
      let veces = 0;
      pancarta.acomodar(en, { base: Math.max(y + 91, (minimo * 374) / 390), techo: y + techoDelPremio(g), podio, elevacion: 0.16, vuelta: 0.07, gente: null }, (base, cajas, limite) => {
        veces++;
        return tribunaDe(n, { base, minimo, ventana, aspecto: 390 / 374, tope: Infinity, elevacion: 0.16, podio, conPremio: true, pancarta: cajas, limite });
      });
      expect(veces).toBeLessThanOrEqual(4);
      pancarta.dispose();
    }
  });
});

describe("en un juego que deja a su gente donde estaba", () => {
  const CEL: Encuadre = { W: 390, H: 844, libre: { x: 0, y: 100, w: 390, h: 374 } };
  /** Un juego con su gente parada atrás, en filas que suben. El mundo está en las medidas del muñeco. */
  const conSuGente = (atras: readonly { x: number; y: number; z: number }[]): ConFiesta => ({
    conSuGente: true,
    fiesta: () => ({ lugar: { x: 0, y: 0, z: 0, giro: 0, alto: 56 }, gente: { donde: (i) => (atras[i - 1] ? { ...atras[i - 1]!, giro: 0, alto: 56 } : null), sacar: () => undefined } }),
  });
  const abrir = (atras: readonly { x: number; y: number; z: number }[], en: Encuadre, minimo = 0): ReturnType<typeof sala> => {
    const s = sala(conSuGente(atras));
    anotarPancarta(() => crearPancarta({ ...tela(3), minimo: () => minimo }));
    s.fiesta.preparar(NOMBRES.slice(0, atras.length + 1), ["termo"]);
    s.fiesta.empezar(ganan(1), "sapo");
    return s;
  };
  /** Cuántas caras quedan detrás de la tela en ese momento, con la cámara de ese cuadro. */
  const tapadas = (s: ReturnType<typeof sala>, atras: readonly { x: number; y: number; z: number }[], tau: number, en: Encuadre): number => {
    s.fiesta.hora(tau, en);
    const deshacer = s.fiesta.cuadro(POSE), c = enPantalla(s, en), v = new Vector3();
    const cuantas = !s.laTela()!.parent!.visible ? 0 : atras.filter(({ x, y, z }) => {
      v.set(x, y + 43, z).project(s.camara);
      const X = ((v.x + 1) / 2) * en.W, Y = ((1 - v.y) / 2) * en.H;
      return z < -34 && X > c.x0 && X < c.x1 && Y > c.y0 && Y < c.y1;
    }).length;
    deshacer?.();
    return cuantas;
  };
  const filas = (cuantas: number, desde: number, sube: number) => Array.from({ length: cuantas }, (_, f) => Array.from({ length: 9 }, (_, i) => ({ x: 34 * (i - 4), y: desde + f * sube, z: -90 - 40 * f }))).flat();

  it("no le tapa la cara a nadie, en un televisor ni en un celular, mientras la cámara gira", () => {
    for (const [dice, en] of [["tele", TELE], ["celular", CEL]] as const) for (const atras of [filas(1, 0, 0), filas(3, 0, 30), filas(3, 40, 45), [{ x: 0, y: 55, z: -120 }], [{ x: -40, y: 60, z: -150 }]]) {
      const s = abrir(atras, en);
      for (const tau of [0.9, 1.4, 4, 8, 14]) expect(tapadas(s, atras, tau, en), `${dice}, ${atras.length}, ${tau}`).toBe(0);
      s.fiesta.soltar();
      abiertas.pop();
    }
  });

  it("con la gente abajo va igual de grande, y con todos a su altura queda el cartelito", () => {
    const abajo = abrir(filas(1, 0, 0), TELE, 78), llenas = abrir(filas(4, 40, 30), TELE, 78);
    abajo.pinta(3, TELE);
    llenas.pinta(3, TELE);
    expect(abajo.laTela()!.parent!.visible).toBe(true);
    expect(llenas.laTela()!.parent!.visible).toBe(false);
  });

  it("cuelga de dos sogas y no clava nada: ni la mesa ni nadie queda atravesado", () => {
    const s = abrir(filas(1, 0, 0), TELE), masAbajo = (): number => {
      const p = (s.laTela()!.parent!.children[0] as Mesh).geometry.getAttribute("position") as BufferAttribute, tela = s.laTela()!.geometry.getAttribute("position") as BufferAttribute;
      return Math.min(...Array.from({ length: p.count }, (_, i) => p.getY(i))) - Math.min(...Array.from({ length: 25 }, (_, i) => tela.getY(i)));
    };
    s.pinta(3, TELE);
    // Nada baja más que la punta de abajo de la tela, salvo lo que ondea.
    expect(masAbajo()).toBeGreaterThan(-6);
    const quieta = mirar(s, 3, TELE), entrando = mirar(s, 0.6, TELE);
    // Baja desde arriba.
    expect(entrando.y1).toBeLessThan(quieta.y1);
  });
});
