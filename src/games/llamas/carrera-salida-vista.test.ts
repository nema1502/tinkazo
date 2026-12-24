import { Container, Sprite, Texture, type Text } from "pixi.js";
import { describe, expect, it } from "vitest";
import { filaDe, lugarDelMedallon, ventanasDe, VUELA } from "./carrera-salida";
import { crearSalidas, type LugarSalidas } from "./carrera-salida-vista";

/** Lo que se dibuja de los tres tiempos: qué queda encima de qué y qué lugar ocupa. */

const CARAS = Array.from({ length: 12 }, () => new Texture());
const texto = (s: string): Text => Object.assign(new Sprite(Texture.EMPTY), { text: s, style: {} }) as unknown as Text;
const CELULAR: LugarSalidas = { w: 390, h: 844, u: 1, retrato: true, arriba: 210, piso: 726, fila: { x0: 20, x1: 370, y: 160, alto: 50 } };

function armar(echadas: { t: number; quien: number }[], lugar = CELULAR) {
  const hud = new Container(), v = ventanasDe(echadas), fila = filaDe([], v);
  const s = crearSalidas(hud, v, fila, { texto, cara: (q) => CARAS[q] as Texture, nombre: (q) => `Persona ${q}`, letraMinima: () => 16 });
  s.medir(lugar);
  const [capaFila, medallon, vuelan] = (hud.children[0] as Container).children as [Container, Container, Container];
  return { s, v, capaFila, medallon, vuelan, donde: (q: number): Container | null | undefined => [...capaFila.children, ...vuelan.children].find((c) => (c as Sprite).texture === CARAS[q])?.parent };
}

describe("lo que se ve cuando alguien se queda", () => {
  it("la cara que vuela a la fila va por encima del medallón, y al llegar queda en la fila", () => {
    const { s, v, capaFila, medallon, vuelan, donde } = armar([{ t: 10, quien: 3 }, { t: 11.2, quien: 5 }, { t: 12.4, quien: 7 }]);
    const [a, b] = v as [(typeof v)[0], (typeof v)[0]];
    // La siguiente ya entró, y la cara de la primera todavía va en el aire.
    const t = b.desde + 0.05;
    expect(t).toBeLessThan(a.hasta + VUELA);
    s.cuadro(t, () => null, 1);
    expect(medallon.visible && vuelan.visible).toBe(true);
    expect(donde(3)).toBe(vuelan);
    expect(vuelan.parent?.children.indexOf(vuelan)).toBeGreaterThan(vuelan.parent?.children.indexOf(medallon) as number);
    s.cuadro(a.hasta + VUELA + 0.05, () => null, 1);
    expect(donde(3)).toBe(capaFila);
    // Al terminar están todas en la fila, cada una encima de la anterior.
    s.cuadro(20, () => null, 1);
    expect(vuelan.children).toHaveLength(0);
    expect([3, 5, 7].map((q) => capaFila.children.find((c) => (c as Sprite).texture === CARAS[q])?.zIndex)).toEqual([2, 5, 8]);
  });

  it("el medallón termina de irse antes de que entre el siguiente", () => {
    const { s, v, medallon } = armar([{ t: 10, quien: 3 }, { t: 11.2, quien: 5 }]);
    s.cuadro((v[1]?.desde as number) - 0.001, () => null, 1);
    expect(medallon.visible).toBe(false);
  });

  it("en un celular parado queda debajo de la fila y en la mitad de arriba", () => {
    for (const [w, h] of [[390, 844], [390, 664], [360, 640], [320, 568]] as const) {
      const arriba = 0.25 * h, { s } = armar([{ t: 10, quien: 3 }], { ...CELULAR, w, h, arriba, piso: h - 118, fila: { x0: 20, x1: w - 20, y: arriba - 40, alto: 40 } });
      s.cuadro(10.6, () => null, 1);
      const c = s.cajas().find((x) => x.clave === "medallon");
      expect(c?.y0, `${w}x${h}`).toBeGreaterThanOrEqual(arriba);
      expect(c?.y1, `${w}x${h}`).toBeLessThanOrEqual(0.48 * h);
    }
  });

  /** Las piezas del medallón: el cuerpo es el contenedor con la cara, y la flecha, la última antes del globito. */
  const piezas = (medallon: Container) => {
    const cuerpo = medallon.children.find((c) => c.children.length === 3) as Container, [, cara, sello] = cuerpo.children as [Container, Sprite, Container];
    return { cara, sello, flecha: medallon.children.at(-2) as Container };
  };

  it("que ya no corre se ve sin leer: la cara se apaga y le cae el sello, y en la fila cada una lleva su cruz", () => {
    const { s, v, capaFila, medallon } = armar([{ t: 10, quien: 3 }, { t: 13, quien: 5 }]), { cara, sello } = piezas(medallon);
    s.cuadro(9.9, () => null, 1);
    expect([cara.alpha, sello.visible]).toEqual([1, false]);
    s.cuadro(10.7, () => null, 1);
    expect(cara.alpha).toBeCloseTo(0.5);
    expect(sello.visible).toBe(true);
    // La siguiente entra otra vez a todo color y sin sello.
    s.cuadro((v[1]?.desde as number) + 0.3, () => null, 1);
    expect([cara.alpha, sello.visible]).toEqual([1, false]);
    s.cuadro(20, () => null, 1);
    for (const q of [3, 5]) {
      const suya = capaFila.children.find((c) => (c as Sprite).texture === CARAS[q]) as Sprite, cruz = capaFila.children.find((c) => c.zIndex === suya.zIndex + 1);
      expect(suya.alpha).toBeCloseTo(0.5);
      expect(cruz?.visible && cruz.position.x === suya.position.x).toBe(true);
      expect((cruz as unknown as { getLocalBounds(): { width: number } }).getLocalBounds().width).toBeGreaterThan(8);
    }
  });

  it("la fila empieza con el sello, antes de la primera cara", () => {
    const { s, capaFila } = armar([{ t: 10, quien: 3 }]);
    s.cuadro(20, () => null, 1);
    const encabeza = capaFila.children[1] as Container, suya = capaFila.children.find((c) => (c as Sprite).texture === CARAS[3]) as Sprite, b = encabeza.getLocalBounds();
    expect(b.width).toBeGreaterThan(20);
    expect(capaFila.x + encabeza.x + b.x).toBeGreaterThanOrEqual(CELULAR.fila.x0 - 2);
    expect(encabeza.x + b.x + b.width).toBeLessThan(suya.x - suya.width / 2);
  });

  it("la flecha a su llama queda afuera del aguayo y del nombre, y por encima, también cuando ya se echó", () => {
    const ANCHA: LugarSalidas = { w: 844, h: 390, u: 0.54, retrato: false, arriba: 123, piso: 284, fila: { x0: 500, x1: 830, y: 84, alto: 37 } };
    for (const [lugar, llama] of [[CELULAR, { x: 240, y: 620 }], [CELULAR, { x: 330, y: 330 }], [ANCHA, { x: 200, y: 240 }]] as const) {
      const { s, medallon } = armar([{ t: 10, quien: 3 }], lugar), { flecha } = piezas(medallon), M = lugarDelMedallon({ ...lugar, letra: 16 });
      s.cuadro(10.7, () => llama, 1);
      expect(flecha.visible).toBe(true);
      // La base, afuera de lo que ocupan el aguayo (1,15 caras para cada lado) y la placa (debajo de 0,86).
      const { x, y } = flecha.position;
      expect(Math.abs(x) > 1.15 * M.lado || y > 0.86 * M.lado || y < -0.6 * M.lado, `${lugar.w}: ${x},${y}`).toBe(true);
      // Señala a su llama.
      expect(Math.atan2(llama.y - M.y, llama.x - M.x)).toBeCloseTo(flecha.rotation);
      expect(Math.atan2(y, x)).toBeCloseTo(flecha.rotation);
    }
  });
});
