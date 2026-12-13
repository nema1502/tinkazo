/**
 * Una señal que se corta sola a los `ms` milisegundos, como `AbortSignal.timeout` pero sin ese método, que los Safari
 * anteriores al 16 no traen. Se arma con un `AbortController` y un `setTimeout`, igual que `pedido-con-plazo.ts`.
 *
 * El corte llega con un `TimeoutError` (un `DOMException` con ese nombre) y el mismo mensaje que produce
 * `AbortSignal.timeout` ("The operation timed out."), para que el código que mira `error.name` o el texto siga
 * funcionando sin cambios. En Node el temporizador se suelta con `unref`, como el interno de `AbortSignal.timeout`,
 * para que no mantenga vivo el proceso hasta cumplirse el plazo (en el navegador `setTimeout` devuelve un número y no
 * hay nada que soltar).
 */
export function senalConPlazo(ms: number): AbortSignal {
  const control = new AbortController();
  const temporizador: unknown = setTimeout(
    () => control.abort(new DOMException("The operation timed out.", "TimeoutError")),
    ms,
  );
  (temporizador as { unref?: () => void }).unref?.();
  return control.signal;
}
