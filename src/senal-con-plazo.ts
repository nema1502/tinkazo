/**
 * Una señal que se corta sola a los `ms` milisegundos, como `AbortSignal.timeout` pero sin ese método, que los Safari
 * anteriores al 16 no traen. Se arma con un `AbortController` y un `setTimeout`, igual que `pedido-con-plazo.ts`.
 *
 * El corte llega con un `TimeoutError` (un `DOMException` con ese nombre), el mismo que produce `AbortSignal.timeout`,
 * para que el código que mira `error.name` siga funcionando sin cambios.
 */
export function senalConPlazo(ms: number): AbortSignal {
  const control = new AbortController();
  setTimeout(() => control.abort(new DOMException("signal timed out", "TimeoutError")), ms);
  return control.signal;
}
