import { onDemandRound, resolveAbsences, roundTimeOf } from "../protocol/v3";
import { Aparato, eventoDe, type Pide } from "./aparato-de-mentira";
import { AHORA, bytes32 } from "./ayuda-de-pruebas";
import { firmaDe } from "./numeros-de-mentira";
import { dentroDelPlazo, planDeLaTanda, type PlanDeLaTanda } from "./plan";
import { noEsta, numeroDelEvento, premiosQueFaltan, resultadoDe, sumarPremio, ultimaTanda } from "./estado";
import { releerEvento } from "./guardado";
import { sellarTanda, type FinDeSeguir, type FinDelSello } from "./mandar";
import { RedDeMentira, azarDe, firmanteDeMentira, type Caracter, type FirmanteDeMentira } from "./red-de-mentira";
import { huellaDeLosQueLlegan } from "./sal-del-evento";

/**
 * Una noche entera al azar, con todos los cortes mezclados: pedidos que no llegan, respuestas que se pierden, la red llena, nodos
 * atrasados, bloques que se demoran, transacciones que fallan, la cuenta que manda otra cosa, otro aparato que toca a la vez, otra cuenta
 * que graba o que mete el mismo pedido, y la página que se cierra en cualquier momento. La misma semilla da siempre la misma noche.
 *
 * Después de cada toque se compara lo que se le dijo a la persona con lo que pasó en la red. Lo que nunca puede pasar lanza un error.
 */

export interface Noche {
  readonly tandas: number;
  readonly toques: number;
  readonly firmas: number;
  /** Cuántas veces salió cada final y cada cosa que se mezcló. */
  readonly veces: Map<string, number>;
  /** Lo más que se tardó en saber cómo terminó un pedido, desde que la red lo decidió y con la red andando. En segundos. */
  readonly peorEspera: number;
}

/** Lo que se tarda como mucho en decirlo, desde que la red lo decidió y sin más cortes: unos bloques y las vueltas de preguntar. */
const ESPERA_MAXIMA_S = 45;
/** Toques seguidos por una misma tanda antes de dar la noche por trabada. */
const TOQUES_POR_TANDA = 80;

type Final = "entro" | "no-entro" | "otro-aparato";

class Mesa {
  readonly azar: () => number;
  readonly red: RedDeMentira;
  readonly veces = new Map<string, number>();
  toques = 0;
  peorEspera = 0;
  /** Lo que se dio por perdido: si después entra, se anunció algo que no era. */
  private readonly perdidas = new Set<string>();
  private readonly sinRed = new Map<string, number>();
  private atrasoMayor = 0;
  private aparatos: Aparato[] = [];
  private nombres = 0;
  /** Cuándo terminó de firmar cada aparato por última vez: antes de eso no había nada que esperar. */
  private readonly firmo = new Map<string, number>();
  /** Lo que fue pasando, para entender una noche que falla. */
  readonly diario: string[] = [];

  constructor(readonly semilla: string) {
    this.azar = azarDe(semilla);
    const entre = (...opciones: number[]): number => opciones[Math.floor(this.azar() * opciones.length)] as number;
    const p = { noLlega: entre(0, 0, 0.05, 0.2, 0.4), pierde: entre(0, 0, 0.05, 0.2), entra: entre(1, 1, 0.8, 0.4), laPierde: entre(0, 0, 0.1, 0.3), llena: entre(0, 0, 0.1, 0.3), falla: entre(0, 0, 0.05, 0.2) };
    const caracter: Caracter = {
      bloqueMs: () => (this.azar() < 0.01 ? 20_000 + this.azar() * 50_000 : this.azar() < 0.05 ? 400 : 3_500 + this.azar() * 3_000),
      viajeMs: () => 40 + this.azar() * (this.azar() < 0.05 ? 4_000 : 400),
      noLlega: () => this.pasa(p.noLlega),
      sePierdeLaRespuesta: () => this.pasa(p.pierde),
      entra: () => this.pasa(p.entra),
      laPierde: () => this.pasa(p.laPierde),
      llena: () => this.pasa(p.llena),
      falla: () => this.pasa(p.falla),
    };
    this.red = new RedDeMentira(caracter);
    this.red.desvio = (_metodo, _params, aparato) => ((this.sinRed.get(aparato) ?? 0) > this.red.reloj.ahora() ? "corte" : undefined);
    const gasta = entre(0, 0, 0.02, 0.1);
    const graba = entre(0, 0, 0.3);
    const mete = entre(0, 0, 0.05);
    const nodos = entre(0, 0, 0.05);
    const corta = entre(0, 0, 0.01, 0.03);
    this.red.alCerrar = () => {
      for (const a of this.aparatos) {
        if (this.pasa(gasta)) {
          this.red.gastarSecuencia(a.quien.cuenta);
          this.contar("la cuenta mandó otra cosa");
        }
        if (this.pasa(corta)) {
          this.sinRed.set(a.nombre, this.red.reloj.ahora() + (this.azar() < 0.2 ? 400_000 : 60_000) * this.azar());
          this.contar("un rato sin red");
        }
        if (this.pasa(mete)) this.meterElMismo(a);
      }
      if (this.pasa(graba)) this.grabarDeAfuera();
      if (this.pasa(nodos)) {
        const bloques = this.azar() < 0.1 ? 40 : Math.floor(this.azar() * 4);
        this.atrasoMayor = Math.max(this.atrasoMayor, bloques);
        this.red.atrasar(this.azar() < 0.5 ? "uno" : "dos", bloques);
        this.contar("un nodo cambió de atraso");
      }
    };
  }

  pasa(p: number): boolean {
    return p > 0 && this.azar() < p;
  }
  hasta(n: number): number {
    return Math.floor(this.azar() * n);
  }
  contar(que: string): void {
    this.veces.set(que, (this.veces.get(que) ?? 0) + 1);
    this.anotar(que);
  }
  private anotar(que: string): void {
    this.diario.push(`${Math.floor(this.red.reloj.ahora() / 1000) - AHORA / 1000} ${que}`);
  }
  private dormir(s: number): Promise<void> {
    return this.red.reloj.dormir(s * 1000);
  }
  private exigir(vale: unknown, que: string): asserts vale {
    if (!vale) throw new Error(que);
  }

  aparato(nombre: string, cuenta: string, evento: Aparato["e"]): Aparato {
    const antes = async (): Promise<void> => {
      await this.dormir(this.azar() < 0.1 ? this.azar() * 260 : this.azar() * 3);
      this.firmo.set(nombre, this.red.reloj.ahora());
      this.anotar(`${nombre} firma`);
    };
    const quien = firmanteDeMentira(cuenta, { aMano: this.pasa(0.2), antes });
    const a = new Aparato(this.red, nombre, quien, evento);
    this.aparatos = [...this.aparatos.filter((x) => x.nombre !== nombre), a];
    return a;
  }

  /* ----------------------------------------------------------- lo que hacen los demás */

  /** El mismo pedido, con los mismos argumentos, entra en otra transacción mientras la propia espera su bloque. */
  private meterElMismo(a: Aparato): void {
    const p = a.e.pedido;
    const plan = p?.plan;
    const anterior = a.enLaRed?.batches[(plan?.tanda ?? 0) - 2];
    if (p?.tipo !== "sellar" || p.hash === undefined || !this.red.espera(p.hash) || plan === undefined || !anterior) return;
    const args = { ...plan.sello, by: a.quien.cuenta, batch: plan.tanda, validUntil: BigInt(p.horaLimite), prevSignature: firmaDe(anterior.round).entera };
    if (this.red.ejecutar({ metodo: "seal", id: numeroDelEvento(a.e), args }, `de-otra-${p.hash}`) === null) this.contar("el mismo pedido entró en otra transacción");
  }
  /** Otra cuenta graba la última tanda. */
  private grabarDeAfuera(): void {
    const [a] = this.aparatos;
    const ev = a?.enLaRed;
    const t = ev?.batches[ev.batches.length - 1];
    if (!a || !t || t.selected !== null || BigInt(this.red.hora()) < roundTimeOf(t.round)) return;
    const args = { batch: t.batch, signature: firmaDe(t.round).entera };
    if (this.red.ejecutar({ metodo: "draw", id: numeroDelEvento(a.e), args }, "de-la-sorteadora") === null) this.contar("grabó otra cuenta");
  }

  /* ----------------------------------------------------------------- un toque */

  /** Hace algo, y quizás la página se cierra en el medio. Entonces devuelve undefined. */
  private async quizasSeCierra<T>(a: Aparato, hacer: () => Promise<T>): Promise<T | undefined> {
    const que = hacer();
    if (!this.pasa(0.12) || releerEvento(a.e, a.almacen) === null) return que;
    const cierra = this.dormir(this.azar() < 0.7 ? this.azar() * 12 : this.azar() * 200).then(() => "cierra" as const);
    const listo = await Promise.race([que.then((valor) => ({ valor })), cierra]);
    if (listo !== "cierra") return listo.valor;
    a.recargar();
    this.contar("se cerró la página");
    return undefined;
  }

  /** Vuelve hasta saber cómo terminó el sello o el cierre que quedó guardado. Null si al volver no había ninguno pendiente. */
  private async averiguar(a: Aparato): Promise<FinDeSeguir | null> {
    for (let i = 0; i < 400; i++) {
      await this.dormir(this.azar() * 20);
      const r = await this.quizasSeCierra(a, () => a.seguir());
      if (r === undefined || r?.fin.estado === "no-se-sabe") continue;
      // Puede haber quedado una grabación: si terminó, no dice nada del sello.
      return r === null || r.tipo === "grabar" ? null : r.fin;
    }
    throw new Error("no se pudo saber cómo terminó");
  }

  /** Toca Sortear, sigue hasta el final y compara lo que se dijo con lo que pasó. */
  async tocar(a: Aparato, plan: PlanDeLaTanda): Promise<Final> {
    this.toques++;
    const quien = a.quien as FirmanteDeMentira;
    const antes = quien.sellos.length;
    // Una firma que se demoró puede llegar recién ahora, y ser la misma que ya entró en un toque anterior.
    const yaEstaban = new Set([...this.red.txs.values()].filter((t) => t.bien).map((t) => t.hash));
    let fin: FinDelSello | FinDeSeguir | null | undefined = await this.quizasSeCierra(a, () => sellarTanda(a.cuaderno, plan, a.medios));
    if (fin?.estado === "no-se-sabe") this.contar("no se sabe");
    if (fin === undefined || fin.estado === "no-se-sabe") fin = await this.averiguar(a);
    // Al volver no había nada pendiente: o se llegó a anotar, o no se llegó a mandar.
    const estado = fin?.estado ?? (a.e.tandas.length >= plan.tanda ? "entro" : "no-entro");
    // Lo que se firmó y no salió, porque la página se cerró antes, no es un sello mandado.
    const mias = [...new Set(quien.sellos.slice(antes))].filter((h) => !yaEstaban.has(h) && this.red.mandadas.get(a.nombre)?.has(h));
    this.anotar(`${a.nombre}: tanda ${plan.tanda}, ${estado}`);
    const enLaRed = a.enLaRed?.batches[plan.tanda - 1];
    const buenas = mias.filter((h) => this.red.txs.get(h)?.bien === true);
    this.exigir(buenas.length <= 1, "entraron dos sellos de un mismo toque");
    this.contar(estado);
    if (fin && "motivo" in fin) this.contar(`no-entro: ${fin.motivo}`);

    if (estado === "entro") {
      const t = a.e.tandas[plan.tanda - 1];
      this.exigir(t && enLaRed, "se anunció un sello que la red no tiene");
      // Uno que la red rechazó sin tomarlo se puede armar igual en el toque siguiente, y es la misma transacción.
      this.perdidas.delete(t.sello.hash);
      const tx = this.red.txs.get(t.sello.hash);
      this.exigir(mias.includes(t.sello.hash) ? tx?.bien : t.sello.hash.startsWith("de-otra-") || tx?.bien, "se anunció la transacción que no era");
      this.exigir(t.ronda === String(enLaRed.round) && t.cantidad === enLaRed.count && enLaRed.by === quien.cuenta && enLaRed.program === plan.sello.program, "la tanda anotada no es la de la red");
      this.exigir(enLaRed.absentOfPrevious.join() === plan.ausencias.join() && enLaRed.retire.join() === plan.sello.retire.join(), "se sellaron otras ausencias u otros retiros");
      this.exigir(t.sello.hora !== undefined && enLaRed.round === onDemandRound(BigInt(t.sello.hora), plan.sello.when.now), "la hora anotada no es la del bloque del sello");
      this.exigir(a.e.apertura?.sala !== undefined && a.e.apertura.abiertoA !== undefined, "falta el número de sala o la hora de la apertura");
      this.exigir(a.e.pedido === null || a.e.pedido.tipo === "grabar", "quedó un pedido que ya terminó");
      this.medir(a, t.sello.bloque ?? 0);
      return "entro";
    }
    // Con internet a los tirones puede no llegar a saberse de quién es la tanda que ya está: no se anuncia, y tampoco se da por perdida.
    if (estado === "otro-aparato" || estado === "no-cuadra") {
      this.exigir(enLaRed && buenas.length === 0, "se dijo que era de otro aparato y era propio");
      this.exigir(a.e.tandas.length < plan.tanda && a.e.pedido === null, "quedó anotada una tanda de otro");
      return "otro-aparato";
    }
    this.exigir(estado === "no-entro", `terminó en ${estado}`);
    this.exigir(buenas.length === 0, "se dijo que no entró, y entró");
    this.exigir(a.e.tandas.length < plan.tanda && (a.e.pedido === null || a.e.pedido.tipo === "grabar"), "se dijo que no entró y quedó algo anotado");
    for (const h of mias) this.perdidas.add(h);
    if (fin && "motivo" in fin) {
      this.exigir(["vencida", "sin-red", "no-salio", "sin-firma", "rechazado"].includes(fin.motivo), `no entró por ${fin.motivo}`);
      // Lo único que puede decir el contrato es que se hizo tarde: para este pedido, o para el evento.
      this.exigir(!/Error\(Contract, #(?!1[67]\))/.test(String(fin.error)), `el contrato rechazó un pedido que valía: ${String(fin.error)}`);
    }
    const ultima = mias[mias.length - 1];
    const murio = ultima === undefined ? null : this.red.murioEn(ultima);
    // Si se esperó una firma que no llegó, esa espera no es de la red.
    if (murio !== null && !(fin && "motivo" in fin && fin.motivo === "sin-firma")) this.medir(a, murio);
    return "no-entro";
  }

  /** Desde que se pudo ver en qué bloque se decidió, con la red andando, hay que decirlo pronto. */
  private medir(a: Aparato, bloque: number): void {
    // Con la página cerrada o una firma a mano en el medio, la espera no es del envío.
    if (a.recargas > 0 || a.quien.aMano) return;
    const decidido = this.red.cerroA(Math.min(bloque + this.atrasoMayor, this.red.ultimo));
    const espera = (this.red.reloj.ahora() - Math.max(decidido, this.firmo.get(a.nombre) ?? 0, this.red.ultimoCorte.get(a.nombre) ?? 0)) / 1000;
    this.peorEspera = Math.max(this.peorEspera, espera);
    this.exigir(espera <= ESPERA_MAXIMA_S, `se esperaron ${Math.round(espera)} s por algo que ya estaba decidido`);
  }

  /* ----------------------------------------------------------------- la noche */

  private async sumarGente(a: Aparato, cuantos: number): Promise<void> {
    const nuevos = Array.from({ length: cuantos }, () => `Persona ${++this.nombres}`);
    await a.escribir([...a.e.lista.map((l) => l.nombre), ...a.e.llegadas, ...nuevos]);
  }

  /** El plan de la tanda que sigue, sumando gente o premios si hacen falta. */
  private async planear(a: Aparato): Promise<PlanDeLaTanda> {
    for (;;) {
      const faltan = premiosQueFaltan(a.e);
      if (faltan.length === 0) {
        await a.cuaderno.cambiar((e) => sumarPremio(e, "Taza", "es"));
        continue;
      }
      const premios = faltan.slice(0, 1 + this.hasta(3)).map((x) => x.numero);
      const pide: Pide = { premios, ...(this.pasa(0.3) ? { suplentes: this.hasta(4) } : {}) };
      const r = planDeLaTanda(a.e, { ...pide, huellaDeLosQueLlegan: huellaDeLosQueLlegan(a.e) });
      if (r.ok) return r.plan;
      this.exigir(r.freno === "faltan-personas", `el plan no sale: ${r.freno}`);
      await this.sumarGente(a, 6);
    }
  }

  /** Sale el número, se muestran los premios y quizás falta alguien. */
  private async mostrar(a: Aparato): Promise<void> {
    await a.sale();
    const t = ultimaTanda(a.e);
    const enLaRed = a.enLaRed?.batches[(t?.tanda ?? 0) - 1];
    this.exigir(t?.elegidas && enLaRed, "no salió el número");
    if (enLaRed.selected !== null) this.exigir(enLaRed.selected.join() === t.elegidas.join(), "la red eligió a otros");
    while (this.pasa(0.3)) {
      const libres = (resultadoDe(a.e, t.tanda)?.lugares ?? []).flatMap((lugar, i) => (lugar === null ? [] : [i]));
      const cual = libres[this.hasta(libres.length)];
      if (cual === undefined) break;
      await a.cuaderno.cambiar((e) => noEsta(e, cual));
    }
    if (this.pasa(0.4)) await this.sumarGente(a, 1 + this.hasta(3));
    await this.dormir(this.azar() * 60);
  }

  async jugar(): Promise<Noche> {
    const cuantas = this.azar() < 0.15 ? 20 : 1 + this.hasta(8);
    const conCelular = this.pasa(0.4);
    // El celular entra con su propia cuenta, o con la misma que la compu.
    const cuentaDelCelular = this.pasa(0.3) ? "organizadora" : "celular";
    const organizadora = firmanteDeMentira("organizadora");
    const anotadas = conCelular && cuentaDelCelular === "celular" ? [firmanteDeMentira("celular")] : [];
    for (const f of [organizadora, ...anotadas]) this.red.crearCuenta(f.cuenta);
    const evento = eventoDe(organizadora, ["Tele", "Bici", "Taza", "Gorra", "Libro", "Mate"], anotadas, bytes32(1 + this.hasta(2 ** 31)));
    let a = this.aparato("compu", "organizadora", evento);
    let firmas = 0;
    await this.sumarGente(a, 4 + this.hasta(30));
    while (a.e.tandas.length < cuantas && dentroDelPlazo(a.e, this.red.hora() + 600)) {
      const n = a.e.tandas.length + 1;
      this.exigir((a.enLaRed?.batches.length ?? 0) === n - 1, "la red tiene una tanda que este aparato no conoce");
      let otro: Aparato | null = null;
      if (conCelular && n > 1 && this.pasa(0.4)) {
        otro = this.aparato("celular", cuentaDelCelular, { ...(JSON.parse(JSON.stringify(a.e)) as Aparato["e"]), revision: 0, pedido: null });
        await otro.cuaderno.cambiar((e) => ({ ...e }));
        if (this.pasa(0.5)) await otro.cuaderno.cambiar((e) => noEsta(e, 0) ?? e);
      }
      let final: Final = "no-entro";
      let ganoElOtro = false;
      for (let toque = 0; final === "no-entro" && !ganoElOtro; toque++) {
        this.exigir(toque < TOQUES_POR_TANDA, "la noche quedó trabada");
        // La grabación de la anterior, a veces en camino cuando se toca Sortear.
        if (n > 1 && a.e.tandas[n - 2]?.grabada === false && this.pasa(0.5)) {
          this.contar("grabando");
          const grabacion = a.grabar();
          if (this.pasa(0.3)) {
            const g = await grabacion;
            this.contar(`grabar: ${g.estado}`);
            if (g.estado === "entro") this.exigir(g.elegidas.join() === a.e.tandas[n - 2]?.elegidas?.join(), "se grabaron otros elegidos");
          } else await this.dormir(this.azar() * 12);
        }
        const planA = await this.planear(a);
        if (otro) {
          this.contar("dos aparatos a la vez");
          const planB = await this.planear(otro);
          const con = otro;
          const [enA, enB] = await Promise.all([this.dormir(this.azar() * 6).then(() => this.tocar(a, planA)), this.dormir(this.azar() * 6).then(() => this.tocar(con, planB))]);
          final = enA;
          ganoElOtro = enB === "entro" && enA !== "entro";
          this.exigir(final !== "otro-aparato" || enB === "entro", "los dos dicen que fue el otro");
          this.exigir(enB !== "otro-aparato" || enA === "entro", "el otro dice que fue este, y no");
        } else {
          final = await this.tocar(a, planA);
          this.exigir(final !== "otro-aparato", "con un solo aparato no hay otro");
        }
      }
      if (ganoElOtro && otro) {
        // La compu se pone al día con lo que selló el celular, y sigue ella.
        firmas += (a.quien as FirmanteDeMentira).firmadas.length;
        a.apagar();
        a = this.aparato("compu", "organizadora", { ...(JSON.parse(JSON.stringify(otro.e)) as Aparato["e"]), revision: 0 });
        await a.cuaderno.cambiar((e) => ({ ...e }));
      }
      await this.mostrar(a);
    }
    await this.terminarLaNoche(a);
    firmas += (a.quien as FirmanteDeMentira).firmadas.length;
    return { tandas: a.e.tandas.length, toques: this.toques, firmas, veces: this.veces, peorEspera: this.peorEspera };
  }

  private async terminarLaNoche(a: Aparato): Promise<void> {
    const ausencias = (resultadoDe(a.e, a.e.tandas.length)?.ausencias ?? []).map((x) => x.lugar);
    for (let toque = 0; a.e.cierre === null; toque++) {
      this.exigir(toque < TOQUES_POR_TANDA, "no se pudo cerrar");
      const fin = (await this.quizasSeCierra(a, () => a.cerrar())) ?? (await this.averiguar(a));
      if (fin?.estado === "no-se-sabe") await this.averiguar(a);
      this.exigir(fin?.estado !== "otro-aparato" && fin?.estado !== "no-cuadra", `el cierre terminó en ${fin?.estado}`);
    }
    // Un rato más, por si algo que se dio por perdido seguía dando vueltas.
    await this.dormir(600);
    const ev = a.enLaRed;
    this.exigir(ev?.isClosed && ev.batches.length === a.e.tandas.length, "la red y el aparato no cuentan las mismas tandas");
    const ultima = ev.batches[ev.batches.length - 1];
    const declaradas = ultima?.absent ?? [];
    this.exigir(declaradas.join() === ausencias.join(), "se cerró con otras ausencias");
    this.exigir(resolveAbsences(ultima?.prizes ?? 0, ultima?.alternates ?? 0, declaradas) !== null, "el cierre lleva ausencias que no valen");
    for (const [i, t] of a.e.tandas.entries()) {
      this.exigir(ev.batches[i]?.round === BigInt(t.ronda), `la tanda ${i + 1} no es la de la red`);
      if (ev.batches[i]?.selected) this.exigir(ev.batches[i].selected.join() === t.elegidas?.join(), `la tanda ${i + 1} tiene otros elegidos`);
    }
    for (const h of this.perdidas) this.exigir(this.red.txs.get(h)?.bien !== true, "entró un pedido que se había dado por perdido");
    const selladas = [...this.red.txs.values()].filter((t) => t.bien && (t.llamada.metodo === "open" || t.llamada.metodo === "seal")).length;
    this.exigir(selladas + (this.veces.get("el mismo pedido entró en otra transacción") ?? 0) === a.e.tandas.length, "hay sellos de más en la red");
    this.exigir(JSON.stringify(releerEvento(a.e, a.almacen)) === JSON.stringify(a.e), "lo guardado no es lo que se ve");
  }
}

/** Juega una noche. `usar` pone la red de mentira en lugar de la de verdad. */
export async function nocheAlAzar(semilla: string, usar: (red: RedDeMentira) => void): Promise<Noche> {
  const mesa = new Mesa(semilla);
  usar(mesa.red);
  try {
    return await mesa.red.reloj.correr(mesa.jugar(), 100 * 3_600_000);
  } catch (e) {
    throw new Error(`semilla ${semilla}: ${e instanceof Error ? e.message : String(e)}\n${mesa.diario.slice(-40).join("\n")}`, { cause: e });
  }
}
