import { readFileSync } from "node:fs";
import { Color, Vector3 } from "three";
import { describe, expect, it } from "vitest";
import { holeLayout } from "../pixi/sapo-plan";
import { crearMapa } from "./camara";
import { alLadoDeLaRana, alturaRana, alzaDelGolpe, camaraDelTiro, conCielo, deltaCamara, HUELLA_RANA, lugarDelMundo, perfilDelTiro, perfilSapo, proyectorDe } from "./sapo-3d";
import { ALTO_CABLE, alturaCable, brilloEn, bulto, esculpir, FOCOS, fundir, luzEn, POSTES } from "./sapo-3d-luz";
import { piezasDeRana } from "./sapo-3d-rana";

const ARCHIVOS = ["sapo-3d.ts", "sapo-3d-luz.ts", "sapo-3d-texturas.ts", "sapo-3d-cielo.ts", "sapo-3d-patio.ts", "sapo-3d-rana.ts", "sapo-3d-gente.ts", "sapo-3d-lugares.ts", "sapo-3d-perro.ts", "sapo-3d-ranitas.ts", "sapo-3d-fuente.ts", "sapo-3d-lluvia.ts"];
const fuente = (f: string): string => readFileSync(new URL(`./${f}`, import.meta.url), "utf8");

describe("el patio del sapo es el mismo en todas las pantallas", () => {
  it("no usa el azar en ninguno de sus archivos, y las únicas luces de three.js son las dos de los muñecos, sin sombra", () => {
    for (const f of ARCHIVOS) {
      expect(fuente(f), f).not.toMatch(/Math\.random|Date\.now|performance\.now/);
      if (f !== "sapo-3d-gente.ts") expect(fuente(f), f).not.toMatch(/\b(?:PointLight|SpotLight|DirectionalLight|HemisphereLight)\b/);
    }
    const luces = fuente("sapo-3d-gente.ts").match(/new (?:\w+)Light\(/g);
    expect(luces).toEqual(["new HemisphereLight(", "new DirectionalLight("]);
    expect(fuente("sapo-3d-gente.ts")).not.toMatch(/castShadow = true/);
  });

  it("los focos cuelgan del cable, por debajo de los postes, y ninguno queda en el piso ni detrás de la pared", () => {
    expect(FOCOS.length).toBe((POSTES.length - 1) * 4);
    for (const [x, y, z] of FOCOS) {
      expect(y).toBeLessThan(alturaCable(x));
      expect(y).toBeGreaterThan(0.6);
      expect(z).toBeGreaterThan(0.1);
    }
    for (const x of POSTES) expect(alturaCable(x)).toBeCloseTo(ALTO_CABLE, 6);
  });

  it("de noche alumbran los focos de verdad: cerca de uno hay más luz, más cálida, y lejos queda el violeta", () => {
    const n = new Vector3(0, 0, 1), cerca = new Color(), lejos = new Color(), [x, y] = FOCOS[5] as readonly [number, number, number];
    luzEn("oscuro", x, y, 0, n, cerca);
    luzEn("oscuro", x, -0.98, 12, n, lejos);
    expect(cerca.r).toBeGreaterThan(lejos.r * 4);
    expect(cerca.r).toBeGreaterThan(cerca.b * 1.8);
    expect(lejos.b).toBeGreaterThan(lejos.r);
  });

  it("de día alumbra el sol: el piso, más claro que lo que le da la espalda", () => {
    const piso = luzEn("claro", 0, 0, 3, new Vector3(0, 1, 0), new Color()), sombra = luzEn("claro", 0, 0, 3, new Vector3(0.5, -0.5, -0.7).normalize(), new Color());
    expect(piso.r).toBeGreaterThan(sombra.r * 1.8);
    expect(sombra.r).toBeGreaterThan(0.3);
  });

  it("los brillos pintados no se van de rango y tienen luz y sombra", () => {
    for (const tipo of ["metal", "esmalte", "piel"] as const) for (const tema of ["claro", "oscuro"] as const) {
      const c = [0, 0, 0];
      let min = 9, max = 0;
      for (let y = -0.9; y <= 0.9; y += 0.1) for (let x = -0.9; x <= 0.9; x += 0.1) {
        if (Math.hypot(x, y) > 0.98) continue;
        brilloEn(tipo, tema, x, y, c);
        for (const v of c) expect(Number.isFinite(v) && v >= 0).toBe(true);
        min = Math.min(min, c[0] as number);
        max = Math.max(max, c[0] as number);
      }
      expect(max - min, `${tipo} ${tema}`).toBeGreaterThan(0.4);
    }
  });

  it("esculpir apoya la malla sobre la forma, con las normales para afuera", () => {
    const f = fundir(0.2, bulto(0, 0, 0, 1, 0.6, 0.8), bulto(0.5, 0.4, 0, 0.4, 0.4, 0.4)), g = esculpir(f, [0, 0, 0], 2, 24, 16);
    const P = g.getAttribute("position"), N = g.getAttribute("normal");
    for (let i = 0; i < P.count; i++) {
      expect(Math.abs(f(P.getX(i), P.getY(i), P.getZ(i)))).toBeLessThan(0.03);
      expect(P.getX(i) * N.getX(i) + P.getY(i) * N.getY(i) + P.getZ(i) * N.getZ(i)).toBeGreaterThan(0);
    }
  });
});

describe("la rana de bronce ocupa el lugar que las argollas respetan", () => {
  const FR = 0.34, OJOS = [[-0.45, 1.1], [0.45, 1.1]] as const;

  it("su cuerpo no pasa la altura con la que las argollas le saltan por encima, salvo los ojos, y todo entra en su huella", () => {
    for (const g of piezasDeRana(true)) {
      const P = g.getAttribute("position");
      for (let i = 0; i < P.count; i++) {
        const x = P.getX(i), y = P.getY(i), z = P.getZ(i);
        expect(y).toBeGreaterThan(-0.06);
        expect(Math.hypot((x * FR) / HUELLA_RANA.x, (z * FR) / HUELLA_RANA.z), `${x.toFixed(2)},${y.toFixed(2)},${z.toFixed(2)}`).toBeLessThan(1.03);
        const tope = alturaRana(x * FR, z * FR, FR) / FR, ojo = OJOS.some(([ox]) => Math.hypot(x - ox, z + 0.06) < 0.55);
        if (tope > 0.9 && !ojo) expect(y, `${x.toFixed(2)},${z.toFixed(2)}`).toBeLessThan(tope + 0.06);
      }
    }
  });

  it("una argolla suelta en la mesa queda al lado de la rana, nunca adentro, y lejos de ella no se mueve", () => {
    const r = 0.13;
    for (let i = 0; i < 48; i++) {
      const a = (i / 48) * Math.PI * 2;
      for (const d of [0, 0.1, 0.3, 0.45, 0.55, 0.9]) {
        const x = Math.cos(a) * d, z = Math.sin(a) * d, p = alLadoDeLaRana(x, z, r, 0);
        expect(Math.hypot(p.x / (HUELLA_RANA.x + r), p.z / (HUELLA_RANA.z + r))).toBeGreaterThan(1 - 1e-6);
        if (Math.hypot(x / (HUELLA_RANA.x + r), z / (HUELLA_RANA.z + r)) >= 1) expect(p).toEqual({ x, z });
        // En el aire no se corre.
        expect(alLadoDeLaRana(x, z, r, 0.5)).toEqual({ x, z });
      }
    }
  });

  it("al bajar se corre de a poco, sin saltos", () => {
    let antes = alLadoDeLaRana(0.3, 0.1, 0.13, 0.5);
    for (let alto = 0.5; alto >= 0; alto -= 0.01) {
      const p = alLadoDeLaRana(0.3, 0.1, 0.13, alto);
      expect(Math.hypot(p.x - antes.x, p.z - antes.z)).toBeLessThan(0.02);
      antes = p;
    }
  });
});

describe("la cámara que deja ver el cielo no saca nada de cuadro", () => {
  const PANTALLAS = [
    { nombre: "laptop", w: 1366, h: 768, u: 1.067, mesa: { cx: 683, cy: 400, sc: 232, tilt: 0.62 } },
    { nombre: "televisor", w: 1920, h: 1080, u: 1.5, mesa: { cx: 960, cy: 560, sc: 326, tilt: 0.62 } },
    { nombre: "celular", w: 390, h: 844, u: 1, mesa: { cx: 195, cy: 440, sc: 75, tilt: 0.95 } },
  ];
  it("con y sin tiro, los doce agujeros se ven enteros, en su orden de adelante a atrás", () => {
    const L = holeLayout(12);
    for (const p of PANTALLAS) for (const zoom of [1, 1.1]) for (const cerca of [0, 0.5, 1]) {
      const perfil = conCielo(perfilDelTiro(perfilSapo(p.mesa.tilt), cerca, p.mesa.tilt), p.mesa.tilt, zoom), lugar = lugarDelMundo(crearMapa(perfil, p.u), p.mesa);
      const cam = camaraDelTiro({ x: p.w / 2, y: p.h / 2, zoom, rot: 0, sacudonX: 0, sacudonY: 0 }, cerca, { x: 0.6, y: 0.5 }, p.mesa), en = proyectorDe(cam, p.w, p.h, p.u, perfil);
      for (const h of L.holes) for (const [dx, dy] of [[-1, 0], [1, 0], [0, -1], [0, 1]] as const) {
        const q = en(lugar.px + lugar.K * (h.x + dx * L.holeR), 0, lugar.pz + lugar.Kz * (h.y + dy * L.holeR));
        expect(q !== null && q.x > 0 && q.x < p.w && q.y > 0 && q.y < p.h, `${p.nombre} ${zoom} ${cerca} ${h.x},${h.y}: ${q?.x},${q?.y}`).toBe(true);
      }
    }
  });

  it("con el golpe, la rana no tapa el agujero de atrás: el borde de adelante de ese aro se ve por encima de sus ojos", () => {
    const L = holeLayout(12), OJOS = 1.42 * 0.34;
    for (const tilt of [0.62, 0.95]) {
      const p = perfilSapo(tilt, deltaCamara(20, 1, 19) + alzaDelGolpe(20, 19)), hondo = tilt * p.zc;
      const borde = (Math.max(...L.holes.map((h) => -h.y)) - L.holeR) * hondo;
      expect(borde * Math.tan(p.elevacion), `inclinación ${tilt}`).toBeGreaterThan(OJOS);
    }
  });

  it("el corrimiento mide lo mismo en la pantalla con cualquier acercamiento", () => {
    const p = perfilSapo(0.62);
    for (const z of [1, 1.6, 3.2]) expect((p.pieMira - conCielo(p, 0.62, z).pieMira) * z).toBeCloseTo(p.pieMira - conCielo(p, 0.62, 1).pieMira, 9);
  });
});
