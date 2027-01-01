export const CON_PEGAR_A_LA_VISTA_PX: number;
export function esAngosto(ancho: number): boolean;
export type PantallaDeToques = [etiqueta: string, ancho: number, alto: number, densidad: number, celular: boolean];
export function queRecorrer(vistas: readonly string[], temas: readonly string[]): { error: string; vistas: PantallaDeToques[]; temas: string[] };
export interface EsperadosDeToques {
  toques: number;
  desbloqueos: number;
}
export interface ResumenDeToques {
  ancho: number;
  angosto: boolean;
  toques: number;
  desbloqueos: number;
  toquesEsperados: number;
  desbloqueosEsperados: number;
  coincide: boolean;
}
export function resumenDelRecorrido(o: {
  ancho: number;
  clics: number;
  desbloqueos: number;
  esperados: EsperadosDeToques;
}): ResumenDeToques;
export function textoDeToques(r: ResumenDeToques): string;
