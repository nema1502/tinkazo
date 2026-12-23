import { readFileSync } from "node:fs";
import { Container, Graphics } from "pixi.js";
import { describe, expect, it, vi } from "vitest";
import { brincoEnPantalla, cajaDelCierre, cajaVisible, conBrinco, despejarEnCierre, elementosDelCierre, escalaDeCapa, fichaALaVista, reservaDeNombre, saltoActualEn, saltoFestejoEn } from "./carrera-zoom-final";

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

  it("solo desde la corona, solo en el 2D y solo con la ganadora a la vista; dice si la ficha lleva el nombre ahora", () => {
    const cuerpo = new Container(), ficha = new Container();
    const ganadora = { raiz: { visible: true }, llama: { root: cuerpo }, etiqueta: { raiz: ficha } };
    expect(elementosDelCierre({ t: 20, tCrown: 20, con3D: false, ganadora })).toEqual({ cuerpo, ficha, nombreEnFicha: true });
    // Apagada, o encendida pero sin transparencia (el fundido que la deja en alfa 0), la ficha no nombra a nadie.
    ficha.visible = false;
    expect(elementosDelCierre({ t: 21, tCrown: 20, con3D: false, ganadora })).toEqual({ cuerpo, ficha, nombreEnFicha: false });
    ficha.visible = true;
    ficha.alpha = 0;
    expect(elementosDelCierre({ t: 21, tCrown: 20, con3D: false, ganadora })?.nombreEnFicha).toBe(false);
    ficha.alpha = 0.04;
    expect(elementosDelCierre({ t: 21, tCrown: 20, con3D: false, ganadora })?.nombreEnFicha).toBe(true);
    expect(elementosDelCierre({ t: 19.9, tCrown: 20, con3D: false, ganadora })).toBeNull();
    expect(elementosDelCierre({ t: 21, tCrown: 20, con3D: true, ganadora })).toBeNull();
    expect(elementosDelCierre({ t: 21, tCrown: 20, con3D: false, ganadora: undefined })).toBeNull();
    expect(elementosDelCierre({ t: 21, tCrown: 20, con3D: false, ganadora: { ...ganadora, raiz: { visible: false } } })).toBeNull();
  });

  it("la ficha se ve si está encendida y le queda transparencia", () => {
    expect(fichaALaVista({ visible: true, alpha: 1 })).toBe(true);
    expect(fichaALaVista({ visible: true, alpha: 0.01 })).toBe(true);
    expect(fichaALaVista({ visible: true, alpha: 0 })).toBe(false);
    expect(fichaALaVista({ visible: false, alpha: 1 })).toBe(false);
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

  /** La caja que recibió el estadio en la llamada `i`, comparada con la esperada hasta el redondeo de las sumas, y las opciones. */
  function cajaPedida(S: { despejarGanador: { mock: { calls: unknown[][] } } }, i: number, esperada: { x: number; y: number; w: number; h: number }, opcionesEsperadas: unknown = { sinChip: true }) {
    const [caja, holgura, opciones] = S.despejarGanador.mock.calls[i] as [typeof esperada, number, unknown];
    for (const k of ["x", "y", "w", "h"] as const) expect(caja[k]).toBeCloseTo(esperada[k], 9);
    expect(holgura).toBe(0);
    expect(opciones).toEqual(opcionesEsperadas);
  }

  it("con la ficha a la vista llama al estadio una sola vez, con la caja de la llama y sin el chip del nombre", () => {
    const g = ganadoraDePrueba();
    const S = { despejarGanador: vi.fn(() => 0) };
    expect(despejarEnCierre(S, { t: 30.5, tCrown: 30, con3D: false, ganadora: g.ganadora })).toBe(true);
    expect(S.despejarGanador).toHaveBeenCalledTimes(1);
    cajaPedida(S, 0, cajaVisible([g.cuerpo]));
    g.escena.destroy({ children: true });
  });

  it("si la ficha no se ve en este cuadro, el chip del estadio nombra a la ganadora: ni sinChip ni cuadros sin nombre", () => {
    const g = ganadoraDePrueba();
    const S = { despejarGanador: vi.fn(() => 0) };
    const o = { t: 30.5, tCrown: 30, con3D: false, ganadora: g.ganadora };
    // Una rama por cada forma de no verse: apagada por resolverFichas o por el fundido de salida, y encendida en alfa 0.
    g.ficha.visible = false;
    despejarEnCierre(S, o);
    g.ficha.visible = true;
    g.ficha.alpha = 0;
    despejarEnCierre(S, o);
    // Y vuelve: con la ficha de nuevo a la vista, otra vez sin chip.
    g.ficha.alpha = 0.6;
    despejarEnCierre(S, o);
    expect(S.despejarGanador).toHaveBeenCalledTimes(3);
    cajaPedida(S, 0, cajaVisible([g.cuerpo]), {});
    cajaPedida(S, 1, cajaVisible([g.cuerpo]), {});
    cajaPedida(S, 2, cajaVisible([g.cuerpo]), { sinChip: true });
    g.escena.destroy({ children: true });
  });

  it("la caja no cambia de tamaño cuando la ficha aparece o desaparece: el lugar del nombre se reserva siempre", () => {
    const g = ganadoraDePrueba();
    const S = { despejarGanador: vi.fn(() => 0) };
    const o = { t: 30.5, tCrown: 30, con3D: false, ganadora: g.ganadora };
    const reserva = reservaDeNombre(g.escena, { x0: 70, y0: 40, x1: 120, y1: 52 });
    const brinco = { alto: 12, ahora: 5 };
    for (const [visible, alpha] of [[true, 1], [false, 1], [true, 0], [true, 0.3]] as const) {
      g.ficha.visible = visible;
      g.ficha.alpha = alpha;
      despejarEnCierre(S, o, brinco, reserva);
    }
    const esperada = cajaDelCierre(cajaVisible([g.cuerpo]), brinco, reserva);
    for (let i = 0; i < 4; i++) cajaPedida(S, i, esperada, i === 1 || i === 2 ? {} : { sinChip: true });
    // Y con la reserva es más grande que la llama sola: arriba y a un costado, donde va el nombre.
    const sola = conBrinco(cajaVisible([g.cuerpo]), brinco);
    expect(esperada.y).toBeLessThan(sola.y);
    expect(esperada.x).toBeLessThan(sola.x);
    g.escena.destroy({ children: true });
  });

  it("la reserva del nombre es el rectángulo de su lugar con la cámara aplicada", () => {
    const escena = new Container();
    escena.scale.set(2.4);
    escena.position.set(-345, 73);
    expect(reservaDeNombre(escena, { x0: 10, y0: 20, x1: 60, y1: 30 })).toEqual({ x: -321, y: 121, w: 120, h: 24 });
    escena.destroy({ children: true });
  });

  it("la llama entra con todo su brinco: la caja no sube ni baja con cada brinco", () => {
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
    const cuerpo = cajaVisible([g.cuerpo]);
    cajaPedida(S, 0, { x: cuerpo.x, y: cuerpo.y - 7, w: cuerpo.w, h: cuerpo.h + 12 });
    g.escena.destroy({ children: true });
  });

  it("el brinco en pantalla es el del mundo por la escala de la capa, y sin una escala que sirva no inventa uno", () => {
    const u = 6;
    for (const s of [0, 0.3, 1, 2.2, 2.99]) {
      const b = brincoEnPantalla(s, u, 2.4);
      expect(b).not.toBeNull();
      expect(b?.alto).toBeCloseTo(saltoFestejoEn(s, u) * 2.4, 9);
      expect(b?.ahora).toBeCloseTo(saltoActualEn(s, u) * 2.4, 9);
    }
    // Lo más alto del brinco baja con el tiempo y se apaga a los 3 s; lo que sube ahora nunca pasa de lo más alto.
    expect(saltoFestejoEn(0, u)).toBeCloseTo(20 * u, 9);
    expect(saltoFestejoEn(3, u)).toBe(0);
    expect(saltoFestejoEn(-1, u)).toBe(0);
    for (let s = 0; s < 3; s += 0.05) expect(saltoActualEn(s, u)).toBeLessThanOrEqual(saltoFestejoEn(s, u) + 1e-9);
    // Una escala que no sirve no se pasa por buena: quien despeja se queda con la última medida.
    for (const mala of [0, -2, Number.NaN, Number.POSITIVE_INFINITY]) expect(brincoEnPantalla(0.4, u, mala)).toBeNull();
  });

  it("la escala de la capa sale de su transformación global, y sin padre o sin tamaño vale 0", () => {
    const escena = new Container(), capa = new Container();
    escena.addChild(capa);
    escena.scale.set(2.4);
    capa.scale.set(1);
    expect(escalaDeCapa(capa)).toBeCloseTo(2.4, 9);
    // Una cámara que invierte el eje sigue siendo escala positiva.
    escena.scale.set(2.4, -2.4);
    expect(escalaDeCapa(capa)).toBeCloseTo(2.4, 9);
    escena.scale.set(0);
    expect(escalaDeCapa(capa)).toBe(0);
    expect(escalaDeCapa(null)).toBe(0);
    expect(escalaDeCapa(undefined)).toBe(0);
    escena.destroy({ children: true });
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
    // Recién con el golpe: en la foto de llegada acomodar a la ganadora diría quién es.
    expect(carrera).toContain("if (k.coronado) despejarGanadora(horaDeLaEscena(t, d.tCrown, golpeDe(t)));");
  });

  it("despejarGanadora despeja una vez por cuadro, con la ganadora de la carrera, y no hay otro despeje en la carrera", () => {
    const desde = carrera.indexOf("function despejarGanadora(t: number): void {");
    expect(desde).toBeGreaterThan(0);
    const fin = carrera.slice(desde).search(/\r?\n {2}\}\r?\n/);
    expect(fin).toBeGreaterThan(0);
    const cuerpo = carrera.slice(desde, desde + fin);
    expect(cuerpo.split("despejarEnCierre(").length - 1).toBe(1);
    expect(cuerpo).toContain("const g = enUso.get(d.campeona);");
    // El brinco sale de la escala de la capa (o de la última buena) y el lugar del nombre es el que se midió al ubicar la ficha.
    expect(cuerpo).toContain("const z = escalaDeCapa(g?.raiz.parent);");
    expect(cuerpo).toContain("if (z > 0) escalaBuena = z;");
    expect(cuerpo).toContain("brincoEnPantalla(t - d.tCrown, P.u, escalaBuena) ?? { alto: 0, ahora: 0 }");
    expect(cuerpo).toContain("reservaDeNombre(capaFicha, sitioFichaGanadora)");
    expect(cuerpo).toContain("despejarEnCierre(S, { t, tCrown: d.tCrown, con3D: !!tres, ganadora: g }, brinco, reserva);");
    expect(carrera.split("despejarEnCierre(").length - 1).toBe(1);
    expect(carrera).not.toContain("despejarGanador(");
  });

  it("el brinco que se despeja es el mismo que se dibuja", () => {
    expect(carrera).toContain("c.raiz.position.y = p.y - saltoEn(s);");
    expect(carrera).toMatch(/function saltoFestejo\(s: number\): number \{\s*return saltoFestejoEn\(s, P\.u\);\s*\}/);
    expect(carrera).toMatch(/function saltoEn\(s: number\): number \{\s*return saltoActualEn\(s, P\.u\);\s*\}/);
  });

  it("desde el golpe la ficha de la ganadora no se calla por pisar a otra: manda más que todas", () => {
    expect(carrera).toContain("function resolverFichas(fichas: Ficha[], nombrados: ReadonlySet<number>, ganadora = -1): void {");
    expect(carrera).toContain("const manda = (f: Ficha): number => (f.soyLider || f.q === ganadora ? 5 : nombrados.has(f.q) ? 4 : f.estilo === \"echada\" ? 2 : 1);");
    // Solo se le pasa la ganadora desde el golpe; antes, la ficha manda lo de siempre.
    expect(carrera).toContain("resolverFichas(fichas, nombrados, k.coronado ? d.campeona : -1);");
    expect(carrera.split("resolverFichas(").length - 1).toBe(2);
  });

  it("el lugar del nombre se mide al ubicar la ficha, antes de que resolverFichas la apague, y solo de la ganadora", () => {
    const ubicar = carrera.indexOf("ubicarFicha(et, p, arriba, comp, vz, soyLider);");
    const sitio = carrera.indexOf("if (q === d.campeona) sitioFichaGanadora = sitioDeFicha(et, comp);");
    const resolver = carrera.indexOf("resolverFichas(fichas, nombrados, k.coronado");
    expect(ubicar).toBeGreaterThan(0);
    expect(sitio).toBeGreaterThan(ubicar);
    expect(resolver).toBeGreaterThan(sitio);
    expect(carrera.split("sitioFichaGanadora = ").length - 1).toBe(1);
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
