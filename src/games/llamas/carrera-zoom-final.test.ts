import { readFileSync } from "node:fs";
import { Container, Graphics } from "pixi.js";
import { describe, expect, it, vi } from "vitest";
import { cajaVisible, conBrinco, despejarEnCierre, elementosDelCierre } from "./carrera-zoom-final";

// Transformaciones y cajas reales de Pixi; no son pruebas de navegador, letra ni dibujo.
describe("el cierre de la carrera mide lo que se ve de la ganadora", () => {
  it("la caja visible es la de la pantalla, con la cámara aplicada, y une cuerpo y ficha", () => {
    const escena = new Container();
    const llama = new Graphics().rect(10, 20, 30, 40).fill(0xffffff);
    escena.addChild(llama);
    expect(cajaVisible([llama])).toEqual({ x: 10, y: 20, w: 30, h: 40 });
    escena.scale.set(2.4);
    escena.position.set(-345, 73);
    expect(cajaVisible([llama])).toEqual({ x: -321, y: 121, w: 72, h: 96 });
    const ficha = new Graphics().rect(0, 0, 50, 10).fill(0xffff00);
    escena.addChild(ficha);
    const ambas = cajaVisible([llama, ficha]);
    expect(ambas.x).toBeCloseTo(-345);
    expect(ambas.y).toBeCloseTo(73);
    // La ficha mide 50 × 10 a escala 2,4 (120 × 24); llega más a la derecha que la llama y arriba de ella.
    expect(ambas.w).toBeCloseTo(120);
    expect(ambas.h).toBeCloseTo(121 + 96 - 73);
    escena.destroy({ children: true });
  });

  it("solo desde la corona, solo en el 2D y solo con la ganadora a la vista; la ficha cuenta mientras se ve", () => {
    const cuerpo = new Container(), ficha = new Container();
    const ganadora = { raiz: { visible: true }, llama: { root: cuerpo }, etiqueta: { raiz: ficha } };
    expect(elementosDelCierre({ t: 20, tCrown: 20, con3D: false, ganadora })).toEqual([cuerpo, ficha]);
    ficha.visible = false;
    expect(elementosDelCierre({ t: 21, tCrown: 20, con3D: false, ganadora })).toEqual([cuerpo]);
    expect(elementosDelCierre({ t: 19.9, tCrown: 20, con3D: false, ganadora })).toBeNull();
    expect(elementosDelCierre({ t: 21, tCrown: 20, con3D: true, ganadora })).toBeNull();
    expect(elementosDelCierre({ t: 21, tCrown: 20, con3D: false, ganadora: undefined })).toBeNull();
    expect(elementosDelCierre({ t: 21, tCrown: 20, con3D: false, ganadora: { ...ganadora, raiz: { visible: false } } })).toBeNull();
  });
});

describe("el despeje de un cuadro", () => {
  /** Una ganadora de Pixi: el cuerpo dibujado y la ficha arriba, en una escena con la cámara aplicada. */
  function ganadoraDePrueba() {
    const escena = new Container();
    escena.scale.set(2);
    escena.position.set(-100, 40);
    const cuerpo = new Graphics().rect(80, 60, 30, 40).fill(0xffffff);
    const ficha = new Graphics().rect(70, 40, 50, 12).fill(0xffff00);
    escena.addChild(cuerpo, ficha);
    return { escena, cuerpo, ficha, ganadora: { raiz: { visible: true }, llama: { root: cuerpo }, etiqueta: { raiz: ficha } } };
  }

  /** La caja que recibió el estadio en la llamada `i`, comparada con la esperada hasta el redondeo de las sumas. */
  function cajaPedida(S: { despejarGanador: { mock: { calls: unknown[][] } } }, i: number, esperada: { x: number; y: number; w: number; h: number }) {
    const [caja, holgura, opciones] = S.despejarGanador.mock.calls[i] as [typeof esperada, number, unknown];
    for (const k of ["x", "y", "w", "h"] as const) expect(caja[k]).toBeCloseTo(esperada[k], 9);
    expect(holgura).toBe(0);
    expect(opciones).toEqual({ sinChip: true });
  }

  it("con la ganadora a la vista llama al estadio una sola vez, con la caja que se ve y sin el chip del nombre", () => {
    const g = ganadoraDePrueba();
    const S = { despejarGanador: vi.fn(() => 0) };
    expect(despejarEnCierre(S, { t: 30.5, tCrown: 30, con3D: false, ganadora: g.ganadora })).toBe(true);
    expect(S.despejarGanador).toHaveBeenCalledTimes(1);
    cajaPedida(S, 0, cajaVisible([g.cuerpo, g.ficha]));
    // Desde el golpe la ficha se apaga: la caja es solo el cuerpo, y el chip sigue sin pedirse.
    g.ficha.visible = false;
    despejarEnCierre(S, { t: 31.5, tCrown: 30, con3D: false, ganadora: g.ganadora });
    expect(S.despejarGanador).toHaveBeenCalledTimes(2);
    cajaPedida(S, 1, cajaVisible([g.cuerpo]));
    g.escena.destroy({ children: true });
  });

  it("la llama entra con todo su brinco y la ficha como se ve: la caja no sube ni baja con cada brinco", () => {
    // Una llama de 40 de alto que en reposo pisa en 140, en un brinco que llega a 20: arriba hasta 80, abajo hasta donde pisa.
    for (let ahora = 0; ahora <= 20; ahora += 2.5) {
      const caja = conBrinco({ x: 10, y: 100 - ahora, w: 30, h: 40 }, { alto: 20, ahora });
      expect(caja.x).toBe(10);
      expect(caja.w).toBe(30);
      expect(caja.y).toBeCloseTo(80, 9);
      expect(caja.y + caja.h).toBeCloseTo(140, 9);
    }
    // Sin brinco, la caja es la que se ve.
    expect(conBrinco({ x: 1, y: 2, w: 3, h: 4 }, { alto: 0, ahora: 0 })).toEqual({ x: 1, y: 2, w: 3, h: 4 });
    // Al estadio va el brinco solo del cuerpo: la ficha no salta.
    const g = ganadoraDePrueba();
    const S = { despejarGanador: vi.fn(() => 0) };
    despejarEnCierre(S, { t: 30.5, tCrown: 30, con3D: false, ganadora: g.ganadora }, { alto: 12, ahora: 5 });
    const cuerpo = cajaVisible([g.cuerpo]), ficha = cajaVisible([g.ficha]);
    const conElBrinco = { x: cuerpo.x, y: cuerpo.y - 7, w: cuerpo.w, h: cuerpo.h + 12 };
    const x0 = Math.min(conElBrinco.x, ficha.x), y0 = Math.min(conElBrinco.y, ficha.y);
    const x1 = Math.max(conElBrinco.x + conElBrinco.w, ficha.x + ficha.w), y1 = Math.max(conElBrinco.y + conElBrinco.h, ficha.y + ficha.h);
    cajaPedida(S, 0, { x: x0, y: y0, w: x1 - x0, h: y1 - y0 });
    g.escena.destroy({ children: true });
  });

  it("sin nada de la ganadora a la vista no llama al estadio: antes de la corona, con el 3D, sin ella o escondida", () => {
    const g = ganadoraDePrueba();
    const S = { despejarGanador: vi.fn(() => 0) };
    expect(despejarEnCierre(S, { t: 29.99, tCrown: 30, con3D: false, ganadora: g.ganadora })).toBe(false);
    expect(despejarEnCierre(S, { t: 31, tCrown: 30, con3D: true, ganadora: g.ganadora })).toBe(false);
    expect(despejarEnCierre(S, { t: 31, tCrown: 30, con3D: false, ganadora: undefined })).toBe(false);
    expect(despejarEnCierre(S, { t: 31, tCrown: 30, con3D: false, ganadora: { ...g.ganadora, raiz: { visible: false } } })).toBe(false);
    expect(S.despejarGanador).not.toHaveBeenCalled();
    g.escena.destroy({ children: true });
  });
});

// La carrera y el estadio se dibujan con WebGL y no corren en estas pruebas: el cableado se cuida sobre la fuente, como en
// sapo-zoom-final.test.ts y cablecar-ficha.test.ts.
describe("el cableado del cierre de la carrera", () => {
  const carrera = readFileSync(new URL("./carrera.ts", import.meta.url), "utf8");
  const estadio = readFileSync(new URL("../pixi/stage.ts", import.meta.url), "utf8");

  // Con la copia de Windows los renglones terminan en \r\n: las expresiones aceptan los dos finales.
  it("trasCorona despeja: la definición la declara y la escena la lleva a despejarGanadora", () => {
    expect(carrera).toMatch(/trasCorona\(_k, _plan, escena, t\) \{\s*escena\.despejar\(t\);\s*\}/);
    expect(carrera).toMatch(/\r?\n {4}despejar: despejarGanadora,\r?\n/);
  });

  it("despejarGanadora despeja una vez por cuadro, con la ganadora de la carrera, y no hay otro despeje en la carrera", () => {
    const desde = carrera.indexOf("function despejarGanadora(t: number): void {");
    expect(desde).toBeGreaterThan(0);
    const fin = carrera.slice(desde).search(/\r?\n {2}\}\r?\n/);
    expect(fin).toBeGreaterThan(0);
    const cuerpo = carrera.slice(desde, desde + fin);
    expect(cuerpo.split("despejarEnCierre(").length - 1).toBe(1);
    expect(cuerpo).toContain("const g = enUso.get(d.campeona);");
    expect(cuerpo).toContain("despejarEnCierre(S, { t, tCrown: d.tCrown, con3D: !!tres, ganadora: g }, { alto: saltoFestejo(s) * z, ahora: saltoEn(s) * z });");
    expect(carrera.split("despejarEnCierre(").length - 1).toBe(1);
    expect(carrera).not.toContain("despejarGanador(");
  });

  it("el brinco que se despeja es el mismo que se dibuja", () => {
    expect(carrera).toContain("c.raiz.position.y = p.y - saltoEn(s);");
    expect(carrera).toMatch(/function saltoEn\(s: number\): number \{\s*return Math\.abs\(Math\.sin\(s \* 7\)\) \* saltoFestejo\(s\);\s*\}/);
  });

  it("con sinChip el estadio no crea ni muestra el chip del nombre, y no le reserva lugar", () => {
    const despeje = estadio.slice(estadio.indexOf("despejarGanador(cuerpo, holgura = 0, opciones: OpcionesDespeje = {}) {"), estadio.indexOf("placaBajo: (m) =>"));
    expect(despeje.length).toBeGreaterThan(0);
    // El chip se crea en un solo lugar, y solo sin la opción.
    expect(despeje.split("nombrePrevio ??=").length - 1).toBe(1);
    expect(despeje).toMatch(/if \(!opciones\.sinChip\) nombrePrevio \?\?= podium\.addChild\(chip\(/);
    expect(despeje).toContain("if (nombrePrevio) nombrePrevio.visible = !opciones.sinChip && !nombreListo();");
    // Su lugar arriba del cuerpo y su acomodo, solo con el chip a la vista.
    expect(despeje).toContain("const reserva = nombrePrevio?.visible ? nombrePrevio.height + 4 : 0;");
    expect(despeje).toContain("if (nombrePrevio?.visible) {");
  });
});
