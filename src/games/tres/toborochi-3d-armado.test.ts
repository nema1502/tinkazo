import { Color, Group, type InstancedMesh, Matrix4, Mesh, PerspectiveCamera, Raycaster, Scene, Texture, Vector3, type Material, type Object3D, type ShaderMaterial } from "three";
import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Clave } from "../../personajes/clave";
import { clavesDeLista } from "../../personajes/lista";
import { clavesDePersonas } from "../../quien-es-quien";
import { disposicion, geoDe, puntoDe } from "../pixi/toborochi-arbol";
import { personas, prepararPersonas } from "../pixi/toborochi-personas";
import { abrirPrevia } from "../previa";
import { unaPorPrograma } from "./armado";
import { aplicarPose, crearMapa, type PerfilMapa, type Pose3D } from "./camara";
import { moldesGuardados } from "./gente/gente";
import { Basura, type Motor3D } from "./motor";
import { fabrica } from "./toborochi-3d";
import { crearFiesta } from "./toborochi-3d-fiesta";
import { moldearDeAPoco, prepararGente } from "./toborochi-3d-moldes";
import { entradaVacia, type EntradaToborochi } from "./toborochi-3d-mapa";

/** Cuántas veces se moldeó el cuerpo de alguien. */
const moldeados = vi.hoisted(() => ({ cuerpos: 0 }));
vi.mock("./gente/ropa", async (original) => {
  const real = await original<typeof import("./gente/ropa")>();
  return { ...real, moldearCuerpo: (...a: Parameters<typeof real.moldearCuerpo>) => (moldeados.cuerpos++, real.moldearCuerpo(...a)) };
});

/**
 * El mundo del Toborochi entero, sin placa de video. Se arma otra vez cada vez que cambia el tamaño de la pantalla: lo de antes
 * tiene que irse de la memoria, con su gente, su colibrí y su fiesta.
 */

type Nivel = "alta" | "media" | "baja" | "minima";
/** Lo último que un juego le dio al motor para verse de cerca en la viñeta. */
let deCerca: Parameters<Motor3D["conVineta"]>[0] | null = null;
function motorDePrueba(nivel: Nivel): Motor3D {
  const escena = new Scene(), camara = new PerspectiveCamera();
  return {
    escena, camara, basura: new Basura(), tema: "oscuro", auditoria: null,
    ajustes: { nivel, pixelRatio: 1, sombras: "no", particulas: nivel === "alta" ? 1 : 0.25, antialias: false },
    renderer: { compile: () => undefined, info: { render: { calls: 0, triangles: 0 } } },
    alCambiarNivel: () => undefined,
    conVineta: (o: typeof deCerca) => void (deCerca = o),
    pantalla: () => null,
    cuadro(e: EntradaToborochi, p: PerfilMapa, dibujar: (mapa: ReturnType<typeof crearMapa>, pose: Pose3D) => void) {
      const pose: Pose3D = { pos: [0, 0, 10], mira: [0, 0, 0], fov: 0.6, giro: 0 };
      dibujar(crearMapa(p, e.u), pose);
      aplicarPose(camara, pose, e.w / Math.max(1, e.h));
    },
  } as unknown as Motor3D;
}

const N = 12;
function entradaDe(w: number, h: number, n = N): EntradaToborochi {
  const g = geoDe({ w, h, k: h / 720, top: 82, bottom: h - 128 }, n), d = disposicion(n), e = entradaVacia(n, g, clavesDeLista(Array.from({ length: n }, (_, i) => `Persona ${i + 1}`)) as Clave[]);
  d.lugares.forEach((l, i) => {
    const p = puntoDe(g, l);
    Object.assign(e.flores[i]!, { x: p.x, y: p.y, ox: p.x, oy: p.y, escala: 1, u: l.u, v: l.v });
  });
  return Object.assign(e, { t: 5, tQuedan0: 20, quedan: [2, 7] });
}

/** Todo lo que un grupo tiene en la placa: geometrías, materiales, texturas y mallas repetidas. */
function enLaPlaca(raiz: Object3D): Set<{ addEventListener(que: "dispose", f: () => void): void }> {
  const cosas = new Set<{ addEventListener(que: "dispose", f: () => void): void }>();
  raiz.traverse((o) => {
    const m = o as Mesh & { isInstancedMesh?: boolean };
    if (!m.isMesh) return;
    cosas.add(m.geometry as never);
    if (m.isInstancedMesh) cosas.add(m as never);
    for (const x of [m.material, m.customDepthMaterial].flat() as (Material | undefined)[]) {
      if (!x) continue;
      cosas.add(x as never);
      for (const v of Object.values(x)) if (v instanceof Texture) cosas.add(v as never);
    }
  });
  return cosas;
}

describe("al rearmar el mundo no queda nada del anterior", () => {
  it("todo lo que se armó se suelta: el árbol, la gente, el colibrí y la fiesta", () => {
    for (const nivel of ["alta", "baja"] as const) {
      const motor = motorDePrueba(nivel), vista = fabrica(motor, { tema: "oscuro", auditar: false }), mundos = (): Group[] => motor.escena.children.filter((o): o is Group => (o as Group).isGroup);
      const anotadas = (): number => (motor.basura as unknown as { cosas: unknown[] }).cosas.length;
      vista.frame(entradaDe(1366, 768));
      const deBase = anotadas();
      for (const [w, h] of [[390, 844], [1366, 768], [844, 390]] as const) {
        const viejas = enLaPlaca(mundos()[0]!), sueltas = new Set<unknown>();
        expect(viejas.size, nivel).toBeGreaterThan(40);
        for (const x of viejas) x.addEventListener("dispose", () => sueltas.add(x));
        vista.reconstruir?.();
        // Hasta que el mundo nuevo esté armado, el de antes sigue ahí: con él siguen los moldes de la gente.
        expect(sueltas.size, nivel).toBe(0);
        expect(vista.pantallaDe?.(0) ?? null, nivel).toBeNull();
        // Los moldes de la gente quedan hechos: dar vuelta el celular no los hace otra vez.
        const moldes = moldesGuardados();
        expect(moldes, nivel).toBeGreaterThan(10);
        vista.frame(entradaDe(w, h));
        if (h === 768) expect(moldesGuardados(), nivel).toBe(moldes);
        expect(sueltas.size, nivel).toBe(viejas.size);
        expect(mundos(), nivel).toHaveLength(1);
        expect(anotadas(), "lo del motor no crece con cada vuelta").toBe(deBase);
        // De pie hacen falta más moldes, y se hacen de a pocos por cuadro: se dibuja hasta que estén todos.
        for (let k = 0; k < 60; k++) vista.frame(entradaDe(w, h));
      }
      // Con la vista se va todo.
      vista.destruir();
      expect(moldesGuardados()).toBe(0);
    }
  });
});

describe("con la lista cerrada, la gente se prepara antes del sorteo", () => {
  afterEach(() => vi.unstubAllGlobals());
  const nombres = (n: number, de = "Persona"): Clave[] => clavesDeLista(Array.from({ length: n }, (_, i) => `${de} ${i + 1}`)) as Clave[];
  /** La página quieta: cada vuelta corre lo que se pidió para ese momento. Devuelve cuántas piezas se moldearon en cada una. */
  const quieta = (): (() => number[]) => {
    const pedidos: (() => void)[] = [];
    vi.stubGlobal("requestIdleCallback", (f: () => void) => pedidos.push(f));
    return () => {
      const van: number[] = [];
      for (let f = pedidos.shift(); f; f = pedidos.shift()) {
        const antes = moldesGuardados();
        f();
        van.push(moldesGuardados() - antes);
      }
      return van;
    };
  };

  it("de a una persona por vez, y al empezar el juego no queda nada por moldear", () => {
    for (const nivel of ["alta", "media", "baja"] as const) {
      const correr = quieta(), claves = nombres(N);
      prepararGente(claves, nivel);
      expect(moldesGuardados(), "nada en el momento de sellar").toBe(0);
      const pasos = correr();
      expect(Math.max(...pasos), nivel).toBeLessThanOrEqual(3);
      const hechos = moldesGuardados(), vista = fabrica(motorDePrueba(nivel), { tema: "oscuro", auditar: false }), e = entradaDe(1366, 768);
      expect(hechos, nivel).toBeGreaterThan(5);
      for (let k = 0; k < 90; k++) {
        for (const f of e.flores) f.escala = Math.min(1, k / 48);
        e.t = k / 60;
        vista.frame(e);
        expect(moldesGuardados(), `${nivel}, cuadro ${k}`).toBe(hechos);
      }
      vista.destruir();
      expect(moldesGuardados(), nivel).toBe(0);
    }
  });

  it("con doscientas personas se viste a cada una de a poco, y se moldea solo a quienes van a llevar muñeco", () => {
    const lista = Array.from({ length: 200 }, (_, i) => `Persona ${i + 1}`), claves = clavesDePersonas(lista) as Clave[];
    const correr = quieta();
    let hora = 0, dadas: readonly Clave[] | null = null;
    // Cada mirada al reloj cuenta tres milisegundos: así la prueba no depende de la máquina.
    vi.spyOn(performance, "now").mockImplementation(() => (hora += 3));
    prepararPersonas(lista, (c) => (dadas = c));
    expect(dadas, "nada en el momento de sellar").toBeNull();
    expect(correr().length, "en muchas partes").toBeGreaterThan(40);
    expect(dadas).toEqual(claves);
    vi.restoreAllMocks();
    const van = new Map<string, Set<Clave>>();
    for (const nivel of ["alta", "media", "baja"] as const) {
      const pedidas = new Set<string>();
      moldearDeAPoco({ hacer: (c, d) => (c.forEach((x) => pedidas.add(`${d}|${x}`)), true), soltar: () => undefined }, claves, nivel, () => true);
      correr();
      van.set(nivel, new Set([...pedidas].map((x) => x.split("|")[0] as Clave)));
      expect(pedidas.size, nivel).toBe({ alta: 400, media: 128, baja: 64 }[nivel]);
    }
    expect([...van.get("alta")!].sort()).toEqual(["lejos", "muylejos"]);
  });

  it("si el juego empieza o llega otra lista, lo que faltaba no sigue", () => {
    const correr = quieta(), dadas: string[] = [];
    prepararPersonas(["Ana", "Beto"], () => dadas.push("vieja"));
    prepararPersonas(["Ana", "Nora"], () => dadas.push("nueva"));
    correr();
    expect(dadas).toEqual(["nueva"]);
    prepararPersonas(["Beto", "Nora"], () => dadas.push("tarde"));
    expect(personas(["Beto", "Nora"])).toHaveLength(2);
    correr();
    expect(dadas).toEqual(["nueva"]);
  });

  it("si la lista cambia vale la última, y lo que faltaba de la otra no se hace", () => {
    const correr = quieta(), vista = fabrica(motorDePrueba("baja"), { tema: "oscuro", auditar: false });
    prepararGente(nombres(60, "Otra"), "baja");
    prepararGente(nombres(3), "baja");
    correr();
    expect(moldesGuardados()).toBeLessThanOrEqual(9);
    // La que se armó antes de preparar esto no lo suelta al cerrarse: es de la que viene.
    vista.destruir();
    expect(moldesGuardados()).toBeGreaterThan(0);
    fabrica(motorDePrueba("baja"), { tema: "oscuro", auditar: false }).destruir();
    expect(moldesGuardados()).toBe(0);
  });
});

describe("los programas de la placa", () => {
  it("con el título arriba no se piden todos juntos, y en los que se arman de a uno está también lo que todavía no se ve", () => {
    const seVe = (o: Object3D | null): boolean => !o || (o.visible && seVe(o.parent));
    const con = (titulo: boolean): { veces: number; escondidas: number } => {
      const motor = motorDePrueba("media"), compile = vi.fn();
      Object.assign(motor.renderer, { compile });
      abrirPrevia(titulo);
      const vista = fabrica(motor, { tema: "oscuro", auditar: false });
      vista.frame(entradaDe(1366, 768));
      abrirPrevia(false);
      const escondidas = unaPorPrograma(motor.escena).filter((o) => !seVe(o)).length;
      vista.destruir();
      return { veces: compile.mock.calls.length, escondidas };
    };
    expect(con(false).veces).toBe(1);
    const { veces, escondidas } = con(true);
    expect(veces).toBe(0);
    // El colibrí y las rayas del viento recién salen a mitad del show.
    expect(escondidas).toBeGreaterThan(1);
  });
});

describe("alguien de cerca, para la viñeta", () => {
  it("da su flor y su muñeco, y nada de los demás. La cara está más arriba que el medio", () => {
    const vista = fabrica(motorDePrueba("baja"), { tema: "oscuro", auditar: false });
    expect(deCerca?.juego).toBe("toborochi");
    vista.frame(entradaDe(1366, 768));
    const r = deCerca?.retratar(4), suya = r?.piezas.filter((p) => "de" in p) ?? [];
    expect(suya.map((p) => ("de" in p ? [p.desde, p.cuantas] : null))).toEqual([[4, 1], [4, 1], [4, 1]]);
    expect(r?.piezas.filter((p) => "malla" in p)).toHaveLength(1);
    expect([...(r?.mira ?? [NaN]), ...(r?.cara ?? [NaN]), r?.alto].every((x) => Number.isFinite(x))).toBe(true);
    expect(r?.cara[1]).toBeGreaterThan(r?.mira[1] ?? Infinity);
    // Todo lo que puede ir adentro se anuncia antes, para armar sus programas.
    const todas = new Set(deCerca?.todas());
    for (const p of r?.piezas ?? []) expect(todas.has("de" in p ? p.de : p.malla)).toBe(true);
    vista.destruir();
  });
  it("con doscientas personas, quien va sin muñeco se queda con su retrato: nunca se ve su flor sola", () => {
    const n = 200, vista = fabrica(motorDePrueba("media"), { tema: "oscuro", auditar: false }), e = entradaDe(1366, 768, n);
    for (let k = 0; k < 40; k++) vista.frame(e);
    const van = Array.from({ length: n }, (_, i) => deCerca?.retratar(i) ?? null), con = van.filter((r) => r !== null);
    expect(con).toHaveLength(64);
    for (const r of con) expect(r.piezas.filter((p) => "malla" in p)).toHaveLength(1);
    // La primera de la lista puede ser una de las que van sin él: igual se anuncia la malla de las demás.
    const todas = new Set(deCerca?.todas());
    for (const r of con) for (const p of r.piezas) expect(todas.has("de" in p ? p.de : p.malla)).toBe(true);
    vista.destruir();
  });
});

describe("el lugar de quien se fue", () => {
  it("queda marcado en la copa desde que se suelta y para siempre, con un aro vacío y no con otra flor", () => {
    const motor = motorDePrueba("baja"), vista = fabrica(motor, { tema: "oscuro", auditar: false }), e = entradaDe(390, 844);
    vista.frame(e);
    let aros: InstancedMesh | null = null;
    motor.escena.traverse((o) => void (o.userData.figura === "hueco" && (aros = o as InstancedMesh)));
    const m = aros as unknown as InstancedMesh, pos = m.geometry.getAttribute("position"), lugar = (i: number): number[] => {
      const q = new Matrix4();
      m.getMatrixAt(i, q);
      return [q.elements[12]!, q.elements[13]!].map((v) => Math.round(v * 10) / 10);
    };
    // Nadie se fue: no hay ninguno. Y en el medio no tiene nada.
    expect(m.count).toBe(0);
    for (let i = 0; i < pos.count; i++) expect(Math.hypot(pos.getX(i), pos.getY(i))).toBeGreaterThan(0.6);
    const f = e.flores[4]!;
    Object.assign(f, { cae: 0.5, solto: 0.6, y: f.y + 80, px: f.x, py: f.y + 160 });
    vista.frame(e);
    expect(m.count).toBe(1);
    const hueco = lugar(0);
    // Ya en el pasto: el mismo, en el mismo lugar.
    Object.assign(f, { cae: 1, suelo: true, solto: 1.6, hace: 0.3, x: f.px, y: f.py });
    vista.frame(e);
    expect(m.count).toBe(1);
    expect(lugar(0)).toEqual(hueco);
    vista.destruir();
  });
});

describe("la flor vista de atrás", () => {
  it("muestra sus pétalos y no la placa lisa del contorno, que solo se dibuja de frente", () => {
    const motor = motorDePrueba("alta"), vista = fabrica(motor, { tema: "oscuro", auditar: false }), flores: Mesh[] = [];
    vista.frame(entradaDe(1366, 768));
    motor.escena.traverse((o) => void (o.userData.figura === "flor" && flores.push(o as Mesh)));
    /** De qué lados se ve una pieza de la flor: de frente y de espaldas. */
    const seVe = (m: Mesh): boolean[] => [1, -1].map((lado) => {
      const sola = new Mesh(m.geometry, m.material), rayo = new Raycaster();
      return Array.from({ length: 200 }, (_, i) => i).some((i) => {
        const a = i * 2.4, r = 1.05 * Math.sqrt(i / 200);
        rayo.set(new Vector3(Math.cos(a) * r, Math.sin(a) * r, 5 * lado), new Vector3(0, 0, -lado));
        return rayo.intersectObject(sola).length > 0;
      });
    });
    const contorno = flores.filter((m) => m.renderOrder === -6), petalos = flores.filter((m) => m.renderOrder === -7);
    expect(contorno).toHaveLength(1);
    expect(contorno.map(seVe)).toEqual([[true, false]]);
    expect(petalos.map(seVe)).toEqual(petalos.map(() => [true, true]));
    vista.destruir();
  });
});

describe("el resplandor de quien ganó", () => {
  /** Los resplandores prendidos con el golpe ya dado: dónde están y cuánto brillan. */
  const prendidos = (ganan: number[]): { z: number; fuerza: number }[] => {
    const g = geoDe({ w: 1366, h: 768, k: 1.07, top: 82, bottom: 640 }, N), mundo = new Group(), fiesta = crearFiesta(motorDePrueba("alta"), mundo, g, { x: g.cx, z: 0, ancho: 80 }, 1), e = entradaVacia(N, g, []);
    Object.assign(e, { t: 24, tau: 2, ganador: 0, premios: ganan.length });
    e.flores.forEach((f, i) => Object.assign(f, ganan.includes(i) ? { cae: 0, suelo: false, gana: 1 } : { cae: 1, suelo: true, gana: 0 }));
    // La segunda está más atrás que la primera.
    fiesta.cuadro(e, { luz: 1, meceX: () => 0, quien: (i) => ({ x: g.cx + 90 * i, arriba: 400, abajo: 300, z: 60 - 25 * i }) });
    const van: { z: number; fuerza: number }[] = [];
    mundo.traverse((o) => {
      const u = o.visible ? ((o as Mesh).material as ShaderMaterial | undefined)?.uniforms : undefined;
      if (u?.uFuerza) van.push({ z: o.position.z, fuerza: u.uFuerza.value as number });
    });
    return van;
  };
  it("con varios premios queda detrás de todas las personas del árbol y más suave: a la de al lado no le lava la cara", () => {
    const una = prendidos([0]), dos = prendidos([0, 1]);
    expect(una).toHaveLength(1);
    expect(dos).toHaveLength(2);
    // La de más atrás está en 35 y mide 100: la luz va atrás de su cuerpo.
    for (const b of dos) expect(b.z).toBeLessThan(0);
    expect(Math.max(...dos.map((b) => b.fuerza))).toBeLessThan(una[0]!.fuerza * 0.8);
  });
});

describe("los pétalos del aire y el auditor de figuras", () => {
  it("no llevan la marca de una figura que se mide", () => {
    const motor = motorDePrueba("baja"), vista = fabrica(motor, { tema: "claro", auditar: true });
    vista.frame(entradaDe(1366, 768));
    const marcas = new Set<unknown>();
    motor.escena.traverse((o) => void (o.userData.petalos && marcas.add(o.userData.figura)));
    expect([...marcas]).toEqual([undefined]);
    vista.destruir();
  });

  it("el auditor no toma por piso a los muñecos, que se mueven en la placa", () => {
    const motor = motorDePrueba("baja"), vista = fabrica(motor, { tema: "claro", auditar: true });
    vista.frame(entradaDe(1366, 768));
    const gente: Mesh[] = [];
    motor.escena.traverse((o) => void ((o as Mesh).isMesh && (o as Mesh).geometry.getAttribute("hueso") && gente.push(o as Mesh)));
    expect(gente.length, "así se los reconoce").toBeGreaterThan(0);
    expect(readFileSync(new URL("../../../scripts/audit-largadas.mjs", import.meta.url), "utf8")).toMatch(/!o\.geometry\.getAttribute\("hueso"\)\) suelos\.push\(o\)/);
    vista.destruir();
  });
});

describe("al dar vuelta el celular en el medio del sorteo", () => {
  it("a nadie se lo moldea otra vez, y varios avisos seguidos arman el mundo una sola vez", () => {
    const motor = motorDePrueba("alta"), vista = fabrica(motor, { tema: "oscuro", auditar: false });
    const mundo = (): Object3D | undefined => motor.escena.children.find((o) => (o as Group).isGroup);
    moldeados.cuerpos = 0;
    vista.frame(entradaDe(1366, 768));
    const alEmpezar = moldeados.cuerpos;
    expect(alEmpezar).toBeGreaterThan(0);
    // Cambia de tamaño sin que el juego lo avise, y avisado.
    vista.frame(entradaDe(1280, 720));
    const antes = mundo();
    for (let k = 0; k < 3; k++) vista.reconstruir?.();
    expect(mundo()).toBe(antes);
    vista.frame(entradaDe(1366, 768));
    const nuevo = mundo();
    expect(nuevo).not.toBe(antes);
    vista.frame(entradaDe(1366, 768));
    expect(mundo()).toBe(nuevo);
    expect(moldeados.cuerpos).toBe(alEmpezar);
    vista.destruir();
    expect(mundo()).toBeUndefined();
  });

  it("si se cierra con un cambio de tamaño pendiente, no queda nada", () => {
    const motor = motorDePrueba("baja"), vista = fabrica(motor, { tema: "oscuro", auditar: false });
    vista.frame(entradaDe(1366, 768));
    vista.reconstruir?.();
    vista.destruir();
    expect(motor.escena.children.filter((o) => (o as Group).isGroup)).toHaveLength(0);
    expect(moldesGuardados()).toBe(0);
  });
});

describe("el aire en cada calidad", () => {
  it("en un equipo justo el viento lleva pocos pétalos, y en el mínimo no lleva más que en la baja", () => {
    const petalos = (nivel: Nivel): number => {
      const cuenta = (viento: number): number => {
        const motor = motorDePrueba(nivel), vista = fabrica(motor, { tema: "claro", auditar: false }), e = entradaDe(1366, 768);
        let mas = 0;
        for (let k = 0; k <= 30; k++) {
          Object.assign(e, { viento, frente: viento ? -0.2 + (1.4 * k) / 30 : -1, olaJ: viento ? 0 : -1 });
          vista.frame(e);
          motor.escena.traverse((o) => {
            if (o.userData.petalos) mas = Math.max(mas, (o as unknown as { count: number }).count);
          });
        }
        vista.destruir();
        return mas;
      };
      // Los que caen de a poco van siempre: acá se cuentan los que suma la ráfaga.
      return cuenta(0.8) - cuenta(0);
    };
    const [alta, baja, minima] = (["alta", "baja", "minima"] as const).map(petalos) as [number, number, number];
    expect(alta).toBeGreaterThan(20);
    expect(baja).toBeGreaterThan(0);
    expect(baja).toBeLessThanOrEqual(8);
    expect(minima).toBeLessThanOrEqual(baja);
  });
});
