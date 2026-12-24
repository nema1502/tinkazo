import { Matrix4, PerspectiveCamera, Scene, Vector3, type Mesh, type InstancedMesh } from "three";
import { afterEach, describe, expect, it } from "vitest";
import { ALTO, ASIENTO, moldesGuardados } from "../tres/gente/gente";
import { FILA } from "../tres/gente/vinilo";
import { clavesDePersonas } from "../../quien-es-quien";
import { crearGentio } from "../../ui/show/gentio";
import { TALLA, clavesDe, comiendo, crearJinetes, seQuedaAca, type PlanDeLaGente } from "./carrera-3d-jinetes";
import { crearTropilla, type RigLlama } from "./carrera-3d-llama";
import { ZC, type Corredora3D, type Quienes3D } from "./carrera-3d-mapa";
import type { Manta } from "./carrera-picnic";
import { QUIETA } from "./llama-marcha";

/** Cada quien monta su llama, quien se queda en el camino tiende su aguayo, y nada señala a quien va a ganar antes del golpe. */

const guarda = { add: <T>(x: T): T => x };
const QUIENES: Quienes3D = { nombres: ["Ana", "Beto", "Nora", "Tito", "Rosa", "Hugo"], grupos: [[0, 1, 2, 3], [4, 5]] };
/** Beto y Tito esperan en la primera tanda. Rosa y Hugo no pasan de la suya, y Tito se queda en el camino. */
const manta = (persona: number, baja: number, hasta = 30): Manta => ({ persona, x: 1000 + persona * 200, y: 100, ancho: 150, hondo: 70, esc: 1, baja, hasta });
const PLAN: PlanDeLaGente = {
  s: 0.03, porton: [0, 1, 2, 3, 4, 5].map((i) => ({ x: -20 + i * 2, y: 1, z: -9, ancho: 1.5, hondo: 2.1 })), meta: [0, 1, 2].map((i) => ({ x: 100 + i * 2, y: 1, z: -14, ancho: 1.5, hondo: 2.1 })),
  picnic: { tFiesta: 30, mantas: [manta(4, 5, 10), manta(5, 6, 10), manta(3, 20)], turnos: [4, 5].map((persona) => ({ persona, entra: -Infinity, vuelve: 10 })) },
};
/** Al terminar cada prueba se suelta todo, como al terminar un juego. */
const vivos: (() => void)[] = [];
afterEach(() => vivos.splice(0).forEach((f) => f()));

/** `armadas`: con todas las tandas ya armadas, como cuando la cámara llega a verlas. */
function sala(q: Quienes3D = QUIENES, plan: PlanDeLaGente = PLAN, armadas = true) {
  const escena = new Scene(), t = crearTropilla(guarda, { dx: 1, dz: 0, largo: 1, fuerza: 0.3 }, null), rigs = new Map<number, RigLlama>(), camara = new PerspectiveCamera();
  const j = crearJinetes(escena, q, false);
  // Desde muy lejos se ve todo: lo que la cámara no ve no se escribe en la placa, y acá se mira lo escrito.
  camara.far = 1e4;
  camara.position.set(40, 0, 3000);
  camara.updateProjectionMatrix();
  vivos.push(() => j.destruir());
  j.acomodar(plan);
  const cuadro = (hora: number, corren: number[], o: { golpe?: boolean; desde?: number; campeona?: number; momento?: Corredora3D["momento"]; cabecea?: number; quieto?: boolean; fiesta?: number; miran?: { persona: number; k: number } } = {}): void => {
    const gente = corren.map((persona): Corredora3D => {
      const r = rigs.get(persona) ?? t.crear({ pelaje: 0xffffff, manta: 0xff0000 });
      rigs.set(persona, r);
      r.raiz.position.set(persona * 10, 0, 3);
      r.raiz.scale.setScalar(0.04);
      r.cuerpo.rotation.z = o.cabecea ?? 0;
      r.raiz.updateMatrixWorld(true);
      return { persona, x: 0, y: 0, salto: 0, esc: 1, velocidad: 1, momento: o.momento ?? null, andar: QUIETA, semilla: 0.5 };
    });
    j.cuadro({ t: o.quieto ? 0 : hora, hora, corren: gente, rig: (p) => rigs.get(p), ganan: [o.campeona ?? 1], golpe: o.golpe ?? false, ...(o.desde === undefined ? {} : { desdeElGolpe: o.desde }), ...(o.fiesta === undefined ? {} : { fiesta: o.fiesta }), ...(o.miran ? { miran: { ...o.miran, x: o.miran.persona * 10, y: 2, z: 3 } } : {}), camara, alto: 800 });
  };
  /** Las mallas de la gente: 0 es el grupo y las demás, las tandas. Las que todavía no se armaron no están. */
  const salas = (): Mesh[] => (escena.children as Mesh[]).filter((m) => (m.material as unknown as { userData?: { datos?: unknown } } | undefined)?.userData?.datos);
  for (let i = 0; armadas && salas().length < q.grupos.length && i < 4000; i++) j.cuadro({ t: -1, hora: -1, corren: [], rig: () => undefined, ganan: [], golpe: false, camara, alto: 800 });
  const datos = (k: number): Float32Array => (salas()[k]!.material as unknown as { userData: { datos: Float32Array } }).userData.datos;
  /** Dónde quedó el centro del cuerpo de la persona `i` de la malla `k`, y si se ve. */
  const donde = (k: number, i: number): Vector3 | null => {
    const d = datos(k), o = i * FILA * 4, m = new Matrix4().set(d[o]!, d[o + 1]!, d[o + 2]!, d[o + 3]!, d[o + 4]!, d[o + 5]!, d[o + 6]!, d[o + 7]!, d[o + 8]!, d[o + 9]!, d[o + 10]!, d[o + 11]!, 0, 0, 0, 1);
    return Math.abs(m.determinant()) < 1e-12 ? null : new Vector3(0, ASIENTO, 0).applyMatrix4(m);
  };
  return { salas, aguayos: () => escena.children.find((x) => x.userData.que === "aguayos"), camara, j, cuadro, donde, datos, rig: (p: number) => rigs.get(p) };
}

describe("cada quien monta su llama", () => {
  it("va sentado en el lomo de la suya, y sigue ahí cuando la llama cabecea", () => {
    const s = sala();
    for (const cabecea of [0, 0.2, -0.2]) {
      s.cuadro(3, [0, 1, 2, 3], { cabecea });
      for (let i = 0; i < 4; i++) {
        const p = s.donde(0, i) as Vector3;
        expect(Math.abs(p.x - i * 10), `${i}`).toBeLessThan(0.7);
        expect(p.y).toBeGreaterThan(1.8);
        expect(p.y).toBeLessThan(2.4);
      }
    }
    // Mide menos que la llama: su coronilla no pasa de las orejas.
    expect(51.5 + (ALTO - ASIENTO) * TALLA).toBeLessThan(92);
  });

  it("quien no corre en este cuadro no se dibuja, y la tanda que no está, tampoco", () => {
    const s = sala();
    s.cuadro(3, [0, 2]);
    expect([0, 1, 2, 3].map((i) => s.donde(0, i) !== null)).toEqual([true, false, true, false]);
    expect(s.salas().map((m) => m.visible)).toEqual([true, false]);
    s.cuadro(4, [4, 5]);
    expect(s.salas().map((m) => m.visible)).toEqual([false, true]);
  });
});

describe("quien se queda de picnic", () => {
  it("baja al piso delante de su llama, tiende el aguayo y se sienta en él: a cada hora está en un solo lugar", () => {
    const s = sala(), lugar = (t: number): Vector3 => {
      s.cuadro(t, [0, 1, 2, 3, 4]);
      return s.donde(1, 0) as Vector3;
    };
    expect(lugar(4.9).x).toBeCloseTo(40, 0);
    expect(s.j.tendio(4, 5.2)).toBe(false);
    // Bajando, desenrollando y comiendo: cada vez más cerca del medio de su aguayo, y nunca sin dibujar.
    for (const t of [5.1, 5.3, 5.6, 5.9, 6.1, 6.4, 7, 8, 9.9]) expect(lugar(t), `${t}`).not.toBeNull();
    expect(s.j.tendio(4, 6)).toBe(true);
    const sentado = lugar(8), q = PLAN.picnic.mantas[0]!;
    expect(Math.abs(sentado.x - q.x * PLAN.s)).toBeLessThan((q.ancho * PLAN.s) / 2);
    expect(Math.abs(sentado.z - q.y * PLAN.s * ZC)).toBeLessThan((q.hondo * PLAN.s * ZC) / 2);
    expect(sentado.y).toBeCloseTo(0, 3);
    // Cuando entran los que siguen, al costado del portón, y cuando se llega al pueblo, al costado de la meta.
    expect(lugar(12).x).toBeCloseTo(-20, 1);
    expect(lugar(31).x).toBeCloseTo(100, 1);
  });

  it("quien pidió menos movimiento ve lo mismo, con todos quietos", () => {
    const s = sala(), x = (t: number): number => {
      s.cuadro(t, [0, 1, 2, 3], { quieto: true });
      return s.donde(1, 0)?.x ?? NaN;
    };
    expect(x(12)).toBeCloseTo(-20, 1);
    expect(x(31)).toBeCloseTo(100, 1);
    const antes = [...s.datos(1)];
    s.cuadro(34.3, [0, 1, 2, 3], { quieto: true });
    expect([...s.datos(1)]).toEqual(antes);
  });

  it("los demás miran a quien se queda y después vuelven la cabeza, también si se pidió menos movimiento", () => {
    for (const quieto of [true, false]) {
      const s = sala(), foto = (miran?: { persona: number; k: number }): number[] => {
        s.cuadro(3, [0, 1, 2, 3], { quieto, ...(miran ? { miran } : {}) });
        return [...s.datos(0)];
      }, distintas = (a: number[], b: number[]): number[] => [0, 1, 2, 3].filter((i) => a.slice(i * FILA * 4, (i + 1) * FILA * 4).some((x, k) => Math.abs(x - (b[i * FILA * 4 + k] as number)) > 1e-5));
      const antes = foto();
      expect(distintas(foto({ persona: 2, k: 1 }), antes)).toEqual([0, 1, 3]);
      expect(distintas(foto(), antes)).toEqual([]);
    }
  });

  it("con el golpe se paran todos y aplauden", () => {
    const s = sala();
    s.cuadro(35, [0, 1, 2], { golpe: true, desde: 0 });
    const sentado = (s.donde(1, 0) as Vector3).y;
    s.cuadro(35.5, [0, 1, 2], { golpe: true, desde: 0.5 });
    expect((s.donde(1, 0) as Vector3).y).toBeGreaterThan(sentado + 0.2);
  });

  it("come y saluda, y nunca las dos cosas a la vez", () => {
    let come = 0, saluda = 0;
    for (let t = 0; t < 30; t += 0.1) for (const p of [0, 1, 2]) {
      const c = comiendo(t, p);
      expect(c.come > 0 && c.saluda).toBe(false);
      come += c.come > 0.9 ? 1 : 0;
      saluda += c.saluda ? 1 : 0;
    }
    expect(come).toBeGreaterThan(90);
    expect(saluda).toBeGreaterThan(90);
  });

  /** `n` personas de picnic y dos que corren, con `lugares` al costado de la meta. */
  const conPicnic = (n: number, lugares = n) => {
    const lista = Array.from({ length: n }, (_, i) => i);
    return { lista, q: { nombres: Array.from({ length: n + 2 }, (_, i) => `Persona ${i}`), grupos: [[n, n + 1], lista] }, plan: { ...PLAN, meta: lista.slice(0, lugares).map((i) => ({ x: 100 + i, y: 1, z: -14, ancho: 1.5, hondo: 2.1 })), picnic: { tFiesta: 20, turnos: [], mantas: lista.map((i) => manta(i, 2)) } } };
  };

  it("si el equipo empieza a andar justo en el medio, están todos igual, cada uno en su aguayo y con su comida", () => {
    const { lista, q, plan } = conPicnic(120), s = sala(q, plan), tendidos = (): number => (s.aguayos() as InstancedMesh).count;
    const dibuja = (): number => lista.filter((i) => s.donde(1, i) !== null).length;
    s.cuadro(30, [120]);
    expect([dibuja(), tendidos()]).toEqual([120, 120]);
    s.j.liviana(true);
    s.cuadro(31, [120]);
    expect([dibuja(), tendidos()]).toEqual([120, 120]);
  });

  it("de una lista de miles, quien no tiene lugar al costado no deja un aguayo vacío ni hace armar a su grupo", () => {
    const { q, plan } = conPicnic(12, 5), s = sala(q, plan);
    s.cuadro(30, [12]);
    expect(Array.from({ length: 12 }, (_, i) => s.donde(1, i) !== null)).toEqual(Array.from({ length: 12 }, (_, i) => i < 5));
    expect((s.aguayos() as InstancedMesh).count).toBe(5);
    const sin = conPicnic(12, 0), v = sala(sin.q, sin.plan, false);
    // La cámara mira donde se tendieron en el camino, y ya no están ahí.
    v.camara.position.set(30, 3, 14);
    v.camara.lookAt(30, 0, 3);
    v.cuadro(30, [12]);
    expect(v.salas()).toHaveLength(1);
    v.cuadro(10, [12]);
    expect(v.salas()).toHaveLength(2);
  });

  it("lo que la cámara no ve no va a la placa, y solo quien monta hace sombra de verdad", () => {
    const s = sala(), deTanda = (): [boolean, boolean] => [s.salas()[1]!.visible, s.salas()[1]!.castShadow];
    s.cuadro(3, [0, 1, 4, 5]);
    expect(deTanda()).toEqual([true, true]);
    // Al costado del portón, con la cámara mirando a otro lado y después encima.
    s.camara.position.set(0, 0, 0);
    s.cuadro(12, [0, 1]);
    expect(deTanda()[0]).toBe(false);
    s.camara.position.set(-19, 3, 4);
    s.camara.lookAt(-19, 1, -9);
    s.cuadro(12.1, [0, 1]);
    expect(deTanda()).toEqual([true, false]);
    expect(s.salas()[0]!.castShadow).toBe(true);
  });
});

describe("arrancar no espera a nadie", () => {
  it("al principio está solo el grupo: las tandas se arman de a una mientras la cámara no las ve, y sin moldear más de una pieza por cuadro", () => {
    const nombres = Array.from({ length: 200 }, (_, i) => `Persona ${"abcdefghijklmnopqrstuvwxyz"[i % 26]}${"mnprst"[i % 6]}`), grupos = [[0, 1], ...Array.from({ length: 6 }, (_, k) => Array.from({ length: 33 }, (_, i) => 2 + 33 * k + i))];
    const s = sala({ nombres, grupos }, PLAN, false);
    s.camara.position.set(0, 0, 0);
    expect(s.salas()).toHaveLength(1);
    // Dos personas en una sola versión: a lo sumo tres piezas cada una.
    expect(moldesGuardados()).toBeLessThanOrEqual(6);
    // La distancia del grupo se elige en el primer cuadro.
    s.cuadro(0, [0, 1]);
    let antes = moldesGuardados(), hubo = s.salas().length;
    for (let i = 0; i < 700; i++) {
      s.cuadro(i / 60, [0, 1]);
      expect(moldesGuardados() - antes).toBeLessThanOrEqual(1);
      expect(s.salas().length - hubo).toBeLessThanOrEqual(1);
      [antes, hubo] = [moldesGuardados(), s.salas().length];
    }
    expect(hubo).toBe(7);
  });

  it("si la cámara llega antes, la tanda está: nadie falta", () => {
    const s = sala(QUIENES, PLAN, false);
    s.camara.position.set(0, 0, 0);
    s.cuadro(12, [0, 1, 2, 3]);
    expect(s.salas()).toHaveLength(1);
    // Mirando al costado del portón, donde esperan Rosa y Hugo.
    s.camara.position.set(-19, 3, 4);
    s.camara.lookAt(-19, 1, -9);
    s.cuadro(12.02, [0, 1, 2, 3]);
    expect(s.salas()).toHaveLength(2);
    expect(s.donde(1, 0)?.x).toBeCloseTo(-20, 1);
  });

  it("cada quien lleva la misma figura que en la lista, también con más de trescientas personas", () => {
    for (const n of [12, 420]) {
      const nombres = Array.from({ length: n }, (_, i) => `Persona ${i}`);
      expect(clavesDe(nombres)).toEqual(clavesDePersonas(nombres));
    }
  });

  it("con varias participaciones, todas las llamas de una persona llevan su cara: la de la lista y la del cartel de quien gana", () => {
    const lineas = ["Ana (1/3)", "Beto", "Ana (2/3)", "Nora (1/2)", "Ana (3/3)", "Nora (2/2)", "Tito"], claves = clavesDe(lineas), gentio = crearGentio(lineas);
    expect(claves).toEqual(lineas.map((l) => gentio.clave(l)));
    expect(new Set([0, 2, 4].map((i) => claves[i])).size).toBe(1);
    expect(new Set(claves).size).toBe(4);
    // Quien juega una sola vez tiene la figura que tendría con cada persona una vez.
    expect(claves[1]).toBe(clavesDePersonas(["Ana", "Beto", "Nora", "Tito"])[1]);
  });
});

describe("nada señala a quien va a ganar", () => {
  it("con otra ganadora los muñecos son los mismos número por número hasta el golpe, y el dorado llega con él", () => {
    const a = sala(), b = sala();
    for (const t of [1, 8, 21, 25]) {
      a.cuadro(t, [0, 1, 2, 3], { campeona: 1 });
      b.cuadro(t, [0, 1, 2, 3], { campeona: 2 });
      for (const k of [0, 1]) expect([...a.datos(k)]).toEqual([...b.datos(k)]);
    }
    a.cuadro(26, [0, 1, 2, 3], { campeona: 1, golpe: true });
    b.cuadro(26, [0, 1, 2, 3], { campeona: 2, golpe: true });
    expect([...a.datos(0)]).not.toEqual([...b.datos(0)]);
  });

  it("para la foto se la ve sola, y después vuelven todos", () => {
    const s = sala();
    s.cuadro(25, [0, 1, 2, 3], { golpe: true });
    const antes = [...s.datos(0)];
    s.j.sola([1], () => expect([0, 1, 2, 3].map((i) => s.donde(0, i) !== null)).toEqual([false, true, false, false]));
    expect([...s.datos(0)]).toEqual(antes);
  });
});

describe("lo que hace con los brazos", () => {
  it("cambia de gesto en el acto, aunque caiga en el mismo instante de la postura", () => {
    // Echada saluda y, con el golpe, aplaude: con la misma hora de la postura, los brazos ya son otros.
    const s = sala(), echada = { kind: "echada", p: 3 } as const;
    s.cuadro(25, [0, 1, 2, 3], { momento: echada });
    const antes = [...s.datos(0)];
    s.cuadro(25, [0, 1, 2, 3], { momento: echada, golpe: true, campeona: 9 });
    expect([...s.datos(0)]).not.toEqual(antes);
  });
});

describe("la fiesta de quien ganó", () => {
  it("en la fiesta todos dejan su llama o su aguayo, y a los 0,36 s no queda nadie: recién ahí aparecen en la tarima", () => {
    for (let p = 0; p < 500; p++) {
      expect(seQuedaAca(p, 0), `${p}`).toBe(1);
      expect(seQuedaAca(p, 0.36), `${p}`).toBe(0);
    }
    const s = sala(), todos = [[0, 0], [0, 1], [0, 2], [0, 3], [1, 0], [1, 1]] as const;
    s.cuadro(40, [0, 1, 2], { golpe: true, fiesta: 0 });
    const antes = todos.map(([k, i]) => s.donde(k, i));
    expect(antes.every(Boolean)).toBe(true);
    // Se van de un brinco: quien estaba en una llama y quien estaba en su aguayo suben, los dos.
    s.cuadro(40.17, [0, 1, 2], { golpe: true, fiesta: 0.17 });
    for (const j of [0, 4]) {
      const [k, i] = todos[j] as readonly [number, number], ahora = s.donde(k, i);
      expect(!ahora || ahora.y > (antes[j] as Vector3).y, `${j}`).toBe(true);
    }
    s.cuadro(40.36, [0, 1, 2], { golpe: true, fiesta: 0.36 });
    // Una malla que se dejó de ver entera no se vuelve a escribir.
    for (const [k, i] of todos) expect(s.salas()[k]!.visible && s.donde(k, i), `${k}-${i}`).toBeFalsy();
  });

  it("sabe dónde estaba quien ganó, y cuando se lo llevan deja de dibujarlo", () => {
    const s = sala();
    s.cuadro(25, [0, 1, 2, 3], { golpe: true });
    const donde = s.donde(0, 1) as Vector3, l = s.j.donde(1, s.rig(1));
    expect(l?.x).toBeCloseTo(donde.x, 1);
    expect(l?.z).toBeCloseTo(donde.z, 1);
    expect(l?.alto).toBeCloseTo(ALTO * TALLA * 0.04, 6);
    s.j.sacar(1);
    s.cuadro(25.1, [0, 1, 2, 3], { golpe: true });
    expect([0, 1, 2, 3].map((i) => s.donde(0, i) !== null)).toEqual([true, false, true, true]);
    expect(s.j.donde(5, undefined)).toBeNull();
  });
});
