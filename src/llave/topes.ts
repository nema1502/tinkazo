/**
 * Con los aparatos llenos, si sacar uno alcanza para preparar otro ahora mismo (#754). El servicio pone tres topes: cuántos hay a la vez,
 * cuántos se preparan en 24 horas y cuántos en 30 días (`topesDeCrear` de `workers/patrocinio/src/llave/personas.ts`). Con el primero lleno
 * no dice nada de los otros dos, y sacar un aparato no devuelve los que ya se prepararon: sin mirarlos, la pantalla prometería algo que
 * después no se puede. Puro. `topes.test.ts` lo compara con la cuenta del servicio.
 */
import type { LlaveDeEstado } from "./contrato-portero";

const DIA_MS = 86_400_000;
const MES_MS = 30 * DIA_MS;
/** Los topes del servicio por persona: los ata `topes.test.ts`. */
export const PREPARAR_POR_DIA = 2;
export const PREPARAR_POR_MES = 3;
/** Los que el servicio perdona en 30 días, por preparar otro justo después de sacar uno. */
export const PERDONADOS_POR_MES = 2;

/**
 * - `si`: sacando uno, puede.
 * - `no`: tampoco así. `proximaEn` es cuándo podrá, o null si no se sabe la fecha justa.
 * - `quizas`: depende de cuándo sacó los de antes, o de si se cobró una que no llegó a existir, y eso el estado no lo dice.
 */
export type SiSacaUno = { alcanza: "si" | "quizas" } | { alcanza: "no"; proximaEn: number | null };

type LoQueMira = Pick<LlaveDeEstado, "estado" | "creada" | "nacimiento">;

/** Una rechazada cuenta en el servicio si falló ya en la red, y no si ni salió. Se saca la cuenta de las dos formas: vale lo que coincide. */
export function siSacaUno(llaves: readonly LoQueMira[], ahora: number): SiSacaUno {
  const sin = contando(llaves, ahora, false);
  const con = contando(llaves, ahora, true);
  if (sin.alcanza === "no") return con.alcanza === "no" && con.proximaEn === sin.proximaEn ? sin : { alcanza: "no", proximaEn: null };
  return con.alcanza === "si" ? sin : { alcanza: "quizas" };
}

function contando(llaves: readonly LoQueMira[], ahora: number, lasRechazadas: boolean): SiSacaUno {
  // Cuentan las que llegaron a existir y las que se están creando.
  const creadas = llaves
    .filter((l) => l.estado === "creando" || l.nacimiento !== null || (lasRechazadas && l.estado === "rechazada"))
    .map((l) => l.creada)
    .sort((a, b) => a - b);
  const delMes = creadas.filter((t) => t > ahora - MES_MS);
  const delDia = creadas.filter((t) => t > ahora - DIA_MS);
  const finDelDia = delDia.length >= PREPARAR_POR_DIA ? (delDia[delDia.length - PREPARAR_POR_DIA] as number) + DIA_MS : null;
  if (delMes.length < PREPARAR_POR_MES) return finDelDia === null ? { alcanza: "si" } : { alcanza: "no", proximaEn: finDelDia };
  // Cuántas de esas pudo perdonar: cada una sacada perdona a lo sumo una, creada después que ella.
  const sacadas = llaves
    .filter((l) => l.estado === "perdida" && l.nacimiento !== null)
    .map((l) => l.creada)
    .sort((a, b) => a - b);
  let perdonadas = 0;
  for (const t of delMes) if (perdonadas < Math.min(PERDONADOS_POR_MES, sacadas.length) && (sacadas[perdonadas] as number) < t) perdonadas++;
  if (perdonadas === 0) return { alcanza: "no", proximaEn: Math.max(finDelDia ?? 0, (delMes[delMes.length - PREPARAR_POR_MES] as number) + MES_MS) };
  return finDelDia !== null || delMes.length - perdonadas >= PREPARAR_POR_MES ? { alcanza: "no", proximaEn: null } : { alcanza: "quizas" };
}
