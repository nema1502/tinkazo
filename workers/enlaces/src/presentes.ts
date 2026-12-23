/**
 * Cuántos ya entraron: cuántos celulares están leyendo un enlace que cambia, sin saber de quién es ninguno (#751).
 *
 * Cada celular elige al azar una marca para esa noche y la manda con cada lectura. Acá se juntan las marcas distintas de la última
 * hora, en la memoria del objeto que guarda el enlace: no se escribe nada, no se anota ninguna dirección y la marca no dice nada
 * de nadie. Si el objeto se apaga se pierde todo, y el número se rehace solo con las lecturas que siguen, que son cada tres segundos.
 *
 * Es una guía para saber cuándo arrancar y no una prueba: quien tiene el enlace puede inventar marcas. Por eso hay un tope por enlace
 * y otro para todos, y nada del sorteo depende de este número.
 */

/** Una marca: 12 letras y números al azar. */
export const ES_MARCA = /^[0-9A-Za-z]{12}$/;
/**
 * Sin leer en este rato, ese celular ya no cuenta. Con la pantalla apagada un celular no lee, y su dueño sigue en la sala esperando que
 * arranque: con un rato corto, el número bajaba solo mientras la gente esperaba.
 */
export const CUENTA_MS = 60 * 60_000;
/** Lo más que se cuenta en un enlace, y en todos los de un objeto. */
export const MARCAS_POR_ENLACE = 5_000;
export const MARCAS_EN_TOTAL = 40_000;

export class Presentes {
  private enlaces = new Map<string, Map<string, number>>();
  private total = 0;

  constructor(private readonly topes = { porEnlace: MARCAS_POR_ENLACE, enTotal: MARCAS_EN_TOTAL }) {}

  sumar(id: string, marcas: readonly string[], ahora: number): void {
    if (!marcas.length) return;
    const de = this.enlaces.get(id) ?? new Map<string, number>();
    // El que se leyó recién queda último: el que se saca si no entra más es el que hace más que nadie lee.
    this.enlaces.delete(id);
    this.enlaces.set(id, de);
    for (const m of marcas) {
      if (!ES_MARCA.test(m)) continue;
      if (de.has(m)) {
        // Al final, para que las de adelante sean siempre las más viejas.
        de.delete(m);
        de.set(m, ahora);
        continue;
      }
      if (de.size >= this.topes.porEnlace) this.sacarViejas(de, ahora);
      if (de.size >= this.topes.porEnlace) continue;
      while (this.total >= this.topes.enTotal && this.sacarUnEnlace(id));
      if (this.total >= this.topes.enTotal) continue;
      de.set(m, ahora);
      this.total += 1;
    }
  }

  cuantos(id: string, ahora: number): number {
    const de = this.enlaces.get(id);
    if (!de) return 0;
    this.sacarViejas(de, ahora);
    return de.size;
  }

  olvidar(id: string): void {
    this.total -= this.enlaces.get(id)?.size ?? 0;
    this.enlaces.delete(id);
  }

  private sacarViejas(de: Map<string, number>, ahora: number): void {
    for (const [m, t] of de) {
      if (ahora - t <= CUENTA_MS) return;
      de.delete(m);
      this.total -= 1;
    }
  }

  private sacarUnEnlace(menos: string): boolean {
    for (const id of this.enlaces.keys()) {
      if (id === menos) continue;
      this.olvidar(id);
      return true;
    }
    return false;
  }
}
