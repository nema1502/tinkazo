import { CanvasTexture, Vector3, type Group, type Mesh, type Object3D, type PerspectiveCamera, type Scene } from "three";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type { FiguraDelJuego } from "../games/para-el-video";
import type { Lang } from "../idioma";
import { carasDe } from "./caras";
import { ALTO_MICRO, CARTEL, HOJA } from "../ui/espera-viva/micro/bus";
import { caeEn, CARAS_EN, CUANTOS_EN, DURA, LISTA_EN, PEGA, PULSO, QR_EN, TODOS_EN, TOMAS_DEL_PODIO } from "./compas";
import { escenaDeLaFoto } from "./escena-foto";
import { ENTRAN, escenaDeLaGente, muestraDe } from "./escena-gente";
import { escenaDeQuienGano, GANO } from "./escena-gana";
import { escenaDelGancho } from "./escena-gancho";
import { escenaDelJuego } from "./escena-juego";
import { escenaDelMicro, planoDelMicro } from "./escena-micro";
import type { FuenteDelJuego } from "./juego";
import { nombresCortos, nombresParaGanar } from "./letra";
import { ARRIBA, FINO } from "./micros";
import { conLienzosDePrueba, pincelDePrueba, type Caja, type Texto } from "./pincel-de-prueba";
import type { Plato } from "./plato";
import { MEDIDAS_DEL_VIDEO, type Forma, type Medida, type SorteoDelVideo } from "./tipos";
import { TEXTOS_DEL_VIDEO } from "./textos";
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
const platoDePrueba = (medida: Medida, mira?: (escena: Scene, camara: PerspectiveCamera) => void): Plato => {
  const p: Plato = { medida, aliviar() {}, aparte: () => p, pintar(_, escena, camara) {
    camara.aspect = medida.ancho / medida.alto;
    camara.updateProjectionMatrix();
    mira?.(escena, camara);
  }, guardar: (x) => x, soltar() {}, textura: (w, h, dibujar) => {
    dibujar(pincelDePrueba().c);
    return new CanvasTexture({ width: w, height: h } as HTMLCanvasElement);
  } };
  return p;
};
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
    for (const forma of FORMAS) for (const idioma of ["es", "en"] as const) for (const nombre of ["A", LARGO]) for (const ganan of [1, 3, 12]) {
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
    }
  });

  it("lo que ganó cada uno se lee de cerca en algún momento, entero, al lado de su nombre, y nunca en letra chica", () => {
    // Cada quien con su premio, y largo.
    const premio = (i: number): string => `Audífonos inalámbricos ${"ABCDEFGH"[i]} con estuche`;
    for (const forma of FORMAS) for (const ganan of [2, 3, 4, 6, 8, 12]) {
      const m = MEDIDAS_DEL_VIDEO[forma], base = sorteo(ganan), s = { ...base, ganaron: base.ganaron.map((g, i) => ({ ...g, premio: premio(i) })) }, { c, textos, carteles, limpiar } = pincelDePrueba(), caso = `${forma}, ${ganan}`;
      const escena = escenaDeQuienGano(s, platoDePrueba(m), carasDe(s.participantes), s.ganaron.map(() => "polera" as const), LIENZO, LIENZO), leidos = new Set<number>(), nombres = nombresParaGanar(s.participantes, s.ganaron.slice(0, 8).map((g) => g.persona));
      for (const t of [0.9, 1.4, 2.6, DURA.gana - 0.1]) {
        limpiar();
        void escena.dibujar(c, t);
        enSuLugar(textos, m, `${caso} a los ${t}`);
        nadaSePisa(textos, `${caso} a los ${t}`);
        const suyos = textos.filter((x) => /^(Audífonos|inalámbricos|[A-H]\b|con estuche|estuche)/.test(x.texto));
        for (const x of suyos) expect(x.y1 - x.y0, `${caso} a los ${t}: ${x.texto}`).toBeGreaterThanOrEqual(23);
        for (let i = 0; i < Math.min(8, ganan); i++) {
          // Todo lo escrito en la misma carta: su nombre y su premio, renglón por renglón.
          const enCarta = carteles.map((k) => textos.filter((x) => x.x0 >= k.x0 && x.x1 <= k.x1 && x.y0 >= k.y0 - 6 && x.y1 <= k.y1 + 6).map((x) => x.texto).join(" "));
          if (enCarta.some((x) => x.includes(premio(i)) && x.includes(nombres[i] ?? "?") && x.length < 90)) leidos.add(i);
        }
      }
      expect(leidos.size, caso).toBe(Math.min(8, ganan));
    }
  });

  it("un premio que no entra entero se corta entre letras: ningún dibujo queda por la mitad", () => {
    const partido = /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/;
    let cortados = 0;
    for (const forma of FORMAS) {
      const m = MEDIDAS_DEL_VIDEO[forma], base = sorteo(8), s = { ...base, ganaron: base.ganaron.map((g) => ({ ...g, premio: Array(90).fill("🎁🎁🎁").join(" ") })) }, { c, textos, limpiar } = pincelDePrueba();
      const escena = escenaDeQuienGano(s, platoDePrueba(m), carasDe(s.participantes), s.ganaron.map(() => "polera" as const), LIENZO, LIENZO);
      for (const t of [1.4, 2, DURA.gana - 0.1]) {
        limpiar();
        void escena.dibujar(c, t);
        cortados += textos.filter((x) => x.texto.endsWith("…") && x.texto.includes("🎁")).length;
        for (const x of textos) expect(partido.test(x.texto), `${forma} a los ${t}: ${x.texto}`).toBe(false);
      }
    }
    expect(cortados).toBeGreaterThan(0);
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

  it("al lado del QR un nombre largo se achica antes de salir partido por la mitad", () => {
    for (const forma of FORMAS) for (const nombre of ["Maximiliano", "Maximiliano Choquehuanca"]) {
      const m = MEDIDAS_DEL_VIDEO[forma], s = sorteo(1, nombre), { c, textos } = pincelDePrueba();
      void escenaDeQuienGano(s, platoDePrueba(m), carasDe(s.participantes), ["polera"], LIENZO, LIENZO).dibujar(c, DURA.gana - 0.1);
      expect(textos.map((x) => x.texto), forma).toEqual(expect.arrayContaining(nombre.split(" ")));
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
      // Y dice qué es, con la marca: a quien le llega sin contexto le parecería una carrera.
      expect(textos.map((x) => x.texto), forma).toContain(idioma === "es" ? "Sorteo en Tinkazo" : "Draw on Tinkazo");
      enSuLugar(textos, m, `${forma} ${idioma} al empezar`);
      limpiar();
      void escena.dibujar(c, PEGA + 0.8);
      enSuLugar(textos, m, `${forma} ${idioma} después del golpe`);
    }
  });

  it("el premio y el nombre del evento se leen enteros aunque sean larguísimos, y nada se pisa", () => {
    const premio = "Bicicleta de montaña rodado veintinueve con casco y candado", evento = "Encuentro nacional de comunidades, emprendedores y artesanos";
    expect([premio.length, evento.length]).toEqual([59, 60]);
    for (const forma of FORMAS) for (const idioma of ["es", "en"] as const) {
      const m = MEDIDAS_DEL_VIDEO[forma], base = sorteo(1, "Nora", idioma), s = { ...base, evento, ganaron: [{ persona: 0, premio }] }, { c, textos } = pincelDePrueba();
      void escenaDelGancho(s, platoDePrueba(m), carasDe(s.participantes), ["polera"]).dibujar(c, PEGA + 0.8);
      const van = sueltos(textos), dice = van.map((x) => x.texto).join(" ");
      for (const texto of [premio, evento]) {
        expect(dice, forma).toContain(texto);
        for (const x of van) if (texto.includes(x.texto)) expect(x.y1 - x.y0, `${forma}: ${x.texto}`).toBeGreaterThanOrEqual(28);
      }
      enSuLugar(textos, m, forma);
      // Ni el premio ni el evento pisan la pregunta.
      const suyo = (x: Texto): boolean => [premio, evento].some((y) => y.includes(x.texto));
      expect(dice, forma).toContain(TEXTOS_DEL_VIDEO[idioma].sorteo);
      for (const a of van.filter(suyo)) for (const b of van.filter((x) => !suyo(x))) expect(sePisan(a, b), `${forma}: ${a.texto} y ${b.texto}`).toBe(false);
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

  it("con varios, el podio llena lo ancho, nadie se sale y la cámara corta a otro lado en cada golpe", () => {
    for (const forma of FORMAS) for (const ganan of [2, 3, 4, 6, 8]) {
      const m = MEDIDAS_DEL_VIDEO[forma], base = sorteo(ganan), s = { ...base, ganaron: base.ganaron.map((g) => ({ ...g, premio: "" })) }, { c, textos } = pincelDePrueba(), caso = `${forma}, ${ganan}`;
      let vistas: { x: number; alto: number }[] = [], mira = new Vector3(), iba = new Vector3();
      const escena = escenaDeQuienGano(s, platoDePrueba(m, (e, k) => { vistas = figuras(e, k, m); mira = k.getWorldDirection(new Vector3()); }), carasDe(s.participantes), s.ganaron.map(() => "polera" as const), LIENZO, LIENZO);
      for (let i = 27; i < QR_EN * 30; i++) {
        void escena.dibujar(c, i / 30);
        expect(vistas, caso).toHaveLength(ganan);
        for (const f of vistas) {
          expect(Math.abs(f.x - m.ancho / 2), `${caso}, cuadro ${i}`).toBeLessThan(m.ancho / 2 - 20);
          // Una figura mide más de una novena parte de lo alto: así se reconoce a cada quien en un teléfono.
          if (forma === "horizontal") expect(f.alto, `${caso}, cuadro ${i}`).toBeGreaterThan(m.alto / 9);
        }
        if (TOMAS_DEL_PODIO.some((x) => Math.round(x * 30) === i)) expect((mira.angleTo(iba) * 180) / Math.PI, `${caso}, cuadro ${i}`).toBeGreaterThan(6);
        iba = mira;
      }
      enSuLugar(textos, m, caso);
    }
    // El último cae parado antes de que entre la lista, que después queda dos segundos.
    for (const n of [2, 3, 4, 6, 8]) expect(caeEn(n - 1, n)).toBeLessThan(LISTA_EN - 0.2);
    expect(QR_EN - LISTA_EN).toBeGreaterThanOrEqual(2);
  });

  it("el premio 1 es el más alto, queda al medio y es el último en caer, en una fila o en dos", () => {
    for (const forma of FORMAS) for (const ganan of [2, 3, 4, 5, 6, 7, 8]) {
      const m = MEDIDAS_DEL_VIDEO[forma], s = sorteo(ganan), { c } = pincelDePrueba(), caso = `${forma}, ${ganan}`;
      let van: Object3D[] = [];
      const escena = escenaDeQuienGano(s, platoDePrueba(m, (e) => (van = e.children.filter((g) => g.name === GANO))), carasDe(s.participantes), s.ganaron.map(() => "polera" as const), LIENZO, LIENZO);
      const lejos: number[][] = Array.from({ length: ganan }, () => []), alturas = lejos.map(() => Infinity);
      for (let i = 0; i <= 40; i++) {
        void escena.dibujar(c, i / 30);
        van.forEach((g, k) => {
          lejos[k]?.push(g.position.z);
          // Parado: lo más bajo que se lo ve desde que cayó el último.
          if (i > 25) alturas[k] = Math.min(alturas[k] ?? Infinity, g.position.y);
        });
      }
      // Salta desde atrás: llega en el primer cuadro en que ya está en su lugar.
      const llegan = lejos.map((z) => z.findIndex((x) => Math.abs(x - (z.at(-1) ?? 0)) < 0.01));
      const [uno, ...otros] = alturas as [number, ...number[]];
      expect(uno - 3, `${caso}, el más alto`).toBeGreaterThan(Math.max(...otros));
      // En una sola fila de un número par el medio queda entre dos.
      if (ganan % 2 || (forma === "vertical" && ganan > 3)) expect(Math.abs(van[0]?.position.x ?? NaN), `${caso}, al medio`).toBeLessThan(1);
      expect(Math.min(...otros.map((_, k) => (llegan[0] ?? 0) - (llegan[k + 1] ?? 0))), `${caso}, el último`).toBeGreaterThan(0);
    }
  });

  it("al cerrar en vertical queda entero arriba del rótulo del sitio, y lo que levanta termina antes del nombre", () => {
    const m = MEDIDAS_DEL_VIDEO.vertical, s = sorteo(1), { c, textos, limpiar } = pincelDePrueba();
    let pies = 0, derecha = 0;
    const escena = escenaDeQuienGano(s, platoDePrueba(m, (e, k) => {
      const [f] = figuras(e, k, m);
      if (!f) return;
      const quien = e.children.find((g) => g.name === GANO) as Object3D, costado = new Vector3().setFromMatrixColumn(k.matrixWorld, 0);
      // Con los brazos abiertos y el premio en alto ocupa 66 de ancho.
      const en = (x: number, y: number): Vector3 => new Vector3(0, y, 0).applyMatrix4(quien.matrixWorld).addScaledVector(costado, x).project(k);
      pies = ((1 - en(0, 0).y) / 2) * m.alto;
      derecha = ((en(33, 47).x + 1) / 2) * m.ancho;
    }), carasDe(s.participantes), ["polera"], LIENZO, LIENZO);
    for (let i = Math.ceil((QR_EN + 0.7) * 30); i < DURA.gana * 30; i++) {
      limpiar();
      void escena.dibujar(c, i / 30);
      const sitio = textos.filter((x) => x.texto === "tinkazo.app"), nombre = textos.filter((x) => x.texto === "Nora");
      expect([sitio.length > 0, nombre.length > 0], `cuadro ${i}`).toEqual([true, true]);
      expect(pies, `cuadro ${i}`).toBeLessThanOrEqual(Math.min(...sitio.map((x) => x.y0)) + 4);
      expect(derecha, `cuadro ${i}`).toBeLessThanOrEqual(Math.min(...nombre.map((x) => x.x0)) + 4);
    }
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

describe("el cartel de Stellar en el micro", () => {
  it("su logo se ve entero o no se ve: ningún plano lo corta", async () => {
    vi.stubGlobal("Image", class { decode = async (): Promise<void> => undefined; });
    for (const forma of FORMAS) for (const gente of [2, 5, 12, 40]) {
      const m = MEDIDAS_DEL_VIDEO[forma], s = { ...sorteo(1), participantes: Array.from({ length: gente }, (_, i) => `Persona ${i}`) }, { c, imagenes, limpiar } = pincelDePrueba();
      const escena = await escenaDelMicro(s, m, carasDe(s.participantes), nombresCortos(s.participantes), ["polera"]);
      let cerca = 0;
      for (let i = 0; i < DURA.juego * 30; i++) {
        limpiar();
        void escena.dibujar(c, i / 30);
        // Al entrar y al pasar de un micro al otro cruza el borde andando: eso no es un corte.
        const { mira } = planoDelMicro(i / 30, gente > 5 ? 2 : 1);
        if (i / 30 < 0.75 || (mira === "todo" && gente > 5 && i / 30 < 2.1)) continue;
        for (const x of imagenes.filter((q) => q.de.width === HOJA.ancho * 5 * FINO && q.de.height === (ALTO_MICRO + ARRIBA) * 5 * FINO)) {
          const e = (x.x1 - x.x0) / HOJA.ancho, cero = x.x0 - HOJA.x * e, k = { x0: cero + CARTEL.x * e, x1: cero + (CARTEL.x + CARTEL.ancho) * e, y0: x.y1 - (ALTO_MICRO - CARTEL.y) * e, y1: x.y1 - (ALTO_MICRO - CARTEL.y - CARTEL.alto) * e };
          const adentro = k.x0 >= 0 && k.x1 <= m.ancho && k.y0 >= 0 && k.y1 <= m.alto, afuera = k.x1 <= 0 || k.x0 >= m.ancho || k.y1 <= 0 || k.y0 >= m.alto;
          expect(adentro || afuera, `${forma}, ${gente} personas, cuadro ${i}, ${mira}: ${Math.round(k.x0)} a ${Math.round(k.x1)}, ${Math.round(k.y0)} a ${Math.round(k.y1)}`).toBe(true);
          if (mira === "gente" && adentro) cerca++;
        }
      }
      expect(cerca, `${forma}, ${gente}`).toBeGreaterThan(20);
    }
  });
});

describe("las caras de la gente", () => {
  it("en el cuadro de cada golpe la cara ya está en su lugar, y con todas ya llegó más de una carta", () => {
    for (const forma of FORMAS) {
      const m = MEDIDAS_DEL_VIDEO[forma], s = sorteo(1), { c, textos, limpiar } = pincelDePrueba();
      let lados: number[] = [], cartas: number[] = [];
      const escena = escenaDeLaGente(s, platoDePrueba(m, (e) => {
        // Una cara sola lleva sus rayas bien atrás. Lo demás que se ve son las cartas.
        const seVen = e.children.filter((g) => (g as Group).isGroup && g.visible), sola = (g: Object3D): boolean => g.children[0]?.position.z === -90;
        lados = seVen.filter(sola).map((g) => g.children[1]?.position.x ?? NaN);
        cartas = seVen.filter((g) => !sola(g)).map((g) => g.position.z);
      }), carasDe(s.participantes), nombresCortos(s.participantes));
      const sitio = (en: number): number => { limpiar(); void escena.dibujar(c, en); expect(lados, forma).toHaveLength(1); return lados[0] ?? NaN; };
      for (const en of CARAS_EN) {
        const pega = sitio(en);
        for (const x of textos) expect([x.x0 >= -40, x.x1 <= m.ancho + 40], `${forma}: ${x.texto}`).toEqual([true, true]);
        expect(textos.length, forma).toBeGreaterThan(0);
        expect(pega, `${forma} a los ${en}`).toBeCloseTo(sitio(en + 0.2), 6);
      }
      limpiar();
      void escena.dibujar(c, TODOS_EN);
      expect(cartas.length, forma).toBeGreaterThanOrEqual(2);
      expect(Math.min(...cartas), forma).toBeCloseTo(0, 6);
      enSuLugar(textos, m, forma);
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

  it("con varios premios, estar en la muestra no dice que ganó: van tres, o los que tocan por azar si son más", () => {
    const ganan = Array.from({ length: 8 }, (_, i) => i * 7), sesenta = todas.slice(0, 60);
    for (let semilla = 0; semilla < 40; semilla++) {
      const van = muestraDe(sesenta, ganan, ENTRAN.vertical, semilla * 7919).filter((i) => ganan.includes(i));
      expect(van.length).toBe(3);
    }
    // Todos los que ganaron salen alguna vez: los elige la ronda.
    expect(new Set(Array.from({ length: 40 }, (_, k) => muestraDe(sesenta, ganan, ENTRAN.vertical, k * 7919).filter((i) => ganan.includes(i))).flat()).size).toBe(8);
  });

  it("si casi todos ganaron, la muestra se completa con ellos", () => {
    // La mitad ganó: la mitad de la muestra, que es lo que toca.
    const ganan = todas.filter((i) => i % 2), van = muestraDe(todas, ganan, ENTRAN.vertical, 91);
    expect(van).toHaveLength(ENTRAN.vertical);
    expect(van.filter((i) => ganan.includes(i))).toHaveLength(ENTRAN.vertical / 2);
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

describe("la foto de llegada", () => {
  it("la imagen se ve desde el primer cuadro: el obturador nunca tapa más de un tercio de lo alto", () => {
    for (const forma of FORMAS) {
      const m = MEDIDAS_DEL_VIDEO[forma], { c } = pincelDePrueba(), escena = escenaDeLaFoto(m);
      let tapa = 0;
      c.fillRect = (_x, _y, _w, h) => void (c.fillStyle === "#0a0616" && (tapa += h));
      for (let i = 0; i < DURA.foto * 30; i++) {
        tapa = 0;
        void escena.dibujar(c, i / 30);
        expect(tapa, `${forma}, cuadro ${i}`).toBeGreaterThan(0);
        expect(tapa, `${forma}, cuadro ${i}`).toBeLessThan(m.alto / 3);
      }
    }
  });

  it("una escena de noche se aclara y una clara no: la lavaría", () => {
    /** Con cuánta fuerza se le suma luz a una imagen así de clara, de 0 a 255. */
    const luz = (clara: number): number => {
      let suma = 0;
      vi.stubGlobal("document", { createElement: () => {
        const { c } = pincelDePrueba();
        c.getImageData = ((_x: number, _y: number, w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4).fill(clara) })) as unknown as typeof c.getImageData;
        c.drawImage = () => void (c.globalCompositeOperation === "screen" && (suma += c.globalAlpha));
        return { width: 0, height: 0, getContext: () => c };
      } });
      void escenaDeLaFoto(MEDIDAS_DEL_VIDEO.vertical).dibujar(pincelDePrueba().c, 0);
      conLienzosDePrueba();
      return suma;
    };
    expect(luz(40)).toBeGreaterThan(luz(90));
    expect(luz(90)).toBeCloseTo(0.55, 5);
    expect(luz(160)).toBe(0);
  });
});

describe("los nombres en el juego", () => {
  const m = MEDIDAS_DEL_VIDEO.vertical, s = sorteo(1, LARGO), cortos = nombresCortos(s.participantes), T = { gira: 0, sube: 10, cuadro: 1, lente: 40 };
  const peloton = (i: number): FiguraDelJuego[] => s.participantes.map((_, persona) => ({ persona, x: 360 + Math.sin(i / 9 + persona) * 190, y: 330 + persona * 52, alto: 90 + persona * 12 }));

  it("miden todos lo mismo y ninguno pisa a otro en ningún cuadro", async () => {
    let i = 0;
    const lienzo = { width: 720, height: 1280 } as HTMLCanvasElement, horas: number[] = [], planos: Plano[] = [{ dura: 1, desde: 4, velocidad: 1, de: T, a: T, nombres: true }, { dura: 1, desde: 6, velocidad: 0.5, de: T, a: T, nombres: false }];
    const fuente: FuenteDelJuego = { juego: { decisivo: 5, corona: 8 }, adelantar: async () => undefined, soltar() {}, cuadro: (hora) => (horas.push(hora), { lienzo, figuras: peloton(i) }) };
    const escena = escenaDelJuego(m, fuente, planos, carasDe(s.participantes), cortos), { c, textos, carteles, limpiar } = pincelDePrueba();
    for (; i < 60; i++) {
      limpiar();
      await escena.dibujar(c, i / 30);
      if (i >= 30) expect(textos, `cuadro ${i}`).toEqual([]);
      else expect(textos.length, `cuadro ${i}`).toBeGreaterThan(3);
      expect(new Set(textos.map((x) => Math.round(x.y1 - x.y0))).size).toBeLessThanOrEqual(1);
      carteles.forEach((a, k) => carteles.slice(k + 1).forEach((b) => expect(sePisan(a, b), `cuadro ${i}`).toBe(false)));
    }
    expect(horas[0]).toBeCloseTo(4, 6);
    expect(horas[30]).toBeCloseTo(6, 6);
    expect(horas.at(-1)).toBeCloseTo(6 + (29 / 30) * 0.5, 6);
  });

  it("la cara de quien quedó pegado al lente no se dibuja: taparía la pantalla entera", async () => {
    const cara = (persona: number, lado: number): FiguraDelJuego => ({ persona, x: 300, y: 500, alto: 80, mira: 0.9, m: { a: lado, b: lado * 0.1, c: -lado * 0.1, d: lado, tx: 300, ty: 540 } });
    const fuente: FuenteDelJuego = { juego: { decisivo: 5, corona: 8 }, adelantar: async () => undefined, soltar() {}, cuadro: () => ({ lienzo: LIENZO, figuras: [cara(0, 90), cara(1, 4000), cara(2, 230)] }) };
    const { c, imagenes } = pincelDePrueba();
    await escenaDelJuego(m, fuente, [{ dura: 1, desde: 4, velocidad: 1, de: T, a: T, nombres: false }], carasDe(s.participantes), cortos).dibujar(c, 0.5);
    const caras = imagenes.filter((x) => x.de !== LIENZO).map((x) => Math.round(x.x1 - x.x0));
    expect(caras.filter((x) => x < 300)).toHaveLength(2);
    expect(Math.max(...caras.filter((x) => x !== m.ancho))).toBeLessThan(300);
  });

  it("en cada corte el juego se adelanta cediendo el turno, antes de pedir su primer cuadro", async () => {
    const pasos: string[] = [], plano = (desde: number): Plano => ({ dura: 1, desde, velocidad: 1, de: T, a: T, nombres: false });
    const fuente: FuenteDelJuego = {
      juego: { decisivo: 5, corona: 20 }, soltar() {}, cuadro: (hora) => (pasos.push(`cuadro ${hora}`), { lienzo: LIENZO, figuras: [] }),
      adelantar: async (hora) => { await new Promise((r) => setTimeout(r, 0)); pasos.push(`adelanta ${hora}`); },
    };
    const escena = escenaDelJuego(m, fuente, [plano(4), plano(9)], [], []), { c } = pincelDePrueba();
    for (const t of [0, 0.5, 1, 1.5]) await escena.dibujar(c, t);
    expect(pasos).toEqual(["cuadro 4", "cuadro 4.5", "adelanta 9", "cuadro 9", "cuadro 9.5"]);
  });
});
