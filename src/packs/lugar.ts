/** Lo que se sabe de un pack que se paga con dólares digitales: a dónde se manda, cuánto falta, y el que ya se pagó por Stellar (#486). Puro. */
import { REDES, type RedDeDeposito } from "../cuenta-para-pagar/redes";
import type { CompraDePack, LugarDelDeposito, PackALaVenta } from "./contrato";

/** Cuánto pasa sin ver nada antes de decirle que se fije en la red. */
export const TARDA_EL_DEPOSITO_MS = 5 * 60_000;
/** Cuántas letras de cada punta van más oscuras, y son las que se dicen al copiar. */
const PUNTA = 6;

export const nombreDeRed = (red: RedDeDeposito): string => REDES[red].nombre;
/** A dónde se manda, también si llegó otra cosa. */
export const lugarDe = (c: CompraDePack | null): LugarDelDeposito | null => (c?.estado === "deposito" ? c : c?.estado === "ajena" ? c.deposito : null);
export const llegoAlgo = (d: Pick<LugarDelDeposito, "llego">): boolean => Number(d.llego) > 0;
/** Cuánto hay que mandar: el precio, o lo que falta. */
export const cuantoMandar = (d: Pick<LugarDelDeposito, "llego" | "falta" | "usdc">): string => (llegoAlgo(d) ? d.falta : d.usdc);
/** Un pack que se pagó por Stellar, para mostrarlo. No es una compra de las que mira este servicio: terminó, y no hay ningún número que seguir. */
export const pagadoPorStellar = (p: PackALaVenta, ahora: number): Extract<CompraDePack, { estado: "listo" }> => ({ estado: "listo", eventos: p.eventos, sorteos: p.sorteos, hasta: p.dias === 0 ? null : ahora + p.dias * 86_400_000, orden: "00000000", producto: p.id, bs: "" });
export const puntas = (cuenta: string): { a: string; z: string } => ({ a: cuenta.slice(0, PUNTA), z: cuenta.slice(-PUNTA) });

/** La dirección partida como se muestra: `0x` y cuatro, y después de a cuatro. `firme`: va más oscuro. */
export function enGrupos(cuenta: string): Array<Array<{ texto: string; firme: boolean }>> {
  const grupos = [cuenta.slice(0, PUNTA), ...(cuenta.slice(PUNTA).match(/.{1,4}/g) ?? [])];
  let va = 0;
  return grupos.map((g) => {
    const partes: Array<{ texto: string; firme: boolean }> = [];
    for (const letra of g) {
      const firme = va < PUNTA || va >= cuenta.length - PUNTA;
      va++;
      const ultima = partes.at(-1);
      if (ultima?.firme === firme) ultima.texto += letra;
      else partes.push({ texto: letra, firme });
    }
    return partes;
  });
}
