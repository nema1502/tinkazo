import { alSalirDelMomento } from "./al-salir-del-momento";

/**
 * Un repintado que queda para después. Hay uno solo a la vez: pedirlo de nuevo reemplaza al anterior, y si ya no hace falta se
 * cancela. Si cuando toca se está en el momento del sorteo, espera a que termine (docs/ux.md, principio 9).
 */
export interface Repintado {
  /** Repinta dentro de `enMs` (enseguida, sin ese dato), y nunca en el momento del sorteo. */
  pedir(enMs?: number): void;
  cancelar(): void;
}

export function crearRepintado(enElMomento: () => boolean, repintar: () => void): Repintado {
  let cancelarElPendiente: () => void = () => undefined;
  const cancelar = (): void => {
    cancelarElPendiente();
    cancelarElPendiente = () => undefined;
  };
  const cuandoSePueda = (): void => {
    if (enElMomento()) cancelarElPendiente = alSalirDelMomento(enElMomento, repintar);
    else repintar();
  };
  return {
    pedir(enMs = 0) {
      cancelar();
      if (enMs <= 0) return cuandoSePueda();
      const reloj = setTimeout(cuandoSePueda, enMs);
      cancelarElPendiente = () => clearTimeout(reloj);
    },
    cancelar,
  };
}
