import { Matrix4, Ray, Triangle, Vector3 } from "three";
import { afterEach, beforeAll, describe, expect, it } from "vitest";
import { clave, claveSola, SEPARADOR, VESTIDOR, type Clave } from "../../../personajes/clave";
import { elegir, PIEZAS } from "../../../personajes/motor";
import { semilla } from "../../../personajes/semilla";
import { todoQuieto } from "../../../prueba-todo-quieto";
import { CATALOGO, enchufe, escribir, NADA } from "../../../vestidor/codigo";
import { ladosDe } from "../guajojo-3d-gente";
import { aMedida, elegirMuneco, HECHOS, suyas, traerlas, type AMedida } from "./a-medida";
import { abrigado } from "./abrigo";
import { CENTRO, craneo } from "./cabeza";
import { paleta } from "./colores";
import { HUESO, TINTA } from "./cosas";
import { crearGente as crear, moldesGuardados, posar, POSES, type Distancia, type Gente } from "./gente";
import { Taller } from "./malla";
import { moldearPelo } from "./pelos";
import { crearRamo } from "./utileria";
import { FILA } from "./vinilo";

const k = (n: string): Clave => clave(n)!, tabla = HECHOS as Record<number, AMedida>, marcaDe = (n: string): number => semilla(`a medida ${k(n).split(SEPARADOR)[0]}`);
// Los de verdad no tienen el nombre escrito en ningún lado: acá le tocan a tres nombres inventados.
const MARCAS = Object.keys(HECHOS).map(Number), DE_MENTIRA = ["Zoila Prueba", "Zulma Prueba", "Zenaida Prueba"], [VESTIDO, POLERA, FLORES] = DE_MENTIRA as [string, string, string];
// Las marcas son números y salen de menor a mayor, no en el orden en que están escritas.
const DE_QUIEN = [2327803981, 4029414295, 2049646261];
beforeAll(() => DE_MENTIRA.forEach((n, i) => { tabla[marcaDe(n)] = HECHOS[DE_QUIEN[i]!]!; }));
const vivas: Gente[] = [], crearGente: typeof crear = (...p) => { const g = crear(...p); vivas.push(g); return g; };
afterEach(() => { for (const g of vivas.splice(0)) g.destruir(); });
const datosDe = (g: Gente): Float32Array => (g.malla.material as unknown as { userData: { datos: Float32Array } }).userData.datos;
/** Las caras de una malla, con los números de sus tres puntos. */
const carasDe = (g: Gente): number[][] => { const { index, drawRange } = g.malla.geometry; return Array.from({ length: drawRange.count / 3 }, (_, q) => [0, 1, 2].map((j) => index!.getX(3 * q + j))); };
/** Los puntos de cada pieza suelta: sus caras van seguidas y comparten puntos. */
const sueltas = (caras: readonly number[][]): Set<number>[] => {
  const l: Set<number>[] = [];
  for (const c of caras) { const ultima = l[l.length - 1]; if (ultima && c.some((i) => ultima.has(i))) c.forEach((i) => ultima.add(i)); else l.push(new Set(c)); }
  return l;
};
const CUALQUIERA = Array.from({ length: 600 }, (_, i) => `${["Ana", "Carlos", "Alex"][i % 3]} P${i.toString(26).replace(/\d/g, (x) => "qrstuvwxyz"[+x]!)}`);

describe("los personajes hechos a medida", () => {
  // Va primera: después las formas ya están.
  it("sus formas llegan solas y nadie más cambia, y hasta que llegan hay un muñeco con sus colores", async () => {
    expect(suyas()).toBeUndefined();
    const g = crearGente([VESTIDO, "Ana", FLORES].map(k), { distancia: "lejos" }), ida = crearGente([k(POLERA)], { distancia: "lejos" }), puntos = (quien: number): number[] => { const a = g.malla.geometry.attributes; return Array.from({ length: a.quien!.count }, (_, i) => i).filter((i) => a.quien!.getX(i) === quien).flatMap((i) => [a.position!.getX(i), a.position!.getY(i), a.position!.getZ(i)]); };
    const antes = puntos(0), ana = puntos(1), flores = puntos(2), colores = Array.from(datosDe(g)), deLaIda = ida.malla.geometry.attributes.position!.count;
    expect(antes.length).toBeGreaterThan(2000);
    // Tres piezas por persona, y las que se moldean solo para medir una cabeza no quedan.
    expect(moldesGuardados()).toBe(12);
    ida.destruir();
    expect(await traerlas()).toBe(true);
    // `crearGente` las recibe por su lado, y puede ser un momento después.
    await todoQuieto();
    expect(puntos(0)).not.toEqual(antes);
    expect(puntos(1)).toEqual(ana);
    expect(puntos(2)).not.toEqual(flores);
    // Las piezas de reemplazo se sueltan, también las de la que ya se fue.
    expect(moldesGuardados()).toBe(9);
    expect(Array.from(datosDe(g))).toEqual(colores);
    // Una sala que ya se fue no se vuelve a armar.
    expect(ida.malla.geometry.attributes.position!.count).toBe(deLaIda);
    // Y a la siguiente ya sale entera de una vez.
    const otra = crearGente([k(VESTIDO)], { distancia: "lejos" });
    expect(otra.malla.geometry.attributes.position!.count * 3).toBe(puntos(0).length);
  });

  it("en el Guajojó duermen encima de su hoja: el cuerpo se corre para el lado de su muñeco, que puede no ser el de su nombre", () => {
    for (const n of DE_MENTIRA) expect(ladosDe([k(n)])).toEqual([elegirMuneco(k(n)).lado === "derecha" ? 1 : -1]);
    expect(DE_MENTIRA.some((n) => elegir(k(n)).lado !== elegirMuneco(k(n)).lado)).toBe(true);
  });

  it("salen solo de su marca: a nadie más le toca, y los de siempre conservan sus piezas", () => {
    expect(MARCAS).toHaveLength(3);
    expect(new Set(MARCAS)).toEqual(new Set(DE_QUIEN));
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
      expect(piezas.suma!.split(" ").every((x) => /^(serena|labios|pestañas|aro|cadenita|pecas|aritos|llenos|cejas|delineado)$/.test(x))).toBe(true);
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

  it("de noche los lentes oscuros se quedan en casa, también los elegidos en el vestidor: queda su gesto, y los de leer siguen", () => {
    const sola = claveSola("Beto Rojas")!, antes = { ...VESTIDOR };
    const cara = (gesto: string, lentes: string): string => {
      Object.assign(VESTIDOR, enchufe(sola, escribir({ ...NADA, gesto: CATALOGO.gesto.indexOf(gesto) + 1, lentes: CATALOGO.lentes.indexOf(lentes) + 1 })));
      return elegirMuneco(VESTIDOR.viste<string>(sola, sola) as Clave, abrigado).cara;
    };
    try {
      for (const gesto of CATALOGO.gesto) expect(CATALOGO.lentes.map((l) => cara(gesto, l)), gesto).toEqual(CATALOGO.lentes.map((l) => (/^(?:nada|sol|aviador)$/.test(l) ? gesto : `${gesto} ${l}`)));
    } finally {
      Object.assign(VESTIDOR, antes);
    }
  });

  it("abrigados siguen siendo ellos: a nadie le crece el pelo, y cada uno lleva lo suyo encima del gorro", async () => {
    await traerlas();
    const van = DE_MENTIRA.map((n) => [elegirMuneco(k(n)), elegirMuneco(k(n), abrigado)] as const);
    for (const [de, va] of van) {
      expect(va.suelto).toBe(de.suelto);
      expect(va.cara).toBe(de.cara);
    }
    expect(new Set(van.map(([, va]) => va.pelo)).size).toBe(3);
    /** Los puntos de una tinta que lleva de más contra quien va con el gorro solo. */
    const puntos = (pelo: string): [x: number, y: number, tinta: number][] => { const t = new Taller(0); moldearPelo(t, craneo("redonda"), pelo, "nada"); return Array.from({ length: t.dat.length / 4 }, (_, i) => [t.pos[3 * i]!, t.pos[3 * i + 1]!, t.dat[4 * i + 3]!]); };
    const solo = puntos("chulo de su ropa");
    const [flores, rodetes, flor] = van.map(([, va]) => puntos(va.pelo).slice(solo.length)) as [ReturnType<typeof puntos>, ReturnType<typeof puntos>, ReturnType<typeof puntos>];
    // Las flores blancas de un lado, la grande del otro, y los dos rodetes arriba, uno a cada lado.
    expect(flores.length > 100 && flores.every(([x]) => x > 0)).toBe(true);
    expect(flores.some(([, , tinta]) => tinta === TINTA.blanco)).toBe(true);
    expect(flor.length > 100 && flor.every(([x]) => x < 0)).toBe(true);
    const pelo = rodetes.filter(([, , tinta]) => tinta === TINTA.pelo);
    for (const l of [1, -1]) expect(Math.max(...pelo.filter(([x]) => x * l > 0).map(([, y]) => y))).toBeGreaterThan(16);
    // El poncho y el gorro suman unos pocos de lejos.
    for (const n of DE_MENTIRA) for (const [distancia, tope] of [["cerca", 26_000], ["lejos", 2250], ["muylejos", 1400]] as const) expect(crearGente([k(n)], { distancia, vestuario: abrigado }).malla.geometry.drawRange.count / 3, `${n} ${distancia}`).toBeLessThan(tope);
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

  it("los dos de pelo largo no se confunden: ni la pieza, ni el color de la ropa, ni el lado de la flor", async () => {
    await traerlas();
    const [uno, otro] = [VESTIDO, FLORES].map((n) => elegirMuneco(k(n))) as [ReturnType<typeof elegirMuneco>, ReturnType<typeof elegirMuneco>];
    expect(otro.pelo).not.toBe(uno.pelo);
    expect(otro.cuerpo).not.toBe(uno.cuerpo);
    const claro = (n: string): number => [1, 3, 5].reduce((a, i) => a + parseInt(aMedida(k(n))!.colores.ropa!.slice(i, i + 2), 16), 0) / 3;
    expect(claro(FLORES) - claro(VESTIDO)).toBeGreaterThan(120);
    // El centro amarillo de una flor y su lugar en la cabeza, sin los aros, que van más abajo.
    const lado = (pelo: string): number => { const t = new Taller(0); suyas()!.pelo[pelo]!(t, craneo("suave")); const xs = Array.from({ length: t.dat.length / 4 }, (_, i) => i).filter((i) => t.dat[4 * i + 3] === TINTA.cosa).map((i) => t.pos[3 * i]!); expect(xs.length).toBeGreaterThan(10); return Math.sign(xs.reduce((a, x) => a + x, 0)); };
    expect(lado(otro.pelo)).toBe(-lado(uno.pelo));
  });

  it("todos fijan su lado: las letras se leen al derecho y la flor queda siempre donde va", () => {
    for (const [marca, { piezas }] of Object.entries(HECHOS)) expect(piezas.lado, marca).toBe("izquierda");
    for (const n of DE_MENTIRA) expect(elegirMuneco(k(n)).lado, n).toBe("izquierda");
  });

  /** Lo que se dibuja de alguien, por punto de cada triángulo. La altura se cuenta desde el centro de la cabeza. */
  type Dibujado = { readonly hueso: number; readonly otro: number; readonly tinta: number; readonly x: number; readonly alto: number; readonly z: number };
  const dibujado = (n: string, distancia: Distancia): Dibujado[] => {
    const { attributes: a, index, drawRange } = crearGente([k(n)], { distancia }).malla.geometry, H = a.hueso!, P = a.position!;
    return Array.from({ length: drawRange.count }, (_, q) => { const i = index!.getX(q); return { hueso: H.getX(i), otro: H.getY(i), tinta: H.getW(i), x: P.getX(i), alto: P.getY(i) - CENTRO, z: P.getZ(i) }; });
  };
  const alturas = (l: Dibujado[]): number[] => l.map((p) => p.alto);

  it.each(["cerca", "lejos"] as const)("%s se ven las cejas llenas, el delineado, los labios, los aros y las flores del vestido", async (distancia) => {
    await traerlas();
    const todo = dibujado(FLORES, distancia), cerca = distancia === "cerca";
    for (const l of [1, -1]) {
      const suyo = todo.filter((p) => p.x * l > 0);
      // Las de siempre son finas y van más arriba.
      expect(Math.min(...alturas(suyo.filter((p) => p.tinta === TINTA.peloClaro && p.x * l > 3.4 && p.x * l < 6.5))), `ceja ${l}`).toBeLessThan(5.4);
      // La punta del delineado pasa de largo a las pestañas, también con los ojos de festejar.
      for (const ojos of [HUESO.ojos, HUESO.ojosFiesta]) expect(Math.max(...suyo.filter((p) => p.hueso === ojos && p.tinta === TINTA.tinta && p.alto > 2.5).map((p) => p.x * l)), `delineado ${ojos} ${l}`).toBeGreaterThan(9.8);
      expect(suyo.filter((p) => p.otro === HUESO.pelo && p.tinta === TINTA.rubor).length, `aro ${l}`).toBeGreaterThan(20);
      for (const flor of [TINTA.lengua, TINTA.cosa2]) expect(suyo.filter((p) => p.tinta === flor && [HUESO.brazo, HUESO.brazo + 3].includes(p.hueso)).length, `flor ${flor} de la manga ${l}`).toBeGreaterThan(5);
    }
    for (const flor of [TINTA.lengua, TINTA.cosa2]) {
      expect(todo.filter((p) => p.tinta === flor && p.hueso === HUESO.cadera && p.otro === HUESO.cuelga).length, `flor ${flor} de la pollera`).toBeGreaterThan(20);
      expect(todo.filter((p) => p.tinta === flor && p.hueso === HUESO.cadera && p.otro === HUESO.torso).length, `flor ${flor} del pecho`).toBeGreaterThan(5);
    }
    for (const boca of [HUESO.boca, ...(cerca ? [HUESO.bocaAmplia] : []), HUESO.bocaTriste, HUESO.bocaChica]) {
      const suya = todo.filter((p) => p.hueso === boca), labios = suya.filter((p) => p.tinta === TINTA.lengua), medio = alturas(labios.filter((p) => Math.abs(p.x) < 1.1));
      expect(Math.max(...medio) - Math.min(...medio), `labios ${boca}`).toBeGreaterThan(2.4);
      // Una sola boca, no una encima de otra, y la línea del medio nunca es negra.
      expect(labios.length / 3, `labios ${boca}`).toBeLessThan(400);
      expect(suya.some((p) => p.tinta === TINTA.tinta), `boca ${boca}`).toBe(false);
      expect(suya.some((p) => p.tinta === TINTA.peloSombra), `comisura ${boca}`).toBe(cerca);
    }
    const [r, g, b] = [1, 3, 5].map((i) => parseInt(aMedida(k(FLORES))!.colores.peloSombra!.slice(i, i + 2), 16)) as [number, number, number];
    expect(r).toBeGreaterThan(3 * Math.max(g, b));
  });

  it.each(["cerca", "lejos"] as const)("%s el pelo de adelante pasa los hombros a los dos lados, y ningún mechón cambia de color por la mitad", async (distancia) => {
    await traerlas();
    const pelo = dibujado(FLORES, distancia).filter((p) => p.otro === HUESO.pelo && [TINTA.pelo, TINTA.pantalon].includes(p.tinta as 3));
    for (const l of [1, -1]) expect(Math.min(...alturas(pelo.filter((p) => p.x * l > 0 && p.z > 5))), `${l}`).toBeLessThan(-17);
    for (let i = 0; i < pelo.length; i += 3) expect(pelo[i + 1]!.tinta === pelo[i]!.tinta && pelo[i + 2]!.tinta === pelo[i]!.tinta).toBe(true);
    for (const l of [1, -1]) {
      const hay = (que: string, x0: number, x1: number, z0: number, z1: number, abajo: number, arriba: number): void => expect(pelo.some((p) => p.x * l > x0 && p.x * l < x1 && p.z > z0 && p.z < z1 && p.alto > abajo && p.alto < arriba), `${que} ${l}`).toBe(true);
      // Atrás y al costado, más abajo de donde llega el pelo de siempre: las ondas de cerca, y de lejos la caída.
      hay("ondas de atrás", 1, 14, -20, -4, -30, -19);
      hay("ondas del costado", 15, 20, -6, 3, -30, -13.2);
      // Los tres mechones del medio del flequillo, más abajo de donde termina el casco.
      hay("mechón del medio", 0.5, 3.4, 9, 20, 4.5, 7.6);
      hay("segundo mechón", 4, 6.4, 9, 20, 3.5, 7);
      hay("tercer mechón", 8, 9.75, 8.8, 20, 1.5, 4.2);
    }
    // Sobre la frente no cae ningún mechón claro.
    expect(pelo.filter((p) => p.tinta === TINTA.pantalon && Math.abs(p.x) < 9 && p.z > 9 && p.alto > 3 && p.alto < 11)).toHaveLength(0);
  });

  it("de cerca la coronilla y la raya quedan lisas: ningún mechón asoma en lo alto, y el casco no se hunde al medio", async () => {
    await traerlas();
    const pelo = dibujado(FLORES, "cerca").filter((p) => [TINTA.pelo, TINTA.pantalon].includes(p.tinta as 3)), casco = pelo.filter((p) => p.otro !== HUESO.pelo), lejos = (p: Dibujado): number => Math.hypot(p.x, p.alto, p.z);
    const cima = (l: Dibujado[]): number => Math.max(...alturas(l.filter((p) => Math.abs(p.x) < 4 && Math.abs(p.z) < 5)));
    expect(cima(pelo.filter((p) => p.otro === HUESO.pelo))).toBeLessThan(cima(casco) + 0.15);
    // De la coronilla a la frente, el medio va casi a la misma distancia que lo de al lado.
    const alMedio = casco.filter((p) => Math.abs(p.x) < 0.3 && p.z > 1 && p.alto > 13);
    expect(alMedio.length).toBeGreaterThan(10);
    for (const p of alMedio) expect(Math.max(...casco.filter((q) => Math.abs(q.x) > 0.8 && Math.abs(q.x) < 3.5 && Math.abs(q.z - p.z) < 0.8 && q.alto > 13).map(lejos), 0) - lejos(p)).toBeLessThan(1);
  });

  it("el delineado de abajo va pegado al ojo, sin piel en el medio", async () => {
    await traerlas();
    const g = crearGente([k(FLORES)]), a = g.malla.geometry.attributes, H = a.hueso!, P = a.position!, v = (i: number): Vector3 => new Vector3().fromBufferAttribute(P, i), q = new Vector3();
    // El globo del ojo es la pieza oscura más alta. El trazo es la otra que baja, por el lado de afuera.
    for (const l of [1, -1]) {
      const piezas = sueltas(carasDe(g).filter((c) => H.getX(c[0]!) === HUESO.ojos && H.getW(c[0]!) === TINTA.tinta && P.getX(c[0]!) * l > 0)).map((x) => [...x]), alta = (x: number[]): number => Math.max(...x.map((i) => P.getY(i))) - Math.min(...x.map((i) => P.getY(i)));
      const globo = piezas.reduce((m, x) => (alta(x) > alta(m) ? x : m)), suyo = carasDe(g).filter((c) => globo.includes(c[0]!)).map((c) => new Triangle(...(c.map(v) as [Vector3, Vector3, Vector3])));
      const trazo = piezas.filter((x) => x !== globo && Math.min(...x.map((i) => P.getY(i) - CENTRO)) < 0 && Math.max(...x.map((i) => P.getX(i) * l)) > 7.5);
      expect(trazo, `${l}`).toHaveLength(1);
      expect(Math.max(...trazo[0]!.map((i) => Math.min(...suyo.map((x) => x.closestPointToPoint(v(i), q).distanceTo(v(i)))))), `${l}`).toBeLessThan(0.6);
    }
  });

  it("de perfil, del lado de la flor se le ve la cara: ni la flor ni el pelo tapan el ojo y la mejilla enteros", async () => {
    await traerlas();
    const g = crearGente([k(FLORES)]), a = g.malla.geometry.attributes, H = a.hueso!, P = a.position!, tapa = new Set<number>([TINTA.pelo, TINTA.pantalon, TINTA.gorro, TINTA.gorro2, TINTA.ropa3]), v = (i: number): Vector3 => new Vector3().fromBufferAttribute(P, i), q = new Vector3();
    const caras = carasDe(g), delante = caras.filter((c) => P.getX(c[0]!) < 0 && P.getY(c[0]!) > CENTRO - 14 && tapa.has(H.getW(c[0]!))).map((c) => new Triangle(...(c.map(v) as [Vector3, Vector3, Vector3])));
    const seVe = (es: (i: number) => boolean): number => { const l = [...new Set(caras.flat())].filter((i) => P.getX(i) < 0 && P.getY(i) > CENTRO - 14 && es(i)); expect(l.length).toBeGreaterThan(10); return l.filter((i) => { const rayo = new Ray(v(i), new Vector3(-1, 0, 0)); return !delante.some((t) => rayo.intersectTriangle(t.a, t.b, t.c, false, q)); }).length / l.length; };
    const ojo = seVe((i) => H.getX(i) === HUESO.ojos), mejilla = seVe((i) => H.getX(i) === HUESO.cabeza && H.getY(i) !== HUESO.pelo && H.getW(i) === TINTA.rubor);
    expect(ojo).toBeGreaterThan(0.5);
    expect(mejilla).toBeGreaterThan(0.3);
  });

  it("las letras de la polera se leen enteras: ni los lentes ni las perlitas les caen encima", async () => {
    await traerlas();
    const g = crearGente([k(POLERA)]), a = g.malla.geometry.attributes, H = a.hueso!, P = a.position!, v = (i: number): Vector3 => new Vector3().fromBufferAttribute(P, i), q = new Vector3();
    // Las letras están hechas de cuadraditos sueltos. Lo demás que va blanco en el pecho es redondo.
    const deAdelante = carasDe(g).filter((c) => H.getX(c[0]!) !== HUESO.cabeza && Math.abs(P.getX(c[0]!)) < 8 && P.getY(c[0]!) > 10 && P.getY(c[0]!) < 28 && P.getZ(c[0]!) > 0), blancas = sueltas(deAdelante.filter((c) => H.getW(c[0]!) === TINTA.blanco)).map((x) => [...x]), letras = blancas.filter((x) => x.length === 4), suyas = new Set(letras.flat());
    expect(letras.length).toBeGreaterThan(100);
    const encima = deAdelante.filter((c) => !suyas.has(c[0]!)).map((c) => new Triangle(...(c.map(v) as [Vector3, Vector3, Vector3])));
    const tapadas = letras.filter((x) => { const medio = x.reduce((m, i) => m.add(v(i)), new Vector3()).divideScalar(4), rayo = new Ray(medio.add(new Vector3(0, 0, 0.3)), new Vector3(0, 0, 1)); return encima.some((t) => rayo.intersectTriangle(t.a, t.b, t.c, false, q)); });
    expect(tapadas).toHaveLength(0);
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
    // Los tres a medida, y alguien con cada pelo y cada largo.
    const quienes = new Map<string, string>(DE_MENTIRA.map((n) => [n, n]));
    for (const n of CUALQUIERA) { const { pelo, suelto } = elegirMuneco(k(n)); if (!quienes.has(pelo + suelto)) quienes.set(pelo + suelto, n); }
    expect(quienes.size).toBeGreaterThan(15);
    const malos = new Map<string, number>();
    // Las ondas y los aros del que lleva flequillo son otros de cerca, así que se miran también ahí.
    for (const [que, n, distancia] of [...[...quienes].map(([q, x]) => [q, x, "lejos"] as const), [`${FLORES} de cerca`, FLORES, "cerca"] as const]) {
      const p = elegirMuneco(k(n)), lado = p.lado === "derecha" ? -1 : 1, manga = /remera/.test(p.cuerpo) ? 2.1 : 2.7;
      recorre(crearGente([k(n)], { distancia }), 6, (d, puntos, H, donde) => {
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

  // Con los brazos bien arriba, pegados a la cabeza, las mangas quedan donde está el pelo, y ahí se pierde adentro del globo.
  it.each([["cerca", 3], ["lejos", 3.7]] as const)("%s el pelo suelto cae alrededor de las mangas abullonadas y se mete poco, salvo con los dos brazos en alto", async (distancia, hondo) => {
    await traerlas();
    const malos = new Map<string, number>();
    let suma = 0, veces = 0;
    recorre(crearGente([k(FLORES)], { distancia }), 6, (d, puntos, H, donde) => {
      const globos = [0, 3].map((l) => { const x = l ? -8.8 : 8.8; return [en(d, HUESO.brazo + l, x, 25.4, 0), en(d, HUESO.brazo + l, x, 21.5, 0)] as const; });
      let entra = 0;
      puntos.forEach((p, i) => { if (deLaCabeza(H[4 * i]!)) for (const [a, b] of globos) entra = Math.max(entra, 4.7 - lejosDe(p, a, b)); });
      suma += entra;
      veces++;
      if (entra > hondo && !/^(cuelga|ataja)/.test(donde)) malos.set(donde, entra);
    });
    expect([...malos].map(([q, x]) => `${q} ${x.toFixed(1)}`)).toEqual([]);
    // Y en la mayoría de las poses, menos de la mitad.
    expect(suma / veces).toBeLessThan(2.2);
  });

  it.each(["cerca", "lejos"] as const)("%s los aros cuelgan del mechón: lo tocan en todas las poses, y no quedan tapados", async (distancia) => {
    await traerlas();
    const g = crearGente([k(FLORES)], { distancia }), a = g.malla.geometry.attributes, H = a.hueso!, esAro = (i: number): boolean => H.getY(i) === HUESO.pelo && [TINTA.rubor, TINTA.cosa].includes(H.getW(i) as 2);
    const caras = carasDe(g), mechones = caras.filter((c) => H.getY(c[0]!) === HUESO.pelo && !esAro(c[0]!));
    const piedras = sueltas(caras.filter((x) => esAro(x[0]!)));
    expect(piedras).toHaveLength(distancia === "cerca" ? 10 : 2);
    const quieto = (i: number): Vector3 => new Vector3().fromBufferAttribute(a.position!, i), vecinos = piedras.map((x) => { const [i] = x, donde = quieto(i!); return mechones.filter((c) => c.some((j) => quieto(j).distanceTo(donde) < 5)); });
    recorre(g, 2, (_d, puntos, _H, donde) => {
      const v = (i: number): Vector3 => new Vector3(...puntos[i]!), q = new Vector3();
      for (const [n, x] of piedras.entries()) {
        const piedra = [...x].map(v), cerca = vecinos[n]!.map((c) => new Triangle(v(c[0]!), v(c[1]!), v(c[2]!))), lejos = Math.min(...piedra.flatMap((p) => cerca.map((x) => x.closestPointToPoint(p, q).distanceTo(p))));
        expect(lejos, donde).toBeLessThan(0.35);
        if (donde !== "quieto 0") continue;
        // De frente, lo de más adelante es la piedra y no el pelo.
        const rayo = new Ray(piedra.sort((x, y) => y.z - x.z)[0]!.clone().add(new Vector3(0, 0, 0.05)), new Vector3(0, 0, 1));
        expect(cerca.some((x) => rayo.intersectTriangle(x.a, x.b, x.c, false, q))).toBe(false);
      }
    });
  });

  it("de lejos y de muy lejos los brazos se doblan en el mismo lugar que de cerca, y ninguna manga se parte", async () => {
    await traerlas();
    // Los tres a medida, y alguien con cada ropa.
    const quienes = new Map<string, string>(DE_MENTIRA.map((n) => [n, n]));
    for (const n of CUALQUIERA) { const { cuerpo } = elegirMuneco(k(n)); if (!quienes.has(cuerpo)) quienes.set(cuerpo, n); }
    expect(quienes.size).toBe(PIEZAS.cuerpos.length + 3);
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

  it.each([VESTIDO, FLORES])("las piernas y los zapatos quedan adentro de la pollera, y el ruedo no se da vuelta (%s)", async (quien) => {
    await traerlas();
    const VUELTA = 36, malos: string[] = [];
    let abiertas = 0;
    recorre(crearGente([k(quien)]), 6, (d, puntos, H, donde) => {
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

  it.each(["sostiene"] as const)("con %s, el ramo va entre las manos: no las atraviesa, ni a la cabeza, y no flota", async (pose) => {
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
      const g = crearGente([k(n)], { distancia: "lejos" }), x = elegirMuneco(k(n)).lado === "derecha" ? -8.8 : 8.8;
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
