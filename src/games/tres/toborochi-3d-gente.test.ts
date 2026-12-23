import { readFileSync } from "node:fs";
import { Group, Matrix4, Vector3, type Material, type Mesh } from "three";
import { describe, expect, it } from "vitest";
import { clavesDeLista } from "../../personajes/lista";
import type { Clave } from "../../personajes/clave";
import { disposicion, geoDe, puntoDe, ramitaDe, rondaDe, type Pant } from "../pixi/toborochi-arbol";
import { frutosDe } from "./toborochi-3d-copa";
import { crearGenteDelArbol } from "./toborochi-3d-gente";
import { bajada, distanciaDe, entradaVacia, fiestaEn, type EntradaToborochi } from "./toborochi-3d-mapa";
import type { Motor3D } from "./motor";

/**
 * La gente del Toborochi: cada persona de la lista en su flor, en el aire y en la ronda. Que nadie desaparezca, que nadie se hunda
 * en el piso, que la bajada sea pareja y que nada distinga a quien gana antes de que el colibrí tome de su flor.
 */

const P: Pant = { w: 1366, h: 768, k: 1.07, top: 82, bottom: 640 };
const PANTALLAS: Pant[] = [P, { w: 1920, h: 1080, k: 1.5, top: 82, bottom: 974 }, { w: 390, h: 844, k: 0.93, top: 100, bottom: 726 }];
const NOMBRES = Array.from({ length: 200 }, (_, i) => `Persona ${i + 1}`);

type NivelDePrueba = "alta" | "media" | "baja" | "minima";
const ajustesDe = (nivel: NivelDePrueba): Motor3D["ajustes"] => ({ nivel, sombras: nivel === "alta" ? "mapa" : "no", particulas: 1 }) as Motor3D["ajustes"];
const motorFalso = (nivel: NivelDePrueba): Motor3D & { ajustes: Motor3D["ajustes"] } => {
  const cosas: { dispose(): void }[] = [];
  return { ajustes: ajustesDe(nivel), escena: new Group(), basura: { add: <T extends { dispose(): void }>(x: T): T => (cosas.push(x), x), vaciar: () => cosas.forEach((c) => c.dispose()) } } as unknown as Motor3D;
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
function armar(n: number, nivel: NivelDePrueba = "alta", quedan: readonly number[] = []): { mundo: Group; baja: (nivel: NivelDePrueba) => void; e: EntradaToborochi; gente: ReturnType<typeof crearGenteDelArbol>; flores: (Matrix4 | null)[]; cuadro: () => void } {
  const g = geoDe(P, n), d = disposicion(n), claves = clavesDeLista(NOMBRES.slice(0, n)) as Clave[], e = entradaVacia(n, g, claves);
  d.lugares.forEach((l, i) => {
    const p = puntoDe(g, l);
    Object.assign(e.flores[i]!, { x: p.x, y: p.y, ox: p.x, oy: p.y, escala: 1, u: l.u, v: l.v });
  });
  e.tQuedan0 = 20;
  const motor = motorFalso(nivel) as { ajustes: Motor3D["ajustes"] } & Motor3D, mundo = new Group();
  const gente = crearGenteDelArbol(motor, mundo, g, distanciaDe(g.h), n, claves, { x: g.cx, y: 300 }, quedan);
  const flores: (Matrix4 | null)[] = new Array(n).fill(null);
  return { mundo, baja: (a) => void ((motor as { ajustes: Motor3D["ajustes"] }).ajustes = ajustesDe(a)), e, gente, flores, cuadro: () => gente.cuadro(e, () => 0, (i, m) => (flores[i] = m ? m.clone() : null)) };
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
    cuadro();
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
      expect(q.y).toBeLessThanOrEqual(antes.y + 1e-6);
      expect(Math.hypot(q.x - antes.x, q.y - antes.y, q.z - antes.z), `a ${v.toFixed(2)}`).toBeLessThan(0.45 * g.r);
      expect(p.distanceTo(flor), `la flor a ${v.toFixed(2)}`).toBeLessThan(0.55 * g.r);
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

describe("se ven todas", () => {
  it("hasta sesenta, cada persona tiene su muñeco desde el primer cuadro y hasta el final, también en el equipo más justo", () => {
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
      expect(triangulos(mundo), `${n} desde ${abre}`).toBeLessThan(antes * 0.5);
      expect(triangulos(mundo), `${n} desde ${abre}`).toBeLessThanOrEqual(64 * 1000);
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
      expect(ahora.filter((x, i) => i > 1 && x !== antes[i]).length).toBeLessThanOrEqual(67);
      antes = ahora;
    }
    expect(antes.filter((x, i) => i > 1 && x !== alEmpezar[i]).length).toBeGreaterThan(190);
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
