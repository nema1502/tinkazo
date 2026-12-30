export const CON_PEGAR_A_LA_VISTA_PX: number;
export function esAngosto(ancho: number): boolean;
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
