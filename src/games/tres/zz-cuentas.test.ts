import { InstancedMesh, Matrix4, Mesh, PerspectiveCamera, Scene, Vector3, type Object3D, type ShaderMaterial } from "three";
import { describe, expect, it, vi } from "vitest";
import { writeStory } from "../drama";
import { escucharAlJuego } from "../para-el-video";
import { llenarEntrada } from "../pixi/guajojo-entrada";
import { cabezaDelNombre, pasaPor, puntaDe, ubicarFichas } from "../pixi/guajojo-fichas";
import { alivioEn, clavadaEn, quienesSalen } from "../pixi/guajojo-salida";
import { POCOS_PREMIOS, cajaDeCabezaDelAve, cajaDeCara, cajaDeOjosDelAve, nombresDelAmanecer, tapaAQuienSale, type Recuadro } from "../pixi/guajojo-nombres";
import { T_AMANECER, enPieEn, filaDeMarcas, planGuajojo, xDe, type Datos } from "../pixi/guajojo-plan";
import { MARCADOR, MARCAS_MAX, medidasMarcador, reservaDeMarcas } from "../pixi/kit/marcador";
import { altoCartelDe, centroCartel } from "../pixi/stage-cartel";
import { azarDe, sembrar } from "../pixi/kit/azar";
import { fabricaGuajojo } from "./guajojo-3d";
import { ALTO_AVE, DE_PIE, HUNDIDO, ID_AVE, K, entradaVacia, tamanoDelAve, vueloDe, type EntradaGuajojo } from "./guajojo-3d-mapa";
import { aplicarPose, type Pose3D } from "./camara";
import type { ConFiesta } from "./fiesta";
import { crearFiesta } from "./fiesta/escena";
import { podiosDe } from "./fiesta/pasos";
import { Basura, type Motor3D } from "./motor";

/** Cuántas cabezas se midieron, para que las manos no las atraviesen. */
const medidas = vi.hoisted(() => ({ cabezas: 0 }));
vi.mock("./gente/esquiva", async (original) => {
  const real = await original<typeof import("./gente/esquiva")>();
  return { ...real, medirCabeza: (...a: Parameters<typeof real.medirCabeza>) => (medidas.cabezas++, real.medirCabeza(...a)) };
});

/**
 * El Guajojó en 3D con su escena de verdad, sin placa de video: qué pasa cuando la pantalla cambia de forma o la calidad baja en el
 * medio de la noche.
 */
const RONDA = "6e049991d7e23bdc566d3adfff08cd81798c644bc54dd5daa18eb0a8938b2829";

function datosDe(n: number, ganadores: number[], semilla: number): Datos {
  const rng = sembrar(semilla), ronda = RONDA.replace(/^.{8}/, semilla.toString(16).padStart(8, "0"));
  return planGuajojo({
    nombres: Array.from({ length: n }, (_, i) => `Persona ${i + 1}`), ganadores, ronda, rng, idioma: "es", txt: (clave) => clave,
    azar: (etiqueta) => azarDe(ronda, etiqueta), historia: (actores, ganador) => writeStory(rng, actores, ganador),
  }).datos;
}

/** Un motor sin WebGL: la escena y la cámara de three.js de verdad, sin renderizar. `nivel` se cambia como lo hace el que cuida la fluidez. */
function sala(d: Datos) {
  const ajustes = { nivel: "alta", pixelRatio: 1, sombras: "mapa", particulas: 1, antialias: true }, escena = new Scene(), camara = new PerspectiveCamera(), puestos: { persona: number; x: number; z: number }[] = [];
  const motor = {
    escena, camara, ajustes, puestos, basura: new Basura(), tema: "oscuro", auditoria: { puestos },
    renderer: { info: { render: { calls: 0, triangles: 0 } } },
    alCambiarNivel: () => undefined,
    // Sin pantalla: dónde quedó la cabeza en el mundo, y a qué altura los pies.
    pantalla: ([x, y, z]: number[], [, pie]: number[]) => ({ x, y, z, pie, alto: 0 }),
    cuadro(e: EntradaGuajojo, _perfil: unknown, dibujar: (mapa: never, pose: Pose3D) => void) {
      const pose: Pose3D = { pos: [0, 0, 10], mira: [0, 0, 0], fov: 0.6, giro: 0 };
      dibujar({} as never, pose);
      aplicarPose(camara, pose, e.w / Math.max(1, e.h));
    },
  };
  const vista = fabricaGuajojo(motor as unknown as Motor3D, { tema: "oscuro", auditar: false }), e = entradaVacia(d.n, Array.from({ length: d.n }, () => 0xffffff), Array.from({ length: d.n }, (_, i) => `Persona ${i + 1}`), d.ciclos.length);
  /** Lo que hay a la vista con ese nombre. */
  const hay = (...nombres: string[]): Mesh[] => {
    const r: Mesh[] = [];
    escena.traverseVisible((o) => { if (nombres.includes(o.name)) r.push(o as Mesh); });
    return r;
  };
  const gentes = (): Mesh[] => hay("gente");
  return {
    motor, e, vista: vista as unknown as ConFiesta,
    /** Dibuja la hora `t`, a `tau` segundos del golpe. */
    golpe(t: number, tau: number, w: number, h: number) {
      llenarEntrada(e, d, t, tau, (i) => xDe(d, i, t));
      Object.assign(e, { w, h });
      vista.frame(e);
    },
    /** Quien ganó va a la fiesta: el juego terminó, y el mundo sigue a los `tau` segundos de ese golpe. */
    festejar(tau: number, ganadores: readonly number[]): void {
      const F = (vista as unknown as ConFiesta).fiesta!({ ganadores: ganadores.map((persona) => ({ persona })) } as never)!;
      ganadores.forEach((i) => F.gente?.sacar(i));
      F.alArmarPodio?.(podiosDe(ganadores.length));
      F.pintar?.(tau);
    },
    /** Dibuja lo que dice la entrada, tal cual. */
    dibujar(): EntradaGuajojo {
      vista.frame(e);
      return e;
    },
    cabeza: (i: number) => vista.pantallaDe(i) as unknown as { x: number; y: number; z: number; pie: number },
    /** Dibuja la hora `t` en una pantalla de ese tamaño, dos cuadros, y dice dónde quedó cada quien. */
    en(t: number, w: number, h: number) {
      llenarEntrada(e, d, t, -1, (i) => xDe(d, i, t));
      Object.assign(e, { w, h });
      vista.frame(e);
      vista.frame(e);
      return puestos.map((p) => ({ ...p }));
    },
    /** Arma lo que falta, que sale de a un pedazo por cuadro: el monte lleva menos de treinta, y después va cada persona. */
    armar(t: number, w: number, h: number): void {
      for (let k = 0; k < 30 + d.n / 2 && k < 160; k++) this.en(t, w, h);
    },
    hay,
    cosa: (nombre: string): Object3D | undefined => escena.getObjectByName(nombre),
    gentes,
    /** Lo que dibuja la placa en este cuadro: triángulos y llamadas, de todo o de lo que se llame así. */
    cuenta(nombre?: string): { caras: number; llamadas: number } {
      let caras = 0, llamadas = 0;
      escena.traverseVisible((o) => {
        if (!(o instanceof Mesh) || (nombre !== undefined && o.name !== nombre)) return;
        const g = o.geometry, c = (Math.min(g.index?.count ?? g.getAttribute("position").count, g.drawRange.count) / 3) * (o instanceof InstancedMesh ? o.count : 1);
        caras += c;
        if (c) llamadas++;
      });
      return { caras, llamadas };
    },
  };
}

describe("el ave, cuando amanece", () => {
  it("vuela sobre el agua, entera: ni el cuerpo ni las alas se le hunden, tampoco en la fiesta de quien ganó", () => {
    const v = new Vector3();
    for (const [w, h] of [[1366, 768], [844, 390], [1024, 768], [390, 844], [768, 1024]] as const) {
      const d = datosDe(12, [4], 1), s = sala(d), t = d.tAmanecer0 + T_AMANECER;
      Object.assign(s.motor.ajustes, NIVELES.minima);
      /** A qué altura del agua queda lo más bajo del ave, en metros. */
      const abajo = (): number => {
        let y = Infinity;
        s.motor.escena.updateMatrixWorld(true);
        s.cosa("ave")!.traverseVisible((o) => {
          if (!(o instanceof Mesh)) return;
          const pos = o.geometry.getAttribute("position");
          for (let i = 0; i < pos.count; i++) y = Math.min(y, v.fromBufferAttribute(pos, i).applyMatrix4(o.matrixWorld).y);
        });
        return y / K;
      };
      // Ya salió de su rama.
      for (let alba = 1.1; alba < 9; alba += 0.1) {
        const tau = alba - T_AMANECER;
        s.golpe(d.tAmanecer0 + alba, tau >= 0 ? tau : -1, w, h);
        expect(abajo(), `${w}x${h}, a los ${alba.toFixed(1)}`).toBeGreaterThan(0);
      }
      s.golpe(t + 1.7, 1.7, w, h);
      for (let tau = 1.7; tau < 9; tau += 0.2) {
        s.festejar(tau, [4]);
        expect(abajo(), `${w}x${h}, a los ${tau.toFixed(1)} de la fiesta`).toBeGreaterThan(0);
      }
    }
  });
});

describe("cuando los premios salen de a uno y al final se los ve a todos", () => {
  it("la hoja y el vuelo del ave son los de cinco, aunque acá haya ganado una sola persona", () => {
    const [w, h] = [390, 844], cinco = [4, 9, 2, 7, 1], alguien = (persona: number) => ({ persona, clave: null, premio: null });
    /** La hoja y el ave a los 3 segundos: la fiesta empieza con `primero` y después, si hace falta, se juntan los cinco. */
    const queda = (primero: readonly number[], junta: boolean): number[] => {
      const d = datosDe(12, [4], 1), s = sala(d);
      Object.assign(s.motor.ajustes, NIVELES.minima);
      s.golpe(d.tAmanecer0 + T_AMANECER, 0, w, h);
      const fiesta = crearFiesta(s.motor as never, s.vista), pinta = (tau: number): void => {
        fiesta.hora(tau, { W: w, H: h, libre: { x: 0, y: 0, w, h: 0.55 * h } });
        fiesta.cuadro({ pos: [0, 10, 30], mira: [0, 2, 0], fov: 0.6, giro: 0 })?.();
      };
      fiesta.empezar(primero.map(alguien), "guajojo");
      pinta(1);
      if (junta) fiesta.reunir(cinco.map(alguien));
      pinta(3);
      const hoja = (s.cosa("hoja de la fiesta") as InstancedMesh).instanceMatrix.array, r = [...Array.from(hoja).slice(0, 16), ...s.cosa("ave")!.position.toArray()];
      fiesta.soltar();
      return r;
    };
    const juntos = queda([4], true), siempre = queda(cinco, false), sola = queda([4], false);
    juntos.forEach((x, i) => expect(x, `${i}`).toBeCloseTo(siempre[i]!, 4));
    expect(juntos[0]!).toBeGreaterThan(1.5 * sola[0]!);
  });
});

describe("cuando la pantalla cambia de forma en el medio de la noche", () => {
  it("cada quien queda en la hoja que tendría si la pantalla hubiera sido esa desde el principio", () => {
    for (const [semilla, ganadores] of [[1, [4]], [2, [4]], [3, [4, 9, 2]]] as const) {
      const d = datosDe(12, [...ganadores], semilla), ultimo = d.ciclos.at(-1)!;
      for (const t of [d.ciclos[1]!.tSil0 + 1, ultimo.tSil0 + 1, d.tAmanecer0 + 0.4]) {
        const girada = sala(d), siempre = sala(d);
        girada.en(1, 844, 390);
        siempre.en(1, 390, 844);
        expect(girada.en(t, 390, 844), `semilla ${semilla}, hora ${t.toFixed(1)}`).toEqual(siempre.en(t, 390, 844));
      }
    }
  });

  it("con un cambio chico nadie se mueve y el monte es el mismo, sin armarlo otra vez", () => {
    const d = datosDe(12, [4], 1), s = sala(d), t = d.ciclos[1]!.tSil0 + 1, antes = s.en(t, 1366, 768), monte = s.cosa("hojas");
    expect(s.en(t, 1366, 745)).toEqual(antes);
    expect(s.cosa("hojas")).toBe(monte);
    s.en(t, 900, 768);
    expect(s.cosa("hojas")).not.toBe(monte);
  });
});

describe("cuando la calidad baja en el medio de la noche", () => {
  it("la gente pasa a la figura liviana en el acto, y todos siguen en su lugar", () => {
    const d = datosDe(12, [4], 1), s = sala(d), t = d.ciclos[1]!.tSil0 + 1;
    s.en(t, 1366, 768);
    const liviana = s.cosa("gente");
    s.armar(t, 1366, 768);
    const antes = s.en(t, 1366, 768), pesaba = s.cuenta("gente").caras, medidasAlEmpezar = medidas.cabezas;
    expect(medidasAlEmpezar).toBeGreaterThan(0);
    expect(s.gentes()).toHaveLength(1);
    expect(s.gentes()[0]).not.toBe(liviana);
    Object.assign(s.motor.ajustes, { nivel: "baja", sombras: "no", particulas: 0.25 });
    expect(s.en(t, 1366, 768)).toEqual(antes);
    expect(s.cuenta("gente").caras).toBeLessThan(pesaba / 20);
    // Es la que ya estaba armada desde el principio: así ese cambio no congela el show, ni vuelve a medir a nadie.
    expect(s.gentes()).toEqual([liviana]);
    expect(medidas.cabezas).toBe(medidasAlEmpezar);
    s.motor.ajustes.nivel = "minima";
    s.en(t, 1366, 768);
    expect(s.gentes()).toEqual([liviana]);
    // No queda nadie de antes en la escena.
    expect(s.hay("gente", "velas")).toHaveLength(2);
  });
});

describe("con otra gente", () => {
  it("si cambia un nombre cambia esa gente y nada más: el monte, el agua y los lugares son los mismos", () => {
    const d = datosDe(12, [4], 1), s = sala(d), antes = s.en(9, 1366, 768), hojas = s.cosa("hojas"), gente = s.cosa("gente");
    s.e.nombres = s.e.nombres.map((n, i) => (i === 3 ? "Rosa Choque" : n));
    s.armar(9, 1366, 768);
    expect(s.en(9, 1366, 768)).toEqual(antes);
    expect(s.cosa("hojas")).toBe(hojas);
    expect(s.cosa("gente")).not.toBe(gente);
    expect(s.hay("gente", "velas")).toHaveLength(2);
    // La misma lista no arma nada.
    const nueva = s.cosa("gente");
    s.en(9.1, 1366, 768);
    expect(s.cosa("gente")).toBe(nueva);
  });

  it("en la carta de la herramienta también se arma de a un pedazo por cuadro, y al cambiar un nombre se ve a los de antes hasta que están los nuevos", () => {
    const s = sala(datosDe(12, [4], 1));
    s.e.zona = { x0: 20, y0: 12, x1: 340, y1: 165 };
    /** Cuántos cuadros lleva terminar. En cada uno hay una sola gente a la vista, y mientras falta es la de `antes`. */
    const termina = (antes: Mesh | null): number => {
      for (let k = 1; k < 200; k++) {
        s.golpe(9, -1, 360, 250);
        expect(s.gentes()).toHaveLength(1);
        if (!s.e.falta) return k;
        if (antes) expect(s.gentes()[0]).toBe(antes);
      }
      throw new Error("no termina");
    };
    // El monte lleva sus pedazos, y después va una persona por cuadro.
    expect(termina(null)).toBeGreaterThan(20);
    const deVinilo = s.gentes()[0]!, monte = s.cosa("motacú");
    expect(monte).toBeDefined();
    s.e.nombres = s.e.nombres.map((n, i) => (i === 3 ? "Rosa Choque" : n));
    expect(termina(deVinilo)).toBeGreaterThanOrEqual(12);
    expect(s.gentes()[0]).not.toBe(deVinilo);
    expect(s.cosa("motacú")).toBe(monte);
    // De los de antes no queda nada en la escena.
    let gentes = 0;
    s.motor.escena.traverse((o) => { if (o.name === "gente") gentes++; });
    expect(gentes).toBeLessThanOrEqual(2);
  });

  it("con novecientas personas en un celular la noche empieza igual", () => {
    const s = sala(datosDe(900, [4], 1)), puestos = s.en(1, 360, 800);
    expect(puestos).toHaveLength(900);
    expect(puestos.every((p) => Number.isFinite(p.x) && Number.isFinite(p.z))).toBe(true);
  });
});

describe("cuando amanece", () => {
  it("quien ganó salta al medio sin pasar por adentro de nadie, con uno y con varios premios", () => {
    for (const ganadores of [[4], [4, 9], [4, 9, 2]]) for (const [w, h] of [[1366, 768], [390, 844]] as const) for (const semilla of [1, 2, 3, 4, 5, 6]) {
      const d = datosDe(12, ganadores, semilla), s = sala(d), t = d.tAmanecer0 + T_AMANECER;
      s.en(d.tAmanecer0 - 0.05, w, h);
      // Dónde está parado cada quien. La cabeza de quien duerme queda corrida.
      const lugar = (i: number): { x: number; z: number } => { const p = s.motor.puestos[i]!; return { x: p.x * K, z: p.z * K }; }, sale = lugar(d.ganador), mide = s.cabeza(d.ganador).y - s.cabeza(d.ganador).pie;
      s.golpe(t + 1.2, 1.2, w, h);
      const llega = lugar(d.ganador);
      s.en(d.tAmanecer0 - 0.05, w, h);
      for (let va = 0; va <= 1.0001; va += 0.05) {
        // Con un solo premio salta mientras amanece. Con varios, desde el golpe.
        if (ganadores.length > 1) s.golpe(t + va * 1.1, va * 1.1, w, h);
        else s.en(d.tAmanecer0 + va * (T_AMANECER - 0.01), w, h);
        const g = { ...s.cabeza(d.ganador), ...lugar(d.ganador) };
        for (let i = 0; i < 12; i++) {
          if (i === d.ganador) continue;
          const o = { ...s.cabeza(i), ...lugar(i) }, cerca = Math.min(0.6 * mide, Math.hypot(sale.x - o.x, sale.z - o.z), Math.hypot(llega.x - o.x, llega.z - o.z)), lado = Math.hypot(g.x - o.x, g.z - o.z), arriba = (g.pie - o.pie) / (o.y - o.pie);
          // O le queda de costado, no más cerca que donde termina parado, o le pasa por arriba.
          if (lado < 0.93 * cerca && arriba < 0.85) throw new Error(`${ganadores.length} premios, ${w}x${h}, semilla ${semilla}, ${va.toFixed(2)}: pasa por adentro de ${i} (${(lado / K).toFixed(2)} m, ${arriba.toFixed(2)})`);
        }
      }
    }
  });

  it("la pluma se la suelta el ave: sale de donde ella vuela y baja sin saltos hasta las manos", () => {
    for (const [w, h] of [[1366, 768], [390, 844]] as const) {
      const d = datosDe(12, [4, 9, 2], 2), s = sala(d), m = new Matrix4(), t0 = d.tAmanecer0;
      const pluma = (): { x: number; y: number; z: number } | null => {
        const malla = s.cosa("plumas") as InstancedMesh;
        if (!malla.count) return null;
        malla.getMatrixAt(0, m);
        return { x: m.elements[12]! / K, y: m.elements[13]! / K, z: m.elements[14]! / K };
      };
      let sale: ReturnType<typeof pluma> = null, antes: ReturnType<typeof pluma> = null, hora = 0;
      for (let t = 0; t < T_AMANECER && !(hora && t > hora + 1); t += 0.02) {
        s.en(t0 + t, w, h);
        const p = pluma();
        if (!p) continue;
        if (!sale) { sale = p; hora = t; }
        // La segunda pluma ocupa el primer lugar de la lista recién cuando cae: hasta ahí es siempre la misma.
        if (antes && t < hora + 0.6) expect(Math.hypot(p.x - antes.x, p.y - antes.y, p.z - antes.z)).toBeLessThan(0.9);
        antes = p;
      }
      const v = vueloDe(hora, w / h), tam = tamanoDelAve(w / h);
      expect(sale).not.toBeNull();
      expect(Math.abs(sale!.x - v.x * tam), `${w}x${h}: de costado`).toBeLessThan(0.9);
      expect(Math.abs(sale!.y - (0.45 * ALTO_AVE - HUNDIDO + v.y) * tam), `${w}x${h}: de alto`).toBeLessThan(0.9);
    }
  });
});

/** Los cuatro niveles, como los pone el que cuida la fluidez. */
const NIVELES = {
  alta: { nivel: "alta", sombras: "mapa", particulas: 1 }, media: { nivel: "media", sombras: "ovalo", particulas: 0.5 },
  baja: { nivel: "baja", sombras: "no", particulas: 0.25 }, minima: { nivel: "minima", sombras: "no", particulas: 0.1 },
} as const;

describe("lo que cuesta", () => {
  /**
   * El tope de caras de un cuadro, en miles, por cantidad de gente. Con baja y mínima se dibuja en teléfonos y proyectores viejos: ahí no
   * puede costar bastante más que la noche que había antes de este arte (14, 40, 40, 170 y 340 mil).
   */
  const TOPE = { 12: { alta: 290, media: 140, baja: 21, minima: 19 }, 60: { alta: 290, media: 170, baja: 31, minima: 29 }, 200: { alta: 190, media: 160, baja: 48, minima: 46 }, 1000: { alta: 290, media: 260, baja: 150, minima: 145 }, 2000: { alta: 430, media: 400, baja: 280, minima: 270 } } as const;
  for (const n of [12, 60, 200, 1000, 2000] as const) it(`con ${n} personas, cada calidad tiene su tope`, () => {
    for (const nivel of ["media", "baja", "minima", "alta"] as const) {
      const d = datosDe(n, [4], 3), s = sala(d);
      Object.assign(s.motor.ajustes, NIVELES[nivel]);
      s.armar(d.ciclos[1]!.t0 + 1.2, 390, 844);
      const { caras, llamadas } = s.cuenta();
      expect(caras / 1000, `${nivel}: miles de caras`).toBeLessThan(TOPE[n][nivel]);
      expect(caras, nivel).toBeGreaterThan(9000);
      expect(llamadas, `${nivel}: llamadas`).toBeLessThan(NIVELES[nivel].sombras === "no" ? 38 : 44);
    }
  });

  it("nadie deja de verse por simplificar: con cualquier calidad están todos, cada uno con su figura", () => {
    for (const n of [12, 200, 1000]) for (const nivel of ["alta", "minima"] as const) {
      const s = sala(datosDe(n, [4], 3)), m = new Matrix4();
      Object.assign(s.motor.ajustes, NIVELES[nivel]);
      s.en(3, 390, 844);
      const g = s.gentes()[0] as InstancedMesh, lugares = new Set<string>();
      expect(g.count).toBe(n);
      for (let i = 0; i < n; i++) {
        g.getMatrixAt(i, m);
        expect(Math.abs(m.determinant())).toBeGreaterThan(0);
        lugares.add(`${m.elements[12]!.toFixed(2)} ${m.elements[14]!.toFixed(2)}`);
      }
      expect(lugares.size).toBe(n);
    }
  });

  it("el primer cuadro sale enseguida: el monte y los muñecos se arman de a un pedazo, y todos los muñecos cambian juntos", () => {
    const d = datosDe(12, [4], 1), s = sala(d);
    s.en(0.5, 390, 844);
    // Ya están el cielo, el agua, el ave y todos con su figura liviana. Falta casi todo el monte.
    for (const hay of ["cielo", "agua", "hojas", "gente", "velas"]) expect(s.cosa(hay), hay).toBeDefined();
    expect(s.cuenta().caras).toBeLessThan(40_000);
    expect(s.cuenta("gente").caras).toBeLessThan(5000);
    let cambios = 0, cual = s.gentes()[0], monte = s.cosa("motacú") ? 1 : 0;
    const cuadros = 60;
    for (let k = 0; k < cuadros; k++) {
      s.en(0.6, 390, 844);
      expect(s.gentes()).toHaveLength(1);
      if (s.gentes()[0] !== cual) {
        cual = s.gentes()[0];
        cambios++;
        // Los muñecos van después del monte, y para cuando están pasaron más cuadros que personas.
        expect(s.cosa("motacú")).toBeDefined();
        expect(2 * k).toBeGreaterThan(12);
      }
      monte += s.cosa("motacú") ? 1 : 0;
    }
    expect(cambios).toBe(1);
    expect(monte).toBeGreaterThan(20);
    expect(monte).toBeLessThan(cuadros);
  });

  it("con el cartel de las reglas adelante el juego espera en la hora cero: cuando está todo armado el curichi se ilumina, y al empezar no se vuelve a apagar", () => {
    const luz = (s: ReturnType<typeof sala>): number => ((s.cosa("agua") as Mesh).material as ShaderMaterial).uniforms.uLuna!.value.r;
    const d = datosDe(12, [4], 1), s = sala(d), clara = sala(d);
    clara.golpe(1.2, -1, 390, 844);
    const plena = luz(clara);
    s.golpe(0, -1, 390, 844);
    // Mientras se arma está casi a oscuras: así no se ve crecer.
    expect(luz(s)).toBeLessThan(0.2 * plena);
    for (let k = 0; k < 400 && s.e.falta; k++) s.golpe(0, -1, 390, 844);
    expect(luz(s)).toBeLessThan(0.2 * plena);
    for (let k = 0; k < 60; k++) s.golpe(0, -1, 390, 844);
    expect(luz(s)).toBeCloseTo(plena, 4);
    s.golpe(0.1, -1, 390, 844);
    expect(luz(s)).toBeCloseTo(plena, 4);
  });

  it("para el video sale entero en el primer cuadro: ni el monte creciendo ni la gente cambiando de figura", () => {
    escucharAlJuego(() => undefined);
    try {
      const s = sala(datosDe(12, [4], 1));
      s.golpe(0.1, -1, 720, 1280);
      expect(s.e.falta).toBe(false);
      const caras = s.cuenta("gente").caras, monte = s.cuenta("motacú").caras;
      expect(caras).toBeGreaterThan(20_000);
      expect(monte).toBeGreaterThan(1000);
      for (let k = 1; k < 40; k++) s.golpe(0.1 + k / 30, -1, 720, 1280);
      expect(s.cuenta("gente").caras).toBe(caras);
      expect(s.cuenta("motacú").caras).toBe(monte);
    } finally {
      escucharAlJuego(null);
    }
  });

  it("al dar vuelta el celular no se queda sin monte: el de antes espera a que el nuevo esté entero", () => {
    const d = datosDe(12, [4], 1), s = sala(d);
    s.armar(9, 844, 390);
    const viejo = s.cosa("motacú"), caras = s.cuenta("motacú").caras;
    expect(caras).toBeGreaterThan(1000);
    let esperas = 0;
    for (let k = 0; k < 60 && s.cosa("motacú") === viejo; k++) {
      s.en(9, 390, 844);
      expect(s.cuenta("motacú").caras).toBeGreaterThan(1000);
      esperas++;
    }
    expect(esperas).toBeGreaterThan(3);
    expect(esperas).toBeLessThan(60);
    // Y del viejo no queda nada.
    let montes = 0;
    s.motor.escena.traverse((o) => { if (o.name === "cielo") montes++; });
    expect(montes).toBe(1);
  });

  it("con cientos, los últimos que quedan en vela pasan al muñeco de vinilo todos a la vez", () => {
    const d = datosDe(200, [4], 2), s = sala(d), ultimo = d.ciclos.at(-1)!;
    for (let t = 1; t < ultimo.t0; t += 0.4) s.en(t, 390, 844);
    expect(s.gentes().length).toBeLessThan(3);
    for (let k = 0; k < 60; k++) s.en(ultimo.tSil0 - 0.2, 390, 844);
    expect(s.gentes()).toHaveLength(2);
    const liviana = s.gentes().find((o) => o instanceof InstancedMesh) as InstancedMesh, m = new Matrix4(), van: number[] = [];
    for (let i = 0; i < 200; i++) {
      liviana.getMatrixAt(i, m);
      if (!m.elements[0] && !m.elements[5] && !m.elements[10]) van.push(i);
    }
    // Van todos los que siguen, no solo quien gana: nada dice quién es.
    const siguen = d.sienta.flatMap((x, i) => (x > ultimo.tSil0 - 0.2 ? [i] : []));
    expect(siguen.length).toBeGreaterThan(1);
    for (const i of siguen) expect(van).toContain(i);
    expect(van.length).toBeLessThanOrEqual(12);
  });

  it("en un equipo justo y con miles, las velas con resplandor y reflejo tienen un tope, y a quien está quieto se lo mueve cada tanto", () => {
    const d = datosDe(2000, [4], 3), s = sala(d), t = d.ciclos[1]!.tSil0 + 0.6;
    Object.assign(s.motor.ajustes, NIVELES.minima);
    for (let k = 0; k < 8; k++) s.golpe(t + k / 60, -1, 390, 844);
    // Las sueltas y las del ave son unas pocas más.
    for (const cual of ["resplandores", "estelas"]) expect((s.cosa(cual) as InstancedMesh).count, cual).toBeLessThan(420);
    // Mientras esperan el primer canto están todos quietos.
    const espera = d.ciclos[0]!.t0 - 0.3;
    for (let k = 0; k < 8; k++) s.golpe(espera + k / 60, -1, 390, 844);
    const gente = (s.gentes()[0] as InstancedMesh).instanceMatrix.array as Float32Array, antes = gente.slice();
    s.golpe(espera + 8 / 60, -1, 390, 844);
    let movidas = 0;
    for (let i = 0; i < 2000; i++) if (gente[16 * i + 13] !== antes[16 * i + 13]) movidas++;
    expect(movidas).toBeGreaterThan(0);
    expect(movidas).toBeLessThan(2000 / 4);
    // Con pocos, cada vela tiene lo suyo.
    const pocos = sala(datosDe(12, [4], 3));
    Object.assign(pocos.motor.ajustes, NIVELES.minima);
    pocos.golpe(4, -1, 390, 844);
    expect((pocos.cosa("estelas") as InstancedMesh).count).toBe(12);
  });

  it("cada canto se cuenta mientras suena el de antes, también el primero: cuando empieza ya está listo, y da lo mismo que contarlo de una", () => {
    for (const [n, w, h] of [[64, 390, 844], [100, 390, 844], [12, 1366, 768]] as const) {
      const d = datosDe(n, [4], 5), s = sala(d), otra = sala(d), listos = (): number => (s.e.noche as unknown as { cantos: unknown[] }).cantos.length;
      Object.assign(s.motor.ajustes, NIVELES.minima);
      Object.assign(otra.motor.ajustes, NIVELES.minima);
      for (let t = 0; t < d.ciclos.at(-1)!.t0; t += 1 / 30) {
        s.golpe(t, -1, w, h);
        const viene = d.ciclos.find((c) => c.t0 > t)!;
        // Un segundo antes, y nunca más de uno por adelantado.
        if (viene.t0 - t < 1) expect(listos(), `${n} personas, canto ${viene.c}`).toBeGreaterThan(viene.c);
        expect(listos()).toBeLessThanOrEqual(viene.c + 1);
      }
      const t = d.ciclos.at(-1)!.t0 + 0.5;
      expect(s.en(t, w, h)).toEqual(otra.en(t, w, h));
    }
  });

  it("lo que mira el auditor de quién se delata es la vela que se dibuja: todas las que siguen brillan parecido, y la de quien duerme casi nada", () => {
    const d = datosDe(12, [4], 1), s = sala(d), t = d.ciclos.at(-1)!.t0 + 0.4;
    s.en(t, 1366, 768);
    const brilla = (vela: boolean): number[] => s.e.gente.filter((p) => p.hace < 0 === vela).map((p) => p.brilla);
    expect(brilla(true).length).toBeGreaterThan(1);
    expect(Math.max(...brilla(true)) / Math.min(...brilla(true))).toBeLessThan(1.2);
    expect(Math.max(...brilla(false))).toBeLessThan(0.4 * Math.min(...brilla(true)));
    // Y sigue a lo dibujado: una vela que se achica brilla menos.
    const antes = s.e.gente[4]!.brilla;
    llenarEntrada(s.e, d, t, -1, (i) => xDe(d, i, t));
    s.e.gente[4]!.vela = 0.3;
    s.e.t += 0.5;
    const vista = s.dibujar();
    expect(vista.gente[4]!.brilla).toBeLessThan(0.7 * antes);
  });

  it("con miles, volver a poner a quien está quieto de a tercios deja a todos en el mismo lugar que ponerlos de una", () => {
    const d = datosDe(1000, [4], 2), t = d.ciclos[1]!.tSil0 + 0.9, seguida = sala(d), nueva = sala(d);
    for (let q = t - 0.4; q < t; q += 0.05) seguida.en(q, 390, 844);
    for (let k = 0; k < 2; k++) seguida.en(t, 390, 844);
    nueva.en(t, 390, 844);
    // La nueva dibuja dos cuadros seguidos de la misma hora, y el primero los pone a todos.
    const a = (seguida.gentes()[0] as InstancedMesh).instanceMatrix.array, b = (nueva.gentes()[0] as InstancedMesh).instanceMatrix.array;
    let peor = 0;
    for (let i = 0; i < a.length; i++) peor = Math.max(peor, Math.abs(a[i]! - b[i]!));
    expect(peor).toBeLessThan(1e-4);
  });
});

describe("la mirada", () => {
  it("la pupila va para el mismo lado que la luz, también cuando la hoja quedó del otro lado que el lugar del plan", () => {
    let miradas = 0;
    for (const [w, h] of [[1366, 768], [390, 844]] as const) for (let semilla = 1; semilla <= 12; semilla++) {
      const d = datosDe(12, [4], semilla), s = sala(d), c = d.ciclos.at(-1)!;
      Object.assign(s.motor.ajustes, NIVELES.minima);
      for (let t = c.tSil0 + 0.3; t < c.t1; t += 0.4) {
        s.en(t, w, h);
        if (s.e.mira === null || s.e.ojos < 0.5) continue;
        const siguen = s.e.gente.map((p, i) => ({ i, lejos: Math.abs(p.x - s.e.mira!), vela: p.hace < 0 })).filter((p) => p.vela).sort((a, b) => a.lejos - b.lejos), x = s.motor.puestos[siguen[0]!.i]!.x;
        if (siguen[0]!.lejos > 0.03 || Math.abs(x) < 0.5) continue;
        let pupila = 0;
        s.motor.escena.traverse((o) => { const u = o instanceof Mesh && (o.material as unknown as { uniforms?: Record<string, { value: number }> }).uniforms?.uMira; if (u) pupila = u.value; });
        expect(pupila * x, `semilla ${semilla}, ${w}, a los ${t.toFixed(1)}`).toBeGreaterThan(0);
        expect(Math.abs(pupila)).toBeLessThanOrEqual(1);
        miradas++;
      }
    }
    expect(miradas).toBeGreaterThan(20);
  });
});

describe("cuando alguien se desploma", () => {
  it("su nombre queda anclado donde estaba de pie, y su cabeza baja sin saltar", () => {
    let caen = 0;
    for (const [w, h] of [[390, 844], [1366, 768]] as const) {
      const d = datosDe(12, [4], 2), s = sala(d);
      Object.assign(s.motor.ajustes, NIVELES.minima);
      for (const c of d.ciclos) for (const [j, i] of c.victimas.entries()) {
        const cae = c.tCae[j]!;
        s.en(cae + 0.01, w, h);
        const ancla = s.cabeza(DE_PIE - i), alto = ancla.y - ancla.pie;
        expect(s.cabeza(i).y).toBeCloseTo(ancla.y, 1);
        let antes = s.cabeza(i).y;
        for (let t = cae + 0.02; t < cae + 1.2; t += 0.01) {
          s.en(t, w, h);
          const q = s.cabeza(DE_PIE - i), y = s.cabeza(i).y;
          expect(Math.hypot(q.x - ancla.x, q.y - ancla.y, q.z - ancla.z) / alto, `${w}, ${i}`).toBeLessThan(0.04);
          expect(Math.abs(y - antes) / alto, `${w}, ${i} a ${(t - cae).toFixed(2)}`).toBeLessThan(0.05);
          antes = y;
        }
        expect((ancla.y - antes) / alto).toBeGreaterThan(0.3);
        caen++;
      }
    }
    expect(caen).toBe(22);
  });
});

describe("cuando le toca a alguien", () => {
  it("quienes siguen en vela se dan vuelta a mirarla, también con mucha gente y en el equipo más justo", () => {
    for (const n of [12, 40]) {
      const d = datosDe(n, [4], 2), s = sala(d), c = d.ciclos.find((x) => !x.ultimo && x.victimas.length)!, giros = (t: number): number[] => {
        s.en(t, 390, 844);
        const G = s.vista.fiesta!({ ganadores: [] } as never)!.gente!;
        return Array.from({ length: n }, (_, i) => G.donde(i)!.giro);
      };
      Object.assign(s.motor.ajustes, NIVELES.minima);
      const antes = giros(c.tSil0 + 0.02), mira = giros(c.tCae[0]! - 0.05), x = Array.from({ length: n }, (_, i) => s.cabeza(DE_PIE - i).x);
      let giran = 0;
      for (const i of enPieEn(d, c.tCae.at(-1)! + 0.1)) {
        // A quien tenga más cerca de las que salen, si alguna queda a un costado.
        const lados = new Set(c.victimas.map((v) => Math.sign(x[v]! - x[i]!)));
        if (lados.size > 1) continue;
        expect(Math.sign(mira[i]! - antes[i]!), `${n} personas, ${i}`).toBe([...lados][0]);
        if (Math.abs(mira[i]! - antes[i]!) > 0.2) giran++;
      }
      expect(giran, `${n} personas`).toBeGreaterThan(2);
    }
  });

  it("cuando la mirada suelta a quien aguantó no pega otro salto: se queda en su hoja y suspira", () => {
    let sueltan = 0;
    for (const semilla of [1, 2, 3, 4]) {
      const d = datosDe(5, [semilla % 5], semilla), s = sala(d);
      Object.assign(s.motor.ajustes, NIVELES.minima);
      for (const c of d.ciclos) for (const w of c.tambaleos) for (let t = w.t0; t < c.t1; t += 0.04) {
        if (!(alivioEn(d, w.quien, t) > 0 && clavadaEn(d, w.quien, t) > 0)) continue;
        s.en(t, 390, 844);
        const q = s.cabeza(w.quien), pie = s.cabeza(DE_PIE - w.quien);
        expect((q.y - pie.y) / (pie.y - pie.pie), `semilla ${semilla}`).toBeLessThan(0.01);
        sueltan++;
      }
    }
    expect(sueltan).toBeGreaterThan(8);
  });
});

describe("en el último silencio", () => {
  it("el nombre de cada quien se queda en su lugar aunque se asuste y salte", () => {
    let salto = 0;
    for (const [w, h] of [[390, 844], [844, 390]] as const) for (const n of [3, 4]) for (const semilla of [1, 2, 3]) {
      const d = datosDe(n, [semilla % n], semilla), s = sala(d), c = d.ciclos.at(-1)!;
      Object.assign(s.motor.ajustes, NIVELES.minima);
      s.en(c.tSil0 + 0.02, w, h);
      const quedan = enPieEn(d, c.tSil0 + 0.02), antes = quedan.map((i) => s.cabeza(cabezaDelNombre(i, true)));
      expect(quedan.length).toBe(2);
      for (let t = c.tSil0 + 0.02; t < c.tCrac0; t += 0.03) {
        s.en(t, w, h);
        quedan.forEach((i, j) => {
          const a = antes[j]!, q = s.cabeza(cabezaDelNombre(i, true)), alto = a.y - a.pie;
          expect(Math.hypot(q.x - a.x, q.y - a.y) / alto, `${w}, ${n} personas, semilla ${semilla}, ${i}`).toBeLessThan(0.04);
          salto = Math.max(salto, (s.cabeza(i).y - a.y) / alto);
        });
      }
    }
    // Que se asusta de verdad: su cabeza sí sube.
    expect(salto).toBeGreaterThan(0.1);
  });
});

describe("cuando quedan pocos", () => {
  it("quienes siguen en vela crecen de a poco, también con muchos premios", () => {
    for (const ganadores of [[4], [4, 9, 2, 7, 0, 11]]) for (const [w, h] of [[1366, 768], [390, 844]] as const) {
      const d = datosDe(18, ganadores, 3), s = sala(d), antes = new Map<number, number>();
      let crece = 0;
      for (let t = d.ciclos.at(-2)!.tSil0; t < d.tAmanecer0 + T_AMANECER; t += 0.04) {
        s.en(t, w, h);
        for (const i of d.enVela) {
          const c = s.cabeza(i) as unknown as { y: number; pie: number }, alto = (c.y - c.pie) / K, era = antes.get(i);
          // Al recibir su pluma levanta los brazos y su nombre sube: eso no es crecer.
          if (era !== undefined && s.e.gente[i]!.pluma < -5) {
            expect(Math.abs(alto - era), `${ganadores.length} premios, ${w}, a los ${t.toFixed(2)}`).toBeLessThan(0.12);
            crece = Math.max(crece, alto);
          }
          antes.set(i, alto);
        }
      }
      expect(crece).toBeGreaterThan(0);
    }
  });

  it("el cartel de quien ganó no le tapa la pluma de oro", () => {
    for (const [w, h] of [[1366, 768], [1920, 1080], [1024, 768], [844, 390], [390, 844], [360, 640], [768, 1024]] as const) for (const n of [2, 5, 12, 60]) {
      const d = datosDe(n, [n > 4 ? 4 : 0], 2), s = sala(d), t = d.tAmanecer0 + T_AMANECER, m = new Matrix4(), v = new Vector3();
      Object.assign(s.motor.ajustes, NIVELES.minima);
      s.en(t - 0.1, w, h);
      for (const tau of [1.6, 3, 5]) {
        s.golpe(t + tau, tau, w, h);
        s.golpe(t + tau, tau, w, h);
        const plumas = s.cosa("plumas") as InstancedMesh, pos = plumas.geometry.getAttribute("position");
        expect(plumas.count).toBe(1);
        plumas.getMatrixAt(0, m);
        s.motor.camara.updateMatrixWorld(true);
        let punta = 1;
        for (let i = 0; i < pos.count; i++) punta = Math.min(punta, 0.5 - v.fromBufferAttribute(pos, i).applyMatrix4(m).project(s.motor.camara).y / 2);
        const parada = w < h, k = parada ? Math.min(w / 420, h / 900) : h / 720, ph = altoCartelDe(1, k, 1.2 * 32 * Math.min(2, k));
        expect(punta, `${w}x${h}, ${n} personas, a los ${tau}`).toBeGreaterThan((centroCartel(ph, k, h, parada) + ph / 2 + 10 * k) / h);
      }
    }
  });
});

describe("los nombres cuando amanece con varios premios", () => {
  const PANTALLAS = [
    { w: 390, h: 844, u: 390 / 420, tope: 0, techo: 102, piso: 723, contador: { x: 0, y: 110, w: 280, h: 80 } },
    { w: 1366, h: 768, u: 768 / 720, tope: 0, techo: 84, piso: 655, contador: { x: 0, y: 92, w: 320, h: 80 } },
  ] as const;
  const cruce = (a: Recuadro, b: Recuadro): number => Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x)) * Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));
  /** Cuánto de `b` queda debajo de esos nombres. */
  const debajo = (nombres: Iterable<Recuadro>, b: Recuadro): number => [...nombres].reduce((v, a) => v + cruce(a, b), 0) / (b.w * b.h);

  for (const p of PANTALLAS) it(`ninguno tapa las plumas de oro ni los ojos del ave, en ${p.w} por ${p.h}`, () => {
    const v = new Vector3(), m = new Matrix4(), mide = (i: number, corto = false): { w: number; h: number } => ({ w: (11 * (corto ? 7 + (i % 3) : 12 + (i % 4)) + 52) * p.u, h: 42 * p.u });
    let plumasVistas = 0, tapadas = 0, conLaCabeza = 0, caras = 0, miradas = 0;
    for (let premios = POCOS_PREMIOS + 1; premios <= 10; premios++) for (const semilla of [1, 2]) {
      const n = semilla === 1 ? 24 : 12, d = datosDe(n, Array.from({ length: premios }, (_, j) => (j * 7 + semilla) % n), semilla), s = sala(d), caso = `${premios} premios, ${n} personas`;
      Object.assign(s.motor.ajustes, NIVELES.minima);
      // Se arman en el último silencio, antes de que amanezca.
      s.en(d.ciclos.at(-1)!.tSil0 + 1, p.w, p.h);
      const son = nombresDelAmanecer(d, s.e.noche!, mide, p);
      expect(son.van()).toBeNull();
      for (let k = 0; k < 30 && !son.van(); k++) {
        let mira = 0;
        son.adelanta(() => mira++ / 1000);
      }
      const van = son.van()!;
      expect(van.map((q) => q.i).sort((a, b) => a - b), caso).toEqual([...d.enVela].sort((a, b) => a - b));
      for (let alba = 0.1; alba < T_AMANECER + 2; alba += 0.2) {
        const tau = alba - T_AMANECER, t = d.tAmanecer0 + alba;
        for (let k = 0; k < 2; k++) s.golpe(t, tau >= 0 ? tau : -1, p.w, p.h);
        s.motor.camara.updateMatrixWorld(true);
        const cae = (x: number, y: number, z: number): { x: number; y: number } => {
          v.set(x, y, z).project(s.motor.camara);
          return { x: ((v.x + 1) / 2) * p.w, y: ((1 - v.y) / 2) * p.h };
        };
        const cabeza = (id: number): { x: number; y: number; alto: number } => {
          const q = s.cabeza(id), a = cae(q.x, q.y, q.z);
          return { ...a, alto: cae(q.x, q.pie, q.z).y - a.y };
        };
        // Con el golpe, la persona del primer premio salta al medio y su nombre va con ella.
        const cajas = new Map(van.filter((q) => tau < 0 || q.i !== d.ganador).map((q) => {
          const { w, h } = mide(q.i, q.corto);
          return [q.i, { x: q.x - w / 2, y: q.y - h, w, h }] as const;
        }));
        for (const [i, a] of cajas) for (const [j, b] of cajas) if (i < j) expect(cruce(a, b), `${caso}: ${i} y ${j}`).toBe(0);
        if (tau < 0) expect(debajo(cajas.values(), cajaDeOjosDelAve(cabeza(ID_AVE))), `${caso}: los ojos, a los ${alba.toFixed(1)}`).toBeLessThan(0.22);
        for (const i of d.enVela) if (tau < 0 || i !== d.ganador) {
          miradas++;
          if (debajo([...cajas].filter(([j]) => j !== i).map(([, c]) => c), cajaDeCara(cabeza(DE_PIE - i), true)) > 0.15) caras++;
        }
        const plumas = s.cosa("plumas") as InstancedMesh, pos = plumas.geometry.getAttribute("position"), conPluma = s.e.gente.flatMap((q, i) => (q.pluma > -90 && q.pluma > -(q.baja || Math.min(1, Math.max(0.2, alba - q.pluma))) ? [i] : []));
        expect(plumas.count).toBe(conPluma.length);
        conPluma.forEach((i, c) => {
          // La que todavía viene bajando pasa por delante de todo.
          if (s.e.gente[i]!.pluma < -0.1 || i === d.ganador) return;
          plumas.getMatrixAt(c, m);
          let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
          for (let j = 0; j < pos.count; j++) {
            v.fromBufferAttribute(pos, j).applyMatrix4(m);
            const q = cae(v.x, v.y, v.z);
            [x0, x1, y0, y1] = [Math.min(x0, q.x), Math.max(x1, q.x), Math.min(y0, q.y), Math.max(y1, q.y)];
          }
          const pluma = { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
          plumasVistas++;
          if (debajo(cajas.values(), pluma) > 0.25) tapadas++;
          // Pegados a la cabeza, que es como iban.
          if (debajo([...cajas.keys()].map((j) => { const q = cabeza(DE_PIE - j), { w, h } = mide(j); return { x: q.x - w / 2, y: q.y - h, w, h }; }), pluma) > 0.25) conLaCabeza++;
        });
      }
    }
    expect(plumasVistas).toBeGreaterThan(500);
    expect(conLaCabeza / plumasVistas).toBeGreaterThan(0.7);
    expect(tapadas / plumasVistas, `${tapadas} de ${plumasVistas}`).toBeLessThan(0.05);
    expect(caras / miradas, `${caras} de ${miradas}`).toBeLessThan(0.05);
  });

  it("están los de todas las personas que ganan, con cualquier nombre, sin pisarse ni irse de la pantalla", () => {
    // Diecisiete letras para todos, que en un celular van de a uno por renglón. De catorce aun con la inicial. Y equipos, que no se acortan y van en dos
    // renglones: diez de esos miden más que el celular, y ahí van los que entran.
    const CASOS = { "de diecisiete letras": [17, 10, 1, 10], "largos con la inicial": [19, 14, 1, 10], "de equipos": [20, 20, 2, 6] } as const;
    for (const p of [...PANTALLAS, { w: 360, h: 640, u: 640 / 900, tope: 0, techo: 102, piso: 527, contador: { x: 0, y: 95, w: 260, h: 70 } }] as const) for (let premios = POCOS_PREMIOS + 1; premios <= 10; premios++) {
      const n = premios % 2 ? 24 : 12, d = datosDe(n, Array.from({ length: premios }, (_, j) => (j * 7 + 1) % n), premios), s = sala(d);
      Object.assign(s.motor.ajustes, NIVELES.minima);
      s.en(d.ciclos.at(-1)!.tSil0 + 1, p.w, p.h);
      for (const [que, [largo, corto, renglones, entran]] of Object.entries(CASOS)) {
        const caso = `${p.w}, ${premios} premios, ${que}`, mide = (_: number, breve = false): { w: number; h: number } => ({ w: (11 * (breve ? corto : largo) + 52) * p.u, h: (42 + 25 * (renglones - 1)) * p.u });
        const son = nombresDelAmanecer(d, s.e.noche!, mide, p);
        for (let k = 0; k < 9999 && !son.van(); k++) son.adelanta(() => 0);
        const cajas = son.van()!.map((q) => { const { w, h } = mide(q.i, q.corto); return { i: q.i, x: q.x - w / 2, y: q.y - h, w, h }; });
        expect(new Set(cajas.map((q) => q.i)).size, caso).toBe(cajas.length);
        expect(cajas.length, caso).toBeGreaterThanOrEqual(p.w > p.h ? premios : Math.min(premios, entran));
        for (const a of cajas) {
          for (const b of cajas) if (a.i < b.i) expect(cruce(a, b), `${caso}: ${a.i} y ${b.i}`).toBe(0);
          expect(a.x >= 0 && a.x + a.w <= p.w && a.y >= p.techo && a.y + a.h <= p.piso + 1e-6, `${caso}: ${a.i}`).toBe(true);
        }
      }
    }
  });

  it("ninguno tapa el nombre de quien se acaba de dormir: espera a que se vaya, y se lee más de un segundo antes del golpe", () => {
    const v = new Vector3();
    let tapaban = 0, casos = 0;
    for (const p of PANTALLAS) for (let premios = POCOS_PREMIOS + 1; premios <= 10; premios++) for (const semilla of [1, 2, 3]) {
      const n = semilla === 1 ? 12 : 24, d = datosDe(n, Array.from({ length: premios }, (_, j) => (j * 7 + semilla) % n), semilla), s = sala(d), caso = `${p.w}, ${premios} premios, ${n} personas`;
      const mide = (i: number, corto = false): { w: number; h: number } => ({ w: (11 * (corto ? 7 + (i % 3) : 12 + (i % 4)) + 52) * p.u, h: 42 * p.u });
      Object.assign(s.motor.ajustes, NIVELES.minima);
      const cabeza = (id: number): { x: number; y: number; alto: number } => {
        s.motor.camara.updateMatrixWorld(true);
        const q = s.cabeza(id), cae = (y: number): { x: number; y: number } => { v.set(q.x, y, q.z).project(s.motor.camara); return { x: ((v.x + 1) / 2) * p.w, y: ((1 - v.y) / 2) * p.h }; }, a = cae(q.y);
        return { ...a, alto: cae(q.pie).y - a.y };
      };
      // Dónde se pone el nombre de quien se duerme al final, como en el juego: cerca de donde estaba de pie, y ahí se queda.
      const quien = d.ciclos.at(-1)!.victimas[0]!, cae = d.sienta[quien]! + 0.01;
      s.en(cae, p.w, p.h);
      const son = nombresDelAmanecer(d, s.e.noche!, mide, p), h = 1.25 * 42 * p.u, w = 1.25 * (11 * 13 + 52) * p.u, margen = 8 * p.u, estaba = cabeza(DE_PIE - quien);
      const gente = d.x0.map((_, i) => ({ i, ...cabeza(i) })), [r] = ubicarFichas([{ i: quien, ...estaba, w, h }], gente, [p.contador], { x0: margen, y0: p.techo, x1: p.w - margen, y1: p.piso });
      for (let k = 0; k < 9999 && !son.van(); k++) son.adelanta(() => 0);
      const callo = new Set<number>();
      for (let alba = 0.01; alba < T_AMANECER; alba += 0.05) {
        const t = d.tAmanecer0 + alba;
        s.golpe(t, -1, p.w, p.h);
        const ancla = cabeza(DE_PIE - quien), caja = { x: ancla.x + r!.x - estaba.x, y: ancla.y + r!.y - estaba.y, w, h }, salen = quienesSalen(d, t, p.w < p.h).map(() => ({ caja, va: puntaDe(caja, cabeza(quien)) }));
        if (alba < 0.5) expect(salen, `${caso}, a los ${alba.toFixed(2)}`).toHaveLength(1);
        for (const q of son.en(t)!) {
          const m = mide(q.i, q.corto), suya = { x: q.x - m.w / 2, y: q.y - m.h, ...m }, va = q.punta ? puntaDe(suya, cabeza(DE_PIE - q.i)) : null, espera = tapaAQuienSale(suya, va, salen);
          if (espera) callo.add(q.i);
          if (alba > T_AMANECER - 1.15) expect(espera, `${caso}: el de ${q.i} a los ${alba.toFixed(2)}`).toBe(false);
          // El que se muestra deja ver la ficha entera, con su punta.
          if (!espera) for (const o of salen) {
            expect(cruce(suya, o.caja), `${caso}: el de ${q.i}`).toBe(0);
            expect(va !== null && pasaPor(va, o.caja), `${caso}: la punta de ${q.i}`).toBe(false);
          }
        }
      }
      casos++;
      if (callo.size) tapaban++;
    }
    // Sin esperar, alguno la tapaba en muchas de estas noches: la prueba mira donde hay que mirar.
    expect(tapaban, `${tapaban} de ${casos}`).toBeGreaterThan(casos / 4);
  });

  it("con más premios que nombres, el segundo y el tercero están desde el golpe, y antes nada dice quiénes son", () => {
    for (const p of PANTALLAS) for (const premios of [11, 14, 18]) {
      const d = datosDe(24, Array.from({ length: premios }, (_, j) => 23 - j), 2), s = sala(d), caso = `${p.w}, ${premios} premios`, mide = (_: number, breve = false): { w: number; h: number } => ({ w: (11 * (breve ? 8 : 13) + 52) * p.u, h: 42 * p.u });
      Object.assign(s.motor.ajustes, NIVELES.minima);
      s.en(d.ciclos.at(-1)!.tSil0 + 1, p.w, p.h);
      const son = nombresDelAmanecer(d, s.e.noche!, mide, p);
      expect(son.primeros()).toEqual([]);
      for (let k = 0; k < 9999 && !son.van(); k++) son.adelanta(() => 0);
      // Hasta el golpe, los diez primeros de la lista: el lugar en la lista no dice el premio.
      const antes = son.van()!.map((q) => q.i), despues = son.primeros().map((q) => q.i);
      expect([...antes].sort((a, b) => a - b), caso).toEqual([...d.enVela].sort((a, b) => a - b).slice(0, 10));
      expect([...antes, ...despues], caso).toEqual(expect.arrayContaining(d.enVela.slice(1, 3)));
      expect(despues.every((i) => !antes.includes(i) && i !== d.ganador), caso).toBe(true);
      const cajas = [...son.van()!, ...son.primeros()].map((q) => { const { w, h } = mide(q.i, q.corto); return { x: q.x - w / 2, y: q.y - h, w, h }; });
      cajas.forEach((a, j) => {
        for (const b of cajas.slice(j + 1)) expect(cruce(a, b), caso).toBe(0);
        expect(a.x >= 0 && a.x + a.w <= p.w && a.y >= p.techo && a.y + a.h <= p.piso + 1e-6, caso).toBe(true);
      });
    }
  });

  it("con diez premios en un celular la cuenta es corta: está lista mucho antes de que amanezca", () => {
    const p = PANTALLAS[0], d = datosDe(12, Array.from({ length: 10 }, (_, j) => (j * 7 + 1) % 12), 10), s = sala(d);
    Object.assign(s.motor.ajustes, NIVELES.minima);
    s.en(d.ciclos.at(-1)!.tSil0 + 1, p.w, p.h);
    const son = nombresDelAmanecer(d, s.e.noche!, () => ({ w: 239 * p.u, h: 42 * p.u }), p), cuenta = vi.spyOn(Math, "max");
    for (let k = 0; k < 9999 && !son.van(); k++) son.adelanta(() => 0);
    const cuentas = cuenta.mock.calls.length;
    cuenta.mockRestore();
    expect(son.van()).not.toBeNull();
console.log("CUENTAS", cuentas);
    expect(cuentas).toBeLessThan(1_200_000);
  });
});

describe("las marcas del contador, a lo ancho", () => {
  it("quedan en su esquina: ningún ojo ni el pico del ave les pasa por detrás en toda la noche", () => {
    const v = new Vector3();
    let pisaba = 0;
    for (const [w, h] of [[1920, 1080], [1366, 768], [1180, 820], [1024, 768], [844, 390]] as const) {
      const n = 24, d = datosDe(n, [4], 1), s = sala(d), k = h / 720, y = 82 + MARCADOR.y * k + medidasMarcador(k).alto + 8 * k;
      Object.assign(s.motor.ajustes, NIVELES.minima);
      const lado = filaDeMarcas({ w, retrato: false }), placa = reservaDeMarcas(n, k, w, lado?.ancho, lado?.filas), antes = reservaDeMarcas(n, k, w);
      expect(placa.ancho, `${w}x${h}`).toBeGreaterThan(0);
      for (let t = 0; t < d.tAmanecer0; t += 0.5) {
        s.en(t, w, h);
        s.motor.camara.updateMatrixWorld(true);
        const q = s.cabeza(ID_AVE), cae = (alto: number): { x: number; y: number } => {
          v.set(q.x, alto, q.z).project(s.motor.camara);
          return { x: ((v.x + 1) / 2) * w, y: ((1 - v.y) / 2) * h };
        }, arriba = cae(q.y), ave = cajaDeCabezaDelAve({ x: arriba.x, y: arriba.y, alto: cae(q.pie).y - arriba.y });
        const tapa = (m: { ancho: number; alto: number }): boolean => MARCADOR.x * k + m.ancho > ave.x && y < ave.y + ave.h && y + m.alto > ave.y;
        expect(tapa(placa), `${w}x${h} a los ${t.toFixed(1)}: hasta ${(MARCADOR.x * k + placa.ancho).toFixed(0)}, y el ave desde ${ave.x.toFixed(0)}`).toBe(false);
        if (tapa(antes)) pisaba++;
      }
    }
    // En un solo renglón sí la tapaban: la prueba mira donde hay que mirar.
    expect(pisaba).toBeGreaterThan(0);
  });

  it("entran las de todos hasta el tope, y en una pantalla parada van como siempre", () => {
    for (const [w, h] of [[1920, 1080], [1366, 768], [1024, 768], [844, 390], [667, 375]] as const) {
      const lado = filaDeMarcas({ w, retrato: false })!;
      for (let n = 2; n <= MARCAS_MAX; n++) expect(reservaDeMarcas(n, h / 720, w, lado.ancho, lado.filas).ancho, `${n} en ${w}x${h}`).toBeGreaterThan(0);
    }
    expect(filaDeMarcas({ w: 390, retrato: true })).toBeNull();
  });
});

describe("la luna del celular parado", () => {
  it("se ve entera toda la noche: ni detrás de los botones y del contador, ni afuera de la pantalla", () => {
    for (const [w, h] of [[390, 844], [360, 800], [412, 915]] as const) {
      const d = datosDe(12, [4], 1), s = sala(d);
      Object.assign(s.motor.ajustes, NIVELES.minima);
      for (const t of [0.3, 3, ...d.ciclos.flatMap((c) => [c.t0 + 1, c.tSil0 + 1])]) {
        s.en(t, w, h);
        s.motor.escena.updateMatrixWorld(true);
        s.motor.camara.updateMatrixWorld(true);
        // La malla mide apenas más que el disco: se proyecta su centro y su borde.
        const luna = s.cosa("luna")!, cae = (x: number, y: number): Vector3 => new Vector3(x, y, 0).applyMatrix4(luna.matrixWorld).project(s.motor.camara), c = cae(0, 0), r = Math.abs(cae(0, 1).y - c.y) * (h / 2), x = ((c.x + 1) / 2) * w, y = ((1 - c.y) / 2) * h;
        const cual = `${w}x${h} a los ${t.toFixed(1)}`;
        expect(y - r, cual).toBeGreaterThan(0);
        expect(x + r, cual).toBeLessThan(w);
        expect(r / h, cual).toBeGreaterThan(0.04);
        // Los botones de Sonido y Saltar llegan hasta los 61 píxeles.
        expect(y - r, cual).toBeGreaterThan(61);
        // El renglón QUEDAN llega hasta dos tercios del ancho entre el 12 % y el 19 %, y las marcas, hasta cuatro quintos entre el 19 % y el 25 %.
        for (const [x1, y0, y1] of [[0.68, 0.12, 0.193], [0.81, 0.193, 0.25]] as const) {
          const dx = Math.max(0, x - x1 * w), dy = Math.max(0, y0 * h - y, y - y1 * h);
          expect(Math.hypot(dx, dy), cual).toBeGreaterThan(r);
        }
      }
    }
  });
});
