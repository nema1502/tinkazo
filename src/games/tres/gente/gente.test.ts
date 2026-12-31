import { Color, Line3, Matrix4, PerspectiveCamera, Vector3, type BufferAttribute, type Material, type WebGLRenderer } from "three";
import { afterEach, describe, expect, it } from "vitest";
import { clave, type Clave } from "../../../personajes/clave";
import { elegir, PIEZAS, type Eleccion } from "../../../personajes/motor";
import { craneo, gestos, moldearCabeza } from "./cabeza";
import { paleta } from "./colores";
import { HUESO, HUESOS, TINTAS } from "./cosas";
import { ATRAPA, crearGente as crear, guardarMoldes, moldear, moldesGuardados, posar, POSES, type Agarre, type ComoPosa, type Distancia, type Gente, type Pose } from "./gente";
import { Taller, type Nivel } from "./malla";
import { moldearPelo } from "./pelos";
import { moldearCuerpo } from "./ropa";
import { crearVela } from "./utileria";
import { FILA, LUZ } from "./vinilo";

const k = (n: string): Clave => clave(n)!;
// Al terminar cada prueba se suelta a todos, como al terminar un juego.
const vivas: Gente[] = [], crearGente: typeof crear = (...p) => { const g = crear(...p); vivas.push(g); return g; }, crearMuneco = (c: Clave, distancia: Distancia = "cerca"): Gente => crearGente([c], { distancia });
afterEach(() => { for (const g of vivas.splice(0)) g.destruir(); });
const NOMBRES = ["Ana", "Beto", "Nora", ...Array.from({ length: 57 }, (_, i) => `Persona ${"abcdefghijklmnopqrstuvwxyz"[i % 26]}${"mnprst"[i % 6]}`)];

/** Moldea unas piezas sueltas, sin armar a nadie. */
function moldea(p: Partial<Eleccion>, nivel: Nivel): Taller {
  const e = { ...elegir(k("Ana")), suelto: "nada", detalle: "nada", ...p } as Eleccion, t = new Taller(nivel), s = craneo(e.cabeza);
  moldearCuerpo(t, e.cuerpo, e.detalle);
  t.cero = [0, 43, 0];
  moldearCabeza(t, s, e.cara);
  moldearPelo(t, s, e.pelo, e.suelto);
  return t;
}
/** Lo que lee la placa: los huesos y los colores de cada uno. */
const datosDe = (g: Gente): Float32Array => (g.malla.material as unknown as { userData: { datos: Float32Array } }).userData.datos ?? DATOS.get(g)!;
const DATOS = new WeakMap<Gente, Float32Array>();
/** Dónde queda cada punto, con la misma cuenta que hace la placa. Los que no se muestran no van, salvo con `escondidos`. */
function puntos(g: Gente, solo: (hueso: number) => boolean = () => true, escondidos = false): [number, number, number][] {
  const { norma, hueso, quien } = g.malla.geometry.attributes, reposo = REPOSO.get(g) ?? g.malla.geometry.attributes.position!.array, d = datosDe(g), salida: [number, number, number][] = [];
  expect(norma).toBeDefined();
  for (let i = 0; i < quien!.count; i++) {
    const f0 = quien!.getX(i) * FILA * 4, a = hueso!.getX(i), w = hueso!.getZ(i) / 255, p: [number, number, number] = [0, 0, 0];
    for (const [h, m] of [[a, 1 - w], [hueso!.getY(i), w]] as const) for (let f = 0; f < 3; f++) { const o = f0 + h * 12 + f * 4; p[f]! += m * (d[o]! * reposo[3 * i]! + d[o + 1]! * reposo[3 * i + 1]! + d[o + 2]! * reposo[3 * i + 2]! + d[o + 3]!); }
    const o = f0 + a * 12;
    if (solo(a) && (escondidos || d[o] || d[o + 1] || d[o + 2])) salida.push(p);
  }
  return salida;
}
const REPOSO = new WeakMap<Gente, ArrayLike<number>>();
/** Qué parte de los triángulos mira hacia donde dice su normal: uno al revés no se ve, y deja un agujero. */
function derechos(t: Taller): number {
  let bien = 0, mal = 0;
  for (let i = 0; i < t.idx.length; i += 3) {
    const [a, b, c] = [0, 1, 2].map((j) => t.idx[i + j]! * 3) as [number, number, number], P = t.pos, N = t.nor;
    const u = [0, 1, 2].map((j) => P[b + j]! - P[a + j]!), v = [0, 1, 2].map((j) => P[c + j]! - P[a + j]!);
    const n = [u[1]! * v[2]! - u[2]! * v[1]!, u[2]! * v[0]! - u[0]! * v[2]!, u[0]! * v[1]! - u[1]! * v[0]!], area = Math.hypot(...n);
    if (area < 1e-3) continue;
    if ([0, 1, 2].reduce((s, j) => s + n[j]! * (N[a + j]! + N[b + j]! + N[c + j]!), 0) > 0) bien += area;
    else mal += area;
  }
  return bien / (bien + mal);
}

describe("la gente en 3D", () => {
  const variantes: [string, Partial<Eleccion>][] = [
    ...PIEZAS.pelos.map((pelo): [string, Partial<Eleccion>] => [pelo, { pelo, suelto: "largo" }]),
    ...PIEZAS.cuerpos.map((cuerpo): [string, Partial<Eleccion>] => [cuerpo, { cuerpo }]),
    ...PIEZAS.detalles.map((detalle): [string, Partial<Eleccion>] => [detalle, { detalle }]),
    ...PIEZAS.caras.map((cara): [string, Partial<Eleccion>] => [cara, { cara }]),
    ...PIEZAS.cabezas.map((cabeza): [string, Partial<Eleccion>] => [cabeza, { cabeza }]),
  ];
  it.each(variantes)("%s se moldea entera, en las tres distancias", (_nombre, p) => {
    for (const nivel of [0, 1, 2] as const) {
      const t = moldea(p, nivel);
      expect(t.pos.every(Number.isFinite) && t.nor.every(Number.isFinite)).toBe(true);
      expect(Math.max(...t.idx)).toBeLessThan(t.pos.length / 3);
      expect(derechos(t)).toBeGreaterThan([0.985, 0.96, 0.93][nivel]!);
      expect(t.idx.length / 3).toBeLessThan([10_500, 1900, 1000][nivel]!);
      // Pisa en el piso y nadie mide el doble que otro.
      const alturas = t.pos.filter((_, i) => i % 3 === 1);
      expect(Math.min(...alturas)).toBeGreaterThan(-0.05);
      expect(Math.max(...alturas)).toBeGreaterThan(55);
      expect(Math.max(...alturas)).toBeLessThan(67);
    }
  });

  it("sesenta personas van en una sola malla, y cada distancia pesa mucho menos que la anterior", () => {
    const claves = NOMBRES.map(k), por = (d: Distancia): number => {
      const g = crearGente(claves, { distancia: d }), n = g.malla.geometry.drawRange.count / 3 / claves.length;
      expect(g.malla.children).toHaveLength(0);
      g.destruir();
      return n;
    };
    const [cerca, lejos, muylejos] = [por("cerca"), por("lejos"), por("muylejos")];
    expect(cerca).toBeLessThan(9000);
    expect(lejos).toBeLessThan(cerca / 4.5);
    expect(muylejos).toBeLessThan(lejos / 1.6);
  });

  it("sale solo de la clave y de la hora, y no importa qué se dibujó antes", () => {
    const datos = (n: string, t: number, antes?: number): number[] => {
      const g = crearMuneco(k(n));
      g.poner(0, 3, 0, 7, 0.4);
      if (antes) { posar(g, "pega", antes); g.fin(); }
      posar(g, "saluda", t);
      g.fin();
      return Array.from(datosDe(g));
    };
    expect(datos("Ana", 1.2)).toEqual(datos("ANA ", 1.2, 5));
    expect(datos("Ana", 1.2)).not.toEqual(datos("Ana", 1.3));
  });

  it.each(POSES)("%s: los huesos son números, se ve un solo juego de ojos y una sola boca, y nadie se hunde ni flota", (pose) => {
    for (const n of ["Ana", "Beto", "Nora"]) for (const t of [0, 0.37, 0.8, 1.1, 2.9]) {
      const g = crearMuneco(k(n), "lejos");
      posar(g, pose, t);
      g.fin();
      const d = datosDe(g), hueso = (h: number): Float32Array => d.slice(h * 12, h * 12 + 12);
      expect(d).toHaveLength(FILA * 4);
      expect(d.every(Number.isFinite)).toBe(true);
      const alaVista = (desde: number, cuantos: number): number => Array.from({ length: cuantos }, (_, i) => i).filter((i) => hueso(desde + i).some((x) => x !== 0)).length;
      expect([alaVista(HUESO.ojos, 3), alaVista(HUESO.boca, 6)]).toEqual([1, 1]);
      if (pose === "sentado" || pose === "monta" || pose === "duerme" || pose === "cuelga") continue;
      const piso = Math.min(...puntos(g).map((p) => p[1]));
      expect(piso).toBeGreaterThan(-0.45);
      if (pose !== "festeja" && pose !== "corre" && pose !== "ataja") expect(piso).toBeLessThan(1);
    }
  });

  it("de una pose a otra se pasa sin saltos: en 0 es la primera y en 1, la segunda", () => {
    const g = crearMuneco(k("Ana")), en = (pose: Pose, como: ComoPosa = {}): number[] => { posar(g, pose, 1, 0, como); g.fin(); return Array.from(datosDe(g)); };
    const cerca = (a: number[], b: number[]): number => Math.max(...a.map((x, i) => Math.abs(x - b[i]!)));
    expect(cerca(en("alienta", { desde: "quieto", k: 0 }), en("quieto"))).toBeLessThan(1e-4);
    expect(en("alienta", { desde: "quieto", k: 1 })).toEqual(en("alienta"));
    // De a un cuadro, la mano nunca salta.
    const mano = (): Vector3 => new Vector3().setFromMatrixPosition(g.agarre(0, "habil"));
    en("quieto");
    let antes = mano();
    for (let i = 1; i <= 30; i++) {
      en("alienta", { desde: "quieto", k: i / 30 });
      const ahora = mano();
      expect(ahora.distanceTo(antes)).toBeLessThan(3);
      antes = ahora;
    }
  });

  it("mira hacia donde se le dice, para los dos lados y también en el espejo", () => {
    const nombres = [NOMBRES.find((n) => elegir(k(n)).lado === "derecha")!, NOMBRES.find((n) => elegir(k(n)).lado === "izquierda")!];
    for (const n of nombres) for (const giro of [0, 2]) {
      const g = crearMuneco(k(n));
      g.poner(0, 10, 0, -5, giro);
      const hacia = (lado: number): number => {
        const [x, z] = [10 + 100 * Math.sin(giro + lado), -5 + 100 * Math.cos(giro + lado)];
        posar(g, "quieto", 0, 0, { mira: [x, 43, z] });
        g.fin();
        // El frente de la cabeza, contra el frente de la persona.
        const d = datosDe(g), o = HUESO.cabeza * 12, nariz = Math.atan2(d[o + 2]!, d[o + 10]!) - giro;
        return Math.atan2(Math.sin(nariz), Math.cos(nariz));
      };
      for (const lado of [0.7, -0.7]) expect(Math.abs(hacia(lado) - lado)).toBeLessThan(0.12);
      // A lo que tiene atrás no se da vuelta, y no hay un salto de un lado al otro.
      expect(Math.abs(hacia(3.1) - hacia(-3.1))).toBeLessThan(0.15);
    }
  });

  it("lo que sostiene lo sigue, y al soltarlo se queda donde estaba", () => {
    const g = crearMuneco(k("Ana")), vela = crearVela();
    g.poner(0, 50, 0, 20, 1, 2);
    g.sostener(0, vela.malla);
    posar(g, "sostiene", 1);
    g.fin();
    const lugar = (): Vector3 => new Vector3().setFromMatrixPosition(vela.malla.matrix), en = lugar();
    expect(en.y).toBeGreaterThan(2 * 14);
    expect(en.y).toBeLessThan(2 * 24);
    expect(Math.hypot(en.x - 50, en.z - 20)).toBeGreaterThan(2 * 6);
    g.soltar(vela.malla);
    posar(g, "gana", 1);
    g.fin();
    vela.malla.updateMatrix();
    expect(lugar().distanceTo(en)).toBeLessThan(1e-3);
    // Con la mano que señala también se agarra: la palma está en el mismo lugar.
    posar(g, "senala", 1);
    expect(new Vector3().setFromMatrixPosition(g.agarre(0, "habil")).distanceTo(new Vector3(50, 0, 20))).toBeGreaterThan(20);
    vela.destruir();
    g.destruir();
  });

  it("la luz de quien gana sale de entre sus manos, esté donde esté", () => {
    const g = crearMuneco(k("Ana"));
    g.poner(0, 50, 3, 20, 1, 2);
    g.alumbrar(0, 1);
    posar(g, "gana", 1);
    g.fin();
    const d = datosDe(g).slice(LUZ * 4, LUZ * 4 + 3), manos = g.agarre(0, "manos", new Matrix4()), debe = new Vector3(0, 12, 1).applyMatrix4(manos);
    expect(new Vector3(d[0], d[1], d[2]).distanceTo(debe)).toBeLessThan(1e-2);
    // Cerca de quien gana y a la altura de sus manos en alto, no a sus pies.
    expect(d[1]!).toBeGreaterThan(3 + 2 * 20);
    expect(Math.hypot(d[0]! - 50, d[2]! - 20)).toBeLessThan(2 * 28);
  });

  it("los brazos que suben no atraviesan la cabeza ni lo que lleva puesto", () => {
    const quienes = ["sombrero", "auriculares", "boina", "chulo", "lana", "gorra", "raya", "trenzas"].map((pelo) => {
      for (let i = 0; i < 4000; i++) { const c = k(`${i % 2 ? "Ana" : "Carlos"} P${i.toString(26).replace(/\d/g, (x) => "qrstuvwxyz"[+x]!)}`); if (elegir(c).pelo === pelo) return c; }
      throw new Error(`nadie lleva ${pelo}`);
    });
    const g = crearGente(quienes, { distancia: "lejos" }), gorro = new Set([16, 17]);
    for (const pose of ["gana", "festeja", "alienta", "saluda", "aplaude", "lamenta"] as const) for (const t of [0.2, 0.7, 1.3]) {
      quienes.forEach((_, i) => { g.poner(i, i * 1000, 0, 0); posar(g, pose, t, i); });
      g.fin();
      const { hueso, quien } = g.malla.geometry.attributes, d = datosDe(g), todos = puntos(g, undefined, true);
      const en = (i: number, h: number, x: number, y: number): Vector3 => { const o = (i * FILA + h * 3) * 4; return new Vector3(d[o]! * x + d[o + 1]! * y + d[o + 3]!, d[o + 4]! * x + d[o + 5]! * y + d[o + 7]!, d[o + 8]! * x + d[o + 9]! * y + d[o + 11]!); };
      const brazos = quienes.map((_, i) => [0, 3].flatMap((l) => { const x = (l ? -8.8 : 8.8) * (elegir(quienes[i]!).lado === "derecha" ? -1 : 1), codo = en(i, HUESO.codo + l, x, 19.3); return [new Line3(en(i, HUESO.brazo + l, x, 25.8), codo), new Line3(codo, en(i, HUESO.codo + l, x, 12))]; }));
      const p = new Vector3(), cerca = new Vector3();
      todos.forEach((xyz, v) => {
        if (hueso!.getX(v) !== HUESO.cabeza || !gorro.has(hueso!.getW(v))) return;
        for (const tramo of brazos[quien!.getX(v)]!) expect(tramo.closestPointToPoint(p.set(...xyz), true, cerca).distanceTo(p), `${pose} ${elegir(quienes[quien!.getX(v)]!).pelo}`).toBeGreaterThan(0.7);
      });
    }
  });

  it("quien duerme se apoya en el piso, lleve lo que lleve, y nada se le hunde", () => {
    const vistos = new Map<string, Clave>();
    for (let i = 0; vistos.size < PIEZAS.pelos.length + 1 && i < 30_000; i++) {
      const c = k(`${i % 2 ? "Ana" : "Carlos"} P${i.toString(26).replace(/\d/g, (x) => "qrstuvwxyz"[+x]!)}`), p = elegir(c), que = p.cuerpo === "poncho" ? "poncho" : p.pelo;
      if (!vistos.has(que)) vistos.set(que, c);
    }
    expect(vistos.size).toBe(PIEZAS.pelos.length + 1);
    for (const [que, c] of vistos) for (const t of [0.5, 3]) {
      const g = crearMuneco(c, "lejos");
      posar(g, "duerme", t);
      g.fin();
      const alturas = puntos(g).map((p) => p[1]);
      expect(Math.min(...alturas), que).toBeGreaterThan(-1.2);
      expect(Math.min(...alturas), que).toBeLessThan(1.8);
      // Acostado: nadie llega ni a la mitad de su alto de pie, salvo por el ala de un sombrero.
      expect(Math.max(...alturas), que).toBeLessThan(que === "sombrero" ? 48 : 43);
    }
  });

  it("lo que ataja queda entre las manos desde la mitad del gesto, y termina contra el pecho", () => {
    const g = crearMuneco(k("Ana")), en = (avance: number): { medio: Vector3; ancho: number } => {
      posar(g, "ataja", 1, 0, { avance });
      const punto = (d: Agarre): Vector3 => new Vector3().setFromMatrixPosition(g.agarre(0, d));
      return { medio: punto("manos"), ancho: punto("habil").distanceTo(punto("otra")) };
    };
    const [antes, agarra, llega] = [en(0.3), en(ATRAPA), en(1)];
    expect(agarra.ancho).toBeLessThan(antes.ancho);
    expect(agarra.medio.y).toBeGreaterThan(50);
    expect(llega.medio.y).toBeLessThan(28);
    expect(llega.medio.z).toBeGreaterThan(8);
    for (let a = ATRAPA; a <= 1; a += 0.05) expect(en(a).ancho).toBeLessThan(11);
  });

  it("sentado, el asiento queda donde se le dijo", () => {
    const g = crearMuneco(k("Beto"), "lejos");
    g.sentar(0, 0, 30, 0, 0, 1.5);
    posar(g, "sentado", 1);
    g.fin();
    const pelvis = puntos(g, (h) => h === HUESO.cadera);
    expect(Math.min(...pelvis.map((p) => p[1]))).toBeCloseTo(30, 0);
  });

  it("cambia de distancia sin moverse de lugar, y solo cuando hace falta", () => {
    const claves = NOMBRES.slice(0, 6).map(k), g = crearGente(claves, { distancia: "lejos", cambia: true }), camara = new PerspectiveCamera(30, 1, 1, 9000);
    const cuantos = (): number => { g.fin(); return g.malla.geometry.drawRange.count; };
    const lejos = cuantos();
    claves.forEach((_, i) => g.poner(i, i * 30, 0, 0));
    camara.position.set(75, 30, 260);
    camara.lookAt(75, 30, 0);
    g.segun(camara, 900);
    const cerca = cuantos();
    expect(cerca).toBeGreaterThan(lejos * 4);
    camara.position.z = 4000;
    g.segun(camara, 900);
    expect(cuantos()).toBeLessThan(lejos);
    // En el límite no va y viene: se tolera un poco antes de cambiar.
    const alto = (z: number): number => { camara.position.z = z; g.segun(camara, 900); return cuantos(); };
    alto(400);
    const limite = (900 * 56) / 2 / Math.tan((15 * Math.PI) / 180) / 150;
    expect(alto(limite * 1.05)).toBe(cerca);
    alto(limite * 1.4);
    expect(alto(limite * 0.95)).toBeLessThan(cerca / 3);
    g.destruir();
  });

  it("la versión que falta se arma recién cuando se pide, y queda igual que si hubiera estado de entrada", () => {
    const claves = NOMBRES.slice(0, 4).map(k), g = crearGente(claves, { distancia: "muylejos", cambia: true }), sola = moldesGuardados(), puntosDe = (x: Gente): number => x.malla.geometry.getAttribute("position").count;
    const antes = puntosDe(g);
    claves.forEach((_, i) => { g.poner(i, i * 30, 0, 0); posar(g, "saluda", 1, i); });
    g.fin();
    expect(moldesGuardados()).toBe(sola);
    let soltada = 0;
    g.malla.geometry.addEventListener("dispose", () => soltada++);
    g.acercar(2, "cerca");
    posar(g, "saluda", 1, 2);
    g.fin();
    expect(puntosDe(g)).toBeGreaterThan(antes);
    expect(soltada).toBe(1);
    // Lo que se dibuja es lo mismo que en una sala armada así desde el principio.
    const h = crearGente(claves, { distancia: (i) => (i === 2 ? "cerca" : "muylejos") });
    claves.forEach((_, i) => { h.poner(i, i * 30, 0, 0); posar(h, "saluda", 1, i); });
    h.fin();
    const dibujados = (x: Gente): number[][] => {
      const p = puntos(x, undefined, true), idx = x.malla.geometry.getIndex()!;
      return Array.from({ length: x.malla.geometry.drawRange.count }, (_, i) => p[idx.getX(i)]!.map((x) => Math.round(x * 1e4) + 0));
    };
    const [a, b] = [dibujados(g), dibujados(h)];
    expect(a.length).toBe(b.length);
    expect(a.filter((p, i) => p.join() !== b[i]!.join())).toHaveLength(0);
    // Volver no arma nada: ya estaba.
    g.acercar(2, "muylejos");
    g.fin();
    expect(soltada).toBe(1);
    expect(g.malla.geometry.drawRange.count).toBeLessThan(h.malla.geometry.drawRange.count);
  });

  it("se moldea antes, de a una pieza, y armar la sala ya no moldea nada", () => {
    const claves = NOMBRES.slice(0, 8).map(k), soltar = guardarMoldes();
    let hechos = 0;
    // Una vuelta es una pieza, o medir lo que alguien lleva en la cabeza.
    for (const _ of moldear(claves, "lejos")) {
      expect(moldesGuardados() - hechos).toBeLessThanOrEqual(1);
      hechos = moldesGuardados();
    }
    expect(hechos).toBeGreaterThan(8);
    crearGente(claves, { distancia: "lejos" }).destruir();
    // Se guardan aunque se haya ido la sala, y se van al soltarlos, una sola vez.
    expect(moldesGuardados()).toBe(hechos);
    const otra = guardarMoldes();
    soltar();
    soltar();
    expect(moldesGuardados()).toBe(hechos);
    otra();
    expect(moldesGuardados()).toBe(0);
  });

  it("con `despiertos`, de lejos también se ve a quien cerró los ojos, y quien los tiene riéndose los abre", () => {
    for (const fino of [true, false]) for (const cara of PIEZAS.caras) {
      const g = gestos(cara, fino), d = gestos(cara, fino, true);
      // Con lentes de sol no hay ojos que cerrar.
      if (!g.piezas.has(HUESO.ojos)) continue;
      if (fino) expect(g.piezas.get(g.ojos[1]!), cara).toBe("serenos");
      expect(d.piezas.get(d.ojos[1]!), cara).toBe("serenos");
      expect(d.ojos[0], cara).not.toBe(d.ojos[1]);
      // Los ojos riéndose son dos arcos: de lejos parecen cerrados.
      expect(d.piezas.get(d.ojos[0]!), cara).not.toBe("2");
      expect(d.piezas.get(d.ojos[2]!), cara).toBe(g.piezas.get(g.ojos[2]!));
    }
    expect(PIEZAS.caras.some((cara) => gestos(cara, false).piezas.get(HUESO.ojos) === "2")).toBe(true);
    // Y en la malla: con `duerme`, lo que se ve es el otro juego de ojos.
    const g = crearGente([k("Ana")], { distancia: "muylejos", despiertos: true }), ojo = (): number => { g.fin(); const x = datosDe(g); return [0, 1, 2].find((i) => x.slice((HUESO.ojos + i) * 12, (HUESO.ojos + i) * 12 + 12).some((q) => q !== 0))!; };
    posar(g, "sostiene", 1);
    const abiertos = ojo();
    posar(g, "duerme", 1);
    expect(ojo()).not.toBe(abiertos);
  });

  it("se puede armar con solo dos detalles y pasar de uno al otro, sin guardar el tercero", () => {
    const claves = NOMBRES.slice(0, 6).map(k), g = crearGente(claves, { distancia: "cerca", cambia: ["cerca", "muylejos"] }), solo = crearGente(claves, { distancia: "muylejos" }), cuantos = (q: Gente): number => { q.fin(); return q.malla.geometry.drawRange.count; };
    const antes = cuantos(g);
    claves.forEach((_, i) => g.acercar(i, "lejos"));
    expect(cuantos(g)).toBe(antes);
    claves.forEach((_, i) => g.acercar(i, "muylejos"));
    expect(cuantos(g)).toBe(cuantos(solo));
    claves.forEach((_, i) => g.acercar(i, "cerca"));
    expect(cuantos(g)).toBe(antes);
  });

  it("diez juegos seguidos no dejan nada", () => {
    for (let i = 0; i < 10; i++) {
      let sueltos = 0;
      const g = crearGente(NOMBRES.slice(0, 5).map(k)), vela = crearVela(), otra = crearMuneco(k("Ana"));
      g.sostener(0, vela.malla);
      const m = g.malla;
      for (const x of [m.geometry, m.material as Material, m.customDepthMaterial!]) x.addEventListener("dispose", () => sueltos++);
      expect(moldesGuardados()).toBeGreaterThan(0);
      g.destruir();
      g.dispose();
      expect(moldesGuardados()).toBeGreaterThan(0);
      otra.destruir();
      vela.dispose();
      expect(sueltos).toBe(3);
      expect(moldesGuardados()).toBe(0);
    }
  });

  it("si la placa no puede con el vinilo, la gente se mueve sin ella y nadie desaparece", () => {
    const g = crearGente(["Ana", "Beto"].map(k), { distancia: "lejos", cambia: true }), dibuja = (runnable: boolean, perdido = false): void => {
      const renderer = { capabilities: { maxVertexTextures: 16, maxTextureSize: 4096 }, info: { programs: [{ cacheKey: "x,vinilo", diagnostics: { runnable } }] }, getContext: () => ({ isContextLost: () => perdido }) };
      g.malla.onAfterRender(renderer as unknown as WebGLRenderer, null!, null!, null!, null!, null!);
    };
    g.poner(1, 100, 0, 0);
    const material = g.malla.material;
    DATOS.set(g, datosDe(g));
    REPOSO.set(g, g.malla.geometry.getAttribute("position").array);
    // Con el contexto perdido todavía no se sabe nada.
    dibuja(false, true);
    expect(g.malla.material).toBe(material);
    dibuja(false);
    expect(g.malla.material).not.toBe(material);
    posar(g, "saluda", 1, 1);
    g.fin();
    const esperados = puntos(g, undefined, true), pos = g.malla.geometry.getAttribute("position").array;
    let lejos = 0;
    esperados.forEach((p, i) => { for (let f = 0; f < 3; f++) lejos = Math.max(lejos, Math.abs(p[f]! - pos[3 * i + f]!)); });
    expect(lejos).toBeLessThan(0.01);
    const color = g.malla.geometry.getAttribute("color").array;
    expect(Math.max(...color)).toBeGreaterThan(0.5);
    // Con una versión nueva de alguien, los puntos son otros y se siguen moviendo todos.
    g.acercar(0, "muylejos");
    g.fin();
    const { position, normal, quien } = g.malla.geometry.attributes;
    expect(position!.count).toBeGreaterThan(pos.length / 3);
    expect([position!.count, normal!.count]).toEqual([quien!.count, quien!.count]);
    expect(Array.from({ length: quien!.count }, (_, i) => i).filter((i) => quien!.getX(i) === 1 && position!.getX(i) > 50).length).toBeGreaterThan(500);
    g.destruir();

    const bien = crearMuneco(k("Ana")), antes = bien.malla.material;
    bien.malla.onAfterRender({ capabilities: { maxVertexTextures: 16, maxTextureSize: 4096 }, info: { programs: [{ cacheKey: "vinilo" }] }, getContext: () => ({ isContextLost: () => false }) } as unknown as WebGLRenderer, null!, null!, null!, null!, null!);
    expect(bien.malla.material).toBe(antes);
  });

  it("sin el vinilo se mueve solo lo que se dibuja y solo quien cambió: tener más versiones listas no cuesta nada", () => {
    const claves = NOMBRES.slice(0, 6).map(k), solo = crearGente(claves, { distancia: "muylejos" }), g = crearGente(claves, { distancia: "cerca", cambia: ["cerca", "lejos", "muylejos"] });
    const dibujados = (x: Gente): number => new Set(Array.from({ length: x.malla.geometry.drawRange.count }, (_, i) => x.malla.geometry.index!.getX(i))).size;
    for (const x of [solo, g]) x.malla.onAfterRender({ capabilities: { maxVertexTextures: 0 }, info: { programs: null }, getContext: () => ({ isContextLost: () => false }) } as unknown as WebGLRenderer, null!, null!, null!, null!, null!);
    /** Cuántos puntos subiría la placa en este cuadro. Los da por subidos, como hace ella. */
    const subio = new Map<Gente, number>(), suben = (x: Gente): number => {
      const p = x.malla.geometry.getAttribute("position") as BufferAttribute, nuevo = p.version !== subio.get(x), cuantos = p.updateRanges.reduce((s, r) => s + r.count, 0) / 3;
      subio.set(x, p.version);
      for (const que of ["position", "normal", "color"]) (x.malla.geometry.getAttribute(que) as BufferAttribute).clearUpdateRanges();
      return nuevo ? cuantos || p.count : 0;
    };
    const mover = (x: Gente, quienes = claves.map((_, i) => i)): number => { for (const i of quienes) posar(x, "alienta", 1 + subio.size + i / 9, i); x.fin(); return suben(x); };
    for (const x of [solo, g]) suben(x);
    expect(g.malla.geometry.getAttribute("position").count).toBeGreaterThan(dibujados(g) * 1.2);
    expect(mover(g)).toBeLessThan(dibujados(g) * 1.02);
    claves.forEach((_, i) => g.acercar(i, "muylejos"));
    // Con todas las versiones armadas, de muy lejos sube lo mismo que una sala que tiene solo esa.
    expect(mover(g)).toBe(mover(solo));
    const uno = mover(g, [2]);
    expect(uno).toBeGreaterThan(0);
    expect(uno).toBeLessThan(mover(solo) / 3);
    // Nadie cambió: no sube nada, y la gente sigue ahí.
    const antes = Array.from(g.malla.geometry.getAttribute("position").array);
    g.fin();
    expect(suben(g)).toBe(0);
    expect(Array.from(g.malla.geometry.getAttribute("position").array)).toEqual(antes);
    // Si un cuadro no se llegó a dibujar, en el que sigue va lo de todos: a nadie le queda la pose de antes.
    posar(g, "saluda", 3, 1);
    g.fin();
    posar(g, "saluda", 3, 4);
    g.fin();
    expect(suben(g)).toBe(mover(solo));
  });

  it("a quien no se vuelve a posar se lo ve igual, y sigue la luz, el dorado y el lugar que se le cambie", () => {
    const claves = NOMBRES.slice(0, 3).map(k), g = crearGente(claves, { distancia: "lejos" }), de = (i: number): number[] => Array.from(datosDe(g).subarray(i * FILA * 4, (i + 1) * FILA * 4));
    claves.forEach((_, i) => { g.poner(i, i * 30, 0, 0); posar(g, "festeja", 2, i); });
    g.fin();
    const antes = [0, 1, 2].map(de);
    for (const cambia of [() => g.poner(1, 90, 0, 0), () => g.alumbrar(1, 1), () => g.oscurecer(1, 1), () => g.ganar(1), () => posar(g, "tira", 2, 1), () => g.sentar(1, 0, 40, 0)]) {
      const suyo = de(1);
      cambia();
      g.fin();
      expect(de(1)).not.toEqual(suyo);
    }
    expect([de(0), de(2)]).toEqual([antes[0], antes[2]]);
  });

  it("nadie lleva dorado hasta que gana", () => {
    const hsl = { h: 0, s: 0, l: 0 }, amarillos = (c: number[]): number => c.filter((x) => { new Color(x).getHSL(hsl); return hsl.s > 0.6 && hsl.l < 0.85 && hsl.h > 0.105 && hsl.h < 0.18; }).length;
    for (const n of NOMBRES) {
      const c = k(n), p = elegir(c);
      expect(paleta(c, p)).toHaveLength(TINTAS);
      expect(amarillos(paleta(c, p))).toBe(0);
      expect(amarillos(paleta(c, p, true))).toBeGreaterThan(3);
    }
  });
});
