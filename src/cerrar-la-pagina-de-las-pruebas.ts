import { afterAll } from "vitest";

/**
 * Al terminar cada archivo de pruebas se va su página de mentira, y con ella lo que dejó andando (`setupFiles`, en `vite.config.ts`). No
 * viaja en el sitio.
 *
 * Al cerrar una pestaña, el navegador para todos sus relojes. Acá los relojes son los de Node y seguían: si uno sonaba con la página ya
 * sacada, decía "document is not defined" y la batería entera salía en rojo con todas las pruebas en verde. Fue la falla que más pedidos
 * frenó, cada vez desde un archivo distinto.
 *
 * No esconde nada del sitio: mientras corren las pruebas del archivo los relojes suenan como siempre, y lo que falle ahí se ve.
 */
type Reloj = ReturnType<typeof setTimeout>;
let armados: Reloj[] = [];
/** Hasta cuántos se guardan antes de sacar de la lista los que ya sonaron. */
let tope = 1_000;
const yaSono = (reloj: Reloj): boolean => (reloj as unknown as { _destroyed?: boolean })._destroyed === true;

/** Para los relojes que quedaron armados, como el navegador al cerrar la pestaña. */
export function cortarLosRelojes(): void {
  for (const reloj of armados.splice(0)) clearTimeout(reloj);
}

if (typeof document !== "undefined") {
  for (const cual of ["setTimeout", "setInterval"] as const) {
    const deNode = globalThis[cual] as unknown as (...a: unknown[]) => Reloj;
    const anotado = (...a: unknown[]): Reloj => {
      const reloj = deNode(...a);
      armados.push(reloj);
      if (armados.length > tope) {
        armados = armados.filter((r) => !yaSono(r));
        tope = Math.max(1_000, 2 * armados.length);
      }
      return reloj;
    };
    Object.defineProperties(anotado, Object.getOwnPropertyDescriptors(deNode));
    Object.assign(globalThis, { [cual]: anotado });
  }
  // Lo primero que se anota es lo último que corre: después de lo que cada archivo hace al terminar.
  afterAll(cortarLosRelojes);
}
