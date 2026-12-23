import { PerspectiveCamera, Scene, WebGLRenderTarget, type WebGLRenderer } from "three";
import { describe, expect, it } from "vitest";
import { crearFoto3D } from "./foto-de-llegada-3d";

/** El cuadro del cruce es el que más se mira: lo que la foto necesita queda hecho tres segundos antes. */

function placa() {
  const compilado: { que: unknown; donde: unknown }[] = [], reservadas: unknown[] = [];
  let destino: unknown = null, ancho = 800;
  const renderer = {
    getDrawingBufferSize: (v: { set(x: number, y: number): unknown }) => v.set(ancho, 450), initRenderTarget: (t: unknown) => void reservadas.push(t), setRenderTarget: (t: unknown) => void (destino = t),
    compile: (que: unknown) => void compilado.push({ que, donde: destino }), render: () => undefined,
  } as unknown as WebGLRenderer;
  return { renderer, compilado, reservadas, destino: () => destino, medir: (w: number) => void (ancho = w) };
}

describe("la foto de llegada en 3D", () => {
  it("compila la escena entera para la textura de la toma antes del cruce, una sola vez, y deja la placa como estaba", () => {
    const p = placa(), foto = crearFoto3D(p.renderer, true), escena = new Scene(), camara = new PerspectiveCamera();
    for (let i = 0; i < 180; i++) foto.preparar(escena, camara);
    const suya = p.compilado.filter((c) => c.que === escena);
    expect(suya).toHaveLength(1);
    expect(suya[0]?.donde).toBeInstanceOf(WebGLRenderTarget);
    expect(p.reservadas).toEqual([suya[0]?.donde]);
    expect(p.compilado).toHaveLength(2);
    expect(p.destino()).toBeNull();
    // Si la pantalla cambia de tamaño, la textura es otra y los programas siguen sirviendo.
    p.medir(400);
    foto.preparar(escena, camara);
    expect(p.reservadas).toHaveLength(2);
    expect(p.compilado).toHaveLength(2);
    foto.destruir();
  });
});
