import { senalConPlazo } from "../senal-con-plazo";

/**
 * ¿La que falla es la conexión de este aparato?
 *
 * Cuando nadie contesta al sellar puede ser el registro, o puede ser el wifi de la persona. El navegador solo avisa cuando se apaga la
 * conexión entera (`navigator.onLine`): un wifi sin internet o un celular con poca señal figuran conectados. Acá se le pide al propio
 * sitio un archivo mínimo, sin caché, y se mira cuánto tarda. Se pregunta solo cuando algo ya falló.
 *
 * También cuando el navegador dice que no hay conexión: a veces se equivoca (una red virtual, un adaptador apagado) y con internet andando
 * la tecla no dejaba sellar. Sin conexión de verdad ese pedido falla en el acto.
 *
 * `mudo`: nadie contestó en todo el plazo. Es lo que hace un wifi con señal y sin salida, donde lo que se manda se pierde, y no una
 * conexión lenta, que contesta tarde. Quien pregunta decide si con una vez le alcanza.
 */
export type Internet = "bien" | "lento" | "mudo" | "sin";
/** No hay internet con qué seguir: ni salió el pedido, ni nadie lo contestó. */
export const sinSalida = (como: Internet): boolean => como === "sin" || como === "mudo";

/**
 * Desde cuánto una ida y vuelta al propio sitio explica que otros dos servidores no hayan contestado en cuatro segundos. Con datos móviles
 * medio segundo es lo normal: con menos que esto, el que no contesta es el registro, y culpar a la conexión manda a cambiar de red en vano.
 */
export const LENTO_DESDE_MS = 1_500;
/** Lo más que se espera la respuesta: pasado esto, no contesta nadie. */
export const TOPE_DE_LA_PRUEBA_MS = 4_000;

/** `tope`: lo más que se espera. Más largo solo para separar una conexión muy lenta de una que no lleva a ningún lado. */
export async function comoEstaInternet(tope = TOPE_DE_LA_PRUEBA_MS): Promise<Internet> {
  const senal = senalConPlazo(tope);
  const desde = performance.now();
  try {
    await fetch(`/robots.txt?${Date.now()}`, { method: "HEAD", cache: "no-store", credentials: "omit", signal: senal });
    return performance.now() - desde >= LENTO_DESDE_MS ? "lento" : "bien";
  } catch {
    return senal.aborted && navigator.onLine !== false ? "mudo" : "sin";
  }
}
