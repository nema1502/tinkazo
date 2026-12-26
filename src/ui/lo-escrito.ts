/** Los campos de la herramienta que se acuerdan en la pestaña de lo que quedó a medio escribir (`mundo/piezas.ts`, `reponerLoEscrito`). */
const CAMPOS = ["mundo-nombre", "mundo-premio-nombre"] as const;

/**
 * Al salir de la cuenta no queda a la vista ni guardado el nombre o el premio que alguien dejó a medio escribir: en una compu compartida
 * lo leería quien entra después. Tampoco lo que este navegador recuerda de sus novedades y de su cuenta (`ingreso/por-guardar.ts` y
 * `ingreso/novedades.ts`, que acá no se bajan). La lista y los premios ya sumados no son esto y no se tocan.
 */
export function olvidarLoEscrito(): void {
  for (const id of CAMPOS) {
    const campo = document.getElementById(id);
    if (campo instanceof HTMLInputElement && campo.value) {
      campo.value = "";
      campo.dispatchEvent(new Event("input", { bubbles: true }));
    }
    try {
      sessionStorage.removeItem(`tinkazo.${id}`);
    } catch {
      /* sin almacenamiento no quedó nada guardado */
    }
  }
  try {
    for (const k of ["por-guardar", "novedades"]) localStorage.removeItem(`tinkazo.${k}`);
  } catch {
    /* sin almacenamiento no quedó nada guardado */
  }
}
