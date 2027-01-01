import { CanvasTexture, type Mesh, type PerspectiveCamera, type Scene } from "three";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Vestuario } from "../games/tres/gente/a-medida";
import { abrigado } from "../games/tres/gente/abrigo";
import type { Camino, Trabajo } from "./codificar";
import { DURA } from "./compas";
import { armarVideo, type SorteoDelVideo } from "./index";
import { conLienzosDePrueba, pincelDePrueba } from "./pincel-de-prueba";
import type { Plato } from "./plato";
import { CUADROS_POR_SEGUNDO, type Medida } from "./tipos";
import type { Toma } from "./trato";

/** Lo que pasó mientras se armaba, y lo que puede este aparato. */
const van = { camino: "codificador" as Camino, reloj: 0, tarda: 0, aliviado: 0, cuerpos: 0, horas: [] as number[], tomas: [] as (Toma | null)[], juegoAlEmpezar: [] as number[], cuerposAlEmpezar: 0, avances: [] as number[], falta: false, rompe: 0, senales: [] as AbortSignal[], alPintar: null as (() => void) | null, alAbrir: null as (() => void) | null, abre: 0, seVen: [] as number[], ropa: [] as (Vestuario | undefined)[] };

vi.mock("../flags", async (original) => ({ ...(await original<typeof import("../flags")>()), videoDescarga: () => true }));
vi.mock("../ui/qr", () => ({ qrLienzo: async () => null }));
vi.mock("./aparato", () => ({ elAparatoPuede: async () => true }));
// Los muñecos se comprueban en sus pruebas: acá cada quien va con su figura.
vi.mock("./munecos", async (original) => ({ ...(await original<typeof import("./munecos")>()), munecosDe: async () => null }));
vi.mock("./sonido", () => ({ componer: async (d: { seVen: number }, __: number, o: { senal: AbortSignal; faltan?(n: readonly string[]): void }) => { van.seVen.push(d.seVen); van.senales.push(o.senal); if (van.falta) o.faltan?.(["comun/impacto"]); return null; } }));
vi.mock("./cuerpos", async (original) => {
  const de = await original<typeof import("./cuerpos")>();
  return { ...de, armarPersona: (...x: Parameters<typeof de.armarPersona>) => (van.cuerpos++, de.armarPersona(...x)) };
});
vi.mock("./juego", () => ({ abrirElJuego: async () => (van.alAbrir?.(), van.reloj += van.abre, {
  juego: { decisivo: 14, corona: 19 }, adelantar: async () => undefined, soltar() {},
  cuadro: (hora: number, toma: Toma | null) => { van.horas.push(hora); van.tomas.push(toma); van.reloj += van.tarda; return { lienzo: {}, figuras: [] }; },
}) }));
const suMarca = vi.hoisted(() => ({ abre: vi.fn(), planta: vi.fn() }));
vi.mock("./pancarta", () => ({ marcaDelVideo: suMarca.abre }));
vi.mock("./plato", async (original) => ({ ...(await original<typeof import("./plato")>()), abrirPlato: (medida: Medida, ropa?: Vestuario) => {
  van.ropa.push(ropa);
  const p: Plato = {
    medida, aparte: () => p, soltar() {}, guardar: (x) => x, aliviar: () => void van.aliviado++,
    pintar(_: unknown, escena: Scene, camara: PerspectiveCamera) {
      camara.updateProjectionMatrix();
      escena.traverse((x) => void (x as Mesh).geometry);
      van.reloj += van.tarda;
      van.alPintar?.();
    },
    textura: (w, h, dibujar) => { dibujar(pincelDePrueba().c); return new CanvasTexture({ width: w, height: h } as HTMLCanvasElement); },
  };
  return p;
} }));
vi.mock("./codificar", async (original) => {
  const de = await original<typeof import("./codificar")>();
  /** Pide los cuadros en orden, salvo los de la foto, que necesitan un lienzo de verdad. */
  const todos = async (t: Trabajo, cada: number): Promise<Blob> => {
    const foto = [DURA.gancho + DURA.gente + DURA.juego, DURA.gancho + DURA.gente + DURA.juego + DURA.foto];
    van.juegoAlEmpezar = [...van.horas];
    van.cuerposAlEmpezar = van.cuerpos;
    t.avance(0.8);
    if (van.rompe-- > 0) throw new Error("la placa de video soltó el juego");
    for (let i = 0; i < t.cuadros; i += cada) if (i / CUADROS_POR_SEGUNDO < (foto[0] ?? 0) || i / CUADROS_POR_SEGUNDO >= (foto[1] ?? 0)) {
      t.senal?.throwIfAborted();
      await t.dibujar(i);
    }
    return new Blob(["x"]);
  };
  return {
    ...de, respirar: async () => undefined, caminoDelVideo: async () => van.camino, puedeGrabar: () => false,
    conCodificador: async (t: Trabajo, suena: boolean) => { if (suena) await t.sonido(); return todos(t, 30); },
    conGrabador: async (t: Trabajo) => { await t.sonido(); await t.preparar?.((k) => van.avances.push(k)); return todos(t, 3); },
  };
});

beforeEach(() => {
  Object.assign(van, { camino: "codificador", reloj: 0, tarda: 0, aliviado: 0, cuerpos: 0, horas: [], tomas: [], juegoAlEmpezar: [], cuerposAlEmpezar: 0, avances: [], falta: false, rompe: 0, senales: [], alPintar: null, alAbrir: null, abre: 0, seVen: [], ropa: [] });
  conLienzosDePrueba();
  vi.stubGlobal("Image", class { decode = async (): Promise<void> => undefined; });
  vi.stubGlobal("performance", { now: () => van.reloj });
});
afterEach(() => vi.unstubAllGlobals());

const sorteo = (ganan = 1): SorteoDelVideo => ({
  idioma: "es", evento: "", participantes: Array.from({ length: 8 }, (_, i) => `Persona ${"abcdefgh"[i]}`), ganaron: Array.from({ length: ganan }, (_, persona) => ({ persona, premio: "Polera" })),
  juego: "race", ronda: { round: 7, signature: "", randomness: "00c0ffee" }, enlace: "https://example.org/c/1", oficial: true,
});

it("la ruleta con varios premios en el mismo juego termina con la rueda entera, y con uno, de cerca", async () => {
  const termina = async (s: SorteoDelVideo): Promise<number> => {
    van.tomas = [];
    await armarVideo({ ...s, juego: "wheel" }, { juego: "siempre" });
    return van.tomas.at(-1)?.cuadro ?? 0;
  };
  expect(await termina(sorteo(3))).toBeGreaterThan(2);
  expect(await termina(sorteo(1))).toBeLessThan(1.5);
  // Con los premios de a uno, ese juego coronó a una sola persona.
  expect(await termina({ ...sorteo(3), seJugo: { ganan: [1], afuera: [0] } })).toBeLessThan(1.5);
});

it("al sonido se le dice cuánta gente se ve: quien está dos veces en la lista se ve una sola", async () => {
  await armarVideo({ ...sorteo(), participantes: ["Ana", "Beto", "Ana"] }, { juego: "nunca" });
  expect(van.seVen).toEqual([2]);
});

it("en el video de la carrera de noche la gente va abrigada, como corrió, y en el de los demás juegos no", async () => {
  await armarVideo({ ...sorteo(), juego: "salar" }, { juego: "nunca" });
  await armarVideo(sorteo(), { juego: "nunca" });
  expect(van.ropa).toEqual([abrigado, undefined]);
});

it("el logo del sorteo llega hasta la escena de quien ganó, y si no se puede abrir el video sale igual", async () => {
  const logo = { t: "image/png" as const, b: "AAAA" };
  suMarca.planta.mockReturnValue(null);
  suMarca.abre.mockResolvedValue({ tela: { width: 1024, height: 353 }, plantar: suMarca.planta });
  await armarVideo(sorteo(), { juego: "nunca" });
  expect(suMarca.abre).not.toHaveBeenCalled();
  await armarVideo({ ...sorteo(), logo }, { juego: "nunca" });
  expect(suMarca.abre).toHaveBeenCalledExactlyOnceWith(logo);
  expect(suMarca.planta).toHaveBeenCalledOnce();
  suMarca.abre.mockRejectedValue(new Error("rota"));
  expect((await armarVideo({ ...sorteo(), logo }, { juego: "nunca" })).archivo).toBeInstanceOf(Blob);
  // Con un pedido colgado también sale: se la espera un rato y se sigue. El mismo plazo, sin esperarlo de verdad.
  const deVerdad = setTimeout, plazos: number[] = [];
  vi.stubGlobal("setTimeout", (f: () => void, ms: number, ...a: unknown[]) => (plazos.push(ms), deVerdad(f, ms === 4_000 ? 20 : ms, ...(a as []))));
  suMarca.abre.mockReturnValue(new Promise(() => undefined));
  suMarca.planta.mockClear();
  expect((await armarVideo({ ...sorteo(), logo }, { juego: "nunca" })).archivo).toBeInstanceOf(Blob);
  expect(plazos).toContain(4_000);
  expect(suMarca.planta).not.toHaveBeenCalled();
});

describe("al grabar en vivo", () => {
  it("el repaso no gasta el final del juego: cuando corre la cinta empieza desde el principio y se mueve", async () => {
    van.camino = "grabador";
    expect((await armarVideo(sorteo(), { juego: "siempre" })).medio).toBe("juego");
    expect(new Set(van.juegoAlEmpezar).size).toBe(1);
    const grabadas = van.horas.slice(van.juegoAlEmpezar.length);
    expect(grabadas[0]).toBeCloseTo(van.juegoAlEmpezar[0] ?? -1, 6);
    expect(new Set(grabadas).size).toBeGreaterThan(30);
    expect([...grabadas].sort((a, b) => a - b)).toEqual(grabadas);
  });

  it("con la cinta corriendo no se arma ni un cuerpo: están todos hechos, también los retratos del cierre", async () => {
    van.camino = "grabador";
    await armarVideo(sorteo(3), { juego: "siempre" });
    expect(van.cuerposAlEmpezar).toBeGreaterThan(15);
    expect(van.cuerpos).toBe(van.cuerposAlEmpezar);
  });

  it("el repaso avisa cuánto va, y siempre para adelante", async () => {
    van.camino = "grabador";
    await armarVideo(sorteo(), { juego: "siempre" });
    expect(van.avances.length).toBeGreaterThanOrEqual(8);
    expect([...van.avances].sort((a, b) => a - b)).toEqual(van.avances);
    expect(van.avances.at(-1)).toBeLessThanOrEqual(1);
  });

  it("irse a otra aplicación mientras se prepara no cuenta como aparato lento", async () => {
    van.camino = "grabador";
    van.tarda = 5;
    const oyen = new Set<() => void>();
    let pintados = 0;
    Object.assign(document, { addEventListener: (_: string, f: () => void) => oyen.add(f), removeEventListener: (_: string, f: () => void) => oyen.delete(f) });
    const pasa = (hidden: boolean): void => { Object.assign(document, { hidden }); for (const f of [...oyen]) f(); };
    // En medio del segundo repaso, que es el que mide, la persona se va dos minutos.
    van.alPintar = () => {
      if (++pintados !== 15) return;
      pasa(true);
      van.reloj += 120_000;
      setTimeout(() => pasa(false), 0);
    };
    await armarVideo(sorteo(), { juego: "nunca" });
    expect(pintados).toBeGreaterThan(15);
    expect(van.aliviado).toBe(0);
    expect(oyen.size).toBe(0);
  });
});

describe("en el camino de siempre", () => {
  it("si el aparato tarda con lo que no es el juego, va más liviano desde el principio, y si llega, entero", async () => {
    van.tarda = 200;
    await armarVideo(sorteo(), { juego: "nunca" });
    expect(van.aliviado).toBe(1);
    van.tarda = 12;
    await armarVideo(sorteo(), { juego: "nunca" });
    expect(van.aliviado).toBe(1);
  });

  it("si abrir el juego y dibujarlo llevaría demasiado, va el micro", async () => {
    van.tarda = 80;
    expect((await armarVideo(sorteo(), {})).medio).toBe("juego");
    van.abre = 25_000;
    expect((await armarVideo(sorteo(), {})).medio).toBe("micro");
    van.tarda = 10;
    expect((await armarVideo(sorteo(), {})).medio).toBe("juego");
  });

  it("si con el juego la espera pasaría de 40 segundos, va el micro: cuenta lo que ya pasó y todo lo que falta dibujar", async () => {
    // Cada cuadro entra por poco, pero son 465.
    van.tarda = 88;
    expect((await armarVideo(sorteo(), {})).medio).toBe("micro");
    van.tarda = 10;
    van.abre = 37_000;
    expect((await armarVideo(sorteo(), {})).medio).toBe("micro");
    van.abre = 30_000;
    expect((await armarVideo(sorteo(), {})).medio).toBe("juego");
  });

  it("irse a otra aplicación mientras se abre o se mide no cuenta: ni va liviano ni pierde el juego", async () => {
    const oyen = new Set<() => void>();
    Object.assign(document, { addEventListener: (_: string, f: () => void) => oyen.add(f), removeEventListener: (_: string, f: () => void) => oyen.delete(f) });
    const pasa = (hidden: boolean): void => { Object.assign(document, { hidden }); for (const f of [...oyen]) f(); };
    van.tarda = 10;
    // En medio de la medida: el cuadro de ese rato tardó dos minutos, pero no por el aparato.
    let pintados = 0;
    van.alPintar = () => {
      if (++pintados !== 4) return;
      pasa(true);
      van.reloj += 120_000;
      setTimeout(() => pasa(false), 0);
    };
    expect([(await armarVideo(sorteo(), {})).medio, van.aliviado]).toEqual(["juego", 0]);
    // Mientras baja y se abre el juego.
    van.alPintar = null;
    van.alAbrir = () => {
      pasa(true);
      van.reloj += 120_000;
      pasa(false);
    };
    expect([(await armarVideo(sorteo(), {})).medio, van.aliviado]).toEqual(["juego", 0]);
    expect(oyen.size).toBe(0);
  });

  it("si un intento falla, la barra no vuelve para atrás y lo que quedó andando se corta", async () => {
    const barra: number[] = [];
    van.rompe = 1;
    expect((await armarVideo(sorteo(), { alAvanzar: (k) => barra.push(k) })).medio).toBe("micro");
    expect(van.senales).toHaveLength(2);
    expect(van.senales[0]?.aborted).toBe(true);
    expect(barra.length).toBeGreaterThan(4);
    expect([...barra].sort((a, b) => a - b)).toEqual(barra);
    expect(barra.at(-1)).toBeGreaterThan(0.9);
    // Y si la persona lo deja, el intento que corre se entera.
    const quien = new AbortController();
    van.rompe = 0;
    van.senales.length = 0;
    const espera = armarVideo(sorteo(), { senal: quien.signal, alDibujar: () => quien.abort(new Error("ya no")) });
    await expect(espera).rejects.toThrow("ya no");
    expect(van.senales[0]?.aborted).toBe(true);
  });

  it("dice si al sonido le faltó algo o si va mudo", async () => {
    expect((await armarVideo(sorteo(), { juego: "nunca" })).sonido).toBe("entero");
    van.falta = true;
    expect((await armarVideo(sorteo(), { juego: "nunca" })).sonido).toBe("incompleto");
    van.camino = "mudo";
    expect((await armarVideo(sorteo(), { juego: "nunca" })).sonido).toBe("mudo");
  });
});
