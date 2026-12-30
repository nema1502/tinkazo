import { webcrypto } from "node:crypto";
import { vi } from "vitest";

/**
 * Ayudante de pruebas: espera lo que de verdad tarda, y no unas vueltas. No viaja en el sitio.
 *
 * Cifrar, descifrar, firmar y sacar una huella (`crypto.subtle`) corren en otro hilo, y una parte del sitio pedida con `import()` hay que
 * traerla. Las pruebas dejaban pasar unas vueltas y daban las dos cosas por hechas: con la máquina cargada no alcanzaban, y la misma
 * prueba pasaba o fallaba según el día. Acá se lleva la cuenta de lo que está en curso y se espera a que no quede nada.
 *
 * No espera lo que la prueba deja colgado a propósito: un pedido que no contesta o una descarga retenida en su `vi.doMock`.
 */
type Curso = { cuentas: Set<Promise<unknown>>; reloj: typeof setTimeout };
/** Uno solo por archivo de pruebas, aunque `vi.resetModules()` haga cargar este módulo otra vez. */
const LUGAR = Symbol.for("tinkazo.prueba.todo-quieto");
const lugar = globalThis as unknown as Record<symbol, Curso | undefined>;

function llevarLaCuenta(): Curso {
  const cuentas = new Set<Promise<unknown>>();
  const deLasCuentas = Object.getPrototypeOf(webcrypto.subtle) as Record<string, unknown>;
  for (const nombre of ["decrypt", "deriveBits", "deriveKey", "digest", "encrypt", "exportKey", "generateKey", "importKey", "sign", "verify"]) {
    const deVerdad = deLasCuentas[nombre] as (...a: unknown[]) => Promise<unknown>;
    deLasCuentas[nombre] = function (this: unknown, ...a: unknown[]): Promise<unknown> {
      const cuenta = deVerdad.apply(this, a);
      cuentas.add(cuenta);
      const termino = (): void => void cuentas.delete(cuenta);
      cuenta.then(termino, termino);
      return cuenta;
    };
  }
  // El reloj de verdad: varias de estas pruebas ponen después el de mentira.
  return { cuentas, reloj: globalThis.setTimeout.bind(globalThis) as typeof setTimeout };
}
const { cuentas, reloj } = (lugar[LUGAR] ??= llevarLaCuenta());

/** Las vueltas seguidas sin nada en curso que hacen falta: lo que termina puede empezar otra cosa una vuelta después. */
const VUELTAS_QUIETAS = 3;

/** Termina cuando no queda ninguna cuenta ni ninguna descarga en curso, tampoco las que empiezan al terminar las otras. */
export async function todoQuieto(): Promise<void> {
  for (let quietas = 0; quietas < VUELTAS_QUIETAS; quietas++) {
    if (cuentas.size > 0) quietas = 0;
    await Promise.allSettled([...cuentas]);
    await vi.dynamicImportSettled();
    await new Promise<void>((r) => void reloj(r, 0));
  }
}
