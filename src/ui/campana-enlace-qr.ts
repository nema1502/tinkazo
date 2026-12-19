/** El panel y el proyector muestran el mismo enlace que recibió el QR. Copiar nunca pide un pase. */
export function crearEnlaceDelQr(
  img: HTMLImageElement,
  { tx, esperar }: { tx: (clave: string) => string; esperar: (f: () => void, ms: number) => () => void },
  vigente: () => string | null,
) {
  const bloque = document.createElement("div");
  bloque.className = "cpo-enlace-qr";
  bloque.hidden = true;
  const enlace = document.createElement("a");
  enlace.target = "_blank";
  enlace.rel = "noopener noreferrer";
  const copiar = document.createElement("button");
  copiar.type = "button";
  copiar.className = "ghost";
  copiar.setAttribute("aria-live", "polite");
  const aviso = document.createElement("span");
  bloque.append(enlace, copiar, aviso);

  let actual: string | null = null;
  let quitarConfirmacion: (() => void) | null = null;
  function restablecer(): void {
    quitarConfirmacion?.();
    quitarConfirmacion = null;
    copiar.textContent = tx("acctCopy");
  }
  function pintar(url: string | null): void {
    if (actual !== url) {
      actual = url;
      restablecer();
      bloque.hidden = !url;
      enlace.textContent = url;
      if (url) {
        enlace.href = url;
        if (!bloque.parentNode) img.after(bloque);
      } else {
        enlace.removeAttribute("href");
        bloque.remove();
      }
    }
    if (!url) return;
    copiar.textContent = tx(quitarConfirmacion ? "acctCopied" : "acctCopy");
    aviso.textContent = tx("cpoEnlaceVence");
  }

  copiar.addEventListener("click", async () => {
    const url = actual;
    if (!url || vigente() !== url) return;
    try {
      await navigator.clipboard.writeText(url);
      if (actual !== url) return;
      quitarConfirmacion?.();
      quitarConfirmacion = esperar(restablecer, 2_000);
      copiar.textContent = tx("acctCopied");
    } catch {
      // Si el navegador no permite copiar, dejar seleccionado el enlace para copiarlo a mano.
      if (actual !== url) return;
      restablecer();
      window.getSelection()?.selectAllChildren(enlace);
    }
  });
  return { pintar, enlace, copiar, bloque };
}
