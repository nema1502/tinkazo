import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";
import { DETRAS_DE_LA_SALA_MS } from "../juntos/ritmo";
import { PASO_S, anotarCierre, cerrarElShow, finalSoltado, horarioPedido, pasoIntermedio, pedirHorario, ponerElHorario, ponerseAlDiaAlVolver, relojDelShow, soltarElFinal, tomarHorario, type EstadoDelShow } from "./en-hora";

/**
 * El reloj del show con horario (`en-hora.ts`): el juego de la sala y el del celular siguen la hora fija que les dio el
 * ancla, aunque la pantalla dibuje pocos cuadros. Se prueba sin estadio: el juego es una función que suma `dt`.
 */

afterEach(() => {
  pedirHorario(null);
  tomarHorario();
});

/** Un juego de mentira: suma lo que le dan, y anota cada llamada. */
function juego() {
  const llamadas: number[] = [];
  let t = 0;
  return {
    llamadas,
    t: () => t,
    paso: (dt: number) => {
      llamadas.push(dt);
      t += dt;
    },
  };
}

describe("el reloj del show con horario", () => {
  it("a 60 cuadros por segundo da un paso por cuadro, del largo del cuadro", () => {
    const j = juego();
    const r = relojDelShow({ inicio: 1_000 }, { ritmo: 1 });
    for (let i = 0; i <= 60; i++) r.cuadro(1_000 + i * (1000 / 60), j.paso, () => false);
    expect(j.t()).toBeCloseTo(1, 6);
    expect(j.llamadas.filter((d) => d > 0).every((d) => d <= PASO_S + 1e-9)).toBe(true);
  });

  it("a 15 cuadros por segundo no se atrasa: reparte cada cuadro en pasos de 0,05 s", () => {
    const j = juego();
    const r = relojDelShow({ inicio: 0 }, { ritmo: 1 });
    for (let i = 0; i <= 150; i++) r.cuadro(i * (1000 / 15), j.paso, () => false);
    // Diez segundos de juego en diez segundos de reloj, no 7,5 como con el tope de 0,05 por cuadro.
    expect(j.t()).toBeCloseTo(10, 4);
    expect(Math.max(...j.llamadas)).toBeLessThanOrEqual(PASO_S + 1e-9);
    expect(r.estado.atraso).toBeLessThan(0.01);
  });

  it("el ritmo estira el juego: con 1,5, un segundo de reloj son 0,667 s de juego", () => {
    const j = juego();
    const r = relojDelShow({ inicio: 0 }, { ritmo: 1.5 });
    for (let i = 0; i <= 60; i++) r.cuadro(i * (1000 / 60), j.paso, () => false);
    expect(j.t()).toBeCloseTo(1 / 1.5, 4);
  });

  it("sin hora fijada arranca en su primer cuadro, y quien se va y vuelve lo encuentra donde va", () => {
    const j = juego();
    pedirHorario({ inicio: 0, desdeQueArranca: true, alcanzar: true });
    // Nada lo apura mientras se arma.
    expect(horarioPedido()).toBeNull();
    const r = relojDelShow(tomarHorario()!.horario, { ritmo: 1 });
    r.cuadro(8_000, j.paso, () => false);
    expect([j.t(), r.estado.tardeAlArrancar]).toEqual([0, 0]);
    r.cuadro(8_050, j.paso, () => false);
    r.esconder(8_100);
    r.mostrar(18_000);
    for (let i = 0; i < 20; i++) r.cuadro(18_000 + i, j.paso, () => false);
    expect(j.t()).toBeCloseTo(10.019, 2);
  });

  it("si ya se sabe desde cuándo, el primer cuadro que llega tarde no lo hace empezar de cero", () => {
    const j = juego();
    pedirHorario({ inicio: 0, desdeQueArranca: true, desdeCuando: () => 1_000, alcanzar: true });
    expect(horarioPedido()).toBeNull();
    const r = relojDelShow(tomarHorario()!.horario, { ritmo: 1 });
    for (let i = 0; i < 20; i++) r.cuadro(21_000 + i, j.paso, () => false);
    expect(j.t()).toBeCloseTo(20.019, 2);
  });

  it("lo que dura en la sala se cuenta desde que el juego arranca, no desde que se pidió: la tarjeta no le saca tiempo", () => {
    const j = juego();
    pedirHorario({ inicio: 0, desdeQueArranca: true, alcanzar: true, dura: 28 });
    const r = relojDelShow(tomarHorario()!.horario, { ritmo: 1 });
    const corre = (de: number, a: number): void => {
      for (let now = de; now < a; now += 16) r.cuadro(now, j.paso, () => false, () => 20 - j.t());
    };
    corre(9_000, 12_000);
    r.esconder(12_000);
    // Van 24 de los 28 segundos: la sala todavía lo juega.
    r.mostrar(33_000);
    corre(33_000, 34_000);
    expect(r.estado.sigueSolo).toBeFalsy();
    expect(j.t()).toBeGreaterThan(16);
  });

  it("cuenta desde la hora fijada, no desde el primer cuadro: unas décimas tarde se saltan", () => {
    const j = juego();
    const r = relojDelShow({ inicio: 0 }, { ritmo: 1 });
    r.cuadro(400, j.paso, () => false);
    expect(j.t()).toBeCloseTo(0.4, 6);
    expect(r.estado.tardeAlArrancar).toBeCloseTo(0.4, 6);
    expect(r.estado.reanclado).toBe(false);
  });

  it("la sala que arranca más de 1,5 s tarde arranca desde cero y queda marcada", () => {
    const j = juego();
    const r = relojDelShow({ inicio: 0 }, { ritmo: 1 });
    r.cuadro(2_000, j.paso, () => false);
    expect(j.t()).toBe(0);
    expect(r.estado.reanclado).toBe(true);
    r.cuadro(2_500, j.paso, () => false);
    expect(j.t()).toBeCloseTo(0.5, 6);
  });

  it("dice a qué hora empezó de verdad: la pedida, y si arrancó tarde o se escondió, la nueva", () => {
    const j = juego();
    const r = relojDelShow({ inicio: 0 }, { ritmo: 1 });
    expect(r.estado.inicio).toBe(0);
    r.cuadro(2_000, j.paso, () => false);
    expect(r.estado.inicio).toBe(2_000);
    r.esconder(3_000);
    r.mostrar(9_000);
    expect(r.estado.inicio).toBe(8_000);
  });

  it("antes de la hora fijada el juego espera quieto y se sigue dibujando", () => {
    const j = juego();
    const r = relojDelShow({ inicio: 1_000 }, { ritmo: 1 });
    r.cuadro(800, j.paso, () => false);
    expect(j.t()).toBe(0);
    expect(j.llamadas).toEqual([0]);
  });

  it("la sala que se esconde se pausa: al volver sigue donde estaba y queda marcada", () => {
    const j = juego();
    const r = relojDelShow({ inicio: 0 }, { ritmo: 1 });
    r.cuadro(0, j.paso, () => false);
    r.cuadro(1_000, j.paso, () => false);
    r.esconder(1_000);
    r.mostrar(9_000);
    r.cuadro(9_016, j.paso, () => false);
    expect(j.t()).toBeCloseTo(1.016, 4);
    expect(r.estado.seEscondio).toBe(true);
  });

  it("mientras la sala está escondida queda marcada como oculta, y al volver deja de estarlo", () => {
    const j = juego();
    const r = relojDelShow({ inicio: 0 }, { ritmo: 1 });
    r.cuadro(0, j.paso, () => false);
    r.cuadro(1_000, j.paso, () => false);
    expect(r.estado.oculto).toBe(false);
    // Escondida: no corre ningún cuadro, así que el atraso no cambia. Lo que lo dice es esta marca.
    r.esconder(1_000);
    expect(r.estado.oculto).toBe(true);
    expect(r.estado.atraso).toBe(0);
    r.mostrar(9_000);
    expect(r.estado.oculto).toBe(false);
  });

  it("la sala que ya grabó a la par no se pausa al esconderse: al volver se pone al día, callada", () => {
    const j = juego();
    const callado: boolean[] = [];
    const r = relojDelShow({ inicio: 0 }, { ritmo: 1, callar: (c) => callado.push(c) });
    r.cuadro(0, j.paso, () => false);
    r.cuadro(1_000, j.paso, () => false);
    ponerseAlDiaAlVolver();
    r.esconder(1_000);
    r.mostrar(9_000);
    let now = 9_000;
    for (let i = 0; i < 30; i++) r.cuadro((now += 16), j.paso, () => false);
    // Los celulares siguieron a horario mientras estuvo escondida: la sala no puede quedar atrás de ellos.
    expect(j.t()).toBeGreaterThan(now / 1000 - 0.05);
    expect(r.estado.atraso).toBeLessThan(0.05);
    expect(r.estado.seEscondio).toBe(false);
    expect(callado).toContain(true);
    expect(callado.at(-1)).toBe(false);
  });

  it("un show nuevo vuelve a pausarse al esconderse", () => {
    ponerseAlDiaAlVolver();
    pedirHorario(null);
    const j = juego();
    const r = relojDelShow({ inicio: 0 }, { ritmo: 1 });
    r.cuadro(0, j.paso, () => false);
    r.cuadro(1_000, j.paso, () => false);
    r.esconder(1_000);
    r.mostrar(9_000);
    r.cuadro(9_016, j.paso, () => false);
    expect(j.t()).toBeCloseTo(1.016, 4);
  });

  it("el celular que se apaga se pone al día al volver, de a varios pasos por cuadro y callado", () => {
    const j = juego();
    const callado: boolean[] = [];
    const r = relojDelShow({ inicio: 0, alcanzar: true }, { ritmo: 1, callar: (c) => callado.push(c) });
    r.cuadro(0, j.paso, () => false);
    r.cuadro(1_000, j.paso, () => false);
    r.esconder(1_000);
    r.mostrar(9_000);
    let now = 9_000;
    for (let i = 0; i < 40 && r.estado.atraso + 9 > 0 && j.t() < 8.99; i++) r.cuadro((now += 16), j.paso, () => false);
    expect(j.t()).toBeGreaterThan(8.9);
    // Mientras se ponía al día, los efectos callados; al llegar, otra vez con sonido.
    expect(callado).toContain(true);
    expect(callado.at(-1)).toBe(false);
  });

  it("retiene en el momento decisivo hasta que se suelta, y sigue desde ahí sin saltar", () => {
    const j = juego();
    let retuvo = 0;
    const r = relojDelShow({ inicio: 0, retener: true }, { ritmo: 1, avisos: { alRetener: () => retuvo++ } });
    const decisivo = (): boolean => j.t() >= 2;
    let now = 0;
    for (let i = 0; i < 300; i++) r.cuadro((now += 1000 / 60), j.paso, decisivo);
    // Cinco segundos de reloj: el juego quedó en el momento decisivo (a lo sumo un paso más).
    expect(j.t()).toBeGreaterThanOrEqual(2);
    expect(j.t()).toBeLessThan(2 + PASO_S + 1e-9);
    expect(retuvo).toBe(1);
    expect(r.estado.retenido).toBe(true);
    soltarElFinal();
    expect(finalSoltado()).toBe(true);
    const antes = j.t();
    r.cuadro((now += 1000 / 60), j.paso, decisivo);
    // Sigue desde donde quedó: un cuadro más de juego, no los tres segundos que estuvo quieto.
    expect(j.t() - antes).toBeLessThan(0.02);
  });

  it("dice cuánto falta para el momento decisivo, en segundos de reloj", () => {
    const j = juego();
    const r = relojDelShow({ inicio: 0 }, { ritmo: 2 });
    r.cuadro(500, j.paso, () => false, () => 10 - j.t());
    expect(r.estado.falta).toBeCloseTo((10 - j.t()) * 2);
  });

  it("si la hora se corrige en marcha, el que iba delante espera quieto y el que iba detrás se pone al día", () => {
    pedirHorario(null);
    const j = juego();
    const r = relojDelShow({ inicio: 0, alcanzar: true }, { ritmo: 1 });
    let now = 0;
    const hasta = (ms: number): void => {
      while (now < ms) r.cuadro((now += 1000 / 60), j.paso, () => false);
    };
    hasta(3_000);
    ponerElHorario(2_000);
    hasta(4_900);
    expect(j.t()).toBeCloseTo(3, 1);
    hasta(6_000);
    expect(j.t()).toBeCloseTo(4, 1);
    ponerElHorario(0);
    hasta(7_000);
    expect(j.t()).toBeCloseTo(7, 1);
  });

  it("y si todavía no arrancó, arranca a la corregida", () => {
    pedirHorario({ inicio: 5, retener: true });
    ponerElHorario(900);
    expect(tomarHorario()?.horario).toEqual({ inicio: 900, retener: true });
  });

  it("ponerse al día nunca pasa el momento decisivo sin soltar", () => {
    const j = juego();
    const r = relojDelShow({ inicio: 0, alcanzar: true, retener: true }, { ritmo: 1 });
    // El celular abre 20 s tarde y el decisivo es a los 12 s.
    let now = 20_000;
    for (let i = 0; i < 200; i++) r.cuadro((now += 16), j.paso, () => j.t() >= 12);
    expect(j.t()).toBeGreaterThanOrEqual(12);
    expect(j.t()).toBeLessThan(12 + PASO_S + 1e-9);
  });

  it("no frena en el momento decisivo: espera justo antes de que se vea quién gana hasta que la sala lo mostró, y sigue sin saltar", () => {
    const j = juego(), espero: boolean[] = [], retuvo = vi.fn();
    let mostro = false;
    const r = relojDelShow({ inicio: 0, alcanzar: true, yaSePuede: () => mostro }, { ritmo: 1, avisos: { alEsperarEnElBorde: (en) => espero.push(en), alRetener: retuvo } });
    let now = 0;
    const hasta = (ms: number): void => {
      while (now < ms) r.cuadro((now += 16), j.paso, () => j.t() >= 6, undefined, () => 8 - j.t() <= PASO_S + 0.01);
    };
    hasta(9_000);
    // Pasó su momento decisivo de largo, y no llegó a los ocho segundos, que es donde se ve.
    expect(j.t()).toBeGreaterThan(7.9);
    expect(j.t()).toBeLessThan(8);
    expect([espero, retuvo.mock.calls.length]).toEqual([[true], 0]);
    mostro = true;
    hasta(9_016);
    expect(j.t()).toBeLessThan(8.05);
    hasta(10_000);
    expect(j.t()).toBeCloseTo(8.95, 1);
    expect(espero).toEqual([true, false]);
  });

  it("si la sala ya lo mostró, en el borde no frena ni un cuadro", () => {
    const j = juego(), espero = vi.fn();
    const r = relojDelShow({ inicio: 0, alcanzar: true, yaSePuede: () => true }, { ritmo: 1, avisos: { alEsperarEnElBorde: espero } });
    for (let now = 0; now <= 10_000; now += 16) r.cuadro(now, j.paso, () => j.t() >= 6, undefined, () => 8 - j.t() <= PASO_S + 0.01);
    expect(j.t()).toBeCloseTo(10, 1);
    expect(espero).not.toHaveBeenCalled();
  });

  it("un segundo antes del borde avisa que se acerca, una vez, para que la respuesta ya esté al llegar", () => {
    const j = juego(), cerca = vi.fn(() => j.t()), r = relojDelShow({ inicio: 0, alcanzar: true, yaSePuede: () => true }, { ritmo: 1, avisos: { alAcercarse: cerca } });
    for (let now = 0; now <= 10_000; now += 16) r.cuadro(now, j.paso, () => j.t() >= 6, undefined, (antes = 0) => 8 - j.t() <= PASO_S + 0.01 + antes);
    expect(cerca).toHaveBeenCalledTimes(1);
    expect(cerca.mock.results[0]?.value).toBeGreaterThan(6.8);
    expect(cerca.mock.results[0]?.value).toBeLessThan(7.1);
  });

  it("la sala avisa una vez que se está por ver quién gana, apenas antes: menos de lo que el celular va detrás", () => {
    const j = juego(), seVe = vi.fn(() => j.t()), r = relojDelShow({ inicio: 0 }, { ritmo: 1, avisos: { alVerse: seVe } });
    for (let now = 0; now <= 10_000; now += 16) r.cuadro(now, j.paso, () => j.t() >= 6, undefined, (antes = 0) => 8 - j.t() <= PASO_S + 0.01 + antes);
    expect(seVe).toHaveBeenCalledTimes(1);
    expect(seVe.mock.results[0]?.value).toBeGreaterThan(8 - DETRAS_DE_LA_SALA_MS / 1000);
    expect(seVe.mock.results[0]?.value).toBeLessThan(8);
  });

  it("un juego que no dice cuándo se ve quién gana espera en su momento decisivo", () => {
    const j = juego();
    let mostro = false;
    const r = relojDelShow({ inicio: 0, alcanzar: true, yaSePuede: () => mostro }, { ritmo: 1 });
    let now = 0;
    for (; now <= 9_000; now += 16) r.cuadro(now, j.paso, () => j.t() >= 6);
    expect(j.t()).toBeLessThan(6 + PASO_S + 1e-9);
    mostro = true;
    for (; now <= 10_000; now += 16) r.cuadro(now, j.paso, () => j.t() >= 6);
    expect(j.t()).toBeGreaterThan(6.9);
  });

  it("al ponerse al día dice cuánto le falta: un tropezón no es llegar tarde", () => {
    const j = juego(), dice: [boolean, number][] = [];
    const r = relojDelShow({ inicio: 0, alcanzar: true }, { ritmo: 1, avisos: { alPonerseAlDia: (en, s) => dice.push([en, Math.round(s)]) } });
    r.cuadro(0, j.paso, () => false);
    r.cuadro(900, j.paso, () => false);
    r.cuadro(916, j.paso, () => false);
    r.cuadro(12_916, j.paso, () => false);
    expect(dice).toEqual([[true, 1], [false, 0], [true, 12]]);
  });

  describe("ponerse al día no se come a quien gana (#955)", () => {
    /** Un juego donde se ve quién gana a los 20 segundos y que en la sala dura 28. Se va a los 5 y vuelve en `vuelve`. */
    const volver = (vuelve: number, ritmo = 1) => {
      const j = juego(), dice: boolean[] = [], r = relojDelShow({ inicio: 0, alcanzar: true, dura: 28 }, { ritmo, avisos: { alPonerseAlDia: (en) => dice.push(en) } });
      let now = 0;
      const corre = (s: number): void => {
        for (const h = now + s * 1000; now < h; ) r.cuadro((now += 16), j.paso, () => false, () => 20 / ritmo - j.t());
      };
      corre(5);
      r.esconder(now);
      r.mostrar((now = vuelve * 1000));
      return { j, r, corre, dice };
    };
    it.each([1, 1.5])("si volvió cuando en la sala ya se vio, corre hasta unos segundos antes y desde ahí a su velocidad, con el ritmo %s", (ritmo) => {
      const { j, corre } = volver(23, ritmo);
      corre(0.5);
      expect(j.t() * ritmo).toBeGreaterThan(15);
      expect(j.t() * ritmo).toBeLessThan(17.2);
      const antes = j.t();
      corre(2);
      expect((j.t() - antes) * ritmo).toBeCloseTo(2, 1);
    });
    it("si en la sala ese juego ya terminó sigue desde donde lo dejó, sin saltarse nada, y si recién entra lo ve desde el principio", () => {
      const { j, r, corre, dice } = volver(60);
      corre(2);
      expect(j.t()).toBeCloseTo(7, 1);
      expect([r.estado.sigueSolo, dice]).toEqual([true, []]);
      const otro = juego(), nuevo = relojDelShow({ inicio: 0, alcanzar: true, dura: 28 }, { ritmo: 1 });
      for (let now = 60_000; now < 61_000; now += 16) nuevo.cuadro(now, otro.paso, () => false, () => 20 - otro.t());
      expect(otro.t()).toBeLessThan(1.1);
    });
    it("si la hora en que termina en la sala se cumple mientras corre, igual llega hasta unos segundos antes de quién gana. Si se va otra vez y vuelve después, sigue desde donde quedó", () => {
      const j = juego();
      let lento = 0;
      // Un teléfono que calcula de a poco: cada paso le lleva 20 ms, y por cuadro alcanza a dar dos.
      const r = relojDelShow({ inicio: 0, alcanzar: true, dura: 28 }, { ritmo: 1, ahora: () => (lento += 20) });
      const cuadro = (now: number): void => r.cuadro(now, j.paso, () => false, () => 20 - j.t());
      let now = 27_900;
      for (; now < 28_100; now += 16) cuadro(now);
      const alCumplirse = j.t();
      expect(alCumplirse).toBeLessThan(5);
      for (; now < 30_500; now += 16) cuadro(now);
      expect(r.estado.sigueSolo).toBeFalsy();
      expect(j.t()).toBeGreaterThan(14);
      const otro = juego(), s = relojDelShow({ inicio: 0, alcanzar: true, dura: 28 }, { ritmo: 1, ahora: () => (lento += 20) });
      const suyo = (en: number): void => s.cuadro(en, otro.paso, () => false, () => 20 - otro.t());
      for (now = 27_900; now < 28_100; now += 16) suyo(now);
      s.esconder(now);
      s.mostrar((now = 90_000));
      const antes = otro.t();
      for (; now < 91_000; now += 16) suyo(now);
      expect([s.estado.sigueSolo, otro.t() - antes < 1.2]).toEqual([true, true]);
    });
    it("lo que manda es cuándo se ve quién gana, y no el momento decisivo, que es bastante antes: pasado ese, todavía alcanza a la sala", () => {
      // Empieza a decidirse a los 8 segundos, y se ve a los 20.
      const volver = (vuelve: number): { t: number; estado: EstadoDelShow } => {
        const j = juego(), r = relojDelShow({ inicio: 0, alcanzar: true, dura: 28 }, { ritmo: 1 });
        let now = 0;
        const corre = (s: number): void => {
          for (const h = now + s * 1000; now < h; ) r.cuadro((now += 16), j.paso, () => false, () => 8 - j.t(), undefined, () => 20 - j.t());
        };
        corre(9);
        r.esconder(now);
        r.mostrar((now = vuelve * 1000));
        corre(1);
        return { t: j.t(), estado: r.estado };
      };
      const aTiempo = volver(14);
      expect(aTiempo.t).toBeCloseTo(15, 1);
      expect([aTiempo.estado.falta, aTiempo.estado.faltaParaVerse]).toEqual([expect.closeTo(8 - aTiempo.t), expect.closeTo(20 - aTiempo.t)]);
      // Y si allá ya se vio, corre hasta unos segundos antes de eso.
      const tarde = volver(23).t;
      expect(tarde).toBeGreaterThan(16);
      expect(tarde).toBeLessThan(17.7);
      // El estadio de los juegos le dice las dos horas.
      expect(readFileSync("src/games/pixi/stage.ts", "utf8")).toContain("enElDecisivo, faltaParaElDecisivo, coronaCae ? alBorde : undefined, faltaParaVerse)");
    });
    it("un teléfono que dibuja un cuadro cada siete décimas también llega a quién gana, a la par o a su propio tiempo", () => {
      for (const inicio of [0, -60_000]) {
        const j = juego(), r = relojDelShow({ inicio, alcanzar: true, dura: 28 }, { ritmo: 1 });
        for (let now = 0; now < 60_000; now += 700) r.cuadro(now, j.paso, () => false, () => 20 - j.t());
        expect(j.t(), String(inicio)).toBeGreaterThan(20);
      }
    });
    it("si volvió con tiempo, entra donde va la sala", () => {
      const { j, corre } = volver(12);
      corre(1);
      expect(j.t()).toBeCloseTo(13, 1);
    });
  });

  it("el 3D dibuja una vez por cuadro: los pasos de en medio no lo dibujan", () => {
    const vistos: boolean[] = [];
    const r = relojDelShow({ inicio: 0 }, { ritmo: 1 });
    r.cuadro(0, () => undefined, () => false);
    r.cuadro(130, () => void vistos.push(pasoIntermedio()), () => false);
    // 130 ms son tres pasos: los dos primeros, de en medio; el último, no.
    expect(vistos).toEqual([true, true, false]);
    expect(pasoIntermedio()).toBe(false);
  });

  it("cerrar un show que todavía se arma lo cierra apenas está, antes de que empiece, y no toca al que sigue", async () => {
    pedirHorario({ inicio: 5, retener: true });
    cerrarElShow();
    // Terminó de bajar: el estadio toma su horario y se anota.
    tomarHorario();
    const cerrar = vi.fn(() => anotarCierre(null));
    anotarCierre(cerrar);
    expect(cerrar).not.toHaveBeenCalled();
    await Promise.resolve();
    expect(cerrar).toHaveBeenCalledTimes(1);
    pedirHorario({ inicio: 9 });
    tomarHorario();
    const otro = vi.fn();
    anotarCierre(otro);
    await Promise.resolve();
    expect(otro).not.toHaveBeenCalled();
    // El que ya está armado se cierra en el acto.
    cerrarElShow();
    expect(otro).toHaveBeenCalledTimes(1);
  });

  it("uno sin horario que todavía se arma se cierra apenas está, y si no llega a armarse no se lleva al que sigue", async () => {
    cerrarElShow(true);
    const cerrar = vi.fn(() => anotarCierre(null)), otro = vi.fn(() => anotarCierre(null));
    anotarCierre(cerrar);
    await Promise.resolve();
    expect(cerrar).toHaveBeenCalledTimes(1);
    cerrarElShow(true);
    cerrarElShow(false);
    anotarCierre(otro);
    await Promise.resolve();
    expect(otro).not.toHaveBeenCalled();
    anotarCierre(null);
  });

  it("el horario pedido se toma una sola vez", () => {
    pedirHorario({ inicio: 5 });
    // Mirarlo no lo toma: mientras el show se arma, todavía se puede corregir o cerrar.
    expect(horarioPedido()?.inicio).toBe(5);
    expect(tomarHorario()?.horario.inicio).toBe(5);
    expect(tomarHorario()).toBeNull();
    expect(horarioPedido()).toBeNull();
  });
});
