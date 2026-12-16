/**
 * El desplegador propio de la red (decisión 3 del diseño): el origen de las creaciones de cuentas (y después, del
 * mantenimiento), con solo su reserva. Toda comisión la paga la patrocinadora con su aumento de comisión.
 *
 * Su secuencia es una sola, y la red guarda una sola transacción pendiente por cuenta de origen: dos creaciones a la vez
 * chocarían. Por eso todo lo que manda pasa por su cerrojo (`tomar`), como la sorteadora: libre, lo toma y corre; ocupado,
 * dice que no en el acto y no encola nada (la ruta contesta 503 `ocupado` y el sitio repite el mismo pedido). Queda tomado
 * hasta que termina lo que corre y lo que retuvo (`retener`: la espera a que lo mandado entre o venza).
 *
 * El cerrojo vive en la memoria del objeto, que se puede reiniciar. Para que un reinicio no lo suelte mientras una creación
 * mandada todavía puede entrar, también lo mira en la base (`ocupadoEnLaBase`, de `crear.ts`): una cuenta `creando` cuya
 * interna todavía puede entrar. Si esa lectura falla, cuenta como ocupado: ante la duda no se arma otra con la misma secuencia.
 *
 * El mismo cerrojo (`Cerrojo`) lo usan las selladoras (`selladoras.ts`, paquete D): una cuenta de origen, una sola transacción
 * en el aire. Y la renta de las cuentas (`renta.ts`, paquete G), con un cerrojo propio sobre su propia cuenta de origen
 * (`CUENTA_RENTA`): nunca toma el del desplegador, así una creación de cuenta nunca espera por ella.
 *
 * Firma con `CLAVE_DESPLEGADOR`, la maestra de peso 1 (el firmante frío de peso 2 queda fuera del Worker): quien arma el
 * firmante lee la semilla y no la guarda. La secuencia no se recuerda: se lee de la red cada vez que se arma una creación.
 */
import type { Transaction } from "@stellar/stellar-sdk/base";
import type { Firmante } from "../servicio";

export interface OpcionesDesplegador {
  /** La cuenta G del desplegador: la de la fila de la red (o la de la corrida local en la red de prueba). */
  cuenta: string;
  /** La llave del desplegador (`CLAVE_DESPLEGADOR`). Su clave pública tiene que ser la cuenta. */
  firmante: Firmante;
  /** Si una creación mandada antes (quizás antes de un reinicio) todavía puede entrar. Si lanza, cuenta como ocupado. */
  ocupadoEnLaBase?: () => boolean;
}

const hex = (b: Uint8Array): string => Array.from(b, (n) => n.toString(16).padStart(2, "0")).join("");

/**
 * El cerrojo de una cuenta de origen del portero: una sola cosa a la vez, mirado en la memoria y, por si el objeto se reinició,
 * en la base (`ocupadoEnLaBase`; si lanza, cuenta como ocupado). Firma con su firmante, que no tiene por qué ser la maestra de
 * la cuenta (en las selladoras es una llave agregada como firmante).
 */
export class Cerrojo {
  private ocupacion: { desde: number; fin: Promise<void> } | null = null;

  constructor(
    private readonly c: { cuenta: string; firmante: Firmante; ocupadoEnLaBase?: () => boolean },
  ) {}

  get cuenta(): string {
    return this.c.cuenta;
  }

  /** Si está tomado en la memoria o si la base dice que lo que mandó todavía puede entrar. */
  ocupado(): boolean {
    if (this.ocupacion) return true;
    try {
      return this.c.ocupadoEnLaBase?.() ?? false;
    } catch {
      return true;
    }
  }

  /** Desde cuándo está tomado en la memoria (la hora de quien lo tomó), o null. */
  tomadoDesde(): number | null {
    return this.ocupacion?.desde ?? null;
  }

  /**
   * Toma el cerrojo y corre `fn`, o null en el acto si está ocupado (no corre nada ni encola). Mirar y tomar es una sola jugada,
   * sin await en el medio: dos pedidos a la vez no entran los dos. Se suelta cuando terminan `fn` y lo que retuvo, salgan bien
   * o mal.
   */
  tomar<T>(desde: number, fn: (retener: (p: Promise<unknown>) => void) => Promise<T>): Promise<T> | null {
    if (this.ocupado()) return null;
    let soltar!: () => void;
    const fin = new Promise<void>((r) => {
      soltar = r;
    });
    this.ocupacion = { desde, fin };
    let retenida: Promise<unknown> = Promise.resolve();
    const trabajo = (async () => fn((p) => (retenida = p)))();
    const terminar = (): void => {
      if (this.ocupacion?.fin === fin) this.ocupacion = null;
      soltar();
    };
    trabajo
      .then(
        () => retenida,
        () => retenida,
      )
      .then(terminar, terminar);
    return trabajo;
  }

  /** Se cumple cuando el cerrojo de la memoria queda libre, enseguida si ya lo está. Nunca falla. */
  libre(): Promise<void> {
    return this.ocupacion?.fin ?? Promise.resolve();
  }

  /** Firma la interna con la llave del cerrojo. Devuelve el XDR firmado y su hash en hexadecimal. */
  async firmar(tx: Transaction): Promise<{ xdr: string; hash: string }> {
    const h = tx.hash();
    const firma = await this.c.firmante.firmar(h);
    tx.addSignature(this.c.firmante.clavePublica, btoa(String.fromCharCode(...firma)));
    return { xdr: tx.toXDR(), hash: hex(h) };
  }
}

/** El desplegador: un cerrojo cuya llave es la maestra de su propia cuenta. */
export class Desplegador extends Cerrojo {
  constructor(o: OpcionesDesplegador) {
    if (o.firmante.clavePublica !== o.cuenta) throw new Error("desplegador-firmante");
    super(o);
  }
}
