import { describe, expect, it } from "vitest";
import { BARRIDO, lugaresDe } from "../pixi/pinata-ronda";
import { fiestaDe, sacudidaDe } from "./pinata-3d";
import { FOCOS, MESA, TORTA, luzDelPatio, moldeDeLaCasa, moldeDeLaTorta, moldeDelPiso } from "./pinata-3d-casa";
import { colorDelCielo, moldeDeLejos, moldeDelCielo, solEnElCielo } from "./pinata-3d-lejos";
import { HORAS, type Molde } from "./pinata-3d-molde";
import { ejeDelPico, moldeDeLaPinata, moldeDeRajaduras, vueloDelConfite } from "./pinata-3d-pina";
import { moldeDeBancas } from "./pinata-3d-ronda";

const TEMAS = ["oscuro", "claro"] as const;
/** La caja de lo que hay entre dos puntos de un molde. */
const caja = (m: Molde, de = 0, a = m.pos.length / 3): { x: [number, number]; y: [number, number]; z: [number, number] } => {
  const r = { x: [Infinity, -Infinity], y: [Infinity, -Infinity], z: [Infinity, -Infinity] } as { x: [number, number]; y: [number, number]; z: [number, number] };
  for (let i = de; i < a; i++) for (const [k, e] of [["x", 0], ["y", 1], ["z", 2]] as const) {
    r[k][0] = Math.min(r[k][0], m.pos[i * 3 + e]!);
    r[k][1] = Math.max(r[k][1], m.pos[i * 3 + e]!);
  }
  return r;
};
const sano = (m: Molde): void => {
  for (const xs of [m.pos, m.nor, m.col, m.aire]) expect(xs.every(Number.isFinite)).toBe(true);
  expect(m.nor).toHaveLength(m.pos.length);
  expect(m.col).toHaveLength(m.pos.length);
  expect(m.aire).toHaveLength((m.pos.length / 3) * 2);
};

describe("la fiesta del papel", () => {
  it("el papel se levanta con el palo y con la rotura, que son de todos", () => {
    expect(fiestaDe(-1, -1)).toBe(0);
    expect(sacudidaDe(-1)).toBe(0);
    // Un palo lo levanta un rato. La rotura, del todo.
    expect(fiestaDe(0.4, -1)).toBeGreaterThan(0.3);
    expect(fiestaDe(0.4, -1)).toBeLessThan(0.5);
    expect(fiestaDe(1.5, -1)).toBe(0);
    expect(fiestaDe(3, 0.5)).toBe(1);
    expect(sacudidaDe(0)).toBe(1);
    expect(sacudidaDe(1)).toBeLessThan(0.01);
  });
});

describe("las bancas de la gente", () => {
  it("cada quien que va subido pisa la suya, y ninguna se mete donde barre la piñata ni en la mesa", () => {
    for (const tema of TEMAS) for (const parada of [false, true]) {
      const m = moldeDeBancas(tema, parada), c = caja(m);
      sano(m);
      expect(-c.z[1]).toBeGreaterThan((parada ? BARRIDO.parada : BARRIDO.ancha).z);
      expect(c.z[0]).toBeGreaterThan(MESA.z1);
      expect(c.y[0]).toBeGreaterThanOrEqual(0);
      for (const l of lugaresDe(parada).filter((x) => x.fila > 0 && x.fila < (parada ? 9 : 2))) {
        let pisa = false;
        for (let i = 0; i < m.pos.length; i += 9) {
          const xs = [0, 3, 6].map((k) => m.pos[i + k]!), ys = [1, 4, 7].map((k) => m.pos[i + k]!), zs = [2, 5, 8].map((k) => m.pos[i + k]!);
          if (ys.every((y) => Math.abs(y - l.y) < 1) && Math.min(...xs) <= l.x && Math.max(...xs) >= l.x && Math.min(...zs) <= l.z + 2 && Math.max(...zs) >= l.z - 2) pisa = true;
        }
        expect(pisa, `${parada} ${l.x} ${l.z}`).toBe(true);
      }
    }
  });
});

describe("la piñata de papel", () => {
  it("es la de siete picos, con las puntas donde el 2D las espera", () => {
    const m = moldeDeLaPinata("claro");
    sano(m);
    const todo = caja(m);
    // Las puntas llegan a 1,75 radios, que es lo que los nombres esquivan. De alto, un poco más por las borlas.
    for (let i = 0; i < 7; i++) expect(Math.hypot(...ejeDelPico(i))).toBeCloseTo(1, 9);
    expect(todo.x[1]).toBeLessThan(1.9);
    expect(todo.x[0]).toBeGreaterThan(-1.9);
    expect(todo.y[1]).toBeGreaterThan(1.7);
    expect(todo.y[1]).toBeLessThan(1.9);
    // Gire lo que gire sobre su soga, no llega a la primera tira de papel picado: 150 unidades atrás, con un radio de 94 como mucho.
    let atras = 0;
    for (let i = 0; i < m.pos.length; i += 3) atras = Math.max(atras, Math.hypot(m.pos[i]!, m.pos[i + 2]!) * Math.sin(0.43 + Math.abs(Math.atan2(m.pos[i + 2]!, Math.abs(m.pos[i]!)))));
    expect(atras * 94).toBeLessThan(150);
  });

  it("pesa poco: menos de quince mil triángulos, y con flecos gruesos, menos de siete mil", () => {
    expect(moldeDeLaPinata("oscuro").triangulos).toBeLessThan(15000);
    expect(moldeDeLaPinata("oscuro", 1.5).triangulos).toBeLessThan(8500);
  });

  it("cada palo abre una rajadura más, y todas miden lo mismo de puntos", () => {
    const { molde, porPalo } = moldeDeRajaduras();
    sano(molde);
    expect(molde.pos.length / 3).toBe(porPalo * 8);
  });

  it("los confites caen, rebotan y se quedan en el piso, sin saltos ni hundirse", () => {
    for (const vy of [30, 200, 460]) {
      let antes = vueloDelConfite(0, 200, vy, 1080, 5);
      expect(antes).toEqual({ y: 200, anda: 0 });
      for (let t = 0; t < 6; t += 1 / 120) {
        const v = vueloDelConfite(t, 200, vy, 1080, 5);
        expect(v.y).toBeGreaterThanOrEqual(5 - 1e-6);
        expect(Math.abs(v.y - antes.y)).toBeLessThan(12);
        expect(v.anda).toBeGreaterThanOrEqual(antes.anda - 1e-9);
        antes = v;
      }
      expect(antes.y).toBeCloseTo(5, 6);
    }
  });
});

describe("el patio lleva su luz pintada", () => {
  it("todo lo que se arma tiene sus puntos sanos, y el patio entero entra en un celular", () => {
    for (const tema of TEMAS) {
      const casa = moldeDeLaCasa(tema), torta = moldeDeLaTorta(tema), piso = moldeDelPiso(tema), lejos = moldeDeLejos(tema), cielo = moldeDelCielo(tema);
      for (const m of [casa, torta, piso.molde, lejos, cielo]) sano(m);
      expect(piso.uv).toHaveLength((piso.molde.pos.length / 3) * 2);
      expect(casa.triangulos + torta.triangulos + piso.molde.triangulos + lejos.triangulos + cielo.triangulos).toBeLessThan(60000);
    }
  }, 20000);

  it("el piso sigue hasta donde llega la pantalla en la fiesta", () => {
    // Con 24 que ganan en un celular parado, el borde de abajo cae a 4531 de la piñata: antes se veía un corte y, abajo, negro.
    const z = moldeDelPiso("oscuro").molde.pos.filter((_, i) => i % 3 === 2);
    expect(z.reduce((m, v) => Math.max(m, v), 0)).toBeGreaterThan(4600);
  }, 20000);

  it("el cielo sigue por debajo del horizonte: con la cámara muy lejos, entre los cerros se veía negro", () => {
    for (const tema of TEMAS) {
      const { pos } = moldeDelCielo(tema);
      let bajo = 0;
      for (let i = 0; i < pos.length; i += 3) bajo = Math.min(bajo, Math.atan2(pos[i + 1]!, Math.hypot(pos[i]!, pos[i + 2]!)));
      expect(bajo).toBeLessThan(-0.25);
    }
  });

  it("con la misma hora sale el mismo patio", () => {
    expect(moldeDeLaCasa("oscuro").col).toEqual(moldeDeLaCasa("oscuro").col);
  }, 20000);

  it("de noche cada foco deja su mancha de color en el piso, y de día casi no se nota", () => {
    const f = FOCOS[0]!, arriba = [0, 1, 0] as const;
    const cerca = luzDelPatio("oscuro")([f.x, 0, f.z], arriba), lejos = luzDelPatio("oscuro")([f.x - 500, 0, f.z + 700], arriba);
    // El primero es rosado: suma mucho más rojo que verde.
    expect(cerca[0] - lejos[0]).toBeGreaterThan(0.2);
    expect(cerca[0] - lejos[0]).toBeGreaterThan(2 * (cerca[1] - lejos[1]));
    const dia = luzDelPatio("claro")([f.x, 0, f.z], arriba), diaLejos = luzDelPatio("claro")([f.x - 500, 0, f.z + 700], arriba);
    expect(dia[0] - diaLejos[0]).toBeLessThan(0.1);
  });

  it("el cielo es más claro cerca del sol y nunca un color liso", () => {
    for (const tema of TEMAS) {
      const h = HORAS[tema], brillo = (a: number, s: number): number => colorDelCielo(h, a, s).reduce((x, y) => x + y, 0);
      expect(solEnElCielo(tema).el).toBeGreaterThan(0);
      if (tema === "oscuro") expect(brillo(0.1, 0)).toBeGreaterThan(brillo(0.1, 1));
      expect(brillo(0.02, 2)).not.toBeCloseTo(brillo(0.5, 2), 1);
    }
  });

  it("la torta queda a la vista en las dos pantallas, sobre la mesa", () => {
    for (const x of Object.values(TORTA)) expect(Math.abs(x) + 44).toBeLessThan(MESA.x);
    const t = caja(moldeDeLaTorta("claro"));
    expect(t.y[0]).toBeGreaterThanOrEqual(MESA.alto);
    expect(t.z[0]).toBeGreaterThan(MESA.z0 - 3);
    expect(t.z[1]).toBeLessThan(MESA.z1 + 3);
  });
});
