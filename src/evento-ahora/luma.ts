import type { Table } from "../ui/csv";

export const PROPUESTA_LUMA = "tinkazo:propuesta-luma";

/** Sólo del archivo ya aceptado. Ni el nombre del archivo ni una columna de invitados sirven de título. */
export function proponerEvento(tabla?: Pick<Table, "columns" | "rows">): void {
  const i = tabla?.columns.findIndex((c) => /^(event[ _]name|nombre del evento)$/i.test(c.trim())) ?? -1;
  const nombre = tabla?.rows[0]?.[i]?.trim() ?? "";
  const comun = nombre && nombre.length <= 60 && !/[\p{Cc}\p{Cf}]/u.test(nombre)
    && tabla?.rows.every((fila) => fila[i]?.trim() === nombre);
  document.dispatchEvent(new CustomEvent(PROPUESTA_LUMA, { detail: comun ? nombre : "" }));
}
