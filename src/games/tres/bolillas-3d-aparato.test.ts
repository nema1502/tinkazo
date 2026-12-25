import { Color, InstancedMesh, MathUtils, Matrix4, Mesh, PerspectiveCamera, Quaternion, Scene, ShaderMaterial, Vector3, type BufferGeometry, type Material, type Object3D } from "three";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { writeStory } from "../drama";
import { azarDe, sembrar } from "../pixi/kit/azar";
import type { Contexto } from "../pixi/kit/tipos";
import { coloresCanica, vidrioDePersona } from "../pixi/bolillas-arte";
import { planBolillas, type Datos } from "../pixi/bolillas-plan";
import { golpesDePremios } from "../pixi/kit/golpes";
import { crearMira, enPantalla } from "./bolillas-3d-mira";
import { armarCoreografia } from "./bolillas-3d-vuelos";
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
const { armarGente, clavesDelSalar } = await import("./bolillas-3d-gente");
const { moldesGuardados } = await import("./gente/gente");
const { Basura } = await import("./motor");
type Entrada = import("./bolillas-3d").EntradaBolillas;

function datosDe(n: number, premios: number, s = 5): Datos {
  const rng = sembrar(s), ronda = String(s).padStart(8, "0").repeat(8);
  const ctx: Contexto = {
    nombres: Array.from({ length: n }, (_, i) => `Persona ${i + 1}`), ganadores: Array.from({ length: premios }, (_, i) => (s + i) % n), ronda, rng, idioma: "es",
    txt: (clave) => clave, azar: (e) => azarDe(ronda, e), historia: (actores, ganador) => writeStory(rng, actores, ganador),
  };
  return planBolillas(ctx).datos;
}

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
/** Las canicas: la malla de copias con el remolino. */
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

  it("con más, las que el aparato aguanta, y siempre las doce que juegan en el círculo", () => {
    const cuantas = (nivel: Nivel3D): number => {
      const m = montar(nivel, datosDe(200, 2));
      m.cuadro(0);
      const n = seVen(m.escena);
      m.vista.destruir();
      return n;
    };
    expect([cuantas("alta"), cuantas("media")]).toEqual([200, 200]);
    expect([cuantas("baja"), cuantas("minima")]).toEqual([108, 60]);
    // El bloque de quien no se dibuja tampoco está: ni entero ni como una lámina.
    const m = montar("minima", datosDe(200, 2)), lugar = new Matrix4(), mide = new Vector3();
    m.cuadro(0);
    const bloques = mallas(m.escena).find((x) => x instanceof InstancedMesh && x.geometry.type === "BoxGeometry") as InstancedMesh;
    let enteros = 0, vacios = 0;
    for (let i = 0; i < bloques.count; i++) {
      bloques.getMatrixAt(i, lugar);
      mide.set(...([0, 4, 8] as const).map((k) => Math.hypot(lugar.elements[k] as number, lugar.elements[k + 1] as number, lugar.elements[k + 2] as number)) as [number, number, number]);
      if (Math.min(mide.x, mide.y, mide.z) > 0.01) enteros++;
      else if (mide.length() < 1e-6) vacios++;
    }
    // Los doce de la ronda salen de la sal cuando bajan a jugar.
    expect([enteros, enteros + vacios]).toEqual([48 + 12, 212]);
    m.vista.destruir();
  });
});

describe("lo que se mueve en cada cuadro", () => {
  it("con doscientas personas ningún cuadro mueve a todas las gradas, y lo que no se movió no vuelve a subir a la placa", () => {
    for (const [nivel, tope] of [["media", 12], ["baja", 6]] as const) {
      const d = datosDe(200, 1), m = montar(nivel, d);
      m.cuadro(1);
      const gradas = vivas().filter((x) => x.gente.cuantos !== 12);
      let peor = 0, todas = 0;
      for (let f = 1; f <= 60; f++) {
        const antes = gradas.map((x) => x.subidas);
        m.cuadro(1 + f / 60);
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

describe("el golpe", () => {
  it("quienes miran se corren en cada cuadro, y cada quien con su bloque de sal", () => {
    const d = datosDe(40, 1), m = montar("media", d), lugar = new Matrix4();
    const bloques = (): number[] => {
      const son = mallas(m.escena).find((x) => x instanceof InstancedMesh && x.geometry.type === "BoxGeometry") as InstancedMesh, out: number[] = [];
      for (let i = 12; i < son.count; i++) {
        son.getMatrixAt(i, lugar);
        // El de quien bajó a jugar está hundido.
        if (Math.hypot(...([4, 5, 6] as const).map((k) => lugar.elements[k] as number)) > 0.01) out.push(lugar.elements[12] as number);
      }
      return out;
    };
    const pies = (): number[] => vivas().filter((x) => x.gente.cuantos !== 12).flatMap(({ gente }) => Array.from({ length: gente.cuantos }, (_, i) => gente.agarre(i, "cabeza", new Matrix4()).elements[12] as number));
    m.cuadro(d.duracion, 0.01);
    const antes = bloques();
    let previa = pies();
    expect(antes).toHaveLength(28);
    for (let tr = 0.1; tr < 0.5; tr += 1 / 60) {
      m.cuadro(d.duracion + tr, tr);
      const ahora = pies();
      expect(ahora, `a los ${tr.toFixed(2)}`).not.toEqual(previa);
      previa = ahora;
    }
    m.cuadro(d.duracion + 2, 2);
    const despues = bloques(), gente = pies();
    expect(Math.max(...despues.map((x, i) => Math.abs(x - (antes[i] as number))))).toBeGreaterThan(0.3);
    despues.forEach((x, i) => expect(Math.abs(x - (gente[i] as number)), `el bloque ${i}`).toBeLessThan(0.12));
    m.vista.destruir();
  });
});

describe("la canica de quien gana", () => {
  it("sube al puño por el costado: nunca le pasa por delante de los ojos", () => {
    const lugar = new Matrix4(), punto = new Vector3();
    for (const [w, h, top, bottom, k] of [[1366, 768, 60, 655, 1.07], [390, 844, 100, 731, 0.93]] as const) for (const premios of [1, 3]) for (const s of [3, 5]) {
      const d = datosDe(18, premios, s), m = montar("media", d), p = { w, h, k, top, bottom }, parada = w < h, mira = crearMira(d, p), en = golpesDePremios(premios, d.n).en;
      const g = armarGente(d, armarCoreografia(d, parada), clavesDelSalar(Array.from({ length: d.n }, (_, i) => `Persona ${i + 1}`), d.n), parada, { ronda: "lejos", gradas: "muylejos" });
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

describe("el golpe de varios, con más de sesenta", () => {
  it("las gradas bajan de a poco, cada quien pegado a su bloque de sal en todos los cuadros", () => {
    const d = datosDe(200, 3), m = montar("media", d), lugar = new Matrix4(), mide = new Vector3(), pone = new Vector3(), gira = new Quaternion();
    /** Lo alto del bloque y de la cabeza de cada quien que mira, en el orden de la lista. */
    const altos = (): { bloque: number; cabeza: number }[] => {
      const son = mallas(m.escena).find((x) => x instanceof InstancedMesh && x.geometry.type === "BoxGeometry") as InstancedMesh, bloques: number[] = [];
      for (let i = 12; i < son.count; i++) {
        son.getMatrixAt(i, lugar);
        lugar.decompose(pone, gira, mide);
        if (mide.y > 0.01) bloques.push(mide.y);
      }
      const cabezas = vivas().filter((x) => x.gente.cuantos !== 12).flatMap(({ gente }) => Array.from({ length: gente.cuantos }, (_, i) => gente.agarre(i, "cabeza", new Matrix4()).elements[13] as number));
      expect(cabezas).toHaveLength(188);
      expect(bloques).toHaveLength(188);
      return bloques.map((bloque, i) => ({ bloque, cabeza: cabezas[i] as number }));
    };
    m.cuadro(d.duracion, 0.01);
    const antes = altos(), sobre = antes.map((x) => x.cabeza - x.bloque);
    let previa = antes;
    for (let tr = 0.1; tr < 0.5; tr += 1 / 60) {
      m.cuadro(d.duracion + tr, tr);
      const ahora = altos();
      ahora.forEach((x, i) => {
        expect(x.bloque, `el bloque ${i} a los ${tr.toFixed(2)}`).toBeLessThanOrEqual((previa[i] as typeof x).bloque + 1e-6);
        // La cabeza se mueve un poco con la postura: nunca tanto como para despegarse del bloque.
        expect(Math.abs(x.cabeza - x.bloque - (sobre[i] as number)), `la persona ${i} a los ${tr.toFixed(2)}`).toBeLessThan(0.08);
      });
      previa = ahora;
    }
    expect(Math.max(...antes.map((x, i) => x.bloque - (previa[i] as typeof x).bloque))).toBeGreaterThan(0.3);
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

  it("quien se fue a la tarima o a las gradas no deja su sombra en la sal, y quien sigue ahí conserva la suya", () => {
    const d = datosDe(12, 3), m = montar("media", d), F = abrir(m, d);
    const ovalos = (): number => {
      const enSal = mallas(m.escena).find((x) => x instanceof InstancedMesh && x.geometry.getAttribute("forma")) as InstancedMesh, f = enSal.geometry.getAttribute("forma");
      return Array.from({ length: enSal.count }, (_, i) => f.getX(i)).filter((que) => que === 2).length;
    };
    const c = armarCoreografia(d, false), enElPiso = c.enLaRonda.filter((_, i) => c.enRondaAbierta(i, 2).y < 0.1);
    expect(enElPiso.length).toBeGreaterThan(1);
    expect(ovalos()).toBe(enElPiso.length);
    F.gente!.sacar(enElPiso[0]!);
    m.cuadro(d.duracion, 2);
    expect(ovalos()).toBe(enElPiso.length - 1);
    for (const persona of c.enLaRonda) F.gente!.sacar(persona);
    m.cuadro(d.duracion, 2);
    expect(ovalos()).toBe(0);
    m.vista.destruir();
  });

  it("cada quien lleva su canica aunque haya ganado en otro premio, y quien ya no está en la lista, una por puesto", () => {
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

  it("al girar, el Tunupa y la isla se acomodan a la pantalla nueva", () => {
    const m = montar("media", datosDe(8, 1)), cielo = () => mallas(m.escena).find((x) => x.material instanceof ShaderMaterial && x.material.uniforms.uJunta) as Mesh<BufferGeometry, ShaderMaterial>;
    const isla = () => mallas(m.escena).find((x) => x.scale.x === 17) as Mesh;
    m.cuadro(1);
    const ancha = [cielo().material.uniforms.uJunta?.value, isla().position.x];
    m.tamano(390, 844);
    m.cuadro(1.1);
    expect(cielo().material.uniforms.uJunta?.value).toBe(2);
    expect(Math.abs(isla().position.x)).toBeLessThan(Math.abs(ancha[1] as number) * 0.6);
    m.tamano(844, 390);
    m.cuadro(1.2);
    expect([cielo().material.uniforms.uJunta?.value, isla().position.x]).toEqual(ancha);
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
    const d = datosDe(12, 1), m = montar("alta", d), enSal = () => mallas(m.escena).find((x) => x instanceof InstancedMesh && x.geometry.getAttribute("forma")) as InstancedMesh, t = (d.tiros.at(-1)?.t ?? 0) - 0.5;
    const ovalos = (): number => { const f = enSal().geometry.getAttribute("forma"); let n = 0; for (let i = 0; i < enSal().count; i++) if (f.getX(i) === 2) n++; return n; };
    m.cuadro(t);
    expect(ovalos()).toBe(0);
    for (const nivel of ["media", "baja", "minima"] as const) {
      m.baja(nivel);
      m.cuadro(t);
      expect(ovalos(), nivel).toBe(12);
    }
    m.vista.destruir();
  });

  it("lo que se reemplaza se suelta entero: las canicas, su forma y sus programas", () => {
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
