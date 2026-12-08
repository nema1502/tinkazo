/**
 * Un candado entre pestañas de prueba, para las pruebas de la activación de la cuenta: fiel al del navegador en lo que
 * usa la billetera. Exclusivo, una fila por nombre, `request(nombre, f)` o `request(nombre, { signal }, f)`. Un pedido
 * que espera se saca de la fila si su señal se corta, y rechaza con un `AbortError`. Con otra opción (modo compartido,
 * `ifAvailable` o `steal`) falla a la vista. Cada prueba arma el suyo, así lo que una deja tomado no traba a la siguiente
 * (Node 24 trae un candado de verdad, compartido por todo el proceso, y Node 22, el de la integración continua, ninguno).
 *
 * `deOtraPestana` lo toma hasta que la prueba lo suelte. `concederTarde` hace que la próxima concesión llegue recién
 * cuando la prueba la suelte, aunque su señal ya se haya cortado: así llega el candado de verdad cuando la concesión y el
 * corte se cruzan.
 */

const CANDADO = "tinkazo-activar";

export function candadoDePrueba() {
  const filas = new Map<string, Array<() => void>>();
  const tomados = new Set<string>();
  let demorar: Promise<void> | null = null;
  const soltar = (nombre: string): void => {
    tomados.delete(nombre);
    filas.get(nombre)?.shift()?.();
  };
  const request = (nombre: string, ...resto: unknown[]): Promise<unknown> => {
    const f = resto.length === 1 ? resto[0] : resto[1];
    const o = (resto.length === 1 ? {} : resto[0]) as { signal?: AbortSignal; mode?: string; ifAvailable?: boolean; steal?: boolean };
    if (typeof f !== "function" || (o.mode !== undefined && o.mode !== "exclusive") || o.ifAvailable || o.steal) {
      return Promise.reject(new TypeError("el candado de prueba solo conoce request(nombre, f) y request(nombre, { signal }, f)"));
    }
    return new Promise((resolver, rechazar) => {
      const correr = (): void => {
        o.signal?.removeEventListener("abort", alCortar);
        tomados.add(nombre);
        Promise.resolve()
          .then(() => (f as (c: { name: string; mode: string }) => unknown)({ name: nombre, mode: "exclusive" }))
          .then(
            (v) => {
              soltar(nombre);
              resolver(v);
            },
            (e: unknown) => {
              soltar(nombre);
              rechazar(e);
            },
          );
      };
      const alCortar = (): void => {
        const fila = filas.get(nombre) ?? [];
        const i = fila.indexOf(correr);
        if (i < 0) return;
        fila.splice(i, 1);
        rechazar(new DOMException("The request was aborted.", "AbortError"));
      };
      if (o.signal?.aborted) {
        rechazar(new DOMException("The request was aborted.", "AbortError"));
        return;
      }
      if (demorar) {
        // La concesión llega tarde, con la señal como esté: el candado ya se dio y no se saca de ninguna fila.
        const hasta = demorar;
        demorar = null;
        void hasta.then(correr);
        return;
      }
      if (!tomados.has(nombre)) {
        correr();
        return;
      }
      filas.set(nombre, [...(filas.get(nombre) ?? []), correr]);
      o.signal?.addEventListener("abort", alCortar, { once: true });
    });
  };
  return {
    locks: { request } as unknown as LockManager,
    deOtraPestana(): () => void {
      let suelta!: () => void;
      const hastaSoltar = new Promise<void>((r) => (suelta = r));
      void request(CANDADO, () => hastaSoltar);
      return suelta;
    },
    concederTarde(): () => void {
      let suelta!: () => void;
      demorar = new Promise<void>((r) => (suelta = r));
      return suelta;
    },
    tomado: (): boolean => tomados.has(CANDADO),
    enFila: (): number => filas.get(CANDADO)?.length ?? 0,
  };
}
