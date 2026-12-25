/** Tipos de lo que `vite.config.ts` importa de scripts/lib/pruebas-parejas.mjs, que es JavaScript. */
import type { TestSequencer, TestSpecification, Vitest } from "vitest/node";

/** Lo que tarda un archivo de prueba, en segundos, por su dirección desde la raíz. */
export declare function pesoDe(ruta: string): number;

/** Reparte los archivos de prueba en partes que tardan parecido, y en cada una saca primero lo más pesado. */
export declare class PruebasParejas implements TestSequencer {
  constructor(vitest: Vitest);
  shard(archivos: TestSpecification[]): TestSpecification[];
  sort(archivos: TestSpecification[]): TestSpecification[];
}
