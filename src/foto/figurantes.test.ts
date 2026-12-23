import { describe, expect, it } from "vitest";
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

function dibujar(g: Partial<Figura> & { nombre: string }): { l: LienzoDePrueba; en: (x: number, y: number) => string; siluetas: string[] } {
  const l = new LienzoDePrueba(), c = l.getContext() as CanvasRenderingContext2D, siluetas: string[] = [];
  l.width = 400;
  l.height = 400;
  // Acá no bajan imágenes: de cada premio sale su silueta, que es lo único que se rellena sin ser un rectángulo.
  c.fill = () => void siluetas.push(String(c.fillStyle));
  crearFigurantes("es").figura(c, { tipo: "figura", x: 200, y: 390, celda: 4, nivel: "grande", gesto: "gana", tono: "gana", ...g });
  return { l, siluetas, en: (x, y) => [...l.datos.subarray((y * 400 + x) * 4, (y * 400 + x) * 4 + 3)].map((v) => v.toString(16).padStart(2, "0")).join("") };
}

describe("los personajes de la foto", () => {
  it("es el de la lista entera, y sin la lista el de su nombre", () => {
    const gente = Array.from({ length: 60 }, (_, i) => `Ana ${["Rojas", "Choque", "Paz", "Nina"][i % 4]} ${i}`);
    const claves = clavesDeLista(gente), i = claves.findIndex((k, j) => JSON.stringify(grilla(k, "chico", "saluda")) !== JSON.stringify(grilla(clave(gente[j]), "chico", "saluda")));
    expect(i).toBeGreaterThanOrEqual(0);
    const con = dibujar({ nombre: gente[i] as string, gente, gesto: "saluda" }).l.datos, sin = dibujar({ nombre: gente[i] as string, gesto: "saluda" }).l.datos;
    expect(Buffer.from(con).equals(Buffer.from(sin))).toBe(false);
    // Alguien que no está en esa lista (el nombre de un equipo que cambió) sale con el de su nombre.
    expect(Buffer.from(dibujar({ nombre: "Nora Paz", gente, gesto: "saluda" }).l.datos).equals(Buffer.from(dibujar({ nombre: "Nora Paz", gesto: "saluda" }).l.datos))).toBe(true);
  });

  it("con miles en la lista no la reparte entera: cada quien va con el de su nombre, y la foto no se hace esperar", () => {
    const gente = Array.from({ length: SIN_REPETIR + 1 }, (_, i) => `Ana ${["Rojas", "Choque", "Paz", "Nina"][i % 4]} ${i}`);
    for (const nombre of gente.slice(-5)) {
      expect(Buffer.from(dibujar({ nombre, gente, gesto: "saluda" }).l.datos).equals(Buffer.from(dibujar({ nombre, gesto: "saluda" }).l.datos))).toBe(true);
    }
  });

  it("levanta su premio, el que dice su texto, y sin premio no hay nada entre las manos", () => {
    const de = (premio?: string): string[] => dibujar({ nombre: "Ana Quispe", ...(premio ? { premio } : {}) }).siluetas;
    expect(de("Una mochila")).toEqual([imagenDe("mochila").color]);
    expect(de("Mochila para laptop")).toEqual(de("Una mochila"));
    expect(de("Una taza")).toEqual([imagenDe("taza").color]);
    expect(de()).toEqual([]);
  });

  it("el cuerpo de quien está atrás sigue hasta la placa: nadie queda flotando", () => {
    expect(dibujar({ nombre: "Ana Quispe", y: 300 }).en(200, 370)).toBe("000000");
    expect(dibujar({ nombre: "Ana Quispe", y: 300, hasta: 380 }).en(200, 370)).not.toBe("000000");
  });

  it("una persona sin nombre a la vista va con el hueco neutro, y no se le inventa una cara", () => {
    const de = (nombre: string): Buffer => Buffer.from(dibujar({ nombre, gesto: 0.5, nivel: "chico", tono: "publico" }).l.datos);
    expect(de("p1:abc").equals(de("p1:xyz"))).toBe(true);
    expect(de("p1:abc").equals(de("Ana Quispe"))).toBe(false);
  });

  it("de una lista de personas sin sus nombres, quien ganó es un lugar: tampoco se le inventa una cara", () => {
    const gente = [lineaDePrueba(1), lineaDePrueba(2)], de = (nombre: string, lista?: string[]): Buffer => Buffer.from(dibujar({ nombre, ...(lista ? { gente: lista } : {}) }).l.datos);
    expect(de("Lugar 2 de la lista", gente).equals(de(gente[1] as string, gente))).toBe(true);
    expect(de("Lugar 2 de la lista").equals(de(gente[1] as string))).toBe(false);
  });
});
