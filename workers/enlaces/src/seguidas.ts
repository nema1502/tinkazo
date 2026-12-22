/**
 * La memoria de un segundo para la pizarra de una noche (#751).
 *
 * Con dos mil celulares leyendo cada tres segundos, al objeto que guarda el enlace le llegaban cerca de 670 lecturas por segundo, y
 * aguanta unas mil. Con esto le llega cerca de una por segundo desde cada lugar donde corre el servicio: las demás salen de acá. Un
 * celular puede leer algo de hace un segundo, y no pasa nada: la pizarra dice a qué hora empieza cada juego, con varios de ventaja.
 *
 * Vale solo para las lecturas que traen su marca (`presentes.ts`). Todas las demás van al objeto, como siempre.
 *
 * Las marcas de quienes leyeron de la memoria se guardan y viajan con la próxima lectura al objeto. Nunca se comparte una promesa entre
 * dos pedidos, que en Workers no se puede: mientras uno va a buscar lo nuevo, los otros reciben lo que hay, un ratito más.
 */

/** Lo que vive una lectura. */
export const VIVE_LECTURA_MS = 1_000;
/** Y lo que se estira, como mucho, mientras otro pedido trae la nueva. */
export const ESTIRA_MS = 300;
/** Cuántos enlaces se recuerdan a la vez, y cuántas marcas esperan por cada uno. */
export const ENLACES_EN_MEMORIA = 32;
export const MARCAS_ESPERANDO = 5_000;
/** Una marca que esperó más que esto no viaja: su celular ya volvió a leer, o se fue. */
export const ESPERA_MARCA_MS = 30_000;

export class Seguidas<T> {
  private lecturas = new Map<string, { valor: T; vence: number; trayendo: number }>();
  private marcas = new Map<string, Map<string, number>>();

  constructor(
    private readonly vive = VIVE_LECTURA_MS,
    private readonly estira = ESTIRA_MS,
    private readonly caben = ENLACES_EN_MEMORIA,
  ) {}

  anotar(id: string, marca: string, ahora: number): void {
    let de = this.marcas.get(id);
    if (!de) {
      if (this.marcas.size >= this.caben) this.marcas.delete(this.marcas.keys().next().value as string);
      this.marcas.set(id, (de = new Map()));
    }
    if (de.has(marca) || de.size < MARCAS_ESPERANDO) de.set(marca, ahora);
  }

  /** Las marcas que esperan, para llevarlas al objeto. */
  llevar(id: string, ahora: number): string[] {
    const de = this.marcas.get(id);
    this.marcas.delete(id);
    return de ? [...de].filter(([, t]) => ahora - t <= ESPERA_MARCA_MS).map(([m]) => m) : [];
  }

  /** Lo leído hace un momento, o null: a este pedido le toca ir a buscarlo. */
  leer(id: string, ahora: number): T | null {
    const l = this.lecturas.get(id);
    if (!l) return null;
    if (ahora < l.vence) return l.valor;
    if (ahora < l.trayendo && ahora < l.vence + this.estira) return l.valor;
    l.trayendo = ahora + this.estira;
    return null;
  }

  guardar(id: string, valor: T, ahora: number): void {
    this.lecturas.delete(id);
    if (this.lecturas.size >= this.caben) this.lecturas.delete(this.lecturas.keys().next().value as string);
    this.lecturas.set(id, { valor, vence: ahora + this.vive, trayendo: 0 });
  }

  olvidar(id: string): void {
    this.lecturas.delete(id);
  }
}
