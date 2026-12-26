import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { TrazoDePrueba } from "../ayuda-de-pruebas-figura";
import { lineaDePrueba } from "../campana/cuentas-de-prueba";
import { clave } from "../personajes/clave";
import { grilla } from "../personajes/figuras";
import { clavesDeLista } from "../personajes/lista";
import { imagenDe } from "../premios-vivos/imagen";
import { SIN_REPETIR } from "../quien-es-quien";
import { crearFigurantes } from "./figurantes";
import { LienzoDePrueba } from "./lienzo-de-prueba";
import type { Figura } from "./medir";

/** Quién sale dibujado en la foto: el personaje de cada persona, el mismo que en la herramienta, y lo que levanta. */

function dibujar(g: Partial<Figura> & { nombre: string }): { figura: string[]; en: (x: number, y: number) => string; siluetas: string[] } {
  const l = new LienzoDePrueba(), c = l.getContext() as CanvasRenderingContext2D, siluetas: string[] = [], figura: string[] = [];
  l.width = 400;
  l.height = 400;
  // La figura se pinta con sus trazos. Acá no bajan imágenes: de cada premio sale su silueta, que es lo que se rellena sin un trazo.
  c.fill = (p?: unknown) => void (p instanceof TrazoDePrueba ? figura.push(`${String(c.fillStyle)} ${p.d}`) : siluetas.push(String(c.fillStyle)));
  c.stroke = (p?: unknown) => void (p instanceof TrazoDePrueba && figura.push(`${String(c.strokeStyle)} ${c.lineWidth} ${p.d}`));
  crearFigurantes("es").figura(c, { tipo: "figura", x: 200, y: 390, celda: 4, nivel: "grande", gesto: "gana", tono: "gana", ...g });
  return { figura, siluetas, en: (x, y) => [...l.datos.subarray((y * 400 + x) * 4, (y * 400 + x) * 4 + 3)].map((v) => v.toString(16).padStart(2, "0")).join("") };
}

beforeAll(() => void vi.stubGlobal("Path2D", TrazoDePrueba));
afterAll(() => void vi.unstubAllGlobals());

describe("los personajes de la foto", () => {
  it("es el de la lista entera, y sin la lista el de su nombre", () => {
    const gente = Array.from({ length: 60 }, (_, i) => `Ana ${["Rojas", "Choque", "Paz", "Nina"][i % 4]} ${i}`);
    const claves = clavesDeLista(gente), i = claves.findIndex((k, j) => JSON.stringify(grilla(k, "chico", "saluda").trazos) !== JSON.stringify(grilla(clave(gente[j]), "chico", "saluda").trazos));
    expect(i).toBeGreaterThanOrEqual(0);
    const con = dibujar({ nombre: gente[i] as string, gente, gesto: "saluda" }).figura, sin = dibujar({ nombre: gente[i] as string, gesto: "saluda" }).figura;
    expect(sin.length).toBeGreaterThan(10);
    expect(con).not.toEqual(sin);
    // Alguien que no está en esa lista (el nombre de un equipo que cambió) sale con el de su nombre.
    expect(dibujar({ nombre: "Nora Paz", gente, gesto: "saluda" }).figura).toEqual(dibujar({ nombre: "Nora Paz", gesto: "saluda" }).figura);
  });

  it("con miles en la lista no la reparte entera: cada quien va con el de su nombre, y la foto no se hace esperar", () => {
    const gente = Array.from({ length: SIN_REPETIR + 1 }, (_, i) => `Ana ${["Rojas", "Choque", "Paz", "Nina"][i % 4]} ${i}`);
    for (const nombre of gente.slice(-5)) {
      expect(dibujar({ nombre, gente, gesto: "saluda" }).figura).toEqual(dibujar({ nombre, gesto: "saluda" }).figura);
    }
  });

  it("levanta su premio, el que dice su texto, y sin premio no hay nada entre las manos", () => {
    const de = (premio?: string): string[] => dibujar({ nombre: "Ana Quispe", ...(premio ? { premio } : {}) }).siluetas;
    expect(de("Una mochila")).toEqual([imagenDe("mochila").color]);
    expect(de("Mochila para laptop")).toEqual(de("Una mochila"));
    expect(de("Una taza")).toEqual([imagenDe("taza").color]);
    expect(de()).toEqual([]);
  });

  it("sabe qué premios salieron en silueta, y avisa cuando llega cada uno", async () => {
    vi.resetModules();
    let baja: () => void = () => undefined;
    vi.stubGlobal("Image", class { src = ""; decode = (): Promise<void> => new Promise((r) => { baja = r; }); });
    const { crearFigurantes: crear } = await import("./figurantes"), l = new LienzoDePrueba(), c = l.getContext() as CanvasRenderingContext2D;
    Object.assign(c, { fill() {}, stroke() {}, drawImage() {} });
    const pintar = (de: ReturnType<typeof crear>): void => de.premio(c, { tipo: "premio", premio: "Una taza", x: 0, y: 0, lado: 100 });
    const primera = crear("es"), llego = vi.fn();
    pintar(primera);
    const tarde = primera.tarde?.({} as Node) ?? [];
    expect(tarde).toHaveLength(1);
    void tarde[0]?.then(llego);
    await Promise.resolve();
    expect(llego).not.toHaveBeenCalled();
    baja();
    await vi.waitFor(() => expect(llego).toHaveBeenCalled());
    // La próxima foto ya sale entera: no hay nada que esperar.
    const segunda = crear("es");
    pintar(segunda);
    expect(segunda.tarde?.({} as Node)).toEqual([]);
  });

  it("el cuerpo de quien está atrás sigue hasta la placa: nadie queda flotando", () => {
    expect(dibujar({ nombre: "Ana Quispe", y: 300 }).en(200, 370)).toBe("000000");
    expect(dibujar({ nombre: "Ana Quispe", y: 300, hasta: 380 }).en(200, 370)).not.toBe("000000");
  });

  it("sin su muñeco, quien está atrás va de cuerpo entero, con la cabeza donde estaba y parado en su escalón, sin tocar el de al lado", () => {
    for (const [nivel, gesto, celda, tono] of [["grande", "saluda", 4, "claro"], ["chico", "saluda", 6, "claro"], ["chico", "gana", 6, "gana"], ["chico", 0.5, 6, "fondo"]] as const) {
      const cajas: number[][] = [], lugares: { x: number; y: number; k: number }[] = [], pinta = (hasta?: number): string[] => {
        const l = new LienzoDePrueba(), c = l.getContext() as CanvasRenderingContext2D, trazos: string[] = [], lugar = { x: 0, y: 0, k: 1 };
        Object.assign(c, { translate: (x: number, y: number) => Object.assign(lugar, { x, y }), scale: (k: number) => void (lugar.k = k), fillRect: (...r: number[]) => void cajas.push(r), fill: (p: TrazoDePrueba) => void trazos.push(`${String(c.fillStyle)} ${p.d}`), stroke: () => undefined });
        crearFigurantes("es").figura(c, { tipo: "figura", nombre: "Beto Rojas", x: 200, y: 200, celda, nivel, gesto, tono, ...(hasta ? { hasta } : {}) });
        lugares.push(lugar);
        return trazos;
      };
      const caso = `${nivel} ${gesto}`, u = ((nivel === "grande" ? 60 : 20) * celda) / 48;
      pinta();
      expect(cajas, caso).toEqual([]);
      pinta(200 + 60 * u);
      // El escalón empieza donde pisa, 15,6 unidades más abajo que el corte de antes, y es más angosto que quien está al lado.
      const [[x = 0, y = 0, ancho = 0] = []] = cajas;
      expect(Math.abs(y - (200 + 14.6 * u)), caso).toBeLessThanOrEqual(1);
      expect(Math.abs(x + ancho / 2 - 200), caso).toBeLessThanOrEqual(1);
      expect(ancho, caso).toBeLessThan((nivel === "grande" ? 48 : 16) * celda * 0.7);
      // La cabeza, a la misma altura: lo que mide una unidad no cambia, y el piso baja lo que ahora se ve de las piernas.
      const [antes, ahora] = lugares, ladoDe = (cual: "chico" | "grande", pose: boolean): number => (cual === "grande" ? (pose ? 1000 : 480) : pose ? 259 : 144), chica = { a: ladoDe(nivel, gesto !== "saluda"), b: ladoDe("grande", true) };
      expect((ahora?.k ?? 0) * 10, caso).toBeCloseTo(u, 1);
      expect((ahora?.y ?? 0) + (ahora?.k ?? 0) * chica.b - ((antes?.y ?? 0) + (antes?.k ?? 0) * chica.a), caso).toBeCloseTo(15.6 * u, 0);
    }
  });

  it("una persona sin nombre a la vista va con el hueco neutro, y no se le inventa una cara", () => {
    const de = (nombre: string): string[] => dibujar({ nombre, gesto: 0.5, nivel: "chico", tono: "publico" }).figura;
    expect(de("p1:abc").length).toBeGreaterThan(0);
    expect(de("p1:abc")).toEqual(de("p1:xyz"));
    expect(de("p1:abc")).not.toEqual(de("Ana Quispe"));
  });

  it("de una lista de personas sin sus nombres, quien ganó es un lugar: tampoco se le inventa una cara", () => {
    const gente = [lineaDePrueba(1), lineaDePrueba(2)], de = (nombre: string, lista?: string[]): string[] => dibujar({ nombre, ...(lista ? { gente: lista } : {}) }).figura;
    expect(de("Lugar 2 de la lista", gente)).toEqual(de(gente[1] as string, gente));
    expect(de("Lugar 2 de la lista")).not.toEqual(de(gente[1] as string));
  });
});
