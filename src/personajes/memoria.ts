/**
 * Una memoria con tope: guarda lo que ya se dibujó y, cuando no entra más, suelta lo que hace más tiempo nadie pide.
 *
 * Una lista puede tener 2.000 personas, y cada una varios tamaños y gestos. Sin tope, lo guardado crece mientras la página siga
 * abierta, y en un celular eso la cierra.
 */
export interface Memoria<T> {
  /** El tope, en la misma unidad que los pesos. */
  readonly tope: number;
  /** Lo guardado con esa llave, o lo que arme `hacer`, que queda guardado si entra. */
  pedir(llave: string, hacer: () => T, peso: (valor: T) => number): T;
  /** Cuánto pesa lo guardado. */
  ocupa(): number;
  vaciar(): void;
}

export function crearMemoria<T>(tope: number): Memoria<T> {
  // Un Map recuerda el orden en que entró cada cosa: lo último que se pide vuelve al final, y lo viejo queda al principio.
  const guardado = new Map<string, { valor: T; pesa: number }>();
  let total = 0;
  return {
    tope,
    pedir(llave, hacer, peso) {
      const hay = guardado.get(llave);
      if (hay) {
        guardado.delete(llave);
        guardado.set(llave, hay);
        return hay.valor;
      }
      const valor = hacer(), pesa = peso(valor);
      if (pesa > tope) return valor;
      guardado.set(llave, { valor, pesa });
      total += pesa;
      for (const [vieja, { pesa: menos }] of guardado) {
        if (total <= tope) break;
        guardado.delete(vieja);
        total -= menos;
      }
      return valor;
    },
    ocupa: () => total,
    vaciar() {
      guardado.clear();
      total = 0;
    },
  };
}
