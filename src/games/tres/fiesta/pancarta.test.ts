// @vitest-environment node
import { BoxGeometry, DirectionalLight, Group, HemisphereLight, Mesh, PerspectiveCamera, Scene, Vector3, type BufferAttribute, type MeshBasicMaterial, type Object3D } from "three";
import { afterEach, describe, expect, it, vi } from "vitest";
import { clave, type Clave } from "../../../personajes/clave";
import { DIBUJOS, type Dibujo } from "../../../premios-vivos/dibujos";
import { altoDePersona, sitioDe } from "../../pixi/trompo-historia";
import type { Pose3D } from "../camara";
import type { ConFiesta } from "../fiesta";
import { AL_COSTADO_DEL_GORRO, crearFiesta, DONDE_EMPIEZA_EL_PREMIO, SOBRE_QUIENES_MIRAN, TECHO_DEL_GORRO, techoDelPremio, type FiestaDelMundo } from "./escena";
import { crearPancarta, type TelaDibujada } from "./pancarta";
import { AIRE, alPlano, BORDE, lejosDe, telaCon, type CajaEnPantalla, type CajaVista } from "./pancarta-lugar";
import { podiosDe, porFilaDe, separaDe, tardaEnSubir, tomaDe } from "./pasos";
import type { Encuadre } from "./puente";
import { anotarPancarta } from "./puente";
import { tribunaDe, type Limite } from "./tribuna";

const NOMBRES = Array.from({ length: 24 }, (_, i) => clave(`Persona ${i}`) as Clave), POSE: Pose3D = { pos: [0, 10, 30], mira: [0, 2, 0], fov: 0.6, giro: 0.1 };
const NOMBRES_DE_MAS = Array.from({ length: 40 }, (_, i) => clave(`Persona ${i}`) as Clave);
/** Con pocos hay lugar para la tela al costado de una sola persona sin correr a nadie. */
const POCOS = NOMBRES.slice(0, 6);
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
/** Con una sola persona, los lugares más bajos que hay del lado donde no tiene su premio, con su tarima a `y`. */
const alLado = (n: number, y: number) => (n > 1 ? {} : { alLado: { lado: 1, hasta: DONDE_EMPIEZA_EL_PREMIO, techo: y + TECHO_DEL_GORRO, costado: { hasta: AL_COSTADO_DEL_GORRO, techo: y + SOBRE_QUIENES_MIRAN } } });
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
/** Si la tela está puesta: sin ella la placa de la tarima sigue. */
const puesta = (s: ReturnType<typeof sala>): boolean => !!s.laTela()?.parent!.visible && s.laTela()!.parent!.children[0]!.visible;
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

  it("con la marca la cámara es la misma que sin ella, cuadro por cuadro, y cada nombre va igual de ancho al pie de quien ganó", () => {
    const celular: Encuadre = { W: 390, H: 844, libre: { x: 0, y: 100, w: 390, h: 374 } }, compu: Encuadre = { W: 1366, H: 768, libre: { x: 0, y: 125, w: 1366, h: 365 } };
    let van = 0;
    for (const [n, en] of [[1, TELE], [1, celular], [2, VARIAS], [3, VARIAS], [3, compu], [3, celular], [6, VARIAS]] as const) for (const miran of [3, 12, 24]) for (const p of [3, 1]) {
      const [sin, con] = [null, () => crearPancarta(tela(p))].map((hace) => {
        const s = sala();
        anotarPancarta(hace);
        s.fiesta.preparar(NOMBRES.slice(0, Math.max(n, miran)), ganan(n).map((g) => g.premio));
        s.fiesta.empezar(ganan(n), "sapo");
        const cuadros = [0, 0.5, 1.2, 4, 7.9].map((t) => {
          s.fiesta.hora(t, en);
          const deshacer = s.fiesta.cuadro(POSE), ve = [...s.camara.matrixWorld.elements, ...s.camara.projectionMatrix.elements];
          deshacer?.();
          return { ve, podios: s.fiesta.podios() };
        });
        if (hace) van += +puesta(s);
        s.fiesta.soltar();
        abiertas.pop();
        return cuadros;
      });
      expect(con, `ganan ${n}, son ${miran}, logo de ${p}`).toEqual(sin);
    }
    expect(van).toBeGreaterThan(14);
  });

  it("en el golpe no se ve, y antes del segundo ya está, entera y en su lugar", () => {
    const s = sala();
    anotarPancarta(() => crearPancarta(tela()));
    s.fiesta.preparar(POCOS, ["termo"]);
    for (let i = 0; i < 300; i++) s.fiesta.cuadro(POSE)?.();
    // La placa ya la conoce de antes: el cuadro del golpe no la carga.
    const antes = s.laTela();
    expect(antes).toBeDefined();
    seVe.mockClear();
    s.fiesta.empezar(ganan(1), "sapo");
    s.pinta(0, TELE);
    expect(s.laTela()).toBe(antes);
    expect(puesta(s)).toBe(false);
    s.pinta(0.4, TELE);
    expect(puesta(s)).toBe(false);
    s.pinta(0.9, TELE);
    expect(puesta(s)).toBe(true);
    const ya = mirar(s, 2, TELE), luego = mirar(s, 9, TELE);
    expect(seVe.mock.calls).toEqual([[true]]);
    for (const c of [ya, luego]) {
      expect(c.x0).toBeGreaterThan(0);
      expect(c.y0).toBeGreaterThan(0);
      // De la pantalla ocupa cerca de un quinto, y está atrás de quien ganó o a su costado, del lado donde no tiene su premio.
      expect((c.x1 - c.x0) / 1920).toBeGreaterThan(0.18);
      expect(c.x1).toBeGreaterThan(700);
      expect(c.x1).toBeLessThan(1150);
    }
  });

  it("con 1, 2, 3, 6 y 10 que ganan queda por encima de sus cabezas, y no toca el título", () => {
    for (const n of [1, 2, 3, 6, 10]) {
      const en = n > 1 ? VARIAS : TELE, titulo = { x: 0, y: 0, w: 640, h: 166 }, s = sala();
      anotarPancarta(() => crearPancarta(tela(3, n > 1 ? [titulo] : [])));
      s.fiesta.preparar(NOMBRES.slice(0, n + 5), ganan(n).map((g) => g.premio));
      s.fiesta.empezar(ganan(n), "sapo");
      s.pinta(1.4, en);
      const c = mirar(s, 4, en), podio = Math.min(...s.fiesta.podios().map((p) => p.y));
      expect(c.y0, `${n}`).toBeGreaterThan(0);
      if (n > 1) expect(c.x0, `${n}`).toBeGreaterThan(640);
      // Todo el cuerpo de quien está más arriba entra debajo del logo.
      expect(podio - c.y1, `${n}`).toBeGreaterThan(n > 1 ? 80 : 300);
    }
  });

  it("entran todos, y la cara de nadie queda detrás de la tela, tampoco cuando la cámara gira", () => {
    let van = 0;
    for (const [pantalla, en] of Object.entries({ tele: TELE, celular: { W: 390, H: 844, libre: { x: 0, y: 64, w: 390, h: 410 } } })) for (const n of [2, 6, 12, 38, 60]) for (const g of [1, 3]) for (const logo of [3, 0.75]) {
      const retrato = en.H > en.W, podio = podiosDe(g, porFilaDe(g, retrato), separaDe(g, retrato)), y = Math.max(...podio.map((p) => p.y)), ventana = en.H / (en.libre.h * 0.97), aspecto = (ventana * en.libre.w * 0.97) / en.H, p = crearPancarta(tela(logo));
      const minimo = g === 1 ? 79 : 2 * Math.max(...podio.map((x) => Math.abs(x.x))) + separaDe(g, retrato) + 13;
      const pedir = (base: number, cajas?: (alto: number) => readonly CajaVista[], limite?: Limite) => tribunaDe(n, { base, minimo, ventana, aspecto, tope: Infinity, elevacion: 0.16, podio, conPremio: true, pancarta: cajas, limite });
      const t = p.acomodar(en, { base: Math.max(y + 91, minimo / aspecto), techo: y + techoDelPremio(g), ...alLado(g, y), podio, elevacion: 0.16, vuelta: g > 1 ? 0.07 : 0.22, gente: null }, pedir), donde = p.enPantalla(t.alto), dice = `${pantalla}, ${n} miran y ganan ${g}, logo de ${logo}`;
      expect(t.lugares, dice).toHaveLength(n);
      // Y quien ganó se ve igual de grande.
      expect(t.alto, dice).toBe(pedir(Math.max(y + 91, minimo / aspecto)).alto);
      p.dispose();
      if (!donde) continue;
      van++;
      // En el medio, y cuando la cámara más giró para cada lado.
      for (const tau of [1.4, 1.4 + Math.PI / 0.48, 1.4 + (3 * Math.PI) / 0.48]) {
        const toma = tomaDe(tau, en, t, { elevacion: 0.16, vuelta: g > 1 ? 0.07 : 0.22 }), c = new PerspectiveCamera((toma.fov * 180) / Math.PI, en.W / en.H, 0.5, 4000), v = new Vector3();
        c.position.set(toma.pos.x, toma.pos.y, toma.pos.z);
        c.lookAt(toma.mira.x, toma.mira.y, toma.mira.z);
        c.setViewOffset(en.W, en.H, -toma.corre[0], -toma.corre[1], en.W, en.H);
        c.updateMatrixWorld();
        // Sus puntas en su plano, de frente, y de ahí a esta cámara.
        const s = (en.libre.h * 0.97) / t.alto, frente = (px: number, py: number) => alPlano((px - en.libre.x - en.libre.w / 2) / s, t.alto / 2 - 11 - (py - en.libre.y - en.libre.h / 2) / s, donde.z, { alto: t.alto, lejos: lejosDe(t.alto, en.H, en.libre.h), elevacion: 0.16 });
        const puntas = [[donde.x0, donde.y0], [donde.x1, donde.y0], [donde.x0, donde.y1], [donde.x1, donde.y1]].map(([px = 0, py = 0]) => { const q = frente(px, py), a = v.set(q.x, q.y, donde.z).project(c); return [((a.x + 1) / 2) * en.W, ((1 - a.y) / 2) * en.H] as const; });
        const [x0, x1, y0, y1] = [Math.max(puntas[0]![0], puntas[2]![0]), Math.min(puntas[1]![0], puntas[3]![0]), Math.max(puntas[0]![1], puntas[1]![1]), Math.min(puntas[2]![1], puntas[3]![1])];
        for (const l of t.lugares) {
          if (l.z > donde.z) continue;
          const a = v.set(l.x, l.y + 43 * l.talla, l.z).project(c), x = ((a.x + 1) / 2) * en.W, yy = ((1 - a.y) / 2) * en.H, cara = 11 * l.talla * s;
          expect(x + cara > x0 && x - cara < x1 && yy > y0 && yy < y1, `${dice}, a los ${tau.toFixed(1)}: ${x.toFixed()} ${yy.toFixed()}`).toBe(false);
        }
      }
    }
    expect(van).toBeGreaterThan(16);
  });

  it("en un mundo angosto, como el de la carrera, no falta nadie de los que miran, y nadie se ve más chico por la marca", () => {
    let van = 0;
    for (const [pantalla, en] of Object.entries({ tele: TELE, varias: VARIAS, celular: { W: 390, H: 844, libre: { x: 0, y: 100, w: 390, h: 374 } } })) for (const tope of [401, 260, 190]) for (const n of [2, 6, 12, 24, 40, 60, 100]) for (const g of [1, 3]) for (const p of [3, 1]) {
      const retrato = en.H > en.W, podio = podiosDe(g, porFilaDe(g, retrato), separaDe(g, retrato)), y = Math.max(...podio.map((q) => q.y)), ventana = en.H / (en.libre.h * 0.97), aspecto = en.libre.w / en.libre.h, minimo = g === 1 ? 79 : 2 * Math.max(...podio.map((x) => Math.abs(x.x))) + separaDe(g, retrato) + 13, base = Math.max(y + 91, minimo / aspecto), pancarta = crearPancarta(tela(p));
      const pedir = (alto: number, cajas?: (alto: number) => readonly CajaVista[], limite?: Limite) => tribunaDe(n, { base: alto, minimo, ventana, aspecto, tope, elevacion: 0.16, podio, conPremio: true, pancarta: cajas, limite });
      const t = pancarta.acomodar(en, { base, techo: y + techoDelPremio(g), ...alLado(g, y), podio, elevacion: 0.16, vuelta: 0.07, gente: null }, pedir), sin = pedir(base), dice = `${pantalla}, mundo de ${tope}, ${n} miran, ganan ${g}, logo de ${p}`;
      const mide = (q: typeof t): number => Math.min(...q.lugares.map((l) => l.talla)) / q.alto;
      expect(t.lugares.length, dice).toBe(sin.lugares.length);
      if (sin.lugares.length) expect(mide(t) / mide(sin), dice).toBeGreaterThanOrEqual(0.998);
      // Y quien ganó se ve igual de grande.
      expect(t.alto, dice).toBe(sin.alto);
      if (pancarta.enPantalla(t.alto)) van++;
      pancarta.dispose();
    }
    // Y la marca sigue saliendo donde hay lugar. Donde no, queda la placa de la tarima, con el cartelito.
    expect(van).toBeGreaterThan(40);
  });

  it("con la lista de quienes ganaron a todo el alto, detrás de su velo no queda: vuelve el cartelito, y al girar la pantalla sale otra vez", () => {
    const s = sala();
    let tapada = false;
    anotarPancarta(() => crearPancarta({ ...tela(), tapada: () => tapada }));
    s.fiesta.preparar(NOMBRES, ganan(10).map((g) => g.premio));
    s.fiesta.empezar(ganan(10), "sapo");
    seVe.mockClear();
    s.pinta(4, VARIAS);
    tapada = true;
    s.pinta(4.1, VARIAS);
    expect(s.laTela()!.parent!.visible).toBe(false);
    tapada = false;
    s.pinta(4.2, VARIAS);
    expect(s.laTela()!.parent!.visible).toBe(true);
    expect(seVe.mock.calls).toEqual([[true], [false], [true]]);
  });

  it("si la marca no entra, el juego se entera, y la cámara gira como siempre en los dos casos", () => {
    const pos = (minimo: number | null): { camara: number[]; dijo: boolean[] } => {
      const dijo: boolean[] = [], s = sala({ fiesta: () => ({ lugar: { x: 0, y: 0, z: 0, giro: 0, alto: 56 }, conPancarta: (si) => void dijo.push(si) }) });
      anotarPancarta(minimo === null ? null : () => crearPancarta({ ...tela(), minimo: () => minimo }));
      s.fiesta.preparar(POCOS, ["termo"]);
      s.fiesta.empezar(ganan(1), "sapo");
      for (const t of [0, 1, 5]) s.pinta(t, TELE);
      return { camara: [...s.camara.matrixWorld.elements], dijo };
    }, sin = pos(null), noEntra = pos(9999), entra = pos(0);
    expect(noEntra.camara).toEqual(sin.camara);
    expect([sin.dijo.length, noEntra.dijo.at(-1), entra.dijo.at(-1)]).toEqual([0, false, true]);
    expect(entra.camara).toEqual(sin.camara);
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
      const puntos: (readonly [number, number])[] = [];
      for (let t = 2.6; t < 6.6; t += 0.1) {
        s.pinta(t, n > 1 ? VARIAS : TELE);
        const suyo = s.suyo().children.find((o) => o.visible && (o as Mesh).geometry && Math.abs(o.scale.x - 1) > 0.01 && o.position.x > 0 && o.position.x < 34 && o.position.y > podio + 30) as Mesh | undefined;
        if (!suyo) continue;
        suyo.updateMatrix();
        const p = suyo.geometry.getAttribute("position") as BufferAttribute;
        for (let i = 0; i < p.count; i += 5) {
          v.set(p.getX(i), p.getY(i), p.getZ(i)).applyMatrix4(suyo.matrix);
          arriba = Math.max(arriba, v.y - podio);
          puntos.push([v.x, v.y]);
        }
      }
      expect(arriba, premio).toBeGreaterThan(55);
      const en = n > 1 ? VARIAS : TELE, o = { W: en.W, H: en.H, libre: en.libre, estorbos: [], techo: podio + techoDelPremio(n), ...alLado(n, podio), ...(n > 1 ? {} : { minimo: 78 }), ganan: n, p: 3 };
      // Con la cámara donde estaba, y con la que ya se había alejado por la gente: ahí la tela entra arriba del premio.
      for (const lejos of [1, 1.26]) {
        const t = telaCon((podio + 91) * lejos, o)!, aire = (BORDE + AIRE.ancha) * (t.y1 - t.y0);
        expect(puntos.filter(([x, y]) => x > t.x0 + aire && x < t.x1 - aire && y > t.y0 + aire), `${premio}, ganan ${n}, desde ${lejos}`).toEqual([]);
        if (n === 1) expect(t.y0 < o.techo).toBe(lejos === 1);
      }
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
    s.fiesta.preparar(POCOS, ["termo"]);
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
    expect(puesta(s)).toBe(true);
  });

  it("mientras se ve se avisa, y al girar el celular, si ya no entra, vuelve el cartelito. Al cerrar, también", () => {
    const s = sala(), alto: Encuadre = { W: 390, H: 844, libre: { x: 0, y: 100, w: 390, h: 374 } }, acostado: Encuadre = { W: 844, H: 390, libre: { x: 17, y: 5, w: 810, h: 220 } };
    // En el acostado, el cartelito es más grande que lo que entra en la tela.
    anotarPancarta(() => crearPancarta({ ...tela(3), minimo: (W, H) => (W > H ? 40 : 28) }));
    s.fiesta.preparar(NOMBRES.slice(0, 3), ["termo"]);
    s.fiesta.empezar(ganan(1), "sapo");
    seVe.mockClear();
    s.pinta(0.2, alto);
    expect(seVe).not.toHaveBeenCalled();
    s.pinta(3, alto);
    expect(seVe.mock.calls).toEqual([[true]]);
    s.pinta(4, acostado);
    expect(puesta(s)).toBe(false);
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
      s.fiesta.preparar(NOMBRES.slice(0, n + 5), ganan(n).map((g) => g.premio));
      s.fiesta.empezar(ganan(n), "sapo");
      s.pinta(tarde + 0.45, en);
      expect(puesta(s), `${n}, antes`).toBe(false);
      const llega = mirar(s, tarde + 0.88, en), quieta = mirar(s, tarde + 2, en);
      expect(puesta(s), `${n}, después`).toBe(true);
      expect(Math.abs(llega.y1 - quieta.y1), `${n}`).toBeLessThan(60);
      // Con los de toda la noche ya estaba puesta.
      s.fiesta.reunir(ganan(n));
      s.pinta(0, en);
      expect(puesta(s), `${n}, todos juntos`).toBe(true);
    }
  });

  it("al bajar no atraviesa a nadie de los que miran, ni pasa por los escalones", () => {
    let cerca = 0;
    for (const n of [6, 12, 24, 40, 60]) for (const g of [1, 3, 10]) for (const en of [TELE, VARIAS]) {
      const podio = podiosDe(g, porFilaDe(g, false), separaDe(g, false)), y = Math.max(...podio.map((p) => p.y)), ventana = en.H / (en.libre.h * 0.97), aspecto = en.libre.w / en.libre.h, minimo = g === 1 ? 79 : 2 * Math.max(...podio.map((x) => Math.abs(x.x))) + separaDe(g, false) + 13, p = crearPancarta(tela(3)), tarde = tardaEnSubir(0, g);
      const pedir = (base: number, cajas?: (alto: number) => readonly CajaVista[], limite?: Limite) => tribunaDe(n, { base, minimo, ventana, aspecto, tope: Infinity, elevacion: 0.16, podio, conPremio: true, pancarta: cajas, limite });
      const t = p.acomodar(en, { base: Math.max(y + 91, minimo / aspecto), techo: y + techoDelPremio(g), ...alLado(g, y), podio, elevacion: 0.16, vuelta: g > 1 ? 0.07 : 0.22, gente: null }, pedir), donde = p.enPantalla(t.alto);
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

  it("ya puesta, los botones que llegan unos puntos más altos no la sacan ni corren a nadie, y si se mueve lo de arriba se busca de nuevo", () => {
    let van = 0;
    for (const pantalla of [{ W: 390, H: 844, libre: { x: 0, y: 130, w: 390, h: 400 } }, VARIAS]) for (const n of [2, 6, 12, 20]) for (const logo of [3, 1]) {
      const retrato = pantalla.H > pantalla.W, { y: arriba, h: entero } = pantalla.libre, con = (menos: number): Encuadre => ({ ...pantalla, libre: { ...pantalla.libre, h: entero - menos } }), podio = podiosDe(3, porFilaDe(3, retrato), separaDe(3, retrato)), alto = Math.max(...podio.map((p) => p.y)), minimo = 2 * Math.max(...podio.map((x) => Math.abs(x.x))) + separaDe(3, retrato) + 13;
      let titulo: CajaEnPantalla = { x: 0, y: 0, w: pantalla.W, h: arriba - 10 };
      const p = crearPancarta({ ...tela(logo), estorbos: () => [titulo] }), poner = (en: Encuadre) => {
        const ventana = en.H / (en.libre.h * 0.97), aspecto = (ventana * en.libre.w * 0.97) / en.H;
        const t = p.acomodar(en, { base: Math.max(alto + 91, minimo / aspecto), techo: alto + techoDelPremio(3), podio, elevacion: 0.16, vuelta: 0.07, gente: null }, (base, cajas, limite) => tribunaDe(n, { base, minimo, ventana, aspecto, tope: Infinity, elevacion: 0.16, podio, conPremio: true, pancarta: cajas, limite }));
        p.pintar(9, { alto: t.alto, elevacion: 0.16, quieta: true, tarimas: [] });
        return t;
      };
      const antes = poner(con(0));
      if (!p.enPantalla(antes.alto)) continue;
      van++;
      const dice = `${pantalla.W}, ${n} personas, logo de ${logo}`, entera = p.enPantalla(antes.alto)!, despues = poner(con(12)), queda = p.enPantalla(despues.alto);
      expect(despues, dice).toBe(antes);
      expect(queda?.y0, dice).toBeGreaterThan(arriba - 10);
      // Sigue a la cámara, que se alejó apenas.
      expect(queda!.x1 - queda!.x0, dice).toBeCloseTo(((entera.x1 - entera.x0) * (entero - 12)) / entero, 3);
      // Un título que ahora llega más abajo ya la tocaría.
      titulo = { ...titulo, h: queda!.y0 + 6 };
      const otra = poner(con(12)), nueva = p.enPantalla(otra.alto);
      expect(otra, dice).not.toBe(antes);
      if (nueva) expect(nueva.y0, dice).toBeGreaterThanOrEqual(titulo.h);
      p.dispose();
    }
    expect(van).toBeGreaterThan(1);
  });

  it("la tierra se junta en el piso y no baja con el palo", () => {
    const p = crearPancarta(tela(3)), podio = podiosDe(1);
    const t = p.acomodar(TELE, { base: 102, techo: 89, ...alLado(1, 11), podio, elevacion: 0.16, vuelta: 0.07, gente: null }, (alto) => ({ lugares: [], gradas: [], alto, ancho: 300 })), palos = p.grupo.children[0] as Mesh, q = palos.geometry.getAttribute("position") as BufferAttribute;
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
      const una = crearPancarta({ ...tela(p), placa: { x: 0.1, y: 0.1, w: 0.8, h: 0.8 } }), podio = podiosDe(1), t = una.acomodar(en, { base: 102, techo: 89, ...alLado(1, 11), podio, elevacion: 0.16, vuelta: 0.07, gente: null }, (a) => ({ lugares: [], gradas: [], alto: a, ancho: 300 }));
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

  it("donde la tela no entra, la placa de la tarima va igual, los palos no, y sigue el cartelito", () => {
    const s = sala();
    anotarPancarta(() => crearPancarta({ ...tela(3), minimo: () => 9999 }));
    s.fiesta.preparar(NOMBRES, ["termo"]);
    s.fiesta.empezar(ganan(1), "sapo");
    seVe.mockClear();
    const ys = (): number[] => {
      const q = s.laTela()!.geometry.getAttribute("position") as BufferAttribute;
      return Array.from({ length: q.count }, (_, i) => q.getY(i));
    };
    s.pinta(0.1, TELE);
    expect(s.laTela()!.parent!.visible).toBe(false);
    s.pinta(3, TELE);
    expect([s.laTela()!.parent!.visible, puesta(s)]).toEqual([true, false]);
    // De la tela, ni un punto a la vista. De la placa, todos en el frente de la tarima.
    expect(Math.max(...ys().slice(0, 175))).toBeLessThan(-100);
    const placa = ys().slice(175).filter((y) => y > -100);
    expect(placa.length).toBeGreaterThan(0);
    expect([Math.min(...placa) > 0, Math.max(...placa) < 11]).toEqual([true, true]);
    expect(seVe).not.toHaveBeenCalled();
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
      const t = p.acomodar(en, { base: Math.max(y + 91, minimo / aspecto), techo: y + techoDelPremio(g), ...alLado(g, y), podio, elevacion: 0.16, vuelta: g > 1 ? 0.07 : 0.22, gente: null }, pedir), palos = suyas!(t.alto).flatMap((c) => c.palo ?? []);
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
      pancarta.acomodar(en, { base: Math.max(y + 91, (minimo * 374) / 390), techo: y + techoDelPremio(g), ...alLado(g, y), podio, elevacion: 0.16, vuelta: g > 1 ? 0.07 : 0.22, gente: null }, (base, cajas, limite) => {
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
  /** A cuántos les queda detrás de la tela la cara, el pelo o la punta del gorro en ese momento, con la cámara de ese cuadro. */
  const tapadas = (s: ReturnType<typeof sala>, atras: readonly { x: number; y: number; z: number }[], tau: number, en: Encuadre): number => {
    s.fiesta.hora(tau, en);
    const deshacer = s.fiesta.cuadro(POSE), c = enPantalla(s, en), v = new Vector3();
    const cuantas = !puesta(s) ? 0 : atras.filter(({ x, y, z }) => [43, 57, 65].some((alto) => {
      v.set(x, y + alto, z).project(s.camara);
      const X = ((v.x + 1) / 2) * en.W, Y = ((1 - v.y) / 2) * en.H;
      return z < -34 && X > c.x0 && X < c.x1 && Y > c.y0 && Y < c.y1;
    })).length;
    deshacer?.();
    return cuantas;
  };
  /** Desde qué alto miraría la cámara de ese juego si se quedara en la de siempre. */
  const alturaSinBuscar = (vista: ConFiesta, en: Encuadre, n: number): number => {
    const s = sala({ ...vista, fiesta: (o) => ({ ...vista.fiesta!(o)!, buscaLaAltura: false }) });
    s.fiesta.preparar(NOMBRES_DE_MAS.slice(0, n), ["termo"]);
    s.fiesta.empezar(ganan(1), "sapo");
    for (let t = 0; t < 2.6; t += 1 / 30) s.pinta(t, en);
    const alto = s.camara.matrixWorld.elements[13]!;
    s.fiesta.soltar();
    abiertas.pop();
    return alto;
  };
  const filas = (cuantas: number, desde: number, sube: number) => Array.from({ length: cuantas }, (_, f) => Array.from({ length: 9 }, (_, i) => ({ x: 34 * (i - 4), y: desde + f * sube, z: -90 - 40 * f }))).flat();

  it("no le tapa la cara ni le corta la coronilla a nadie, en un televisor ni en un celular, mientras la cámara gira", () => {
    for (const [dice, en] of [["tele", TELE], ["celular", CEL]] as const) for (const atras of [filas(1, 0, 0), filas(3, 0, 30), filas(3, 40, 45), [{ x: 0, y: 55, z: -120 }], [{ x: -40, y: 60, z: -150 }]]) {
      const s = abrir(atras, en);
      for (const tau of [0.9, 1.4, 4, 8, 14]) expect(tapadas(s, atras, tau, en), `${dice}, ${atras.length}, ${tau}`).toBe(0);
      s.fiesta.soltar();
      abiertas.pop();
    }
  });

  it("con la gente abajo va, y con todos a su altura queda el cartelito", () => {
    const abajo = abrir(filas(1, 0, 0), TELE, 50), llenas = abrir(filas(4, 40, 30), TELE, 50);
    abajo.pinta(3, TELE);
    llenas.pinta(3, TELE);
    expect(puesta(abajo)).toBe(true);
    expect(puesta(llenas)).toBe(false);
  });

  it("la cámara busca su altura igual que sin la marca, cuadro por cuadro, y la tela se acomoda a ella sin taparle la cara a nadie", () => {
    let van = 0, cambia = 0;
    for (const [dice, en] of [["compu", { W: 1366, H: 768, libre: { x: 27, y: 9, w: 1311, h: 530 } }], ["tele", TELE], ["celular", CEL]] as const) for (const n of [5, 11, 18, 24, 40]) {
      // La gente del Trompo en sus gradas, como la da su vista.
      const u = 0.62 / 56, tam = altoDePersona(n) / 0.62, atras = Array.from({ length: n - 1 }, (_, i) => { const l = sitioDe(i, n, en.H > en.W); return { x: l.x / u, y: l.y / u, z: (l.z - 0.5) / u }; });
      const vista: ConFiesta = { conSuGente: true, fiesta: () => ({ lugar: { x: 0, y: 0, z: 0, giro: 0, alto: 56 }, buscaLaAltura: true, gente: { donde: (i) => (atras[i - 1] ? { ...atras[i - 1]!, giro: 0, alto: 56 * tam } : null), sacar: () => undefined } }) };
      const [sin, con] = [false, true].map((marca) => {
        const s = sala(vista), v = new Vector3(), camaras: number[][] = [];
        anotarPancarta(marca ? () => crearPancarta(tela(3)) : null);
        s.fiesta.preparar(NOMBRES_DE_MAS.slice(0, n), ["termo"]);
        s.fiesta.empezar(ganan(1), "sapo");
        for (let t = 0; t < 2.6; t += 1 / 30) {
          s.fiesta.hora(t, en);
          const deshacer = s.fiesta.cuadro(POSE);
          camaras.push([...s.camara.matrixWorld.elements, ...s.camara.projectionMatrix.elements]);
          if (marca && puesta(s) && t > 0.95) {
            const c = enPantalla(s, en), detras = atras.filter(({ x, y, z }) => [43, 57].some((alto) => {
              v.set(x, y + alto * tam, z).project(s.camara);
              const X = ((v.x + 1) / 2) * en.W, Y = ((1 - v.y) / 2) * en.H;
              return z < -34 && X > c.x0 && X < c.x1 && Y > c.y0 && Y < c.y1;
            }));
            expect(detras, `${dice}, son ${n}, a los ${t.toFixed(2)}`).toEqual([]);
            if (t > 2.5) van++;
          }
          deshacer?.();
        }
        s.fiesta.soltar();
        abiertas.pop();
        return camaras;
      });
      expect(con, `${dice}, son ${n}`).toEqual(sin);
      cambia += +(Math.abs(sin!.at(-1)![13]! - alturaSinBuscar(vista, en, n)) > 1);
    }
    // Y mira de verdad: la tela sale en varias, y en varias la cámara había elegido otra altura.
    expect([van > 4, cambia > 4], `${van} y ${cambia}`).toEqual([true, true]);
  });

  it("si el aparato tarda en saber desde qué altura mira, la tela espera y no cambia de lugar a la vista", () => {
    const n = 18, u = 0.62 / 56, tam = altoDePersona(n) / 0.62, s = sala({ conSuGente: true, fiesta: () => ({ lugar: { x: 0, y: 0, z: 0, giro: 0, alto: 56 }, buscaLaAltura: true, gente: { donde: (i) => { const l = sitioDe(i - 1, n, false); return { x: l.x / u, y: l.y / u, z: (l.z - 0.5) / u, giro: 0, alto: 56 * tam }; }, sacar: () => undefined } }) });
    anotarPancarta(() => crearPancarta(tela(3)));
    s.fiesta.preparar(NOMBRES_DE_MAS.slice(0, n), ["termo"]);
    s.fiesta.empezar(ganan(1), "sapo");
    const lugares = new Set<string>();
    // Diez cuadros por segundo: la busca termina pasado el segundo.
    for (let t = 0; t < 4; t += 0.1) {
      s.pinta(t, TELE);
      if (!puesta(s)) continue;
      const p = s.laTela()!.geometry.getAttribute("position") as BufferAttribute;
      lugares.add([p.getX(0), p.getX(24)].map((x) => x.toFixed(2)).join());
    }
    expect(lugares.size).toBe(1);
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

describe("si algo de la marca falla, la fiesta sigue", () => {
  const falla = (): never => {
    throw new Error("rota");
  };
  /** Los cuadros de una fiesta entera, con la cámara y el nombre de cada quien. */
  const fiestaCon = (hace: (() => ReturnType<typeof crearPancarta>) | null, n: number, en: Encuadre): { cuadros: unknown[]; s: ReturnType<typeof sala> } => {
    const s = sala();
    anotarPancarta(hace);
    s.fiesta.preparar(NOMBRES, ganan(n).map((g) => g.premio));
    for (let i = 0; i < 40; i++) s.fiesta.cuadro(POSE)?.();
    s.fiesta.empezar(ganan(n), "sapo");
    return { s, cuadros: [0, 0.5, 0.9, 1.2, 4, 7.9].map((t) => {
      s.fiesta.hora(t, en);
      const deshacer = s.fiesta.cuadro(POSE), ve = [...s.camara.matrixWorld.elements];
      deshacer?.();
      return { ve, podios: s.fiesta.podios() };
    }) };
  };

  it("al armarla, al buscarle lugar o al pintarla: los cuadros son los de sin marca, no queda nada suyo a la vista y vuelve el cartelito", () => {
    const avisa = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    for (const [n, en] of [[1, TELE], [3, VARIAS]] as const) {
      const { cuadros: sin } = fiestaCon(null, n, en);
      let veces = 0;
      const rotas: Record<string, () => ReturnType<typeof crearPancarta>> = {
        "al armarla": falla,
        "al buscarle lugar": () => crearPancarta({ ...tela(), estorbos: falla }),
        "al pintar el primer cuadro": () => crearPancarta({ ...tela(), tapada: falla }),
        "a la mitad, ya a la vista": () => ((veces = 0), crearPancarta({ ...tela(), tapada: () => (++veces > 2 ? falla() : false) })),
        "al preguntar dónde quedó": () => ({ ...crearPancarta(tela()), enPantalla: falla }),
      };
      for (const [cual, hace] of Object.entries(rotas)) {
        seVe.mockClear();
        avisa.mockClear();
        const { cuadros, s } = fiestaCon(hace, n, en);
        expect(cuadros, `${cual}, ganan ${n}`).toEqual(sin);
        expect(s.laTela()?.parent?.visible ?? false, cual).toBe(false);
        // Un solo aviso: no se prueba otra vez en cada cuadro.
        expect(avisa, cual).toHaveBeenCalledTimes(1);
        if (seVe.mock.calls.length) expect(seVe.mock.lastCall, cual).toEqual([false]);
      }
    }
  });
});
