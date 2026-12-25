/**
 * En este navegador ya se entró alguna vez con el código del correo (#854). Con esto, la ventana de entrar le vuelve a mandar su código a quien
 * tiene un correo de Google: su cuenta está ahí, y el botón de Google abre otra. Queda después de Salir, que es cuando hace falta. No guarda el
 * correo ni nada de la persona: solo que pasó, en cada modo.
 */
const clave = (red: string): string => `tinkazo.entro-con-correo.${red}`;

export function anotarQueEntroConCorreo(red: string): void {
  try {
    localStorage.setItem(clave(red), "1");
  } catch {
    /* sin almacenamiento, en este navegador no se recuerda */
  }
}

export function yaEntroConCorreo(red: string): boolean {
  try {
    return localStorage.getItem(clave(red)) === "1";
  } catch {
    return false;
  }
}
