import { Group, Mesh, ShaderMaterial, Vector3, type PlaneGeometry } from "three";
import { describe, expect, it } from "vitest";
import { AL_FRENTE, LE_ABREN, SALE_ANTES, SUBE, SUBE_ANTES, acercaAlPrimero, altoDePersona, entranEnLaTiza, haceLugar, leAbrenPaso, losQueLlegan, lugaresDelFinal, rondaDe, sitioDeEntrada, type Lugar, type Sitio } from "../pixi/trompo-historia";
import { crearResplandor } from "./gente/gente";
import { hash } from "./ids";
import { Basura } from "./motor";
import { armarRonda, clavesDeLaRonda, type Momento } from "./trompo-3d-gente";
import { HEBRAS, crearGolpe } from "./trompo-3d-golpe";
import { APLASTADO_2D, enPantalla } from "./trompo-3d-mira";
import { crearPiolas } from "./trompo-3d-piola";

/**
 * El golpe del trompo con varios premios (#773): cuando el primero salta al frente, el resto del final le hace lugar a los costados, y
 * quienes entran con el cartel están todos, aunque sean muchos.
 */

const PANTALLAS = [[1366, 768], [1920, 1080], [844, 390], [390, 844], [360, 740]] as const;

/** El final de una lista de `n` con esos premios, sorteado: quiénes ganan, y quiénes de ellos llegan bailando, con una persona más. */
function sorteo(n: number, premios: number, s: number) {
  const ids = Array.from({ length: n }, (_, i) => i).sort((a, b) => hash(a, s) - hash(b, s)).slice(0, premios + 1), ganan = ids.slice(1), llegan = losQueLlegan(ganan, n);
  return { ganan, llegan, finalistas: [...llegan, ids[0] as number] };
}
/** Y la escena para el golpe. */
function final(n: number, premios: number, s: number, parada: boolean) {
  const { ganan, llegan, finalistas } = sorteo(n, premios, s);
  const { quienes, enLaRonda } = rondaDe(n, finalistas, ganan), b = new Basura(), mundo = new Group(), claves = clavesDeLaRonda(Array.from({ length: n }, (_, i) => `Persona ${i}`), n);
  const ronda = armarRonda(b, claves, quienes, "muylejos", enLaRonda), golpe = crearGolpe(b, mundo, ronda, crearPiolas(b, quienes.length + HEBRAS, 8), quienes);
  return {
    ganan, llegan, finalistas, quienes, enLaRonda, ronda, b,
    /** Los segundos desde que empezó a subir el trompo del primero. */
    cuadro(hace: number) {
      const t = 20 + hace, m: Momento = { t, ritmo: 1, parada, finalistas, duelo: 7 + hace, cabecean: 1.2 + hace, golpe: hace - SUBE_ANTES };
      ronda.cuadro(m, (i) => ({ cae: { falta: -9, x: 0, z: 0 }, sale: llegan.includes(quienes[i] as number) ? null : { x: 0, y: 0, vx: 0, vy: 0, vz: 0, sacado: false, hace: 3 }, susto: -1, x: 0, y: 0, z: 0 }));
      const suben = [...llegan.map((id, i) => ({ id, hace: hace + 0.1 * i })), ...(m.golpe >= 0 ? ganan.slice(llegan.length).map((id) => ({ id, hace: m.golpe, loTiene: true })) : [])];
      golpe.gente({ suben, finalistas, parada, golpe: m.golpe, tau: t, escalaDelMundo: 1, enFiesta: false });
      return new Map(quienes.map((id, i) => [id, { ...(ronda.lugares[i] as { x: number; y: number; z: number; piso: number }) }]));
    },
  };
}

interface Cara { x0: number; x1: number; y0: number; y1: number; fondo: number }
/** Cuánto de `a` queda detrás de `b`, de 0 a 1. */
const tapado = (a: Cara, b: Cara): number => (Math.max(0, Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0)) * Math.max(0, Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0))) / ((a.x1 - a.x0) * (a.y1 - a.y0));

/** Lo mismo sin armar la escena: dónde está cada quien del final antes de que salga el primero, y a dónde va. */
function enCuentas(n: number, premios: number, s: number, parada: boolean) {
  const { ganan, llegan, finalistas } = sorteo(n, premios, s), { quienes, enLaRonda } = rondaDe(n, finalistas, ganan), alto = altoDePersona(quienes.length);
  const sitio = (id: number): Sitio => sitioDeEntrada(id, finalistas, enLaRonda, parada), tiza = lugaresDelFinal(finalistas, sitio, entranEnLaTiza(quienes.length));
  const estaba = (id: number): Sitio => (tiza.has(id) ? { ...(tiza.get(id) as Lugar), y: 0 } : sitio(id));
  return { llegan, primero: ganan[0] as number, finalistas, miran: quienes.slice(0, enLaRonda).filter((id) => !finalistas.includes(id)), alto, estaba, va: leAbrenPaso(finalistas, ganan[0] as number, estaba, alto, parada) };
}

describe("lo que aparece recién con el golpe", () => {
  it("el resplandor queda armado y apagado al preparar, y con el golpe se prende ese mismo, del tamaño de la pantalla", () => {
    const b = new Basura(), mundo = new Group(), quienes = [0, 1, 2, 3], claves = clavesDeLaRonda(["Ana", "Nora", "Beto", "Lola"], 4);
    const ronda = armarRonda(b, claves, quienes, "muylejos"), golpe = crearGolpe(b, mundo, ronda, crearPiolas(b, quienes.length + HEBRAS, 8), quienes);
    const deLuz = () => mundo.children.filter((o): o is Mesh<PlaneGeometry, ShaderMaterial> => o instanceof Mesh && o.material instanceof ShaderMaterial);
    expect(deLuz()).toHaveLength(0);
    golpe.preparar(2);
    const [antes] = deLuz();
    expect(deLuz()).toHaveLength(1);
    expect(antes?.visible).toBe(false);
    const ancho = () => antes!.geometry.getAttribute("position").getX(1) - antes!.geometry.getAttribute("position").getX(0);
    expect(ancho()).toBeCloseTo(2 * 1.5 * ronda.alto * 2);
    // La pantalla cambió entre tanto: el mismo dibujo, a la medida de ahora.
    golpe.gente({ suben: [{ id: 0, hace: 1 }], finalistas: [0, 1], parada: false, golpe: 0.5, tau: 3, escalaDelMundo: 3, enFiesta: false });
    expect(deLuz()).toEqual([antes]);
    expect(antes?.visible).toBe(true);
    expect(ancho()).toBeCloseTo(2 * 1.5 * ronda.alto * 3);
    // El programa no depende del tamaño: el que se armó al preparar sirve.
    expect(antes?.material.vertexShader).toBe(crearResplandor(7).material.vertexShader);
  });
});

describe("con varios premios, el primero al frente no le tapa la cara a nadie", () => {
  it("de dos a diez premios, a cada quien del final se le ve la cara, adentro de la pantalla y sin que la tape el de al lado", () => {
    for (const [w, h] of PANTALLAS) for (const n of [5, 12, 14, 24, 60, 100]) for (let premios = 2; premios <= Math.min(10, n - 1); premios++) for (let s = 1; s <= 12; s++) {
      const parada = w < h, f = enCuentas(n, premios, s, parada), caso = `${n} con ${premios} en ${w}x${h}, semilla ${s}`;
      const u = Math.min(w / 420, h / (w > h ? 720 : 900)), r = Math.min(h * 0.52, w * 0.34), cx = w / 2, cy = h * 0.54;
      const ve = enPantalla({ x: cx, y: cy + AL_FRENTE.z * r * APLASTADO_2D, zoom: acercaAlPrimero(parada, f.llegan.length, n, true), rot: 0, sacudonX: 0, sacudonY: 0 }, w, h, u, 2);
      const cara = (l: Lugar): Cara => {
        const en = (y: number) => ve(cx + l.x * r, cy + l.z * r * APLASTADO_2D, y * f.alto * r) as { x: number; y: number }, pie = en(0), corona = en(1.06), lado = (pie.y - corona.y) * 0.2;
        return { x0: corona.x - lado, x1: corona.x + lado, y0: corona.y, y1: en(0.5).y, fondo: -l.z };
      };
      const suya = cara(AL_FRENTE), otros = f.finalistas.filter((id) => id !== f.primero).map((id) => ({ id, c: cara(f.va.get(id) as Lugar) }));
      expect(otros).toHaveLength(f.llegan.length);
      for (const { id, c } of otros) {
        expect(tapado(c, suya), `${caso}: a ${id} lo tapa el primero`).toBeLessThan(0.35);
        expect(Math.min(c.x0, w - c.x1), `${caso}: ${id} afuera`).toBeGreaterThan(0);
        for (const o of otros) if (o.id !== id && o.c.fondo < c.fondo) expect(tapado(c, o.c), `${caso}: ${o.id} tapa a ${id}`).toBeLessThan(0.5);
      }
    }
  });

  it("en el camino nadie se cruza con nadie ni pisa a quien mira", () => {
    for (const parada of [false, true]) for (const n of [5, 12, 13, 14, 40, 100]) for (let premios = 2; premios <= Math.min(10, n - 1); premios++) for (let s = 1; s <= 12; s++) {
      const f = enCuentas(n, premios, s, parada), caso = `${n} con ${premios}, parada ${parada}, semilla ${s}`, miran = f.miran.map(f.estaba);
      for (let h = 0; h <= 0.52; h += 0.04) {
        const van = f.finalistas.filter((id) => id !== f.primero).map((id) => haceLugar(f.estaba(id), f.va.get(id) as Lugar, h, parada));
        van.forEach((a, i) => { for (const b of [...van.slice(i + 1), ...miran]) if (Math.hypot(a.x - b.x, a.z - b.z, a.y - b.y) < 0.49 * f.alto) expect.fail(`${caso}: se tocan a los ${h.toFixed(2)}`); });
      }
    }
  });

  it("nadie se corre hasta que el primero va por el aire, quien mira no se mueve, y todos terminan donde dice la cuenta", () => {
    for (const parada of [false, true]) for (const [n, premios] of [[5, 2], [12, 4], [14, 8], [100, 6]] as const) {
      const f = final(n, premios, 1, parada), cuenta = enCuentas(n, premios, 1, parada), caso = `${n} con ${premios}, parada ${parada}`, otros = f.finalistas.filter((id) => id !== cuenta.primero);
      const antes = f.cuadro(-1), justo = f.cuadro(LE_ABREN.desde - SALE_ANTES - 0.001), fin = f.cuadro(2);
      for (const id of otros) expect(justo.get(id), caso).toEqual(antes.get(id));
      for (const id of cuenta.miran) expect(fin.get(id), caso).toEqual(antes.get(id));
      for (const id of otros) {
        const l = fin.get(id) as Sitio & { piso: number }, va = cuenta.va.get(id) as Lugar;
        expect(Math.hypot(l.x - va.x, l.z - va.z), caso).toBeLessThan(1e-9);
        expect([l.y, l.piso], caso).toEqual([0, 0]);
      }
      expect(fin.get(cuenta.primero), caso).toMatchObject({ x: AL_FRENTE.x, z: AL_FRENTE.z });
      f.b.vaciar();
    }
  });
});

describe("con más premios que lugar en el ruedo", () => {
  it("con treinta, cuarenta y cinco o ciento cincuenta premios, cada quien que gana está con el cartel, de oro y con los brazos en alto", () => {
    for (const parada of [false, true]) for (const premios of parada ? [45, 150] : [30, 59]) {
      const f = final(200, premios, 4, parada), tarde = f.ganan.slice(f.llegan.length).map((id) => f.quienes.indexOf(id));
      f.cuadro(SUBE_ANTES - 0.01);
      expect(tarde.filter((i) => i >= f.enLaRonda && f.ronda.seVe(i))).toEqual([]);
      for (let t = 0; t < 1.5; t += 1 / 30) f.cuadro(SUBE_ANTES + SUBE + t);
      const mano = new Vector3(), cabeza = new Vector3();
      for (const i of tarde) {
        expect(i, `${premios} premios`).toBeGreaterThanOrEqual(0);
        expect(f.ronda.seVe(i)).toBe(true);
        const l = f.ronda.lugares[i] as { y: number }, alto = f.ronda.alto * f.ronda.tam(i);
        mano.setFromMatrixPosition(f.ronda.gente.agarre(i, "habil"));
        cabeza.setFromMatrixPosition(f.ronda.gente.agarre(i, "cabeza"));
        expect(mano.y, `${premios} premios: la mano de ${i}`).toBeGreaterThan(cabeza.y - 0.1 * alto);
        // De su tamaño: la cabeza está donde le toca a alguien de ese alto parado en su grada.
        expect((cabeza.y - l.y) / alto).toBeGreaterThan(0.6);
        expect((cabeza.y - l.y) / alto).toBeLessThan(1.3);
      }
      f.b.vaciar();
    }
  });
});
