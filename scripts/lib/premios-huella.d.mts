interface Moldeado {
  readonly pos: readonly number[];
  readonly nor: readonly number[];
  readonly dat: readonly number[];
  readonly idx: readonly number[];
  readonly colores: readonly number[];
}
export function huellasDe(abierto: Moldeado, cerrado: Moldeado): number[];
export function huellaDelPintor(): string;
export function huellaDeLasImagenes(cuales: readonly string[]): string;
