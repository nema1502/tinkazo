/** Corre en la página. Abrir los dos niveles antes del ensayo prueba que miramos los controles que se usan. */
export function comprobarOrigenes(ensayo) {
  const el = (id) => document.getElementById(id);
  const visible = (e) => e.getClientRects().length > 0 && getComputedStyle(e).visibility === "visible";
  const mundo = document.body.hasAttribute("data-mundo-vivo");
  const momentos = mundo || document.body.dataset.ficha === "momentos";
  const mas = el("btn-mas-formas"), subir = el("momento-subir"), agregar = el("momento-agregar"), gente = el("mundo-archivo");
  const csv = el(momentos ? "momento-agregar-subir" : "csv-op"), luma = el("luma-q"), archivo = el("luma-chip");
  const opciones = [mas, el("csv-op"), luma, archivo];
  if (momentos) opciones.push(subir, agregar, csv);
  if (mundo) opciones.push(gente);
  if (!opciones.every(Boolean) || el("csv")?.disabled !== ensayo || el("csv-luma")?.disabled !== ensayo) return false;
  // En el celular del mundo la ventana de la lista también puede estar cerrada: su botón debe quedar oculto por sí mismo.
  if (ensayo) return !opciones.some(visible) && (!mundo || gente.hidden);

  const abrirGente = mundo && !visible(gente);
  if (abrirGente) el("mundo-traer")?.click();
  const entrada = mundo ? gente : momentos ? [subir, agregar].find(visible) : mas;
  try {
    if (!entrada || !visible(entrada) || entrada.disabled) return false;
    entrada.click();
    if (!visible(csv) || csv.disabled || !visible(luma) || luma.disabled) return false;
    luma.click();
    return visible(archivo);
  } finally {
    if (momentos) el("momento-agregar-cerrar")?.click();
    else {
      if (!el("luma-ayuda")?.hidden) el("luma-cerrar")?.click();
      if (!el("mas-formas")?.hidden) mas.click();
    }
    if (abrirGente) document.querySelector("#mundo-gente .mu-cerrar")?.click();
  }
}
