import { Container, Graphics, Sprite, Texture, type Text } from "pixi.js";
import { describe, expect, it } from "vitest";
import { VUELA } from "../vineta/fila";
import { lugarDeVineta, type LugarDeVineta } from "../vineta/lugar";
import type { Vineta } from "../vineta/reglas";
import { filaDe, vinetasDeLaCarrera } from "./carrera-salida";
import { crearSalidas, type LugarSalidas } from "./carrera-salida-vista";

/** Lo que se dibuja de quien se queda: la viñeta y la fila, qué queda encima de qué y qué lugar ocupa. */

const CARAS = Array.from({ length: 12 }, () => new Texture());
const texto = (s: string): Text => Object.assign(new Sprite(Texture.EMPTY), { text: s, style: { stroke: {} } }) as unknown as Text;
const lugarEn = (w: number, h: number, arriba: number, piso: number): LugarDeVineta => lugarDeVineta({ juego: "race", w, h, retrato: w < h, top: arriba - 40, piso, letra: 16, gente: [{ x0: 0, x1: w < h ? w : 0.66 * w, y0: arriba, y1: piso - 4 }], contador: [{ x0: 0, x1: w, y0: 0, y1: arriba }] }) as LugarDeVineta;
const CELULAR: LugarSalidas = { w: 390, h: 844, vineta: lugarEn(390, 844, 210, 726), fila: { x0: 20, x1: 370, y: 160, alto: 50 } };
const ANCHA: LugarSalidas = { w: 844, h: 390, vineta: lugarEn(844, 390, 123, 334), fila: { x0: 500, x1: 830, y: 84, alto: 37 } };
const SIN_3D: ReadonlySet<string> = new Set();

function armar(echadas: { t: number; quien: number }[], lugar = CELULAR, quieto = false, seVan = true) {
  const hud = new Container(), tarjeta = new Container(), encima = new Container(), v = vinetasDeLaCarrera({ tiempos: { echadas }, tSalida: 0, tCrown: 99 }, "normal", 1), fila = filaDe([], v);
  const s = crearSalidas(hud, encima, v, fila, {
    texto, cara: (q) => CARAS[q] as Texture, nombre: (q) => `Persona ${q}`, letraMinima: () => 16, quieto, fondo: 0x3a2a6a, despide: () => (seVan ? "¡Chau!" : ""), palabra: (c) => c, siguen: () => "Siguen 8",
  });
  // Como en la carrera: la tarjeta de nombres va encima de la fila y de la viñeta, y las caras en vuelo, encima de la tarjeta.
  hud.addChild(tarjeta, encima);
  s.medir(lugar);
  const [capaFila, vineta] = hud.children as [Container, Container], vuelan = encima.children[0] as Container;
  const cuadro = (t: number, donde: (q: number) => { x: number; y: number } | null = () => null, vivas = SIN_3D): void => {
    s.marcos(t);
    s.cuadro(t, vivas, donde, 1);
  };
  return { s, v, cuadro, hud, tarjeta, encima, capaFila, vineta, vuelan, donde: (q: number): Container | null | undefined => [...capaFila.children, ...vuelan.children].find((c) => (c as Sprite).texture === CARAS[q])?.parent };
}
/** Las piezas de la viñeta: los dos fondos, los dos retratos quietos, el grupo, el aro y, encima, las de cada lado (flecha, placa, nombre, globo, palabra y despedida). */
const piezas = (vineta: Container) => {
  const [fondo2, fondo1, cara1, cara2, , aro, encima] = vineta.children as [Graphics, Graphics, Sprite, Sprite, Container, Graphics, Container];
  const lado = (k: number) => encima.children.slice(6 * k, 6 * k + 6) as [Graphics, Graphics, Text, Container, Text, Text];
  return { fondos: [fondo1, fondo2] as const, caras: [cara1, cara2] as const, aro, lado };
};

describe("lo que se ve cuando alguien se queda", () => {
  it("la cara que vuela a la fila va por encima de todo, y al llegar queda en la fila", () => {
    const { v, cuadro, hud, tarjeta, encima, capaFila, vineta, vuelan, donde } = armar([{ t: 10, quien: 3 }, { t: 12.6, quien: 5 }, { t: 15.2, quien: 7 }]);
    const a = v[0] as Vineta;
    cuadro(a.cierra + 0.2);
    expect(vuelan.visible).toBe(true);
    expect(donde(3)).toBe(vuelan);
    // También de la tarjeta de nombres, que en un celular parado está entre las llamas y la fila.
    expect(hud.children.indexOf(encima)).toBeGreaterThan(hud.children.indexOf(tarjeta));
    expect(hud.children.indexOf(tarjeta)).toBeGreaterThan(hud.children.indexOf(vineta));
    cuadro(a.cierra + VUELA + 0.05);
    expect(donde(3)).toBe(capaFila);
    // Al terminar están todas en la fila, cada una encima de la anterior.
    cuadro(30);
    expect(vuelan.children).toHaveLength(0);
    expect([3, 5, 7].map((q) => capaFila.children.find((c) => (c as Sprite).texture === CARAS[q])?.zIndex)).toEqual([2, 5, 8]);
  });

  it("una viñeta termina de irse antes de que entre la siguiente", () => {
    const { v, cuadro, vineta } = armar([{ t: 10, quien: 3 }, { t: 12.6, quien: 5 }]);
    cuadro((v[1] as Vineta).abre - 0.001);
    expect(vineta.visible).toBe(false);
  });

  it("primero el nombre y el globo con lo que la tentó, y con el hecho la palabra y la despedida", () => {
    const { v, cuadro, vineta } = armar([{ t: 10, quien: 3 }]), [, placa, nombre, globo, palabra, chau] = piezas(vineta).lado(0), x = v[0] as Vineta;
    cuadro(x.hecho - 0.1);
    const antes = [nombre.text, nombre.style.fontSize, placa.width];
    expect([nombre.visible, nombre.text, chau.visible, globo.visible, palabra.visible]).toEqual([true, "Persona 3", false, true, false]);
    cuadro(x.hecho + 0.2);
    expect([nombre.visible, chau.visible, chau.text, palabra.visible, palabra.text]).toEqual([true, true, "¡Chau!", true, "vinNam"]);
    // El nombre no se achica para hacerle lugar: queda como estaba.
    expect([nombre.text, nombre.style.fontSize, placa.width]).toEqual(antes);
  });

  it("a quien no se fue del todo no se le dice chau: queda su nombre", () => {
    const { v, cuadro, vineta } = armar([{ t: 10, quien: 3 }], CELULAR, false, false), [, , nombre, , , chau] = piezas(vineta).lado(0);
    cuadro((v[0] as Vineta).hecho + 0.2);
    expect([nombre.visible, nombre.text, chau.visible]).toEqual([true, "Persona 3", false]);
  });

  it("donde el 3D dibuja a la persona no va el retrato, y donde no puede, va y crece lo mismo", () => {
    const { s, v, cuadro, vineta } = armar([{ t: 10, quien: 3 }]), { caras: [cara], fondos: [fondo] } = piezas(vineta), x = v[0] as Vineta;
    const [marco] = s.marcos(x.hecho - 0.4);
    expect(marco).toMatchObject({ quien: 3, escala: 1, alfa: 1, cerca: 0 });
    cuadro(x.hecho - 0.4, undefined, new Set([marco!.clave]));
    expect([cara!.visible, fondo.visible]).toEqual([false, false]);
    cuadro(x.hecho - 0.4);
    expect([cara!.visible, fondo.visible]).toEqual([true, true]);
    const lejos = cara!.width;
    cuadro(x.hecho);
    expect(cara!.width / lejos).toBeCloseTo(1.35);
    expect(s.marcos(x.hecho)[0]?.cerca).toBe(1);
  });

  it("dos llamas que paran casi juntas van en la misma, cada una en su mitad y con su nombre", () => {
    const { s, v, cuadro, vineta } = armar([10, 12.6, 13.6, 16.2].map((t, quien) => ({ t, quien }))), dos = v.find((x) => x.pasos.length === 2) as Vineta;
    expect(dos.pasos.map((p) => p.quien)).toEqual([1, 2]);
    const marcos = s.marcos(dos.hecho), l = CELULAR.vineta as LugarDeVineta;
    expect(marcos.map((m) => m.quien)).toEqual([1, 2]);
    expect(marcos[0]!.x + marcos[0]!.w / 2).toBeLessThanOrEqual(marcos[1]!.x - marcos[1]!.w / 2 + 1e-6);
    expect(marcos.reduce((a, m) => a + m.w, 0)).toBeCloseTo(l.w);
    // La primera ya se fue y la segunda todavía no.
    cuadro(dos.hecho + 0.1);
    const { lado, caras } = piezas(vineta);
    expect(caras.map((c) => c?.visible)).toEqual([true, true]);
    expect([lado(0)[5].visible, lado(1)[5].visible, lado(1)[2].visible]).toEqual([true, false, true]);
    // Sin la palabra dibujada: en medio marco, junto a la despedida, taparía a las llamas.
    for (const p of dos.pasos) {
      cuadro(p.t + 0.2);
      expect([lado(0)[4].visible, lado(1)[4].visible]).toEqual([false, false]);
    }
  });

  it("en una partida, si el 3D dibuja a una sola, el retrato de la otra va en su mitad y no la tapa", () => {
    const { s, v, cuadro, vineta } = armar([10, 12.6, 13.6, 16.2].map((t, quien) => ({ t, quien }))), dos = v.find((x) => x.pasos.length === 2) as Vineta, { fondos, caras } = piezas(vineta);
    const [primera] = s.marcos(dos.hecho);
    cuadro(dos.hecho, undefined, new Set([primera!.clave]));
    expect(fondos.map((f) => f.visible)).toEqual([false, true]);
    expect(caras.map((c) => c.visible)).toEqual([false, true]);
    // El fondo de la segunda empieza en el medio del marco.
    const b = fondos[1].getLocalBounds();
    expect(b.x).toBeGreaterThanOrEqual(-1e-6);
    expect(b.x + b.width).toBeCloseTo((CELULAR.vineta as LugarDeVineta).w / 2);
  });

  it("en la fila cada una lleva el dibujo de lo que le pasó, a media luz", () => {
    const { cuadro, capaFila } = armar([{ t: 10, quien: 3 }, { t: 13, quien: 5 }]);
    cuadro(30);
    for (const q of [3, 5]) {
      const suya = capaFila.children.find((c) => (c as Sprite).texture === CARAS[q]) as Sprite, dibujo = capaFila.children.find((c) => c.zIndex === suya.zIndex + 1) as Graphics;
      expect(suya.alpha).toBeCloseTo(0.5);
      expect(dibujo.visible && dibujo.x > suya.x - suya.width && dibujo.x < suya.x + suya.width).toBe(true);
      expect(dibujo.getLocalBounds().width * dibujo.scale.x).toBeGreaterThan(8);
    }
  });

  it("los marcos y los dibujos de la fila se dibujan todos juntos: de a uno, con 30 caras eran 60 dibujos más por cuadro en un celular", () => {
    const { cuadro, capaFila } = armar(Array.from({ length: 12 }, (_, i) => ({ t: 10 + 3 * i, quien: i })));
    cuadro(90);
    const sueltos = capaFila.children.filter((c): c is Graphics => c instanceof Graphics && c.zIndex > 0);
    expect(sueltos).toHaveLength(24);
    expect(new Set(sueltos.map((g) => g.context.batchMode))).toEqual(new Set(["batch"]));
  });

  it("con menos movimiento la cara aparece en su lugar de la fila, sin volar ni rebotar", () => {
    const { v, cuadro, capaFila, vuelan, donde } = armar([{ t: 10, quien: 3 }], CELULAR, true), sale = (v[0] as Vineta).cierra, lugares = new Set<string>();
    for (let t = sale + 0.001; t < sale + 1; t += 0.02) {
      cuadro(t);
      expect(donde(3)).toBe(capaFila);
      const suya = capaFila.children.find((c) => (c as Sprite).texture === CARAS[3]) as Sprite;
      lugares.add([suya.x, suya.y, suya.width].map((x) => x.toFixed(2)).join());
    }
    expect(vuelan.children).toHaveLength(0);
    expect(lugares.size).toBe(1);
  });

  it("cuando no entran todas, la fila dice cuántas hay además de las que se ven", () => {
    const echadas = Array.from({ length: 12 }, (_, i) => ({ t: 10 + 3 * i, quien: i })), ACOSTADA: LugarSalidas = { w: 667, h: 375, vineta: null, fila: { x0: 500, x1: 610, y: 84, alto: 20 } };
    const { cuadro, capaFila } = armar(echadas, ACOSTADA), mas = capaFila.children[2] as Container, dice = (): string => (mas.children[1] as unknown as Text).text;
    const seVen = (): Sprite[] => capaFila.children.filter((c) => CARAS.includes((c as Sprite).texture) && c.visible) as Sprite[];
    cuadro(12);
    expect([mas.visible, seVen().length]).toEqual([false, 1]);
    cuadro(90);
    expect(mas.visible).toBe(true);
    // Entre el número y las caras están las doce, y el número no pisa a la primera que se ve.
    expect(Number(dice().slice(1)) + seVen().length).toBe(12);
    const b = mas.getLocalBounds(), primera = seVen().sort((x, y) => x.x - y.x)[0] as Sprite;
    expect(mas.x + b.x + b.width).toBeLessThanOrEqual(primera.x - primera.width / 2 + 1.5);
    // Donde entran todas no hace falta.
    const ancha = armar(echadas);
    ancha.cuadro(90);
    expect(ancha.capaFila.children[2]?.visible).toBe(false);
  });

  it("la fila empieza con el dibujo de alguien sentado, antes de la primera cara", () => {
    const { cuadro, capaFila } = armar([{ t: 10, quien: 3 }]);
    cuadro(30);
    const encabeza = capaFila.children[1] as Container, suya = capaFila.children.find((c) => (c as Sprite).texture === CARAS[3]) as Sprite, b = encabeza.getLocalBounds();
    expect(b.width).toBeGreaterThan(20);
    expect(capaFila.x + encabeza.x + b.x).toBeGreaterThanOrEqual(CELULAR.fila.x0 - 2);
    expect(encabeza.x + b.x + b.width).toBeLessThan(suya.x - suya.width / 2);
  });

  it("la flecha a su llama queda afuera del marco y del nombre, y la señala", () => {
    for (const [lugar, llama] of [[CELULAR, { x: 240, y: 520 }], [CELULAR, { x: 330, y: 330 }], [ANCHA, { x: 200, y: 240 }]] as const) {
      const { v, s, cuadro, vineta } = armar([{ t: 10, quien: 3 }], lugar), [flecha] = piezas(vineta).lado(0), l = lugar.vineta as LugarDeVineta;
      cuadro((v[0] as Vineta).hecho + 0.3, () => llama);
      expect(flecha.visible).toBe(true);
      const x = l.x + flecha.x, y = l.y + flecha.y, c = l.caja;
      expect(x < c.x0 || x > c.x1 || y < c.y0 || y > c.y1, `${lugar.w}: ${x},${y}`).toBe(true);
      expect(Math.atan2(llama.y - l.y, llama.x - l.x)).toBeCloseTo(flecha.rotation);
      // Y su caja, que es donde no va ningún nombre, la incluye entera.
      const caja = s.cajas().find((q) => q.clave === "vineta")!;
      expect(caja.x0 <= x && caja.x1 >= x && caja.y0 <= y && caja.y1 >= y).toBe(true);
    }
  });

  it("dice cuándo hay una a la vista, hasta que terminó de irse: el relator espera eso. Donde no entra, nunca", () => {
    const { s, v } = armar([{ t: 10, quien: 3 }]), x = v[0] as Vineta;
    expect([x.abre - 0.01, x.abre, x.cierra + 0.1, x.cierra + 0.2].map((t) => s.vineta(t))).toEqual([false, true, true, false]);
    s.medir({ ...CELULAR, vineta: null });
    expect(s.vineta(x.hecho)).toBe(false);
  });

  it("después de la viñeta no queda ninguna caja prohibida más que la de la fila", () => {
    const { s, v, cuadro } = armar([{ t: 10, quien: 3 }]);
    cuadro((v[0] as Vineta).hecho);
    expect(s.cajas().map((c) => c.clave)).toContain("vineta");
    cuadro(30);
    expect(s.cajas().map((c) => c.clave)).toEqual(["fila"]);
  });
});
