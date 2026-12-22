/** El festejo con la cara nueva: vibra como siempre y deja dicho que hay fiesta. La dibuja la cara (`cara.ts`), con quien ganó. */
export function festejar(raiz: HTMLElement, o: { grande: boolean; reducido: boolean; vibrar: (p: number[]) => void }): void {
  if (o.grande && !o.reducido) raiz.dataset.fiesta = "1";
  o.vibrar(o.grande ? [80, 60, 80, 60, 80] : [60]);
}
