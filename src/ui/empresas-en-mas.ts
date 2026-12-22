import { onLangChange } from "../idioma";

/**
 * Para empresas en la fila del celular, o dentro de Más si la letra no la deja leer entera.
 *
 * De 412 a 760 px la entrada de las empresas está en la fila y, si no hay lugar, se achica con puntos suspensivos. Con la letra
 * grande de un teléfono quedaba «E...», que no dice nada, y en el celular la fila es la única entrada a las empresas. Si su
 * palabra no entra entera, la entrada pasa a la lista de Más, igual que por debajo de 412 px. La hoja de estilos lo hace con una
 * marca en el elemento html, que acá se pone o se saca. Se mide sin la marca puesta, así una pantalla que ahora sí le da lugar la
 * trae de vuelta a la fila, y todo ocurre antes del próximo pintado.
 */
const MARCA = "data-empresas-en-mas";

/** Devuelve verdadero si la entrada de la fila no se lee entera y quedó marcada para ir a Más. */
export function ubicarEmpresas(): boolean {
  const raiz = document.documentElement;
  raiz.removeAttribute(MARCA);
  const fila = document.querySelector<HTMLElement>("header .topnav a.nav-empresas-cel");
  // Escritorio o campañas cerradas: la entrada de la fila no se ve y no hay nada que mover.
  if (!fila || fila.getClientRects().length === 0) return false;
  if (fila.scrollWidth <= fila.clientWidth) return false;
  raiz.setAttribute(MARCA, "1");
  return true;
}

/**
 * Mide al abrir, al cambiar el tamaño de la pantalla, cuando terminan de cargar las letras (cambian el ancho de las palabras) y al
 * cambiar el idioma, en el cuadro que sigue: la palabra es otra y para entonces ya está escrita.
 */
export function iniciarEmpresasEnMas(): void {
  ubicarEmpresas();
  window.addEventListener("resize", ubicarEmpresas);
  void document.fonts?.ready.then(ubicarEmpresas);
  onLangChange(() => requestAnimationFrame(() => ubicarEmpresas()));
}
