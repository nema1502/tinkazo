/**
 * El relato cede su lugar mientras la tarjeta de nombres lo necesita: en un teléfono muy chico, con mucha gente o con la letra grande, la
 * tarjeta llega hasta donde va el relato, y la caja taparía los últimos nombres justo cuando se pide buscarse. Se deja de ver y se sigue
 * oyendo con el lector: solo cambia la opacidad.
 */
export function relatoQueCede(caja: HTMLElement | null): (cede: boolean) => void {
  let cedido = false;
  return (cede) => {
    if (!caja || cede === cedido) return;
    cedido = cede;
    caja.style.opacity = cede ? "0" : "";
  };
}
