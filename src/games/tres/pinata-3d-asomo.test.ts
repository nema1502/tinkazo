import { PerspectiveCamera, Scene, Vector3, type Mesh, type Object3D } from "three";
import { describe, expect, it, vi } from "vitest";
import type { Motor3D } from "./motor";
import { Basura } from "./motor";
import { PASE } from "../pixi/pinata-plan";
import { seTocan } from "../pixi/pinata-ronda";
import { EN_PENUMBRA } from "../pixi/salida";
import { FILA, LUZ } from "./gente/vinilo";
import { fabricaPinata } from "./pinata-3d";
import type { EntradaPinata } from "./pinata-3d-tipos";

/** Las poses que se pidieron en el último cuadro. */
const pedidas = vi.hoisted(() => [] as string[]);
/** Con qué se le pidió a quien pega, en el último cuadro. */
const como = vi.hoisted(() => ({ pega: null as null | { animo?: string; arregla?: (p: never) => void } }));
/** Y la de cada quien que pega o pegó, en el orden en que toman el palo. */
const deQuien = vi.hoisted(() => new Map<number, string>());
vi.mock("./gente/gente", async (original) => {
  const real = await original<typeof import("./gente/gente")>();
  return { ...real, posar: (...a: Parameters<typeof real.posar>) => {
    pedidas.push(a[1]);
    if (a[1] === "pega") como.pega = (a[4] ?? null) as typeof como.pega;
    if (a[0].malla.userData.figura === "chico") deQuien.set(a[0].malla.parent?.children.filter((x) => x.userData.figura === "chico").indexOf(a[0].malla) ?? -1, a[1]);
    real.posar(...a);
  } };
});

/** El patio sin placa de video. */
function motorDePrueba(): Motor3D {
  const escena = new Scene(), camara = new PerspectiveCamera(), v = new Vector3();
  return {
    escena, camara, basura: new Basura(), tema: "claro", auditoria: null, ajustes: { nivel: "baja", pixelRatio: 1, sombras: "no", particulas: 0.25, antialias: false },
    renderer: { capabilities: { getMaxAnisotropy: () => 1 }, info: { render: { calls: 0, triangles: 0 } } }, alCambiarNivel: () => undefined,
    proyectar: (x: number, y: number, z: number) => ({ ...v.set(x, y, z).project(camara) }),
    cuadro: (_e: unknown, _perfil: unknown, dibujar: (mapa: never, pose: unknown) => void) => dibujar({} as never, { pos: [0, 0, 10], mira: [0, 0, 0], fov: 0.6, giro: 0 }),
  } as unknown as Motor3D;
}

const NOMBRES = ["Ana", "Beto", "Nora", "Luz", "Iván", "Sara", "Teo", "Rita", "Hugo", "Elsa"];
/** La espera antes de que se abra: pega Ana, y faltan Luz y Hugo, que ya están al frente. */
function espera(asoma: EntradaPinata["ronda"]["asoma"]): EntradaPinata {
  const w = 1366, h = 768, k = h / 720, piso = 0.8 * h - 58 * k, x = w / 2, y = piso - 215 * k, faltan = [3, 8], sale = NOMBRES.map((_, i) => (faltan.includes(i) ? -1 : 4 + i * 0.8));
  return {
    t: 15.9, w, h, u: k, cam: { x, y: piso - 140 * k, zoom: 1.12, rot: 0, sacudonX: 0, sacudonY: 0 }, fase: "hits", mundo: { piso, R: 0.12 * h, k, ks: 1.2 * k, top: 40 * k, restY: y },
    olla: { x, y, rot: 0, escX: 1, escY: 1, ver: true, grietas: 4 }, cuerda: { x, y: -200 * k }, chico: { busca: x, vueltas: 3, inclina: 0, mareo: 0, paso: 0, amp: 0, golpe: null },
    ronda: { nombres: NOMBRES, colores: NOMBRES.map(() => 0xe93d9c), pega: 0, estrellas: 1, sale, llega: sale.map((s) => (s < 0 ? -1 : s + 0.6)), faltan, desde: 12, corren: [], luces: [], ritmo: 1, asoma },
    golpes: [], rotura: -1, corona: -3,
  };
}

describe("el dulce que casi sale", () => {
  it("su persona se agarra la cara y nunca hace el gesto de ganar: atajar es salir, y se salvó", () => {
    const poses = (asoma: EntradaPinata["ronda"]["asoma"]): string[] => {
      const vista = fabricaPinata(motorDePrueba(), { tema: "claro", auditar: false });
      vista.frame(espera(asoma));
      pedidas.length = 0;
      vista.frame(espera(asoma));
      return [...pedidas];
    };
    expect(poses(null).length).toBeGreaterThanOrEqual(NOMBRES.length);
    expect(poses(null)).not.toContain("lamenta");
    const van = poses({ quien: 8, cuanto: 0.9 });
    expect(van.filter((x) => x === "lamenta")).toHaveLength(1);
    expect(van).not.toContain("gana");
  });

  it("si es el de quien pega, se sube la venda con la otra mano y mira con susto, sin soltar el palo, y después sigue", () => {
    const motor = motorDePrueba(), vista = fabricaPinata(motor, { tema: "claro", auditar: false });
    const deQuienPega = (): typeof como.pega => como.pega;
    const mirar = (cuanto: number | null): { animo: string | undefined; palo: number; otra: number; venda: number } => {
      const e = espera(cuanto === null ? null : { quien: 8, cuanto });
      como.pega = null;
      vista.frame({ ...e, ronda: { ...e.ronda, pega: 8 } });
      const brazo = (): { mano: [number, number, number] } => ({ mano: [8, 23, 11] }), p = { brazos: [brazo(), brazo()] };
      // Siempre pegando: el palo no se suelta.
      const suyo = deQuienPega();
      expect(suyo).not.toBeNull();
      suyo?.arregla?.(p as never);
      let venda = -1;
      motor.escena.traverse((x) => { if (x.userData.que === "venda") venda = x.position.y; });
      return { animo: suyo?.animo, palo: p.brazos[0]!.mano[1], otra: p.brazos[1]!.mano[1], venda };
    };
    expect(mirar(null)).toEqual({ animo: undefined, palo: 23, otra: 23, venda: 0 });
    const susto = mirar(0.9);
    expect(susto).toMatchObject({ animo: "triste", palo: 23 });
    expect(susto.otra).toBeGreaterThan(33);
    expect(susto.venda).toBeGreaterThan(7);
    expect(mirar(null)).toEqual({ animo: undefined, palo: 23, otra: 23, venda: 0 });
  });
});

describe("cuando a quien pega le cae su dulce, el palo pasa de manos", () => {
  const AT = 10, NADIE = NOMBRES.map(() => -1);
  /** Pega Ana, y con el palo de las 10 le cae su dulce: sigue Sara, que estaba en su lugar. */
  function pase(t: number, parada = false): EntradaPinata {
    const e = espera(null), [w, h] = parada ? [390, 844] : [1366, 768], k = h / 720, piso = 0.8 * h - 58 * k, sale = NADIE.map((s, i) => (i === 0 && t >= AT ? AT : s));
    return { ...e, t, w, h, u: k, cam: { ...e.cam, x: w / 2, y: piso - 140 * k }, mundo: { ...e.mundo, piso, R: Math.min(0.13 * h, 0.12 * w), k, ks: (parada ? 1 : 1.2) * k, restY: piso - 215 * k },
      olla: { ...e.olla, x: w / 2, y: piso - 215 * k }, cuerda: { x: w / 2, y: -200 * k }, chico: { ...e.chico, busca: w / 2 },
      ronda: { ...e.ronda, sale, llega: sale.map((s) => (s < 0 ? -1 : s + 0.6)), faltan: null, pases: [{ at: AT, de: 0, a: 5 }] } };
  }
  const nueva = (hasta: number, parada = false): { motor: Motor3D; vista: ReturnType<typeof fabricaPinata> } => {
    const motor = motorDePrueba(), vista = fabricaPinata(motor, { tema: "claro", auditar: false });
    for (let t = AT - 0.2; t < hasta; t += 0.1) vista.frame(pase(t, parada));
    vista.frame(pase(hasta, parada));
    motor.escena.updateMatrixWorld(true);
    return { motor, vista };
  };
  /** Quienes se ven con su propia malla, y de quién cuelgan el palo y la venda. */
  const chicos = (motor: Motor3D): Mesh[] => {
    const van: Mesh[] = [];
    motor.escena.traverse((x) => { if (x.userData.figura === "chico") van.push(x as Mesh); });
    return van;
  };
  const palo = (motor: Motor3D): Object3D => {
    let p: Object3D | null = null;
    motor.escena.traverse((x) => { if (x.userData.que === "palo") p = x; });
    return p as unknown as Object3D;
  };
  const penumbra = (m: Mesh): number => (m.material as unknown as { userData: { datos: Float32Array } }).userData.datos[(LUZ + 1) * 4] as number;

  it.each([false, true])("quien sigue viene, toma el palo y pega, y quien pegaba se queda con su lugar, en penumbra (parada: %s)", (parada) => {
    const antes = nueva(AT - 0.1, parada), suLugar = antes.vista.dondeEsta(5)!, pegaba = antes.vista.dondeEsta(0)!, [ana, sara] = chicos(antes.motor) as [Mesh, Mesh];
    expect([ana.visible, sara.visible]).toEqual([true, false]);
    expect(palo(antes.motor).parent).toBe(ana);
    // En el medio, el palo no es de nadie: va de una mano a la otra, a la vista.
    const medio = nueva(AT + (PASE.da + PASE.toma) / 2, parada), [a, b] = chicos(medio.motor) as [Mesh, Mesh], p = palo(medio.motor).position;
    expect([a.visible, b.visible]).toEqual([true, true]);
    expect([a, b]).not.toContain(palo(medio.motor).parent);
    expect(p.x).toBeGreaterThan(Math.min(a.position.x, b.position.x) - 60);
    expect(p.x).toBeLessThan(Math.max(a.position.x, b.position.x) + 60);
    const despues = nueva(AT + PASE.enSuLugar + 0.1, parada), [c, d] = chicos(despues.motor) as [Mesh, Mesh], q = despues.vista.dondeEsta(0)!, r = despues.vista.dondeEsta(5)!;
    expect(palo(despues.motor).parent).toBe(d);
    expect(q.x).toBeCloseTo(suLugar.x, 1);
    expect(q.pie).toBeCloseTo(suLugar.pie, 1);
    expect(q.fila).toBe(suLugar.fila);
    expect(Math.abs(r.x - pegaba.x)).toBeLessThan(0.35 * Math.abs(suLugar.x - pegaba.x));
    expect(penumbra(c)).toBeCloseTo(EN_PENUMBRA);
    expect(penumbra(d)).toBe(0);
  });

  // Ana pega con una mano y Nora con la otra: una se para detrás de la piñata y la otra delante.
  it.each([[0, 5], [0, 2], [2, 5], [2, 7]].flatMap(([de, a]) => [[false, 0], [false, 150], [false, -120], [true, 0], [true, 50], [true, -40]].map(([parada, corrida]) => [de as number, a as number, parada as boolean, corrida as number] as const)))("de la %i a la %i (parada: %s, corrida %i): quien viene queda a un paso, entra en la pantalla y no se tocan", (de, a, parada, corrida) => {
    const motor = motorDePrueba(), vista = fabricaPinata(motor, { tema: "claro", auditar: false });
    let juntas = 0;
    for (let t = AT - 0.1; t < AT + PASE.enSuLugar + 0.3; t += 0.02) {
      const e = pase(t, parada), sale = NADIE.map((s, i) => (i === de && t >= AT ? AT : s));
      e.chico.busca += corrida * e.u;
      vista.frame({ ...e, ronda: { ...e.ronda, pega: de, sale, llega: sale.map((s) => (s < 0 ? -1 : s + 0.6)), pases: [{ at: AT, de, a }] } });
      const [deja, toma] = chicos(motor) as [Mesh, Mesh];
      if (!toma.visible) continue;
      const p = deja.position, q = toma.position;
      if (seTocan(p, deja.scale.x, q, toma.scale.x)) juntas++;
      if (t > AT + PASE.llega && t < AT + PASE.toma) {
        expect(Math.hypot(p.x - q.x, p.z - q.z), `a ${(t - AT).toFixed(2)}`).toBeLessThan(150);
        expect(q.x).toBeGreaterThan(parada ? -190 : -430);
      }
    }
    // Un cuadro o dos de roce no se llegan a ver.
    expect(juntas).toBeLessThanOrEqual(2);
  });

  it("nadie se ve dos veces: quien sigue deja de estar en su lugar apenas sale", () => {
    const en = (t: number, i: number): number => nueva(t).vista.dondeEsta(i)!.x, lugar = en(AT - 0.1, 5), entero = Math.abs(en(AT - 0.1, 0) - lugar);
    expect(Math.abs(en(AT + 0.6, 5) - lugar)).toBeGreaterThan(0.3 * entero);
    // Y en su lugar no queda nadie: entre todas las que se dibujan juntas, la suya no está.
    const { motor } = nueva(AT + 0.6);
    let ronda: Mesh | null = null;
    motor.escena.traverse((x) => { if (x.name === "gente") ronda = x as Mesh; });
    // En la lista de esa malla no está quien empezó pegando: Sara es la quinta. Un cuerpo guardado no mide nada.
    const datos = ((ronda as unknown as Mesh).material as unknown as { userData: { datos: Float32Array } }).userData.datos, mide = (j: number): number => Math.hypot(...[0, 1, 2].map((c) => datos[j * FILA * 4 + c] as number));
    expect(mide(4)).toBeLessThan(0.01);
    expect(mide(3)).toBeGreaterThan(0.5);
  });

  it("el dulce le cae en la cabeza, que con la venda no lo ve, y con el palo dado lo toma y se lo queda", () => {
    const poseDeAna = (t: number): string => {
      const { vista } = nueva(t - 0.05);
      deQuien.clear();
      vista.frame(pase(t));
      return deQuien.get(0) ?? "";
    };
    expect(poseDeAna(AT + 0.7)).toBe("pega");
    expect(poseDeAna(AT + PASE.enSuLugar + 0.3)).toBe("sostiene");
  });

  it("se llegue como se llegue, a la misma hora está igual", () => {
    for (const t of [AT + 0.5, AT + 1.05, AT + 1.4, AT + 1.7, AT + 3]) {
      const a = nueva(t).vista, m = motorDePrueba(), b = fabricaPinata(m, { tema: "claro", auditar: false });
      b.frame(pase(t));
      for (const i of [0, 5, 7]) expect(b.dondeEsta(i)?.x, `${i} a ${t}`).toBeCloseTo(a.dondeEsta(i)?.x ?? NaN, 6);
    }
  });
});
