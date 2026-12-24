import { describe, expect, it } from "vitest";
import { ContextoFalso, type FuenteFalsa, type NodoFalso, type ParamFalso } from "../sonidos/audio-falso";
import { Cama } from "./cama";
import type { Tocada } from "./grabar";
import { COMPAS, MUESTRAS_POR_PULSO, PARTES, PULSO, type NombreDeParte } from "./pieza";

const de = (compases: number): Tocada => ({ izquierda: new Float32Array(compases * 2 * MUESTRAS_POR_PULSO), derecha: new Float32Array(compases * 2 * MUESTRAS_POR_PULSO) });
function armar(sin: readonly NombreDeParte[] = []): { ctx: ContextoFalso; cama: Cama } {
  const ctx = new ContextoFalso(), cama = new Cama(ctx.comoContexto, ctx.destination as unknown as AudioNode, () => ctx.currentTime * 1000);
  for (const p of Object.keys(PARTES) as NombreDeParte[]) if (!sin.includes(p)) cama.poner(p, de(PARTES[p].compases));
  return { ctx, cama };
}
const gan = (n: unknown): ParamFalso => (n as NodoFalso).gain as ParamFalso;
/** Cuánto suena todo junto en la hora `t`, con cada volumen del camino. */
function nivel(ctx: ContextoFalso, t: number): number {
  return ctx.fuentes.reduce((s, f) => {
    if (!f.inicio || t < f.inicio.cuando || (f.parada !== null && t >= f.parada)) return s;
    let v = 1, n: unknown = f.conectado[0];
    while (n && (n as NodoFalso).tipo === "ganancia") {
      v *= gan(n).en(t);
      n = (n as NodoFalso).conectado[0];
    }
    return s + v;
  }, 0);
}
const sonando = (ctx: ContextoFalso): FuenteFalsa[] => ctx.fuentes.filter((f) => f.inicio && f.parada === null);
const enElUno = (t: number, uno: number): number => Math.abs(((t - uno) / COMPAS) - Math.round((t - uno) / COMPAS));

describe("la cama", () => {
  it("pasa de una música a otra en el uno del compás, sin un instante en silencio", () => {
    const { ctx, cama } = armar();
    cama.ir("suave");
    const uno = ctx.fuentes[0]?.inicio?.cuando ?? 0;
    const pasos = [["espera", 9.3], ["fiesta", 31.7], ["resultado", 44.2], ["espera", 52.9], ["suave", 71.1]] as const;
    for (const [estado, t] of pasos) {
      ctx.currentTime = t;
      const habia = ctx.fuentes.length;
      cama.ir(estado);
      for (const f of ctx.fuentes.slice(habia)) expect(enElUno(f.inicio?.cuando ?? 0, uno), estado).toBeLessThan(1e-6);
    }
    for (let t = uno + 0.01; t < 90; t += 0.05) expect(nivel(ctx, t), `en ${t.toFixed(2)} s`).toBeGreaterThan(0.2);
  });

  it("le deja el lugar a la música del juego justo en su uno: hasta ahí suena, y después no", () => {
    const { ctx, cama } = armar();
    cama.ir("espera");
    ctx.currentTime = 5;
    const en = cama.proximoUno(0.12);
    expect(en).toBeGreaterThan(5.1);
    expect(en - 5).toBeLessThan(COMPAS + 0.12);
    cama.ceder(en);
    expect(nivel(ctx, en - 0.03)).toBeGreaterThan(0.5);
    expect(nivel(ctx, en + 0.06)).toBeCloseTo(0);
    expect(cama.compas()).toBeNull();
    expect(sonando(ctx)).toHaveLength(0);
  });

  it("puede entrar ya andando, sin la presentación, y desde ahí los bucles van juntos", () => {
    const { ctx, cama } = armar();
    cama.ir("juego", 2, true);
    expect(ctx.fuentes.map((f) => f.inicio)).toEqual(ctx.fuentes.map((f) => ({ cuando: 2, desde: f.loopStart })));
    // Lo que se saltea son vueltas enteras del más corto: siguen en el mismo compás de la partitura.
    expect(((PARTES.espera.vuelveA ?? 0) / PARTES.arriba.compases) % 1).toBe(0);
  });

  it("si todavía se está grabando, sigue lo que había y lo nuevo entra apenas está", () => {
    const { ctx, cama } = armar(["espera"]);
    cama.ir("suave");
    ctx.currentTime = 4;
    cama.ir("espera");
    expect(cama.que).toBe("suave");
    ctx.currentTime = 6;
    cama.poner("espera", de(32));
    expect(cama.que).toBe("espera");
    for (let t = 0.1; t < 12; t += 0.05) expect(nivel(ctx, t)).toBeGreaterThan(0.2);
  });

  it("el festejo da dos vueltas y queda la música del resultado, sin parar", () => {
    const { ctx, cama } = armar();
    cama.ir("fiesta", 1);
    for (let t = 0; t < 60; t += 0.2) {
      ctx.currentTime = t;
      cama.latir();
      if (t > 1.1) expect(nivel(ctx, t)).toBeGreaterThan(0.2);
    }
    expect(cama.que).toBe("resultado");
  });

  it("con el resultado a la vista queda la suave, y al cerrarlo sigue la misma, sin volver a empezar", () => {
    const { ctx, cama } = armar(), frases = [0, 1, 2].map(() => de(9));
    cama.ponerFrases(frases);
    cama.ir("fiesta", 1);
    for (let t = 0; t < 120; t += 0.2) {
      ctx.currentTime = t;
      cama.latir();
    }
    expect(cama.que).toBe("resultado");
    const [queda] = sonando(ctx).filter((f) => f.loop);
    expect(queda?.buffer?.duration).toBeCloseTo(PARTES.suave.compases * COMPAS);
    expect(queda?.inicio?.cuando).toBeGreaterThan(30);
    // Con su caña cada tanto, como en la herramienta: puede quedar abierto un buen rato.
    const canas = (): number => ctx.fuentes.filter((f) => !f.loop && f.inicio).length;
    expect(canas()).toBeGreaterThan(3);
    const habia = ctx.fuentes.filter((f) => f.loop).length;
    cama.ir("suave");
    expect(ctx.fuentes.filter((f) => f.loop)).toHaveLength(habia);
    expect(queda?.parada).toBeNull();
  });

  it("apagada en pleno festejo, el relevo no la vuelve a prender", () => {
    const { ctx, cama } = armar();
    cama.ir("fiesta", 1);
    ctx.currentTime = 5;
    cama.callar();
    for (let t = 5.4; t < 60; t += 0.2) {
      ctx.currentTime = t;
      cama.latir();
      expect(nivel(ctx, t), `en ${t.toFixed(1)} s`).toBeCloseTo(0);
    }
    expect(cama.que).toBe("nada");
  });

  it("la tensión prende lo de arriba, el juego la corta en seco y el golpe suena igual", () => {
    const { ctx, cama } = armar();
    cama.ir("juego");
    ctx.currentTime = 3;
    const antes = nivel(ctx, 3);
    cama.apretar(1);
    expect(nivel(ctx, 3.6)).toBeGreaterThan(antes + 0.8);
    ctx.currentTime = 6;
    cama.cortar(true);
    expect(nivel(ctx, 6.1)).toBeCloseTo(0);
    cama.tirar(cama.aBuffer(de(1)), 6.2);
    expect(nivel(ctx, 6.3)).toBeCloseTo(1);
    // Lo que sigue la vuelve a abrir.
    cama.ceder(6.2);
    cama.ir("fiesta", 7);
    expect(nivel(ctx, 7.1)).toBeGreaterThan(0.9);
  });

  it("una espera más larga que la pieza no vuelve a la presentación: repite las vueltas que tienen melodía", () => {
    const { ctx, cama } = armar();
    cama.ir("espera");
    const f = ctx.fuentes.find((x) => x.loop && x.buffer?.duration === 32 * COMPAS);
    expect(f?.loopStart).toBeCloseTo(8 * COMPAS);
    expect(f?.loopEnd).toBeCloseTo(32 * COMPAS);
    const canas = PARTES.espera.notas.filter((n) => n.voz.startsWith("cana-")).map((n) => n.paso / 8);
    expect(Math.min(...canas)).toBeGreaterThanOrEqual(8);
    for (const v of [8, 16, 24]) expect(canas.some((c) => c >= v && c < v + 8), `vuelta del compás ${v}`).toBe(true);
    // Las demás se repiten enteras.
    cama.ir("fiesta", 40);
    expect(ctx.fuentes.at(-1)?.loopStart).toBe(0);
  });

  it("al apagar el sonido no queda nada programado, ni los golpes de los que faltan", () => {
    const { ctx, cama } = armar();
    cama.ir("fiesta", 1);
    for (let i = 0; i < 6; i++) cama.tirar(cama.aBuffer(de(1)), 2 + i * 0.27);
    ctx.currentTime = 2.4;
    expect(nivel(ctx, 2.4)).toBeGreaterThan(1);
    cama.callar(false);
    // Apagada solo la música, los golpes siguen: son de quien gana.
    expect(nivel(ctx, 2.9)).toBeGreaterThan(0.9);
    cama.callar();
    for (let t = 2.6; t < 6; t += 0.05) expect(nivel(ctx, t), `en ${t.toFixed(2)} s`).toBeCloseTo(0);
  });

  it("con alguien escribiendo baja, y vuelve", () => {
    const { ctx, cama } = armar();
    cama.ir("suave");
    ctx.currentTime = 2;
    cama.bajar(true);
    expect(nivel(ctx, 2.3)).toBeCloseTo(0.3);
    ctx.currentTime = 4;
    cama.bajar(false);
    expect(nivel(ctx, 5.5)).toBeCloseTo(1);
  });

  it("en la herramienta las frases de caña no se repiten seguidas y dejan aire", () => {
    const { ctx, cama } = armar(), frases = [0, 1, 2, 3].map(() => de(9));
    cama.ponerFrases(frases);
    cama.ir("suave");
    for (let t = 0; t < 1200; t += 0.2) {
      ctx.currentTime = t;
      cama.latir();
    }
    const sueltas = ctx.fuentes.filter((f) => !f.loop && f.inicio);
    expect(sueltas.length).toBeGreaterThan(60);
    for (let i = 1; i < sueltas.length; i++) expect(sueltas[i]?.buffer).not.toBe(sueltas[i - 1]?.buffer);
    // Una de cada tres vueltas va sin caña.
    expect(sueltas.length).toBeLessThan(1200 / (8 * COMPAS));
  });

  it("dice su compás en la hora de la página, y con nada sonando dice que no hay", () => {
    const { ctx, cama } = armar();
    expect(cama.compas()).toBeNull();
    ctx.currentTime = 2;
    cama.ir("espera");
    const uno = ctx.fuentes[0]?.inicio?.cuando ?? 0;
    ctx.currentTime = 9;
    expect(cama.compas()?.desde).toBeCloseTo(uno * 1000);
    expect(cama.compas()?.pulsoMs).toBeCloseTo(PULSO * 1000);
    expect(cama.compas()?.pulsosPorFrase).toBe(8);
  });
});
