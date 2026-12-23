import { Color, Group, Mesh, SphereGeometry, type BufferGeometry, type Material, type Vector3 } from "three";
import type { Basura } from "./motor";
import { bulto, esculpir, Fusion, fundir, inflar, Lustres, palo, ruido, tubo, type Sdf, type Tema } from "./sapo-3d-luz";
import { forma } from "./sapo-3d-moldes";

/**
 * El perro del patio: criollo, color canela, dormido hecho un ovillo sobre los ladrillos. Respira y cada tanto mueve una oreja. Cuando
 * se larga la lluvia se despierta, se sacude y mueve la cola. No sabe nada del sorteo.
 */

const CANELA = 0xd08a4c;
const LOMO = 0x9a5a2c;
const BLANCO = 0xf6e6cf;

export interface Perro {
  grupo: Group;
  /** A la hora `t`. `llueve` es la hora en que se largó la lluvia, o -1. */
  cuadro(t: number, llueve: number, luz: number): void;
}

export function armarPerro(b: Basura, mat: Lustres, tinta: Material, tema: Tema, fina: boolean): Perro {
  const grupo = new Group(), lomo = new Color(LOMO), blanco = new Color(BLANCO);
  const pelo = (claro: (p: Vector3) => number) => (p: Vector3, n: Vector3, s: Color): void => {
    s.setHex(CANELA).lerp(lomo, Math.min(0.8, Math.max(0, n.y - 0.1) * (0.5 + 0.7 * ruido(p.x * 5 + 9, p.z * 5 + 9, 51)))).lerp(blanco, Math.min(1, Math.max(0, claro(p))));
  };
  const cuerpo: Sdf = fundir(0.16, bulto(0, 0.2, 0, 0.46, 0.21, 0.32), bulto(0.27, 0.22, 0.04, 0.23, 0.23, 0.26), bulto(-0.27, 0.2, 0.06, 0.21, 0.2, 0.22));
  const cabeza: Sdf = fundir(0.07, bulto(-0.5, 0.17, 0.27, 0.15, 0.13, 0.135), palo([-0.54, 0.13, 0.32], [-0.62, 0.08, 0.45], 0.085, 0.058));
  const pata = (x0: number, z0: number, x1: number, z1: number): BufferGeometry => tubo([[x0, 0.07, z0], [(x0 + x1) / 2, 0.055, (z0 + z1) / 2 + 0.03], [x1, 0.05, z1]], (u) => 0.062 - 0.012 * u, 9, 7);
  const partes = (): readonly (readonly [BufferGeometry, (p: Vector3) => number])[] => [
    [esculpir(cuerpo, [0, 0.2, 0.02], 0.9, fina ? 32 : 18, fina ? 20 : 12), (p) => (0.1 - p.y) * 6],
    // El hocico y la raya de la frente, blancos.
    [esculpir(cabeza, [-0.51, 0.15, 0.29], 0.5, fina ? 24 : 16, fina ? 16 : 11), (p) => (p.z - 0.37) * 14 + Math.max(0, 1 - Math.abs(p.x + 0.52) * 26) * (p.y - 0.2) * 12],
    [pata(-0.3, 0.2, -0.3, 0.46), (p) => (p.z - 0.36) * 12], [pata(0.3, 0.22, 0.02, 0.36), (p) => (0.12 - p.x) * 12],
  ];
  // El cuerpo con su nariz, y su contorno.
  const conSuPelo = (): BufferGeometry => {
    const f = new Fusion(tema);
    for (const [g, claro] of partes()) f.sumar(g, { luz: false, color: pelo(claro) });
    return f.sumar(new SphereGeometry(0.026, 10, 8).translate(-0.655, 0.105, 0.49), { luz: false, color: 0x2a1a1c }).geometria();
  }, contorno = (): BufferGeometry => {
    const c = new Fusion(tema);
    for (const [g] of partes()) c.sumar(inflar(g, 0.012), { luz: false, color: 0 });
    return c.geometria();
  };
  // Los ojos cerrados, y abiertos.
  const cerrados = new Fusion(tema), abiertos = new Fusion(tema);
  for (const [x, z] of [[-0.6, 0.345], [-0.47, 0.385]] as const) {
    abiertos.sumar(new SphereGeometry(0.03, 10, 8).translate(x, 0.196, z + 0.006), { luz: false, color: 0x1c1216 });
    abiertos.sumar(new SphereGeometry(0.0095, 6, 5).translate(x + 0.008, 0.21, z + 0.034), { luz: false, color: 0xffffff });
    cerrados.sumar(tubo([[x - 0.028, 0.196, z + 0.008], [x, 0.184, z + 0.024], [x + 0.028, 0.194, z + 0.012]], () => 0.0065, 5, 5), { luz: false, color: 0x2a1a1c });
  }
  const peludo = mat.de("piel", 0xffffff, { vertices: true, propio: "perro" }), oscuro = mat.de("piel", LOMO, { propio: "perro-oscuro" });
  const duerme = new Group();
  grupo.add(duerme);
  const dormido = new Mesh(cerrados.geometria(b), peludo), despierto = new Mesh(abiertos.geometria(b), peludo);
  duerme.add(new Mesh(b.add(forma(`perro ${fina}`, conSuPelo)), peludo), new Mesh(b.add(forma(`perro contorno ${fina}`, contorno)), tinta), dormido, despierto);
  const suelta = (g: BufferGeometry, x: number, y: number, z: number): Mesh => {
    const m = new Mesh(b.add(g), oscuro);
    m.add(new Mesh(b.add(inflar(g, 0.01)), tinta));
    m.position.set(x, y, z);
    duerme.add(m);
    return m;
  };
  const oreja = (s: number): BufferGeometry => esculpir(bulto(0.02 * s, -0.045, 0.01, 0.042, 0.075, 0.03), [0.02 * s, -0.045, 0.01], 0.2, 14, 10);
  const orejas = [suelta(oreja(-1), -0.63, 0.24, 0.23), suelta(oreja(1), -0.385, 0.25, 0.27)];
  const cola = suelta(tubo([[0, 0, 0], [0.12, 0.0, 0.14], [0.08, -0.02, 0.3], [-0.08, -0.02, 0.36]], (u) => 0.042 - 0.02 * u, 8, 10), 0.4, 0.1, 0.02);
  const base = [peludo.color.clone(), oscuro.color.clone()];
  return {
    grupo,
    cuadro(t, llueve, luz) {
      const x = llueve >= 0 ? t - llueve - 0.15 : -1;
      const r = Math.sin(t * 1.9);
      duerme.scale.set(1 + 0.006 * r, 1 + 0.028 * r, 1 + 0.006 * r);
      // Una oreja, un tironcito cada cinco segundos.
      const u = t % 5.3;
      (orejas[1] as Mesh).rotation.x = u < 0.4 ? 0.35 * Math.sin((u / 0.4) * Math.PI * 3) * (1 - u / 0.4) : 0;
      // Se sacude el agua, como todo perro: de costado a costado, rápido, y se va calmando.
      const sacude = x > 0.1 && x < 1.1 ? Math.sin(x * 46) * Math.sin(Math.PI * Math.min(1, (x - 0.1) / 1)) : 0;
      dormido.visible = x <= 0;
      despierto.visible = x > 0;
      duerme.rotation.set(0, 0.05 * sacude, 0.09 * sacude);
      duerme.position.y = x > 0 ? 0.035 * Math.min(1, x / 0.15) * Math.abs(sacude) : 0;
      for (const [i, s] of [[0, -1], [1, 1]] as const) (orejas[i] as Mesh).rotation.z = s * (0.55 + 0.75 * Math.abs(sacude)) + 0.25 * sacude;
      cola.rotation.y = x > 0 ? 0.32 * Math.sin(x * 13) : 0.03 * Math.sin(t * 0.8);
      peludo.color.copy(base[0] as Color).multiplyScalar(0.4 + 0.6 * luz);
      oscuro.color.copy(base[1] as Color).multiplyScalar(0.4 + 0.6 * luz);
    },
  };
}
