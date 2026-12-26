/**
 * El enlace de una sala que ya no existe, en un celular donde alguien volvió a entrar con su Google (`celular-prestado.ts`). La página no
 * tiene campaña que mostrar, y lo que recuerda es de quien volvió: dice que el sorteo terminó, sin el premio de nadie, y deja sacar a esa
 * persona. Si ya la habían sacado sin conexión, termina de cerrar su cuenta y no cambia nada de lo que se ve.
 */
import { getLang, texto } from "../idioma";
import { cerrarSuCuenta, hayAlguienQueVolvio, quedaSuCuenta, sacarLaDeQuienVolvio } from "./celular-prestado";
import { crearEnVivo } from "./en-vivo";
import { borrarMemoria, leerMemoria } from "./memoria";
import { paraSeguir, pintarAviso } from "./piezas";
import { recargarPagina } from "../se-va";

/** Cómo pintar esa pantalla en `estado`, que se vuelve a llamar al cambiar el idioma, o `null` si en este celular no quedó nadie. */
export function salaBorrada(estado: HTMLElement, sala: string): (() => void) | null {
  // La página ya lo leyó: acá no está bloqueado.
  const almacen = localStorage;
  if (!hayAlguienQueVolvio(almacen, sala)) {
    void cerrarSuCuenta(almacen, sala);
    return null;
  }
  const comprobante = leerMemoria(almacen, sala, Date.now())?.comprobante ?? null;
  const alSacar = (): void => {
    sacarLaDeQuienVolvio(almacen, sala);
    borrarMemoria(almacen, sala);
    void (quedaSuCuenta(almacen, sala) ? cerrarSuCuenta(almacen, sala) : Promise.resolve()).then(recargarPagina);
  };
  let pie: HTMLElement | null = null;
  // Quien organiza pudo borrar la sala apenas sorteó: hasta que termine el anuncio no se ofrece nada.
  const desde = Date.now() + crearEnVivo(sala, () => Date.now()).falta();
  const ofrecer = (): void => {
    const falta = desde - Date.now();
    if (falta > 0) return void setTimeout(ofrecer, falta);
    void import("./volver-con-google")
      .then((m) => {
        pie?.remove();
        pie = m.pieDeSacar(estado, { sala, tx: texto, idioma: getLang, alSacar });
      })
      // Sin conexión no bajó: se pide de nuevo.
      .catch(() => setTimeout(ofrecer, 5_000));
  };
  return () => {
    pintarAviso(estado, texto("cpTerminoGanaste"), paraSeguir(texto, comprobante));
    ofrecer();
  };
}
