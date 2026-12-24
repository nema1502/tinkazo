/**
 * Lo único del vestidor que viaja con la página: mirar si en este aparato alguien eligió su personaje. Si nadie eligió, no baja nada más,
 * y cada quien tiene el que sale de su nombre.
 */

/** Dónde queda lo elegido: el código de cada cuenta que entró en este aparato (`registro.ts`). */
export const GUARDADO = "tinkazo.personaje";

export interface Cuenta {
  readonly address: string;
  readonly name?: string;
}

/** Se llama una vez, al arrancar. `enElMomento`: desde el toque de Sellar hasta la lista siguiente, donde nadie cambia de cara. */
export function cuidarElPersonaje(cuenta: () => Cuenta | null, enElMomento: () => boolean): void {
  const mirar = (): void => {
    try {
      if (!localStorage.getItem(GUARDADO)) return;
    } catch {
      return;
    }
    document.removeEventListener("tinkazo:sesion", mirar);
    // Si no llega, quedan los del nombre, y se prueba otra vez al cambiar la cuenta.
    import("./registro").then((m) => m.empezar(cuenta, enElMomento)).catch(() => document.addEventListener("tinkazo:sesion", mirar));
  };
  document.addEventListener("tinkazo:sesion", mirar);
  mirar();
}
