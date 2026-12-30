/**
 * Al imprimir un comprobante sale todo: los plegados se abren y se ven todas las filas de premios, también las que en pantalla esperan Ver
 * todos o quedaron afuera de lo que se buscó. Al terminar vuelve como estaba. Lo que solo cambia de aspecto lo hace la hoja
 * (`sitio/comprobacion.css`).
 */
let volver: Array<() => void> = [];

export function dejarComoEstaba(): void {
  for (const f of volver.splice(0)) f();
}

export function mostrarParaImprimir(raiz: ParentNode = document): void {
  // Algunos navegadores avisan dos veces antes de imprimir: lo que se guarda es siempre lo de la pantalla.
  dejarComoEstaba();
  for (const d of raiz.querySelectorAll<HTMLDetailsElement>("main details:not([open])")) {
    d.open = true;
    volver.push(() => (d.open = false));
  }
  for (const fila of raiz.querySelectorAll<HTMLElement>("main .gan-lista > [hidden]")) {
    fila.hidden = false;
    volver.push(() => (fila.hidden = true));
  }
}

addEventListener("beforeprint", () => mostrarParaImprimir());
addEventListener("afterprint", dejarComoEstaba);
