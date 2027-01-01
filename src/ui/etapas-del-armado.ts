import { alSalirDelMomento } from "./al-salir-del-momento";
import { cederElTurno } from "./barra-despues";

/**
 * Las etapas del armado de la herramienta, una por turno (#1000, segunda parte): la primera ya corrió en `main.ts`, y cada
 * una de estas espera a que el navegador atienda los toques que quedaron en la cola. Así un toque no espera a que termine
 * todo el armado, sin cambiar el orden necesario para recuperar la lista, la cuenta y los enlaces directos.
 *
 * Mismo trato que la barra (`barra-despues.ts`), que es la primera de las etapas: con un sorteo ya a la vista corre todo en
 * el acto, y un toque de Sellar que llega antes de su turno las termina primero y sella después: nada aparece entre Sellar y
 * el resultado. La promesa se cumple cuando corrieron todas (o cuando corrieron de golpe): la pantalla del mundo la espera
 * para armarse sobre la herramienta entera.
 *
 * Una etapa que se rompe no deja a nadie esperando: su error sale como cualquier otro de la página (`version-nueva.ts` lo cuenta) y las
 * que siguen corren igual. Sin esto la promesa no se cumplía nunca, y la pantalla del mundo quedaba cargando hasta su tope.
 */
export function lasEtapas(
  etapas: readonly (() => void)[],
  enSorteo: () => boolean,
  alTocarSellar: (fn: () => void) => () => void,
  sigueEnSorteo: () => boolean = enSorteo,
): Promise<void> {
  return new Promise((cumplida) => {
    let siguiente = 0;
    let terminado = false;
    let dejarDeOir: (() => void) | null = null;
    let cancelarEspera: (() => void) | undefined;
    const una = (): void => {
      try {
        etapas[siguiente++]!();
      } catch (e) {
        setTimeout(() => {
          throw e;
        });
      }
    };
    const todas = (): void => {
      if (terminado) return;
      terminado = true;
      cancelarEspera?.();
      dejarDeOir?.();
      dejarDeOir = null;
      while (siguiente < etapas.length) una();
      cumplida();
    };
    if (enSorteo()) return todas();
    dejarDeOir = alTocarSellar(todas);
    const seguir = (): void => {
      if (terminado) return;
      if (siguiente >= etapas.length) return todas();
      void cederElTurno().then(() => {
        if (terminado) return;
        // Retomar una lista no pasa por Sellar. El mundo espera esta promesa: no abandonar el armado
        // si el sorteo dura más que el tope habitual de alSalirDelMomento.
        if (sigueEnSorteo()) {
          cancelarEspera = alSalirDelMomento(sigueEnSorteo, todas, 1000, Infinity);
          return;
        }
        una();
        seguir();
      });
    };
    seguir();
  });
}
