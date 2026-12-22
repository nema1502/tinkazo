/**
 * Los frenos por hora de la llave de quien organiza, en la memoria de quien los usa: el de los desafíos, en cada nodo del Worker
 * (`index-llave.ts`), y el de sellar, en el objeto (`sellar.ts`). Ninguno escribe nada ni guarda una dirección tal cual. Un
 * reinicio los vacía: son una defensa contra el abuso grueso, y lo que cuida la plata de verdad son los topes de la base.
 */
import { grupoDeIp } from "../config";

/** Cuántas claves recuerda un freno como mucho (unos pocos MB): pasado esto, olvida la que empezó su hora primero. */
export const FRENO_IP_MAX = 10_000;
const HORA_MS = 3_600_000;
/** Cada cuánto, como mucho, el freno saca las claves cuya hora ya terminó. */
const BARRIDO_MS = 60_000;

/**
 * Pedidos por clave en una ventana de una hora desde el primero. El mapa queda en el orden en que empezó cada ventana (una
 * ventana nueva sale y vuelve a entrar al final) y todas duran lo mismo, así que lo más viejo está siempre al principio: el tope
 * saca de ahí sin recorrer nada, y el barrido, a lo sumo una vez por minuto, saca las vencidas desde el principio y para en la
 * primera que sigue viva.
 */
export class FrenoPorHora {
  private readonly cuentas = new Map<string, { n: number; vence: number }>();
  private proximoBarrido = 0;

  constructor(
    private readonly max: number = FRENO_IP_MAX,
    private readonly ventanaMs: number = HORA_MS,
  ) {}

  /** Cuántas claves recuerda ahora. */
  get recordados(): number {
    return this.cuentas.size;
  }

  /** Olvida todas las claves. Lo usan las pruebas para arrancar de cero. */
  reiniciar(): void {
    this.cuentas.clear();
    this.proximoBarrido = 0;
  }

  /** Anota un pedido; null si puede seguir o, pasado `tope`, hasta cuándo queda frenado (ms). */
  toca(clave: string, tope: number, ahora: number): number | null {
    this.barrer(ahora);
    const f = this.cuentas.get(clave);
    if (f && f.vence > ahora) {
      f.n += 1;
      return f.n <= tope ? null : f.vence;
    }
    if (f) this.cuentas.delete(clave);
    while (this.cuentas.size >= this.max) {
      const masVieja = this.cuentas.keys().next();
      if (masVieja.done) break;
      this.cuentas.delete(masVieja.value);
    }
    this.cuentas.set(clave, { n: 1, vence: ahora + this.ventanaMs });
    return null;
  }

  /**
   * Sin anotar nada: hasta cuándo (ms) un pedido más de esta clave pasaría de `tope`, o null si todavía pasa. Es lo que contestaría
   * `toca`, sin contar el pedido: sirve para mirar un freno antes de hacer el trabajo que cuenta.
   */
  lleno(clave: string, tope: number, ahora: number): number | null {
    const f = this.cuentas.get(clave);
    return f && f.vence > ahora && f.n >= tope ? f.vence : null;
  }

  private barrer(ahora: number): void {
    if (ahora < this.proximoBarrido) return;
    this.proximoBarrido = ahora + BARRIDO_MS;
    for (const [k, v] of this.cuentas) {
      if (v.vence > ahora) break;
      this.cuentas.delete(k);
    }
  }
}

/** El mismo freno con una dirección por clave: cuenta por su grupo (la IPv4 o el bloque /64), nunca por la dirección tal cual. */
export class FrenoPorIp extends FrenoPorHora {
  override toca(ip: string, tope: number, ahora: number): number | null {
    return super.toca(grupoDeIp(ip), tope, ahora);
  }

  override lleno(ip: string, tope: number, ahora: number): number | null {
    return super.lleno(grupoDeIp(ip), tope, ahora);
  }
}

/** Qué freno de sellar está lleno, y hasta cuándo (ms). */
export type FrenadoAlSellar = { que: "persona" | "conexion"; hasta: number };

/**
 * El freno de sellar: pedidos con una firma buena por persona y por conexión en una hora. Cuenta solo lo que está por costar
 * llamadas a la red, así que nadie le gasta el lugar a una persona sin su passkey. La persona va primero, y lo que ella ya no
 * puede pedir no cuenta para su conexión: una sola persona nunca deja sin lugar a una sala que sale toda por la misma dirección.
 */
export class FrenoDeSellar {
  private readonly personas = new FrenoPorHora();
  private readonly conexiones = new FrenoPorIp();

  toca(p: { persona: string; ip: string }, topes: { persona: number; grupo: number }, ahora: number): FrenadoAlSellar | null {
    const persona = this.personas.toca(p.persona, topes.persona, ahora);
    if (persona !== null) return { que: "persona", hasta: persona };
    const conexion = this.conexiones.toca(p.ip, topes.grupo, ahora);
    return conexion === null ? null : { que: "conexion", hasta: conexion };
  }
}
