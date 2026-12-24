import { PerspectiveCamera, Scene, Vector3 } from "three";
import { describe, expect, it, vi } from "vitest";
import type { Motor3D } from "./motor";
import { Basura } from "./motor";
import { fabricaPinata } from "./pinata-3d";
import type { EntradaPinata } from "./pinata-3d-tipos";

/** Las poses que se pidieron en el último cuadro. */
const pedidas = vi.hoisted(() => [] as string[]);
vi.mock("./gente/gente", async (original) => {
  const real = await original<typeof import("./gente/gente")>();
  return { ...real, posar: (...a: Parameters<typeof real.posar>) => (pedidas.push(a[1]), real.posar(...a)) };
});

/** El patio sin placa de video. */
function motorDePrueba(): Motor3D {
  const escena = new Scene(), camara = new PerspectiveCamera(), v = new Vector3();
  return {
    escena, camara, basura: new Basura(), tema: "claro", auditoria: null, ajustes: { nivel: "baja", pixelRatio: 1, sombras: "no", particulas: 0.25, antialias: false },
    renderer: { capabilities: { getMaxAnisotropy: () => 1 }, info: { render: { calls: 0, triangles: 0 } } }, alCambiarNivel: () => undefined,
    proyectar: (x: number, y: number, z: number) => ({ ...v.set(x, y, z).project(camara) }),
    cuadro: (_e: unknown, _perfil: unknown, dibujar: (mapa: never, pose: unknown) => void) => dibujar({} as never, { pos: [0, 0, 10], mira: [0, 0, 0], fov: 0.6, giro: 0 }),
  } as unknown as Motor3D;
}

const NOMBRES = ["Ana", "Beto", "Nora", "Luz", "Iván", "Sara", "Teo", "Rita", "Hugo", "Elsa"];
/** La espera antes de que se abra: pega Ana, y faltan Luz y Hugo, que ya están al frente. */
function espera(asoma: EntradaPinata["ronda"]["asoma"]): EntradaPinata {
  const w = 1366, h = 768, k = h / 720, piso = 0.8 * h - 58 * k, x = w / 2, y = piso - 215 * k, faltan = [3, 8], sale = NOMBRES.map((_, i) => (faltan.includes(i) ? -1 : 4 + i * 0.8));
  return {
    t: 15.9, w, h, u: k, cam: { x, y: piso - 140 * k, zoom: 1.12, rot: 0, sacudonX: 0, sacudonY: 0 }, fase: "hits", mundo: { piso, R: 0.12 * h, k, ks: 1.2 * k, top: 40 * k, restY: y },
    olla: { x, y, rot: 0, escX: 1, escY: 1, ver: true, grietas: 4 }, cuerda: { x, y: -200 * k }, chico: { busca: x, vueltas: 3, inclina: 0, mareo: 0, paso: 0, amp: 0, golpe: null },
    ronda: { nombres: NOMBRES, colores: NOMBRES.map(() => 0xe93d9c), pega: 0, estrellas: 1, sale, llega: sale.map((s) => (s < 0 ? -1 : s + 0.6)), faltan, desde: 12, corren: [], luces: [], ritmo: 1, asoma },
    golpes: [], rotura: -1, corona: -3,
  };
}

describe("el dulce que casi sale", () => {
  it("su persona se agarra la cara y nunca hace el gesto de ganar: atajar es salir, y se salvó", () => {
    const poses = (asoma: EntradaPinata["ronda"]["asoma"]): string[] => {
      const vista = fabricaPinata(motorDePrueba(), { tema: "claro", auditar: false });
      vista.frame(espera(asoma));
      pedidas.length = 0;
      vista.frame(espera(asoma));
      return [...pedidas];
    };
    expect(poses(null).length).toBeGreaterThanOrEqual(NOMBRES.length);
    expect(poses(null)).not.toContain("lamenta");
    const van = poses({ quien: 8, cuanto: 0.9 });
    expect(van.filter((x) => x === "lamenta")).toHaveLength(1);
    expect(van).not.toContain("gana");
  });
});
