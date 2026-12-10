import { afterEach, beforeEach } from "vitest";

/**
 * Ayudante de pruebas: ningún intervalo de `window.setInterval` sobrevive a la prueba que lo armó.
 *
 * La cuenta regresiva del sello (`freeze.ts`) corre con `setInterval` hasta que nace la ronda, y las pruebas que sellan
 * cargan el módulo de nuevo en cada caso (`vi.resetModules`). Sin cortarla, el intervalo seguía vivo después de
 * desmontar jsdom y, al nacer la ronda, tocaba `document`: "Uncaught ReferenceError: document is not defined".
 *
 * Se llama una vez, arriba del archivo de prueba. Guarda los números de intervalo que se arman y los corta al terminar
 * cada prueba. No sirve con los relojes falsos de Vitest (`vi.useFakeTimers`): esos ya los suelta `vi.useRealTimers`.
 */
export function sinIntervalosSueltos(): void {
  const original = window.setInterval;
  const armados: number[] = [];
  beforeEach(() => {
    window.setInterval = ((...a: Parameters<typeof window.setInterval>) => {
      // Los tipos de Node y los del navegador no se ponen de acuerdo en qué devuelve: en jsdom es un número.
      const id = original.apply(window, a) as unknown as number;
      // El del cuadro de animación (`requestAnimationFrame`) es de jsdom: si se corta, jsdom no lo vuelve a armar y las pruebas siguientes se quedan sin cuadros.
      if (!/requestAnimationFrame/.test(new Error().stack ?? "")) armados.push(id);
      return id;
    }) as typeof window.setInterval;
  });
  afterEach(() => {
    for (const id of armados.splice(0)) window.clearInterval(id);
    window.setInterval = original;
  });
}
