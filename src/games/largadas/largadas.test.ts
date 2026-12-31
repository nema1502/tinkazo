import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Caja3D } from "../tres/caja";
// Baja antes de vigilar el azar: three.js le pone un identificador a cada cosa que arma al cargarse.
import "../tres/toborochi-3d-moldes";
import type { ArmarLargada, Largada, Zona } from "./tipos";

/**
 * Las largadas de la vitrina (#626), con la vista 3D de cada juego reemplazada por una que anota lo que recibe: nadie avanza,
 * nadie toca a nadie, no hay ganador ni golpe, y con la misma hora sale lo mismo. Cómo se ve lo mira el auditor en Chrome.
 */

let recibido: Record<string, unknown>[] = [];
/** Dónde dice la vista que cayó cada figura. */
const QUIETA = (i: number): { x: number; y: number; alto: number } => ({ x: 60 + i * 30, y: 60, alto: 40 });
let pantalla = QUIETA;
/** Con qué se arma de a partes, en las pruebas que lo miran. */
let prepara: ((e: Record<string, unknown>) => Promise<void>) | null = null;
/** Con qué error falla al dibujar. */
let noDibuja: Error | null = null;
const vistaFalsa = () => ({
  frame: (e: Record<string, unknown> & { puente?: { aPantalla?: unknown } }) => {
    if (noDibuja) throw noDibuja;
    if (e.puente) e.puente.aPantalla = (p: { x: number; y: number }, alto = 0) => ({ x: 180 + p.x * 60, y: 100 + p.y * 40 - alto * 60 });
    recibido.push(structuredClone({ ...e, puente: null, encajar: null }));
  },
  pantallaDe: (i: number) => pantalla(i),
  destruir: () => undefined,
  ...(prepara ? { preparar: prepara } : {}),
});
/** La cara nueva: si va, de quiénes ya está hecho el muñeco y a quiénes se les pidió. */
let mundo = false, hechos = new Set<string>(), pedidas: (string | null)[][] = [];
vi.mock("../cara", async (real) => ({ ...(await real<typeof import("../cara")>()), conMundo: () => mundo }));
vi.mock("../../personajes/retrato", async (real) => ({
  ...(await real<typeof import("../../personajes/retrato")>()),
  hayRetratos: () => true,
  retratoListo: (k: string | null) => (k !== null && hechos.has(k) ? {} : null),
  pedirRetratos: (ks: (string | null)[]) => (pedidas.push(ks), Promise.resolve([])),
}));
vi.mock("../llamas/carrera-3d", () => ({ crearVista3D: () => vistaFalsa() }));
vi.mock("../llamas/carrera-3d-antes", () => ({ prepararLargada: () => Promise.resolve() }));
vi.mock("../tres/trompo-3d", () => ({ montaje: () => vistaFalsa() }));
vi.mock("../tres/sapo-3d", () => ({ montaje: () => vistaFalsa() }));
vi.mock("../tres/pinata-3d", () => ({ montaje: () => vistaFalsa() }));
vi.mock("../tres/guajojo-3d", () => ({ montaje: () => vistaFalsa() }));
vi.mock("../tres/toborochi-3d", () => ({ montaje: () => vistaFalsa() }));
vi.mock("../tres/bolillas-3d", () => ({ montaje: () => vistaFalsa() }));
vi.mock("../tres/wheel-3d", () => ({ montaje: () => vistaFalsa() }));

const ZONA: Zona = { x0: 66, y0: 12, x1: 294, y1: 165 };
const CAJA = { canvas: {} } as unknown as Caja3D;
const COLORES = [0xe93d9c, 0xff7a1a, 0x00a896, 0x6c4ce0, 0xffc629];
const JUEGOS = ["carrera", "trompo", "sapo", "pinata", "guajojo", "toborochi", "ruleta", "bolillas"] as const;
/** En la piñata la gente son los caramelos de adentro, y en la ruleta, los gajos. */
const SIN_FIGURAS = new Set<string>(["pinata", "ruleta"]);
const cargar = async (j: (typeof JUEGOS)[number]): Promise<ArmarLargada> => (await import(`./${j}.ts`)).largada as ArmarLargada;
const armar = async (j: (typeof JUEGOS)[number], personas: number): Promise<Largada> => (await cargar(j))({ caja: CAJA, tema: "oscuro", personas, colores: COLORES }) as Largada;
const HORAS = [0, 0.7, 3.1, 9.4, 26, 61.3];

let random: ReturnType<typeof vi.spyOn>;
beforeEach(() => {
  recibido = [];
  pantalla = QUIETA;
  prepara = null;
  noDibuja = null;
  mundo = false;
  hechos = new Set();
  pedidas = [];
  random = vi.spyOn(Math, "random");
});
afterEach(() => {
  expect(random).not.toHaveBeenCalled();
  random.mockRestore();
});

describe.each(JUEGOS)("la largada de %s", (juego) => {
  it("con la misma hora sale el mismo cuadro, y la cámara no se mueve", async () => {
    const a = await armar(juego, 7), b = await armar(juego, 7);
    const foto = (l: Largada, t: number): Record<string, unknown> => {
      l.cuadro(t, 360, 250, ZONA);
      return recibido.at(-1) as Record<string, unknown>;
    };
    const camaras = new Set<string>();
    for (const t of HORAS) {
      const x = foto(a, t);
      expect(foto(b, t)).toEqual(x);
      camaras.add(JSON.stringify([x.cam, x.pose ?? null]));
    }
    // Volver a una hora de antes da lo mismo que la primera vez.
    expect(foto(a, 3.1)).toEqual(foto(b, 3.1));
    expect(camaras.size).toBe(1);
  });

  it("dice dónde está cada figura en cada hora, aunque su nombre no entre: así se mira que nadie avance", async () => {
    const l = await armar(juego, 6);
    expect(l.figuras).toBe(SIN_FIGURAS.has(juego) ? 0 : 6);
    for (const t of HORAS) {
      l.cuadro(t, 360, 250, ZONA);
      for (let i = 0; i < l.figuras; i++) expect(l.lugar ? l.lugar(i) : l.cabeza(i), `${i} a la hora ${t}`).not.toBeNull();
    }
  });

  it("nunca hay ganador, golpe, premio ni final", async () => {
    for (const n of [0, 2, 5, 13, 200]) {
      const l = await armar(juego, n);
      for (const t of HORAS) l.cuadro(t, 360, 250, ZONA);
    }
    for (const e of recibido) {
      for (const clave of ["ganadora", "ganador", "campeona", "tau", "golpe", "adentro", "rotura"]) if (clave in e) expect(e[clave], clave).toBe(-1);
      if ("corona" in e) expect(e.corona).toBeLessThanOrEqual(0);
      expect(e.borla ?? null).toBeNull();
      // La ruleta: ningún gajo que gana, los foquitos sin prenderse todos y el cartel que no sale nunca.
      expect([e.ganan ?? null, e.encendidos ?? false, e.marcas ?? null, e.tCorona ?? Infinity]).toEqual([null, false, null, Infinity]);
      for (const lista of ["impactos", "polvos", "golpes", "efectos", "cracs", "car"]) if (lista in e) expect(e[lista], lista).toEqual([]);
      for (const a of (e.agujeros as { lit: number }[] | undefined) ?? []) expect(a.lit).toBe(0);
      for (const a of (e.argollas as { ultima: boolean; estado: string }[] | undefined) ?? []) expect([a.ultima, a.estado]).toEqual([false, "rueda"]);
      for (const f of (e.flores as { suelo: boolean; cae: number; brillo: number; escala: number }[] | undefined) ?? []) expect([f.suelo, f.cae, f.brillo, f.escala]).toEqual([false, 0, 0, 1]);
      for (const p of (e.gente as { sentado?: number; velocidad?: number; momento?: { kind: string } | null }[] | undefined) ?? []) {
        // Lo único que puede pasar es un saltito en su lugar.
        const kind = p.momento?.kind ?? null;
        expect([p.sentado ?? 0, p.velocidad ?? 0, kind === "brinco" ? null : kind]).toEqual([0, 0, null]);
      }
    }
  });

  it("dibuja una figura por persona hasta su tope, y con la lista vacía hay gente igual", async () => {
    const vacia = await armar(juego, 0);
    if (SIN_FIGURAS.has(juego)) return expect(vacia.figuras).toBe(0);
    expect(vacia.figuras).toBeGreaterThanOrEqual(5);
    for (const n of [2, 3, 8, 12]) expect((await armar(juego, n)).figuras, String(n)).toBe(n);
    const muchas = (await armar(juego, 200)).figuras;
    expect(muchas).toBeGreaterThanOrEqual(12);
    expect(muchas).toBeLessThan(200);
  });
});

describe("cada una en su lugar", () => {
  it("las llamas no pasan la línea, no avanzan y no se tocan", async () => {
    const { lugarDeSalida, reposo, SALTO, ANCHO_LLAMA, CARRIL, FILA, TOPE_LLAMAS, PELAJES_DE_LA_LARGADA } = await import("./carrera");
    // El archivo de la llama trae PixiJS y la página entera: acá se lee su lista de colores del código.
    const colores = /export const PELAJES = \[([^\]]+)\]/.exec(readFileSync(join(process.cwd(), "src/games/llamas/llama.ts"), "utf8"))?.[1] ?? "";
    expect(PELAJES_DE_LA_LARGADA).toEqual(colores.split(",").map(Number));
    expect(CARRIL).toBeGreaterThan(ANCHO_LLAMA * 1.4);
    // El largo de una llama, del hocico a la cola, con el tamaño del 3D.
    const largo = 66 * 1.45;
    for (let n = 2; n <= TOPE_LLAMAS; n++) {
      const ls = Array.from({ length: n }, (_, i) => lugarDeSalida(i, n));
      for (const l of ls) expect(l.x + 40 * 1.45).toBeLessThan(0);
      ls.forEach((a, i) => ls.slice(i + 1).forEach((b) => expect(Math.abs(a.y - b.y) >= CARRIL || Math.abs(a.x - b.x) > largo).toBe(true)));
    }
    expect(FILA).toBeGreaterThan(largo);
    for (let i = 0; i < 12; i++) for (let t = 0; t < 30; t += 0.05) {
      const r = reposo(i, t);
      expect(r.salto).toBeGreaterThanOrEqual(0);
      expect(r.salto).toBeLessThanOrEqual(SALTO);
      // En el aire solo mientras dura el saltito: con las cuatro juntas, arriba en el medio y en el piso al empezar y al terminar.
      if (r.brinca === null) expect(r.salto).toBe(0);
      else expect(r.salto).toBeCloseTo(SALTO * Math.sin(Math.PI * r.brinca), 9);
    }
    const l = await armar("carrera", 9);
    const lugares = new Set<string>();
    for (const t of HORAS) {
      l.cuadro(t, 360, 250, ZONA);
      lugares.add(JSON.stringify((recibido.at(-1)?.gente as { x: number; y: number }[]).map((g) => [g.x, g.y])));
    }
    expect(lugares.size).toBe(1);
  });

  it("ninguna pezuña queda bajo el piso ni flotando, y con dos filas cada una va por su carril", async () => {
    const { lugarDeSalida, TOPE_LLAMAS } = await import("./carrera"), { postura, QUIETA } = await import("../llamas/llama-marcha");
    for (let t = 0; t < 20; t += 0.13) for (const y of postura(QUIETA, null, t, 0.3).cascoY) expect(Math.abs(y), `${t}`).toBeLessThan(1e-6);
    // En el saltito, contando lo que sube el cuerpo entero: ninguna se hunde, y en lo más alto están las cuatro en el aire.
    const { SALTO: sube } = await import("./carrera");
    for (let p = 0; p <= 1; p += 0.02) {
      const pies = postura(QUIETA, { kind: "brinco", p }, 3, 0.3).cascoY.map((y) => y + (sube / 1.45) * Math.sin(Math.PI * p));
      for (const y of pies) expect(y, `${p}`).toBeGreaterThan(-0.5);
      if (p > 0.35 && p < 0.65) for (const y of pies) expect(y, `${p}`).toBeGreaterThan(5);
    }
    for (let n = 9; n <= TOPE_LLAMAS; n++) {
      const adelante = new Set(Array.from({ length: Math.ceil(n / 2) }, (_, i) => lugarDeSalida(i, n).y));
      for (let i = Math.ceil(n / 2); i < n; i++) expect(adelante.has(lugarDeSalida(i, n).y), `${i} de ${n}`).toBe(true);
    }
  });

  it("el nombre de una llama se apoya donde llega su cabeza en lo más alto del saltito: el mismo lugar salte o no", async () => {
    const { reposo, SALTO, ENVION, ALTO_LLAMA } = await import("./carrera"), { postura, QUIETA: parada } = await import("../llamas/llama-marcha");
    // Una llama vista desde el costado: la cabeza sube con su salto y el alto no cambia.
    const ALTO = 80;
    pantalla = (i) => {
      const gente = recibido.at(-1)?.gente as { salto: number }[];
      return { x: 60 + i * 30, y: 60 - ((gente[i]?.salto ?? 0) * ALTO) / ALTO_LLAMA, alto: ALTO };
    };
    const l = await armar("carrera", 6);
    let salto = 0;
    for (let t = 0; t < 30; t += 0.05) {
      l.cuadro(t, 360, 250, ZONA);
      for (let i = 0; i < 6; i++) {
        salto = Math.max(salto, reposo(i, t).salto);
        expect(l.cabeza(i)?.y).toBeCloseTo(60 - ((SALTO + ENVION) * ALTO) / ALTO_LLAMA, 6);
        expect(l.lugar?.(i)?.y as number).toBeGreaterThanOrEqual((l.cabeza(i)?.y as number) - 1e-6);
      }
    }
    // Y el cuerpo que se empina en el aire no lleva la cabeza más arriba que eso: dónde queda la punta de las orejas, siguiendo los huesos.
    const orejas = (q: ReturnType<typeof postura>): number => 16 * Math.sin(q.cuerpoRot) + 42 * Math.cos(q.cuerpoRot) + q.cuerpoY + 50 * Math.cos(q.cuerpoRot + q.cuello);
    let quieta = 0, brinca = 0;
    for (let t = 0; t < 12; t += 0.17) {
      quieta = Math.max(quieta, orejas(postura(parada, null, t, 0.3)));
      for (let p = 0; p <= 1; p += 0.02) brinca = Math.max(brinca, orejas(postura(parada, { kind: "brinco", p }, t, 0.3)));
    }
    expect(brinca).toBeGreaterThan(quieta);
    expect((brinca - quieta) * 1.45).toBeLessThanOrEqual(ENVION);
    // En ese rato hubo saltos de verdad.
    expect(salto).toBeGreaterThan(SALTO * 0.9);
  });

  it("en Navidad el nombre se apoya arriba de la punta del gorro, y la escena le deja ese lugar", async () => {
    const { GORRO, SALTO, ENVION, ALTO_LLAMA } = await import("./carrera");
    const conCarrera = async (navidad: boolean) => {
      const l = (await cargar("carrera"))({ caja: CAJA, tema: "oscuro", personas: 3, colores: COLORES, navidad }) as Largada;
      l.cuadro(1, 360, 250, ZONA);
      const pose = recibido.at(-1)?.pose as { pos: number[]; mira: number[] };
      return { l, lejos: Math.hypot(...pose.pos.map((v, k) => v - (pose.mira[k] ?? 0))) };
    };
    // Llamas altas: lo que manda en la cámara es su alto.
    pantalla = (i) => ({ x: 60 + i * 30, y: 60, alto: 140 });
    const { alto, y } = pantalla(1);
    const con = await conCarrera(true), sin = await conCarrera(false);
    // El gorro mide 102 del dibujo desde los pies, y las orejas, 92.
    expect(GORRO).toBeGreaterThan(102 / 92 - 1);
    expect(con.l.lugar?.(1)?.y).toBeCloseTo(y - alto * GORRO, 6);
    // Lo que todavía puede subir desde donde está en este cuadro.
    const falta = SALTO + ENVION - ((recibido.at(-1)?.gente as { salto: number }[])[1]?.salto ?? 0);
    expect(con.l.cabeza(1)?.y).toBeCloseTo(y - alto * (GORRO + falta / ALTO_LLAMA), 6);
    expect(sin.l.lugar?.(1)?.y).toBe(y);
    // Con más alto que mostrar, la cámara se aleja: si no, los nombres no entrarían en la carta.
    expect(con.lejos).toBeGreaterThan(sin.lejos);
  });

  it("el nombre de quien espera al Guajojó queda arriba de lo que sube su cabeza al respirar", async () => {
    const { RESPIRA } = await import("./guajojo");
    const l = await armar("guajojo", 3);
    l.cuadro(1, 360, 250, ZONA);
    expect(l.lugar?.(1)).toEqual(QUIETA(1));
    expect(l.cabeza(1)).toEqual({ ...QUIETA(1), y: QUIETA(1).y - QUIETA(1).alto * RESPIRA });
  });

  it("al Guajojó le cambian los nombres sin armarlo de nuevo, y recién cuando se deja de escribir", async () => {
    const l = await armar("guajojo", 3), e = (t: number): string[] => { l.cuadro(t, 360, 250, ZONA); return recibido.at(-1)!.nombres as string[]; }, antes = e(1);
    l.gente?.(["Ana", "Beto", "Ro"]);
    expect(e(1.1)).toEqual(antes);
    l.gente?.(["Ana", "Beto", "Rosa"]);
    expect(e(1.5)).toEqual(antes);
    expect(e(1.9)).toEqual(antes);
    expect(e(2.1)).toEqual(["Ana", "Beto", "Rosa"]);
  });

  it("en la escena quieta de un celular, donde la hora no corre, el nombre nuevo del Guajojó entra en el acto", async () => {
    const l = (await cargar("guajojo"))({ caja: { ...CAJA, quieta: true }, tema: "oscuro", personas: 3, nombres: ["Ana", "Beto", "Nora"], colores: COLORES }) as Largada;
    l.cuadro(1, 360, 250, ZONA);
    l.gente?.(["Ana", "Beto", "Rosa"]);
    l.cuadro(1, 360, 250, ZONA);
    expect(recibido.at(-1)!.nombres).toEqual(["Ana", "Beto", "Rosa"]);
  });

  it("donde hay saltos o parpadeos se sabe a qué hora no hay ninguno, y siempre llega una en menos de ocho segundos", async () => {
    for (const [juego, gestos] of [["carrera", (e: Record<string, unknown>) => (e.gente as { momento: unknown }[]).some((g) => g.momento !== null)], ["sapo", (e: Record<string, unknown>) => (e.rana as { ojo: number }).ojo < 1], ["guajojo", (e: Record<string, unknown>) => (e.ojos as number) < 0.95]] as const) for (const n of [2, 9, 12]) {
      const l = await armar(juego, n);
      let desde = 0, calmas = 0;
      for (let t = 0; t < 200; t += 0.05) {
        l.cuadro(t, 360, 250, ZONA);
        const calma = l.enCalma?.(t);
        expect(calma, `${juego} con ${n} a la hora ${t}`).toBe(!gestos(recibido.at(-1)!));
        if (calma) [desde, calmas] = [t, calmas + 1];
        expect(t - desde, `${juego} con ${n}`).toBeLessThan(8);
      }
      expect(calmas).toBeGreaterThan(100);
      recibido = [];
    }
  });

  it("al Guajojó con la lista vacía le sigue la gente de muestra", async () => {
    const vacia = await armar("guajojo", 0), e = (t: number): string[] => { vacia.cuadro(t, 360, 250, ZONA); return recibido.at(-1)!.nombres as string[]; }, deMuestra = e(1);
    vacia.gente?.(["Ana"]);
    e(2);
    expect(e(3)).toEqual(deMuestra);
  });

  it("los trompos bailan en su lugar, adentro del ruedo y sin tocarse", async () => {
    const { lugarEnElRuedo, radioDelTrompo, TOPE_TROMPOS } = await import("./trompo");
    for (let n = 2; n <= TOPE_TROMPOS; n++) {
      const ps = Array.from({ length: n }, (_, i) => lugarEnElRuedo(i, n));
      const r = radioDelTrompo(n);
      for (const p of ps) expect(Math.hypot(p.x, p.y) + r).toBeLessThan(0.9);
      ps.forEach((a, i) => ps.slice(i + 1).forEach((b) => expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeGreaterThan(2 * r * 1.05)));
    }
  });

  it("en el sapo, sumar gente cambia cuántas cantan en la fuente sobre la misma escena, y las que ya estaban no cambian", async () => {
    const l = await armar("sapo", 12), nueva = await armar("sapo", 30);
    const fuente = (x: Largada, t: number): { color: number }[] => {
      x.cuadro(t, 360, 250, ZONA);
      const { fuente: ellas, total } = (recibido.at(-1) as { coro: { fuente: { color: number }[]; total: number } }).coro;
      expect(total).toBe(ellas.length);
      return ellas;
    };
    const antes = fuente(nueva, 3);
    for (const [n, van] of [[12, 0], [13, 1], [20, 8], [52, 40], [300, 40], [30, 18], [5, 0]] as const) {
      l.gente?.(Array.from({ length: n }, (_, i) => `Persona ${i + 1}`));
      expect(fuente(l, 3), `con ${n}`).toHaveLength(van);
      // Quien llega de a una queda igual que si la escena se hubiera armado con todas.
      if (n === 30) expect(fuente(l, 3)).toEqual(antes);
    }
  });

  it("la argolla del sapo flota siempre arriba de la rana, y la piñata nunca llega a donde la busca quien pega", async () => {
    const { alturaDeLaArgolla, ojoDeLaRana } = await import("./sapo");
    const { lugarDeLaPinata, BUSCA } = await import("./pinata");
    for (let t = 0; t < 40; t += 0.03) {
      // Con los ojos, la rana llega a 0,48.
      expect(alturaDeLaArgolla(t)).toBeGreaterThan(1);
      expect(ojoDeLaRana(t)).toBeGreaterThanOrEqual(0.149);
      // Quien pega se para a un palo de `BUSCA`. Que la punta no toque la piñata entera se mide en `pinata-3d.test.ts`.
      const p = lugarDeLaPinata(t);
      expect(p.x).toBeGreaterThan(BUSCA + 30);
      expect(Math.abs(p.x)).toBeLessThan(25);
    }
  });

  it("quienes esperan al Guajojó tienen su lugar, y las flores se mecen sin caerse", async () => {
    const { lugarEnElAgua } = await import("./guajojo");
    for (let n = 2; n <= 12; n++) {
      // En el orden de la lista, de izquierda a derecha. La hoja de cada quien la cuida la prueba del 3D.
      const ls = Array.from({ length: n }, (_, i) => lugarEnElAgua(i, n));
      ls.forEach((x, i) => expect(Math.abs(x) <= 0.85 && (i === 0 || x > (ls[i - 1] as number)), `${n}`).toBe(true));
    }
    const { flor, brisa, TOPE_FLORES } = await import("./toborochi");
    const { disposicion, geoDe, puntoDe } = await import("../pixi/toborochi-arbol");
    for (const n of [2, 7, 14, TOPE_FLORES]) {
      const d = disposicion(n), g = geoDe({ w: 360, h: 250, k: 0.35, top: 12, bottom: 210 }, n);
      for (let i = 0; i < n; i++) for (let t = 0; t < 20; t += 0.5) {
        const f = flor(g, d, i, t), p = puntoDe(g, d.lugares[i] as { u: number; v: number });
        expect(Math.hypot(f.x - p.x, f.y - p.y)).toBeLessThanOrEqual(g.r * 0.2);
        expect(f.y).toBeLessThan(g.suelo);
      }
    }
    for (let t = 0; t < 30; t += 0.1) expect(brisa(t).fuerza).toBeLessThan(0.3);
  });
});

describe("la largada de Bolillas", () => {
  it("nadie tiró todavía, cada quien tiene a su personaje, y todos entran en la carta en cualquier forma", async () => {
    const { antesDeEmpezar, tomaDeLaCarta, TOPE_BOLILLAS, RESPIRA } = await import("./bolillas");
    const { altoDe, enElBanco, enPantalla, esParada } = await import("../tres/bolillas-3d-mira");
    for (const [w, h] of [[390, 462], [360, 250], [994, 768], [1280, 720], [1920, 1080]] as const) {
      const zona: Zona = { x0: w * 0.1, y0: h * 0.12, x1: w * 0.9, y1: h * 0.72 };
      for (let n = 2; n <= TOPE_BOLILLAS; n++) {
        const toma = tomaDeLaCarta(w, h, zona, n);
        for (const q of enElBanco(n, esParada({ w, h }), altoDe(n, esParada({ w, h })))) for (const alto of [0, q.alto * (1 + RESPIRA)]) {
          const s = enPantalla(toma, { w, h }, [q.x, q.y + alto, q.z]);
          expect(s.x).toBeGreaterThan(zona.x0 - 1);
          expect(s.x).toBeLessThan(zona.x1 + 1);
          expect(s.y).toBeGreaterThan(zona.y0 - 1);
          expect(s.y).toBeLessThan(zona.y1 + 1);
        }
        const d = antesDeEmpezar(n);
        expect([d.ganadores, d.tiros, d.tandas]).toEqual([[], [], []]);
      }
    }
    const nombres = ["Ana", "Beto", "Nora"], l = (await cargar("bolillas"))({ caja: CAJA, tema: "oscuro", personas: 3, colores: COLORES, nombres }) as Largada;
    l.cuadro(1, 360, 250, ZONA);
    expect(recibido.at(-1)?.nombres).toEqual(nombres);
    const { personajesPara } = await import("./topes");
    expect(personajesPara("bolillas", nombres)).toEqual(nombres);
    expect(personajesPara("race", nombres)).toEqual([]);
  });
});

describe("la ruleta", () => {
  it("da vueltas siempre igual de despacio, sin frenar nunca, y la flecha apenas se dobla con cada perno", async () => {
    const { PASEO, paseo } = await import("./ruleta");
    for (let t = 0; t < 60; t += 0.05) {
      expect(paseo(t + 0.05, 24).angulo - paseo(t, 24).angulo).toBeCloseTo(PASEO * 0.05, 9);
      expect(Math.abs(paseo(t, 24).paleta)).toBeLessThanOrEqual(0.2);
    }
  });

  it("en los gajos van todos con su nombre o todos con su cara, en el orden de la lista y con el color de cada uno", async () => {
    const armarla = await cargar("ruleta"), nombres = ["Ana Flores", "Beto Rojas", "Carla Quispe", "Diego Paz", "Elena Vargas"];
    const l = armarla({ caja: CAJA, tema: "claro", personas: 5, nombres, colores: COLORES }) as Largada;
    l.cuadro(1, 360, 250, ZONA);
    const gajos = recibido.at(-1)?.gajos as { color: number; nombre: string; cara?: string }[];
    expect(gajos).toHaveLength(25);
    gajos.forEach((g, j) => expect([g.color, g.cara]).toEqual([COLORES[j % 5], nombres[j % 5]]));
    expect(new Set(gajos.map((g) => g.nombre === "")).size).toBe(1);
    // Otra lista con la misma cantidad cambia las caras.
    l.gente?.([...nombres].reverse());
    l.cuadro(2, 360, 250, ZONA);
    expect((recibido.at(-1)?.gajos as { cara: string }[])[0]?.cara).toBe("Elena Vargas");
    expect(recibido.at(-1)?.gente).toEqual([...nombres].reverse());
  });

  it("con la lista vacía hay gente de muestra, y la misma escena sirve para cualquier cantidad", async () => {
    const l = (await cargar("ruleta"))({ caja: CAJA, tema: "claro", personas: 0, nombres: [], colores: COLORES }) as Largada;
    const gajos = (): unknown[] => {
      l.cuadro(1, 360, 250, ZONA);
      return recibido.at(-1)?.gajos as unknown[];
    };
    expect(gajos()).toHaveLength(24);
    expect(recibido.at(-1)?.gente).toHaveLength(6);
    // La gente de muestra no es nadie: no lleva nombre.
    expect((gajos() as { nombre: string }[]).every((g) => g.nombre === "")).toBe(true);
    for (const [n, segs] of [[5, 25], [18, 18], [40, 24]] as const) {
      l.gente?.(Array.from({ length: n }, (_, i) => `Persona ${i + 1}`));
      expect(gajos(), String(n)).toHaveLength(segs);
      expect(recibido.at(-1)?.gente).toHaveLength(n);
      expect([l.figuras, l.cabeza(0)]).toEqual([0, null]);
    }
  });

  it("al montarla y con cada lista nueva se arma de a partes: mientras tanto no dibuja nada, y con todo listo se dibuja sola", async () => {
    const pedidos: { gente: string[]; seguir: () => void; fallar: (e: Error) => void }[] = [];
    prepara = (e) => new Promise((si, no) => void pedidos.push({ gente: [...(e.gente as string[])], seguir: si, fallar: no }));
    const nombres = ["Ana Flores", "Beto Rojas", "Carla Quispe"], l = (await cargar("ruleta"))({ caja: CAJA, tema: "claro", personas: 3, nombres, colores: COLORES }) as Largada;
    const vuelta = (): Promise<void> => new Promise((r) => setTimeout(r));
    for (const t of [0, 0.1, 0.2]) l.cuadro(t, 360, 250, ZONA);
    await vuelta();
    expect([pedidos.length, recibido.length, l.falta?.()]).toEqual([1, 0, true]);
    pedidos[0]?.seguir();
    await vuelta();
    // El cuadro de la última hora que se pidió, sin que nadie lo vuelva a pedir.
    expect([recibido.length, recibido.at(-1)?.t, l.falta?.()]).toEqual([1, 10.2, false]);
    l.cuadro(0.3, 360, 250, ZONA);
    expect(recibido).toHaveLength(2);
    // Otra lista, y enseguida otra: vale la última.
    l.gente?.(["Nora Paz", "Beto Rojas"]);
    l.cuadro(0.4, 360, 250, ZONA);
    l.gente?.(["Nora Paz", "Ana Flores"]);
    l.cuadro(0.5, 360, 250, ZONA);
    expect(pedidos.map((p) => p.gente.length)).toEqual([3, 2, 2]);
    pedidos[1]?.seguir();
    await vuelta();
    expect(recibido).toHaveLength(2);
    pedidos[2]?.seguir();
    await vuelta();
    expect(recibido.at(-1)?.gente).toEqual(["Nora Paz", "Ana Flores"]);
    // Si se suelta mientras se arma no se dibuja más.
    l.gente?.(nombres);
    l.cuadro(0.7, 360, 250, ZONA);
    l.soltar();
    pedidos[3]?.seguir();
    await vuelta();
    expect([pedidos.length, recibido.length]).toEqual([4, 3]);
  });

  it("con otro tamaño sigue a la vista la de antes, y la nueva se arma de a partes cuando la caja se queda quieta", async () => {
    let ahora = 1000;
    const reloj = vi.spyOn(performance, "now").mockImplementation(() => ahora), pedidos: (() => void)[] = [], vuelta = (): Promise<void> => new Promise((r) => setTimeout(r));
    prepara = () => new Promise((si) => void pedidos.push(si));
    const l = (await cargar("ruleta"))({ caja: CAJA, tema: "claro", personas: 2, nombres: ["Ana Flores", "Beto Rojas"], colores: COLORES }) as Largada, tamano = (): unknown => [recibido.at(-1)?.w, recibido.at(-1)?.h];
    l.cuadro(0, 360, 250, ZONA);
    pedidos[0]?.();
    await vuelta();
    // Una ventana que se arrastra: cada tamaño nuevo vuelve a esperar, y mientras tanto la rueda sigue andando.
    for (let i = 1; i <= 10; i++) {
      ahora += 200;
      l.cuadro(i / 5, 360 - i, 250, ZONA);
    }
    expect([pedidos.length, recibido.length, tamano(), l.falta?.()]).toEqual([1, 11, [360, 250], true]);
    ahora += 510;
    l.cuadro(3, 350, 250, ZONA);
    expect([pedidos.length, recibido.length, l.falta?.()]).toEqual([2, 11, false]);
    pedidos[1]?.();
    await vuelta();
    expect([recibido.length, tamano()]).toEqual([12, [350, 250]]);
    // Volvió al tamaño de antes sin que pasara el rato: no se rearma nada.
    l.cuadro(4, 300, 250, ZONA);
    l.cuadro(5, 350, 250, ZONA);
    ahora += 5000;
    l.cuadro(6, 350, 250, ZONA);
    expect([pedidos.length, l.falta?.()]).toEqual([2, false]);
    l.soltar();
    reloj.mockRestore();
  });

  it("el teclado del celular no rearma la plaza: ni al abrirse, ni con la lista que se escribe, ni al cerrarse", async () => {
    let ahora = 1000;
    const reloj = vi.spyOn(performance, "now").mockImplementation(() => ahora), pedidos: Record<string, unknown>[] = [], campo = { activeElement: null as unknown, createElement: () => ({ getContext: () => null }) };
    vi.stubGlobal("document", campo);
    prepara = (e) => (pedidos.push(e), Promise.resolve());
    const vuelta = (): Promise<void> => new Promise((r) => setTimeout(r)), l = (await cargar("ruleta"))({ caja: CAJA, tema: "claro", personas: 2, nombres: ["Ana Flores", "Beto Rojas"], colores: COLORES }) as Largada;
    const cuadro = (h: number): void => {
      ahora += 700;
      l.cuadro(ahora / 1000, 390, h, ZONA);
    };
    cuadro(700);
    await vuelta();
    campo.activeElement = { tagName: "TEXTAREA" };
    for (let i = 0; i < 5; i++) cuadro(380);
    expect([pedidos.length, l.falta?.()]).toEqual([1, false]);
    // Suma a alguien con el teclado abierto: cambia la gente, y la plaza es la de la pantalla entera.
    l.gente?.(["Ana Flores", "Beto Rojas", "Nora Paz"]);
    cuadro(380);
    await vuelta();
    expect(pedidos.map((p) => [p.h, (p.gente as string[]).length])).toEqual([[700, 2], [700, 3]]);
    campo.activeElement = null;
    cuadro(700);
    cuadro(700);
    expect(pedidos).toHaveLength(2);
    l.soltar();
    vi.unstubAllGlobals();
    reloj.mockRestore();
  });

  it("si no se pudo armar lo dice con su error y no insiste, y si lo que falló fue solo el armado de a partes, se dibuja de una vez", async () => {
    const pedidos: ((e: Error) => void)[] = [], vuelta = (): Promise<void> => new Promise((r) => setTimeout(r));
    prepara = () => new Promise((_, no) => void pedidos.push(no));
    const nombres = ["Ana Flores", "Beto Rojas"], una = async (): Promise<Largada> => (await cargar("ruleta"))({ caja: CAJA, tema: "claro", personas: 2, nombres, colores: COLORES }) as Largada;
    const l = await una();
    l.cuadro(0, 360, 250, ZONA);
    pedidos[0]?.(new Error("de a partes no"));
    await vuelta();
    expect([recibido.length, l.falta?.()]).toEqual([1, false]);
    const otra = await una();
    otra.cuadro(0, 360, 250, ZONA);
    noDibuja = new Error("no se pudo armar");
    pedidos[1]?.(new Error("de a partes no"));
    await vuelta();
    expect(() => otra.falta?.()).toThrow("no se pudo armar");
    otra.cuadro(0.1, 360, 250, ZONA);
    expect(recibido).toHaveLength(1);
  });

  it("con la cara nueva espera los muñecos de sus gajos: mientras tanto queda la imagen, o la rueda de antes dando vueltas", async () => {
    mundo = true;
    let ahora = 1000;
    const reloj = vi.spyOn(performance, "now").mockImplementation(() => ahora), { clavesDeLasLineas } = await import("../../quien-es-quien");
    const nombres = ["Ana Flores", "Beto Rojas", "Carla Quispe"], claves = (ns: readonly string[]): string[] => clavesDeLasLineas(ns) as string[], [ana, ...otras] = claves(nombres);
    const armarla = await cargar("ruleta"), una = (ns: readonly string[]): Largada => armarla({ caja: CAJA, tema: "claro", personas: ns.length, nombres: ns, colores: COLORES }) as Largada;
    const l = una(nombres), cuadro = (de: Largada, pasan = 100): void => {
      ahora += pasan;
      de.cuadro(ahora / 1000, 360, 250, ZONA);
    };
    for (let i = 0; i < 3; i++) cuadro(l);
    expect([recibido.length, l.falta?.(), pedidas]).toEqual([0, true, [claves(nombres)]]);
    // Con que falte uno solo, sigue la imagen: nadie sale distinto de los demás.
    hechos = new Set(otras);
    cuadro(l);
    expect([recibido.length, l.falta?.()]).toEqual([0, true]);
    hechos.add(ana as string);
    cuadro(l);
    expect([recibido.length, l.falta?.()]).toEqual([1, false]);
    // Se suma alguien: la de antes sigue andando hasta que está el suyo.
    const conNora = [...nombres, "Nora Paz"];
    l.gente?.(conNora);
    cuadro(l);
    expect([recibido.length, recibido.at(-1)?.gente, pedidas.at(-1)]).toEqual([2, nombres, claves(conNora).slice(3)]);
    // Y dice que le falta: en un celular nadie vuelve a dibujarla si no.
    expect(l.falta?.()).toBe(true);
    hechos.add(claves(conNora)[3] as string);
    cuadro(l);
    expect([recibido.length, recibido.at(-1)?.gente, l.falta?.()]).toEqual([3, conNora, false]);
    // La gente de muestra también tiene el suyo.
    pedidas = [];
    const vacia = una([]);
    cuadro(vacia);
    expect([recibido.length, pedidas[0]?.length, vacia.falta?.()]).toEqual([3, 6, true]);
    // Si no llegan se piden otra vez, y al final queda la imagen: nunca un contorno.
    cuadro(vacia, 5_000);
    expect([pedidas.length, vacia.falta?.()]).toEqual([2, true]);
    cuadro(vacia, 30_000);
    expect(() => vacia.falta?.()).toThrow("no llegaron");
    expect(recibido).toHaveLength(3);
    reloj.mockRestore();
  });

  it("la rueda entera, con su flecha, entra en la parte libre de la carta y de la pantalla de la herramienta", async () => {
    const { lugarDeLaRueda } = await import("./ruleta");
    const cajas: [number, number, Zona][] = [
      [360, 250, ZONA], [994, 768, { x0: 70, y0: 154, x1: 924, y1: 614 }], [1920, 1080, { x0: 134, y0: 216, x1: 1786, y1: 864 }], [390, 462, { x0: 10, y0: 166, x1: 380, y1: 370 }], [390, 700, { x0: 10, y0: 252, x1: 380, y1: 560 }],
    ];
    for (const [w, h, z] of cajas) {
      const { R, cx, cy } = lugarDeLaRueda(w, h, z);
      expect([cx - R > z.x0, cx + R < z.x1, cy - R * 1.1 > z.y0 - 1, cy + R < z.y1], `${w}x${h}`).toEqual([true, true, true, true]);
    }
  });
});

describe("la cámara fija", () => {
  it("encuadra las figuras en la zona libre, con perspectiva y todo", async () => {
    const { encuadrar } = await import("./encuadre");
    // Una escena de 400 por 200 vista con una cámara que acerca un poco de más.
    const medir = (m: { zoom: number; x: number; y: number }): Zona => {
      const k = m.zoom * (1 + 0.05 * m.zoom);
      return { x0: 180 + (-200 - m.x) * k, y0: 125 + (-100 - m.y) * k, x1: 180 + (200 - m.x) * k, y1: 125 + (100 - m.y) * k };
    };
    const c = medir(encuadrar({ zoom: 1, x: 90, y: -40 }, ZONA, medir));
    expect(c.x0).toBeGreaterThan(ZONA.x0 - 3);
    expect(c.x1).toBeLessThan(ZONA.x1 + 3);
    expect(c.y0).toBeGreaterThan(ZONA.y0 - 3);
    expect(c.y1).toBeLessThan(ZONA.y1 + 3);
    expect((c.x1 - c.x0) / (ZONA.x1 - ZONA.x0)).toBeGreaterThan(0.97);
  });

  it("cuántas figuras dibuja cada juego se sabe sin bajarlo, y es lo que después dibuja su largada", async () => {
    const { figurasPara } = await import("./topes");
    const { CON_LARGADA } = await import("./indice");
    expect(CON_LARGADA).toHaveLength(JUEGOS.length);
    for (const g of CON_LARGADA) {
      const archivo = g === "race" ? "carrera" : g === "wheel" ? "ruleta" : (g as (typeof JUEGOS)[number]);
      for (const n of [2, 5, 11, 12, 13, 14, 15, 39, 40, 41, 300]) expect(figurasPara(g, n), `${g} con ${n}`).toBe((await armar(archivo, n)).figuras);
      // Con la lista vacía va gente de muestra: no es la misma escena que con esa cantidad de verdad.
      expect(figurasPara(g, 0), g).toBe(0);
      expect(figurasPara(g, 1), g).toBe(0);
    }
    expect(figurasPara("quien", 30)).toBe(0);
  });

  it("solo los juegos con su show en 3D tienen largada, y uno que no la tiene va con su imagen", async () => {
    const { CON_LARGADA, cargaDeLaLargada } = await import("./indice");
    const { JUEGOS_CON_3D } = await import("../tres/ofrecidos");
    for (const g of CON_LARGADA) expect(JUEGOS_CON_3D, g).toContain(g);
    expect(typeof cargaDeLaLargada("wheel")).toBe("function");
    expect(cargaDeLaLargada("luz")).toBeNull();
    expect(cargaDeLaLargada("constructor" as never)).toBeNull();
    expect(typeof cargaDeLaLargada("race")).toBe("function");
  });
});

describe("la ropa de la largada del Toborochi", () => {
  it("sale de la lista entera, como en el juego, también con más gente que flores", async () => {
    const { largada, preparar, TOPE_FLORES } = await import("./toborochi"), { clavesDeLasLineas } = await import("../../quien-es-quien");
    // Con más de 300 personas cada una va con la figura de su nombre a secas, y con las primeras solas no: así se ve cuál se usó.
    const nombres = Array.from({ length: 301 }, (_, i) => `Persona ${i + 1}`), enElJuego = clavesDeLasLineas(nombres).slice(0, TOPE_FLORES);
    expect(enElJuego).not.toEqual(clavesDeLasLineas(nombres.slice(0, TOPE_FLORES)));
    const l = largada({ caja: CAJA, tema: "oscuro", personas: nombres.length, nombres, colores: COLORES }) as Largada;
    l.cuadro(1, 360, 250, ZONA);
    expect(recibido.at(-1)!.claves).toEqual(enElJuego);
    const { viste, soltar } = await preparar(nombres, () => true);
    expect(viste).toBe(enElJuego.join("|"));
    soltar();
  });
});
