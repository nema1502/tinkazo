import { CanvasTexture, Vector3, type Mesh, type PerspectiveCamera, type Scene } from "three";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type { FiguraDelJuego } from "../games/para-el-video";
import type { Lang } from "../idioma";
import { carasDe } from "./caras";
import { caeEn, CUANTOS_EN, DURA, PEGA, PULSO, QR_EN } from "./compas";
import { ENTRAN, escenaDeLaGente, muestraDe } from "./escena-gente";
import { escenaDeQuienGano, GANO } from "./escena-gana";
import { escenaDelGancho } from "./escena-gancho";
import { escenaDelJuego } from "./escena-juego";
import { planoDelMicro } from "./escena-micro";
import type { FuenteDelJuego } from "./juego";
import { nombresCortos, nombresParaGanar } from "./letra";
import { conLienzosDePrueba, pincelDePrueba, type Caja, type Texto } from "./pincel-de-prueba";
import type { Plato } from "./plato";
import { MEDIDAS_DEL_VIDEO, type Forma, type Medida, type SorteoDelVideo } from "./tipos";
import type { Plano } from "./tomas";

beforeAll(conLienzosDePrueba);
afterAll(() => vi.unstubAllGlobals());

const FORMAS: readonly Forma[] = ["vertical", "horizontal"];
const DIBUJOS = ["polera", "gorra", "usdc"] as const;
const LARGO = "María Fernanda de los Ángeles Gutiérrez Vi";
const sorteo = (ganan: number, nombre = "Nora", idioma: Lang = "es", oficial = false): SorteoDelVideo => {
  const participantes = Array.from({ length: 12 }, (_, i) => (i ? `Persona Número ${"abcdefghijkl"[i]}` : nombre));
  return { idioma, participantes, ganaron: Array.from({ length: ganan }, (_, persona) => ({ persona, premio: "Audífonos inalámbricos con estuche" })), juego: "race", ronda: { round: 7, signature: "", randomness: "00c0ffee" }, oficial, evento: "Encuentro nacional de comunidades 2026", enlace: "https://example.org/c/1" };
};
/** Un plató sin placa de video: arma las escenas enteras y no dibuja nada. La cámara queda como para dibujar. */
const platoDePrueba = (medida: Medida, mira?: (escena: Scene, camara: PerspectiveCamera) => void): Plato => ({ medida, aliviar() {}, pintar(_, escena, camara) {
  camara.aspect = medida.ancho / medida.alto;
  camara.updateProjectionMatrix();
  mira?.(escena, camara);
}, guardar: (x) => x, soltar() {}, textura: (w, h, dibujar) => {
  dibujar(pincelDePrueba().c);
  return new CanvasTexture({ width: w, height: h } as HTMLCanvasElement);
} });
const sePisan = (a: Caja, b: Caja): boolean => a.x0 < b.x1 - 0.5 && b.x0 < a.x1 - 0.5 && a.y0 < b.y1 - 0.5 && b.y0 < a.y1 - 0.5;
const enSuLugar = (textos: readonly Texto[], m: Medida, caso: string): void => {
  for (const x of textos) {
    expect(x.x0, `${caso}: ${x.texto}`).toBeGreaterThanOrEqual(-1);
    expect(x.x1, `${caso}: ${x.texto}`).toBeLessThanOrEqual(m.ancho + 1);
    expect(x.y0, `${caso}: ${x.texto}`).toBeGreaterThanOrEqual(m.arriba - 20);
    expect(x.y1, `${caso}: ${x.texto}`).toBeLessThanOrEqual(m.alto - m.abajo + 16);
  }
};
/** Cada texto una vez: una letra con cuerpo son varias, corridas unos puntos. */
const sueltos = (textos: readonly Texto[]): Texto[] => textos.filter((x, i) => !textos.slice(i + 1).some((y) => y.texto === x.texto && Math.abs(y.x0 - x.x0) < 3 && Math.abs(y.y0 - x.y0) < (x.y1 - x.y0) * 0.2));
const nadaSePisa = (textos: readonly Texto[], caso: string): void => {
  const van = sueltos(textos).filter((x) => x.texto.trim());
  van.forEach((a, i) => van.slice(i + 1).forEach((b) => expect(sePisan(a, b), `${caso}: ${a.texto} y ${b.texto}`).toBe(false)));
};
const LIENZO = { width: 372, height: 372 } as HTMLCanvasElement;

describe("lo escrito", () => {
  it("con uno o con ocho, con una letra o con cuarenta, quien ganó y el QR entran donde no lo tapa ningún botón", () => {
    for (const forma of FORMAS) for (const idioma of ["es", "en"] as const) for (const nombre of ["A", LARGO]) for (const ganan of [1, 3, 8, 12]) {
      const m = MEDIDAS_DEL_VIDEO[forma], s = sorteo(ganan, nombre, idioma), { c, textos, limpiar } = pincelDePrueba(), caso = `${forma} ${idioma} ${nombre.length} letras, ${ganan}`;
      const escena = escenaDeQuienGano(s, platoDePrueba(m), carasDe(s.participantes), s.ganaron.map((_, i) => DIBUJOS[i % 3] ?? "polera"), LIENZO, LIENZO);
      for (const t of [QR_EN - 0.4, DURA.gana - 0.1]) {
        limpiar();
        void escena.dibujar(c, t);
        enSuLugar(textos, m, `${caso} a los ${t}`);
        nadaSePisa(textos, `${caso} a los ${t}`);
      }
      // Al final está siempre cómo comprobarlo, y dice si fue de Prueba.
      expect(textos.map((x) => x.texto), caso).toContain(idioma === "es" ? "Prueba" : "Test");
      expect(textos.map((x) => x.texto), caso).toContain("tinkazo.app");
    }
  });

  it("con varios premios, al final cada nombre se lee en un teléfono, con lo que ganó", () => {
    for (const forma of FORMAS) for (const ganan of [2, 3, 4, 6, 8]) {
      const m = MEDIDAS_DEL_VIDEO[forma], s = sorteo(ganan), { c, textos, carteles } = pincelDePrueba(), caso = `${forma}, ${ganan}`;
      void escenaDeQuienGano(s, platoDePrueba(m), carasDe(s.participantes), s.ganaron.map(() => "polera" as const), LIENZO, LIENZO).dibujar(c, DURA.gana - 0.1);
      expect(carteles.length, caso).toBeGreaterThan(ganan);
      for (const nombre of nombresParaGanar(s.participantes, s.ganaron.map((g) => g.persona))) {
        const suyos = textos.filter((x) => nombre.includes(x.texto));
        expect(suyos.map((x) => x.texto).join(" "), `${caso}: ${nombre}`).toContain(nombre.split(" ").at(-1));
        for (const x of suyos) expect(x.y1 - x.y0, `${caso}: ${x.texto}`).toBeGreaterThanOrEqual(28);
      }
      // Con más, abajo del nombre no hay lugar y va el dibujo de su premio.
      if (ganan <= 4) expect(textos.some((x) => x.texto.startsWith("Audífonos")), caso).toBe(true);
    }
  });

  it("si el enlace no entra en un QR que se lea, no promete cómo comprobarlo y dice igual dónde y si fue de Prueba", () => {
    for (const forma of FORMAS) for (const [idioma, promete, sello] of [["es", "Comprobalo", "Prueba"], ["en", "Check", "Test"]] as const) {
      const m = MEDIDAS_DEL_VIDEO[forma], s = sorteo(1, "Nora", idioma), { c, textos } = pincelDePrueba();
      void escenaDeQuienGano(s, platoDePrueba(m), carasDe(s.participantes), ["polera"], null, LIENZO).dibujar(c, DURA.gana - 0.1);
      const dice = textos.map((x) => x.texto);
      expect(dice.some((x) => x.startsWith(promete)), forma).toBe(false);
      expect(dice, forma).toEqual(expect.arrayContaining(["tinkazo.app", sello]));
      enSuLugar(textos, m, forma);
      nadaSePisa(textos, forma);
    }
  });

  it("el nombre cae sin que un renglón cruce al otro en ningún cuadro", () => {
    for (const forma of FORMAS) {
      const m = MEDIDAS_DEL_VIDEO[forma], s = sorteo(1, "AAAAAAAAA EEEEEEE"), { c, textos, limpiar } = pincelDePrueba(), escena = escenaDeQuienGano({ ...s, ganaron: [{ persona: 0, premio: "" }] }, platoDePrueba(m), carasDe(s.participantes), ["polera"], LIENZO, LIENZO);
      let letras = 0;
      for (let i = 0; i < 40; i++) {
        limpiar();
        void escena.dibujar(c, i / 30);
        const van = sueltos(textos).filter((x) => x.texto.length === 1);
        letras = Math.max(letras, van.length);
        for (const a of van) for (const b of van) if (a.texto === "A" && b.texto === "E") expect(sePisan(a, { ...b, y0: b.y0 + (b.y1 - b.y0) * 0.1 }), `${forma}, cuadro ${i}`).toBe(false);
      }
      expect(letras, forma).toBe(16);
    }
  });

  it("el primer cuadro, que es la miniatura en un chat, ya hace la pregunta entera", () => {
    for (const forma of FORMAS) for (const [idioma, palabras] of [["es", ["¿Quién", "se lo", "lleva?"]], ["en", ["Who", "takes", "it home?"]]] as const) {
      const m = MEDIDAS_DEL_VIDEO[forma], s = sorteo(1, "Nora", idioma), { c, textos, limpiar } = pincelDePrueba(), escena = escenaDelGancho(s, platoDePrueba(m), carasDe(s.participantes), ["polera"]);
      void escena.dibujar(c, 0);
      for (const p of palabras) expect(textos.map((x) => x.texto), forma).toContain(p);
      enSuLugar(textos, m, `${forma} ${idioma} al empezar`);
      limpiar();
      void escena.dibujar(c, PEGA + 0.8);
      enSuLugar(textos, m, `${forma} ${idioma} después del golpe`);
    }
  });

  it("dice entre cuántas personas es: las de la lista, y no las que se ven", () => {
    for (const forma of FORMAS) {
      const m = MEDIDAS_DEL_VIDEO[forma], s = { ...sorteo(1), personas: 1840 }, { c, textos } = pincelDePrueba();
      void escenaDeLaGente(s, platoDePrueba(m), carasDe(s.participantes), nombresCortos(s.participantes)).dibujar(c, CUANTOS_EN + 0.4);
      for (const p of ["Entre", "1840", "personas"]) expect(textos.map((x) => x.texto), forma).toContain(p);
      enSuLugar(textos, m, forma);
      // Se lee de corrido: Entre 1840 personas, y nada pisa a nada.
      const [e, n, p] = ["Entre", "1840", "personas"].map((x) => textos.find((y) => y.texto === x)) as [Texto, Texto, Texto];
      expect([sePisan(e, n), sePisan(n, p), sePisan(e, p)], forma).toEqual([false, false, false]);
      expect(forma === "vertical" ? e.x1 < n.x0 && n.x1 < p.x0 : e.y1 <= n.y1 && n.y1 <= p.y1, forma).toBe(true);
    }
  });
});

describe("quien ganó, al explotar", () => {
  /** Las figuras de quienes ganaron que se ven, con el lugar que ocupan en el cuadro. */
  const figuras = (escena: Scene, camara: PerspectiveCamera, m: Medida): { x: number; alto: number }[] => {
    escena.updateMatrixWorld(true);
    camara.updateMatrixWorld(true);
    return escena.children.filter((g) => g.visible && g.name === GANO).map((g) => {
      const [pies, cabeza] = [0, 56].map((y) => new Vector3(0, y, 0).applyMatrix4(g.matrixWorld).project(camara)) as [Vector3, Vector3];
      return { x: ((pies.x + 1) / 2) * m.ancho, alto: ((cabeza.y - pies.y) / 2) * m.alto };
    });
  };

  it("ya se lo ve en el primer cuadro, en su lugar y grande, y con varios el podio no espera vacío", () => {
    for (const forma of FORMAS) for (const ganan of [1, 3, 6]) {
      const m = MEDIDAS_DEL_VIDEO[forma], s = sorteo(ganan), vistas: { x: number; alto: number }[][] = [], { c } = pincelDePrueba();
      const escena = escenaDeQuienGano(s, platoDePrueba(m, (e, k) => vistas.push(figuras(e, k, m))), carasDe(s.participantes), s.ganaron.map(() => "polera" as const), LIENZO, LIENZO);
      for (let i = 0; i <= 15; i++) void escena.dibujar(c, i / 30);
      const medio = forma === "vertical" || ganan > 1 ? m.ancho / 2 : 300, llego = vistas[15]?.[0]?.alto ?? 0;
      expect(vistas[0]?.length, `${forma}, ${ganan}`).toBeGreaterThan(0);
      if (ganan === 1) for (const [i, v] of vistas.entries()) for (const f of v) {
        expect(Math.abs(f.x - medio), `${forma}, cuadro ${i}`).toBeLessThan(m.ancho * 0.12);
        expect(f.alto, `${forma}, cuadro ${i}`).toBeGreaterThan(llego * 0.6);
      }
      expect(vistas[Math.round(caeEn(0, ganan) * 30)]?.length, `${forma}, ${ganan}`).toBeGreaterThan(0);
    }
    for (const n of [2, 3, 6, 8]) expect([caeEn(0, n), caeEn(n - 1, n) < QR_EN - 2 * PULSO]).toEqual([PULSO / 2, true]);
  });

  it("los pedazos muestran la foto de verdad aunque la escena se haya armado y repasado antes", () => {
    const m = MEDIDAS_DEL_VIDEO.vertical, s = sorteo(1), foto = { width: 720, height: 1280 } as HTMLCanvasElement, { c } = pincelDePrueba();
    let version = -1;
    const escena = escenaDeQuienGano(s, platoDePrueba(m, (e, k) => {
      const mapa = [...k.children].map((x) => ((x as Mesh).material as { map?: CanvasTexture }).map).find((x) => x?.image === foto);
      version = mapa?.version ?? -1;
    }), carasDe(s.participantes), ["polera"], LIENZO, foto);
    void escena.dibujar(c, DURA.gana - 0.2);
    const armada = version;
    void escena.dibujar(c, 0);
    expect(armada).toBeGreaterThanOrEqual(0);
    expect(version).toBeGreaterThan(armada);
    void escena.dibujar(c, 0.1);
    expect(version).toBe(armada + 1);
  });
});

describe("el viaje en micro", () => {
  it("corta al ritmo, cambia de tamaño en cada corte, y la foto es de lejos", () => {
    for (const cuantos of [1, 2]) {
      const cuadros = Array.from({ length: DURA.juego * 30 }, (_, i) => planoDelMicro(i / 30, cuantos)), cortes = cuadros.flatMap((p, i) => (i && p.hace < (cuadros[i - 1]?.hace ?? 0) ? [i] : []));
      expect(cortes.length).toBeGreaterThanOrEqual(4);
      for (const i of cortes) {
        expect((i / 30 / PULSO) % 1).toBeCloseTo(0, 6);
        expect(Math.abs((cuadros[i]?.cerca ?? 0) - (cuadros[i - 1]?.cerca ?? 0))).toBeGreaterThan(0.1);
      }
      expect(cuadros.at(-1)?.mira).toBe("todo");
      expect(new Set(cuadros.map((p) => p.mira)).size).toBeGreaterThanOrEqual(3);
    }
  });
});

describe("la muestra de la gente", () => {
  const todas = Array.from({ length: 180 }, (_, i) => i);

  it("tiene siempre a quien ganó, sin repetir a nadie", () => {
    for (let semilla = 0; semilla < 60; semilla++) {
      const van = muestraDe(todas, [177, 3], ENTRAN.vertical, semilla * 7919);
      expect(van).toHaveLength(ENTRAN.vertical);
      expect(new Set(van).size).toBe(van.length);
      expect(van).toEqual(expect.arrayContaining([177, 3]));
    }
    expect(muestraDe([0, 1, 2], [1], 20, 5).sort()).toEqual([0, 1, 2]);
  });

  it("con tantos que ganaron como cartas, estar en la muestra no lo dice: por lo menos la mitad no ganó", () => {
    const ganan = Array.from({ length: 30 }, (_, i) => i * 3), van = muestraDe(todas, ganan, ENTRAN.vertical, 91);
    expect(van).toHaveLength(ENTRAN.vertical);
    expect(van.filter((i) => ganan.includes(i))).toHaveLength(ENTRAN.vertical / 2);
    // Si casi todos ganaron, están los pocos que no, y se completa.
    expect(muestraDe([0, 1, 2, 3, 4, 5], [0, 1, 2, 3, 4], 20, 5).sort()).toEqual([0, 1, 2, 3, 4, 5]);
  });

  it("su lugar no lo delata: cae en cualquiera, igual que los demás", () => {
    const N = 4000, lugares = Array.from({ length: ENTRAN.vertical }, () => 0);
    for (let i = 0; i < N; i++) {
      const lugar = muestraDe(todas, [i % 180], ENTRAN.vertical, Math.imul(i + 1, 0x9e3779b1)).indexOf(i % 180);
      lugares[lugar] = (lugares[lugar] ?? 0) + 1;
    }
    for (const veces of lugares) expect(Math.abs(veces / N - 1 / ENTRAN.vertical)).toBeLessThan(0.02);
  });
});

describe("los nombres en el juego", () => {
  const m = MEDIDAS_DEL_VIDEO.vertical, s = sorteo(1, LARGO), cortos = nombresCortos(s.participantes), T = { gira: 0, sube: 10, cuadro: 1, lente: 40 };
  const peloton = (i: number): FiguraDelJuego[] => s.participantes.map((_, persona) => ({ persona, x: 360 + Math.sin(i / 9 + persona) * 190, y: 330 + persona * 52, alto: 90 + persona * 12 }));

  it("miden todos lo mismo y ninguno pisa a otro en ningún cuadro", () => {
    let i = 0;
    const lienzo = { width: 720, height: 1280 } as HTMLCanvasElement, horas: number[] = [], planos: Plano[] = [{ dura: 1, desde: 4, velocidad: 1, de: T, a: T, nombres: true }, { dura: 1, desde: 6, velocidad: 0.5, de: T, a: T, nombres: false }];
    const fuente: FuenteDelJuego = { juego: { decisivo: 5, corona: 8 }, adelantar: async () => undefined, soltar() {}, cuadro: (hora) => (horas.push(hora), { lienzo, figuras: peloton(i) }) };
    const escena = escenaDelJuego(m, fuente, planos, carasDe(s.participantes), cortos), { c, textos, carteles, limpiar } = pincelDePrueba();
    for (; i < 60; i++) {
      limpiar();
      void escena.dibujar(c, i / 30);
      if (i >= 30) expect(textos, `cuadro ${i}`).toEqual([]);
      else expect(textos.length, `cuadro ${i}`).toBeGreaterThan(3);
      expect(new Set(textos.map((x) => Math.round(x.y1 - x.y0))).size).toBeLessThanOrEqual(1);
      carteles.forEach((a, k) => carteles.slice(k + 1).forEach((b) => expect(sePisan(a, b), `cuadro ${i}`).toBe(false)));
    }
    expect(horas[0]).toBeCloseTo(4, 6);
    expect(horas[30]).toBeCloseTo(6, 6);
    expect(horas.at(-1)).toBeCloseTo(6 + (29 / 30) * 0.5, 6);
  });
});
