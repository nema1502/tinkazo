import { Group, InstancedMesh, Matrix4, Mesh, Quaternion, Vector3 } from "three";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { claveSola, SEPARADOR, VESTIDOR, type Clave } from "../../personajes/clave";
import { clavesDeLista } from "../../personajes/lista";
import { CATALOGO, enchufe, escribir, NADA } from "../../vestidor/codigo";
import { geoFlor, geoVictoria } from "./guajojo-3d-agua";
import { OJO, armarAve, geoPluma } from "./guajojo-3d-ave";
import { corteDe, crearFiguras, geoFigura, tipoDe } from "./guajojo-3d-figura";
import { armarFiguras, armarGente, clavesDeLaGente, gestoDeSueno, type PersonaPuesta } from "./guajojo-3d-gente";
import { ALTO } from "./gente/gente";
import { crearLuces, texturaDeRuido } from "./guajojo-3d-luz";
import { ALTO_AVE, CORONA_AVE, HUNDIDO, LUNA_PARADA, camaraDe, enPantalla, orillaDe, planosDe, plazaDe, tamanoDelAve, vueloDe } from "./guajojo-3d-mapa";
import { armarMonte } from "./guajojo-3d-monte";
import { Basura } from "./motor";

/**
 * El curichi y el ave del Guajojó se arman sin pantalla: acá se cuida que nada se le ponga adelante a la cara del ave, que nadie
 * quede adentro de un tronco, que la misma ronda dé el mismo monte y que no crezca sin que se note.
 */
const PANTALLAS: readonly (readonly [string, number])[] = [["compu", 1366 / 768], ["celular acostado", 844 / 390], ["celular", 390 / 844]];

let random: ReturnType<typeof vi.spyOn>;
beforeEach(() => {
  random = vi.spyOn(Math, "random");
});
afterEach(() => random.mockRestore());

const basura = (): Basura => ({ add: <T>(x: T): T => x, vaciar: () => undefined }) as unknown as Basura;
/** El monte, con un metro de una unidad: así todo se lee en metros. */
function monte(aspecto: number, tema: "claro" | "oscuro" = "oscuro") {
  const grupo = new Group();
  return { grupo, m: armarMonte(grupo, aspecto, 1, tema, crearLuces(1), basura()) };
}
/** Todos los puntos de lo que tenga ese nombre, en el mundo. */
function puntos(grupo: Group, nombre: string, hace: (p: Vector3) => void): number {
  const p = new Vector3(), mm = new Matrix4();
  let n = 0;
  grupo.traverse((o) => {
    if (!(o instanceof Mesh) || o.name !== nombre) return;
    const pos = o.geometry.getAttribute("position");
    for (let k = 0; k < (o instanceof InstancedMesh ? o.count : 1); k++) {
      if (o instanceof InstancedMesh) o.getMatrixAt(k, mm);
      else mm.identity();
      for (let i = 0; i < pos.count; i++, n++) hace(p.fromBufferAttribute(pos, i).applyMatrix4(mm));
    }
  });
  return n;
}

describe("la figura de lejos", () => {
  it("lleva los lentes que la persona eligió, con cualquier gesto: oscuros los de sol y los de aviador, y claros los demás", () => {
    const sola = claveSola("Ana Quispe")!, antes = { ...VESTIDOR };
    const conLentes = (cual: string, gesto: string): number => {
      Object.assign(VESTIDOR, enchufe(sola, escribir({ ...NADA, gesto: CATALOGO.gesto.indexOf(gesto) + 1, lentes: CATALOGO.lentes.indexOf(cual) + 1 })));
      return Math.floor(tipoDe(VESTIDOR.viste<string>(sola, sola) as Clave) / 16) % 4;
    };
    try {
      for (const gesto of CATALOGO.gesto) {
        const van = Object.fromEntries(CATALOGO.lentes.map((l) => [l, conLentes(l, gesto)]));
        expect(van, gesto).toEqual(Object.fromEntries(CATALOGO.lentes.map((l) => [l, l === "nada" ? 0 : /sol|aviador/.test(l) ? 2 : 1])));
      }
    } finally {
      Object.assign(VESTIDOR, antes);
    }
  });
});

describe("el monte y la orilla", () => {
  for (const [cual, aspecto] of PANTALLAS) {
    it(`${cual}: ninguna rama, bejuco ni hoja le pasa por delante a la cara del ave, y donde está la gente no crece nada`, () => {
      const { grupo } = monte(aspecto), ojos = 0.79 * ALTO_AVE - HUNDIDO, plaza = plazaDe(Array.from({ length: 12 }, (_, i) => i), aspecto, 4);
      const ancho = Math.max(...plaza.hojas.map((h) => Math.abs(h.x))) + plaza.hoja, cerca = Math.max(...plaza.hojas.map((h) => h.z)), lejos = Math.min(...plaza.hojas.map((h) => h.z));
      for (const nombre of ["madera", "ramitos", "motacú", "patujú", "patujú en flor", "helechos", "pasto"]) {
        let tapan = 0, estorban = 0;
        expect(puntos(grupo, nombre, (p) => {
          // Desde la cámara de siempre, la cara mide 1,8 para cada lado y 1 para arriba y para abajo.
          const f = 19 / (19 - p.z);
          if (p.z > 0 && p.z < 18 && Math.abs(p.x) * f < 1.8 && Math.abs(5 + (p.y - 5) * f - ojos) < 1) tapan++;
          if (p.z > lejos && p.z < cerca && Math.abs(p.x) < ancho && p.y < 1.6) estorban++;
        }), nombre).toBeGreaterThan(0);
        expect([tapan, estorban], nombre).toEqual([0, 0]);
      }
    });
  }

  it("en el celular parado casi ninguna hoja le pasa por delante a la luna", () => {
    for (const aspecto of [390 / 844, 360 / 800, 9 / 16]) for (const nivel of ["alta", "minima"] as const) {
      const { grupo, m } = monte(aspecto);
      m.calidad(nivel);
      for (const que of ["base", "canto", "calla", "casi"] as const) {
        const c = planosDe(aspecto)[que];
        let tapan = 0;
        const son = puntos(grupo, "ramitos", (p) => {
          const q = enPantalla(c, aspecto, 1, p.x, p.y, p.z);
          if (q && Math.hypot(q.x - LUNA_PARADA.x * aspecto, q.y - LUNA_PARADA.y) < 0.9 * LUNA_PARADA.radio) tapan++;
        });
        expect(son).toBeGreaterThan(1000);
        expect(tapan / son, `${aspecto.toFixed(2)}, ${nivel}, ${que}`).toBeLessThan(0.002);
      }
    }
  });

  it("la orilla rodea el agua: en cada lugar donde flota una hoja hay agua, y atrás se cierra", () => {
    for (const [, aspecto] of PANTALLAS) {
      for (const h of plazaDe(Array.from({ length: 60 }, (_, i) => i), aspecto, 6).hojas) expect(Math.abs(h.x)).toBeLessThan(orillaDe(aspecto, h.z));
      expect(orillaDe(aspecto, -8.6)).toBeCloseTo(0, 6);
      expect(orillaDe(aspecto, -4)).toBeGreaterThan(3);
    }
  });

  it("es el mismo cada vez, sin tocar el azar, y con menos calidad se ralea sin desarmarse", () => {
    const a = monte(1.78), b = monte(1.78);
    const huella = (x: Group): number => {
      let s = 0;
      for (const n of ["madera", "ramitos", "motacú", "pasto", "orilla"]) puntos(x, n, (p) => { s = (s * 31 + p.x + 2 * p.y + 3 * p.z) % 1e6; });
      return s;
    };
    expect(huella(a.grupo)).toBe(huella(b.grupo));
    const hojas = (): number => (a.grupo.getObjectByName("ramitos") as InstancedMesh).count;
    a.m.calidad("alta");
    const todas = hojas();
    a.m.calidad("baja");
    expect(hojas() / todas).toBeCloseTo(0.28, 1);
    a.m.calidad("minima");
    expect(hojas()).toBeGreaterThan(todas * 0.18);
    expect(a.grupo.getObjectByName("rayos")?.visible).toBe(false);
  });

  it("en un equipo justo las hojas de los árboles también terminan en punta: contra la luna y el sol no queda ningún rombo", () => {
    const { grupo, m } = monte(390 / 844);
    m.calidad("minima");
    const g = (grupo.getObjectByName("ramitos") as InstancedMesh).geometry, pos = g.getAttribute("position"), a = new Vector3(), b = new Vector3(), c = new Vector3(), d = new Vector3();
    // Cada hoja son cuatro puntos: el tallo, los dos bordes y la punta.
    for (let i = 0; i + 3 < pos.count; i += 4) {
      [a, b, c, d].forEach((q, k) => q.fromBufferAttribute(pos, i + k));
      const largo = a.distanceTo(d), medio = b.clone().add(c).multiplyScalar(0.5);
      expect(b.distanceTo(c) / largo).toBeLessThan(0.5);
      expect(medio.distanceTo(d) / largo).toBeGreaterThan(0.62);
    }
  });

  it("no pesa más de lo que un celular dibuja: caras en la calidad alta y en la mínima", () => {
    const caras = (x: Group): number => {
      let n = 0;
      x.traverse((o) => { if (o instanceof Mesh) n += ((o.geometry.index?.count ?? o.geometry.getAttribute("position").count) / 3) * (o instanceof InstancedMesh ? o.count : 1); });
      return n;
    };
    for (const [cual, aspecto] of PANTALLAS) {
      const { grupo, m } = monte(aspecto);
      m.calidad("alta");
      expect(caras(grupo), cual).toBeLessThan(118_000);
      m.calidad("minima");
      expect(caras(grupo), cual).toBeLessThan(16_000);
    }
    for (const [g, tope] of [[geoVictoria(), 1000], [geoFlor(), 900], [geoPluma(), 400], [geoVictoria(true), 170], [geoFlor(true), 380]] as const) expect((g.index?.count ?? 0) / 3).toBeLessThan(tope);
  });

  it("la hoja de la fiesta va cerrada alrededor de los pies y toda mirando para arriba: ni un tajo entre los zapatos ni un lado oscuro", () => {
    const g = geoVictoria(false, true), pos = g.getAttribute("position"), nor = g.getAttribute("normal"), POR_RAYO = 9, rayos = (pos.count - 1) / POR_RAYO;
    expect((g.index?.count ?? 0) / 3).toBeLessThan(1000);
    for (let i = 0; i < pos.count; i++) if (Math.hypot(pos.getX(i), pos.getZ(i)) < 0.86) expect(nor.getY(i)).toBe(1);
    let cerrados = 0;
    for (let j = 0; j < POR_RAYO; j++) {
      const a = 1 + j, b = 1 + (rayos - 1) * POR_RAYO + j, hueco = Math.hypot(pos.getX(a) - pos.getX(b), pos.getZ(a) - pos.getZ(b));
      if (Math.hypot(pos.getX(a), pos.getZ(a)) < 0.7) expect(hueco).toBeLessThan(1e-6), cerrados++;
    }
    expect(cerrados).toBe(3);
  });

  it("el fondo es monte y no cerros: una línea pareja de copas, y cada tanto una palmera", () => {
    for (const [cual, aspecto] of PANTALLAS) {
      const { grupo } = monte(aspecto), telones = [...grupo.children].filter((o): o is Mesh => o instanceof Mesh && o.name === "fondo");
      expect(telones, cual).toHaveLength(2);
      for (const t of telones) {
        const pos = t.geometry.getAttribute("position"), lomo: number[] = [];
        // La franja va por pares: el pie en el suelo, y la punta de la copa.
        for (let i = 0; i + 1 < pos.count && pos.getY(i) === 0; i += 2) lomo.push(pos.getY(i + 1));
        expect(lomo.length).toBeGreaterThan(150);
        // En cada tramo del ancho de la pantalla, la altura de siempre es casi la misma: no sube ni baja una loma.
        const tramo = Math.floor(lomo.length / 12), medias = Array.from({ length: 12 }, (_, k) => lomo.slice(k * tramo, (k + 1) * tramo).reduce((a, b) => a + b, 0) / tramo);
        expect(Math.max(...medias) - Math.min(...medias), cual).toBeLessThan(0.16 * Math.max(...medias));
        // Y ninguna copa le saca más de un metro a otra.
        expect(Math.max(...lomo) - Math.min(...lomo), cual).toBeLessThan(1.5);
        let alta = 0;
        for (let i = 2 * lomo.length; i < pos.count; i++) alta = Math.max(alta, pos.getY(i));
        expect(alta - Math.max(...lomo), `${cual}: las palmeras asoman`).toBeGreaterThan(0.4);
      }
    }
  });

  it("de noche hay estrellas y luna, al amanecer no, y en el silencio se apaga la luz del monte", () => {
    const luces = crearLuces(1), m = armarMonte(new Group(), 1.78, 1, "oscuro", luces, basura());
    m.hora(0, 0, 1);
    const plena = luces.uLuna.value.clone(), bruma = luces.uBruma.value.clone();
    expect(m.delCielo.uLunaVa!.value).toBeGreaterThan(0.9);
    m.hora(0, 0, 0.6);
    expect(luces.uLuna.value.r).toBeCloseTo(plena.r * 0.6, 6);
    m.hora(1, 1, 1);
    expect(luces.uBruma.value.r).toBeGreaterThan(bruma.r * 3);
    expect(m.delCielo.uLunaVa!.value).toBe(0);
  });
});

describe("el ave", () => {
  const caja = (ave: ReturnType<typeof armarAve>): { x: number; y: number } => {
    const v = new Vector3();
    let x = 0, y = 0;
    ave.grupo.updateMatrixWorld(true);
    ave.grupo.traverse((o) => {
      if (!(o instanceof Mesh)) return;
      for (let p: Mesh["parent"] = o; p; p = p.parent) if (!p.visible) return;
      const pos = o.geometry.getAttribute("position");
      for (let i = 0; i < pos.count; i++) {
        v.fromBufferAttribute(pos, i).applyMatrix4(o.matrixWorld);
        x = Math.max(x, Math.abs(v.x));
        y = Math.max(y, v.y);
      }
    });
    return { x, y };
  };

  it("abre los ojos, mira y canta, y su coronilla es lo que se reserva para que ningún nombre la tape", () => {
    const ave = armarAve(crearLuces(1), basura()), v = new Vector3(), quieto = new Vector3();
    ave.poner(1, 1, 0, 0);
    ave.ojo(1, quieto);
    expect(quieto.x).toBeCloseTo(OJO.x * 1.03, 1);
    expect(quieto.y).toBeGreaterThan(0.75);
    expect(quieto.y).toBeLessThan(0.85);
    // Mira hacia un lado: los dos ojos giran con la cabeza.
    ave.poner(1, 1, 1, 0);
    ave.ojo(1, v);
    expect(Math.abs(v.x - quieto.x)).toBeGreaterThan(0.005);
    ave.poner(1, 0, 0, 1);
    expect(caja(ave).y).toBeLessThan(ave.corona(v).y + 0.03);
    // La cuenta que elige los nombres del turno usa la misma coronilla.
    ave.poner(1, 0, 0, 0);
    expect(ave.corona(v).y).toBeCloseTo(CORONA_AVE, 2);
  });

  it("cuando amanece se le ven las alas enteras y la cara: en el celular entra de punta a punta, y en una pantalla acostada el cartel nunca le tapa los ojos", () => {
    const ave = armarAve(crearLuces(1), basura()), v = new Vector3();
    const mira = (aspecto: number, alba: number, tau: number): { ancho: number; ojos: number } => {
      const h = 900, w = h * aspecto, c = camaraDe({ t: 40, entra: 9, canto: 0, calla: 0, casi: 1, va: 1, alba, tau }, aspecto), tam = tamanoDelAve(aspecto);
      ave.poner(40, 1, 0, 0, vueloDe(alba, aspecto));
      ave.grupo.updateMatrixWorld(true);
      const cae = (p: Vector3): { x: number; y: number } => enPantalla(c, w, h, p.x * ALTO_AVE * tam, p.y * ALTO_AVE * tam - HUNDIDO * tam, p.z * ALTO_AVE * tam)!;
      let ancho = 0;
      ave.grupo.traverse((o) => {
        if (!(o instanceof Mesh)) return;
        for (let p: Mesh["parent"] = o; p; p = p.parent) if (!p.visible) return;
        const pos = o.geometry.getAttribute("position");
        for (let i = 0; i < pos.count; i++) ancho = Math.max(ancho, Math.abs(cae(v.fromBufferAttribute(pos, i).applyMatrix4(o.matrixWorld)).x / (w / 2) - 1));
      });
      // Lo de arriba del ojo que queda más alto.
      return { ancho, ojos: Math.min(...[-1, 1].map((l) => { ave.ojo(l, v).y += OJO.r; return cae(v).y / h; })) };
    };
    for (const aspecto of [390 / 844, 360 / 800]) for (const alba of [0.6, 5.4, 8, 12]) expect(mira(aspecto, alba, alba > 2 ? alba - 2 : -1).ancho, `${aspecto.toFixed(2)} a los ${alba}`).toBeLessThan(1);
    // El cartel de quien ganó, con su sombra, llega hasta el 38 % del alto y cruza el medio: el ave pasa y se queda con los ojos por debajo.
    for (const aspecto of [16 / 9, 844 / 390, 1366 / 768]) for (let tau = 0.4; tau < 9; tau += 0.2) {
      const { ojos } = mira(aspecto, tau + 2, tau);
      expect(ojos, `${aspecto.toFixed(2)} a los ${tau.toFixed(1)}`).toBeGreaterThan(0.38);
      expect(ojos, `${aspecto.toFixed(2)} a los ${tau.toFixed(1)}`).toBeLessThan(0.46);
    }
  });

  it("es un pájaro y no un tronco con cara: el pico claro se ve con la boca cerrada y abierta, los dedos y la cola lo separan del palo, y dormido le asoma un hilo de ojo", () => {
    const ave = armarAve(crearLuces(1), basura()), v = new Vector3();
    /** Los puntos a la vista, en palos, con lo claros que son y cuánto tienen de amarillo. */
    const puntos = (): { x: number; y: number; z: number; claro: number; amarillo: number }[] => {
      const r: ReturnType<typeof puntos> = [];
      ave.grupo.updateMatrixWorld(true);
      ave.grupo.traverse((o) => {
        if (!(o instanceof Mesh) || !o.geometry.getAttribute("color")) return;
        for (let p: Mesh["parent"] = o; p; p = p.parent) if (!p.visible) return;
        const pos = o.geometry.getAttribute("position"), col = o.geometry.getAttribute("color");
        for (let i = 0; i < pos.count; i++) {
          v.fromBufferAttribute(pos, i).applyMatrix4(o.matrixWorld);
          r.push({ x: v.x, y: v.y, z: v.z, claro: (col.getX(i) + col.getY(i) + col.getZ(i)) / 3, amarillo: col.getX(i) - col.getZ(i) });
        }
      });
      return r;
    };
    for (const justa of [false, true]) {
      ave.justo(justa);
      for (const canta of [0, 1]) {
        ave.poner(1, 0, 0, canta);
        const p = puntos(), cara = p.filter((q) => Math.abs(q.x) < 0.04 && q.z > 0.17 && q.y > 0.68 && q.y < 0.86), pecho = p.filter((q) => Math.abs(q.x) < 0.06 && q.z > 0.08 && q.y > 0.5 && q.y < 0.65);
        const medio = pecho.reduce((s, q) => s + q.claro, 0) / pecho.length;
        expect(Math.max(...cara.map((q) => q.claro)), `pico, justa ${justa}, canta ${canta}`).toBeGreaterThan(1.6 * medio);
        // Abierta, también la mitad de abajo del pico es clara.
        if (canta) expect(Math.max(...p.filter((q) => Math.abs(q.x) < 0.03 && q.z > 0.2 && q.y > 0.6 && q.y < 0.68).map((q) => q.claro)), "abajo").toBeGreaterThan(1.3 * medio);
      }
      ave.poner(1, 0, 0, 0);
      const p = puntos();
      expect(Math.max(...p.filter((q) => Math.abs(Math.abs(q.x) - OJO.x) < 0.04 && q.y > 0.7).map((q) => q.amarillo)), "rendija").toBeGreaterThan(0.5);
      // La cola asoma por un costado del palo, más abajo que los pies.
      expect(p.some((q) => q.x < -0.17 && q.y > 0.05 && q.y < 0.2), "cola").toBe(true);
    }
  });

  it("vuela con la cabeza derecha y los ojos bien abiertos: ni el ceño fruncido ni la cara en el agua", () => {
    const ave = armarAve(crearLuces(1), basura()), a = new Vector3(), b = new Vector3(), q = new Quaternion();
    for (const aspecto of [16 / 9, 390 / 844]) for (let alba = 0.8; alba < 9; alba += 0.1) {
      ave.poner(40 + alba, 0.95, 0, 0, vueloDe(alba, aspecto));
      ave.grupo.updateMatrixWorld(true);
      ave.ojo(-1, a);
      ave.ojo(1, b);
      const cual = `${aspecto.toFixed(2)} a los ${alba.toFixed(1)}`;
      // Un ojo a la altura del otro.
      expect(Math.abs(a.y - b.y) / a.distanceTo(b), `${cual}: ladeada`).toBeLessThan(0.2);
      // Los ojos y los párpados están en la cabeza: los que se dibujan apuntan a la sala, sin mirar al piso.
      const ojos: Mesh[] = [];
      ave.grupo.traverse((o) => { if (o instanceof Mesh && (o.material as { uniforms?: object }).uniforms && "uAbre" in (o.material as { uniforms: object }).uniforms) ojos.push(o); });
      expect(ojos).toHaveLength(2);
      const mira = new Vector3(0, 0, 1).applyQuaternion(ojos[0]!.parent!.getWorldQuaternion(q));
      expect(Math.abs(mira.y), `${cual}: mira para abajo`).toBeLessThan(0.45);
      // De los párpados no queda ninguno a la vista: son lo único de la cabeza que se estira a lo alto.
      for (const o of ojos[0]!.parent!.children) if (o.scale.x === 1 && o.scale.y < 0.5) expect(o.visible, `${cual}: párpado`).toBe(false);
    }
  });

  it("en su rama cierra los ojos con sus párpados de plumas, también con las alas todavía abiertas", () => {
    const ave = armarAve(crearLuces(1), basura()), enSuRama = { ...vueloDe(0), alas: 0.5, posada: true };
    const parpados = (): number => {
      const ojos: Mesh[] = [];
      ave.grupo.traverse((o) => { if (o instanceof Mesh && "uAbre" in ((o.material as { uniforms?: object }).uniforms ?? {})) ojos.push(o); });
      return ojos[0]!.parent!.children.filter((o) => o.visible && o.scale.x === 1 && o.scale.y > 0.4 && o.scale.y < 0.6).length;
    };
    ave.poner(3, 0.5, 0, 0);
    const cerradas = parpados();
    expect(cerradas).toBeGreaterThan(0);
    ave.poner(3, 0.5, 0, 0, enSuRama);
    expect(parpados()).toBe(cerradas);
    ave.poner(3, 0.5, 0, 0, vueloDe(0.65));
    expect(parpados()).toBe(0);
  });

  it("toda la noche es una rama: las alas aparecen recién cuando amanece, y abiertas miden más del doble que ella", () => {
    const ave = armarAve(crearLuces(1), basura());
    ave.poner(3, 0, 0, 0);
    const cerrada = caja(ave).x;
    ave.poner(3, 1, 0, 0, vueloDe(0.65));
    expect(caja(ave).x).toBeGreaterThan(0.5);
    expect(caja(ave).x).toBeGreaterThan(1.4 * cerrada);
  });

  it("la textura de ruido es siempre la misma", () => {
    expect(texturaDeRuido(32).image.data).toEqual(texturaDeRuido(32).image.data);
  });
});

describe("la gente", () => {
  it("cada persona es la misma que en la lista, y quien no está en ella no inventa a nadie", () => {
    const nombres = ["Ana", "Beto", "Nora"];
    expect(clavesDeLaGente(nombres, 3)).toEqual(clavesDeLista(nombres));
    expect(clavesDeLaGente(nombres, 5).slice(3)).toEqual([null, null]);
  });

  it("con una lista larguísima no se frena mirando a todos: cada quien sigue siendo el suyo por su nombre", () => {
    const muchos = Array.from({ length: 2000 }, (_, i) => `Persona ${i + 1}`), antes = performance.now(), c = clavesDeLaGente(muchos, 12);
    expect(performance.now() - antes).toBeLessThan(150);
    expect(c).toHaveLength(12);
    expect(c.every((q) => q !== null)).toBe(true);
    expect(clavesDeLaGente(muchos, 12)).toEqual(c);
  });

  it("con mucha gente quieta casi nadie se vuelve a posar en cada cuadro, y quien se mueve sí", () => {
    const quieta: PersonaPuesta = { x: 0, y: 0, z: 0, alto: 6, giro: 0, aire: -1, cabecea: 0, susto: 0, alivio: 0, busca: 0, alerta: false, sueno: 1, duerme: 0, festeja: 0, gana: 0, luz: 0, penumbra: 0 }, n = 40;
    const posadasEn = (cuantas: number, p: PersonaPuesta): number => {
      const B = new Basura(), g = armarGente(new Group(), clavesDeLaGente(Array.from({ length: cuantas }, (_, i) => `Persona ${i + 1}`), cuantas), "muylejos", B);
      for (let k = 0; k < 60; k++) for (let i = 0; i < cuantas; i++) g.poner(i, p, 5 + k / 60);
      const r = g.posadas;
      B.vaciar();
      return r;
    };
    // En un segundo, a cada quien se lo mueve unas veces y no sesenta.
    expect(posadasEn(n, quieta)).toBeLessThan(n * 25);
    expect(posadasEn(n, quieta)).toBeGreaterThan(n * 4);
    expect(posadasEn(n, { ...quieta, sueno: 0, duerme: 1 })).toBeLessThan(n * 25);
    expect(posadasEn(n, { ...quieta, cabecea: 0.4 })).toBe(n * 60);
    // Con pocos, todos en cada cuadro.
    expect(posadasEn(8, quieta)).toBe(8 * 60);
  });

  it("la figura liviana mide lo mismo que la de vinilo, pisa en el mismo lugar y cuesta una miga", () => {
    for (const [cuantas, tope] of [[12, 270], [60, 160], [1000, 80]] as const) {
      const g = geoFigura(corteDe(cuantas)), pos = g.getAttribute("position"), parte = g.getAttribute("parte");
      let alto = 0, pie = 9;
      // Los brazos, el ala del gorro y la melena los lleva a su lugar el sombreador: acá se miran la cabeza, el cuerpo y las piernas.
      for (let i = 0; i < pos.count; i++) if (![2, 3, 4, 5].includes(parte.getX(i))) {
        alto = Math.max(alto, pos.getY(i));
        pie = Math.min(pie, pos.getY(i));
      }
      expect(alto, `con ${cuantas}`).toBeGreaterThan(ALTO * 0.97);
      expect(alto, `con ${cuantas}`).toBeLessThan(ALTO * 1.05);
      expect(pie).toBeLessThan(0.5);
      expect(g.index!.count / 3, `con ${cuantas}`).toBeLessThan(tope);
      for (let i = 0; i < g.index!.count; i++) expect(g.index!.getX(i)).toBeLessThan(pos.count);
    }
  });

  it("la figura liviana lleva los colores de esa persona, nadie es igual a todos, y quien gana queda de oro", () => {
    const claves = clavesDeLaGente(["Ana Vargas", "Beto Rocha", "Nora Lima", "Hugo Salas", "Rosa Choque", "Pablo Arce"], 6).map((c) => c!), B = basura(), f = crearFiguras(claves, claves.map(() => 1), crearLuces(1), B), g = f.malla.geometry, de = (n: string, i: number): string => Array.from({ length: 4 }, (_, k) => (g.getAttribute(n).array as Float32Array)[4 * i + k]).join();
    expect(new Set(claves.map((_, i) => de("pinta", i) + de("pinta2", i))).size).toBe(6);
    const antes = de("pinta", 2), otra = de("pinta", 1);
    f.dorar(2);
    expect(de("pinta", 2)).not.toBe(antes);
    expect(de("pinta", 1)).toBe(otra);
  });

  it("quien eligió el pelo atado no lo lleva suelto en la figura liviana, y quien lo eligió largo sí", () => {
    const antes = VESTIDOR.viste, sola = claveSola("Ana Vargas")!;
    const cae = (peinado: string): number => {
      const codigo = escribir({ ...NADA, gorro: CATALOGO.gorro.indexOf("gorra") + 1, peinado: CATALOGO.peinado.indexOf(peinado) + 1 });
      Object.assign(VESTIDOR, enchufe(sola, codigo));
      const f = crearFiguras([[sola, "", codigo].join(SEPARADOR) as Clave], [1], crearLuces(1), basura());
      return Math.floor((f.malla.geometry.getAttribute("pinta2").array as Float32Array)[3]! / 256) % 4;
    };
    try {
      expect(cae("atado")).toBe(0);
      expect(cae("largo")).toBe(2);
    } finally {
      Object.assign(VESTIDOR, { viste: antes, lista: undefined });
    }
  });

  it("con la figura liviana también se duerme de costado, y la llama queda en su mecha", () => {
    const g = armarFiguras(new Group(), clavesDeLaGente(["Ana", "Beto"], 2), crearLuces(1), basura()), p: PersonaPuesta = { x: 3, y: 1, z: 2, alto: 6, giro: 0, aire: -1, cabecea: 0, susto: 0, alivio: 0, busca: 0, alerta: false, sueno: 0, duerme: 0, festeja: 0, gana: 0, luz: 0, penumbra: 0 }, v = new Vector3(), m = new Matrix4();
    g.poner(0, p, 3);
    g.mecha(0, v);
    // La vela, en las manos: adelante del pecho.
    expect(v.y).toBeGreaterThan(1 + 0.3 * 6);
    expect(v.y).toBeLessThan(1 + 0.75 * 6);
    expect(v.z).toBeGreaterThan(2);
    g.poner(0, { ...p, duerme: 1 }, 3);
    g.mecha(0, v);
    expect(v.y).toBeLessThan(1 + 0.5 * 6);
    // Las manos en alto, donde cae la pluma, quedan arriba de la cabeza.
    g.poner(0, { ...p, gana: 1 }, 3);
    g.manos(0, m);
    expect(m.elements[13]).toBeGreaterThan(1 + 6);
  });

  it("todos bostezan parecido: a cada quien le toca un rato, y nadie pasa la noche bostezando", () => {
    const cuanto = Array.from({ length: 40 }, (_, i) => {
      let s = 0;
      for (let t = 0; t < 60; t += 0.1) s += gestoDeSueno(i, t).bosteza + gestoDeSueno(i, t).frota;
      return s / 600;
    });
    expect(Math.min(...cuanto)).toBeGreaterThan(0.1);
    expect(Math.max(...cuanto)).toBeLessThan(0.3);
    expect(random).not.toHaveBeenCalled();
  });
});
