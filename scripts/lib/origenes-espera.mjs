/** Corre en la página. Abrir los dos niveles antes del ensayo prueba que miramos los controles que se usan. */
export function comprobarOrigenes(ensayo) {
  const el = (id) => document.getElementById(id);
  const mas = el("btn-mas-formas"), csv = el("csv-op"), luma = el("luma-q"), archivo = el("luma-chip");
  const opciones = [mas, csv, luma, archivo];
  if (!opciones.every(Boolean) || el("csv")?.disabled !== ensayo || el("csv-luma")?.disabled !== ensayo) return false;
  const visible = (e) => e.getClientRects().length > 0 && getComputedStyle(e).visibility === "visible";
  if (ensayo) return !opciones.some(visible);

  if (!visible(mas) || mas.disabled) return false;
  mas.click();
  try {
    if (!visible(csv) || !visible(luma) || luma.disabled) return false;
    luma.click();
    return visible(archivo);
  } finally {
    if (!el("luma-ayuda")?.hidden) el("luma-cerrar")?.click();
    if (!el("mas-formas")?.hidden) mas.click();
  }
}
