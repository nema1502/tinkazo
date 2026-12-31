import "./tres-dos-uno.css";

/**
 * 3, 2, 1: el momento de quien se entera de algo que no pudo ver en su show (#955). Lo que sigue no aparece de golpe en un cartel: primero
 * se cuenta, a pantalla completa, y recién ahí se descubre.
 *
 * Una a la vez. Si en el medio empieza un juego en la sala se corta, y quien la pidió decide si la vuelve a hacer después.
 */
const CADA_MS = 850;
let cortar: (() => void) | null = null;

/** Cuenta y se cumple con `true`, o con `false` si se cortó. */
export function tresDosUno(donde: HTMLElement): Promise<boolean> {
  cortarLaCuenta();
  return new Promise((listo) => {
    const caja = document.createElement("div"), n = document.createElement("b");
    caja.className = "jv-tres";
    caja.setAttribute("role", "status");
    caja.append(n);
    let va = 3, reloj = 0;
    const terminar = (entera: boolean): void => {
      cortar = null;
      window.clearTimeout(reloj);
      caja.remove();
      listo(entera);
    };
    const decir = (): void => {
      if (va < 1) return terminar(true);
      // Un número nuevo cada vez: así vuelve a entrar con su golpecito.
      const este = n.cloneNode() as HTMLElement;
      este.textContent = String(va--);
      caja.replaceChildren(este);
      reloj = window.setTimeout(decir, CADA_MS);
    };
    cortar = () => terminar(false);
    donde.append(caja);
    decir();
  });
}

/** Se está contando. */
export const seCuenta = (): boolean => cortar !== null;
export const cortarLaCuenta = (): void => cortar?.();
