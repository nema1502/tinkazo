import { describe, expect, it } from "vitest";
import { clave } from "../personajes/clave";
import { grilla } from "../personajes/figuras";
import { clavesDeLista } from "../personajes/lista";
import { crearFigurantes, SIN_REPETIR } from "./figurantes";
import { LienzoDePrueba } from "./lienzo-de-prueba";
import type { Figura } from "./medir";

/** Quién sale dibujado en la foto: el personaje de cada persona, el mismo que en la herramienta, y lo que levanta. */

function dibujar(g: Partial<Figura> & { nombre: string }): { l: LienzoDePrueba; en: (x: number, y: number) => string } {
  const l = new LienzoDePrueba();
  l.width = 400;
  l.height = 400;
  crearFigurantes("es").figura(l.getContext() as CanvasRenderingContext2D, { tipo: "figura", x: 200, y: 390, celda: 4, nivel: "grande", gesto: "gana", tono: "gana", ...g });
  return { l, en: (x, y) => [...l.datos.subarray((y * 400 + x) * 4, (y * 400 + x) * 4 + 3)].map((v) => v.toString(16).padStart(2, "0")).join("") };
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
    const de = (premio: string): Buffer => Buffer.from(dibujar({ nombre: "Ana Quispe", premio }).l.datos);
    expect(de("Una mochila").equals(de("Mochila para laptop"))).toBe(true);
    expect(de("Una mochila").equals(de("Una taza"))).toBe(false);
    // El premio va arriba de la cabeza, al medio: su lugar está vacío si no hay ninguno.
    expect(dibujar({ nombre: "Ana Quispe" }).en(200, 70)).toBe("000000");
    expect(dibujar({ nombre: "Ana Quispe", premio: "Una mochila" }).en(200, 70)).not.toBe("000000");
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
});
