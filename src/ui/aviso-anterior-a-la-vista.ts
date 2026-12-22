/**
 * El aviso del sorteo de antes (`#grab-anterior`, en `draw.ts`) está puesto y a la vista. Quien entra con una cuenta en ese
 * momento entra para guardar ese sorteo: la línea de recién entrado (`main.ts`) no lo empuja a sellar el siguiente ni le
 * saca el foco del aviso (issue 690).
 */
export function avisoDelAnteriorALaVista(): boolean {
  const aviso = document.getElementById("grab-anterior");
  return !!aviso && !aviso.hidden;
}

/**
 * Cuánto vale la marca de Cambiar de cuenta, como mucho. Cerrar lo que abrió sin entrar la saca en el acto
 * (`olvidarQueEntraParaElAviso`): esto es para lo que queda a medias, como salir de la cuenta y no volver a entrar. Alcanza para
 * entrar con calma, con un código del correo incluido.
 */
export const MARCA_DEL_AVISO_MS = 5 * 60_000;

/** Cambiar de cuenta del aviso abrió la entrada: quien entra ahora entra para guardar el sorteo de antes. Cuándo, o nunca. */
let entraParaElAviso: number | null = null;
/** Lo que espera a que el aviso se vaya: la línea de recién entrado. */
const alIrseElAviso: (() => void)[] = [];

/** Lo marca el botón Cambiar de cuenta del aviso (`draw.ts`), al abrir la entrada. */
export function marcarQueEntraParaElAviso(): void {
  entraParaElAviso = Date.now();
}

/**
 * La entrada que abrió Cambiar de cuenta terminó sin entrar (se cerró el panel de la cuenta o la ventana de entrar), o la que se
 * abre ahora es para otra cosa (sellar la lista): quien entre después no entra para el aviso (issue 740). No toca la línea que
 * ya espera a que el aviso se vaya.
 */
export function olvidarQueEntraParaElAviso(): void {
  entraParaElAviso = null;
}

/**
 * La línea de recién entrado (`main.ts`), con el aviso del sorteo de antes. Si la entrada la abrió Cambiar de cuenta del aviso
 * y el aviso sigue a la vista, entró para guardar ese sorteo: la línea no lo empuja a sellar otro ni le saca el foco. Queda
 * esperando, y `fn` la vuelve a pintar cuando el aviso se va (`seFueElAviso`). Devuelve si quedó esperando. Si entró por otro
 * lado, la línea sale como siempre. La marca vale para una sola entrada, se va si se cierra sin entrar y vence (`MARCA_DEL_AVISO_MS`).
 */
export function esperarAlAviso(fn: () => void): boolean {
  const vigente = entraParaElAviso !== null && Date.now() - entraParaElAviso <= MARCA_DEL_AVISO_MS;
  const espera = vigente && avisoDelAnteriorALaVista();
  entraParaElAviso = null;
  if (espera) alIrseElAviso.push(fn);
  return espera;
}

/**
 * El aviso se fue: no quedó ningún sorteo de antes por avisar (`draw.ts`). Lo que esperaba sale ahora. Si se fue porque arrancó
 * otro sorteo (`enElMomento`), la persona ya está sellando o sorteando: la línea que la manda a sellar ya no hace falta.
 */
export function seFueElAviso(enElMomento: boolean): void {
  entraParaElAviso = null;
  const pendientes = alIrseElAviso.splice(0);
  if (enElMomento) return;
  for (const fn of pendientes) fn();
}
