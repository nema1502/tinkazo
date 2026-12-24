// @vitest-environment jsdom
import { Matrix4, Ray, Triangle, Vector3, type Mesh, type Object3D, type OrthographicCamera, type Scene } from "three";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { clave, type Clave } from "../../../personajes/clave";
import { semilla } from "../../../personajes/semilla";
import { elegirMuneco, HECHOS, traerlas, type AMedida } from "./a-medida";
import { HUESO, HUESOS } from "./cosas";
import type { Encargo } from "./estudio";
import { crearGente, posar, type Gente } from "./gente";
import { Taller } from "./malla";
import { COLORES, moldear, ponerPrendedor, RADIO } from "./prendedor-pieza";
import { FILA } from "./vinilo";

/** Lo que se dibujó en cada pasada, con una placa que no dibuja: así se compara número por número. */
const placa = vi.hoisted(() => ({ hechas: [] as unknown[], mira: (_escena: unknown): unknown => null }));
vi.mock("three", async (traer) => ({
  ...(await traer<object>()),
  WebGLRenderer: class {
    domElement = document.createElement("canvas");
    setPixelRatio(): void {}
    setClearColor(): void {}
    setSize(): void {}
    async compileAsync(): Promise<void> {}
    render(escena: Scene, _camara: OrthographicCamera): void {
      placa.hechas.push(placa.mira(escena));
    }
    dispose(): void {}
    forceContextLoss(): void {}
  },
}));

const k = (n: string): Clave => clave(n) as Clave;
const datosDe = (m: Mesh): Float32Array => (m.material as unknown as { userData: { datos: Float32Array } }).userData.datos;
const copia = (m: Mesh): unknown => ({ ...Object.fromEntries(["position", "norma", "hueso", "quien"].map((a) => [a, Array.from(m.geometry.attributes[a]?.array ?? [])])), idx: Array.from(m.geometry.index?.array ?? []), datos: Array.from(datosDe(m)) });
/** La malla de la gente, y lo que cuelga de ella. */
const mira = (escena: unknown): { gente: unknown; cuelgan: { colores: number[]; oro: number[]; m: Matrix4 }[] } => {
  const gente = (escena as Scene).children.find((x: Object3D) => (x as Mesh).isMesh) as Mesh;
  return {
    gente: copia(gente),
    cuelgan: gente.children.map((x) => {
      const d = datosDe(x as Mesh), tinta = Array.from({ length: Object.keys(COLORES).length }, (_, i) => (HUESOS * 3 + i) * 4);
      return { colores: tinta.flatMap((o) => [d[o] ?? 0, d[o + 1] ?? 0, d[o + 2] ?? 0]), oro: tinta.map((o) => d[o + 3] ?? 0), m: x.matrix.clone() };
    }),
  };
};
const encargo = (n: string, o: Partial<Encargo> = {}): Encargo => ({ clave: k(n), vista: "cara", pose: "quieto", hora: 0.4, oro: false, ...o });

beforeEach(() => {
  placa.hechas = [];
  placa.mira = mira;
  vi.stubEnv("VITE_IDENTIDAD", "1");
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockImplementation((() => ({ clearRect: () => undefined, drawImage: () => undefined, getImageData: () => ({ data: [0, 0, 0, 255] }) })) as never);
});
const vivas: Gente[] = [];
afterEach(() => {
  for (const g of vivas.splice(0)) g.destruir();
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});
type Foto = ReturnType<typeof mira>;
const ultima = (): Foto => placa.hechas.at(-1) as Foto;

describe("el retrato con prendedor", () => {
  it("sin pedirlo, el de siempre sale idéntico número por número, también después de haber hecho uno con prendedor", async () => {
    const { abrirEstudio } = await import("./estudio"), e = abrirEstudio(), van = ["Ana Rojas", "Beto Poma", "Nora Flores"].map((n) => encargo(n));
    expect(e).not.toBeNull();
    e?.retratar(van, 128, false);
    const antes = ultima();
    expect(antes.cuelgan).toEqual([]);
    // Pedido sin que haya bajado tampoco cambia nada.
    e?.retratar(van.map((v) => ({ ...v, prendedor: true })), 128, false);
    expect(ultima()).toEqual(antes);
    expect(await e?.traerPrendedor()).toBe(true);
    e?.retratar([van[0] as Encargo, { ...(van[1] as Encargo), prendedor: true }, van[2] as Encargo], 128, false);
    const con = ultima();
    // La persona es la misma: ni un punto, ni un color, ni un hueso distinto. Solo hay una cosa más.
    expect(con.gente).toEqual(antes.gente);
    expect(con.cuelgan).toHaveLength(1);
    e?.retratar(van, 128, false);
    expect(ultima()).toEqual(antes);
    e?.soltar();
  });

  it("nunca es dorado: a quien ganó no se le pone, y ninguno de sus colores lleva el brillo de quien gana", async () => {
    const { abrirEstudio } = await import("./estudio"), e = abrirEstudio();
    await e?.traerPrendedor();
    e?.retratar([encargo("Ana Rojas", { oro: true, prendedor: true })], 128, false);
    expect(ultima().cuelgan).toEqual([]);
    e?.retratar([encargo("Ana Rojas", { prendedor: true })], 128, false);
    expect(ultima().cuelgan).toHaveLength(1);
    expect(ultima().cuelgan[0]?.oro.every((x) => x === 0)).toBe(true);
    // El dorado de la ropa de quien gana y el amarillo de la marca: ninguno de los suyos se les acerca.
    for (const oro of [0xffcc00, 0xffd24d, 0xffbe2e]) for (const [n, c] of Object.entries(COLORES)) {
      const lejos = Math.hypot(...[16, 8, 0].map((b) => ((c >> b) & 255) - ((oro >> b) & 255)));
      expect(lejos, n).toBeGreaterThan(50);
    }
    e?.soltar();
  });

  it("dado vuelta es su reflejo: del otro lado, y con la llama al revés", async () => {
    const { abrirEstudio } = await import("./estudio"), e = abrirEstudio();
    await e?.traerPrendedor();
    const donde = (prendedor: true | "alReves"): Matrix4 => {
      e?.retratar([encargo("Ana Rojas", { prendedor })], 128, false);
      return ultima().cuelgan[0]?.m as Matrix4;
    };
    const derecho = donde(true), alReves = donde("alReves"), x = (m: Matrix4): number => new Vector3().setFromMatrixPosition(m).x;
    expect(derecho.determinant()).toBeGreaterThan(0.9);
    expect(alReves.determinant()).toBeLessThan(-0.9);
    expect(x(derecho)).toBeGreaterThan(x(alReves) + 4);
    e?.soltar();
  });
});

/** Los triángulos de alguien ya posado, vistos desde `desde`. Las manos no: pueden pasar por delante. */
function ropaDe(g: Gente, desde: Matrix4): Triangle[] {
  const { attributes: a, index, drawRange } = g.malla.geometry, d = datosDe(g.malla), alReves = desde.clone().invert();
  const huesos = Array.from({ length: HUESOS }, (_, h) => new Matrix4().set(...(Array.from(d.slice(h * 12, h * 12 + 12)) as Parameters<Matrix4["set"]> extends [...infer T, number, number, number, number] ? T : never), 0, 0, 0, 1).premultiply(alReves));
  const punto = (v: number): Vector3 => {
    const p = new Vector3().fromBufferAttribute(a.position as never, v), q = p.clone();
    return p.applyMatrix4(huesos[a.hueso!.getX(v)] as Matrix4).lerp(q.applyMatrix4(huesos[a.hueso!.getY(v)] as Matrix4), a.hueso!.getZ(v) / 255);
  };
  const manos: number[] = [HUESO.mano, HUESO.mano + 3, HUESO.dedo, HUESO.dedos, HUESO.dedos + 1], l: Triangle[] = [];
  for (let q = 0; q < drawRange.count; q += 3) {
    const v = [0, 1, 2].map((j) => index!.getX(q + j)) as [number, number, number];
    if (!manos.includes(a.hueso!.getX(v[0]))) l.push(new Triangle(punto(v[0]), punto(v[1]), punto(v[2])));
  }
  return l;
}

/** Alguien de cada ropa con cada cosa encima, y de cada pelo que cae. */
const GENTE = (() => {
  const hay = new Map<string, string>();
  for (let i = 0; i < 1500; i++) {
    const n = `${["Ana", "Carlos", "Alex"][i % 3]} P${i.toString(26).replace(/\d/g, (x) => "qrstuvwxyz"[+x] as string)}`, p = elegirMuneco(k(n));
    for (const que of [`${p.cuerpo} ${p.detalle}`, p.suelto === "nada" && p.pelo !== "trenzas" ? "" : `${p.pelo} ${p.suelto}`]) if (que && !hay.has(que)) hay.set(que, n);
  }
  return hay;
})();
/** Y los hechos a medida, que tienen su ropa. Los de verdad no tienen el nombre escrito: acá le tocan a nombres inventados. */
const A_MEDIDA = Object.values(HECHOS).map((suyo, i) => {
  const n = `Zoila Prueba ${"abc"[i]}`;
  (HECHOS as Record<number, AMedida>)[semilla(`a medida ${k(n)}`)] = suyo;
  return [suyo.piezas.cuerpo ?? "", n] as const;
});

describe("en el pecho", () => {
  it("hay con quién mirar: las ocho ropas, la bufanda, la mochila, el poncho y el pelo largo", () => {
    for (const que of ["remera nada", "campera mochila", "tejido mochila", "chalina nada", "poncho nada", "saco nada", "camisa camara", "buzo credencial", "ondas largo", "melena largo", "trenzas nada"]) expect(GENTE.has(que), que).toBe(true);
  });

  it("nada de lo que lleva puesto lo atraviesa ni lo tapa, y queda apoyado", async () => {
    expect(await traerlas()).toBe(true);
    expect(A_MEDIDA.map(([, n]) => elegirMuneco(k(n)).hecho)).toEqual([true, true, true]);
    const rayo = new Ray(), toca = new Vector3();
    // Por todo el redondel y debajo de las borlas, desde la cara de atrás hacia afuera.
    const puntos = [[0, 0], [0, -RADIO - 1.6], [-1.6, -RADIO - 1.2], [1.6, -RADIO - 1.2], ...Array.from({ length: 12 }, (_, i) => [0.45, 0.95].map((r) => [r * RADIO * Math.cos((i * Math.PI) / 6), r * RADIO * Math.sin((i * Math.PI) / 6)])).flat()] as [number, number][];
    for (const [que, n] of [...GENTE, ...A_MEDIDA]) for (const [pose, hora, alReves] of [["saluda", 0.7, false], ["saluda", 0.4, true], ["quieto", 0.4, false]] as const) {
      const g = crearGente([k(n)], { distancia: "lejos" });
      g.poner(0, 0, 0, 0, 0.2);
      posar(g, pose, hora, 0, { lado: 1 });
      g.fin();
      const p = ponerPrendedor(g, 0, alReves), ropa = ropaDe(g, p.malla.matrix);
      let cerca = -Infinity;
      for (const [x, y] of puntos) {
        // Desde un poco adentro del fieltro: lo que hubiera delante de ahí se vería salir por el tejido.
        rayo.set(new Vector3(x, y, 0.35), new Vector3(0, 0, 1));
        for (const t of ropa) {
          if (Math.min(t.a.x, t.b.x, t.c.x) > x || Math.max(t.a.x, t.b.x, t.c.x) < x || Math.min(t.a.y, t.b.y, t.c.y) > y || Math.max(t.a.y, t.b.y, t.c.y) < y) continue;
          const choca = rayo.intersectTriangle(t.a, t.b, t.c, false, toca);
          expect(choca && toca.z < 6 ? toca.z : null, `${que} (${n}), ${pose}, en ${x.toFixed(1)}, ${y.toFixed(1)}`).toBeNull();
        }
      }
      // Lo más alto de su ropa llega hasta él: no flota.
      for (const t of ropa) for (const v of [t.a, t.b, t.c]) if (Math.hypot(v.x, v.y) < RADIO || (Math.abs(v.x) < 2.3 && v.y < 0 && v.y > -RADIO - 3)) cerca = Math.max(cerca, v.z);
      expect(cerca, `${que} (${n}), ${pose}`).toBeGreaterThan(-1.2);
      p.destruir();
      g.destruir();
    }
  });

  it("se separa de las catorce telas del vestidor y de sus versiones claras, también de una turquesa como él", () => {
    const TELAS = ["e93d9c", "ff88cc", "ff88cc", "ffc2e4", "d42f3c", "f27d80", "ff7a1a", "ff9988", "ff9988", "ffc4b8", "3f9950", "8fd097", "00a896", "55ddcc", "55ddcc", "b4f3ea", "7cc4f5", "c0e4fd", "2f6fd6", "86b2f5", "6c4ce0", "aa88ff", "aa88ff", "d8c8ff", "eceef6", "ffffff", "4a4260", "8d84a6"].map((c) => parseInt(c, 16));
    const luz = (c: number): number => [16, 8, 0].map((b) => ((c >> b) & 255) / 255).map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)).reduce((s, v, i) => s + v * ([0.2126, 0.7152, 0.0722][i] ?? 0), 0);
    const contraste = (a: number, b: number): number => { const [x, y] = [luz(a), luz(b)].sort((p, q) => q - p) as [number, number]; return (x + 0.05) / (y + 0.05); };
    expect(TELAS).toHaveLength(28);
    // El borde de fieltro oscuro, o la vuelta en lana cruda que tiene al lado: uno de los dos se ve sobre cualquiera.
    for (const t of TELAS) expect(Math.max(contraste(COLORES.fieltro, t), contraste(COLORES.cruda, t)), t.toString(16)).toBeGreaterThanOrEqual(3);
    expect(contraste(COLORES.fieltro, 0x00a896)).toBeGreaterThanOrEqual(3);
    // Y la llama, sobre el tejido.
    expect(contraste(COLORES.cruda, COLORES.campo)).toBeGreaterThanOrEqual(1.9);
  });

  it("está entero y mira hacia afuera: sin puntos rotos, y con la llama derecha", () => {
    const t = new Taller(0);
    moldear(t);
    expect(t.pos.every(Number.isFinite) && t.nor.every(Number.isFinite)).toBe(true);
    expect(t.idx.length / 3).toBeLessThan(24_000);
    // La lana cruda y la manta están en la cara de adelante. La cabeza de la llama, a la derecha y arriba, y la manta en el medio.
    const de = (tinta: number): number[][] => Array.from({ length: t.pos.length / 3 }, (_, i) => i).filter((i) => t.dat[4 * i + 3] === tinta && Math.hypot(t.pos[3 * i]!, t.pos[3 * i + 1]!) < 3).map((i) => [t.pos[3 * i]!, t.pos[3 * i + 1]!, t.pos[3 * i + 2]!]);
    const cruda = de(4), manta = de(5);
    expect(cruda.length).toBeGreaterThan(300);
    expect(manta.length).toBeGreaterThan(50);
    expect(cruda.every(([, , z]) => z! > 0.6)).toBe(true);
    const arriba = cruda.filter(([, y]) => y! > 1.4);
    expect(arriba.length).toBeGreaterThan(20);
    expect(arriba.every(([x]) => x! > 0.5)).toBe(true);
  });
});
