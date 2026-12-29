import { describe, expect, it } from "vitest";
import { optico } from "../../../logo-lugares";
import { altoDelLogo, esRetrato } from "../../../ui/show/disposicion";
import { alPlano, altoConPancarta, carasEnVista, cuantoCede, enLaTela, FORMAS, formaPara, golpecito, juntas, leFalta, lejosDe, PALO, SE_ALEJA, SE_PLANTA, telaCon, type Atras, type PedidoDeTela } from "./pancarta-lugar";
import { PASOS, podiosDe, porFilaDe, separaDe, tomaDe } from "./pasos";
import { PerspectiveCamera, Vector3 } from "three";

/** Un renglón de letras, un nombre con su dibujo, un cuadrado, un escudo alto y uno muy alto. */
const LOGOS = [9, 5, 3, 2, 1.5, 1, 0.75, 0.45];
type Pantalla = Pick<PedidoDeTela, "W" | "H" | "libre" | "estorbos">;
const caja = (x: number, y: number, w: number, h: number) => ({ x, y, w, h });
/** Con uno y con varios, como la acomoda la página en cada pantalla. */
const PANTALLAS: Record<string, { una: Pantalla; varias: Pantalla }> = {
  tele: { una: { W: 1920, H: 1080, libre: caja(38, 13, 1844, 745), estorbos: [caja(0, 0, 230, 60), caja(1577, 0, 343, 90)] }, varias: { W: 1920, H: 1080, libre: caja(0, 171, 1920, 520), estorbos: [caja(0, 0, 640, 166), caja(1577, 0, 343, 90)] } },
  compu: { una: { W: 1366, H: 768, libre: caja(27, 9, 1311, 530), estorbos: [caja(0, 0, 200, 50), caja(1080, 0, 286, 70)] }, varias: { W: 1366, H: 768, libre: caja(0, 125, 1366, 365), estorbos: [caja(0, 0, 470, 120), caja(1080, 0, 286, 70)] } },
  celular: { una: { W: 390, H: 844, libre: caja(0, 100, 390, 374), estorbos: [caja(0, 0, 112, 112), caja(0, 0, 390, 44), caja(262, 0, 128, 66)] }, varias: { W: 390, H: 844, libre: caja(0, 112, 390, 330), estorbos: [caja(0, 0, 390, 106)] } },
  acostado: { una: { W: 844, H: 390, libre: caja(17, 5, 810, 220), estorbos: [caja(0, 0, 170, 44), caja(620, 0, 224, 66)] }, varias: { W: 844, H: 390, libre: caja(0, 66, 844, 160), estorbos: [caja(0, 0, 300, 60), caja(620, 0, 224, 66)] } },
};
const CASOS = Object.entries(PANTALLAS).flatMap(([pantalla, de]) => [1, 2, 3, 6, 10].flatMap((ganan) => LOGOS.map((p) => ({ pantalla, ganan, p, en: ganan > 1 ? de.varias : de.una }))));
function pedido(ganan: number, p: number, en: Pantalla): { o: PedidoDeTela; base: number } {
  const retrato = en.H > en.W * 1.05, podio = podiosDe(ganan, porFilaDe(ganan, retrato), separaDe(ganan, retrato)), y = Math.max(...podio.map((x) => x.y));
  return { o: { ...en, techo: y + (ganan > 1 ? 75 : 78), ganan, p }, base: y + 11 + 56 + 24 };
}
/** Lo que mide el logo en el cartelito de la esquina, si el archivo es todo logo. Uno redondo va un poco más grande. */
const cartelito = (p: number, { W, H }: Pantalla, redondo = false): number => optico(W <= 700 ? { alto: Math.min(56 * Math.min(W / 390, H / 844), altoDelLogo(H, esRetrato(W, H))), ancho: 150 } : { alto: Math.min(118 * Math.min(W / 1920, H / 1080), altoDelLogo(H, esRetrato(W, H))), ancho: 300 * Math.min(W / 1920, H / 1080) }, p, redondo).h;

describe("la forma de la pancarta", () => {
  it("toma una de tres, y el logo entra entero con su aire", () => {
    expect(LOGOS.map(formaPara)).toEqual(["ancha", "ancha", "ancha", "ancha", "cuadrada", "cuadrada", "alta", "alta"]);
    for (const p of LOGOS) {
      const { w, h } = enLaTela(p), r = FORMAS[formaPara(p)];
      expect(w / h).toBeCloseTo(p, 6);
      // El borde, y un aire parecido a cada lado.
      expect((1 - h) / 2, `arriba de ${p}`).toBeGreaterThanOrEqual(0.104);
      expect((r - w) / 2, `al costado de ${p}`).toBeGreaterThanOrEqual(0.104);
    }
  });
});

describe("el lugar de la pancarta", () => {
  it.each(CASOS)("$pantalla, ganan $ganan, logo de $p: entra, no toca nada y no queda detrás de un premio", ({ pantalla, ganan, p, en }) => {
    const { o, base } = pedido(ganan, p, en), alto = altoConPancarta(base, o), t = telaCon(alto, o);
    // En un celular acostado con una sola persona no hay alto: ahí puede quedar el cartelito.
    if (pantalla !== "acostado" || ganan > 1) expect(t).not.toBeNull();
    if (!t) return;
    const s = (en.libre.h * 0.97) / alto, medio = alto / 2 - 11, cx = en.libre.x + en.libre.w / 2, py = (y: number): number => en.libre.y + en.libre.h / 2 - (y - medio) * s;
    // Entera adentro de la pantalla, con sus palos.
    expect(py(t.y1 + PALO.sube)).toBeGreaterThanOrEqual(8.99);
    expect(cx + (t.x0 - 10) * s).toBeGreaterThanOrEqual(8.99);
    // Donde empieza la tela ya no hay premio ni gorro.
    expect(t.y0).toBeGreaterThanOrEqual(o.techo - 1e-6);
    expect(cx + (t.x1 + 10) * s).toBeLessThanOrEqual(en.W - 9);
    // Al medio de quienes ganaron, o apenas corrida.
    expect((Math.abs(t.x0 + t.x1) / 2) * s).toBeLessThanOrEqual(0.141 * en.W);
    for (const e of en.estorbos) expect(cx + t.x1 * s < e.x || cx + t.x0 * s > e.x + e.w || py(t.y1) > e.y + e.h, JSON.stringify(e)).toBe(true);
    // La cámara no se va lejos: quien ganó sigue siendo lo primero.
    expect(alto / base).toBeLessThanOrEqual(ganan > (pantalla === "celular" ? 3 : 6) ? 1.301 : ganan === 2 && pantalla === "celular" ? 1.251 : ganan > 1 ? 1.131 : p >= 1.9 ? 1.201 : 1.251);
  });

  it("poner logo no deja chica a la persona: con una sola que gana, la cámara se aleja un quinto o menos, y un cuarto si el logo es cuadrado", () => {
    expect(SE_ALEJA.una).toBeLessThanOrEqual(1.2);
    expect(SE_ALEJA.unaAlta).toBeLessThanOrEqual(1.25);
    expect(LOGOS.map((p) => cuantoCede({ ganan: 1, p, W: 1920, H: 1080 }))).toEqual([1.2, 1.2, 1.2, 1.2, 1.25, 1.25, 1.25, 1.25]);
    // Si la gente ya la había alejado, con eso alcanza.
    const { o, base } = pedido(1, 3, PANTALLAS.tele!.una);
    expect(altoConPancarta(base, o, base * 1.34)).toBe(base * 1.34);
  });

  it.each(CASOS)("$pantalla, ganan $ganan, logo de $p: es más grande que el de la esquina, o no hay", ({ ganan, p, en }) => {
    const { o, base } = pedido(ganan, p, en), minimo = cartelito(p, en), con = { ...o, minimo }, t = telaCon(altoConPancarta(base, con), con);
    if (t) expect(t.logoPx / p).toBeGreaterThanOrEqual(minimo - 1e-6);
  });

  it("en un televisor y en una compu siempre entra una más grande que el de la esquina, también cuadrada, y en un celular acostado con una persona sigue el cartelito", () => {
    for (const cual of ["tele", "compu"]) for (const ganan of [1, 2, 3, 6, 10]) for (const p of LOGOS) for (const redondo of p === 1 ? [false, true] : [false]) {
      const { o, base } = pedido(ganan, p, ganan > 1 ? PANTALLAS[cual]!.varias : PANTALLAS[cual]!.una), con = { ...o, minimo: cartelito(p, o, redondo) };
      expect(telaCon(altoConPancarta(base, con), con), `${cual}, ${ganan} y ${p}${redondo ? ", redondo" : ""}`).not.toBeNull();
    }
    for (const p of [3, 1]) {
      const en = PANTALLAS.acostado!.una, { o, base } = pedido(1, p, en), con = { ...o, minimo: cartelito(p, en) }, alto = altoConPancarta(base, con);
      expect(telaCon(alto, con)).toBeNull();
      expect(alto).toBe(base);
    }
  });

  it("en un celular parado con el QR a la izquierda se corre al costado, y un logo ancho gana al de la esquina", () => {
    const { o, base } = pedido(1, 3, PANTALLAS.celular!.una), con = { ...o, minimo: cartelito(3, o) }, t = telaCon(altoConPancarta(base, con), con)!;
    expect(t.x0 + t.x1).toBeGreaterThan(0);
    expect(t.logoPx).toBeGreaterThan(1.2 * 3 * con.minimo);
  });

  it("en un televisor, una marca con su nombre al lado ocupa un quinto del ancho si ganan varias, y con una sola un sexto, o casi", () => {
    for (const ganan of [1, 2, 3, 6, 10]) for (const p of [3, 4, 5]) {
      const { o, base } = pedido(ganan, p, ganan > 1 ? PANTALLAS.tele!.varias : PANTALLAS.tele!.una), t = telaCon(altoConPancarta(base, o), o);
      expect(t!.logoPx / 1920, `${ganan} y ${p}`).toBeGreaterThanOrEqual(ganan > 1 ? 0.2 : 0.15);
    }
  });

  it("en un celular parado con 2, 3 o 6 que ganan la marca sale, y más grande que en la esquina", () => {
    for (const [W, H, arriba, alto] of [[390, 844, 133, 377], [412, 785, 128, 340], [360, 740, 122, 309]] as const) for (const ganan of [2, 3, 6]) for (const p of [5, 3, 2, 1, 0.75]) {
      const en: Pantalla = { W, H, libre: caja(0, arriba, W, alto), estorbos: [caja(0, 0, W, arriba - 6)] }, { o, base } = pedido(ganan, p, en), con = { ...o, minimo: cartelito(p, en) };
      const minimo = 2 * Math.max(...podiosDe(ganan, porFilaDe(ganan, true), separaDe(ganan, true)).map((x) => Math.abs(x.x))) + separaDe(ganan, true) + 13, suya = Math.max(base, (minimo * alto) / W);
      expect(telaCon(altoConPancarta(suya, con), con), `${W} por ${H}, ganan ${ganan}, logo de ${p}`).not.toBeNull();
    }
  });

  it("la misma pantalla da el mismo lugar, y con un título que la tapa se corre hacia abajo o se achica", () => {
    const { o, base } = pedido(3, 4, PANTALLAS.tele!.varias), una = telaCon(base, o), otra = telaCon(base, { ...o, estorbos: [...o.estorbos, caja(0, 0, 1920, 60)] });
    expect(telaCon(base, o)).toEqual(una);
    expect(otra!.logoPx).toBeLessThan(una!.logoPx);
  });

  it("en un celular acostado, con el título casi hasta el medio, se corre al costado y no queda chiquita", () => {
    const { o, base } = pedido(3, 3, { ...PANTALLAS.acostado!.varias, estorbos: [caja(0, 0, 378, 46), caja(620, 0, 224, 66)] }), t = telaCon(altoConPancarta(base, o), o)!;
    expect(t.x0 + t.x1).toBeGreaterThan(0);
    expect(t.logoPx / 844).toBeGreaterThan(0.12);
    // Con lugar al medio, va al medio.
    const conLugar = telaCon(base, { ...o, estorbos: [] })!;
    expect(conLugar.x0).toBeCloseTo(-conLugar.x1, 9);
  });

  it("si no entra ninguna que se lea, no hay", () => {
    const { o, base } = pedido(3, 4, PANTALLAS.tele!.varias);
    expect(telaCon(base, { ...o, estorbos: [caja(0, 0, 1920, 400)] })).toBeNull();
  });
});

describe("del plano de la tarima al de la pancarta", () => {
  it("cae justo donde se pensó, con la cámara de la fiesta", () => {
    const en = { W: 1920, H: 1080, libre: caja(38, 13, 1844, 745) }, alto = 140, v = new Vector3();
    for (const elevacion of [0.08, 0.16, 0.3]) for (const [x, y] of [[-40, 90], [40, 125], [0, 60]] as const) {
      // Sin la vuelta ni lo que respira.
      const t = tomaDe(1e9, en, { alto, ancho: 10 }, { elevacion, vuelta: 0 }), cam = new PerspectiveCamera((t.fov * 180) / Math.PI, en.W / en.H, 1, 1e5), lejos = lejosDe(alto, en.H, en.libre.h);
      cam.position.set(0, alto / 2 - 11 + Math.sin(elevacion) * lejos, Math.cos(elevacion) * lejos);
      cam.lookAt(0, alto / 2 - 11, 0);
      cam.updateMatrixWorld();
      const p = alPlano(x, y, -34, { alto, lejos, elevacion }), s = (en.libre.h * 0.97) / alto;
      v.set(p.x, p.y, -34).project(cam);
      expect((v.x * en.W) / 2).toBeCloseTo(x * s, 3);
      expect((v.y * en.H) / 2).toBeCloseTo((y - (alto / 2 - 11)) * s, 3);
    }
  });
});

describe("la gente del juego que queda atrás", () => {
  const en = { W: 1920, H: 1080, libre: caja(38, 13, 1844, 745) }, alto = 122, elevacion = 0.16, toma = { alto, lejos: lejosDe(alto, en.H, en.libre.h), elevacion, vuelta: 0.07 };
  it("se sabe dónde se ve cada cara contra la tela, también cuando la cámara gira", () => {
    const quien: Atras = { x: 30, y: 12, z: -160, tam: 0.9 }, [c] = carasEnVista([quien, { x: 0, y: 0, z: -10, tam: 1 }], -34, toma);
    expect(carasEnVista([quien, { x: 0, y: 0, z: -10, tam: 1 }], -34, toma)).toHaveLength(1);
    const v = new Vector3(), medio = alto / 2 - 11;
    for (const giro of [-0.07, -0.03, 0, 0.05, 0.07]) {
      const cam = new Vector3(Math.sin(giro) * Math.cos(elevacion), Math.sin(elevacion), Math.cos(giro) * Math.cos(elevacion)).multiplyScalar(toma.lejos).add(new Vector3(0, medio, 0));
      // El medio de su cara, llevado por el rayo de la cámara al plano de la tela, y visto de frente.
      const cara = new Vector3(quien.x, quien.y + 43 * quien.tam, quien.z), q = cam.clone().lerp(cara, (-34 - cam.z) / (cara.z - cam.z)), frente = new PerspectiveCamera(30, 1, 1, 1e5);
      frente.position.set(0, medio + Math.sin(elevacion) * toma.lejos, Math.cos(elevacion) * toma.lejos);
      frente.lookAt(0, medio, 0);
      frente.updateMatrixWorld();
      v.copy(q).project(frente);
      const s = toma.lejos * Math.tan(Math.PI / 12), x = v.x * s, y = medio + v.y * s;
      expect(x > c!.x0 && x < c!.x1 && y > c!.y0 && y < c!.y1, `${giro}: ${x} ${y}`).toBe(true);
    }
  });

  it("con una lista larguísima se juntan, y ninguna queda afuera", () => {
    const muchas = Array.from({ length: 2000 }, (_, i) => ({ x0: ((i * 37) % 260) - 130, x1: ((i * 37) % 260) - 121, y0: 40 + ((i * 13) % 90), y1: 50 + ((i * 13) % 90) })), pocas = juntas(muchas);
    expect(pocas.length).toBeLessThan(450);
    for (const c of muchas) expect(pocas.some((q) => q.x0 <= c.x0 && q.x1 >= c.x1 && q.y0 <= c.y0 && q.y1 >= c.y1)).toBe(true);
    // Con pocas queda cada una como está.
    expect(juntas(muchas.slice(0, 60))).toEqual(muchas.slice(0, 60));
  });

  it("la tela no tapa ninguna: se achica o se corre, y si no le queda lugar no hay", () => {
    const { o, base } = pedido(1, 3, PANTALLAS.tele!.una), libre = telaCon(base * 1.2, o)!, cara = (x: number, y: number) => ({ x0: x - 9, x1: x + 9, y0: y - 9, y1: y + 9 }), toca = (t: { x0: number; x1: number; y0: number; y1: number }, c: ReturnType<typeof cara>): boolean => t.x0 < c.x1 && t.x1 > c.x0 && t.y0 < c.y1 && t.y1 > c.y0;
    for (const x of [-34, -20, 26]) {
      const c = cara(x, 100);
      expect(toca(libre, c)).toBe(true);
      const t = telaCon(base * 1.2, { ...o, caras: () => [c] });
      if (t) expect(toca(t, c), `${x}`).toBe(false);
    }
    // Las que se ven más abajo que el premio no la achican, y una fila entera a su altura no le deja lugar.
    expect(telaCon(base * 1.2, { ...o, caras: () => [cara(0, 60)] })).toEqual(libre);
    expect(telaCon(base * 1.2, { ...o, minimo: 78, caras: () => Array.from({ length: 13 }, (_, i) => cara(20 * (i - 6), 100)) })).toBeNull();
  });
});

describe("las sogas de la que cuelga", () => {
  it("no cruzan ninguna cara que quede más arriba que la tela", () => {
    let arriba = 0;
    for (const cual of ["tele", "compu", "celular"]) for (const p of [5, 3, 1]) for (let x = -72; x <= 72; x += 4) for (const y of [112, 122, 134]) {
      const { o, base } = pedido(1, p, PANTALLAS[cual]!.una), c = { x0: x - 9, x1: x + 9, y0: y - 9, y1: y + 9 }, t = telaCon(base * 1.2, { ...o, caras: () => [c] });
      if (!t || t.y1 > c.y0) continue;
      arriba++;
      for (const soga of [t.x0 - PALO.sale, t.x1 + PALO.sale]) expect(soga > c.x0 - 2 && soga < c.x1 + 2, `${cual}, ${p}, cara en ${x} ${y}, soga en ${soga.toFixed(1)}`).toBe(false);
    }
    expect(arriba).toBeGreaterThan(20);
  });
});

describe("cómo se planta", () => {
  it("en el golpe no está, llega cuando salta quien ganó, y el golpecito se apaga solo", () => {
    expect(leFalta(0)).toBe(1);
    // Primero la persona, que corre hasta su tarima. Cuando se pone de oro, la pancarta ya está en su lugar.
    expect(leFalta(0.45)).toBe(1);
    expect(leFalta(PASOS.cae)).toBe(0);
    expect(golpecito(SE_PLANTA.llega)).toBe(0);
    expect(Math.min(...Array.from({ length: 40 }, (_, i) => golpecito(SE_PLANTA.llega + i / 90)))).toBeLessThan(-1);
    expect(golpecito(SE_PLANTA.quieta)).toBe(0);
    for (let t = 0; t < 1; t += 0.02) expect(leFalta(t + 0.02)).toBeLessThanOrEqual(leFalta(t));
  });
});
