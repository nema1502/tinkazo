/**
 * Con qué número y qué nombre entró este celular a la sala, para reconocerse después de recargar, de que el teléfono suelte la página o de
 * volver a escanear el QR. Se guarda solo la última sala y solo en este celular. No alcanza para decir que la persona está: eso lo dice la
 * sala, cuando ese número sigue en ella. Los números de una sala no se repiten.
 */
const CLAVE = "tk-participante-yo";

export interface MiLugar {
  readonly n: number;
  readonly nombre: string;
}

export function miLugarEn(sala: string): MiLugar | null {
  try {
    const x = JSON.parse(localStorage.getItem(CLAVE) ?? "null") as { sala?: unknown; n?: unknown; nombre?: unknown } | null;
    return x?.sala === sala && typeof x.n === "number" && typeof x.nombre === "string" ? { n: x.n, nombre: x.nombre } : null;
  } catch {
    return null;
  }
}

/** La sala le contestó que no, o sacó su nombre. Vale también después de recargar: no es lo mismo que no haber sabido si entró. */
export type QueNo = "no-entro" | "sacaron";

export function dijeronQueNo(sala: string): QueNo | null {
  try {
    const x = JSON.parse(localStorage.getItem(CLAVE) ?? "null") as { sala?: unknown; no?: unknown } | null;
    return x?.sala === sala && (x.no === "no-entro" || x.no === "sacaron") ? x.no : null;
  } catch {
    return null;
  }
}

/** Con `null` vuelve a no saberse: mandó su nombre y todavía no le contestaron. */
export function guardarQueNo(sala: string, no: QueNo | null): void {
  try {
    if (no) localStorage.setItem(CLAVE, JSON.stringify({ sala, no }));
    else if (dijeronQueNo(sala)) localStorage.removeItem(CLAVE);
  } catch {
    /* sin almacenamiento, vale mientras la página está abierta */
  }
}

/** Con `null`, la sala lo sacó: se olvida. */
export function guardarMiLugar(sala: string, lugar: MiLugar | null): void {
  try {
    if (lugar) localStorage.setItem(CLAVE, JSON.stringify({ sala, n: lugar.n, nombre: lugar.nombre }));
    else if (miLugarEn(sala)) localStorage.removeItem(CLAVE);
  } catch {
    /* sin almacenamiento, vale mientras la página está abierta */
  }
}
