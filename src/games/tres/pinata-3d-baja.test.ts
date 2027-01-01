import { InstancedMesh, Mesh, PerspectiveCamera, Scene, Vector3 } from "three";
import { describe, expect, it, vi } from "vitest";
import { clave, SEPARADOR } from "../../personajes/clave";
import { semilla } from "../../personajes/semilla";
import { todoQuieto } from "../../prueba-todo-quieto";
import type { Nivel3D } from "./calidad";
import { aplicarPose, type Pose3D } from "./camara";
import { HECHOS, suyas, traerlas, type AMedida } from "./gente/a-medida";
import { moldesGuardados } from "./gente/gente";
import { Basura, type Motor3D } from "./motor";
import { fabricaPinata } from "./pinata-3d";
import type { EntradaPinata } from "./pinata-3d-tipos";

/**
 * Lo que ve la sala si la compu se cansa a mitad de la piñata: baja el detalle, y quien estaba en el patio sigue en el patio, en su lugar y
 * con su ropa.
 */

/** A quiénes se movió de la gente sentada, y cuántas veces se posó a alguien en todo el patio. */
const movidos = vi.hoisted(() => ({ sentados: new Map<number, number>(), veces: 0 }));
vi.mock("./gente/gente", async (original) => {
  const real = await original<typeof import("./gente/gente")>();
  return { ...real, posar: (...a: Parameters<typeof real.posar>) => {
    movidos.veces++;
    if (a[0].malla.name === "gente") movidos.sentados.set(a[3] ?? 0, (movidos.sentados.get(a[3] ?? 0) ?? 0) + 1);
    real.posar(...a);
  } };
});

/** Un motor sin WebGL al que se le puede bajar la calidad en el medio, como hace el gobernador. */
function motorDePrueba(nivel: Nivel3D): { motor: Motor3D; bajar(a: Nivel3D): void } {
  const escena = new Scene(), camara = new PerspectiveCamera(), v = new Vector3();
  const con = (a: Nivel3D): Motor3D["ajustes"] => ({ nivel: a, pixelRatio: 1, sombras: "no", particulas: a === "minima" ? 0.1 : 0.25, antialias: false });
  let W = 1, H = 1, ajustes = con(nivel);
  const motor = {
    escena, camara, basura: new Basura(), tema: "claro", auditoria: null,
    get ajustes() { return ajustes; },
    renderer: { capabilities: { getMaxAnisotropy: () => 1 }, info: { render: { calls: 0, triangles: 0 } } },
    alCambiarNivel: () => {},
    proyectar(x: number, y: number, z: number) {
      v.set(x, y, z).project(camara);
      return { x: ((v.x + 1) / 2) * W, y: ((1 - v.y) / 2) * H, z: v.z };
    },
    cuadro(e: { w: number; h: number }, _perfil: unknown, dibujar: (mapa: never, pose: Pose3D) => void) {
      const pose: Pose3D = { pos: [0, 0, 10], mira: [0, 0, 0], fov: 0.6, giro: 0 };
      [W, H] = [e.w, e.h];
      dibujar({} as never, pose);
      aplicarPose(camara, pose, e.w / Math.max(1, e.h));
      camara.updateMatrixWorld();
      escena.updateMatrixWorld(true);
    },
  } as unknown as Motor3D;
  return { motor, bajar: (a) => void (ajustes = con(a)) };
}

const ANCHA = [1366, 768] as const, PARADA = [390, 844] as const;
const PASE = 7, DESDE = 14, ABRE = 16, CARTEL = 18.2, GANA = 3, ULTIMA = 41;
const lista = (n: number): string[] => Array.from({ length: n }, (_, i) => `Persona ${i + 1}`);

/** Un cuadro a la hora `t`: empieza pegando la primera, a los 7 segundos le cae su dulce y sigue la sexta, y al final quedan dos. */
function entrada(t: number, nombres: readonly string[], [w, h]: readonly [number, number] = ANCHA): EntradaPinata {
  const k = h / 720, R = Math.min(h * 0.13, w * 0.12), piso = h - 0.2 * h - 58 * k, abierta = t >= ABRE, ultima = Math.min(ULTIMA, nombres.length - 1), quedan = [GANA, ultima];
  const sale = nombres.map((_, i) => (i === 0 ? PASE : quedan.includes(i) || i === 5 || t < 4 + i * 0.15 ? -1 : 4 + i * 0.15)).map((s) => (t < s ? -1 : s)), llega = sale.map((s) => (s < 0 ? -1 : s + 0.6));
  const luz = (estrella: boolean, quien: number): EntradaPinata["ronda"]["luces"][number] => ({ estrella, llega: CARTEL, para: t >= CARTEL - 0.3 ? quien : -1 });
  return {
    t, w, h, u: k, cam: { x: w / 2, y: piso - 140 * k, zoom: 1.15, rot: 0, sacudonX: 0, sacudonY: 0 }, fase: t >= CARTEL ? "crown" : abierta ? "break" : "hits",
    mundo: { piso, R, k, ks: k * (w > h ? 1.2 : 1), top: 40 * k, restY: piso - 215 * k },
    olla: { x: w / 2, y: piso - 215 * k, rot: 0, escX: 1, escY: 1, ver: !abierta, grietas: 4 }, cuerda: { x: w / 2, y: -200 * k },
    chico: { busca: w / 2, vueltas: 3, inclina: 0, mareo: 0, paso: 0, amp: 0, golpe: null },
    ronda: {
      nombres, colores: nombres.map(() => 0xe93d9c), pega: 0, pases: [{ at: PASE, de: 0, a: 5 }], estrellas: 1, sale, llega, faltan: t >= DESDE ? quedan : null, desde: DESDE, corren: abierta ? quedan : [],
      luces: abierta ? [luz(true, GANA), luz(false, ultima)] : [], ritmo: 1, asoma: null,
    },
    golpes: [], rotura: abierta ? t - ABRE : -1, corona: t - CARTEL,
  };
}

const vistaCon = (nivel: Nivel3D, veniaDe?: Nivel3D) => {
  const m = motorDePrueba(nivel), vista = fabricaPinata(m.motor, { tema: "claro", auditar: false, veniaDe });
  /** La malla de la gente sentada. */
  const publico = (): Mesh => m.motor.escena.getObjectByName("gente") as Mesh;
  return { ...m, vista, publico, soltar: () => (vista.destruir(), m.motor.basura.vaciar()) };
};
type Vista = ReturnType<typeof vistaCon>;
/** Dónde se ve a cada persona de la lista, o null si no está. */
const patio = ({ vista }: Vista, nombres: readonly string[]) => nombres.map((_, i) => vista.dondeEsta(i));
/** Quiénes no están, o están en otro lugar, comparando dos patios. */
const cambiaron = (a: ReturnType<typeof patio>, b: ReturnType<typeof patio>): number[] => a.flatMap((p, i) => (JSON.stringify(p) === JSON.stringify(b[i]) ? [] : [i]));
const cuantas = (v: Vista, nombres: readonly string[]): number => patio(v, nombres).filter(Boolean).length;

describe("si la compu se cansa a mitad de la piñata", () => {
  it.each([[60, ANCHA], [24, ANCHA], [60, PARADA]] as const)("con %i personas a %j, siguen las mismas y en los mismos lugares hasta el final", (n, pantalla) => {
    const nombres = lista(n), cansada = vistaCon("alta"), entera = vistaCon("alta"), en = (t: number) => entrada(t, nombres, pantalla);
    for (const v of [cansada, entera]) v.vista.frame(en(5));
    const alEmpezar = patio(cansada, nombres), gente = cansada.publico().uuid;
    expect(alEmpezar.filter(Boolean).length).toBeGreaterThan(pantalla === ANCHA ? n - 1 : 17);
    for (const [t, nivel] of [[5, "media"], [6, "baja"], [PASE + 0.8, "baja"], [9, "minima"], [DESDE + 1, "minima"], [ABRE + 1, "minima"], [CARTEL + 1, "minima"]] as const) {
      cansada.bajar(nivel);
      for (const v of [cansada, entera]) v.vista.frame(en(t));
      expect(cambiaron(patio(cansada, nombres), patio(entera, nombres)), `a los ${t} s, en ${nivel}`).toEqual([]);
      if (t === 5) expect(cambiaron(patio(cansada, nombres), alEmpezar)).toEqual([]);
      // La misma malla: nadie se volvió a armar, así que cada quien sigue con su ropa.
      expect(cansada.publico().uuid, `a los ${t} s`).toBe(gente);
    }
    for (const v of [cansada, entera]) v.soltar();
  });

  it("lo que baja es el detalle: se dibuja mucho menos, y en ese cuadro no se moldea nada", () => {
    const nombres = lista(60), v = vistaCon("alta"), triangulos = (): number => v.publico().geometry.drawRange.count / 3;
    for (let t = 0; t < 5; t += 1 / 30) v.vista.frame(entrada(t, nombres));
    const antes = triangulos(), moldes = moldesGuardados();
    v.bajar("media");
    v.vista.frame(entrada(5, nombres));
    const enMedia = triangulos();
    v.bajar("minima");
    v.vista.frame(entrada(5.1, nombres));
    expect(moldesGuardados()).toBe(moldes);
    expect(enMedia).toBeLessThan(antes * 0.6);
    expect(triangulos()).toBeLessThan(enMedia);
    v.soltar();
  });

  it.each(["alta", "media", "baja"] as const)("en %s, el primer cuadro arma solo lo que se ve, y lo de por si baja va de a una pieza por cuadro", (nivel) => {
    const nombres = lista(60), v = vistaCon(nivel);
    v.vista.frame(entrada(1, nombres));
    const geo = v.publico().geometry, puntos = geo.getAttribute("position"), dibujados = new Set(Array.from({ length: geo.drawRange.count }, (_, i) => geo.index!.getX(i)));
    // Algunos puntos de los moldes no los usa ningún triángulo: lo que no puede haber es otra versión de nadie.
    expect(puntos.count).toBeLessThan(dibujados.size * 1.1);
    const alEmpezar = moldesGuardados();
    let antes = alEmpezar;
    for (let q = 1; q < 200; q++) {
      v.vista.frame(entrada(1 + q / 100, nombres));
      const ahora = moldesGuardados();
      expect(ahora - antes).toBeLessThanOrEqual(1);
      antes = ahora;
    }
    expect(antes).toBeGreaterThan(alEmpezar + 5);
    // Con el show andando no se vuelve a subir nada mientras la calidad no baje.
    expect(geo.getAttribute("position") === puntos).toBe(true);
    v.soltar();
  });

  it("si baja antes de que esté todo listo, igual siguen todas", () => {
    const nombres = lista(60), v = vistaCon("alta");
    v.vista.frame(entrada(5, nombres));
    const antes = patio(v, nombres);
    v.bajar("baja");
    v.vista.frame(entrada(5, nombres));
    expect(cambiaron(patio(v, nombres), antes)).toEqual([]);
    v.soltar();
  });

  it("si baja en el final, quienes están en el medio se siguen viendo con más detalle que los del fondo", () => {
    const nombres = lista(60), fin = vistaCon("alta"), triangulos = (x: Vista): number => x.publico().geometry.drawRange.count;
    for (const t of [5, DESDE + 0.5, ABRE + 1]) fin.vista.frame(entrada(t, nombres));
    fin.bajar("minima");
    fin.vista.frame(entrada(ABRE + 1.1, nombres));
    // Con la misma gente sentada en su versión más simple, lo que sobra es de las dos que quedan.
    const otra = vistaCon("alta");
    otra.vista.frame(entrada(5, nombres));
    otra.bajar("minima");
    otra.vista.frame(entrada(5.1, nombres));
    expect(triangulos(fin)).toBeGreaterThan(triangulos(otra));
    for (const x of [fin, otra]) x.soltar();
  });

  it.each(["media", "baja", "minima"] as const)("quienes llegan al medio se ven igual de bien si bajó a %s mucho antes que si baja en ese momento", (nivel) => {
    const nombres = lista(60), triangulos = (x: Vista): number => x.publico().geometry.drawRange.count;
    const hasta = (baja: number): Vista => {
      const x = vistaCon("alta");
      for (const t of [5, 6, DESDE + 0.5, ABRE + 1, ABRE + 1.1]) {
        if (t === baja) x.bajar(nivel);
        x.vista.frame(entrada(t, nombres));
      }
      return x;
    };
    const temprano = hasta(6), tarde = hasta(ABRE + 1.1);
    expect(triangulos(temprano)).toBe(triangulos(tarde));
    for (const x of [temprano, tarde]) x.soltar();
  });

  it("quien pega y quien entra tarde también bajan de detalle, y todo el patio junto pesa poco", () => {
    const nombres = lista(60), v = vistaCon("alta");
    /** Cuántos triángulos lleva la malla de cada quien que está a la vista: la gente sentada, y quienes pegan. */
    const mallas = (): number[] => {
      const salida: number[] = [];
      v.motor.escena.traverseVisible((o) => { if (o instanceof Mesh && o.geometry.getAttribute("quien") && (o.name === "gente" || o.userData.figura === "chico")) salida.push(o.geometry.drawRange.count / 3); });
      return salida.sort((a, b) => a - b);
    }, suma = (l: number[]): number => l.reduce((s, x) => s + x, 0);
    v.vista.frame(entrada(PASE + 0.5, nombres));
    const antes = mallas();
    expect(antes[0]).toBeGreaterThan(5000);
    v.bajar("baja");
    v.vista.frame(entrada(PASE + 0.6, nombres));
    const enBaja = mallas();
    expect(enBaja).toHaveLength(antes.length);
    expect(enBaja[0]).toBeLessThan(2500);
    expect(suma(enBaja)).toBeLessThan(80_000);
    v.bajar("minima");
    v.vista.frame(entrada(PASE + 0.7, nombres));
    expect(suma(mallas())).toBeLessThan(68_000);
    v.soltar();
  });

  /** Un segundo de juego, y cuántas veces se movió cada quien de la gente sentada. */
  const CUADROS = 24, unSegundo = (v: Vista, nombres: readonly string[], desde: number): void => {
    v.vista.frame(entrada(desde, nombres));
    movidos.veces = 0;
    movidos.sentados.clear();
    for (let q = 1; q <= CUADROS; q++) v.vista.frame(entrada(desde + q / CUADROS, nombres));
  };
  it.each([["baja", 20], ["minima", 12]] as const)("en %s, mover a las sesenta pide menos del doble que mover a las %i que quedaban antes, y nadie queda duro", (nivel, quedaban) => {
    const nombres = lista(60), v = vistaCon("alta");
    v.vista.frame(entrada(5, nombres));
    v.bajar(nivel);
    for (const desde of [5.1, 8, 13]) {
      unSegundo(v, nombres, desde);
      // Sin contar a quien pega y a quien ya pegó, que se mueven siempre.
      expect(movidos.veces / CUADROS - 2, `desde los ${desde} s`).toBeLessThan(quedaban * 2);
      // En un segundo se movieron todas las que están en su lugar: las sesenta, menos quien pega y quien ya pegó.
      expect(movidos.sentados.size, `desde los ${desde} s`).toBe(desde < PASE ? 59 : 58);
    }
    v.soltar();
  });

  it.each([["baja", 20, 15], ["minima", 12, 12]] as const)("en %s, las %i de adelante festejan en cada cuadro, y las de atrás, %i veces por segundo", (nivel, adelante, veces) => {
    const nombres = lista(60), v = vistaCon("alta");
    v.vista.frame(entrada(5, nombres));
    v.bajar(nivel);
    unSegundo(v, nombres, CARTEL + 0.5);
    expect(movidos.sentados.size).toBe(58);
    for (const [j, n] of movidos.sentados) expect(n, `la persona ${j}`).toBeGreaterThanOrEqual(j < adelante ? CUADROS : veces);
    expect(movidos.veces / CUADROS).toBeLessThan(48);
    v.soltar();
  });

  it.each([["baja", 60, "baja"], ["minima", 60, "minima"], ["alta", 12, "minima"], ["alta", 20, "baja"]] as const)("si empezó en %s con %i personas y está en %s, no hay gente de más y todas se mueven en cada cuadro", (empezo, n, nivel) => {
    const nombres = lista(n), v = vistaCon(empezo);
    v.vista.frame(entrada(5, nombres));
    v.bajar(nivel);
    for (const desde of [5.1, 11, CARTEL + 0.5]) {
      unSegundo(v, nombres, desde);
      expect(movidos.sentados.size).toBeGreaterThan(8);
      for (const [j, veces] of movidos.sentados) expect(veces, `la persona ${j}, desde los ${desde} s`).toBe(CUADROS);
    }
    v.soltar();
  });

  it("con todo el detalle y en media, todas se mueven en cada cuadro", () => {
    const nombres = lista(24), v = vistaCon("alta");
    for (const nivel of ["alta", "media"] as const) {
      v.bajar(nivel);
      v.vista.frame(entrada(5, nombres));
      movidos.sentados.clear();
      v.vista.frame(entrada(5 + 1 / 60, nombres));
      expect(movidos.sentados.size).toBe(23);
    }
    v.soltar();
  });

  it("el dulce de quien descansa sigue en sus manos: se mueve cuando se mueve su dueño, y no antes", () => {
    const nombres = lista(60), v = vistaCon("alta"), T = 13.2, dulces = (): string[] => {
      const salida: string[] = [];
      v.motor.escena.traverse((o) => { if (o instanceof InstancedMesh && o.name === "dulces") for (let i = 0; i < o.count; i++) salida.push(Array.from(o.instanceMatrix.array.slice(16 * i, 16 * i + 16)).join()); });
      return salida;
    };
    v.vista.frame(entrada(5, nombres));
    v.bajar("minima");
    v.vista.frame(entrada(T, nombres));
    let antes = dulces();
    expect(antes.length).toBeGreaterThan(50);
    for (let q = 1; q < 12; q++) {
      movidos.sentados.clear();
      v.vista.frame(entrada(T + q / 24, nombres));
      const ahora = dulces(), corridos = ahora.filter((x, i) => x !== antes[i]).length;
      expect(ahora.length).toBe(antes.length);
      // Quien ya pegó también lleva el suyo, y ese se mueve siempre.
      expect(corridos).toBeLessThanOrEqual(movidos.sentados.size + 1);
      antes = ahora;
    }
    v.soltar();
  });

  it.each([60, 40, 24])("en la mínima y con %i personas, la mistura vuela igual sobre quien ganó", (n) => {
    const nombres = lista(n), v = vistaCon("alta"), papelitos = (): number => {
      let cuantos = 0;
      v.motor.escena.traverse((o) => { if (o instanceof InstancedMesh && o.name === "mistura") cuantos += o.count; });
      return cuantos;
    };
    v.vista.frame(entrada(5, nombres));
    v.bajar("minima");
    v.vista.frame(entrada(CARTEL - 0.1, nombres));
    expect(papelitos()).toBe(0);
    let mas = 0;
    // Antes de que empiece a quedar en el piso, que es a los 1,2 segundos del golpe.
    for (let t = 0.4; t < 1.2; t += 0.1) { v.vista.frame(entrada(CARTEL + t, nombres)); mas = Math.max(mas, papelitos()); }
    expect(mas).toBeGreaterThan(20);
    expect(mas).toBeLessThanOrEqual(42);
    v.soltar();
  });

  it("al girar la pantalla y volver, están las mismas del principio", () => {
    const nombres = lista(60), v = vistaCon("alta");
    v.vista.frame(entrada(5, nombres));
    const antes = patio(v, nombres);
    v.bajar("minima");
    v.vista.frame(entrada(5, nombres, PARADA));
    expect(cuantas(v, nombres)).toBe(19);
    v.vista.frame(entrada(5, nombres));
    expect(cambiaron(patio(v, nombres), antes)).toEqual([]);
    v.soltar();
  });
});

describe("en una pantalla parada, el lugar de quien ya tiene su dulce pasa a quien espera, a la vista de todos", () => {
  const W = PARADA[0], nombres = lista(60), en = (t: number) => entrada(t, nombres, PARADA);
  /** El show desde `desde` hasta `hasta`, cuadro por cuadro. */
  const correr = (v: Vista, desde: number, hasta: number, mira: (t: number) => void = () => {}): void => { for (let q = Math.round(desde * 60); q <= Math.round(hasta * 60); q++) { v.vista.frame(en(q / 60)); mira(q / 60); } };

  it.each(["alta", "media", "baja", "minima"] as const)("en %s, nadie aparece ni desaparece adentro de la pantalla, y a nadie se lo ve saltar de un lugar a otro", (nivel) => {
    const v = vistaCon(nivel), estuvieron = new Set<number>();
    let antes: ReturnType<typeof patio> | null = null, cabian = 0;
    correr(v, 3.5, ABRE - 0.1, (t) => {
      // La compu se cansa en el medio, y es lo mismo.
      if (nivel === "media" && t === 7) v.bajar("minima");
      const ahora = patio(v, nombres), adentro = (p: (typeof ahora)[number]): boolean => !!p && p.x > 0 && p.x < W;
      ahora.forEach((p, i) => {
        if (adentro(p)) estuvieron.add(i);
        if (!antes) return;
        const q = antes[i] ?? null;
        if (!p || !q) expect(adentro(p) || adentro(q), `la persona ${i}, a los ${t.toFixed(2)} s`).toBe(false);
        else expect(Math.hypot(p.x - q.x, p.pie - q.pie), `la persona ${i}, a los ${t.toFixed(2)} s`).toBeLessThan(36);
      });
      antes = ahora;
      cabian = Math.max(cabian, ahora.filter(adentro).length);
    });
    const caben = { alta: 19, media: 19, baja: 15, minima: 10 }[nivel];
    expect(cabian).toBeLessThanOrEqual(caben + 1);
    expect(estuvieron.size).toBeGreaterThan(caben + 5);
    v.soltar();
  });

  it("cuando ya quedan menos de las que entran, se ve a la mayoría de las que siguen, y sin los relevos no", () => {
    const v = vistaCon("alta"), T = 11.6;
    correr(v, 3.5, T);
    const { sale } = en(T).ronda, siguen = nombres.flatMap((_, i) => ((sale[i] as number) < 0 ? [i] : [])), ve = patio(v, nombres), alEmpezar = vistaCon("alta");
    alEmpezar.vista.frame(en(3.5));
    const estaban = patio(alEmpezar, nombres);
    expect(siguen.length).toBeLessThan(18);
    // En esta prueba los dulces caen sin parar, de a seis por segundo. En el juego, con cada palo.
    expect(2 * siguen.filter((i) => !ve[i]).length).toBeLessThanOrEqual(siguen.length);
    expect(2 * siguen.filter((i) => !estaban[i]).length).toBeGreaterThan(siguen.length);
    for (const x of [v, alEmpezar]) x.soltar();
  });

  it("si en el medio se pierde la placa, baja la calidad o gira la pantalla y vuelve, están las mismas y en los mismos lugares", () => {
    const seguida = vistaCon("alta"), girada = vistaCon("alta"), horas = [6.2, 9.1, 11.3];
    correr(seguida, 3.5, 5);
    correr(girada, 3.5, 5);
    for (const hasta of horas) {
      correr(seguida, 5, hasta);
      const esta = patio(seguida, nombres), otra = vistaCon("baja", "media");
      girada.vista.frame(entrada(hasta - 0.5, nombres));
      girada.vista.frame(en(hasta));
      otra.vista.frame(en(hasta));
      expect(cambiaron(patio(girada, nombres), esta), `al girar, a los ${hasta} s`).toEqual([]);
      expect(cambiaron(patio(otra, nombres), esta), `sin la placa, a los ${hasta} s`).toEqual([]);
      otra.soltar();
    }
    for (const v of [seguida, girada]) v.soltar();
  });

  it("no mueve ni rearma a quienes ya estaban, y si toda la gente entra, nadie se va", () => {
    const v = vistaCon("alta"), pocas = vistaCon("alta"), quince = lista(15), malla = (() => { v.vista.frame(en(3.5)); return v.publico().uuid; })();
    correr(v, 3.5, 11);
    expect(v.publico().uuid).toBe(malla);
    for (const t of [3.5, 6, 9, 13]) pocas.vista.frame(entrada(t, quince, PARADA));
    expect(cuantas(pocas, quince)).toBe(15);
    for (const x of [v, pocas]) x.soltar();
  });
});

describe("si se pierde la placa de video y la vista se arma otra vez", () => {
  it("en el mismo show siguen las mismas personas, con el detalle de la calidad nueva", () => {
    const nombres = lista(60), v = vistaCon("alta");
    v.vista.frame(entrada(5, nombres));
    const antes = patio(v, nombres);
    v.bajar("media");
    v.vista.frame(entrada(5, nombres));
    v.soltar();
    const otra = vistaCon("baja", "media"), sola = vistaCon("alta");
    for (const x of [otra, sola]) x.vista.frame(entrada(5, nombres));
    expect(cambiaron(patio(otra, nombres), antes)).toEqual([]);
    expect(otra.publico().geometry.drawRange.count).toBeLessThan(sola.publico().geometry.drawRange.count);
    for (const x of [otra, sola]) x.soltar();
  });

  it("un show nuevo con la misma lista se arma con lo que aguanta el equipo ese día", () => {
    const nombres = lista(60), v = vistaCon("alta");
    v.vista.frame(entrada(5, nombres));
    v.soltar();
    const nuevo = vistaCon("baja");
    nuevo.vista.frame(entrada(5, nombres));
    expect(cuantas(nuevo, nombres)).toBe(21);
    nuevo.soltar();
  });
});

// Va al final: después de bajar una vez, las formas propias ya están para todo el archivo.
it("si las formas propias de alguien llegan con el show andando, lo de por si baja también se prepara con las suyas", async () => {
  const QUIEN = "Zoila Prueba", tabla = HECHOS as Record<number, AMedida>, marca = semilla(`a medida ${clave(QUIEN)!.split(SEPARADOR)[0]}`);
  tabla[marca] = Object.values(HECHOS)[0]!;
  try {
    expect(suyas()).toBeUndefined();
    const nombres = lista(24).map((n, i) => (i === 7 ? QUIEN : n)), v = vistaCon("alta");
    let q = 0;
    const cuadros = (): void => { for (const hasta = q + 150; q < hasta; q++) v.vista.frame(entrada(1 + q / 200, nombres)); };
    cuadros();
    expect(await traerlas()).toBe(true);
    await todoQuieto();
    cuadros();
    const moldes = moldesGuardados();
    for (const nivel of ["media", "minima"] as const) {
      v.bajar(nivel);
      v.vista.frame(entrada(5, nombres));
      expect(moldesGuardados(), nivel).toBe(moldes);
    }
    v.soltar();
  } finally {
    delete tabla[marca];
  }
});
