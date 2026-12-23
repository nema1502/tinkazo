import type { LugarEnMaqueta } from "../../src/games/tres/lugares/lugares";
import type { Maqueta } from "../../src/games/tres/lugares/maqueta";
export function huellaDelLugar(lugar: LugarEnMaqueta, cosas: Readonly<Record<string, { readonly ancho: number; readonly alto: number; readonly cuadros: readonly (() => Maqueta)[] }>>): string;
export function huellaDelTaller(): string;
export function huellaDelArchivo(id: string): string;
