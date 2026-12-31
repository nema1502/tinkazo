import { Color, InstancedMesh, MathUtils, Matrix4, Mesh, PerspectiveCamera, Quaternion, Scene, ShaderMaterial, Vector3, type BufferGeometry, type Material, type Object3D } from "three";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { coloresCanica, vidrioDePersona } from "../pixi/bolillas-arte";
import { bolillaDe, estanciaDe, type Datos } from "../pixi/bolillas-plan";
import { planDePrueba } from "../pixi/bolillas-de-prueba";
import { golpesDePremios } from "../pixi/kit/golpes";
import { crearMira, enPantalla } from "./bolillas-3d-mira";
import { DE_FIESTA, type ConFiesta, type MundoDeFiesta } from "./fiesta";
import { ALTO_DE_ALGUIEN, tomaDe } from "./fiesta/pasos";
import type { Gente } from "./gente/gente";
import type { Ajustes3D, Nivel3D } from "./calidad";
import type { Motor3D } from "./motor";

/**
 * Bolillas en 3D en cada aparato, con el mundo de verdad y un motor sin placa: que se vea a todos, que nada se vuelva a armar porque
 * cambió el tamaño o la calidad, y que lo que se suelta se suelte entero. Lo que tarda se mide con `scripts/medir-3d.mjs`.
 */

/** Las salas de gente que se armaron, cuántas personas tiene cada una y cuántas veces subió algo a la placa. */
const salas: { gente: Gente; subidas: number; viva: boolean }[] = [];
vi.mock("./gente/gente", async (original) => {
  const real = await original<typeof import("./gente/gente")>();
  return {
    ...real,
    crearGente: (...a: Parameters<typeof real.crearGente>): Gente => {
      const gente = real.crearGente(...a), sala = { gente, subidas: 0, viva: true }, { fin, destruir } = gente;
      gente.fin = () => { sala.subidas++; fin(); };
      gente.destruir = () => { sala.viva = false; destruir(); };
      salas.push(sala);
      return gente;
    },
  };
});
const { fabrica } = await import("./bolillas-3d");
const { armarGente, clavesDeLaRonda, crearAndares } = await import("./bolillas-3d-gente");
const { moldesGuardados } = await import("./gente/gente");
const { Basura } = await import("./motor");
type Entrada = import("./bolillas-3d").EntradaBolillas;

const datosDe = (n: number, premios: number, s = 5): Datos => planDePrueba(n, premios, s).datos;

const ajustes = (nivel: Nivel3D): Ajustes3D => ({ nivel, pixelRatio: 1, sombras: nivel === "alta" ? "mapa" : nivel === "media" ? "ovalo" : "no", particulas: 1, antialias: true });

/** La vista sobre un motor que hace todo menos dibujar. */
function montar(nivel: Nivel3D, d: Datos) {
  const escena = new Scene(), camara = new PerspectiveCamera(), basura = new Basura(), oyentes: ((a: Ajustes3D) => void)[] = [];
  let ahora = ajustes(nivel), w = 1366, h = 768;
  const motor = {
    escena, camara, basura, tema: "oscuro", auditoria: null, get ajustes() { return ahora; }, alCambiarNivel: (fn: (a: Ajustes3D) => void) => void oyentes.push(fn), tamano: () => ({ w, h }),
    proyectar: () => null, pantalla: () => null,
    cuadro: (_e: unknown, _perfil: unknown, dibujar: (mapa: unknown, pose: unknown) => void) => dibujar({}, { pos: [0, 10, 10], mira: [0, 0, 0], fov: 0.8, giro: 0 }),
  } as unknown as Motor3D;
  const vista = fabrica(motor, { tema: "oscuro", auditar: false });
  const e: Entrada = { t: 0, w, h, u: 1, cam: { x: 0, y: 0, zoom: 1, rot: 0, sacudonX: 0, sacudonY: 0 }, plan: d, mapeo: { cx: 0, cy: 0, e: 100 }, nombres: Array.from({ length: d.n }, (_, i) => `Persona ${i + 1}`), tr: 0, top: 60, bottom: 655 };
  return {
    vista, escena, basura,
    cuadro(t: number, tr = 0) { vista.frame(Object.assign(e, { t, tr, w, h, bottom: h - 113 })); },
    otro(plan: Datos) { e.plan = plan; },
    tamano(a: number, b: number) { [w, h] = [a, b]; },
    baja(n: Nivel3D) { ahora = ajustes(n); for (const fn of oyentes) fn(ahora); },
  };
}
const vivas = () => salas.filter((x) => x.viva);
/** Cuántos muñecos están en la escena. */
const seVen = (escena: Scene): number => vivas().reduce((a, x) => { let esta = false; escena.traverse((o) => { esta ||= o === x.gente.malla; }); return a + (esta ? x.gente.cuantos : 0); }, 0);
const mallas = (o: Object3D): Mesh<BufferGeometry, Material>[] => { const out: Mesh<BufferGeometry, Material>[] = []; o.traverse((x) => { if (x instanceof Mesh) out.push(x); }); return out; };
/** Las bolillas: la malla de copias con el remolino. */
const canicas = (escena: Scene) => mallas(escena).find((x) => x instanceof InstancedMesh && x.material instanceof ShaderMaterial && x.material.fragmentShader.includes("refract")) as InstancedMesh<BufferGeometry, ShaderMaterial>;

beforeEach(() => { for (const x of vivas()) x.gente.destruir(); salas.length = 0; });

describe("todos se ven", () => {
  it("con hasta sesenta en la lista, cada persona tiene su muñeco en cualquier aparato, y sigue ahí hasta el final", () => {
    for (const n of [2, 12, 18, 40, 60]) for (const nivel of ["alta", "minima"] as const) {
      const d = datosDe(n, 1), m = montar(nivel, d);
      for (const [t, tr] of [[0, 0], [d.tTroya + 1, 0], [d.duracion, 2]] as const) {
        m.cuadro(t, tr);
        expect(seVen(m.escena), `${n} en ${nivel}, segundo ${t}`).toBe(n);
      }
      m.vista.destruir();
    }
  });

  it("con más, las que el aparato aguanta, y siempre las doce que tiran de a una", () => {
    const cuantas = (nivel: Nivel3D): number => {
      const m = montar(nivel, datosDe(200, 2));
      m.cuadro(0);
      const n = seVen(m.escena);
      m.vista.destruir();
      return n;
    };
    expect([cuantas("alta"), cuantas("media")]).toEqual([200, 200]);
    expect([cuantas("baja"), cuantas("minima")]).toEqual([108, 60]);
  });
});

describe("el hoyo", () => {
  it("con más de doce es ancho mientras tiran los grupos, y se achica a la vista antes de tirar de a uno", () => {
    const d = datosDe(30, 1), m = montar("media", d);
    const ancho = (): number => {
      const cuenco = mallas(m.escena).find((x) => x.geometry.getAttribute("position").count === 19 * 56) as Mesh<BufferGeometry>, p = cuenco.geometry.getAttribute("position");
      let borde = 0, arriba = -9;
      for (let i = 0; i < p.count; i++) if (p.getY(i) > arriba) [arriba, borde] = [p.getY(i), Math.hypot(p.getX(i), p.getZ(i))];
      return borde;
    };
    m.cuadro(1);
    const antes = ancho();
    m.cuadro(d.tTroya + 0.2);
    expect(ancho()).toBeLessThan(antes * 0.8);
    m.vista.destruir();
  });
});

describe("lo que se mueve en cada cuadro", () => {
  it("con doscientas personas ningún cuadro mueve a todos los que miran, y lo que no se movió no vuelve a subir a la placa", () => {
    for (const [nivel, tope] of [["media", 12], ["baja", 6]] as const) {
      const d = datosDe(200, 1), m = montar(nivel, d);
      // Ya tiraron los grupos: los demás miran sentados.
      const desde = d.tTroya + 1;
      m.cuadro(desde);
      const gradas = vivas().filter((x) => x.gente.cuantos !== 12);
      let peor = 0, todas = 0;
      for (let f = 1; f <= 60; f++) {
        const antes = gradas.map((x) => x.subidas);
        m.cuadro(desde + f / 60);
        const van = gradas.filter((x, i) => x.subidas > (antes[i] as number)).length;
        peor = Math.max(peor, van);
        todas += van;
      }
      expect(peor, nivel).toBe(1);
      expect(todas / gradas.length, nivel).toBeLessThan(tope);
      m.vista.destruir();
    }
  });
});

describe("la bolilla de quien gana", () => {
  it("sube al puño por el costado: nunca le pasa por delante de los ojos", () => {
    const lugar = new Matrix4(), punto = new Vector3();
    for (const [w, h, top, bottom, k] of [[1366, 768, 60, 655, 1.07], [390, 844, 100, 731, 0.93]] as const) for (const premios of [1, 3]) for (const s of [3, 5]) {
      const d = datosDe(18, premios, s), m = montar("media", d), p = { w, h, k, top, bottom }, parada = w < h, mira = crearMira(d, p), en = golpesDePremios(premios, d.n).en;
      const g = armarGente(d, clavesDeLaRonda(Array.from({ length: d.n }, (_, i) => `Persona ${i + 1}`), d.n), parada, { cerca: "lejos", lejos: "muylejos" });
      m.tamano(w, h);
      let miradas = 0;
      for (let tr = 0; tr < 2.6; tr += 1 / 30) {
        const hora = { t: d.duracion, tr }, toma = mira(hora), medio = h / 2 / Math.tan(toma.fov / 2);
        m.cuadro(hora.t, tr);
        g.cuadro(hora, toma.pos);
        d.ganadores.forEach((quien, cual) => {
          const pasa = tr - (en[cual] as number);
          if (pasa <= 0 || pasa > 0.8) return;
          canicas(m.escena).getMatrixAt(quien, lugar);
          punto.setFromMatrixPosition(lugar);
          const canica = enPantalla(toma, p, [punto.x, punto.y, punto.z]), r = (new Vector3().setFromMatrixColumn(lugar, 0).length() * medio) / canica.fondo;
          punto.setFromMatrixPosition(g.mano(quien, "cabeza", lugar));
          const cara = enPantalla(toma, p, [punto.x, punto.y, punto.z]), mitad = (0.18 * g.donde(quien, hora).alto * medio) / cara.fondo;
          const lejos = Math.hypot(Math.max(0, Math.abs(canica.x - cara.x) - mitad), Math.max(0, Math.abs(canica.y - cara.y) - 0.35 * mitad));
          expect(r - lejos, `${w}x${h}, ${premios} premios, ronda ${s}, el ${cual + 1} a los ${pasa.toFixed(2)}`).toBeLessThan(0.15 * r);
          miradas++;
        });
      }
      expect(miradas).toBeGreaterThan(20 * premios);
      g.destruir();
      m.vista.destruir();
    }
  });
});

/** Lo que hay pintado en la tierra en este cuadro: qué es cada cosa y dónde va. */
const enLaTierra = (escena: Scene): { que: number; seVe: number; x: number; z: number }[] => {
  const malla = mallas(escena).find((x) => x instanceof InstancedMesh && x.geometry.getAttribute("forma")) as InstancedMesh, f = malla.geometry.getAttribute("forma"), m = new Matrix4(), p = new Vector3();
  return Array.from({ length: malla.count }, (_, i) => {
    malla.getMatrixAt(i, m);
    p.setFromMatrixPosition(m);
    return { que: f.getX(i), seVe: f.getY(i), x: p.x, z: p.z };
  });
};

describe("el final", () => {
  it("quien perdió el último tiro queda a oscuras al lado del hoyo: la luz es de quien gana", () => {
    for (const s of [3, 5, 6]) {
      const d = datosDe(12, 1, s), m = montar("media", d), luces = (t: number): number => {
        m.cuadro(t);
        return enLaTierra(m.escena).filter((x) => x.que === 1 && x.seVe > 0.3 && Math.hypot(x.x, x.z) < 0.75).length;
      };
      expect(luces(d.final.tCae - 0.1), `ronda ${s}`).toBe(2);
      expect(luces(d.final.tCae + 0.35 * d.E), `ronda ${s}`).toBe(1);
      m.vista.destruir();
    }
  });

  it("con varios premios, cada bolilla que gana cae en su lugar del hoyo: ninguna atraviesa a otra", () => {
    const lugar = new Matrix4(), a = new Vector3(), escala = new Vector3();
    for (const premios of [2, 3, 5, 8, 11]) for (const s of [2, 5]) {
      const d = datosDe(12, premios, s), m = montar("media", d), en = golpesDePremios(premios, d.n).en;
      let peor = { cuanto: 0, tr: 0 };
      for (let tr = 0; tr < Math.max(...en) + 0.3; tr += 1 / 60) {
        m.cuadro(d.duracion + tr, tr);
        // Las que todavía están en la tierra: las del borde y las que caen con su golpe, hasta que suben a la mano.
        const hay = d.final.quienes.filter((i) => { const pasa = tr - (en[d.ganadores.indexOf(i)] ?? Infinity); return pasa <= 0.16; }).map((i) => {
          canicas(m.escena).getMatrixAt(i, lugar);
          return { p: a.setFromMatrixPosition(lugar).clone(), r: escala.setFromMatrixColumn(lugar, 0).length() };
        });
        hay.forEach((x, i) => hay.slice(i + 1).forEach((y) => { const cuanto = 1 - x.p.distanceTo(y.p) / (x.r + y.r); if (cuanto > peor.cuanto) peor = { cuanto, tr }; }));
      }
      // Caían todas al mismo punto. Con once bajan nueve juntas a un hoyo donde entran justas: ahí se rozan.
      expect(peor.cuanto, `${premios} premios, ronda ${s}, a los ${peor.tr.toFixed(2)}`).toBeLessThan(premios > 8 ? 0.25 : 0.16);
      m.vista.destruir();
    }
  });

  it("con el golpe, del hoyo se abre una flor con los colores de las bolillas que pinta la tierra y el pasto. Antes del golpe, nada", () => {
    for (const n of [2, 12, 30]) {
      const d = datosDe(n, 1), m = montar("media", d), petalos = (t: number, tr: number) => {
        m.cuadro(t, tr);
        return enLaTierra(m.escena).filter((x) => x.que === 4);
      };
      expect(petalos(d.duracion - 0.01, 0), `${n} personas`).toHaveLength(0);
      const abierta = petalos(d.duracion + 1, 1.5);
      expect(abierta.length, `${n} personas`).toBeGreaterThanOrEqual(12);
      expect(Math.max(...abierta.map((x) => Math.hypot(x.x, x.z))), `${n} personas`).toBeGreaterThan(1.2);
      m.vista.destruir();
    }
  });
});

describe("la bolilla que vuelve a la mano", () => {
  it("no cruza sola por el aire: se achica donde quedó y crece con su dueño", () => {
    const d = datosDe(12, 1, 3), m = montar("media", d), andar = crearAndares(d, false), lugar = new Matrix4(), p = new Vector3(), escala = new Vector3();
    let miradas = 0;
    for (const x of d.tiros.filter((y) => y.seVa >= 0)) for (let t = x.t; t < x.t + 1.4 * d.E; t += 0.03 * d.E) {
      const b = bolillaDe(d, x.seVa, t);
      if (b.donde !== "aLaMano" || !b.p) continue;
      m.cuadro(t);
      canicas(m.escena).getMatrixAt(x.seVa, lugar);
      p.setFromMatrixPosition(lugar);
      if (b.u < 0.5) expect(Math.hypot(p.x - b.p.x, p.z - b.p.y)).toBeLessThan(1e-6);
      else { const q = andar(x.seVa, t).en; expect(Math.hypot(p.x - q.x, p.z - q.z)).toBeLessThan(0.75 * q.alto); }
      expect(escala.setFromMatrixColumn(lugar, 0).length()).toBeLessThan(0.086);
      miradas++;
    }
    expect(miradas).toBeGreaterThan(40);
    m.vista.destruir();
  });
});

describe("la fiesta en un celular parado", () => {
  it("mientras festeja quien ganó, nadie de los demás se va por el borde de la pantalla", () => {
    for (const n of [12, 24]) {
      const d = datosDe(n, 1), m = montar("media", d), W = 390, H = 844;
      m.tamano(W, H);
      m.cuadro(d.duracion + 0.1, 0.1);
      const f = (m.vista as typeof m.vista & ConFiesta).fiesta!({ ganadores: d.ganadores, retrato: true })!, u = f.lugar.alto / ALTO_DE_ALGUIEN;
      m.cuadro(d.duracion + 2, 2);
      /** Quiénes tienen la cara entera adentro a esa hora, con la cámara de la fiesta. */
      const seVen = (tau: number): number[] => {
        const toma = tomaDe(tau, { W, H, libre: { x: 0, y: 8, w: W, h: H * 0.52 } }, { alto: 102, ancho: 79 }, { elevacion: f.elevacion ?? DE_FIESTA.elevacion, vuelta: f.vuelta ?? DE_FIESTA.vuelta }), cam = new PerspectiveCamera(MathUtils.radToDeg(toma.fov), W / H, 1, 9999);
        cam.position.set(toma.pos.x, toma.pos.y, toma.pos.z);
        cam.lookAt(toma.mira.x, toma.mira.y, toma.mira.z);
        cam.updateMatrixWorld();
        return Array.from({ length: n }, (_, i) => i).filter((i) => {
          const q = d.ganadores.includes(i) ? null : f.gente!.donde(i), v = q && new Vector3((q.x - f.lugar.x) / u, (q.y - f.lugar.y + 0.7 * q.alto) / u, (q.z - f.lugar.z) / u).project(cam);
          return !!v && Math.abs(v.x) < 1;
        });
      }, alLlegar = seVen(1.5);
      expect(alLlegar.length, `${n} al llegar`).toBeGreaterThan(0.8 * (n - 1));
      for (const tau of [3, 5, 7, 9]) expect(alLlegar.filter((i) => !seVen(tau).includes(i)), `${n} personas, a los ${tau} s`).toEqual([]);
    }
  });
});

describe("la fiesta", () => {
  const abrir = (m: ReturnType<typeof montar>, d: Datos): MundoDeFiesta => {
    m.cuadro(d.duracion, 2);
    return (m.vista as typeof m.vista & ConFiesta).fiesta!({ ganadores: d.ganadores, retrato: false })!;
  };

  it("quien se fue a la tarima no deja su sombra en la tierra, y quien sigue ahí conserva la suya", () => {
    const d = datosDe(12, 3), m = montar("media", d), F = abrir(m, d);
    const ovalos = (): number => {
      const enTierra = mallas(m.escena).find((x) => x instanceof InstancedMesh && x.geometry.getAttribute("forma")) as InstancedMesh, f = enTierra.geometry.getAttribute("forma");
      return Array.from({ length: enTierra.count }, (_, i) => f.getX(i)).filter((que) => que === 2).length;
    };
    expect(ovalos()).toBe(12);
    F.gente!.sacar(d.ganadores[0]!);
    m.cuadro(d.duracion, 2);
    expect(ovalos()).toBe(11);
    for (let i = 0; i < 12; i++) F.gente!.sacar(i);
    m.cuadro(d.duracion, 2);
    expect(ovalos()).toBe(0);
    m.vista.destruir();
  });

  it("cada quien lleva su bolilla aunque haya ganado en otro premio, y quien ya no está en la lista, una por puesto", () => {
    const d = datosDe(12, 1), m = montar("media", d), F = abrir(m, d), ultima = d.ganadores[0]!, antes = (ultima + 1) % d.n;
    const color = (k: number, persona: number): number => {
      const a = (F.obsequio!(k, persona)!.cosa as InstancedMesh).geometry.getAttribute("cuerpo");
      return new Color(a.getX(0), a.getY(0), a.getZ(0)).getHex();
    }, suyo = (persona: number): number => coloresCanica(vidrioDePersona(d, persona)).base;
    expect([color(0, ultima), color(0, antes), color(1, ultima)]).toEqual([suyo(ultima), suyo(antes), suyo(ultima)]);
    expect(suyo(antes)).not.toBe(suyo(ultima));
    expect([0, 1, 2].map((k) => color(k, -1))).toEqual([0, 1, 2].map((k) => coloresCanica(k).base));
    m.vista.destruir();
  });
});

describe("otra pantalla u otra calidad", () => {
  it("con otro tamaño no se vuelve a armar nada, y al girar el celular tampoco: la misma gente se acomoda en el lugar", () => {
    const m = montar("media", datosDe(18, 1));
    m.cuadro(1);
    const antes = salas.length, moldes = moldesGuardados(), [hacia] = [canicas(m.escena)];
    m.tamano(1300, 700);
    m.cuadro(1.1);
    expect([salas.length, canicas(m.escena)]).toEqual([antes, hacia]);
    const donde = (de: typeof salas): number[] => de.flatMap(({ gente }) => Array.from({ length: gente.cuantos }, (_, i) => new Vector3().setFromMatrixPosition(gente.agarre(i, "cabeza", new Matrix4())).z)), ancha = donde(salas);
    m.tamano(390, 844);
    m.cuadro(1.2);
    expect([salas.length, vivas().length, canicas(m.escena), moldesGuardados()]).toEqual([antes, antes, hacia, moldes]);
    const parada = donde(salas);
    expect(parada).not.toEqual(ancha);
    // Y queda igual que si se hubiera abierto así desde el principio.
    const otra = montar("media", datosDe(18, 1));
    otra.tamano(390, 844);
    otra.cuadro(1.2);
    donde(salas.slice(antes)).forEach((z, i) => expect(z).toBeCloseTo(parada[i] as number, 6));
    otra.vista.destruir();
    m.tamano(1300, 700);
    m.cuadro(1.2);
    donde(salas.slice(0, antes)).forEach((z, i) => expect(z).toBeCloseTo(ancha[i] as number, 1));
    m.vista.destruir();
  });

  it("al girar, el cielo, el pasto y el banco se acomodan a la pantalla nueva, y quien ya tiró sigue en el pasto", () => {
    const d = datosDe(8, 1), m = montar("media", d), cielo = () => mallas(m.escena).find((x) => x.material instanceof ShaderMaterial && x.material.uniforms.uMide) as Mesh<BufferGeometry, ShaderMaterial>;
    const pasto = () => mallas(m.escena).filter((x) => x instanceof InstancedMesh && x.count === 760).map((x) => [...(x as InstancedMesh).instanceMatrix.array.slice(0, 64)])[0];
    const t = d.final.t - 0.2;
    m.cuadro(t);
    const ancha = [cielo().material.uniforms.uMide?.value, pasto()];
    m.tamano(390, 844);
    m.cuadro(t);
    expect([cielo().material.uniforms.uMide?.value, pasto()]).not.toEqual(ancha);
    expect(d.finalistas.filter((i) => estanciaDe(d, i, t).ahora.donde === "pasto")).toHaveLength(6);
    m.tamano(1366, 768);
    m.cuadro(t);
    expect([cielo().material.uniforms.uMide?.value, pasto()]).toEqual(ancha);
    m.vista.destruir();
  });

  it("si el aparato baja de nivel en el medio, se simplifica lo que hay sin armarlo otra vez y sin sacar a nadie", () => {
    const m = montar("alta", datosDe(60, 1));
    m.cuadro(1);
    const antes = salas.length, ronda = vivas().find((x) => x.gente.cuantos === 12)?.gente as Gente, puntos = () => ronda.malla.geometry.drawRange.count, c = canicas(m.escena), caras = () => c.geometry.index?.count ?? 0;
    const [gente, vidrio, programa] = [puntos(), caras(), c.material];
    expect(c.material.uniforms.uFina?.value).toBe(1);
    m.baja("baja");
    m.cuadro(1.1);
    expect(salas).toHaveLength(antes);
    expect(seVen(m.escena)).toBe(60);
    expect(puntos()).toBeLessThan(gente / 2);
    expect(caras()).toBeLessThan(vidrio / 2);
    expect(c.material).toBe(programa);
    expect(c.material.uniforms.uFina?.value).toBe(0);
    m.vista.destruir();
  });

  it("si las sombras pasan a óvalos en el medio, entra la de cada uno", () => {
    const d = datosDe(12, 1), m = montar("alta", d), enTierra = () => mallas(m.escena).find((x) => x instanceof InstancedMesh && x.geometry.getAttribute("forma")) as InstancedMesh, t = (d.tiros.at(-1)?.t ?? 0) - 0.5;
    const ovalos = (): number => { const f = enTierra().geometry.getAttribute("forma"); let n = 0; for (let i = 0; i < enTierra().count; i++) if (f.getX(i) === 2) n++; return n; };
    m.cuadro(t);
    expect(ovalos()).toBe(0);
    for (const nivel of ["media", "baja", "minima"] as const) {
      m.baja(nivel);
      m.cuadro(t);
      expect(ovalos(), nivel).toBe(12);
    }
    m.vista.destruir();
  });

  it("lo que se reemplaza se suelta entero: las bolillas, su forma y sus programas", () => {
    const m = montar("media", datosDe(12, 1)), sueltos: string[] = [];
    m.cuadro(1);
    const c = canicas(m.escena);
    c.geometry.addEventListener("dispose", () => sueltos.push("forma"));
    c.material.addEventListener("dispose", () => sueltos.push("programa"));
    m.otro(datosDe(12, 1, 6));
    m.cuadro(1.1);
    expect(sueltos.sort()).toEqual(["forma", "programa"]);
    expect(canicas(m.escena)).not.toBe(c);
    m.vista.destruir();
  });
});
