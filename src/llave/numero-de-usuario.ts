/**
 * El número de usuario de la llave de un aparato que se suma a una cuenta que ya existe: la dirección de esa cuenta (32 bytes) y 16 al azar.
 *
 * La dirección de una cuenta sale de la llave del primer aparato. La de uno sumado no la da, y por eso la lleva guardada: así se encuentra la cuenta
 * con la sola huella, sin preguntarle a nadie. A una llave que ya nació no se le puede agregar, así que quien la escribe y quien la lee usan esta
 * misma pieza. Los 16 al azar hacen que cada llave tenga su propio número: con uno repetido, el aparato reemplazaría la que ya tenía.
 *
 * La llave con que nace una cuenta (`registrarLlave`, en `ceremonia.ts`) lleva solo los 16 al azar.
 */
import { StrKey } from "@stellar/stellar-sdk/base";

const LARGO_DIRECCION = 32, LARGO_AZAR = 16;

/** El número de usuario para la llave de un aparato que se suma a `cuenta` (C…). Lanza si no es una cuenta de contrato o faltan bytes al azar. */
export function usuarioConCuenta(cuenta: string, azar: Uint8Array): Uint8Array<ArrayBuffer> {
  if (!StrKey.isValidContract(cuenta) || azar.length !== LARGO_AZAR) throw new TypeError("el número de usuario lleva una cuenta de contrato y 16 bytes al azar");
  const usuario = new Uint8Array(LARGO_DIRECCION + LARGO_AZAR);
  usuario.set(StrKey.decodeContract(cuenta), 0);
  usuario.set(azar, LARGO_DIRECCION);
  return usuario;
}

/** La cuenta que trae guardada una llave, o null si es de las que nacieron con la suya. */
export function cuentaDelUsuario(usuario: Uint8Array | null): string | null {
  return usuario?.length === LARGO_DIRECCION + LARGO_AZAR ? StrKey.encodeContract(usuario.subarray(0, LARGO_DIRECCION)) : null;
}
