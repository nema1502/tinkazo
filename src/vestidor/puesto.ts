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

/** La cuenta que está adentro en este aparato. La pone la página. */
export const ACA: { cuenta: () => Cuenta | null } = { cuenta: () => null };

/** El vestidor en el celular de quien se anotó (`en-el-celular.ts`). */
export interface Ropero {
  /** El botón, siempre el mismo: la página lo cuelga donde va cada vez que se pinta. */
  readonly boton: HTMLButtonElement;
  /** Lo pone en el idioma de ahora, si cambió. */
  readonly decir: () => void;
  /** La lista cerró, o empieza el sorteo: se cierra sin guardar, porque ya no hay quién tome lo que estaba eligiendo. Dice si estaba abierto. */
  readonly cerrar: () => boolean;
  readonly mandar: (codigo: string) => void;
}

/**
 * Se llama una vez, al arrancar. `enElMomento`: desde el toque de Sellar hasta la lista siguiente, donde nadie cambia de cara. En el celular de
 * quien mira un sorteo no hace nada: ahí cada persona se ve como en la pantalla de quien organiza, y lo elegido en este aparato no va.
 */
export function cuidarElPersonaje(cuenta: () => Cuenta | null, enElMomento: () => boolean): void {
  if (/^#(espectador|juntos)=/.test(location.hash)) return;
  ACA.cuenta = cuenta;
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
