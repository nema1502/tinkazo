import type { Compas } from "../ui/espera-viva/compas";
import { COMPAS, FRECUENCIA, PARTES, PULSO, PULSOS_POR_FRASE, type NombreDeParte } from "./pieza";
import type { Tocada } from "./grabar";

/**
 * Lo que suena de fondo (#852): bucles ya grabados que se relevan en el compás, sin un hueco.
 *
 * Cada estado es un bucle, o dos juntos. Cuando cambia, el nuevo entra en el próximo uno y el de antes se va ahí mismo: el pulso no se
 * corta nunca. No sabe nada del sorteo: `acompanar.ts` le dice qué toca.
 */

export type EstadoDeLaCama = "nada" | "suave" | "espera" | "juego" | "fiesta" | "resultado";

/**
 * Los bucles de cada estado, con su volumen. En la espera y en el juego, `arriba` lo mueve la tensión. Con el resultado a la vista queda
 * la suave, y al cerrarlo sigue la misma: la de la espera, con sus cortes, hacía creer que empezaba otro sorteo.
 */
const TOCA: Readonly<Record<EstadoDeLaCama, Partial<Record<NombreDeParte, number>>>> = {
  nada: {}, suave: { suave: 1 }, espera: { espera: 0.85, arriba: 0 }, juego: { espera: 0.85, arriba: 0 }, fiesta: { fiesta: 1 }, resultado: { suave: 1.2 },
};

/** Lo que tarda en irse lo de antes: de un compás al otro, en seco; si lo que viene es más calmo, de a poco. */
const EN_SECO = 0.06, DE_A_POCO = 2 * COMPAS;
const FUERZA: Readonly<Record<EstadoDeLaCama, number>> = { nada: 0, suave: 1, resultado: 2, espera: 3, juego: 4, fiesta: 5 };

/** Un volumen que se mueve de a poco. Lleva la cuenta de cuánto vale: no todos los navegadores lo dicen en medio de una rampa. */
class Volumen {
  readonly nodo: GainNode;
  private de: number;
  private a: number;
  private t0 = 0;
  private t1 = 0;
  constructor(private readonly ctx: BaseAudioContext, v = 1) {
    this.nodo = ctx.createGain();
    this.nodo.gain.value = this.de = this.a = v;
  }
  private en(t: number): number {
    return t >= this.t1 ? this.a : t <= this.t0 ? this.de : this.de + ((this.a - this.de) * (t - this.t0)) / (this.t1 - this.t0);
  }
  /** A `v`, desde la hora `t` y en `dura` segundos. */
  ir(v: number, t: number, dura: number): void {
    const g = this.nodo.gain, ahora = this.ctx.currentTime, desde = Math.max(t, ahora);
    this.de = this.en(ahora);
    g.cancelScheduledValues(ahora);
    g.setValueAtTime(this.de, ahora);
    g.setValueAtTime(this.de, desde);
    g.linearRampToValueAtTime(v, desde + dura);
    [this.a, this.t0, this.t1] = [v, desde, desde + dura];
  }
}

interface Fuente {
  readonly fuente: AudioBufferSourceNode;
  readonly vol: Volumen;
}
interface Vuelta extends Fuente {
  readonly parte: NombreDeParte;
}

export class Cama {
  /** El volumen general, el que baja mientras alguien escribe, y el que corta el juego. */
  private readonly salida: GainNode;
  private readonly baja: Volumen;
  private readonly corte: Volumen;
  private readonly buffers = new Map<NombreDeParte, AudioBuffer>();
  private frases: AudioBuffer[] = [];
  private vueltas: Vuelta[] = [];
  /** La hora del contexto de un uno: de ahí se cuentan todos los pulsos. -1 si no suena nada. */
  private uno = -1;
  private estado: EstadoDeLaCama = "nada";
  /** El que se pidió y todavía no tiene sus bucles grabados. */
  private pendiente: { estado: EstadoDeLaCama; en: number | null } | null = null;
  private tension = 0;
  private bajada = false;
  private cortada = false;
  private proximaFrase = -1;
  private ultimaFrase = -1;
  private cuenta = 0;
  private relevoEn = -1;
  private hilo: Fuente | null = null;
  /** Lo que suena una sola vez y todavía no terminó: los golpes y los toquecitos, y las frases de caña. */
  private readonly sueltos = new Set<Fuente>();
  private readonly canas = new Set<Fuente>();

  constructor(private readonly ctx: BaseAudioContext, destino: AudioNode, private readonly ahora: () => number = () => performance.now()) {
    this.salida = ctx.createGain();
    this.baja = new Volumen(ctx);
    this.corte = new Volumen(ctx);
    this.baja.nodo.connect(this.corte.nodo);
    this.corte.nodo.connect(this.salida);
    this.salida.connect(destino);
  }

  /** Suma una parte recién grabada. Si alguien la esperaba, entra. */
  poner(parte: NombreDeParte, t: Tocada): void {
    this.buffers.set(parte, this.aBuffer(t));
    const p = this.pendiente;
    if (p) this.ir(p.estado, p.en !== null && p.en > this.ctx.currentTime ? p.en : null);
  }
  ponerFrases(t: readonly Tocada[]): void {
    this.frases = t.map((x) => this.aBuffer(x));
  }
  aBuffer(t: Tocada): AudioBuffer {
    const b = this.ctx.createBuffer(2, t.izquierda.length, FRECUENCIA);
    b.getChannelData(0).set(t.izquierda);
    b.getChannelData(1).set(t.derecha);
    return b;
  }

  get que(): EstadoDeLaCama {
    return this.estado;
  }
  /** Si suena algo ahora, o está por entrar. */
  get suena(): boolean {
    return this.vueltas.length > 0;
  }
  puede(estado: EstadoDeLaCama): boolean {
    return (Object.keys(TOCA[estado]) as NombreDeParte[]).every((p) => this.buffers.has(p));
  }

  /** El próximo uno de compás, con `aire` segundos para programarlo. */
  proximoUno(aire = 0.08): number {
    const t = this.ctx.currentTime + aire;
    return this.uno < 0 ? t : this.uno + Math.ceil((t - this.uno) / COMPAS - 1e-6) * COMPAS;
  }

  /** Cambia lo que suena. `en`: una hora fija en vez del próximo uno (detrás del golpe). `andando`: sin la presentación de cada bucle. */
  ir(estado: EstadoDeLaCama, en: number | null = null, andando = false): void {
    if (estado === this.estado && !this.pendiente) return;
    if (estado !== "nada" && !this.puede(estado)) {
      // Todavía se está grabando: sigue lo que había, y entra apenas esté.
      this.pendiente = { estado, en };
      return;
    }
    this.pendiente = null;
    const antes = this.estado, t = en ?? this.proximoUno();
    this.estado = estado;
    this.relevoEn = -1;
    if (estado !== "nada") this.cortar(false);
    if (estado === "nada") {
      this.irse(this.ctx.currentTime, 0.4);
      return;
    }
    const quiere = TOCA[estado], sale = antes !== "nada" && FUERZA[estado] < FUERZA[antes] ? DE_A_POCO : EN_SECO;
    const quedan: Vuelta[] = [];
    for (const v of this.vueltas) {
      if (v.parte in quiere && en === null) {
        quedan.push(v);
        v.vol.ir(this.quiereDe(v.parte), t, 0.4);
      } else this.soltar(v, t, sale);
    }
    this.vueltas = quedan;
    for (const p of Object.keys(quiere) as NombreDeParte[]) if (!quedan.some((v) => v.parte === p)) {
      this.vueltas.push(this.vuelta(p, t, this.quiereDe(p), sale === EN_SECO ? 0 : COMPAS, andando));
      // La frase se cuenta desde acá. El pulso es el mismo de antes, salvo que se haya pedido una hora fija, que empieza el suyo.
      this.uno = t;
    }
    if (!("suave" in quiere)) this.proximaFrase = -1;
    else if (!("suave" in TOCA[antes])) this.proximaFrase = t + 4 * COMPAS;
    // El festejo da dos vueltas y queda la suave: sigue habiendo música, pero ya no pide atención.
    if (estado === "fiesta") this.relevoEn = t + 2 * (this.buffers.get("fiesta") as AudioBuffer).duration;
  }

  /** Cuánta tensión hay, de 0 a 1: prende lo que se suma encima. */
  apretar(tension: number): void {
    const v = Math.max(0, Math.min(1, tension));
    if (Math.abs(v - this.tension) < 0.02) return;
    this.tension = v;
    for (const x of this.vueltas) if (x.parte === "arriba" || x.parte === "espera") x.vol.ir(this.quiereDe(x.parte), this.ctx.currentTime, 0.5);
  }

  private quiereDe(p: NombreDeParte): number {
    const base = TOCA[this.estado][p] ?? 0;
    if (this.estado !== "espera" && this.estado !== "juego") return base;
    return p === "arriba" ? Math.max(0, Math.min(1, (this.tension - 0.3) / 0.4)) : base + 0.2 * this.tension;
  }

  /** Alguien escribe, o suena otra cosa: baja, y al rato vuelve. */
  bajar(si: boolean): void {
    if (si === this.bajada) return;
    this.bajada = si;
    this.baja.ir(si ? 0.3 : 1, this.ctx.currentTime, si ? 0.15 : 0.9);
  }

  /** El juego corta la música en seco, o la suelta. */
  cortar(si: boolean): void {
    if (si === this.cortada) return;
    this.cortada = si;
    this.corte.ir(si ? 0 : 1, this.ctx.currentTime, 0.025);
  }

  /** El hilo que queda mientras la banda calla: entra al instante y se va con lo que vuelve. */
  hilar(b: AudioBuffer | null): void {
    const t = this.ctx.currentTime;
    if (!b) {
      if (this.hilo) this.soltar(this.hilo, t, 0.05);
      this.hilo = null;
      return;
    }
    if (this.hilo) return;
    const fuente = this.fuente(b), vol = new Volumen(this.ctx);
    fuente.loop = true;
    fuente.connect(vol.nodo);
    vol.nodo.connect(this.salida);
    fuente.start(t);
    this.hilo = { fuente, vol };
  }

  /** Se la lleva la música del juego: lo de acá termina justo en ese uno. */
  ceder(en: number): void {
    this.pendiente = null;
    this.relevoEn = -1;
    this.irse(Math.max(this.ctx.currentTime, en - 0.02), EN_SECO);
    this.estado = "nada";
  }
  private irse(t: number, dura: number): void {
    for (const v of this.vueltas) this.soltar(v, t, dura);
    this.vueltas = [];
    this.uno = -1;
    this.proximaFrase = -1;
  }

  /** Un sonido suelto encima de lo que suena: el golpe de quien gana, un toquecito. */
  tirar(b: AudioBuffer, en: number, volumen = 1, hasta?: number): void {
    const s = this.unaVez(b, en, volumen, this.salida, this.sueltos);
    if (hasta !== undefined) s.stop(Math.max(this.ctx.currentTime, hasta));
  }
  private unaVez(b: AudioBuffer, en: number, volumen: number, a: AudioNode, donde: Set<Fuente>): AudioBufferSourceNode {
    const fuente = this.fuente(b), vol = new Volumen(this.ctx, volumen), f: Fuente = { fuente, vol };
    fuente.connect(vol.nodo);
    vol.nodo.connect(a);
    donde.add(f);
    fuente.onended = () => {
      donde.delete(f);
      vol.nodo.disconnect();
    };
    fuente.start(Math.max(this.ctx.currentTime, en));
    return fuente;
  }

  /** Se llama seguido: mete las frases sueltas y el relevo del festejo. */
  latir(): void {
    const t = this.ctx.currentTime;
    if (this.relevoEn > 0 && t > this.relevoEn - 1) {
      this.relevoEn = -1;
      this.ir("resultado");
    }
    // Una vuelta sin caña cada tanto: el aire también es parte.
    while (this.proximaFrase > 0 && t > this.proximaFrase - 1) {
      const en = this.proximaFrase;
      this.proximaFrase += 8 * COMPAS;
      this.cuenta++;
      const n = this.frases.length;
      if (!n || this.cuenta % 3 === 0 || en < t) continue;
      let cual = (this.cuenta * 7 + (this.cuenta >> 2)) % n;
      if (cual === this.ultimaFrase) cual = (cual + 1) % n;
      this.ultimaFrase = cual;
      this.unaVez(this.frases[cual] as AudioBuffer, en, 1, this.baja.nodo, this.canas);
    }
  }

  /** El compás de lo que suena, en la hora de la página, contando lo que tarda el parlante. */
  compas(): Compas | null {
    if (this.uno < 0 || !this.vueltas.length) return null;
    const tarda = (this.ctx as AudioContext).outputLatency || 0;
    return { desde: this.ahora() + (this.uno - this.ctx.currentTime + tarda) * 1000, pulsoMs: PULSO * 1000, pulsosPorFrase: PULSOS_POR_FRASE };
  }

  /** Se calla. Con `todo`, también los golpes que ya estaban programados: apagado el sonido no suena nada más. */
  callar(todo = true): void {
    this.pendiente = null;
    this.relevoEn = -1;
    this.hilar(null);
    for (const cuales of todo ? [this.canas, this.sueltos] : [this.canas]) {
      for (const f of cuales) this.soltar(f, this.ctx.currentTime, 0.05);
      cuales.clear();
    }
    if (this.vueltas.length) this.irse(this.ctx.currentTime, 0.1);
    this.estado = "nada";
  }

  private fuente(b: AudioBuffer): AudioBufferSourceNode {
    const s = this.ctx.createBufferSource();
    s.buffer = b;
    // Para los auditores de sonido: es música, no un efecto del juego.
    Object.assign(s, { __musica: true });
    return s;
  }

  private vuelta(parte: NombreDeParte, t: number, volumen: number, entra: number, andando: boolean): Vuelta {
    const fuente = this.fuente(this.buffers.get(parte) as AudioBuffer), vol = new Volumen(this.ctx, entra > 0 ? 0 : volumen);
    fuente.loop = true;
    // Lo que se repite no es siempre todo: la presentación va una sola vez.
    fuente.loopStart = (PARTES[parte].vuelveA ?? 0) * COMPAS;
    fuente.loopEnd = PARTES[parte].compases * COMPAS;
    if (entra > 0) vol.ir(volumen, t, entra);
    fuente.connect(vol.nodo);
    vol.nodo.connect(this.baja.nodo);
    fuente.start(t, andando ? fuente.loopStart : 0);
    return { parte, fuente, vol };
  }

  private soltar(v: Fuente, t: number, dura: number): void {
    v.vol.ir(0, t, dura);
    v.fuente.onended = () => v.vol.nodo.disconnect();
    v.fuente.stop(t + dura + 0.05);
  }
}
