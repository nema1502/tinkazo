import { readFileSync } from "node:fs";
import { Mesh, Matrix4, Ray, Triangle, Vector3, type MeshLambertMaterial, type PlaneGeometry } from "three";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { claveSola, VESTIDOR, type Clave } from "../../../personajes/clave";
import { CATALOGO, enchufe, escribir, NADA, type Campo } from "../../../vestidor/codigo";
import { elegirMuneco, leFalta, nuevas, traerLasDe, type Muneco } from "./a-medida";
import { CENTRO, craneo } from "./cabeza";
import { paleta } from "./colores";
import { HUESO, TINTA } from "./cosas";
import { crearGente as crear, moldesGuardados, posar, POSES, type Distancia, type Gente } from "./gente";
import { ARCHIVOS, FONDO, LOGO } from "./ropero-logos";

/** Alguien con lo que se le ponga. Dos nombres, uno de cada lado. */
const [DERECHO, IZQUIERDO] = ["derecha", "izquierda"].map((lado) => ["Ana Paz", "Beto Rojas", "Nora Vaca", "Zoe Lima", "Mateo Sol"].find((n) => elegirMuneco(claveSola(n)!).lado === lado)!) as [string, string];
function viste(de: Partial<Record<Campo, string>>, nombre = IZQUIERDO): Clave {
  const sola = claveSola(nombre)!, p = { ...NADA, gorro: 1, lleva: 1, lentes: 1, ropa: 1, peinado: 1, ...Object.fromEntries(Object.entries(de).map(([c, id]) => [c, CATALOGO[c as Campo].indexOf(id) + 1])) };
  Object.assign(VESTIDOR, enchufe(sola, escribir(p)));
  return VESTIDOR.viste<string>(sola, sola as Clave) as Clave;
}
const vivas: Gente[] = [], crearGente: typeof crear = (...p) => { const g = crear(...p); vivas.push(g); return g; }, uno = (k: Clave, distancia: Distancia = "cerca"): Gente => crearGente([k], { distancia });
afterEach(() => { for (const g of vivas.splice(0)) g.destruir(); });

/** Un navegador de mentira para bajar los logos: anota qué se pide y qué se dibuja. */
const pedidos: string[] = [], pintado: unknown[][] = [];
let hayRed = false;
beforeAll(() => {
  vi.stubGlobal("Image", class { src = ""; async decode(): Promise<void> { pedidos.push(this.src); if (!hayRed) throw new Error("sin red"); } });
  vi.stubGlobal("document", { createElement: () => ({ width: 0, height: 0, getContext: () => ({ set fillStyle(c: string) { pintado.push(["fondo", c]); }, fillRect: (...a: number[]) => pintado.push(["lleno", ...a]), drawImage: (i: { src: string }, ...a: number[]) => pintado.push([i.src, ...a]) }) }) });
});
afterAll(() => { vi.unstubAllGlobals(); Object.assign(VESTIDOR, { viste: (x: unknown) => x, lista: undefined }); });

const BARBUDO = { barba: "completa", bigote: "clasico" }, DE_STELLAR = { ropa: "buzo stellar", gorro: "gorra stellar", lleva: "mochila stellar", medias: "altas stellar" };
/** Todo lo que baja aparte, de a una pieza por persona. */
const NUEVAS: readonly Partial<Record<Campo, string>>[] = [
  { barba: "corta" }, BARBUDO, { lentes: "aviador" }, { lentes: "lectura" }, { peinado: "rulosCortos" }, { peinado: "rapado" }, { peinado: "atado" }, { gorro: "gorra visera", peinado: "atado" }, { gorro: "gorra stellar" },
  ...CATALOGO.ropa.slice(8).map((ropa) => ({ ropa })), { lleva: "mochila urbana" }, { ropa: "buzo stellar", lleva: "mochila stellar" }, { calzado: "zapatillas" }, { medias: "altas" }, { calzado: "zapatillas", medias: "altas stellar" },
];
const dice = (p: object): string => Object.values(p).join(" y ");
const triangulos = (g: Gente): number => g.malla.geometry.drawRange.count / 3;

describe("las piezas del vestidor bajan aparte", () => {
  // Van en orden: lo que baja una vez ya queda.
  it("si nadie las lleva no se piden, y nadie espera nada", async () => {
    const k = [claveSola("Ana Paz")!, claveSola("Beto Rojas")!];
    uno(k[0]!);
    expect(await traerLasDe(k.map(elegirMuneco))).toBe(false);
    expect(nuevas()).toBeUndefined();
  });

  it("mientras llegan sale con la parecida, y cuando llegan se cambia sola, sin tocar a los demás", async () => {
    const quien = viste({ ropa: "campera deportiva", ...BARBUDO }), p = elegirMuneco(quien);
    expect(leFalta(p)).toBe(true);
    const parecida = uno(viste({ ropa: "campera" }), "lejos"), cuantos = parecida.malla.geometry.attributes.position!.count;
    viste({ ropa: "campera deportiva", ...BARBUDO });
    const g = crearGente([quien, claveSola(DERECHO)!], { distancia: "lejos" }), puntos = (i: number): number[] => { const { quien: q, position: a } = g.malla.geometry.attributes; return Array.from({ length: q!.count }, (_, j) => j).filter((j) => q!.getX(j) === i).flatMap((j) => [a!.getX(j), a!.getY(j), a!.getZ(j)]); };
    const antes = puntos(0), otro = puntos(1);
    expect(antes).toHaveLength(3 * cuantos);
    await vi.waitFor(() => expect(puntos(0)).not.toEqual(antes));
    expect(nuevas()).toBeDefined();
    expect(puntos(1)).toEqual(otro);
    expect(leFalta(p)).toBe(false);
    // Los moldes con la pieza parecida se sueltan: quedan los de cada persona, y los de la otra sala.
    const quedan = moldesGuardados();
    uno(quien, "lejos");
    expect(moldesGuardados()).toBe(quedan);
    // Para esto el logo no hizo falta.
    expect(pedidos).toEqual([]);
  });

  it("sin el dibujo del logo no hay prenda de Stellar a medias: sale la parecida, entera", async () => {
    const quien = viste(DE_STELLAR), g = uno(quien);
    expect(await traerLasDe([elegirMuneco(quien)])).toBe(false);
    expect(pedidos.length).toBeGreaterThan(0);
    expect(leFalta(elegirMuneco(quien))).toBe(true);
    expect(g.malla.children).toHaveLength(0);
    g.fin();
    expect(triangulos(g)).toBeGreaterThan(2000);
  });
});

describe("el logo de Stellar", () => {
  const logosDe = (g: Gente): Mesh<PlaneGeometry, MeshLambertMaterial>[] => g.malla.children.filter((x) => x.userData.logo) as Mesh<PlaneGeometry, MeshLambertMaterial>[];

  it("es su archivo oficial, a su tamaño y con aire: se copia punto por punto, sin estirarlo ni teñirlo", async () => {
    hayRed = true;
    pedidos.length = pintado.length = 0;
    expect(await traerLasDe([elegirMuneco(viste(DE_STELLAR))])).toBe(true);
    expect([...pedidos].sort()).toEqual(Object.values(ARCHIVOS).map(([a]) => a).sort());
    for (const [color, [archivo, fondo]] of Object.entries(ARCHIVOS)) {
      // El blanco va sobre lo negro, y el negro sobre lo blanco.
      expect(archivo).toBe(`/terceros/stellar/stellar-logo-${color === "negro" ? "blanco" : "negro"}-511x128.webp`);
      const b = readFileSync(`public${archivo}`);
      expect(b.subarray(8, 12).toString()).toBe("WEBP");
      expect(pintado).toContainEqual(["fondo", fondo]);
      const [, x, y, ...mas] = pintado.find(([a]) => a === archivo) as [string, number, number];
      // Sin ancho ni alto, el navegador lo dibuja al suyo. Y en puntos enteros, para que no se desdibuje.
      expect(mas).toEqual([]);
      expect([x, y].every(Number.isInteger)).toBe(true);
      for (const libre of [x, FONDO.ancho - LOGO.ancho - x, y, FONDO.alto - LOGO.alto - y]) expect(libre).toBeGreaterThanOrEqual(LOGO.alto / 2);
    }
    // Una vez bajado no se pide de nuevo.
    pedidos.length = 0;
    uno(viste(DE_STELLAR));
    await traerLasDe([elegirMuneco(viste({ ropa: "remera stellar" }))]);
    expect(pedidos).toEqual([]);
  });

  it("va en su proporción, derecho y del lado que se lee, a los dos lados del espejo", () => {
    for (const nombre of [DERECHO, IZQUIERDO]) for (const [pone, cuantos] of [[DE_STELLAR, 3], [{ ropa: "campera stellar" }, 1], [{ ropa: "remera stellar" }, 1], [{ medias: "altas stellar" }, 0]] as const) {
      const g = uno(viste(pone, nombre));
      g.poner(0, 0, 0, 0, 0);
      posar(g, "quieto", 0);
      g.fin();
      const logos = logosDe(g);
      expect(logos, dice(pone)).toHaveLength(cuantos);
      for (const m of logos) {
        expect(m.geometry.parameters.width / m.geometry.parameters.height).toBeCloseTo(FONDO.ancho / FONDO.alto, 6);
        const [x, y, z] = [0, 1, 2].map((c) => new Vector3().setFromMatrixColumn(m.matrix, c)) as [Vector3, Vector3, Vector3];
        // Ni dado vuelta ni inclinado de costado ni estirado: los dos ejes miden lo mismo y hacen escuadra. Al respirar, el pecho sube menos del 1 %.
        expect(m.matrix.determinant()).toBeGreaterThan(0);
        expect(Math.abs(x.length() / y.length() - 1)).toBeLessThan(0.01);
        expect(Math.abs(x.dot(y))).toBeLessThan(0.01);
        expect(y.y / y.length()).toBeGreaterThan(0.85);
        // Quien lo mira de ese lado lo lee de izquierda a derecha.
        expect(Math.sign(x.x)).toBe(Math.sign(z.z));
        expect(m.material.map!.image.width).toBe(FONDO.ancho);
        expect(m.material.color.getHex()).toBe(0xffffff);
      }
    }
  });

  it("no se pinta de dorado con quien gana, se apaga con quien queda en penumbra, y de muy lejos no va", () => {
    const g = uno(viste(DE_STELLAR));
    g.ganar(0);
    g.fin();
    for (const m of logosDe(g)) expect(m.material.color.getHex()).toBe(0xffffff);
    g.oscurecer(0, 1);
    g.fin();
    for (const m of logosDe(g)) { const { r, g: v, b } = m.material.color; expect(r).toBeLessThan(0.9); expect([v, b]).toEqual([r, r]); }
    const lejos = uno(viste(DE_STELLAR), "muylejos");
    lejos.fin();
    for (const m of logosDe(lejos)) expect(m.visible).toBe(false);
  });

  it("va detrás de su prenda en cada pose, y se suelta con la sala", () => {
    const g = uno(viste(DE_STELLAR, DERECHO)), [m] = logosDe(g), donde = (): Vector3 => new Vector3().setFromMatrixPosition(m!.matrix);
    let sueltos = 0;
    for (const x of logosDe(g)) for (const y of [x.geometry, x.material]) y.addEventListener("dispose", () => sueltos++);
    m!.material.map!.addEventListener("dispose", () => sueltos++);
    g.poner(0, 0, 0, 0);
    posar(g, "quieto", 0);
    g.fin();
    const antes = donde();
    g.poner(0, 100, 7, -30);
    g.fin();
    expect(donde().sub(antes).toArray().map((x) => Math.round(x * 100) / 100)).toEqual([100, 7, -30]);
    g.destruir();
    expect(g.malla.children).toHaveLength(0);
    expect(sueltos).toBe(7);
    // Una persona cualquiera sigue siendo una sola malla.
    expect(uno(claveSola("Zoe Lima")!).malla.children).toHaveLength(0);
  });

  it("nada le pasa por delante: ni las tiras de la mochila, ni la visera, ni el pelo", () => {
    for (const pone of [DE_STELLAR, { ropa: "remera stellar", lleva: "mochila urbana" }, { ropa: "campera stellar", peinado: "atado" }, { ropa: "remera stellar", barba: "completa", peinado: "largo" }]) {
      const g = uno(viste(pone));
      g.poner(0, 0, 0, 0, 0);
      posar(g, "quieto", 0);
      g.fin();
      const { tela } = enElLugar(g), q = new Vector3();
      for (const m of logosDe(g)) {
        const { width: w, height: h } = m.geometry.parameters, afuera = new Vector3().setFromMatrixColumn(m.matrix, 2).normalize();
        for (const x of [-0.42, -0.2, 0, 0.2, 0.42]) for (const y of [-0.28, 0, 0.28]) {
          const rayo = new Ray(new Vector3(x * w, y * h, 0).applyMatrix4(m.matrix), afuera);
          expect(tela.filter(({ t }) => rayo.intersectTriangle(t.a, t.b, t.c, false, q)).map(({ tinta, hueso }) => `${tinta} ${hueso}`), `${dice(pone)} ${x} ${y}`).toEqual([]);
        }
      }
    }
  });
});

type Punto = [number, number, number];
const datosDe = (g: Gente): Float32Array => (g.malla.material as unknown as { userData: { datos: Float32Array } }).userData.datos;
/** Dónde queda un punto de un hueso, con la misma cuenta que hace la placa. */
const en = (d: Float32Array, h: number, x: number, y: number, z: number): Punto => { const o = h * 12; return [d[o]! * x + d[o + 1]! * y + d[o + 2]! * z + d[o + 3]!, d[o + 4]! * x + d[o + 5]! * y + d[o + 6]! * z + d[o + 7]!, d[o + 8]! * x + d[o + 9]! * y + d[o + 10]! * z + d[o + 11]!]; };
/** Los puntos y los triángulos de alguien solo, ya en su pose. Los que no se muestran no van. */
function enElLugar(g: Gente): { puntos: Punto[]; huesos: ArrayLike<number>; tela: { t: Triangle; tinta: number; hueso: number; lisa: boolean }[] } {
  const a = g.malla.geometry.attributes, P = a.position!.array, H = a.hueso!.array, d = datosDe(g), idx = g.malla.geometry.index!;
  const puntos = Array.from({ length: a.quien!.count }, (_, i): Punto => { const w = H[4 * i + 2]! / 255, [p, q] = [H[4 * i]!, H[4 * i + 1]!].map((h) => en(d, h, P[3 * i]!, P[3 * i + 1]!, P[3 * i + 2]!)) as [Punto, Punto]; return [p[0] + (q[0] - p[0]) * w, p[1] + (q[1] - p[1]) * w, p[2] + (q[2] - p[2]) * w]; });
  const tela = Array.from({ length: g.malla.geometry.drawRange.count / 3 }, (_, i) => [0, 1, 2].map((j) => idx.getX(3 * i + j))).map((l) => ({ t: new Triangle(...(l.map((i) => new Vector3(...puntos[i]!)) as [Vector3, Vector3, Vector3])), tinta: H[4 * l[0]! + 3]!, hueso: H[4 * l[0]!]!, lisa: l.every((i) => H[4 * i + 3] === H[4 * l[0]! + 3]) })).filter(({ t }) => t.getArea() > 1e-7);
  return { puntos, huesos: H, tela };
}
const lejosDe = ([x, y, z]: Punto, a: Punto, b: Punto): number => { const e = [b[0] - a[0], b[1] - a[1], b[2] - a[2]] as const, s = Math.max(0, Math.min(1, ((x - a[0]) * e[0] + (y - a[1]) * e[1] + (z - a[2]) * e[2]) / (e[0] ** 2 + e[1] ** 2 + e[2] ** 2 || 1))); return Math.hypot(a[0] + e[0] * s - x, a[1] + e[1] * s - y, a[2] + e[2] * s - z); };

describe("las piezas nuevas", () => {
  it.each(NUEVAS.map((p) => [dice(p), p] as const))("%s: se moldea entera en las tres distancias, y no pesa de más", (_que, p) => {
    for (const [distancia, tope] of [["cerca", 21_000], ["lejos", 3000], ["muylejos", 1500]] as const) {
      const g = uno(viste(p), distancia);
      expect(leFalta(elegirMuneco(viste(p)))).toBe(false);
      posar(g, "quieto", 0.4);
      g.fin();
      const { puntos } = enElLugar(g), alturas = puntos.map((x) => x[1]);
      expect(puntos.flat().every(Number.isFinite)).toBe(true);
      expect(triangulos(g), distancia).toBeLessThan(tope);
      expect(Math.min(...alturas)).toBeGreaterThan(-0.5);
      expect(Math.max(...alturas)).toBeLessThan(67);
    }
  });

  it("los brazos rodean la barba, los peinados, los lentes y los gorros nuevos en todas las poses", () => {
    const malos = new Map<string, number>();
    for (const pone of [{ ...BARBUDO, peinado: "rulosCortos", ropa: "buzo cierre" }, { peinado: "atado", lentes: "aviador", ropa: "campera deportiva" }, { peinado: "rapado", barba: "corta", ropa: "remera estampa" }, { ...DE_STELLAR, peinado: "atado", lentes: "lectura" }, { gorro: "gorra visera", ropa: "remera stellar", barba: "completa" }]) {
      const k = viste(pone), p = elegirMuneco(k), lado = p.lado === "derecha" ? -1 : 1, manga = p.cuerpo.startsWith("remera") ? 2.1 : 2.7, s = craneo(p.cabeza), g = uno(k, "lejos");
      for (const pose of POSES) for (let m = 0; m < 6; m++) {
        posar(g, pose, 0.13 + m * 0.41, 0, /tira|pega|ataja|bosteza/.test(pose) ? { avance: (m + 0.5) / 6 } : {});
        g.fin();
        const d = datosDe(g), { puntos, huesos: H } = enElLugar(g), inversa = new Matrix4().fromArray([...d.slice(HUESO.cabeza * 12, HUESO.cabeza * 12 + 12), 0, 0, 0, 1]).transpose().invert(), v = new Vector3();
        const tramos = [0, 3].flatMap((l) => { const x = (l ? -8.8 : 8.8) * lado, mano = l || !pose.startsWith("senala") ? HUESO.mano + l : HUESO.dedo; return [[en(d, HUESO.codo + l, x, 19.3, 0), en(d, HUESO.codo + l, x, 13, 0), manga], [en(d, mano, x, 11, 0), en(d, mano, x, 8.6, 0), 1.6]] as const; });
        for (const [a, b, r] of tramos) {
          for (const q of [0, 0.5, 1]) {
            const { x, y, z } = v.set(...a).lerp(new Vector3(...b), q).applyMatrix4(inversa), alto = y - CENTRO, [ancho, fondo] = s.en(Math.max(-13, Math.min(12.7, alto)));
            if (Math.abs(alto) < 12.5 && Math.hypot(x / ancho, z / fondo) < 0.99) malos.set(`${dice(pone)}: ${pose}, adentro de la cabeza`, 9);
          }
          puntos.forEach((punto, i) => { if (H[4 * i] !== HUESO.cabeza && H[4 * i] !== HUESO.pelo) return; const entra = r - lejosDe(punto, a, b); if (entra > 1.1) malos.set(`${dice(pone)}: ${pose}`, Math.max(entra, malos.get(`${dice(pone)}: ${pose}`) ?? 0)); });
        }
      }
    }
    expect([...malos].map(([q, x]) => `${q} ${x.toFixed(1)}`)).toEqual([]);
  }, 30_000);

  it("la mochila no se mete en la cabeza: ni corriendo, ni sentado, ni al saludar", () => {
    for (const pone of [{ lleva: "mochila urbana", ropa: "remera", peinado: "atado" }, { ...DE_STELLAR, peinado: "atado" }]) {
      const g = uno(viste(pone), "lejos");
      for (const pose of ["quieto", "corre", "sentado", "monta", "saluda", "gana"] as const) for (let m = 0; m < 6; m++) {
        posar(g, pose, 0.13 + m * 0.17);
        g.fin();
        const { puntos, huesos: H } = enElLugar(g), inversa = new Matrix4().fromArray([...datosDe(g).slice(HUESO.cabeza * 12, HUESO.cabeza * 12 + 12), 0, 0, 0, 1]).transpose().invert(), v = new Vector3(), s = craneo(elegirMuneco(viste(pone)).cabeza);
        puntos.forEach((p, i) => {
          if (H[4 * i + 3] !== TINTA.cosa && H[4 * i + 3] !== TINTA.cosa2) return;
          const { x, y, z } = v.set(...p).applyMatrix4(inversa), alto = y - CENTRO;
          if (alto < -13) return;
          const [ancho, fondo] = s.en(Math.min(12.7, alto));
          // Las tiras pasan apretadas contra el cuello: menos de una celda, y eso no se ve.
          expect((Math.hypot(x / ancho, z / fondo) - 1) * Math.min(ancho, fondo), `${dice(pone)} ${pose} ${m}`).toBeGreaterThan(-1);
        });
      }
    }
  });

  it("de lejos no asoma la piel por el pelo fino: ni en el rapado, ni en los rulos, ni debajo de un gorro", () => {
    for (const pone of [{ peinado: "rapado" }, { peinado: "rulosCortos" }, { peinado: "atado" }, { gorro: "gorra visera" }, { gorro: "gorra" }, { gorro: "gorra stellar" }]) for (const distancia of ["lejos", "muylejos"] as const) {
      const g = uno(viste(pone), distancia);
      g.poner(0, 0, 0, 0, 0);
      posar(g, "quieto", 0);
      g.fin();
      const { tela } = enElLugar(g), q = new Vector3(), centro = new Vector3(0, CENTRO, 0);
      let piel = 0, rayos = 0;
      for (let giro = 130; giro <= 230; giro += 5) for (let alto = -3; alto <= 9; alto += 1.5) {
        const a = (giro * Math.PI) / 180, desde = new Vector3(40 * Math.sin(a), CENTRO + alto * 2, 40 * Math.cos(a)), rayo = new Ray(desde, centro.clone().sub(desde).normalize());
        let cerca = Infinity, tinta = -1;
        for (const x of tela) { const t = x.t, da = rayo.intersectTriangle(t.a, t.b, t.c, true, q); if (da && da.distanceTo(desde) < cerca) { cerca = da.distanceTo(desde); tinta = x.tinta; } }
        rayos++;
        if (tinta === TINTA.piel || tinta === TINTA.pielSombra) piel++;
      }
      expect(rayos).toBeGreaterThan(150);
      expect(piel, `${dice(pone)} ${distancia}`).toBe(0);
    }
  });

  it("el rapado de lejos es una sola pieza: por el costado y por la frente no asoma la cabeza en dientes", () => {
    for (const nombre of [DERECHO, IZQUIERDO]) for (const distancia of ["lejos", "muylejos"] as const) {
      const g = uno(viste({ peinado: "rapado" }, nombre), distancia);
      g.poner(0, 0, 0, 0, 0);
      posar(g, "quieto", 0);
      g.fin();
      const { tela } = enElLugar(g), q = new Vector3(), asoma: string[] = [];
      let rayos = 0;
      // El borde del pelo se funde con la piel: la cabeza es la que tiene las tres puntas de ese color.
      // Arriba de donde empieza el pelo en toda la vuelta, y más abajo desde la patilla para atrás.
      for (const [alto, desdeGiro] of [[9.6, 0], [5.6, 85]] as const) for (let giro = desdeGiro; giro <= 360 - desdeGiro; giro += 5) {
        const a = (giro * Math.PI) / 180, desde = new Vector3(40 * Math.sin(a), CENTRO + alto, 40 * Math.cos(a)), rayo = new Ray(desde, new Vector3(-Math.sin(a), 0, -Math.cos(a)));
        let cerca = Infinity, tinta = -1;
        for (const x of tela) { const t = x.t, da = rayo.intersectTriangle(t.a, t.b, t.c, true, q); if (da && da.distanceTo(desde) < cerca) { cerca = da.distanceTo(desde); tinta = x.lisa ? x.tinta : -1; } }
        rayos++;
        if (tinta === TINTA.piel || tinta === TINTA.pielSombra) asoma.push(`${alto} a ${giro}`);
      }
      expect(rayos).toBeGreaterThan(90);
      expect(asoma, `${nombre} ${distancia}`).toEqual([]);
    }
  });

  it("la mochila de muy lejos tiene sus esquinas y va pegada a la espalda: no son rombos sueltos", () => {
    for (const pone of [{ lleva: "mochila urbana", ropa: "remera" }, { lleva: "mochila stellar", ropa: "buzo stellar" }]) {
      const g = uno(viste(pone), "muylejos"), a = g.malla.geometry.attributes, P = a.position!, H = a.hueso!, suyos = Array.from({ length: P.count }, (_, i) => i).filter((i) => H.getW(i) === TINTA.cosa && P.getZ(i) < -8);
      const arriba = suyos.filter((i) => P.getY(i) > 24);
      expect(Math.max(...arriba.map((i) => Math.abs(P.getX(i)))), dice(pone)).toBeGreaterThan(4.5);
    }
  });

  it("el amarillo de la colección no le cambia el color a los adornos hechos a medida", () => {
    const sola = claveSola(IZQUIERDO)!, de = (ropa: string): number[] => { const k = viste({ ropa }); return paleta(k, elegirMuneco(k)); };
    const lisa = de("remera"), suya = de("remera stellar");
    expect(suya[TINTA.ropa3]).toBe(lisa[TINTA.ropa3]);
    expect(suya[TINTA.vivo]).toBe(0xfdda24);
    // Quien no lleva nada de la colección no tiene un color de más.
    Object.assign(VESTIDOR, { viste: (x: unknown) => x, lista: undefined });
    const p = paleta(sola, elegirMuneco(sola));
    expect(p[TINTA.vivo]).toBe(p[TINTA.ropa3]);
  });

  it("la barba deja libre la boca, y con las medias altas se ven la rodilla y el pantalón corto", () => {
    for (const barba of ["corta", "completa"]) {
      const g = uno(viste({ barba })), a = g.malla.geometry.attributes, H = a.hueso!, P = a.position!;
      const pelos = Array.from({ length: P.count }, (_, i) => i).filter((i) => H.getW(i) === TINTA.barba);
      expect(pelos.length).toBeGreaterThan(200);
      // La boca de reposo va de lado a lado en 4 celdas, y ninguna baja de esta altura.
      expect(pelos.filter((i) => Math.abs(P.getX(i)) < 3 && P.getY(i) - CENTRO > -9.7 && P.getZ(i) > 5)).toHaveLength(0);
    }
    const g = uno(viste({ medias: "altas" })), H = g.malla.geometry.attributes.hueso!, tintas = new Set(Array.from({ length: H.count }, (_, i) => i).filter((i) => H.getX(i) >= HUESO.pierna && H.getX(i) < HUESO.pierna + 4).map((i) => H.getW(i)));
    for (const t of [TINTA.media, TINTA.media2, TINTA.pantalon, TINTA.piel]) expect(tintas.has(t)).toBe(true);
  });

  it("a nadie le tocan por su nombre: solo a quien las elige", () => {
    Object.assign(VESTIDOR, { viste: (x: unknown) => x, lista: undefined });
    for (let i = 0; i < 400; i++) {
      const p: Muneco = elegirMuneco(claveSola(`Persona ${i.toString(26).replace(/\d/g, (x) => "qrstuvwxyz"[+x]!)}`)!);
      expect([p.nuevo, p.stellar, p.pies]).toEqual([undefined, undefined, undefined]);
    }
  });
});
