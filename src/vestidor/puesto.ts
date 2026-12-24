/**
 * Lo único del vestidor que viaja con la página: mirar si en este aparato alguien eligió su personaje. Si nadie eligió, no baja nada más,
 * y cada quien tiene el que sale de su nombre.
 */

/** Dónde queda lo elegido: el código de cada cuenta que entró en este aparato (`registro.ts`). */
export const GUARDADO = "tinkazo.personaje";
/** Los que eligieron quienes se anotaron a la campaña de esta pestaña (`en-la-pantalla.ts`). */
export const DE_LA_LISTA = "tinkazo.personajes";

export interface Cuenta {
  readonly address: string;
  readonly name?: string;
}

/** El vestidor en el celular de quien se anotó (`en-el-celular.ts`). */
export interface Ropero {
  /** El botón, siempre el mismo: la página lo cuelga donde va cada vez que se pinta. */
  readonly boton: HTMLButtonElement;
  /** Lo pone en el idioma de ahora, si cambió. */
  readonly decir: () => void;
  /** Empieza el sorteo, o ya no está en la lista. Con `guarda` en falso se cierra sin guardar: ya no hay quién tome lo que estaba eligiendo. */
  readonly cerrar: (guarda?: boolean) => void;
  readonly mandar: (codigo: string) => void;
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
