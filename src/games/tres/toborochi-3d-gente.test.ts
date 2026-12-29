import { readFileSync } from "node:fs";
import { Group, Matrix4, Vector3, type Material, type Mesh } from "three";
import { afterEach, describe, expect, it, vi } from "vitest";
import { clavesDeLista } from "../../personajes/lista";
import type { Clave } from "../../personajes/clave";
import { writeStory } from "../drama";
import { azarDe, sembrar } from "../pixi/kit/azar";
import { carrilesDe, lugaresEnLaRonda } from "../pixi/toborochi-bajada";
import { planToborochi, type Datos } from "../pixi/toborochi-plan";
import { disposicion, enElPiso, geoDe, puntoDe, ramitaDe, rondaDe, type Pant } from "../pixi/toborochi-arbol";
import { ALTO, ASIENTO, moldesGuardados } from "./gente/gente";
import { HUESOS } from "./gente/cosas";
import { FILA } from "./gente/vinilo";
import { DE_SOMBRERO, apenaEn, crearGenteDelArbol } from "./toborochi-3d-gente";
import { capasDeFlores, frutosDe } from "./toborochi-3d-copa";
import { bajada, distanciaDe, entradaVacia, fiestaEn, type EntradaToborochi } from "./toborochi-3d-mapa";
import { tomarMoldes, type Moldes } from "./toborochi-3d-moldes";
import type { Motor3D } from "./motor";

/** Hacia dónde miró cada muñeco la última vez que se lo posó, y con cuántas ganas. */
const miradas = vi.hoisted(() => new Map<number, { mira: number[] | null; atento: number }>());
/** Con qué pose se lo posó, y qué cara y qué cabeza le puso el juego encima. */
const poses = vi.hoisted(() => new Map<number, { pose: string; cabeza: number; boca: number; ojos: number; arregla: string | undefined }>());
const conSuCara = vi.hoisted(() => (pose: string, arregla?: (s: never) => void): { pose: string; cabeza: number; boca: number; ojos: number } => {
  const s = { pecho: [0, 0, 0], cabeza: [0, 0, 0], estira: 1, ojos: 0, boca: 0 };
  if (pose === "quieto") arregla?.(s as never);
  return { pose, cabeza: s.cabeza[0]!, boca: s.boca, ojos: s.ojos };
});
vi.mock("./gente/gente", async (original) => {
  const real = await original<typeof import("./gente/gente")>();
  return { ...real, posar: (...a: Parameters<typeof real.posar>) => (poses.set(a[3] ?? 0, { ...conSuCara(a[1], a[4]?.arregla as never), arregla: a[4]?.arregla?.name }), miradas.set(a[3] ?? 0, { mira: a[4]?.mira ? [...a[4].mira] : null, atento: a[4]?.mira ? (a[4].atento ?? 1) : 0 }), real.posar(...a)) };
});

/**
 * La gente del Toborochi: cada persona de la lista en su flor, en el aire y en la ronda. Que nadie desaparezca, que nadie se hunda
 * en el piso, que la bajada sea pareja y que nada distinga a quien gana antes de que el colibrí tome de su flor.
 */

const P: Pant = { w: 1366, h: 768, k: 1.07, top: 82, bottom: 640 };
const PANTALLAS: Pant[] = [P, { w: 1920, h: 1080, k: 1.5, top: 82, bottom: 974 }, { w: 390, h: 844, k: 0.93, top: 100, bottom: 726 }];
const NOMBRES = Array.from({ length: 200 }, (_, i) => `Persona ${i + 1}`);

type NivelDePrueba = "alta" | "media" | "baja" | "minima";
const ajustesDe = (nivel: NivelDePrueba): Motor3D["ajustes"] => ({ nivel, sombras: nivel === "alta" ? "mapa" : "no", particulas: 1 }) as Motor3D["ajustes"];
/** Lo que armó cada prueba se suelta al terminar: si quedara, la siguiente encontraría a su gente ya moldeada. */
const armadas: { dispose(): void }[] = [];
const soltarTodo = (): void => armadas.splice(0).forEach((c) => c.dispose());
afterEach(soltarTodo);
const motorFalso = (nivel: NivelDePrueba): Motor3D & { ajustes: Motor3D["ajustes"] } => {
  return { ajustes: ajustesDe(nivel), escena: new Group(), basura: { add: <T extends { dispose(): void }>(x: T): T => (armadas.push(x), x) } } as unknown as Motor3D;
};
/** Los triángulos de muñecos que se dibujan en un cuadro. */
const triangulos = (mundo: Group): number => {
  let suma = 0;
  mundo.traverse((o) => {
    const geo = (o as Mesh).geometry;
    if (o.visible && geo?.getAttribute("hueso")) suma += geo.drawRange.count / 3;
  });
  return suma;
};
/** Cuántos muñecos están adentro de la escena, y no guardados lejos. */
const seVen = (mundo: Group): number => {
  let suma = 0;
  for (const o of mundo.children) {
    const datos = ((o as Mesh).material as Material | undefined)?.userData.datos as Float32Array | undefined;
    if (!datos || !o.visible) continue;
    // La primera fila de cada quien es un hueso: ahí está a qué altura quedó.
    const de = datos.length / ((o as Mesh).geometry.getAttribute("quien").array.at(-1)! + 1);
    for (let i = 0; i < datos.length; i += de) if (datos[i + 7]! > -1e4) suma++;
  }
  return suma;
};
/** De esas personas, cuántas llevan el brillo del oro en la primera tinta. */
const seDoran = (datos: Float32Array, cuantas: number): number => Array.from({ length: cuantas }, (_, i) => datos[(i * FILA + HUESOS * 3) * 4 + 3]!).filter((x) => x > 0.5).length;
function armar(n: number, nivel: NivelDePrueba = "alta", quedan: readonly number[] = [], p: Pant = P, moldes: Moldes | null = null): { mundo: Group; baja: (nivel: NivelDePrueba) => void; e: EntradaToborochi; gente: ReturnType<typeof crearGenteDelArbol>; flores: (Matrix4 | null)[]; cuadro: () => void } {
  const g = geoDe(p, n), d = disposicion(n), capas = capasDeFlores(d.lugares, g), claves = clavesDeLista(NOMBRES.slice(0, n)) as Clave[], e = entradaVacia(n, g, claves);
  d.lugares.forEach((l, i) => {
    const q = puntoDe(g, l);
    Object.assign(e.flores[i]!, { x: q.x, y: q.y, ox: q.x, oy: q.y, escala: 1, u: l.u, v: l.v });
  });
  e.tQuedan0 = 20;
  const motor = motorFalso(nivel) as { ajustes: Motor3D["ajustes"] } & Motor3D, mundo = new Group();
  const gente = crearGenteDelArbol(motor, mundo, g, distanciaDe(g.h), n, claves, { x: g.cx, y: 300 }, quedan, moldes);
  const flores: (Matrix4 | null)[] = new Array(n).fill(null);
  return { mundo, baja: (a) => void ((motor as { ajustes: Motor3D["ajustes"] }).ajustes = ajustesDe(a)), e, gente, flores, cuadro: () => gente.cuadro(e, (i) => capas[i] ?? 0, (i, m) => (flores[i] = m ? m.clone() : null)) };
}

describe("la bajada", () => {
  it("es pareja, como en un paracaídas: no acelera, y llega justo al piso", () => {
    expect(bajada(0)).toBe(0);
    expect(bajada(1)).toBeCloseTo(1, 9);
    let antes = 0;
    const pasos: number[] = [];
    for (let v = 0.02; v <= 1 + 1e-9; v += 0.02) {
      const y = bajada(v);
      expect(y).toBeGreaterThan(antes);
      pasos.push(y - antes);
      antes = y;
    }
    const medio = pasos.slice(10, 36);
    expect(Math.max(...medio) / Math.min(...medio)).toBeLessThan(1.01);
  });

  it("baja desde su flor hasta su lugar en la ronda sin saltos, sin hundirse, y la flor le queda de sombrero", () => {
    const { e, gente, flores, cuadro } = armar(12), g = e.geo, f = e.flores[4]!, lugar = rondaDe(g, 10)[0]!;
    // Con la flor ya floja del todo: así está en el cuadro de antes de soltarse.
    f.suelta = 1;
    cuadro();
    Object.assign(f, { suelta: 0, solto: 0 });
    const sentado = gente.donde(4)!;
    let antes = sentado, flor = new Vector3().setFromMatrixPosition(flores[4]!);
    Object.assign(f, { px: lugar.x, py: lugar.y });
    for (let k = 1; k <= 90; k++) {
      const v = Math.min(1, k / 75);
      Object.assign(f, { cae: v, suelo: v >= 1, hace: v >= 1 ? (k - 75) / 50 : 0, escala: 1 - 0.18 * v });
      e.t = k / 50;
      cuadro();
      const q = gente.donde(4)!, p = new Vector3().setFromMatrixPosition(flores[4]!);
      expect(q.y, `a ${v.toFixed(2)}`).toBeGreaterThanOrEqual(-1e-6);
      // Se achica un poco mientras baja: eso le levanta los pies menos de una décima de píxel.
      expect(q.y).toBeLessThanOrEqual(antes.y + 0.002 * g.r);
      expect(Math.hypot(q.x - antes.x, q.y - antes.y, q.z - antes.z), `a ${v.toFixed(2)}`).toBeLessThan(0.45 * g.r);
      // El paso más largo es cuando la levanta con las manos: 0,56 con esta persona. Cambia un poco con el pelo y la pose de cada una.
      expect(p.distanceTo(flor), `la flor a ${v.toFixed(2)}`).toBeLessThan(0.6 * g.r);
      // En el aire, la flor va siempre arriba de sus manos.
      if (v > 0.2 && v < 1) expect(p.y).toBeGreaterThan(q.y + 0.95 * q.alto);
      antes = q;
      flor = p;
    }
    expect(antes.y).toBeCloseTo(0, 6);
    expect(flor.y).toBeGreaterThan(0.6 * antes.alto);
    expect(flor.y).toBeLessThan(1.3 * antes.alto);
  });
});

describe("al soltarse", () => {
  it("la persona y su flor siguen de donde estaban: el primer paso no es un salto", () => {
    for (const p of PANTALLAS) for (const cuadros of [30, 60]) {
      const { e, gente, flores, cuadro } = armar(24, "alta", [], p), g = e.geo, ls = rondaDe(g, 22);
      for (const i of [0, 7, 15]) {
        const f = e.flores[i]!, dura = 2.4;
        // Torcida como la dejó el viento: en ese instante sigue igual de torcida.
        Object.assign(f, { px: ls[i]!.x, py: ls[i]!.y, rot: 0.3 });
        /** A `hace` segundos de soltarse. Antes, con la flor floja del todo. */
        const mirar = (hace: number): { quien: Vector3; flor: Vector3; frente: Vector3 } => {
          Object.assign(f, { suelta: hace < 0 ? 1 : 0, solto: hace < 0 ? -1 : hace, cae: Math.max(0, hace / dura) });
          e.t = 6 + hace;
          cuadro();
          const q = gente.donde(i)!, m = flores[i]!;
          return { quien: new Vector3(q.x, q.y, q.z), flor: new Vector3().setFromMatrixPosition(m), frente: new Vector3().setFromMatrixColumn(m, 2).normalize() };
        };
        const antes = mirar(-0.5 / cuadros), justo = mirar(0.5 / cuadros), caso = `${p.w}, persona ${i}, a ${cuadros} cuadros`;
        expect(justo.quien.distanceTo(antes.quien) / g.r, caso).toBeLessThan(0.2);
        expect(justo.flor.distanceTo(antes.flor) / g.r, `${caso}: la flor`).toBeLessThan(0.2);
        expect(justo.frente.angleTo(antes.frente), `${caso}: hacia dónde mira la flor`).toBeLessThan(0.25);
        expect(poses.get(i)?.arregla, caso).toBe("delSusto");
        Object.assign(f, { suelta: 0, solto: -1, cae: 0 });
      }
    }
  });

  it("quien llegó al final y no ganó baja después del golpe desde donde estaba sentada: ni salta ni pone cara de susto", () => {
    for (const p of PANTALLAS) {
      const { e, gente, flores, cuadro } = armar(24, "alta", [], p), g = e.geo, ls = rondaDe(g, 22);
      Object.assign(e, { tQuedan0: 4, tPico: 5.95, ganador: 3 });
      for (const i of [0, 7, 15]) {
        const f = e.flores[i]!, caso = `${p.w}, persona ${i}`;
        Object.assign(f, { px: ls[i]!.x, py: ls[i]!.y });
        // Nunca se le aflojó la flor: no tiene hora de haberse soltado (`solto`).
        const mirar = (hace: number): { quien: Vector3; flor: Vector3; frente: Vector3 } => {
          f.cae = Math.max(0, hace / 1.15);
          Object.assign(e, { t: 6 + hace, tau: 0.05 + hace });
          cuadro();
          const q = gente.donde(i)!, m = flores[i]!;
          return { quien: new Vector3(q.x, q.y, q.z), flor: new Vector3().setFromMatrixPosition(m), frente: new Vector3().setFromMatrixColumn(m, 2).normalize() };
        };
        // Un instante antes y uno después: baja rápido, y en un cuadro entero ya anduvo un trecho.
        const antes = mirar(-0.001), justo = mirar(0.001);
        expect(justo.quien.distanceTo(antes.quien) / g.r, caso).toBeLessThan(0.05);
        expect(justo.flor.distanceTo(antes.flor) / g.r, `${caso}: la flor`).toBeLessThan(0.05);
        expect(justo.frente.angleTo(antes.frente), `${caso}: hacia dónde mira la flor`).toBeLessThan(0.05);
        expect(poses.get(i)?.arregla, caso).not.toBe("delSusto");
        f.cae = 0;
      }
    }
  });
});

describe("ya en el pasto", () => {
  it("se le cae la cabeza y después se queda quieto: nunca con los brazos en alto hasta que alguien gana", () => {
    const { e, cuadro } = armar(12), f = e.flores[4]!, lugar = rondaDe(e.geo, 10)[0]!;
    e.tau = -1;
    Object.assign(f, { px: lugar.x, py: lugar.y, cae: 1, suelo: true, escala: 0.82 });
    /** La cara y la cabeza con que queda a los `hace` segundos de pisar el pasto. */
    const cara = (hace: number): ReturnType<typeof conSuCara> => {
      e.t = 5 + hace;
      f.hace = hace;
      cuadro();
      return poses.get(4)!;
    };
    for (const hace of [0.02, 0.3, 1, 2, 5, 9]) expect(cara(hace).pose, `a los ${hace} s`).toBe("quieto");
    // La boca para abajo y los ojos cerrados, por más de un segundo.
    for (const hace of [0.5, 1, 1.6]) expect(cara(hace)).toMatchObject({ boca: 3, ojos: 1 });
    expect(cara(1).cabeza).toBeGreaterThan(0.25);
    expect(cara(3)).toMatchObject({ cabeza: 0, boca: 0, ojos: 0 });
    // De a poco, sin saltar.
    for (let h = 0; h < 3; h += 1 / 60) expect(Math.abs(apenaEn(h + 1 / 60) - apenaEn(h))).toBeLessThan(0.1);
    e.tau = 1.6;
    expect(cara(4).pose).toBe("festeja");
  });
});

describe("quien baja no atraviesa a nadie", () => {
  it("sale para adelante y baja por delante de quienes siguen sentados y de quienes ya llegaron", () => {
    for (const p of PANTALLAS) for (const n of [12, 30, 60]) {
      const { e, gente, cuadro } = armar(n, "baja", [], p), g = e.geo, ls = rondaDe(g, n - 2);
      e.t = 5;
      for (let i = 0; i < n - 2; i++) {
        const f = e.flores[i]!, chico = 0.82;
        Object.assign(f, { px: ls[i]!.x, py: ls[i]!.y });
        for (let v = 0.02; v < 1; v += 0.02) {
          Object.assign(f, { cae: v, solto: v, escala: 1 - (1 - chico) * v });
          cuadro();
          const a = gente.donde(i)!;
          for (let j = 0; j < n; j++) if (j !== i) {
            // Cada cuerpo es una columna: de los pies a la cabeza o, sentado, desde el asiento. Los pies contra el pelo no cuentan: así
            // de cerca están sentados.
            const b = gente.donde(j)!, sentado = !e.flores[j]!.suelo, abajo = b.y + (sentado ? (ASIENTO * b.alto) / ALTO : 0);
            if (a.y > b.y + 0.8 * b.alto || a.y + 0.8 * a.alto < abajo) continue;
            expect(Math.hypot(a.x - b.x, a.z - b.z) / Math.min(a.alto, b.alto), `${p.w} con ${n}: ${i} a ${v.toFixed(2)} contra ${j}`).toBeGreaterThan(n > 30 ? 0.1 : 0.4);
          }
        }
        Object.assign(f, { cae: 1, suelo: true, hace: 3, escala: chico });
      }
    }
  });
});

describe("quienes bajan a la vez no se cruzan", () => {
  /** Una ronda de verdad: el plan dice quién se suelta y cuándo. */
  const planDe = (n: number, semilla: number): Datos => {
    const rng = sembrar(semilla), ronda = ((semilla * 2654435761) >>> 0).toString(16).padStart(8, "0").repeat(8);
    return planToborochi({ nombres: NOMBRES.slice(0, n), ganadores: [(semilla * 7) % n], ronda, rng, idioma: "es", txt: (c) => c, azar: (e) => azarDe(ronda, e), historia: (a, w) => writeStory(rng, a, w) }).datos;
  };
  const pasadas = (conCarril: boolean): { cruces: number; atraviesan: number; miradas: number } => {
    let atraviesan = 0, miradas = 0;
    const cruces = new Set<string>();
    for (const p of [PANTALLAS[0]!, PANTALLAS[2]!]) for (const n of [12, 24, 40]) for (let s = 1; s <= 5; s++) {
      const d = planDe(n, s), { e, gente, cuadro } = armar(n, "baja", [], p), g = e.geo, ronda = lugaresEnLaRonda(d, g), carril = carrilesDe(d, g, ronda, capasDeFlores(d.lugar, g)), escala = enElPiso(g, n - d.arriba.length);
      for (let i = 0; i < n; i++) {
        const q = puntoDe(g, d.lugar[i]!);
        Object.assign(e.flores[i]!, { x: q.x, y: q.y, ox: q.x, oy: q.y, u: d.lugar[i]!.u, v: d.lugar[i]!.v, px: ronda[i]?.x ?? 0, py: ronda[i]?.y ?? 0, carril: conCarril ? carril[i] : 0 });
      }
      for (let t = Math.min(...d.tCae); t < d.tQuedan0; t += 0.08) {
        const aire: number[] = [];
        for (let i = 0; i < n; i++) {
          const cae = Math.max(0, Math.min(1, (t - d.tCae[i]!) / d.durCaida[i]!)) || 0;
          Object.assign(e.flores[i]!, { cae, solto: t >= d.tCae[i]! ? t - d.tCae[i]! : -1, suelo: cae >= 1, hace: cae >= 1 ? 3 : 0, escala: 1 + (escala - 1) * cae });
          if (cae > 0 && cae < 1) aire.push(i);
        }
        if (aire.length < 2) continue;
        e.t = t;
        cuadro();
        for (const a of aire) expect(gente.adelante(), "delante de todo lo que baja").toBeGreaterThan(gente.donde(a)!.z + 0.4 * gente.donde(a)!.alto);
        aire.forEach((a, m) => aire.slice(m + 1).forEach((b) => {
          const A = gente.donde(a)!, B = gente.donde(b)!;
          miradas++;
          if (A.y > B.y + B.alto || B.y > A.y + A.alto) return;
          const lejos = Math.hypot(A.x - B.x, A.z - B.z) / Math.min(A.alto, B.alto);
          if (lejos < 0.4) cruces.add(`${p.w} ${n} ${s} ${a} ${b}`);
          if (lejos < 0.1) atraviesan++;
        }));
      }
    }
    return { cruces: cruces.size, atraviesan, miradas };
  };
  it("en una ráfaga cada quien baja por su carril: nadie atraviesa a nadie, y casi nunca se rozan", () => {
    const con = pasadas(true), sin = pasadas(false);
    expect(con.miradas).toBeGreaterThan(1000);
    expect(sin.atraviesan).toBeGreaterThan(0);
    expect(con.atraviesan).toBe(0);
    expect(con.cruces).toBeLessThan(sin.cruces / 2);
  });
});

describe("la mirada de los demás", () => {
  it("va de quien se soltó antes a quien se suelta ahora, y vuelve a la copa, sin saltar", () => {
    const { e, gente, cuadro } = armar(12), g = e.geo, ls = rondaDe(g, 11), sale = [1, 1.45, 2.6], DURA = 1.4;
    // Una que ya está en el pasto, y tres que se sueltan: la segunda mientras baja la primera, y la tercera cuando ya no baja nadie.
    Object.assign(e.flores[0]!, { px: ls[0]!.x, py: ls[0]!.y, cae: 1, suelo: true, hace: 5, solto: 9 });
    let antes: Map<number, { mira: number[] | null; atento: number }> | null = null, masQuiere = 0;
    for (let k = 0; k <= 260; k++) {
      const t = 0.5 + k / 60;
      e.t = t;
      sale.forEach((s, j) => {
        const cae = Math.max(0, Math.min(1, (t - s) / DURA));
        Object.assign(e.flores[j + 1]!, { px: ls[j + 1]!.x, py: ls[j + 1]!.y, solto: t >= s ? t - s : -1, cae, suelo: cae >= 1, hace: Math.max(0, t - s - DURA) });
      });
      miradas.clear();
      cuadro();
      for (const i of [0, 6, 9]) {
        const a = antes?.get(i), b = miradas.get(i);
        if (!a || !b) continue;
        masQuiere = Math.max(masQuiere, b.atento);
        expect(Math.abs(a.atento - b.atento), `${i} a los ${t.toFixed(2)}`).toBeLessThan(0.08);
        if (a.mira && b.mira && Math.min(a.atento, b.atento) > 0.05) expect(Math.hypot(...a.mira.map((v, q) => v - b.mira![q]!)) / g.r, `${i} a los ${t.toFixed(2)}`).toBeLessThan(2.2);
      }
      antes = new Map(miradas);
    }
    expect(masQuiere).toBeGreaterThan(0.5);
    expect(gente.donde(1)).not.toBeNull();
  });
});

describe("la flor de sombrero", () => {
  it("se apoya arriba de la cabeza, echada para atrás, y no llega a la cara", () => {
    const { e, gente, flores, cuadro } = armar(12), g = e.geo, lugar = rondaDe(g, 10)[4]!, f = e.flores[4]!;
    cuadro();
    const asiento = new Vector3().setFromMatrixScale(flores[4]!).x;
    Object.assign(f, { px: lugar.x, py: lugar.y, cae: 1, suelo: true, hace: 0.15, escala: 0.82 });
    cuadro();
    // Se achica mientras pasa de paracaídas a sombrero, y no de golpe.
    const enElMedio = new Vector3().setFromMatrixScale(flores[4]!).x;
    f.hace = 3;
    cuadro();
    const q = gente.donde(4)!, m = flores[4]!, mide = new Vector3().setFromMatrixScale(m).x, medio = new Vector3().setFromMatrixPosition(m), mira = new Vector3(0, 0, 1).transformDirection(m);
    expect(enElMedio).toBeLessThan(0.82 * asiento);
    expect(enElMedio).toBeGreaterThan(mide * 1.05);
    // Va con el pecho, que al respirar se ensancha hasta un 1,2 %, y cada persona respira a su ritmo.
    expect(Math.abs((mide * ALTO) / (q.alto * DE_SOMBRERO.radio) - 1)).toBeLessThan(0.013);
    // Es un sombrero: más ancho que la cabeza y bastante más chico que quien lo lleva.
    expect((2 * mide) / q.alto).toBeLessThan(0.75);
    expect((2 * mide) / q.alto).toBeGreaterThan(0.55);
    // Mira para arriba más que para adelante.
    expect(mira.y).toBeGreaterThan(Math.sin((34 * Math.PI) / 180));
    // El punto más bajo de la flor queda por encima de los ojos.
    expect((medio.y - mide * Math.sqrt(1 - mira.y * mira.y)) / q.alto).toBeGreaterThan(0.74);
  });
});

describe("nadie desaparece y nada delata", () => {
  it("con cualquier cantidad de gente y en un equipo justo, cada persona tiene su lugar y su flor", () => {
    for (const [n, nivel] of [[2, "alta"], [12, "alta"], [60, "alta"], [200, "baja"]] as const) {
      const { gente, flores, cuadro, e } = armar(n, nivel, [0, 1]);
      cuadro();
      for (let i = 0; i < n; i++) {
        expect(flores[i], `${n} ${nivel} ${i}`).not.toBeNull();
        expect(gente.donde(i), `${n} ${nivel} ${i}`).not.toBeNull();
      }
      // Al quedar las últimas se arman de cerca, y siguen en el mismo lugar.
      const antes = gente.donde(0)!;
      for (let i = 2; i < n; i++) Object.assign(e.flores[i]!, { cae: 1, suelo: true, hace: 3, px: 300 + i, py: e.geo.suelo + 20 });
      e.t = 20;
      cuadro();
      expect(gente.donde(0)).toEqual(antes);
      expect(gente.donde(1)).not.toBeNull();
    }
  });

  it("las dos últimas hacen lo mismo hasta que el colibrí toma: la que gana no cambia nada antes", () => {
    const { e, gente, flores, cuadro } = armar(2);
    e.t = 21;
    for (const f of e.flores) Object.assign(f, { oy: e.flores[0]!.oy });
    cuadro();
    const [a, b] = [gente.donde(0)!, gente.donde(1)!];
    expect([a.y, a.z, a.alto]).toEqual([b.y, b.z, b.alto]);
    expect(new Vector3().setFromMatrixPosition(flores[0]!).y).toBeCloseTo(new Vector3().setFromMatrixPosition(flores[1]!).y, 6);
    expect(readFileSync(new URL("./toborochi-3d-gente.ts", import.meta.url), "utf8")).not.toMatch(/Math\.random|e\.ganador/);
  });

  it("con el golpe, la otra finalista también se para en su flor y festeja, sin dorado: antes del golpe sigue sentada", () => {
    const { mundo, e, gente, cuadro } = armar(5, "alta", [0, 1]);
    for (const i of [2, 3, 4]) Object.assign(e.flores[i]!, { cae: 1, suelo: true, hace: 3, px: 300 + 60 * i, py: e.geo.suelo + 20 });
    e.t = 21;
    e.tau = -1;
    cuadro();
    const sentada = gente.donde(1)!.y;
    Object.assign(e, { t: 24, tau: 1.6 });
    e.flores[0]!.gana = 1;
    cuadro();
    expect(gente.donde(1)!.y).toBeGreaterThan(sentada + 0.05 * gente.donde(1)!.alto);
    /** Cuántas personas tienen la ropa de oro. */
    const doradas = mundo.children.reduce((a, o) => {
      const datos = o.visible ? (((o as Mesh).material as Material | undefined)?.userData.datos as Float32Array | undefined) : undefined;
      return a + (datos ? seDoran(datos, (o as Mesh).geometry.getAttribute("quien").array.at(-1)! + 1) : 0);
    }, 0);
    expect(doradas).toBe(1);
  });

  it("a quien se lleva la fiesta no se lo dibuja dos veces", () => {
    const { gente, flores, cuadro } = armar(3);
    cuadro();
    gente.sacar(1);
    cuadro();
    expect(flores[1]).toBeNull();
    expect(gente.donde(1)).toBeNull();
    expect(flores[0]).not.toBeNull();
  });
});

describe("si no se preparó nada, la gente se arma mientras brotan las flores", () => {
  /** Una flor de la copa se abre en 0,8 s, y la última arranca 1,3 s después que la primera. */
  const abierta = (t: number, v: number): number => Math.max(0, Math.min(1, (t - 0.1 - 1.3 * v) / 0.8));
  it("ningún cuadro moldea más de unas pocas piezas, y nadie tiene la flor abierta sin su muñeco", () => {
    for (const [n, nivel, cps] of [[12, "alta", 60], [40, "media", 60], [64, "baja", 30], [200, "alta", 60], [200, "media", 60]] as const) {
      const moldes = tomarMoldes(), { mundo, cuadro, e } = armar(n, nivel, [0, 1], P, moldes), caso = `${n} en ${nivel}`;
      let antes = moldesGuardados();
      expect(antes, `${caso}, al armar el mundo`).toBeLessThanOrEqual(3);
      for (let k = 0; k < 2.6 * cps; k++) {
        e.t = k / cps;
        for (const f of e.flores) f.escala = abierta(e.t, 0.5 + f.v / 2);
        cuadro();
        const van = moldesGuardados();
        expect(van - antes, `${caso}, cuadro ${k}`).toBeLessThanOrEqual(8);
        antes = van;
        const abiertas = e.flores.filter((f) => f.escala > 0.3).length, sinMuneco = nivel === "alta" ? 0 : Math.max(0, n - 64);
        if (abiertas) expect(seVen(mundo), `${caso}, cuadro ${k}`).toBeGreaterThanOrEqual(abiertas - sinMuneco);
      }
      // Y queda igual que si se hubiera armado todo junto.
      const otra = armar(n, nivel, [0, 1]);
      otra.e.t = e.t;
      for (let k = 0; k < 4; k++) otra.cuadro();
      expect(triangulos(mundo), caso).toBe(triangulos(otra.mundo));
      expect(seVen(mundo), caso).toBe(Math.min(n, nivel === "alta" ? n : 64));
      moldes.soltar();
      soltarTodo();
      expect(moldesGuardados()).toBe(0);
    }
  });
});

describe("se ven todas", () => {
  it("hasta sesenta, cada persona tiene su muñeco desde el primer cuadro y hasta el final, también en el equipo más justo", () => {
    for (const n of [2, 5, 12, 18, 24, 40, 60]) for (const nivel of ["alta", "media", "baja", "minima"] as const) {
      const { mundo, cuadro, e } = armar(n, nivel, [0, 1]);
      cuadro();
      cuadro();
      cuadro();
      expect(seVen(mundo), `${n} en ${nivel}, al empezar`).toBe(n);
      const ls = rondaDe(e.geo, n - 2);
      for (let i = 2; i < n; i++) Object.assign(e.flores[i]!, { cae: 1, suelo: true, hace: 3, px: ls[i - 2]!.x, py: ls[i - 2]!.y });
      e.t = 21;
      cuadro();
      cuadro();
      expect(seVen(mundo), `${n} en ${nivel}, al final`).toBe(n);
    }
  });
});

describe("lo que cuesta la gente", () => {
  it("si el aparato baja de calidad en el medio del show, los muñecos bajan con él y nadie pierde su lugar ni su flor", () => {
    for (const [n, abre] of [[12, "alta"], [200, "alta"], [200, "media"]] as const) {
      const { mundo, baja, gente, flores, cuadro, e } = armar(n, abre, [0, 1]);
      for (let k = 0; k < 4; k++) cuadro();
      const antes = triangulos(mundo), lugares = Array.from({ length: n }, (_, i) => gente.donde(i));
      baja("baja");
      cuadro();
      // Con más gente que el tope ya iban todos en su versión más simple. Al bajar la calidad nadie se queda sin su muñeco.
      if (n <= 64) expect(triangulos(mundo), `${n} desde ${abre}`).toBeLessThan(antes * 0.5);
      else expect(triangulos(mundo), `${n} desde ${abre}`).toBeLessThanOrEqual(antes);
      expect(seVen(mundo), `${n} desde ${abre}`).toBe(abre === "alta" ? n : 64);
      for (let i = 0; i < n; i++) {
        expect(gente.donde(i)).toEqual(lugares[i]);
        expect(flores[i]).not.toBeNull();
      }
      // Las dos últimas tienen su muñeco igual, aunque les haya tocado quedarse sin él.
      for (let i = 2; i < n; i++) Object.assign(e.flores[i]!, { cae: 1, suelo: true, hace: 3, px: 300 + i, py: e.geo.suelo + 20 });
      e.t = 21;
      cuadro();
      expect(gente.donde(0)).toEqual(lugares[0]);
      if (n > 64) expect(mundo.children.filter((o) => o.visible && (o as Mesh).geometry?.getAttribute("hueso"))).toHaveLength(2);
    }
  });

  it("también los de media distancia pasan a su versión liviana, todos juntos y en su lugar", () => {
    const grande: Pant = PANTALLAS[1]!;
    for (const [n, abre] of [[12, "media"], [24, "alta"]] as const) {
      const { mundo, baja, gente, flores, cuadro, e } = armar(n, abre, [0, 1], grande), deGente = (): Mesh[] => mundo.children.filter((o) => o.visible && (o as Mesh).geometry?.getAttribute("hueso")) as Mesh[];
      for (let k = 0; k < 4; k++) cuadro();
      const antes = triangulos(mundo), lugares = Array.from({ length: n }, (_, i) => gente.donde(i));
      baja("baja");
      cuadro();
      // El muñeco de lejos pesa 1.500 y el de muy lejos, 900: tres quintos, más el resto de la escena.
      expect(triangulos(mundo), `${n} desde ${abre}`).toBeLessThan(antes * 0.65);
      expect(triangulos(mundo), `${n} desde ${abre}`).toBeLessThanOrEqual(n * 1000);
      expect(deGente(), `${n} desde ${abre}`).toHaveLength(1);
      expect(Array.from({ length: n }, (_, i) => gente.donde(i))).toEqual(lugares);
      expect(flores.every(Boolean)).toBe(true);
      expect(seVen(mundo), `${n} desde ${abre}`).toBe(n);
      // Si pasa cuando ya quedan las últimas, tampoco falta ni sobra nadie.
      const otra = armar(n, abre, [0, 1], grande);
      otra.e.t = 21;
      for (let k = 0; k < 4; k++) otra.cuadro();
      otra.baja("baja");
      otra.cuadro();
      expect(seVen(otra.mundo), `${n} desde ${abre}, al final`).toBe(n);
      void e;
    }
  });

  it("con cien premios en un equipo justo, a ninguna de las que quedan le falta su muñeco mientras entre", () => {
    const ganan = Array.from({ length: 100 }, (_, i) => i * 2), { mundo, cuadro, e } = armar(200, "baja", ganan);
    for (let k = 0; k < 3; k++) cuadro();
    expect(seVen(mundo)).toBe(64);
    e.t = 21;
    cuadro();
    cuadro();
    // Los sesenta y cuatro de siempre, y otros tantos para las que no tenían.
    expect(seVen(mundo)).toBe(128);
  });

  it("y el cuerpo pasa a cambiar de pose ocho veces por segundo, no en cada cuadro", () => {
    const poses = (abre: NivelDePrueba, sigue: NivelDePrueba): number => {
      const { baja, flores, cuadro, e } = armar(12, abre), vistas = new Set<string>();
      Object.assign(e.flores[4]!, { cae: 1, suelo: true, hace: 5, px: 300, py: e.geo.suelo + 20 });
      cuadro();
      baja(sigue);
      for (let k = 0; k < 64; k++) {
        e.t = 5 + k / 64;
        cuadro();
        vistas.add(flores[4]!.elements.map((x) => x.toFixed(6)).join());
      }
      return vistas.size;
    };
    expect(poses("alta", "alta")).toBeGreaterThan(50);
    expect(poses("alta", "baja")).toBeLessThanOrEqual(9);
    expect(poses("alta", "minima")).toBeLessThanOrEqual(9);
  });

  it("con doscientas en un equipo mediano, en un cuadro cambia de pose uno de cada tres como mucho, y en tres cuadros todos", () => {
    const { flores, cuadro, e } = armar(200, "media", [0, 1]);
    // Ya en la ronda, la flor va de sombrero: se mueve solo si la persona cambió de pose.
    for (let i = 2; i < 200; i++) Object.assign(e.flores[i]!, { cae: 1, suelo: true, hace: 5, px: 200 + i * 4, py: e.geo.suelo + 20 });
    cuadro();
    const como = (): string[] => flores.map((m) => m!.elements.map((x) => x.toFixed(6)).join());
    const alEmpezar = como();
    let antes = alEmpezar;
    // Cada cuadro llega un segundo y medio después del otro: a todos les toca una pose nueva.
    for (let k = 1; k <= 3; k++) {
      e.t = 1.37 * k;
      cuadro();
      const ahora = como();
      expect(ahora.filter((x, i) => i > 1 && x !== antes[i]).length).toBeLessThanOrEqual(24);
      antes = ahora;
    }
    // Los sesenta y cuatro que llevan muñeco. Las demás flores están quietas en el pasto.
    expect(antes.filter((x, i) => i > 1 && x !== alEmpezar[i]).length).toBeGreaterThanOrEqual(62);
  });

  it("las del final se arman con el mundo y esperan escondidas: cuando quedan las últimas no se crea nada", () => {
    for (const [n, nivel] of [[60, "alta"], [30, "alta"], [200, "media"], [200, "baja"]] as const) {
      const { mundo, cuadro, e, gente } = armar(n, nivel, [3, 5]), deGente = (): Mesh[] => mundo.children.filter((o) => (o as Mesh).geometry?.getAttribute("hueso")) as Mesh[];
      const alArmar = deGente();
      for (let k = 0; k < 4; k++) cuadro();
      const escondidas = deGente().filter((m) => !m.visible);
      expect(escondidas.length, `${n} ${nivel}`).toBe(1);
      const antes = gente.donde(3);
      for (let i = 0; i < n; i++) if (i !== 3 && i !== 5) Object.assign(e.flores[i]!, { cae: 1, suelo: true, hace: 3, px: 300 + i, py: e.geo.suelo + 20 });
      e.t = 20;
      cuadro();
      expect(deGente()).toEqual(alArmar);
      expect(escondidas[0]!.visible, `${n} ${nivel}`).toBe(true);
      expect(gente.donde(3)).toEqual(antes);
    }
  });
});

describe("la fiesta y los frutos", () => {
  it("antes del golpe no hay nada: ni copa encendida, ni frutos abiertos, ni sombreros en el aire", () => {
    const f = fiestaEn(-1);
    expect([f.copa, f.frutos, f.festejan, f.sombrero(3).alto]).toEqual([0, 0, 0, 0]);
  });

  it("los sombreros suben y vuelven a su cabeza, cada uno a su tiempo", () => {
    const alturas = new Set<string>();
    for (let i = 0; i < 20; i++) {
      let mas = 0;
      for (let tau = 0; tau < 4; tau += 0.02) {
        const { alto } = fiestaEn(tau).sombrero(i);
        expect(alto).toBeGreaterThanOrEqual(0);
        mas = Math.max(mas, alto);
      }
      expect(mas).toBeGreaterThan(1);
      expect(mas).toBeLessThan(2.1);
      alturas.add(mas.toFixed(3));
    }
    expect(alturas.size).toBeGreaterThan(15);
  });

  it("en el aire la flor va de cara a la sala, nunca de canto", () => {
    const n = 12, { e, flores, cuadro } = armar(n, "baja"), ls = rondaDe(e.geo, n - 1), frente = new Vector3();
    for (let i = 0; i < n - 1; i++) Object.assign(e.flores[i]!, { px: ls[i]!.x, py: ls[i]!.y, cae: 1, suelo: true, hace: 3, escala: 0.82 });
    let arriba = 0;
    for (let tau = 0.1; tau < 4; tau += 0.05) {
      Object.assign(e, { t: 24 + tau, tau });
      cuadro();
      for (let i = 0; i < n - 1; i++) if (fiestaEn(tau).sombrero(i).alto > 0.7) {
        arriba++;
        expect(frente.set(0, 0, 1).transformDirection(flores[i]!).z, `la de ${i} a los ${tau.toFixed(2)}`).toBeGreaterThan(0.75);
      }
    }
    expect(arriba).toBeGreaterThan(200);
  });

  it("los frutos cuelgan de la copa, repartidos, lejos del tronco y de la rama del colibrí", () => {
    for (const p of PANTALLAS) for (const n of [2, 12, 60, 200]) {
      const g = geoDe(p, n), fs = frutosDe(g), rama = ramitaDe(g), caso = `${p.w} con ${n}`;
      expect(fs.length, caso).toBeGreaterThanOrEqual(p.w > p.h ? 6 : 4);
      expect(fs.length, caso).toBeLessThanOrEqual(9);
      for (const f of fs) {
        expect(Math.abs(f.x), caso).toBeGreaterThan(g.troncoAncho * 0.7);
        expect(Math.abs(f.x + g.cx - rama.x), caso).toBeGreaterThan(3 * rama.s);
        expect(f.y - 2.2 * f.r, caso).toBeGreaterThan(0);
      }
      expect(frutosDe(g), caso).toEqual(fs);
    }
  });

  it("la rama del colibrí y él mide siempre lo mismo, con cualquier cantidad de gente, y entra en la pantalla", () => {
    for (const p of PANTALLAS) {
      const ramas = [2, 12, 60, 200].map((n) => ramitaDe(geoDe(p, n)));
      for (const r of ramas) {
        expect(r).toEqual(ramas[0]);
        expect(r.x + 2 * r.s).toBeLessThan(p.w);
      }
    }
  });
});
