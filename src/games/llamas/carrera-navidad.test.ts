import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import {
  ARBOL_2D, ARBOL_3D, ARBOL_TRAS_LA_META, BORDE_DE_PISTA_2D, HALO_2D, BRILLO_MIN, CABLE_2D, CAJA_ARBOL_2D, ESCALA_ARBOL_2D, LUCES_CALIDAS, LUCES_TRIBUNA, NIEVE_3D,
  PERIODO_LUZ, adentroDelArbol, arbolX2D, brilloDeLuz, colgado, colorConBrillo, copoEn, copos, luzCalida,
} from "./carrera-navidad";

// El 3D pregunta por el movimiento reducido al sistema: acá lo decide la prueba.
const sistema = vi.hoisted(() => ({ quieto: false }));
vi.mock("../../state", () => ({ motionReduced: () => sistema.quieto }));

const leer = (r: string): string => readFileSync(new URL(r, import.meta.url), "utf8");

describe("las luces de la carrera de Navidad", () => {
  it("son pocas tonos de una luz cálida: ni rojos, ni verdes, ni azules, ni la tira de cinco colores", () => {
    expect(LUCES_CALIDAS.length).toBeLessThanOrEqual(3);
    for (const c of LUCES_CALIDAS) {
      const r = c >> 16, g = (c >> 8) & 0xff, b = c & 0xff;
      // Cálida: más rojo que verde y más verde que azul, y clara.
      expect(r).toBeGreaterThanOrEqual(g);
      expect(g).toBeGreaterThanOrEqual(b);
      expect(r).toBeGreaterThan(0xf0);
    }
    expect(new Set(Array.from({ length: 40 }, (_, i) => luzCalida(i))).size).toBe(LUCES_CALIDAS.length);
  });

  it("titilan lento y nunca se apagan: sin destellos", () => {
    expect(PERIODO_LUZ).toBeGreaterThanOrEqual(4);
    for (let i = 0; i < 60; i++) {
      let antes = brilloDeLuz(i, 0, false);
      for (let t = 1 / 60; t < 12; t += 1 / 60) {
        const b = brilloDeLuz(i, t, false);
        expect(b).toBeGreaterThanOrEqual(BRILLO_MIN - 1e-9);
        expect(b).toBeLessThanOrEqual(1 + 1e-9);
        // En un cuadro cambia menos de un uno por ciento: nada parpadea.
        expect(Math.abs(b - antes)).toBeLessThan(0.01);
        antes = b;
      }
    }
  });

  it("en lo más tenue siguen siendo luz: nunca un botón marrón o gris", () => {
    for (const c of LUCES_CALIDAS) {
      const tenue = colorConBrillo(c, BRILLO_MIN);
      for (const s of [16, 8, 0]) expect((tenue >> s) & 0xff).toBeGreaterThanOrEqual(Math.floor(((c >> s) & 0xff) * 0.8));
      expect(colorConBrillo(c, 1)).toBe(c);
    }
  });

  it("con movimiento reducido quedan quietas, encendidas", () => {
    for (let i = 0; i < 20; i++) for (const t of [0, 1.3, 7, 40]) expect(brilloDeLuz(i, t, true)).toBe(1);
  });
});

describe("la nieve", () => {
  it("es siempre la misma: sale del número de cada copo, sin azar", () => {
    expect(copos(30)).toEqual(copos(30));
    const a = copos(30).map((c) => copoEn(c, 12.5, false));
    const b = copos(30).map((c) => copoEn(c, 12.5, false));
    expect(a).toEqual(b);
  });

  it("baja despacio: un copo tarda más de quince segundos en cruzar su caja", () => {
    for (const c of copos(200)) {
      expect(c.caida).toBeGreaterThan(15);
      const p0 = copoEn(c, 3, false), p1 = copoEn(c, 3 + 1 / 30, false);
      const dy = (p1.y - p0.y + 1) % 1;
      expect(dy).toBeLessThan(1 / (15 * 30));
    }
  });

  it("con movimiento reducido no cae", () => {
    for (const c of copos(40)) expect(copoEn(c, 25, true)).toEqual(copoEn(c, 0, true));
  });

  it("queda adentro de su caja", () => {
    for (const c of copos(100)) for (const t of [0, 5, 17.3, 90]) {
      const p = copoEn(c, t, false);
      expect(p.x).toBeGreaterThanOrEqual(0);
      expect(p.x).toBeLessThan(1);
      expect(p.y).toBeGreaterThanOrEqual(0);
      expect(p.y).toBeLessThan(1);
    }
  });

  it("en el 3D cae detrás de la pista: el copo más cercano está más allá del borde de atrás", () => {
    expect(NIEVE_3D.cerca).toBeGreaterThan(4);
    expect(NIEVE_3D.lejos).toBeGreaterThan(NIEVE_3D.cerca);
  });
});

describe("el árbol", () => {
  it("lleva su estrella arriba de todo y los foquitos adentro de sus ramas", () => {
    const punta = Math.min(...ARBOL_2D.pisos.map((p) => p.punta));
    expect(ARBOL_2D.estrella.y).toBeLessThan(punta + ARBOL_2D.estrella.r);
    expect(ARBOL_2D.estrella.y - ARBOL_2D.estrella.r).toBeGreaterThanOrEqual(CAJA_ARBOL_2D.y0);
    for (const l of ARBOL_2D.luces) expect(adentroDelArbol(l.x, l.y), `${l.x},${l.y}`).toBe(true);
    expect(ARBOL_2D.luces.length).toBeLessThanOrEqual(8);
  });

  it("en el 2D va pasando la meta, sin tocar el arco ni el letrero META", () => {
    for (const u of [0.5, 1, 1.6]) {
      const meta = 1000;
      const x = arbolX2D(meta, u);
      const izquierda = x + CAJA_ARBOL_2D.x0 * ESCALA_ARBOL_2D * u;
      // El arco de la meta va de 90 u a cada lado; el letrero META, centrado en la meta, es más angosto que el arco.
      expect(izquierda, `u=${u}`).toBeGreaterThan(meta + 90 * u + 20 * u);
    }
    expect(ARBOL_TRAS_LA_META).toBeGreaterThan(0);
  });

  it("en el 3D cabe entre el borde de atrás de la pista y el frente de la tribuna", () => {
    // La tribuna empieza 4 detrás del borde de la pista (`carrera-3d.ts`): el árbol va al medio, con aire de los dos lados.
    expect(2 * (ARBOL_3D.radio + ARBOL_3D.aire)).toBeLessThanOrEqual(4);
    // Pasando la meta, sin tocar sus postes ni el letrero META, que va sobre la línea y mide 7 de ancho (3,5 a cada lado).
    expect(ARBOL_3D.lado - ARBOL_3D.radio).toBeGreaterThan(3.5);
  });
});

describe("los cables", () => {
  it("en el 2D ningún foquito baja hasta la pista, ni con su halo", () => {
    const u = 1;
    const pie = 0;
    for (let k = 0; k < CABLE_2D.foquitos; k++) {
      const q = colgado(0, 200, pie - CABLE_2D.alto * u, CABLE_2D.caida * u, (k + 1) / (CABLE_2D.foquitos + 1));
      const abajo = q.y + (CABLE_2D.cuelga + CABLE_2D.radio * HALO_2D) * u;
      expect(abajo).toBeLessThan(pie - BORDE_DE_PISTA_2D * u);
    }
    // Y arriba queda debajo de la banderita de los postes, que baja hasta 40.
    expect(CABLE_2D.alto).toBeLessThan(40);
  });

  it("en el 3D van en el segundo piso de la tribuna, que no lleva la guirnalda del primero, y son pocas", () => {
    expect(LUCES_TRIBUNA.piso).toBeGreaterThanOrEqual(1);
    // La tribuna mide 108 de ancho: con un tramo cada 8 y tres foquitos, unos cuarenta en total.
    expect(Math.round(108 / LUCES_TRIBUNA.paso) * LUCES_TRIBUNA.porTramo).toBeLessThanOrEqual(45);
  });
});

describe("la Navidad de la carrera es solo dibujo", () => {
  const archivos = ["carrera-navidad.ts", "carrera-navidad-2d.ts", "carrera-navidad-3d.ts"];

  it("sus archivos no usan el azar ni la hora del aparato, ni leen el plan", () => {
    for (const r of archivos) {
      const src = leer(r);
      expect(src, r).not.toMatch(/Math\.random|Date\.now|new Date\(|performance\.now|getTimezoneOffset|toLocale/);
      expect(src, r).not.toMatch(/from "\.\/(?:plan|carrera-tiempos|carrera-ritmo|carrera-orden|carrera-camara)"/);
    }
  });

  it("solo se arma con Navidad, en el 2D y en el 3D", () => {
    expect(leer("carrera.ts")).toContain("const fiesta = navidad ? crearNavidad2D({ cielo, mundo, suelo }, S.dark) : null;");
    expect(leer("carrera-3d.ts")).toContain('const fiesta = o.navidad ? crearNavidad3D(escena, basura, o.tema === "claro") : null;');
  });

  it("con el 3D, lo del 2D se apaga", () => {
    expect(leer("carrera.ts")).toMatch(/cielo\.visible = false;\s+fiesta\?\.apagar\(\);/);
    // Y al volver al 2D en medio del show (`volverA2D`), se prende y se arma con la misma medida que al armar la carrera.
    expect(leer("carrera.ts")).toMatch(/cielo\.visible = true;\s+fiesta\?\.prender\(\);\s+armarFiesta\(\);/);
    expect(leer("carrera.ts")).toContain("if (!tres) fiesta?.cuadro(t, cam.x, vz);");
  });

  it("con movimiento reducido no se mueve: el 2D y el 3D preguntan por él", () => {
    expect(leer("carrera-navidad-2d.ts")).toContain("quieto: motionReduced()");
    expect(leer("carrera-navidad-3d.ts")).toContain("quieto: motionReduced()");
  });

  it("nada de lo del 3D es un sólido que mida el auditor de choques", () => {
    expect(leer("carrera-navidad-3d.ts")).not.toMatch(/userData\.tipo/);
  });
});

describe("el 3D de verdad, sin pantalla", () => {
  const armar = async (quieto: boolean) => {
    sistema.quieto = quieto;
    const { BufferAttribute, Group, PerspectiveCamera, Points, Scene } = await import("three");
    const { crearNavidad3D } = await import("./carrera-navidad-3d");
    const escena = new Scene();
    const guarda = { add: <T,>(x: T): T => x };
    const fiesta = crearNavidad3D(escena, guarda, false);
    const fijo = new Group();
    fiesta.armar(fijo, guarda, { tribuna: { x0: 30, x1: 138, frente: -14, pisos: 4 }, zPista: -10, xMeta: 100 });
    const camara = new PerspectiveCamera(36, 1, 0.5, 4000);
    camara.position.set(100, 12, 60);
    const nieve = escena.children.find((c) => c instanceof Points) as InstanceType<typeof Points>;
    const halo = fijo.children.find((c) => c instanceof Points) as InstanceType<typeof Points>;
    const leerDe = (p: InstanceType<typeof Points>, a: string): number[] => Array.from((p.geometry.getAttribute(a) as InstanceType<typeof BufferAttribute>).array);
    const uniformes = (nieve.material as InstanceType<typeof Points>["material"] & { userData: { uniformes: { uTiempo: { value: number } } } }).userData.uniformes;
    return {
      cuadro: (t: number): { nieve: number; luces: number[] } => {
        fiesta.cuadro(t, camara);
        return { nieve: uniformes.uTiempo.value, luces: leerDe(halo, "color") };
      },
    };
  };

  it("con movimiento reducido la nieve no cae y las luces no titilan", async () => {
    const f = await armar(true);
    expect(f.cuadro(0)).toEqual(f.cuadro(9.5));
    sistema.quieto = false;
  });

  it("la nieve baja y las luces respiran cuadro a cuadro, y todo queda detrás de la pista", async () => {
    const { Box3, BufferAttribute, Group, PerspectiveCamera, Points, Scene } = await import("three");
    const { crearNavidad3D } = await import("./carrera-navidad-3d");
    sistema.quieto = false;
    const escena = new Scene();
    const guarda = { add: <T,>(x: T): T => x };
    const fiesta = crearNavidad3D(escena, guarda, false);
    const fijo = new Group();
    const zPista = -10;
    fiesta.armar(fijo, guarda, { tribuna: { x0: 30, x1: 138, frente: zPista - 4, pisos: 4 }, zPista, xMeta: 100 });
    const camara = new PerspectiveCamera(36, 1, 0.5, 4000);
    camara.position.set(100, 12, 60);
    const nieve = escena.children.find((c) => c instanceof Points) as InstanceType<typeof Points>;
    // La nieve la mueve la placa de video: con la hora del juego, y en el fondo detrás de la pista.
    const sh = { uniforms: {} as Record<string, { value: number }>, vertexShader: "void main() {\n#include <begin_vertex>\n}", fragmentShader: "" };
    (nieve.material as unknown as { onBeforeCompile: (s: typeof sh) => void }).onBeforeCompile(sh);
    fiesta.cuadro(4, camara);
    expect(sh.uniforms.uTiempo?.value).toBe(4);
    expect(sh.uniforms.uZPista?.value).toBe(zPista);
    expect(sh.vertexShader).toContain(`transformed.z = uZPista - ${NIEVE_3D.cerca.toFixed(3)} - `);
    expect(sh.vertexShader).toContain("float cpy = fract(position.y + uTiempo / copo.x);");
    // La profundidad de cada copo (de 0 a 1) lo deja entre `cerca` y `lejos` detrás del borde: nunca sobre la pista.
    const fondos = Array.from((nieve.geometry.getAttribute("position") as InstanceType<typeof BufferAttribute>).array).filter((_, i) => i % 3 === 2);
    for (const r of fondos) expect(zPista - NIEVE_3D.cerca - (NIEVE_3D.lejos - NIEVE_3D.cerca) * r).toBeLessThan(zPista - 4);
    // Las luces: los halos cambian de color con la hora.
    const halo = fijo.children.find((c) => c instanceof Points) as InstanceType<typeof Points>;
    const col = (): number[] => Array.from((halo.geometry.getAttribute("color") as InstanceType<typeof BufferAttribute>).array);
    fiesta.cuadro(1, camara);
    const c1 = col();
    fiesta.cuadro(2.5, camara);
    expect(col()).not.toEqual(c1);
    // Todo lo del árbol y las luces, detrás de la pista: lo más cercano de todo, con su tamaño, no llega al borde de atrás.
    fijo.updateMatrixWorld(true);
    const caja = new Box3().setFromObject(fijo, true);
    expect(caja.max.z).toBeLessThan(zPista);
    expect(caja.isEmpty()).toBe(false);
  });
});

describe("el 2D de verdad, sin pantalla", () => {
  const armar = async (quieto: boolean) => {
    sistema.quieto = quieto;
    const { Container, Graphics } = await import("pixi.js");
    const { crearNavidad2D } = await import("./carrera-navidad-2d");
    const cielo = new Container(), mundo = new Container(), suelo = new Graphics();
    mundo.addChild(suelo, new Container());
    const fiesta = crearNavidad2D({ cielo, mundo, suelo }, true);
    const u = 1, pie = 500;
    fiesta.armar({ w: 1440, h: 900, u, metaX: 3000, pie, postes: { primero: 144, paso: 288, desde: 1200, hasta: 2960 } });
    const nieve = cielo.children[0] as InstanceType<typeof Container>;
    const fondo = mundo.children[1] as InstanceType<typeof Container>;
    const luces = fondo.children[2] as InstanceType<typeof Container>;
    return {
      fiesta, nieve, fondo, luces, pie, u,
      cuadro: (t: number) => {
        fiesta.cuadro(t, 1800);
        return { copos: nieve.children.map((c) => [c.position.x, c.position.y]), focos: luces.children.map((c) => [c.alpha, (c as InstanceType<typeof Graphics>).tint]) };
      },
    };
  };

  it("va justo encima del suelo y la nieve en el cielo, debajo de todo lo demás", async () => {
    const f = await armar(false);
    expect(f.fondo.parent?.getChildIndex(f.fondo)).toBe(1);
    expect(f.nieve.children.length).toBeGreaterThan(10);
  });

  it("la nieve baja y las luces respiran, sin volver a dibujar nada", async () => {
    const f = await armar(false);
    const a = f.cuadro(1), b = f.cuadro(4);
    expect(b.copos).not.toEqual(a.copos);
    expect(b.focos).not.toEqual(a.focos);
    // Las mismas piezas en los dos cuadros: solo se corrieron o se tiñeron.
    expect(b.copos.length).toBe(a.copos.length);
  });

  it("con movimiento reducido no se mueve nada", async () => {
    const f = await armar(true);
    expect(f.cuadro(0)).toEqual(f.cuadro(8.5));
    sistema.quieto = false;
  });

  it("con el 3D se desarma entero y no se vuelve a armar", async () => {
    const f = await armar(false);
    f.fiesta.apagar();
    expect(f.nieve.children.length).toBe(0);
    expect(f.luces.children.length).toBe(0);
    f.fiesta.armar({ w: 800, h: 600, u: 1, metaX: 900, pie: 300, postes: { primero: 10, paso: 100, desde: 0, hasta: 900 } });
    f.fiesta.cuadro(3, 0);
    expect(f.nieve.children.length + f.luces.children.length).toBe(0);
  });

  it("si el 3D no alcanza y la carrera vuelve al 2D, se prende y se arma otra vez como antes", async () => {
    const f = await armar(false);
    const antes = { copos: f.nieve.children.length, luces: f.luces.children.length, cuadro: f.cuadro(2) };
    f.fiesta.apagar();
    f.fiesta.prender();
    f.fiesta.armar({ w: 1440, h: 900, u: f.u, metaX: 3000, pie: f.pie, postes: { primero: 144, paso: 288, desde: 1200, hasta: 2960 } });
    expect(f.fondo.visible).toBe(true);
    expect(f.nieve.visible).toBe(true);
    expect(f.nieve.children.length).toBe(antes.copos);
    expect(f.luces.children.length).toBe(antes.luces);
    expect(f.cuadro(2)).toEqual(antes.cuadro);
  });

  it("en una carrera larga solo se pintan los foquitos cerca de la cámara", async () => {
    sistema.quieto = false;
    const { Container, Graphics } = await import("pixi.js");
    const { crearNavidad2D } = await import("./carrera-navidad-2d");
    const cielo = new Container(), mundo = new Container(), suelo = new Graphics();
    mundo.addChild(suelo, new Container());
    const fiesta = crearNavidad2D({ cielo, mundo, suelo }, true);
    // Unos doscientos tramos de cable, como en un celular con la carrera entera: seiscientos foquitos.
    fiesta.armar({ w: 390, h: 844, u: 1, metaX: 60000, pie: 500, postes: { primero: 39, paso: 78, desde: 0, hasta: 59960 } });
    const luces = (mundo.children[1] as InstanceType<typeof Container>).children[2] as InstanceType<typeof Container>;
    expect(luces.children.length / 2).toBeGreaterThan(500);
    fiesta.cuadro(3, 20000, 1);
    const prendidos = luces.children.filter((c) => c.visible);
    // A cada lado, una pantalla de aire: unos diez tramos, tres foquitos y su halo por tramo.
    expect(prendidos.length).toBeLessThanOrEqual(2 * 3 * 12);
    expect(prendidos.length).toBeGreaterThan(0);
    for (const c of prendidos) expect(Math.abs(c.position.x - 20000)).toBeLessThanOrEqual(390 + 1e-6);
    // Con la cámara más lejos (zoom chico) se ve más: el alcance crece con ella.
    fiesta.cuadro(3, 20000, 0.5);
    expect(luces.children.filter((c) => c.visible).length).toBeGreaterThan(prendidos.length);
    // Al llegar la cámara a la meta, se prenden los de ahí.
    fiesta.cuadro(3.1, 59900, 1);
    expect(luces.children.filter((c) => c.visible && c.position.x > 59000).length).toBeGreaterThan(0);
  });

  it("ningún foquito ni el cable bajan a la pista, y el árbol se para como los postes", async () => {
    const f = await armar(false);
    f.cuadro(2);
    // El cable y sus foquitos, con el halo (los del árbol van sobre el árbol, que se para como un poste).
    const delCable = [f.fondo.children[1]!, ...f.luces.children.slice(2 * ARBOL_2D.luces.length)];
    for (const pieza of delCable) {
      const b = pieza.getBounds();
      expect(b.y + b.height).toBeLessThanOrEqual(f.pie - BORDE_DE_PISTA_2D * f.u + 1e-6);
    }
    // El árbol se para donde se paran los postes, con el pie en el suyo (más su borde de tinta).
    const arbol = f.fondo.children[0]!.getBounds();
    expect(arbol.y + arbol.height).toBeLessThanOrEqual(f.pie + 2 * f.u);
    // Del cable, tres foquitos por tramo (cinco tramos: de los postes de 1296 a 2736); del árbol, los suyos.
    expect(f.luces.children.length / 2).toBe(ARBOL_2D.luces.length + 5 * CABLE_2D.foquitos);
  });
});
