import { DirectionalLight, DoubleSide, Group, Mesh, MeshBasicMaterial, PerspectiveCamera, Scene, WebGLRenderTarget, type WebGLRenderer } from "three";
import { describe, expect, it } from "vitest";
import { crearFoto3D } from "./foto-de-llegada-3d";

/** El cuadro del cruce es el que más se mira: lo que la foto necesita queda hecho tres segundos antes. */

function placa() {
  const compilado: { que: unknown; donde: unknown; luces: unknown }[] = [], reservadas: unknown[] = [];
  const programs: unknown[] = [], hechos = new Set<unknown>();
  let destino: unknown = null, ancho = 800;
  const renderer = {
    getDrawingBufferSize: (v: { set(x: number, y: number): unknown }) => v.set(ancho, 450), initRenderTarget: (t: unknown) => void reservadas.push(t), setRenderTarget: (t: unknown) => void (destino = t),
    info: { programs },
    compile: (que: { material?: { color?: unknown; side: unknown } }, _camara: unknown, luces?: unknown) => {
      compilado.push({ que, donde: destino, luces });
      // Dos materiales que solo cambian de color comparten programa.
      if (que.material && !hechos.has(que.material.side)) programs.push(hechos.add(que.material.side));
    }, render: () => undefined,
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

  it("en un momento tranquilo la adelanta de a un material, con las luces de la escena y fuera del lienzo", () => {
    const p = placa(), foto = crearFoto3D(p.renderer, true), escena = new Scene(), camara = new PerspectiveCamera(), lana = new MeshBasicMaterial(), grupo = new Group();
    const una = new Mesh(undefined, lana), otra = new Mesh(undefined, lana), arco = new Mesh(undefined, new MeshBasicMaterial());
    grupo.add(otra, arco);
    escena.add(new DirectionalLight(), una, grupo);
    foto.adelantar(escena, camara);
    expect(p.compilado).toHaveLength(1);
    for (let i = 0; i < 20; i++) foto.adelantar(escena, camara);
    // La que comparte material no se compila dos veces, y la luz y el grupo no se compilan solos.
    expect(p.compilado.map((c) => c.que)).toEqual([arco, una]);
    expect(p.compilado.every((c) => c.luces === escena && c.donde instanceof WebGLRenderTarget)).toBe(true);
    expect(p.destino()).toBeNull();
    expect(p.reservadas).toHaveLength(0);
    foto.destruir();
  });

  it("los materiales que comparten programa pasan de largo: en cada vez sale un programa nuevo", () => {
    const p = placa(), foto = crearFoto3D(p.renderer, true), escena = new Scene(), camara = new PerspectiveCamera();
    const doble = new Mesh(undefined, new MeshBasicMaterial({ side: DoubleSide })), comunes = Array.from({ length: 9 }, () => new Mesh(undefined, new MeshBasicMaterial()));
    escena.add(doble, ...comunes);
    foto.adelantar(escena, camara);
    foto.adelantar(escena, camara);
    expect(p.compilado).toHaveLength(10);
    foto.destruir();
  });
});
