import { CanvasTexture, Vector3, type Mesh, type Object3D, type PerspectiveCamera, type Scene } from "three";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { carasDe } from "./caras";
import { CAE_PARADO, caeEn, DURA, LISTA_EN, QR_EN, TOMAS_DEL_PODIO } from "./compas";
import { escenaDeQuienGano, GANO } from "./escena-gana";
import { plantar, type MarcaDelVideo } from "./pancarta";
import { conLienzosDePrueba, pincelDePrueba } from "./pincel-de-prueba";
import type { LugarDeLaGente, Plato } from "./plato";
import { MEDIDAS_DEL_VIDEO, type Escena, type Forma, type SorteoDelVideo } from "./tipos";

/** Los lugares del público de la última escena que se armó. */
let lugares: readonly LugarDeLaGente[] = [];
vi.mock("./plato", async (orig) => {
  const de = await orig<typeof import("./plato")>();
  return { ...de, armarGente: (...a: Parameters<typeof de.armarGente>) => ((lugares = a[2]), de.armarGente(...a)) };
});
beforeAll(conLienzosDePrueba);
afterAll(() => vi.unstubAllGlobals());

const FORMAS: readonly Forma[] = ["vertical", "horizontal"], LIENZO = { width: 372, height: 372 } as HTMLCanvasElement;
interface Cuadro { readonly escena: Scene; readonly camara: PerspectiveCamera; readonly aSalvo: readonly (readonly [number, number])[] | null }
const dibujoDe = (p: number) => ({ lienzo: { width: 1024, height: Math.round(1024 / (p >= 1.9 ? 2.9 : 1.35)) } as HTMLCanvasElement, placa: { x: 0.1, y: 0.1, w: 0.8, h: 0.8 }, marco: [0.5, 0.02] as const, p });
function armar(forma: Forma, ganan: number, p: number | null, premio: (i: number) => string = () => "Mochila", idioma: "es" | "en" = "es", otra: MarcaDelVideo | null = null): { escena: Escena; cuadro: () => Cuadro; plantada: boolean; sueltos: () => number } {
  const m = MEDIDAS_DEL_VIDEO[forma], participantes = Array.from({ length: Math.max(12, ganan) }, (_, i) => `Persona ${i}`);
  let ultimo: Cuadro | null = null, plantada = false;
  const guardados: { dispose(): void }[] = [];
  const plato: Plato = { medida: m, aliviar() {}, aparte: () => plato, pintar(_, escena, camara, _brillo, aSalvo) {
    camara.aspect = m.ancho / m.alto;
    camara.updateProjectionMatrix();
    ultimo = { escena, camara, aSalvo: aSalvo ?? null };
  }, guardar: (x) => (guardados.push(x), x), soltar() {}, textura: (w, h) => new CanvasTexture({ width: w, height: h } as HTMLCanvasElement) };
  const marca: MarcaDelVideo | null = p === null ? otra : { tela: dibujoDe(p).lienzo, plantar: (cual, o) => {
    const hay = plantar(cual, dibujoDe(p), o);
    plantada = hay !== null;
    return hay;
  } };
  const s: SorteoDelVideo = { idioma, participantes, ganaron: Array.from({ length: ganan }, (_, persona) => ({ persona, premio: premio(persona) })), juego: "race", ronda: { round: 7, signature: "", randomness: "00c0ffee" }, oficial: false, evento: "", enlace: "https://example.org/c/1" };
  const escena = escenaDeQuienGano(s, plato, carasDe(participantes), s.ganaron.map(() => "mochila" as const), LIENZO, LIENZO, marca);
  return { escena, cuadro: () => ultimo as unknown as Cuadro, plantada, sueltos: () => guardados.length };
}
/** Dónde entra la pancarta sin sacarle nada a nadie. Con 4 o 6 en un video parado, o de 2 a 4 en uno acostado, el podio ya va a todo el alto. */
const ENTRA: Readonly<Record<Forma, readonly number[]>> = { vertical: [1, 2, 3, 8], horizontal: [1, 6, 8] };
const CASOS = FORMAS.flatMap((forma) => ENTRA[forma].flatMap((ganan) => [3, 1].map((p) => ({ forma, ganan, p }))));
const NO_ENTRA = FORMAS.flatMap((forma) => [2, 3, 4, 6, 8].filter((n) => !ENTRA[forma].includes(n)).map((ganan) => ({ forma, ganan })));
/** Lo que mide en el video quien ganó y se ve más grande, en ese momento. */
function mideQuienGano(de: ReturnType<typeof armar>, c: ReturnType<typeof pincelDePrueba>["c"], t: number, alto: number): number {
  void de.escena.dibujar(c, t);
  const { escena, camara } = de.cuadro(), v = new Vector3();
  let mide = 0;
  escena.updateMatrixWorld(true);
  escena.traverse((o) => void (o.name === GANO && (mide = Math.max(mide, ((v.set(0, 56, 0).applyMatrix4(o.matrixWorld).project(camara).y - v.set(0, 0, 0).applyMatrix4(o.matrixWorld).project(camara).y) / 2) * alto))));
  return mide;
}

describe("la marca atrás de quien ganó, en el video", () => {
  it.each(CASOS)("$forma, ganan $ganan, logo de $p: entra entera, sin tocar a nadie ni lo que va escrito, y se lee", ({ forma, ganan, p }) => {
    const m = MEDIDAS_DEL_VIDEO[forma], { c, textos, limpiar } = pincelDePrueba(), { escena, cuadro, plantada } = armar(forma, ganan, p), sin = armar(forma, ganan, null);
    expect(plantada).toBe(true);
    for (let t = 0.9; t < (ganan > 1 ? LISTA_EN : QR_EN - 0.01); t += 0.1) {
      limpiar();
      void escena.dibujar(c, t);
      const { aSalvo } = cuadro(), dice = `a los ${t.toFixed(1)}: ${JSON.stringify(aSalvo?.map((q) => q.map(Math.round)))}`;
      expect(aSalvo, dice).not.toBeNull();
      const xs = aSalvo!.map(([x]) => x), ys = aSalvo!.map(([, y]) => y), caja = { x0: Math.min(...xs), x1: Math.max(...xs), y0: Math.min(...ys), y1: Math.max(...ys) };
      expect(caja.x0, dice).toBeGreaterThan(0);
      expect(caja.x1, dice).toBeLessThan(m.ancho);
      expect(caja.y0, dice).toBeGreaterThan(m.arriba - 20);
      // Se lee: con su nombre al lado, más de un cuarto del ancho parado y casi un sexto acostado.
      if (p === 3) expect((caja.x1 - caja.x0) / m.ancho, dice).toBeGreaterThan(forma === "vertical" ? 0.24 : 0.15);
      for (const x of textos) if (x.texto.trim()) expect(x.x0 < caja.x1 && caja.x0 < x.x1 && x.y0 < caja.y1 && caja.y0 < x.y1, `${dice} y ${x.texto} en ${[x.x0, x.y0, x.x1, x.y1].map(Math.round)}`).toBe(false);
      // Y la persona sigue siendo lo primero: se ve igual de grande que sin marca.
      expect(mideQuienGano(armarUna(forma, ganan, p), c, t, m.alto) / mideQuienGano(sin, c, t, m.alto), dice).toBeGreaterThan(0.985);
    }
  });

  it.each(NO_ENTRA)("$forma, ganan $ganan: si no entra sin achicar a nadie, la cámara es la misma. Acostado la marca va al lado del título", ({ forma, ganan }) => {
    const m = MEDIDAS_DEL_VIDEO[forma], { c, textos, imagenes, limpiar } = pincelDePrueba(), sin = armar(forma, ganan, null);
    for (const p of [3, 1, 0.75]) {
      const con = armar(forma, ganan, p);
      expect(con.plantada).toBe(false);
      for (const t of [0.3, 1.3, 1.9, 2.6]) {
        void sin.escena.dibujar(c, t);
        const suya = [...sin.cuadro().camara.matrixWorld.elements];
        limpiar();
        void con.escena.dibujar(c, t);
        expect([...con.cuadro().camara.matrixWorld.elements]).toEqual(suya);
        const [tela, otra] = imagenes.filter((x) => x.de.width === 1024), dice = `logo de ${p} a los ${t}`;
        expect(otra, dice).toBeUndefined();
        // Primero cae la gente.
        if (forma === "vertical" || t < 0.5) {
          if (t < LISTA_EN) expect(tela, dice).toBeUndefined();
          continue;
        }
        expect(tela!.x1, dice).toBeLessThan(m.ancho - 8);
        expect(tela!.y0, dice).toBeGreaterThan(m.arriba - 14);
        // Arriba de los premios.
        if (t < LISTA_EN) expect(tela!.y1, dice).toBeLessThan(142);
        if (p === 3) expect((tela!.x1 - tela!.x0) / m.ancho, dice).toBeGreaterThan(0.12);
        for (const x of textos) if (x.texto.trim()) expect(x.x0 < tela!.x1 && tela!.x0 < x.x1 && x.y0 < tela!.y1 && tela!.y0 < x.y1, `${dice} y ${x.texto}`).toBe(false);
      }
    }
  });

  it("al cerrar con una sola persona la tela va sola, bastante más grande, arriba de su gorro y sin tocar su premio ni nada escrito", () => {
    for (const forma of FORMAS) for (const p of [3, 1, 0.75]) {
      const m = MEDIDAS_DEL_VIDEO[forma], { escena, cuadro } = armar(forma, 1, p), { c, textos, imagenes, limpiar } = pincelDePrueba(), v = new Vector3();
      // Un letrero que recién pega viene de más grande.
      for (let t = QR_EN + 0.36; t < DURA.gana; t += 0.04) {
        limpiar();
        void escena.dibujar(c, t);
        const telas = imagenes.filter((x) => x.de.width === 1024), dice = `${forma}, logo de ${p}, a los ${t.toFixed(2)}`, [q] = telas;
        expect(telas, dice).toHaveLength(1);
        expect(cuadro().aSalvo, dice).toBeNull();
        expect([q!.x0 > 8, q!.x1 < m.ancho - 8, q!.y0 >= m.arriba - 8], dice).toEqual([true, true, true]);
        if (p === 3) expect((q!.x1 - q!.x0) / m.ancho, dice).toBeGreaterThan(forma === "vertical" ? 0.24 : 0.2);
        for (const x of textos) if (x.texto.trim()) expect(x.x0 < q!.x1 && q!.x0 < x.x1 && x.y0 < q!.y1 && q!.y0 < x.y1, `${dice} y ${x.texto}`).toBe(false);
        const { escena: e, camara } = cuadro();
        e.updateMatrixWorld(true);
        e.traverse((o) => {
          if (o.name !== GANO) return;
          // La punta de su gorro, y su premio.
          for (const [x, y] of [[-12, 66], [0, 67], [12, 66], [15, 82], [15, 60], [42, 82]] as const) {
            v.set(x, y, 0).applyMatrix4(o.matrixWorld).project(camara);
            const X = ((v.x + 1) / 2) * m.ancho, Y = ((1 - v.y) / 2) * m.alto;
            expect(X > q!.x0 && X < q!.x1 && Y > q!.y0 && Y < q!.y1, `${dice}, ${x} ${y}`).toBe(false);
          }
        });
      }
    }
  });

  it("con varios sale de atrás del podio: nunca pasa por la franja del título", () => {
    for (const forma of FORMAS) for (const ganan of ENTRA[forma].filter((n) => n > 1)) for (const p of [3, 1]) {
      const m = MEDIDAS_DEL_VIDEO[forma], { escena, cuadro } = armar(forma, ganan, p), { c } = pincelDePrueba(), v = new Vector3();
      let vistas = 0;
      for (let t = 0; t < LISTA_EN; t += 0.03) {
        void escena.dibujar(c, t);
        const { escena: e, camara } = cuadro();
        e.updateMatrixWorld(true);
        e.traverse((o) => {
          const { geometry, material } = o as Mesh, map = (material as { map?: { image?: { width: number } } } | undefined)?.map;
          if (!geometry || map?.image?.width !== 1024 || !o.parent!.visible) return;
          vistas++;
          const q = geometry.getAttribute("position");
          for (let i = 0; i < q.count; i += 6) expect(((1 - v.set(q.getX(i), q.getY(i), q.getZ(i)).project(camara).y) / 2) * m.alto, `${forma} ${ganan} a los ${t.toFixed(2)}`).toBeGreaterThan(m.arriba + 124);
        });
      }
      expect(vistas).toBeGreaterThan(3);
    }
  });

  it("no le tapa la cara a nadie del público, y no falta nadie: quien quedaba atrás se para a un costado", () => {
    let seCorren = 0;
    for (const forma of FORMAS) for (const ganan of ENTRA[forma]) for (const p of [3, 1]) {
      const sin = (armar(forma, ganan, null), lugares), { escena, cuadro } = armar(forma, ganan, p), van = lugares, { c } = pincelDePrueba(), v = new Vector3(), m = MEDIDAS_DEL_VIDEO[forma], dice = `${forma}, ganan ${ganan}, logo de ${p}`;
      const porFila = (l: readonly LugarDeLaGente[]): number[] => [0, 20, 40].map((y) => l.filter((q) => q.y === y).length);
      expect(porFila(van), dice).toEqual(porFila(sin));
      expect(new Set(van.map((l) => `${l.x} ${l.z}`)).size, dice).toBe(van.length);
      if (JSON.stringify(van) !== JSON.stringify(sin)) seCorren++;
      for (const t of [1.4, 1.95, 2.1, 2.9, QR_EN + 0.4, 4.9]) {
        void escena.dibujar(c, t);
        const { camara, aSalvo } = cuadro();
        if (!aSalvo) continue;
        const [xs, ys] = [aSalvo.map((q) => q[0]), aSalvo.map((q) => q[1])];
        for (const l of van) {
          v.set(l.x, l.y + 43 * l.talla, l.z).project(camara);
          const x = ((v.x + 1) / 2) * m.ancho, y = ((1 - v.y) / 2) * m.alto;
          expect(x > Math.min(...xs) && x < Math.max(...xs) && y > Math.min(...ys) && y < Math.max(...ys), `${dice}, a los ${t}, en ${l.x} ${l.y}`).toBe(false);
        }
      }
    }
    expect(seCorren).toBeGreaterThan(0);
  });

  it("cuelga de sus sogas: nada baja más que la tela, y ninguna le cruza la cara a nadie del público, en ninguna toma", () => {
    for (const forma of FORMAS) for (const ganan of ENTRA[forma]) for (const p of [3, 1]) {
      const { escena, cuadro } = armar(forma, ganan, p), van = lugares, { c } = pincelDePrueba(), v = new Vector3(), m = MEDIDAS_DEL_VIDEO[forma];
      for (const t of ganan > 1 ? [1.6, 1.95, 2.1, 2.5, 2.9] : [1.1, 1.5, 1.95, 2.1, 2.5, 2.9]) {
        void escena.dibujar(c, t);
        const { camara, aSalvo, escena: e } = cuadro(), enX = (x: number, y: number, z: number): readonly [number, number] => (v.set(x, y, z).project(camara), [((v.x + 1) / 2) * m.ancho, ((1 - v.y) / 2) * m.alto]);
        // Con la lista de cartas adelante ya no está.
        if (!aSalvo) continue;
        let tela: { x0: number; x1: number; z: number; abajo: number; arriba: number; pie: number } | null = null;
        e.traverse((o) => {
          const { geometry, material } = o as Mesh;
          if (!geometry || (material as { map?: { image?: { width: number } } } | undefined)?.map?.image?.width !== 1024) return;
          const q = geometry.getAttribute("position"), n = Array.from({ length: q.count }, (_, i) => i), xs = n.map((i) => q.getX(i)), ys = n.map((i) => q.getY(i));
          const sogas = (o.parent!.children[0] as Mesh), s = sogas.geometry.getAttribute("position");
          tela = { x0: Math.min(...xs), x1: Math.max(...xs), z: q.getZ(0), abajo: Math.min(...ys), arriba: Math.max(...ys), pie: sogas.position.y + Math.min(...Array.from({ length: s.count }, (_, i) => s.getY(i))) };
        });
        const { x0, x1, z, abajo, arriba, pie } = tela!;
        expect(pie, `${forma}, ganan ${ganan}, logo de ${p}, a los ${t}`).toBeGreaterThan(abajo - 6);
        for (const x of [x0 - 3, x1 + 3]) {
          const [px0, py0] = enX(x, abajo, z), [px1, py1] = enX(x, arriba + 60, z);
          for (const l of van) {
            const [a, y] = enX(l.x - 9 * l.talla, l.y + 43 * l.talla, l.z), [b] = enX(l.x + 9 * l.talla, l.y + 43 * l.talla, l.z), palo = px0 + ((px1 - px0) * (y - py0)) / (py1 - py0);
            expect(y < py0 && y > py1 && palo > Math.min(a, b) && palo < Math.max(a, b), `${forma}, ganan ${ganan}, logo de ${p}, a los ${t}, en ${l.x} ${l.y}`).toBe(false);
          }
        }
      }
    }
  });

  it("quien queda detrás se corre lo justo: se ve casi a la misma gente que sin la marca, y ningún costado queda vacío", () => {
    for (const forma of FORMAS) for (const ganan of ENTRA[forma]) for (const p of [3, 1]) {
      const m = MEDIDAS_DEL_VIDEO[forma], v = new Vector3(), { c } = pincelDePrueba(), [sin, con] = [null, p].map((logo) => {
        const { escena, cuadro } = armar(forma, ganan, logo), van = [...lugares].sort((a, b) => b.z - a.z || Math.abs(a.x) - Math.abs(b.x)).slice(0, 12 - ganan);
        return [1.2, 1.9, 2.1, 2.9, 4, 4.9].map((t) => {
          void escena.dibujar(c, t);
          const { camara, aSalvo } = cuadro(), xs = aSalvo?.map((q) => q[0]) ?? [], ys = aSalvo?.map((q) => q[1]) ?? [], ven = van.filter((l) => {
            v.set(l.x, l.y + 43 * l.talla, l.z).project(camara);
            const x = ((v.x + 1) / 2) * m.ancho, y = ((1 - v.y) / 2) * m.alto;
            return Math.abs(v.x) < 1 && Math.abs(v.y) < 1 && !(x > Math.min(...xs) && x < Math.max(...xs) && y > Math.min(...ys) && y < Math.max(...ys));
          });
          return [ven.length, ven.filter((l) => l.x < 0).length, ven.filter((l) => l.x > 0).length] as const;
        });
      });
      con!.forEach((ve, i) => ve.forEach((n, k) => expect(n, `${forma}, ganan ${ganan}, logo de ${p}, momento ${i}: ${con!.join(" | ")} contra ${sin!.join(" | ")}`).toBeGreaterThanOrEqual(sin![i]![k]! - 1)));
      expect(con!.every(([, izquierda, derecha], i) => (izquierda > 0 || !sin![i]![1]) && (derecha > 0 || !sin![i]![2]))).toBe(true);
    }
  });

  it("al cerrar con una sola persona, la tela sola no le queda encima de la cabeza a nadie del público", () => {
    for (const forma of FORMAS) for (const p of [3, 1, 0.75]) {
      const { escena, cuadro } = armar(forma, 1, p), van = lugares, { c, imagenes, limpiar } = pincelDePrueba(), v = new Vector3(), m = MEDIDAS_DEL_VIDEO[forma];
      for (const t of [QR_EN + 0.4, 4, 4.9]) {
        limpiar();
        void escena.dibujar(c, t);
        const [q] = imagenes.filter((x) => x.de.width === 1024), { camara } = cuadro();
        for (const l of van) for (const y of p === 3 ? [35, 45, 55, 66] : [35, 45, 55, 60]) {
          v.set(l.x, l.y + y * l.talla, l.z).project(camara);
          const X = ((v.x + 1) / 2) * m.ancho, Y = ((1 - v.y) / 2) * m.alto;
          expect(X > q!.x0 && X < q!.x1 && Y > q!.y0 && Y < q!.y1, `${forma}, logo de ${p}, a los ${t}, en ${l.x} ${l.y}`).toBe(false);
        }
      }
    }
  });

  it("al cerrar con varios la tela crece en el alto que las cartas no usan, y las cartas miden lo mismo que sin ella", () => {
    for (const forma of FORMAS) for (const ganan of [2, 3, 5, 6, 8]) {
      const [sin, con] = [null, 3].map((p) => {
        const { escena } = armar(forma, ganan, p), { c, carteles, imagenes, limpiar } = pincelDePrueba();
        escena.armar?.();
        limpiar();
        void escena.dibujar(c, DURA.gana - 0.03);
        return { mide: carteles.map((q) => [q.x1 - q.x0, q.y1 - q.y0].map(Math.round)), tela: imagenes.find((x) => x.de.width === 1024) };
      });
      expect(con!.mide, `${forma} ${ganan}`).toEqual(sin!.mide);
      if (forma === "horizontal" && ganan !== 8) expect(con!.tela!.y1 - con!.tela!.y0, `${ganan}`).toBeGreaterThan(100);
    }
  });

  it("en los dos idiomas y también con más ganadores que los que entran, la marca está hasta el último cuadro, sin tocar el título", () => {
    for (const idioma of ["es", "en"] as const) for (const forma of FORMAS) for (const ganan of [8, 9, 10, 120]) for (const p of [3, 2, 1]) {
      const { escena } = armar(forma, ganan, p, undefined, idioma), { c, textos, imagenes, limpiar } = pincelDePrueba(), m = MEDIDAS_DEL_VIDEO[forma], dice = `${idioma}, ${forma}, ganan ${ganan}, logo de ${p}`;
      escena.armar?.();
      for (const t of [QR_EN + 0.6, DURA.gana - 0.03]) {
        limpiar();
        void escena.dibujar(c, t);
        const telas = imagenes.filter((x) => x.de.width === 1024), [q] = telas;
        expect(telas, dice).toHaveLength(1);
        expect([q!.x0 > 8, q!.x1 < m.ancho - 8, q!.y1 - q!.y0 > 40], dice).toEqual([true, true, true]);
        for (const x of textos) if (x.texto.trim()) expect(x.x0 < q!.x1 && q!.x0 < x.x1 && x.y0 < q!.y1 && q!.y0 < x.y1, `${dice} y ${x.texto}`).toBe(false);
      }
    }
  });

  it("lo que se guarda del resplandor es la tela de ese mismo cuadro, también justo después de un corte", () => {
    for (const forma of FORMAS) for (const ganan of ENTRA[forma].slice(0, 2)) {
      const { escena, cuadro } = armar(forma, ganan, 3), { c } = pincelDePrueba();
      escena.armar?.();
      for (const corte of [2, QR_EN]) {
        void escena.dibujar(c, corte - 0.1);
        void escena.dibujar(c, corte);
        const recien = cuadro().aSalvo;
        void escena.dibujar(c, corte);
        expect(recien, `${forma} ${ganan} a los ${corte}`).toEqual(cuadro().aSalvo);
      }
    }
  });

  it("lo que ganó cada uno se sigue leyendo en su escalón, igual que sin ella", () => {
    for (const forma of FORMAS) for (const ganan of [2, 3, 4, 6, 8]) for (const p of [3, 1]) {
      const { c, textos, limpiar } = pincelDePrueba(), con = armar(forma, ganan, p), sin = armar(forma, ganan, null);
      for (const t of [0.95, 1.9, 2.4]) {
        const premios = [sin, con].map((x) => {
          limpiar();
          void x.escena.dibujar(c, t);
          return textos.filter((q) => q.texto === "Mochila").length;
        });
        expect(premios[1], `${forma} ${ganan} logo de ${p} a los ${t}`).toBe(premios[0]);
      }
    }
  });

  it("es una sola tela en un solo lugar: en un corte de cámara no cambia de tamaño, no se corre y no se va", () => {
    // Con ocho en uno parado, a la primera toma le sigue la lista.
    for (const forma of FORMAS) for (const ganan of ENTRA[forma].filter((n) => forma === "horizontal" || n < 8)) for (const p of [3, 1]) {
      const { escena, cuadro } = armar(forma, ganan, p), { c } = pincelDePrueba(), donde = (t: number): number[] | null => {
        void escena.dibujar(c, t);
        const puestas: number[][] = [];
        cuadro().escena.traverse((o) => {
          const { geometry, material } = o as Mesh, map = (material as { map?: { image?: { width: number } } } | undefined)?.map;
          if (!geometry || map?.image?.width !== 1024 || !o.parent!.visible) return;
          const q = geometry.getAttribute("position"), xs = Array.from({ length: q.count }, (_, i) => q.getX(i));
          puestas.push([Math.min(...xs), Math.max(...xs)].map((x) => Math.round(x * 100) / 100));
        });
        return puestas[0] ?? null;
      };
      const primera = donde(1.9), tomas = ganan > 1 ? TOMAS_DEL_PODIO.map((x) => x + 0.4) : [2.4, 2.9];
      expect(primera, `${forma} ${ganan} ${p}`).not.toBeNull();
      for (const t of tomas.filter((x) => x > 1.3)) expect(donde(t), `${forma} ${ganan} ${p} a los ${t}`).toEqual(primera);
    }
  });

  it("con las cartas de quienes ganaron adelante, la marca va limpia al lado del título, sin tocarlo ni salirse, hasta el último cuadro", () => {
    const larguisimo = (i: number): string => `Una mochila con cuadernos, lápices de colores y un termo para el camino, número ${i}`;
    let enLaLista = 0;
    for (const forma of FORMAS) for (const ganan of [2, 3, 6, 8]) for (const p of [3, 1]) for (const premio of [undefined, larguisimo]) {
      const m = MEDIDAS_DEL_VIDEO[forma], { escena, cuadro } = armar(forma, ganan, p, premio), { c, textos, imagenes, limpiar } = pincelDePrueba();
      escena.armar?.();
      for (const t of [LISTA_EN + 0.6, QR_EN - 0.1, QR_EN + 0.6, DURA.gana - 0.03]) {
        limpiar();
        void escena.dibujar(c, t);
        const dice = `${forma}, ganan ${ganan}, logo de ${p}, a los ${t}`, tela = imagenes.filter((x) => x.de.width === 1024), titulo = textos.find((x) => x.texto === "Ganaron")!;
        // Una sola vez: o en su pancarta, o al lado del título.
        if (t > QR_EN - 0.2 || forma === "horizontal" || ENTRA[forma].includes(ganan)) expect(tela.length + (cuadro().aSalvo ? 1 : 0), dice).toBeLessThanOrEqual(1);
        if (t >= QR_EN) expect(tela, dice).toHaveLength(1);
        if (!tela[0]) continue;
        if (t < QR_EN && premio) enLaLista++;
        const q = tela[0];
        expect([q.x0 >= 10, q.x1 <= m.ancho - 10, q.y0 >= m.arriba - 12, q.y1 - q.y0 > 30], dice).toEqual([true, true, true, true]);
        for (const x of [titulo, ...textos]) if (x.texto.trim()) expect(x.x0 < q.x1 && q.x0 < x.x1 && x.y0 < q.y1 && q.y0 < x.y1, `${dice} y ${x.texto}`).toBe(false);
      }
    }
    expect(enLaLista).toBeGreaterThan(0);
  });

  it("llega cuando ya cayó quien ganó el primer premio, y no antes", () => {
    for (const forma of FORMAS) for (const ganan of ENTRA[forma]) {
      const { escena, cuadro } = armar(forma, ganan, 3), { c } = pincelDePrueba(), abajo = (t: number): number => {
        void escena.dibujar(c, t);
        return Math.max(...(cuadro().aSalvo ?? [[0, ganan > 1 ? 9999 : -999]]).map(([, y]) => y));
      }, cae = caeEn(ganan - 1, ganan);
      // Un momento antes de que caiga, todavía está llegando: con una persona desde arriba y con varias desde atrás del podio. Con la lista de cartas ya encima, antes de que entre.
      const quieta = abajo(Math.min(cae + 0.8, ganan > 3 ? LISTA_EN - 0.02 : 9));
      expect(cuadro().aSalvo, `${forma} ${ganan}`).not.toBeNull();
      expect((quieta - abajo(cae - 0.12)) * (ganan > 1 ? -1 : 1), `${forma} ${ganan}`).toBeGreaterThan(6);
    }
  });

  it("en el golpe no se ve, y la cámara es la de siempre. Después de caer parado quien ganó ya está", () => {
    for (const forma of FORMAS) for (const ganan of ENTRA[forma]) {
      const con = armar(forma, ganan, 3), sin = armar(forma, ganan, null), { c } = pincelDePrueba();
      for (const t of [0, 0.1, 0.2]) {
        void con.escena.dibujar(c, t);
        void sin.escena.dibujar(c, t);
        expect(con.cuadro().aSalvo).toBeNull();
        expect(con.cuadro().camara.matrixWorld.elements).toEqual(sin.cuadro().camara.matrixWorld.elements);
      }
      void con.escena.dibujar(c, CAE_PARADO + 0.45);
      expect(con.cuadro().aSalvo).not.toBeNull();
    }
  });

  it("sin logo la escena es la de siempre: no se suma nada", () => {
    for (const ganan of [1, 3]) {
      const sin = armar("vertical", ganan, null), con = armar("vertical", ganan, 3), { c } = pincelDePrueba();
      void sin.escena.dibujar(c, 1);
      void con.escena.dibujar(c, 1);
      const cuantas = (x: ReturnType<typeof armar>): number => {
        let n = 0;
        x.cuadro().escena.traverse((o: Object3D) => void ((o as Mesh).isMesh && n++));
        return n;
      };
      expect(sin.cuadro().aSalvo).toBeNull();
      expect(cuantas(con) - cuantas(sin)).toBe(2);
      expect(con.sueltos() - sin.sueltos()).toBe(1);
    }
  });
});
const armadas = new Map<string, ReturnType<typeof armar>>();
/** La misma escena para medir varias veces. */
function armarUna(forma: Forma, ganan: number, p: number): ReturnType<typeof armar> {
  const cual = `${forma} ${ganan} ${p}`, hay = armadas.get(cual) ?? armar(forma, ganan, p);
  armadas.set(cual, hay);
  return hay;
}

describe("si algo de la marca falla, el video sigue", () => {
  /** La marca con un pedazo roto: el que se diga, desde esa vez. */
  const rota = (cual: "plantar" | "mover" | "con" | "tapa" | "puntas" | "tela", desde = 0): MarcaDelVideo => {
    let van = 0;
    const falla = (): void => {
      if (van++ >= desde) throw new Error("rota");
    }, d = dibujoDe(3), lienzo = cual === "tela" ? Object.assign(d.lienzo, { rota: true }) : d.lienzo;
    return { tela: lienzo, plantar: (p, o) => {
      if (cual === "plantar") falla();
      const hay = plantar(p, d, o);
      if (!hay || cual === "plantar" || cual === "tela") return hay;
      return { ...hay, [cual]: (...a: never[]) => (falla(), (hay[cual] as (...x: never[]) => unknown)(...a)) };
    } };
  };
  const cuadros = (forma: Forma, ganan: number, marca: MarcaDelVideo | null, c: ReturnType<typeof pincelDePrueba>["c"]): readonly (readonly number[])[] => {
    const de = armar(forma, ganan, null, undefined, "es", marca);
    return [0.3, 0.9, 1.6, QR_EN - 0.1, QR_EN + 0.5].map((t) => {
      void de.escena.dibujar(c, t);
      return [...de.cuadro().camara.matrixWorld.elements];
    });
  };

  it.each(["plantar", "mover", "con", "tapa", "puntas", "tela"] as const)("rota en %s: salen todos los cuadros, con la cámara de siempre", (cual) => {
    const avisa = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    for (const forma of FORMAS) for (const ganan of [1, 3]) for (const desde of [0, 2]) {
      const { c } = pincelDePrueba(), pinta = c.drawImage.bind(c);
      c.drawImage = ((de: { rota?: boolean }, ...a: number[]) => {
        if (de.rota) throw new Error("no se pudo pintar");
        return (pinta as (...x: unknown[]) => void)(de, ...a);
      }) as typeof c.drawImage;
      const suyos = cuadros(forma, ganan, rota(cual, desde), c);
      expect(suyos).toHaveLength(5);
      if (cual === "plantar" && desde === 0) expect(suyos, `${forma} ${ganan}`).toEqual(cuadros(forma, ganan, null, c));
    }
    avisa.mockRestore();
  });
});
