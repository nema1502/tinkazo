import { DoubleSide, Group, Mesh, MeshBasicMaterial, PerspectiveCamera, PlaneGeometry, Scene, Texture, type WebGLRenderer } from "three";
import { afterEach, describe, expect, it, vi } from "vitest";
import { abrirPrevia, mundoArmado } from "../previa";
import { armadoPorPartes, deUnaPasada } from "./armado";

/** La placa arma los programas mientras la sala lee el título, sin que la página se quede esperándola (#851). */

afterEach(() => abrirPrevia(false));

function placa(tardan = 0): { renderer: WebGLRenderer; hizo: string[] } {
  const hizo: string[] = [], programs: { isReady(): boolean; getUniforms(): void }[] = [];
  let falta = tardan;
  const renderer = {
    info: { programs },
    compile(o: Mesh) {
      hizo.push(`arma ${o.name}`);
      programs.push({ isReady: () => falta-- <= 0, getUniforms: () => void hizo.push("usa") });
    },
    initTexture: (t: Texture) => void hizo.push(`sube ${t.name}`),
  };
  return { renderer: renderer as unknown as WebGLRenderer, hizo };
}

function escenaCon(): Scene {
  const escena = new Scene(), dibujo = new Texture(), geo = new PlaneGeometry(1, 1), mat = new MeshBasicMaterial({ map: dibujo });
  dibujo.name = "dibujo";
  dibujo.needsUpdate = true;
  for (const name of ["uno", "dos"]) escena.add(Object.assign(new Mesh(geo, mat), { name }));
  const escondido = Object.assign(new Mesh(geo, new MeshBasicMaterial()), { name: "recién al final", visible: false });
  escena.add(new Group().add(escondido));
  return escena;
}

describe("el armado por partes", () => {
  it("con el título arriba no se dibuja hasta que los programas y las texturas están, también los de lo que todavía no se ve", () => {
    abrirPrevia(true);
    const { renderer, hizo } = placa(2), armada = armadoPorPartes(renderer, escenaCon(), new PerspectiveCamera());
    expect(armada()).toBe(false);
    let cuadros = 0;
    while (!mundoArmado()) expect(++cuadros).toBeLessThan(10);
    // Un material, un programa: el de las dos hojas se pide una sola vez.
    expect(hizo).toEqual(["arma uno", "arma recién al final", "usa", "usa", "sube dibujo"]);
    // Dos veces preguntó y la placa seguía armando: esperó al cuadro siguiente en vez de quedarse.
    expect(cuadros).toBe(2);
    expect(armada()).toBe(true);
  });

  it("si la placa no termina nunca, a los tres segundos se dibuja igual", () => {
    abrirPrevia(true);
    let hora = 0;
    const armada = armadoPorPartes(placa(Infinity).renderer, escenaCon(), new PerspectiveCamera(), () => hora);
    armada();
    for (hora = 16; hora < 2900; hora += 16) expect(mundoArmado()).toBe(false);
    hora = 3100;
    expect(mundoArmado()).toBe(true);
    expect(armada()).toBe(true);
  });

  it("si el juego larga antes, o algo falla, se dibuja", () => {
    abrirPrevia(true);
    const { renderer } = placa(Infinity), armada = armadoPorPartes(renderer, escenaCon(), new PerspectiveCamera());
    expect(armada()).toBe(false);
    abrirPrevia(false);
    expect(armada()).toBe(true);
    abrirPrevia(true);
    const aviso = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const rota = armadoPorPartes({ info: {}, compile: () => { throw new Error("sin placa"); } } as unknown as WebGLRenderer, escenaCon(), new PerspectiveCamera());
    rota();
    expect(mundoArmado()).toBe(true);
    expect(rota()).toBe(true);
    aviso.mockRestore();
  });

  it("si el título se salta a medias, lo que faltaba sigue de a poco con el juego ya corriendo, también lo que todavía no se ve", () => {
    abrirPrevia(true);
    // Cada cosa que se le pide a la placa tarda 7 ms: entra una por cuadro.
    let hora = 0;
    const { renderer, hizo } = placa(), compile = renderer.compile.bind(renderer);
    renderer.compile = ((...a: Parameters<typeof compile>) => ((hora += 7), compile(...a))) as typeof renderer.compile;
    const armada = armadoPorPartes(renderer, escenaCon(), new PerspectiveCamera(), () => hora);
    armada();
    expect(mundoArmado()).toBe(false);
    expect(hizo).toEqual(["arma uno"]);
    abrirPrevia(false);
    expect(armada()).toBe(true);
    expect(hizo).toEqual(["arma uno", "arma recién al final"]);
    expect(armada()).toBe(true);
    expect(hizo.at(-1)).toBe("sube dibujo");
    const cuantas = hizo.length;
    armada();
    expect(hizo).toHaveLength(cuantas);
  });

  it("lo que quedó por el tope de tres segundos también sigue, y con la placa todavía armando nunca frena un cuadro", () => {
    abrirPrevia(true);
    let hora = 0;
    const { renderer, hizo } = placa(4), armada = armadoPorPartes(renderer, escenaCon(), new PerspectiveCamera(), () => hora);
    armada();
    expect(mundoArmado()).toBe(false);
    hora = 3100;
    expect(mundoArmado()).toBe(true);
    expect(hizo).not.toContain("usa");
    for (let i = 0; i < 4; i++) expect(armada()).toBe(true);
    expect(hizo.slice(-3)).toEqual(["usa", "usa", "sube dibujo"]);
  });

  it("lo que el juego ya sacó de la escena no se arma", () => {
    abrirPrevia(true);
    let hora = 0;
    const { renderer, hizo } = placa(), compile = renderer.compile.bind(renderer), escena = escenaCon();
    renderer.compile = ((...a: Parameters<typeof compile>) => ((hora += 7), compile(...a))) as typeof renderer.compile;
    const armada = armadoPorPartes(renderer, escena, new PerspectiveCamera(), () => hora);
    armada();
    mundoArmado();
    abrirPrevia(false);
    escena.remove(escena.children[2]!);
    armada();
    expect(hizo).not.toContain("arma recién al final");
    expect(hizo.at(-1)).toBe("sube dibujo");
  });

  it("el juego quieto de un celular se arma solo, un paso por llamada, y hasta entonces no dibuja", () => {
    let hora = 0;
    const caja = { quieta: true, armando: false }, { renderer, hizo } = placa(), compile = renderer.compile.bind(renderer);
    renderer.compile = ((...a: Parameters<typeof compile>) => ((hora += 7), compile(...a))) as typeof renderer.compile;
    const armada = armadoPorPartes(renderer, escenaCon(), new PerspectiveCamera(), () => hora, caja);
    expect(caja.armando).toBe(true);
    expect([armada(), hizo.length, caja.armando]).toEqual([false, 1, true]);
    expect([armada(), hizo.length]).toEqual([false, 2]);
    expect([armada(), hizo.at(-1), caja.armando]).toEqual([true, "sube dibujo", false]);
    // La que va en vivo, en una compu, dibuja desde el primer cuadro.
    const enVivo = { quieta: false, armando: false };
    expect([armadoPorPartes(placa().renderer, escenaCon(), new PerspectiveCamera(), undefined, enVivo)(), enVivo.armando]).toEqual([true, false]);
  });

  it("con el juego corriendo no espera nada", () => {
    const { renderer, hizo } = placa(), armada = armadoPorPartes(renderer, escenaCon(), new PerspectiveCamera());
    expect(armada()).toBe(true);
    expect(hizo).toEqual([]);
  });

  it("lo transparente de dos caras va de una pasada, y lo demás queda como está", () => {
    const escena = new Scene(), geo = new PlaneGeometry(1, 1), aro = new MeshBasicMaterial({ transparent: true, side: DoubleSide }), hoja = new MeshBasicMaterial({ side: DoubleSide });
    escena.add(new Mesh(geo, aro), new Mesh(geo, hoja));
    deUnaPasada(escena);
    expect([aro.forceSinglePass, hoja.forceSinglePass]).toEqual([true, false]);
  });
});
