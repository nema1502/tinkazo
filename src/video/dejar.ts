/** Lo que se espera o, si se deja antes, el motivo. */
export function oDejar<T>(que: Promise<T>, senal?: AbortSignal): Promise<T> {
  if (!senal) return que;
  let cortar = (): void => undefined;
  const dejado = new Promise<never>((_, mal) => {
    cortar = () => mal(senal.reason);
    if (senal.aborted) cortar();
    senal.addEventListener("abort", cortar);
  });
  return Promise.race([que, dejado]).finally(() => senal.removeEventListener("abort", cortar));
}
