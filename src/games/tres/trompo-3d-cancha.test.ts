import { readFileSync } from "node:fs";
import { Box3, Matrix4, PerspectiveCamera, Vector3 } from "three";
import { describe, expect, it, vi } from "vitest";
import { cajaDeTodos, mirarATodos } from "../largadas/trompo";
import { colorDePersona } from "../../personajes/color";
import { clavesDeLista } from "../../personajes/lista";
import { clave, type Clave } from "../../personajes/clave";
import { VUELVE, altoDePersona, cuandoLoEngancha, rondaDe, sitioDe } from "../pixi/trompo-historia";
import { EN_PENUMBRA } from "../pixi/salida";
import { ALTO, ATRAPA, posar } from "./gente/gente";
import { aplicarPose, poseCamara } from "./camara";
import { Basura } from "./motor";
import { compararPuestos, type Puesto2D } from "./prueba";
import { alturaIllimani, alturaLadera, haciaElSol } from "./trompo-3d-barrio";
import { armarRonda, clavesDeLaRonda, colorDe, penumbraDe, queHace, type Momento, type TrompoDeAlguien } from "./trompo-3d-gente";
import { AL_FINAL, HORAS, horaDe } from "./trompo-3d-hora";
import { ALTO_TROMPO, APLASTADO_2D, CUERPO, ESTIRADO, LIM_RUEDO, PERFIL_TROMPO, enPantalla, horizonte, miradaTrompo } from "./trompo-3d-mira";
import { MARGEN, PINTAS, PINTA_DE_ANCHO, geoTrompo, masBajo, pinturaEn, pixelesDePintura } from "./trompo-3d-piezas";

/**
 * La cancha del barrio (#773): la cámara baja que deja ver el cielo sin sacar al ruedo de la pantalla, los trompos de madera que
 * nunca se entierran, y la ronda con la persona de cada nombre de la lista. Nada de esto mira quién gana.
 */

const PANTALLAS = [[1366, 768], [1920, 1080], [844, 390], [390, 844], [360, 640], [390, 462], [994, 768]] as const;

describe("la cámara de la cancha", () => {
  it("deja ver el cielo: el horizonte queda en el cuarto de arriba, derecho y con aire encima, en cualquier pantalla", () => {
    for (const [w, h] of PANTALLAS) {
      const mira = miradaTrompo(w, h), y = horizonte(mira);
      expect(y, `${w}x${h}`).toBeGreaterThan(0.12);
      expect(y, `${w}x${h}`).toBeLessThan(0.25);
      expect(mira.perfil.azimut).toBe(0);
    }
  });

  it("pone cada cosa con el mismo mapa que comprueba la prueba de igualdad: solo cambia desde dónde se mira", () => {
    for (const [w, h] of PANTALLAS) {
      const { perfil } = miradaTrompo(w, h);
      expect(perfil.zc).toBe(PERFIL_TROMPO.zc);
      expect(perfil.tam).toBe(PERFIL_TROMPO.tam);
      const puestos: Puesto2D[] = Array.from({ length: 30 }, (_, id) => ({ id, x: ((id * 37) % 100) * 4, y: ((id * 61) % 100) * 3, alto: id % 4 ? 0 : 20 }));
      expect(compararPuestos(puestos, perfil, 1)).toEqual([]);
    }
  });

  it("sin acercamiento entra el ruedo entero, de costado a costado, y el horizonte cae donde dice la cuenta", () => {
    for (const [w, h] of PANTALLAS) {
      const u = Math.min(w / 420, h / (w > h ? 720 : 900)), r = Math.min(h * 0.52, w * 0.34), cx = w / 2, cy = h * 0.54, mira = miradaTrompo(w, h);
      const donde = enPantalla({ x: cx, y: cy, zoom: 1, rot: 0, sacudonX: 0, sacudonY: 0 }, w, h, u);
      for (let i = 0; i < 24; i++) {
        const a = (i / 24) * Math.PI * 2, p = donde(cx + Math.cos(a) * r * LIM_RUEDO, cy + Math.sin(a) * r * LIM_RUEDO * APLASTADO_2D)!;
        expect(p.x / w, `${w}x${h}`).toBeGreaterThan(0.03);
        expect(p.x / w, `${w}x${h}`).toBeLessThan(0.97);
        expect(p.y / h, `${w}x${h}`).toBeGreaterThan(horizonte(mira) + 0.1);
        expect(p.y / h, `${w}x${h}`).toBeLessThan(0.94);
      }
      expect(donde(cx, cy - 1e8)!.y / h).toBeCloseTo(horizonte(mira), 3);
    }
  });

  it("la cuenta sin dibujar da lo mismo que la cámara de three.js", () => {
    for (const [w, h] of PANTALLAS) for (const zoom of [0.6, 1, 2.2]) {
      const u = 0.9, cam = { x: w * 0.4, y: h * 0.6, zoom, rot: 0, sacudonX: 5, sacudonY: -3 }, mira = miradaTrompo(w, h), s = 1 / (30 * u);
      const camara = new PerspectiveCamera();
      camara.setViewOffset(w, h, 0, -mira.corre * h, w, h);
      aplicarPose(camara, poseCamara(cam, h, u, mira.perfil), w / h);
      for (const [x, y, alto] of [[w * 0.4, h * 0.6, 0], [w * 0.5, h * 0.5, 40], [w * 0.2, h * 0.3, 10]] as const) {
        const v = new Vector3(x * s, alto * s, y * s * PERFIL_TROMPO.zc).project(camara), p = enPantalla(cam, w, h, u)(x, y, alto)!;
        expect(p.x).toBeCloseTo(((v.x + 1) / 2) * w, 5);
        expect(p.y).toBeCloseTo(((1 - v.y) / 2) * h, 5);
      }
    }
  });

  it("en la carta entran todos en su zona, tan grandes como se puede sin que uno tape a otro, en cualquier tamaño", () => {
    for (const [w, h] of [[390, 462], [994, 768], [1280, 720], [1920, 1080], [360, 250], [390, 844]] as const) for (let n = 2; n <= 14; n++) {
      const zona = { x0: w * 0.15, y0: h * 0.05, x1: w * 0.85, y1: h * 0.66 }, c = cajaDeTodos(mirarATodos(w, h, zona, n), w, h, n)!, donde = `${w}x${h} con ${n}`;
      expect(c.x0, donde).toBeGreaterThan(zona.x0 - 2);
      expect(c.x1, donde).toBeLessThan(zona.x1 + 2);
      expect(c.y0, donde).toBeGreaterThan(zona.y0 - 2);
      expect(c.y1, donde).toBeLessThan(zona.y1 + 2);
      expect(c.crece, donde).toBeLessThan(1.35);
      // Está al tope de algo: del ancho, del alto o de lo que crece el de adelante.
      expect(Math.max((c.x1 - c.x0) / (zona.x1 - zona.x0), (c.y1 - c.y0) / (0.76 * (zona.y1 - zona.y0)), c.crece / 1.34), donde).toBeGreaterThan(0.97);
    }
  });
});

describe("todos se ven", () => {
  /** La cámara del plano general, con el ruedo entero. */
  const general = (w: number, h: number): ReturnType<typeof enPantalla> => {
    const u = Math.min(w / 420, h / (w > h ? 720 : 900));
    return enPantalla({ x: w / 2, y: h * 0.54, zoom: 1, rot: 0, sacudonX: 0, sacudonY: 0 }, w, h, u);
  };

  it("cada persona, hasta sesenta, entra entera en la pantalla y se le ve la cara, sin que la tape quien está adelante", () => {
    for (const [w, h] of [[1366, 768], [1920, 1080], [390, 844], [844, 390]] as const) for (const n of [2, 5, 12, 14, 18, 24, 40, 60]) {
      const donde = general(w, h), r = Math.min(h * 0.52, w * 0.34), alto = altoDePersona(n), a = `${w}x${h} con ${n}`;
      const pantalla = (x: number, y: number, z: number): { x: number; y: number } => donde(w / 2 + x * r, h * 0.54 + z * r * APLASTADO_2D, y * r)!;
      const gente = Array.from({ length: n }, (_, i) => {
        const l = sitioDe(i, n, w < h), pie = pantalla(l.x, l.y, l.z), corona = pantalla(l.x, l.y + alto * 1.06, l.z), menton = pantalla(l.x, l.y + alto * 0.5, l.z), mide = pie.y - corona.y;
        return { z: l.z, y: l.y, pie, corona, mide, cara: { x0: corona.x - mide * 0.2, x1: corona.x + mide * 0.2, y0: corona.y, y1: menton.y } };
      });
      expect(gente).toHaveLength(n);
      let vistas = 0;
      gente.forEach((p, i) => {
        expect(p.corona.x - p.mide * 0.3, `${a}: ${i} a la izquierda`).toBeGreaterThan(0);
        expect(p.corona.x + p.mide * 0.3, `${a}: ${i} a la derecha`).toBeLessThan(w);
        expect(p.corona.y, `${a}: ${i} arriba`).toBeGreaterThan(0);
        // Lo que le tapan a la cara las cabezas y los cuerpos de más adelante, en una grilla de puntos.
        const { x0, x1, y0, y1 } = p.cara;
        let tapados = 0;
        for (let gx = 0; gx < 8; gx++) for (let gy = 0; gy < 8; gy++) {
          const x = x0 + ((gx + 0.5) / 8) * (x1 - x0), y = y0 + ((gy + 0.5) / 8) * (y1 - y0);
          if (gente.some((q, j) => j !== i && q.pie.y > p.pie.y + 0.5 && Math.abs(x - q.corona.x) < q.mide * 0.21 && y > q.corona.y && y < q.pie.y)) tapados++;
        }
        if (tapados / 64 <= (n <= 24 ? 0.2 : 0.4)) vistas++;
      });
      expect(vistas, `${a}: caras a la vista`).toBe(n);
    }
  });
});

describe("el trompo de madera", () => {
  it("mide lo que dice, y su cuerpo no pasa del radio con el que choca: dos que se tocan no se atraviesan", () => {
    for (const liviano of [false, true]) {
      const g = geoTrompo(liviano);
      g.computeBoundingBox();
      const c = g.boundingBox as Box3;
      expect(c.min.y).toBe(0);
      expect(c.max.y).toBeCloseTo(ALTO_TROMPO, 6);
      expect(c.max.x).toBeLessThanOrEqual(1.0001);
      expect(c.max.x * CUERPO).toBeLessThan(1);
    }
    // La línea de tinta tampoco llega al de al lado.
    const linea = geoTrompo(false, 0.045);
    linea.computeBoundingBox();
    expect((linea.boundingBox as Box3).max.x * CUERPO).toBeLessThan(1);
    expect((linea.boundingBox as Box3).min.y).toBeGreaterThanOrEqual(0);
  });

  it("nunca se entierra: `masBajo` es de verdad el punto más bajo, esté como esté inclinado", () => {
    const pos = geoTrompo(false).getAttribute("position");
    for (let inc = -7; inc <= 7; inc += 0.13) {
      let bajo = Infinity;
      for (let i = 0; i < pos.count; i++) bajo = Math.min(bajo, pos.getY(i) * ESTIRADO * Math.cos(inc) + pos.getX(i) * Math.sin(inc));
      expect(masBajo(inc, 1, ESTIRADO)).toBeLessThanOrEqual(bajo + 1e-6);
      expect(masBajo(inc, 1, ESTIRADO)).toBeGreaterThan(bajo - 0.03);
    }
    expect(masBajo(0, 1, ESTIRADO)).toBe(0);
  });

  it("cada pinta deja ver el color de su persona en más de un tercio de lo pintado, y lleva dibujo aparte", () => {
    for (let p = 0; p < PINTAS; p++) {
      let suyo = 0, total = 0;
      const otros = new Set<string>();
      for (let v = 0.32; v < 0.95; v += 0.005) for (let u = 0; u < 1; u += 0.02) {
        const { c, tinte } = pinturaEn(p, u, v);
        total++;
        if (tinte) suyo++;
        else otros.add(c.join());
      }
      expect(suyo / total, `pinta ${p}`).toBeGreaterThan(0.33);
      expect(otros.size, `pinta ${p}`).toBeGreaterThanOrEqual(4);
    }
  });

  it("al lado de cada pinta sigue la misma pinta: en la costura nunca asoma la de otro trompo", () => {
    const px = pixelesDePintura(), celda = PINTA_DE_ANCHO + 2 * MARGEN, W = celda * PINTAS, alto = px.length / 4 / W, en = (x: number, y: number): string => px.subarray((y * W + x) * 4, (y * W + x) * 4 + 4).join();
    // Con ocho puntos de aire, ni de lejos se mezclan: la textura se achica a la mitad tres veces y sigue siendo la suya.
    expect(MARGEN).toBeGreaterThanOrEqual(8);
    for (let p = 0; p < PINTAS; p++) for (let y = 0; y < alto; y += 5) for (let k = 0; k < MARGEN; k++) {
      const x0 = p * celda + MARGEN, x1 = x0 + PINTA_DE_ANCHO;
      expect(en(x0 - 1 - k, y)).toBe(en(x1 - 1 - k, y));
      expect(en(x1 + k, y)).toBe(en(x0 + k, y));
    }
  });

  it("la pintura sale siempre igual, sin azar", () => {
    const azar = vi.spyOn(Math, "random");
    expect(Buffer.from(pixelesDePintura()).equals(Buffer.from(pixelesDePintura()))).toBe(true);
    expect(azar).not.toHaveBeenCalled();
    azar.mockRestore();
  });
});

describe("la ronda de gente", () => {
  const LISTA = ["Ana Vargas", "Beto Rojas", "Nora Quispe", "Simón Arce", "Julia Choque", "Tito Flores", "Rosa Mamani", "Hugo Peña", "Delia Condori", "Marcos Limachi", "Elsa Torrez", "Zoila Gutiérrez", "Omar Aguilar"];
  const momento = (m: Partial<Momento> = {}): Momento => ({ t: 3, ritmo: 1, parada: false, finalistas: [], duelo: -9, cabecean: -9, golpe: -9, ...m });
  const baila = (t: Partial<TrompoDeAlguien> = {}): TrompoDeAlguien => ({ cae: { falta: -3, x: 0, z: 0 }, sale: null, susto: 99, x: 0, y: 0, z: 0, ...t });
  const salio = (hace: number): TrompoDeAlguien => baila({ sale: { x: 0, y: 0, vx: 2, vy: 1, vz: 1.6, sacado: true, hace } });

  it("son todos los de la lista, con la clave y el color que tienen en la lista", () => {
    const claves = clavesDeLaRonda(LISTA, LISTA.length);
    expect(claves).toEqual(clavesDeLista(LISTA));
    for (const k of claves) expect(`#${colorDe(k).toString(16).padStart(6, "0")}`).toBe(colorDePersona(k));
    // Sin lista, gente del barrio: nadie sin cara.
    expect(new Set(clavesDeLaRonda([], 14)).size).toBe(14);
    expect(clavesDeLaRonda(["", "Ana"], 2).every(Boolean)).toBe(true);
  });

  it("con más de trescientas personas cada figura es la de su nombre, y no se hace esperar", () => {
    const muchos = Array.from({ length: 2000 }, (_, i) => `Persona ${i} de ${i % 7}`), desde = performance.now(), claves = clavesDeLaRonda(muchos, muchos.length);
    expect(performance.now() - desde).toBeLessThan(1500);
    expect(claves).toEqual(muchos.map((n) => clave(n)));
  });

  it("el trompo de quien gana se apoya en su palma en alto, al lado de la cabeza y sin tocarla", () => {
    const claves = clavesDeLista(Array.from({ length: 600 }, (_, i) => `Persona ${i}`)) as Clave[], b = new Basura(), ronda = armarRonda(b, claves, claves.map((_, i) => i), "muylejos"), g = ronda.gente, m = new Matrix4();
    ronda.cuadro(momento({ duelo: 3, cabecean: 1 }), () => baila());
    // Cada quien en otro momento del festejo: una de cada trescientas lo tenía casi en la frente, y con sesenta no salía.
    claves.forEach((_, i) => posar(g, "gana", 0.4 + i * 0.13, i));
    claves.forEach((k, i) => {
      const e = ronda.escala, pua = ronda.palmas(i, new Vector3()), palma = new Vector3().setFromMatrixPosition(g.agarre(i, "habil", m)), cabeza = new Vector3().setFromMatrixPosition(g.agarre(i, "cabeza", m));
      expect(pua.distanceTo(palma) / e, k).toBeLessThan(4);
      // De costado, por arriba o por delante, según en qué momento del festejo está. La cabeza mide 13 para cada lado.
      expect(pua.distanceTo(cabeza) / e, k).toBeGreaterThan(24);
      expect((pua.y - ronda.lugares[i]!.y) / e, k).toBeGreaterThan(38);
    });
    b.vaciar();
  });

  it("quien llega al final sin estar en la ronda no se ve hasta que empieza, y ahí salta a la tiza como los demás", () => {
    const n = 100, nombres = Array.from({ length: n }, (_, i) => `Persona ${i}`), claves = clavesDeLaRonda(nombres, n), alto = altoDePersona(60);
    const { quienes, enLaRonda } = rondaDe(n, [3, 88]), b = new Basura(), ronda = armarRonda(b, claves, quienes, "muylejos", enLaRonda), yo = quienes.indexOf(88);
    expect(yo).toBe(enLaRonda);
    for (const parada of [false, true]) {
      for (const duelo of [-9, -0.01, 0]) {
        ronda.cuadro(momento({ parada, finalistas: [3, 88], duelo }), () => baila());
        expect(ronda.seVe(yo)).toBe(false);
        expect(ronda.seVe(3)).toBe(true);
      }
      ronda.cuadro(momento({ parada, finalistas: [3, 88], duelo: 0.01 }), () => baila());
      expect(ronda.seVe(yo)).toBe(true);
      ronda.cuadro(momento({ parada, finalistas: [3, 88], duelo: 3 }), () => baila());
      const l = ronda.lugares[yo]!;
      expect(l.y).toBe(0);
      expect(Math.hypot(l.x, l.z)).toBeLessThan(1.3);
      expect(Math.hypot(l.x - ronda.lugares[3]!.x, l.z - ronda.lugares[3]!.z)).toBeGreaterThan(alto);
    }
    b.vaciar();
  });

  it("quien gana sin llegar bailando y no estaba en la ronda no se ve hasta el cartel, y ahí sube con su grada atrás de todos", () => {
    const n = 100, ganan = Array.from({ length: 15 }, (_, i) => 60 + i), fin = [...ganan.slice(0, 10), 2], claves = clavesDeLaRonda(Array.from({ length: n }, (_, i) => `Persona ${i}`), n);
    const { quienes, enLaRonda } = rondaDe(n, fin, ganan), b = new Basura(), ronda = armarRonda(b, claves, quienes, "muylejos", enLaRonda), tarde = ganan.slice(10).map((id) => quienes.indexOf(id));
    expect(enLaRonda).toBe(44);
    for (const parada of [false, true]) {
      // Ni con el final ya empezado: que entren diría que ganan.
      for (const [duelo, golpe] of [[-9, -20], [0.2, -8], [7, -0.01]] as const) {
        ronda.cuadro(momento({ parada, finalistas: fin, duelo, golpe }), () => baila());
        expect(tarde.map((i) => ronda.seVe(i)), `duelo ${duelo}`).toEqual(tarde.map(() => false));
        expect(ronda.seVe(quienes.indexOf(60))).toBe(duelo > 0);
      }
      ronda.cuadro(momento({ parada, finalistas: fin, duelo: 8, golpe: 0.02 }), () => salio(3));
      const sube = tarde.map((i) => ronda.lugares[i]!.y);
      ronda.cuadro(momento({ parada, finalistas: fin, duelo: 9, golpe: 1 }), () => salio(3));
      const atras = Math.min(...ronda.lugares.slice(0, enLaRonda).map((l) => l.z)), arriba = Math.max(...ronda.lugares.slice(0, enLaRonda).map((l) => l.y));
      tarde.forEach((i, j) => {
        expect(ronda.seVe(i)).toBe(true);
        expect(sube[j]).toBeLessThan(ronda.lugares[i]!.y - 0.4);
        expect(ronda.lugares[i]!.y).toBeGreaterThan(arriba);
        expect(Math.hypot(ronda.lugares[i]!.x, ronda.lugares[i]!.z)).toBeGreaterThan(-atras);
        expect(ronda.lugares[i]!.piso).toBe(ronda.lugares[i]!.y);
      });
    }
    b.vaciar();
    expect(readFileSync("src/games/pixi/trompo.ts", "utf8")).toContain("rondaDe(n, finIdx, varios ? winners : [])");
  });

  it("cada persona pisa afuera de la tiza, y nadie toca a nadie, en una pantalla ancha y en una parada", () => {
    for (const parada of [false, true]) for (const n of [2, 5, 8, 13]) {
      const b = new Basura(), nombres = LISTA.slice(0, n), quienes = nombres.map((_, i) => i), ronda = armarRonda(b, clavesDeLaRonda(nombres, n), quienes, "muylejos");
      ronda.cuadro(momento({ parada, finalistas: [0, 1] }), () => baila());
      ronda.lugares.forEach((l, i) => {
        // Pisa en el piso o en su grada, y nunca flota.
        expect(l.y).toBe(l.piso);
        expect(l.y).toBeLessThan(0.2);
        expect(Math.hypot(l.x, l.z), `${i} de ${n}`).toBeGreaterThan(LIM_RUEDO + 0.2);
        ronda.lugares.slice(i + 1).forEach((o, k) => expect(Math.hypot(l.x - o.x, l.z - o.z), `${i} con ${i + 1 + k} de ${n}`).toBeGreaterThan(ronda.alto * 0.62));
      });
      expect(ronda.escala * ALTO).toBeCloseTo(ronda.alto, 9);
      b.vaciar();
    }
  });

  it("mientras no se sabe, quien va a ganar hace lo mismo que quien no: la pose sale solo de su trompo y de la hora", () => {
    for (const cabecean of [-1, 0, 0.1, 0.2, 0.44]) {
      const m = momento({ duelo: 3, cabecean });
      expect(queHace(baila(), m, true)).toEqual(queHace(cabecean >= 0 ? { ...baila(), sale: { ...salio(cabecean).sale!, sacado: false } } : baila(), m, true));
    }
    // Recién ahí uno alienta y al otro le sube el trompo.
    const m = momento({ duelo: 3, cabecean: 0.6 });
    expect(queHace(baila(), m, true).pose).toBe("sostiene");
    expect(queHace(salio(0.6), m, true).pose).toBe("alienta");
    // Con el golpe festeja con los brazos en alto: aplaudiendo, la cinta de su mano le tapaba los ojos.
    expect(queHace(salio(0.6), { ...m, golpe: 0.5 }, true).pose).toBe("festeja");
  });

  it("nadie festeja antes del golpe, y nadie se queda con la pena", () => {
    for (let hace = 0; hace < 12; hace += 0.05) expect(["lamenta", "ataja", "alienta"]).toContain(queHace(salio(hace), momento(), false).pose);
    for (let hace = 2; hace < 12; hace += 0.05) expect(queHace(salio(hace), momento(), false).pose).toBe("alienta");
    expect(queHace(salio(5), momento({ golpe: 0.3 }), false).pose).toBe("festeja");
    expect(queHace(baila({ susto: 0.2 }), momento(), false).pose).toBe("lamenta");
    expect(queHace(baila({ susto: 0.6 }), momento(), false).pose).toBe("sostiene");
  });

  it("a quien le toca se agarra la cara, el que casi sale hace lo mismo, y el suyo lo ataja cuando le llega a la mano", () => {
    expect(queHace(baila({ toca: 0.3 }), momento(), false)).toMatchObject({ pose: "lamenta", k: 1 });
    // Hasta el golpe, igual quien sale que quien casi. Y sin saltos: el susto sigue desde donde estaba.
    expect(queHace(baila({ toca: 0.71, susto: 0.01 }), momento(), false)).toMatchObject({ pose: "lamenta", k: 1 });
    const llega = cuandoLoEngancha(salio(0).sale!) + VUELVE;
    expect(queHace(salio(0), momento(), false)).toMatchObject({ pose: "lamenta" });
    expect(queHace(salio(llega), momento(), false).pose).toBe("ataja");
    expect(queHace(salio(llega), momento(), false).avance).toBeCloseTo(ATRAPA, 6);
  });

  it("quien tiene premio y sale antes del final no pone cara de perder, y no queda en penumbra", () => {
    for (let hace = 0; hace < 4; hace += 0.05) {
      const t = { ...salio(hace), premio: true };
      expect(queHace(t, momento(), false)).toMatchObject({ pose: "alienta" });
      expect(queHace(t, momento(), false).animo).toBeUndefined();
      expect(penumbraDe(t, momento(), false)).toBe(0);
    }
  });

  it("quien salió queda en penumbra cuando ya tiene el suyo, y con el golpe se lo vuelve a ver", () => {
    expect(penumbraDe(baila(), momento(), false)).toBe(0);
    expect(penumbraDe(salio(0.5), momento(), false)).toBe(0);
    expect(penumbraDe(salio(3), momento(), false)).toBeCloseTo(EN_PENUMBRA);
    expect(penumbraDe(salio(3), momento({ golpe: 0.5 }), false)).toBe(0);
    // En el final no: ahí manda quien gana.
    expect(penumbraDe(salio(3), momento(), true)).toBe(0);
  });

  it("todos miran a quien le toca", () => {
    const b = new Basura(), nombres = LISTA.slice(0, 6), quienes = nombres.map((_, i) => i), ronda = armarRonda(b, clavesDeLaRonda(nombres, 6), quienes, "muylejos");
    const cabezas = (miran: Momento["miran"]): string[] => {
      ronda.cuadro(momento({ t: 1, ...(miran ? { miran } : {}) }), () => baila());
      return quienes.map((i) => JSON.stringify(ronda.gente.agarre(i, "cabeza", new Matrix4()).elements.map((v) => Math.round(v * 1e4))));
    };
    const antes = cabezas(undefined), mirando = cabezas([{ id: 2, cuanto: 1 }]);
    quienes.forEach((i) => (i === 2 ? expect(mirando[i]).toBe(antes[i]) : expect(mirando[i]).not.toBe(antes[i])));
    b.vaciar();
  });

  it("el trompo sale de la mano justo cuando se abre, medio segundo antes de caer", () => {
    expect(queHace(baila({ cae: { falta: 0.5, x: 0, z: 0 } }), momento(), false)).toMatchObject({ pose: "tira", avance: 0.5 });
    expect(queHace(baila({ cae: { falta: 1.6, x: 0, z: 0 } }), momento(), false)).toMatchObject({ pose: "tira", avance: 0 });
  });

  it("la gente y el barrio no saben quién gana", () => {
    const codigo = readFileSync(new URL("./trompo-3d-gente.ts", import.meta.url), "utf8") + readFileSync(new URL("./trompo-3d-barrio.ts", import.meta.url), "utf8") + readFileSync(new URL("../pixi/trompo-historia.ts", import.meta.url), "utf8");
    expect(codigo).not.toMatch(/ganador|corona\b|Math\.random|\.ganar\(|crearResplandor/);
  });
});

describe("el barrio", () => {
  it("el Illimani tiene sus tres picos, y el Sur es el más alto", () => {
    const picos: number[] = [];
    for (let x = -1.4; x < 1.4; x += 0.01) if (alturaIllimani(x) > alturaIllimani(x - 0.01) && alturaIllimani(x) >= alturaIllimani(x + 0.01)) picos.push(alturaIllimani(x));
    expect(picos).toHaveLength(3);
    expect(Math.max(...picos)).toBe(picos[2]);
    expect(alturaIllimani(-1.5) + alturaIllimani(1.5)).toBe(0);
  });

  it("la ladera arranca del piso y baja en el medio, donde asoma el nevado", () => {
    for (let x = -20; x <= 20; x++) expect(alturaLadera(x, -7)).toBe(0);
    expect(alturaLadera(-0.6, -17)).toBeLessThan(alturaLadera(-9, -17));
    expect(alturaLadera(-0.6, -17)).toBeLessThan(alturaLadera(9, -17));
  });

  it("las dos horas alumbran desde el mismo lado, y a la tarde el sol está más bajo", () => {
    const tarde = haciaElSol(HORAS.oscuro), dia = haciaElSol(HORAS.claro);
    expect(tarde.y).toBeLessThan(dia.y);
    expect(tarde.x * dia.x + tarde.z * dia.z).toBeGreaterThan(0);
    expect(HORAS.oscuro.prendida).toBe(true);
    expect(HORAS.claro.prendida).toBe(false);
  });

  it("la tarde cae con el juego: empieza y termina donde dice, y de noche las ventanas se van prendiendo", () => {
    for (const tema of ["claro", "oscuro"] as const) {
      expect(horaDe(tema, 0)).toMatchObject({ bruma: HORAS[tema].bruma, luzSol: HORAS[tema].luzSol, cielo: HORAS[tema].cielo });
      expect(horaDe(tema, 1)).toEqual(AL_FINAL[tema]);
      expect(AL_FINAL[tema].cielo.map(([g]) => g)).toEqual(HORAS[tema].cielo.map(([g]) => g));
    }
    const ventanas = [0, 0.25, 0.5, 0.75, 1].map((k) => horaDe("oscuro", k).ventanas);
    expect(ventanas).toEqual([...ventanas].sort((a, b) => a - b));
    expect(horaDe("claro", 1).ventanas).toBe(0);
  });
});
