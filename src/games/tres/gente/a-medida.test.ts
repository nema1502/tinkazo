import { Matrix4, Triangle, Vector3 } from "three";
import { afterEach, beforeAll, describe, expect, it } from "vitest";
import { clave, SEPARADOR, type Clave } from "../../../personajes/clave";
import { elegir, PIEZAS } from "../../../personajes/motor";
import { semilla } from "../../../personajes/semilla";
import { aMedida, elegirMuneco, HECHOS, suyas, traerlas, type AMedida } from "./a-medida";
import { craneo } from "./cabeza";
import { paleta } from "./colores";
import { HUESO, TINTA } from "./cosas";
import { crearGente as crear, moldesGuardados, posar, POSES, type Distancia, type Gente } from "./gente";
import { crearRamo } from "./utileria";
import { FILA } from "./vinilo";

const k = (n: string): Clave => clave(n)!, tabla = HECHOS as Record<number, AMedida>, marcaDe = (n: string): number => semilla(`a medida ${k(n).split(SEPARADOR)[0]}`);
// Los de verdad no tienen el nombre escrito en ningún lado: acá le tocan a dos nombres inventados.
const MARCAS = Object.keys(HECHOS).map(Number), DE_MENTIRA = ["Zoila Prueba", "Zulma Prueba"], [VESTIDO, POLERA] = DE_MENTIRA as [string, string];
beforeAll(() => DE_MENTIRA.forEach((n, i) => { tabla[marcaDe(n)] = HECHOS[MARCAS[i]!]!; }));
const vivas: Gente[] = [], crearGente: typeof crear = (...p) => { const g = crear(...p); vivas.push(g); return g; };
afterEach(() => { for (const g of vivas.splice(0)) g.destruir(); });
const datosDe = (g: Gente): Float32Array => (g.malla.material as unknown as { userData: { datos: Float32Array } }).userData.datos;
const CUALQUIERA = Array.from({ length: 600 }, (_, i) => `${["Ana", "Carlos", "Alex"][i % 3]} P${i.toString(26).replace(/\d/g, (x) => "qrstuvwxyz"[+x]!)}`);

describe("los personajes hechos a medida", () => {
  // Va primera: después las formas ya están.
  it("sus formas llegan solas y nadie más cambia, y hasta que llegan hay un muñeco con sus colores", async () => {
    expect(suyas()).toBeUndefined();
    const g = crearGente([VESTIDO, "Ana"].map(k), { distancia: "lejos" }), ida = crearGente([k(POLERA)], { distancia: "lejos" }), puntos = (quien: number): number[] => { const a = g.malla.geometry.attributes; return Array.from({ length: a.quien!.count }, (_, i) => i).filter((i) => a.quien!.getX(i) === quien).flatMap((i) => [a.position!.getX(i), a.position!.getY(i), a.position!.getZ(i)]); };
    const antes = puntos(0), ana = puntos(1), colores = Array.from(datosDe(g)), deLaIda = ida.malla.geometry.attributes.position!.count;
    expect(antes.length).toBeGreaterThan(2000);
    // Tres piezas por persona, y las que se moldean solo para medir una cabeza no quedan.
    expect(moldesGuardados()).toBe(9);
    ida.destruir();
    expect(await traerlas()).toBe(true);
    // Lo que hace `crearGente` cuando llegan va en la misma fila de promesas.
    await Promise.resolve();
    expect(puntos(0)).not.toEqual(antes);
    expect(puntos(1)).toEqual(ana);
    // Las piezas de reemplazo se sueltan, también las de la que ya se fue.
    expect(moldesGuardados()).toBe(6);
    expect(Array.from(datosDe(g))).toEqual(colores);
    // Una sala que ya se fue no se vuelve a armar.
    expect(ida.malla.geometry.attributes.position!.count).toBe(deLaIda);
    // Y a la siguiente ya sale entera de una vez.
    const otra = crearGente([k(VESTIDO)], { distancia: "lejos" });
    expect(otra.malla.geometry.attributes.position!.count * 3).toBe(puntos(0).length);
  });

  it("salen solo de su marca: a nadie más le toca, y los de siempre conservan sus piezas", () => {
    expect(MARCAS).toHaveLength(2);
    for (const n of CUALQUIERA) {
      const c = k(n), { suma: _suma, hecho, ...piezas } = elegirMuneco(c);
      expect(aMedida(c), n).toBeUndefined();
      expect(hecho).toBe(false);
      expect(piezas).toEqual(elegir(c));
    }
    for (const n of DE_MENTIRA) {
      expect(elegirMuneco(k(n)).hecho).toBe(true);
      // Vale también con el orden de una lista pegado atrás, y con otras mayúsculas.
      expect(aMedida(`${k(n)}${SEPARADOR}x` as Clave)).toBe(aMedida(k(n.toUpperCase())));
    }
  });

  it("llevan piezas que existen y colores de verdad, y nada grande va de dorado", async () => {
    await traerlas();
    for (const n of DE_MENTIRA) {
      const { piezas, colores } = aMedida(k(n))!, p = elegirMuneco(k(n));
      expect(PIEZAS.cabezas).toContain(p.cabeza);
      expect(PIEZAS.caras).toContain(p.cara);
      expect(PIEZAS.poses).toContain(p.pose);
      expect(PIEZAS.detalles).toContain(p.detalle);
      expect([...PIEZAS.pelos, ...Object.keys(suyas()!.pelo)]).toContain(p.pelo);
      expect([...PIEZAS.cuerpos, ...Object.keys(suyas()!.ropas)]).toContain(p.cuerpo);
      expect(piezas.suma!.split(" ").every((x) => /^(serena|labios|pestañas|aro|cadenita|pecas|aritos)$/.test(x))).toBe(true);
      for (const [lugar, color] of Object.entries(colores)) {
        expect(Object.keys(TINTA)).toContain(lugar);
        expect(color).toMatch(/^#[0-9a-f]{6}$/);
        const [r, g, b] = [1, 3, 5].map((i) => parseInt(color.slice(i, i + 2), 16)) as [number, number, number];
        // Lo amarillo es solo lo chiquito: los aritos, la cadenita y el centro de una flor.
        if (lugar !== "cosa") expect(r > 200 && g > 160 && b < 110, lugar).toBe(false);
      }
    }
  });

  it("pesan más que los demás, pero tienen un tope en cada distancia", async () => {
    await traerlas();
    for (const n of DE_MENTIRA) for (const [distancia, tope] of [["cerca", 26_000], ["lejos", 2100], ["muylejos", 1300]] as const) expect(crearGente([k(n)], { distancia }).malla.geometry.drawRange.count / 3, `${n} ${distancia}`).toBeLessThan(tope);
  });

  it("con la misma ropa, la cadenita la lleva solo quien la tiene", async () => {
    await traerlas();
    const marca = marcaDe("Zita Prueba"), suyo = aMedida(k(VESTIDO))!, cuantos = (nombres: string[], i: number): number => { const g = crearGente(nombres.map(k), { distancia: "lejos" }), q = g.malla.geometry.attributes.quien!, n = Array.from(q.array).filter((x) => x === i).length; g.destruir(); return n; };
    tabla[marca] = { ...suyo, piezas: { ...suyo.piezas, suma: suyo.piezas.suma!.replace(" cadenita", "") } };
    try {
      const [con, sin] = [cuantos([VESTIDO], 0), cuantos(["Zita Prueba"], 0)];
      expect(sin).toBeLessThan(con);
      expect([cuantos([VESTIDO, "Zita Prueba"], 1), cuantos(["Zita Prueba", VESTIDO], 1)]).toEqual([sin, con]);
    } finally {
      delete tabla[marca];
    }
  });

  it("cuando ganan van en dorado igual que todos", () => {
    for (const n of DE_MENTIRA) {
      const c = k(n), p = elegirMuneco(c), gana = paleta(c, p, true), marca = marcaDe(n), suyo = tabla[marca]!;
      expect(gana).not.toEqual(paleta(c, p));
      delete tabla[marca];
      expect(paleta(c, p, true)).toEqual(gana);
      tabla[marca] = suyo;
    }
  });
});

describe("nada atraviesa nada", () => {
  type Punto = [number, number, number];
  /** Dónde queda un punto de un hueso, con la misma cuenta que hace la placa. */
  const en = (d: Float32Array, h: number, x: number, y: number, z: number): Punto => { const o = h * 12; return [d[o]! * x + d[o + 1]! * y + d[o + 2]! * z + d[o + 3]!, d[o + 4]! * x + d[o + 5]! * y + d[o + 6]! * z + d[o + 7]!, d[o + 8]! * x + d[o + 9]! * y + d[o + 10]! * z + d[o + 11]!]; };
  const lejosDe = ([x, y, z]: Punto, a: Punto, b: Punto): number => { const e = [b[0] - a[0], b[1] - a[1], b[2] - a[2]] as const, s = Math.max(0, Math.min(1, ((x - a[0]) * e[0] + (y - a[1]) * e[1] + (z - a[2]) * e[2]) / (e[0] ** 2 + e[1] ** 2 + e[2] ** 2 || 1))); return Math.hypot(a[0] + e[0] * s - x, a[1] + e[1] * s - y, a[2] + e[2] * s - z); };
  /** Recorre todas las poses de alguien en varios momentos. `mira` recibe cada punto ya en su lugar, con sus dos huesos. */
  function recorre(g: Gente, momentos: number, mira: (d: Float32Array, puntos: Punto[], huesos: ArrayLike<number>, donde: string) => void): void {
    const a = g.malla.geometry.attributes, P = a.position!.array, H = a.hueso!.array;
    for (const pose of POSES) for (let m = 0; m < momentos; m++) {
      const gesto = /tira|pega|ataja|bosteza/.test(pose);
      posar(g, pose, 0.13 + m * 0.41, 0, gesto ? { avance: (m + 0.5) / momentos } : {});
      g.fin();
      const d = datosDe(g), puntos = Array.from({ length: a.quien!.count }, (_, i): Punto => { const w = H[4 * i + 2]! / 255, p = en(d, H[4 * i]!, P[3 * i]!, P[3 * i + 1]!, P[3 * i + 2]!); if (!w) return p; const q = en(d, H[4 * i + 1]!, P[3 * i]!, P[3 * i + 1]!, P[3 * i + 2]!); return [p[0] + (q[0] - p[0]) * w, p[1] + (q[1] - p[1]) * w, p[2] + (q[2] - p[2]) * w]; });
      mira(d, puntos, H, `${pose} ${m}`);
    }
  }
  const deLaCabeza = (h: number): boolean => h === HUESO.cabeza || h === HUESO.pelo;

  it("los brazos y las manos rodean la cabeza, el pelo largo, las trenzas y los gorros en todas las poses", async () => {
    await traerlas();
    // Los dos a medida, y alguien con cada pelo y cada largo.
    const quienes = new Map<string, string>(DE_MENTIRA.map((n) => [n, n]));
    for (const n of CUALQUIERA) { const { pelo, suelto } = elegirMuneco(k(n)); if (!quienes.has(pelo + suelto)) quienes.set(pelo + suelto, n); }
    expect(quienes.size).toBeGreaterThan(15);
    const malos = new Map<string, number>();
    for (const [que, n] of quienes) {
      const p = elegirMuneco(k(n)), lado = p.lado === "derecha" ? -1 : 1, manga = /remera/.test(p.cuerpo) ? 2.1 : 2.7;
      recorre(crearGente([k(n)], { distancia: "lejos" }), 6, (d, puntos, H, donde) => {
        const tramos = [0, 3].flatMap((l) => { const x = (l ? -8.8 : 8.8) * lado, mano = l || !donde.startsWith("senala") ? HUESO.mano + l : HUESO.dedo; return [[en(d, HUESO.codo + l, x, 19.3, 0), en(d, HUESO.codo + l, x, 13, 0), manga], [en(d, mano, x, 11, 0), en(d, mano, x, 8.6, 0), 1.6]] as const; });
        // Lo que está muy adentro del cráneo no toca ninguna superficie: se mira aparte.
        const inversa = new Matrix4().fromArray([...d.slice(HUESO.cabeza * 12, HUESO.cabeza * 12 + 12), 0, 0, 0, 1]).transpose().invert(), v = new Vector3(), s = craneo(p.cabeza);
        for (const [a, b] of tramos) for (const q of [0, 0.5, 1]) {
          const { x, y, z } = v.set(...a).lerp(new Vector3(...b), q).applyMatrix4(inversa), alto = y - 43, [ancho, fondo] = s.en(Math.max(-13, Math.min(12.7, alto)));
          if (Math.abs(alto) < 12.5 && Math.hypot(x / ancho, z / fondo) < 0.99) malos.set(`${que}: ${donde}, adentro de la cabeza`, 9);
        }
        puntos.forEach((punto, i) => {
          if (!deLaCabeza(H[4 * i]!)) return;
          for (const [a, b, r] of tramos) { const entra = r - lejosDe(punto, a, b); if (entra > 1.1) malos.set(`${que}: ${donde}`, Math.max(entra, malos.get(`${que}: ${donde}`) ?? 0)); }
        });
      });
    }
    expect([...malos].map(([q, x]) => `${q} ${x.toFixed(1)}`)).toEqual([]);
  }, 30_000);

  it("de lejos y de muy lejos los brazos se doblan en el mismo lugar que de cerca, y ninguna manga se parte", async () => {
    await traerlas();
    // Los dos a medida, y alguien con cada ropa.
    const quienes = new Map<string, string>(DE_MENTIRA.map((n) => [n, n]));
    for (const n of CUALQUIERA) { const { cuerpo } = elegirMuneco(k(n)); if (!quienes.has(cuerpo)) quienes.set(cuerpo, n); }
    expect(quienes.size).toBe(PIEZAS.cuerpos.length + 2);
    const deBrazo = (h: number): boolean => [HUESO.brazo, HUESO.codo, HUESO.brazo + 3, HUESO.codo + 3].includes(h), malos: string[] = [];
    for (const [que, n] of quienes) {
      const [cerca, ...otras] = (["cerca", "lejos", "muylejos"] as const).map((distancia: Distancia) => crearGente([k(n)], { distancia }));
      for (const pose of ["saluda", "alienta", "festeja", "gana", "ataja", "lamenta"] as const) for (const t of [0.6, 1.1]) {
        const brazos = (g: Gente): { puntos: Vector3[]; tela: Triangle[] } => {
          posar(g, pose, t, 0, pose === "ataja" ? { avance: t / 2 } : {});
          g.fin();
          const a = g.malla.geometry.attributes, H = a.hueso!, P = a.position!, idx = g.malla.geometry.index!, d = datosDe(g);
          const puntos = Array.from({ length: P.count }, (_, i) => { const p = [P.getX(i), P.getY(i), P.getZ(i)] as const; return new Vector3(...en(d, H.getX(i), ...p)).lerp(new Vector3(...en(d, H.getY(i), ...p)), H.getZ(i) / 255); });
          const tela = Array.from({ length: g.malla.geometry.drawRange.count / 3 }, (_, i) => [0, 1, 2].map((j) => idx.getX(3 * i + j))).filter((l) => l.every((i) => deBrazo(H.getX(i)))).map(([x, y, z]) => new Triangle(puntos[x!], puntos[y!], puntos[z!]));
          return { puntos: puntos.filter((_, i) => i % 3 === 0 && deBrazo(H.getX(i))), tela };
        };
        // Todo punto del brazo de cerca tiene la tela de las otras versiones al lado. Si falta, ahí hay un hueco o el brazo va por otra parte.
        const { puntos } = brazos(cerca!), q = new Vector3();
        otras.forEach((g, i) => {
          const { tela } = brazos(g), falta = Math.max(...puntos.map((p) => Math.min(...tela.map((x) => x.closestPointToPoint(p, q).distanceTo(p)))));
          if (falta > 3) malos.push(`${que} ${pose} ${["lejos", "muy lejos"][i]} ${falta.toFixed(1)}`);
        });
      }
    }
    expect(malos).toEqual([]);
  }, 30_000);

  it("nadie se mueve distinto según quién esté antes en la lista", async () => {
    await traerlas();
    // De a dos con la misma cabeza y el mismo pelo, y otra cara: unos lentes también ocupan lugar.
    const grupos = new Map<string, Map<string, string>>();
    for (const n of CUALQUIERA) { const p = elegirMuneco(k(n)), q = `${p.cabeza} ${p.pelo} ${p.suelto}`; grupos.set(q, (grupos.get(q) ?? new Map<string, string>()).set(p.cara, n)); }
    const LENTES = /redondos|cuadrados|sol/;
    let pares = 0;
    for (const caras of grupos.values()) {
      const lentes = [...caras].find(([cara]) => LENTES.test(cara))?.[1], sin = [...caras].find(([cara]) => !LENTES.test(cara))?.[1];
      if (!lentes || !sin || ++pares > 12) continue;
      const suelta = (nombres: string[]): number[] => {
        const g = crearGente(nombres.map(k), { distancia: "lejos" }), i = nombres.length - 1, todo: number[] = [];
        for (const pose of POSES) { posar(g, pose, 1.1, i, /ataja|bosteza/.test(pose) ? { avance: 0.5 } : {}); g.fin(); todo.push(...datosDe(g).slice(i * FILA * 4, (i + 1) * FILA * 4)); }
        g.destruir();
        return todo;
      };
      expect(suelta([lentes, sin])).toEqual(suelta([sin]));
      expect(suelta([sin, lentes])).toEqual(suelta([lentes]));
    }
    expect(pares).toBeGreaterThan(5);
  });

  it("las piernas y los zapatos quedan adentro de la pollera, y el ruedo no se da vuelta", async () => {
    await traerlas();
    const VUELTA = 36, malos: string[] = [];
    let abiertas = 0;
    recorre(crearGente([k(VESTIDO)]), 6, (d, puntos, H, donde) => {
      // En el espacio de la cadera, para que valga también acostada. La tela se mide dando la vuelta y por alturas.
      const inversa = new Matrix4().fromArray([...d.slice(HUESO.cadera * 12, HUESO.cadera * 12 + 12), 0, 0, 0, 1]).transpose().invert(), v = new Vector3(), tela = new Map<string, number>(), casilla = (x: number, z: number): number => Math.floor((Math.atan2(x, z) / Math.PI / 2 + 0.5) * VUELTA) % VUELTA;
      const alla = puntos.map((p): Punto => v.set(...p).applyMatrix4(inversa).toArray());
      let ruedo = Infinity;
      alla.forEach(([x, y, z], i) => {
        if (H[4 * i + 1] !== HUESO.cuelga || (H[4 * i + 3] !== TINTA.ropa && H[4 * i + 3] !== TINTA.ropa2)) return;
        const c = `${casilla(x, z)} ${Math.round(y)}`;
        tela.set(c, Math.max(tela.get(c) ?? 0, Math.hypot(x, z)));
        ruedo = Math.min(ruedo, y);
      });
      expect(ruedo, donde).toBeGreaterThan(5.5);
      expect(ruedo, donde).toBeLessThan(11.5);
      if (ruedo > 8) abiertas++;
      alla.forEach(([x, y, z], i) => {
        const h = H[4 * i]!;
        if (h < HUESO.pierna || h > HUESO.pierna + 3 || y < ruedo + 0.4) return;
        const cerca = [-1, 0, 1].flatMap((j) => tela.get(`${casilla(x, z)} ${Math.round(y) + j}`) ?? []);
        if (cerca.length && Math.hypot(x, z) > Math.min(...cerca) + 0.25) malos.push(donde);
      });
    });
    expect([...new Set(malos)]).toEqual([]);
    // Sentada y montada el ruedo sube de verdad: si no, la prueba de arriba no estaría mirando nada.
    expect(abiertas).toBeGreaterThan(6);
  });

  it.each(["sostiene", "gana"] as const)("con %s, el ramo va entre las manos: no las atraviesa, ni a la cabeza, y no flota", async (pose) => {
    await traerlas();
    for (const n of DE_MENTIRA) for (const t of [0.2, 1.1, 2.3]) {
      const g = crearGente([k(n)], { distancia: "lejos" }), ramo = crearRamo(), lado = elegirMuneco(k(n)).lado === "derecha" ? -1 : 1;
      g.sostener(0, ramo.malla);
      posar(g, pose, t);
      g.fin();
      const d = datosDe(g), pos = ramo.malla.geometry.attributes.position!, v = new Vector3(), flores = Array.from({ length: pos.count }, (_, i): Punto => v.fromBufferAttribute(pos, i).applyMatrix4(ramo.malla.matrix).toArray());
      for (const l of [0, 3]) {
        const x = (l ? -8.8 : 8.8) * lado, palma = [en(d, HUESO.mano + l, x, 11, 0), en(d, HUESO.mano + l, x, 8.6, 0)] as const, cerca = Math.min(...flores.map((p) => lejosDe(p, ...palma)));
        expect(cerca, `${n} ${t}`).toBeGreaterThan(0.7);
        expect(cerca, `${n} ${t}`).toBeLessThan(6);
      }
      for (const p of flores) { const [x, y, z] = v.set(...p).applyMatrix4(new Matrix4().fromArray([...d.slice(HUESO.cabeza * 12, HUESO.cabeza * 12 + 12), 0, 0, 0, 1]).transpose().invert()).toArray(); expect(Math.hypot(x / 13, (y - 43) / 13.5, z / 12), `${n} ${t}`).toBeGreaterThan(1); }
      // Al soltarlo, las manos vuelven a donde iban.
      g.soltar(ramo.malla);
      posar(g, pose, t);
      g.fin();
      const suelta = Array.from(datosDe(g)), sola = crearGente([k(n)], { distancia: "lejos" });
      posar(sola, pose, t);
      sola.fin();
      expect(suelta).toEqual(Array.from(datosDe(sola)));
      ramo.destruir();
    }
  });

  it("los brazos rodean la cabeza sin dar saltos de un cuadro al otro", async () => {
    await traerlas();
    for (const n of [...DE_MENTIRA, CUALQUIERA.find((x) => elegir(k(x)).pelo === "trenzas")!, CUALQUIERA.find((x) => elegir(k(x)).pelo === "sombrero")!]) {
      const g = crearGente([k(n)], { distancia: "lejos" }), x = elegir(k(n)).lado === "derecha" ? -8.8 : 8.8;
      for (const pose of POSES) {
        let antes: Punto[] | undefined;
        for (let i = 0; i < 90; i++) {
          posar(g, pose, i / 60, 0, /tira|pega|ataja|bosteza/.test(pose) ? { avance: i / 89 } : {});
          g.fin();
          const d = datosDe(g), ahora = [en(d, HUESO.codo, x, 19.3, 0), en(d, HUESO.codo + 3, -x, 19.3, 0), en(d, HUESO.mano, x, 11, 0), en(d, HUESO.pelo, x, 26, 0)];
          ahora.forEach((p, q) => { if (antes) expect(Math.hypot(...p.map((e, f) => e - antes![q]![f]!)), `${n} ${pose} ${i} ${q}`).toBeLessThan(4.2); });
          antes = ahora;
        }
      }
    }
  }, 30_000);
});
