/**
 * Una sola fila de envíos por cuenta. La red admite una transacción por cuenta y por bloque, y las numera de a una: dos envíos a
 * la vez de la misma cuenta se estorban, y el segundo se cae con el número ya usado.
 *
 * La fila es para no estorbarse, no para la seguridad. Que nunca haya dos sellos lo cuidan el contrato y la regla de `mandar.ts`
 * de volver a armar solo con el número que sigue. Por eso, si otra pestaña no suelta el turno, se sigue igual.
 *
 * Grabar cede: quien toca Sortear no espera a que se guarde lo anterior, porque el sello también lo guarda (docs/protocolo-v3.md
 * §4.3). Al llegar un sello o un cierre, la grabación que no se mandó se suelta, y la que se mandó espera apenas a ver cómo terminó.
 */

export interface Turno {
  /** Llegó algo que no espera: hay que terminar y soltar. */
  readonly cortado: boolean;
  /** Se cumple cuando eso pasa. */
  readonly alCortar: Promise<void>;
}

interface Puesto extends Turno {
  readonly cede: boolean;
  readonly fin: Promise<void>;
  cortar(): void;
  terminar(): void;
}

function nuevoPuesto(cede: boolean): Puesto {
  let cortado = false;
  let avisar = (): void => undefined;
  let terminar = (): void => undefined;
  const alCortar = new Promise<void>((listo) => (avisar = listo));
  const fin = new Promise<void>((listo) => (terminar = listo));
  return {
    cede,
    alCortar,
    fin,
    get cortado() {
      return cortado;
    },
    cortar() {
      cortado = true;
      avisar();
    },
    terminar: () => terminar(),
  };
}

/** Los turnos entre pestañas del navegador, o null si no los tiene. */
export type Turnos = Pick<LockManager, "request">;
const turnosDelNavegador = (): Turnos | null => {
  const locks = typeof navigator === "undefined" ? undefined : (navigator as { readonly locks?: Turnos }).locks;
  return typeof locks?.request === "function" ? locks : null;
};

/** Cuánto se espera a otra pestaña antes de seguir sin el turno. */
const ESPERA_ENTRE_PESTANAS_MS = 8_000;

export class Fila {
  private readonly colas = new Map<string, Puesto[]>();

  constructor(
    private readonly turnos: Turnos | null = turnosDelNavegador(),
    private readonly esperaMs: number = ESPERA_ENTRE_PESTANAS_MS,
  ) {}

  /** Hace algo cuando le toca. Lo que no cede corta lo que cede, esté esperando o ya empezado, y avisa que hay que esperar a que suelte. */
  async pasar<T>(cuenta: string, cede: boolean, hacer: (turno: Turno) => Promise<T>, alCortarOtro: () => void = () => undefined): Promise<T> {
    const cola = this.colas.get(cuenta) ?? [];
    this.colas.set(cuenta, cola);
    const cortados = cede ? [] : cola.filter((p) => p.cede);
    for (const p of cortados) p.cortar();
    if (cortados.length > 0) alCortarOtro();
    const anterior = cola[cola.length - 1]?.fin;
    const puesto = nuevoPuesto(cede);
    cola.push(puesto);
    try {
      await anterior;
      return await this.entrePestanas(`tinkazo.envios.${cuenta}`, () => hacer(puesto));
    } finally {
      puesto.terminar();
      cola.splice(cola.indexOf(puesto), 1);
      if (cola.length === 0) this.colas.delete(cuenta);
    }
  }

  private async entrePestanas<T>(nombre: string, hacer: () => Promise<T>): Promise<T> {
    if (this.turnos === null) return hacer();
    const control = new AbortController();
    const reloj = setTimeout(() => control.abort(), this.esperaMs);
    let empezo = false;
    let salteado = false;
    let hecho: { readonly valor: T } | undefined;
    try {
      await this.turnos.request(nombre, { signal: control.signal }, async () => {
        // El turno puede llegar justo cuando se dejó de esperar.
        if (salteado) return;
        empezo = true;
        clearTimeout(reloj);
        hecho = { valor: await hacer() };
      });
    } catch (e) {
      if (empezo) throw e;
    } finally {
      clearTimeout(reloj);
    }
    if (hecho) return hecho.valor;
    salteado = true;
    return hacer();
  }
}

/** La fila de esta página. */
export const filaDeEnvios = new Fila();
