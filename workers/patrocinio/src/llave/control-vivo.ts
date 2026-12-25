/**
 * El control en vivo de la cuenta de sellar en el portero, antes de cada sello (decisión 14 del diseño): lo mismo que mira el
 * sitio (`src/llave/control-vivo.ts`, del paquete E), con la red del portero (`RedLlave`) y los mismos jueces puros, así los dos
 * lados nunca juzgan distinto. Tres lecturas en paralelo:
 *
 *  - la instancia de la cuenta (`getLedgerEntries`): un ejecutable de tipo Wasm con el código c514d35e, byte a byte;
 *  - `get_context_rules_count()` igual a 1 (solo la regla con la que nació). Con más, cada regla de más se lee en una vuelta más
 *    y tiene que ser un permiso por horas (`src/llave/permiso.ts`): otra cosa es una alteración. Vale también con el permiso
 *    apagado: una cuenta que abrió uno no puede quedar marcada como alterada por apagarlo;
 *  - `get_context_rule(0)`: tipo Default, sin vencimiento, sin políticas y un solo firmante igual byte a byte a
 *    `External(verificador, llave y credencial guardadas)`.
 *
 * Tres desenlaces (segunda opinión del 8-dic: archivada no es alterada):
 *  - `alterada`: una prueba de contenido distinto (otro código, otra regla, otro firmante, una política o un error del contrato
 *    al leer la regla). Solo esto marca la cuenta: 409 `cuenta-alterada` y el evento para la vigilancia.
 *  - `archivada`: el contenido está bien pero la instancia venció o está archivada. Las dos lecturas simuladas corren sobre lo
 *    archivado, así que el contenido se revisó entero igual. El sello la restaura en su misma transacción (desde el protocolo
 *    23 una invocación restaura sola lo que marca su simulación), dentro del tope propio, y lo paga la bolsa de sellos.
 *  - `sin-respuesta`: alguna lectura no contestó o no se puede leer. No se marca nada: 502 `red` y se vuelve a probar.
 */
import { Account, Operation, TransactionBuilder, xdr } from "@stellar/stellar-sdk/base";
import { CODIGO_REGLA_AUSENTE, claveDeInstancia, esIlegible, leerHuellaDeLaSimulacion, revisarCantidadDeReglas, revisarInstancia, revisarRegla } from "../../../../src/llave/control-vivo";
import { firmanteExterno } from "../../../../src/llave/firma";
import { type PermisoEnLaCuenta, leerReglaDePermiso, reglasConPermisos } from "../../../../src/llave/permiso";
import { ErrorDeRed } from "../red";
import type { RedLlave, SimulacionLlave } from "./red-llave";

/** `permisos`: los permisos por horas que tiene la cuenta, vencidos o no. Sin ninguno no viene. */
export type ResultadoDelControl = { estado: "ok"; permisos?: PermisoEnLaCuenta[] } | { estado: "archivada"; permisos?: PermisoEnLaCuenta[] } | { estado: "alterada"; motivo: string } | { estado: "sin-respuesta"; detalle: string };

/** Una cuenta cualquiera como origen de las lecturas simuladas: no firma ni gasta nada (la misma que usa el sitio). */
export const CUENTA_DE_CONSULTA = "GAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAWHF";

/** Lo que se espera de la cuenta: su dirección, la fila de la red y el firmante guardado al crearla. */
export interface CuentaParaControlar {
  cuenta: string;
  passphrase: string;
  codigoCuenta: string;
  verificador: string;
  /** El contrato del sorteo y el verificador Ed25519 de la red: lo único que puede nombrar una regla de permiso. */
  contrato: string;
  verificadorPermiso: string;
  /** Los otros contratos y verificadores oficiales de la red: una regla que los nombra es un permiso de antes. */
  otrosContratos: readonly string[];
  otrosVerificadoresPermiso: readonly string[];
  llave: Uint8Array;
  credencial: Uint8Array;
}

/** La transacción de una lectura simulada de la cuenta. Sin firma y sin vencimiento: no se manda nunca. */
export function lecturaDeLaCuenta(passphrase: string, cuenta: string, funcion: string, args: xdr.ScVal[] = []): string {
  return new TransactionBuilder(new Account(CUENTA_DE_CONSULTA, "0"), { fee: "100", networkPassphrase: passphrase })
    .addOperation(Operation.invokeContractFunction({ contract: cuenta, function: funcion, args }))
    .setTimeout(0)
    .build()
    .toXDR();
}

/** Lo que dijo una lectura simulada: su retorno y sus datos, una prueba de alteración (un error del contrato) o nada que sirva. */
type Simulada = { tipo: "bien"; retorno: string; datos: string } | { tipo: "error-del-contrato"; codigo: number } | { tipo: "sin-respuesta"; detalle: string };

function deLaSimulacion(r: PromiseSettledResult<SimulacionLlave>, que: string): Simulada {
  if (r.status === "rejected") {
    if (r.reason instanceof ErrorDeRed) return { tipo: "sin-respuesta", detalle: que };
    throw r.reason;
  }
  const s = r.value;
  if (!s.ok) return s.motivo === "fallaria" && s.codigoContrato !== undefined ? { tipo: "error-del-contrato", codigo: s.codigoContrato } : { tipo: "sin-respuesta", detalle: `${que}-simulacion` };
  return s.retorno ? { tipo: "bien", retorno: s.retorno, datos: s.datos } : { tipo: "sin-respuesta", detalle: `${que}-sin-retorno` };
}

/** Las reglas de más, leídas en paralelo: los permisos, o el veredicto si alguna no lo es o no se pudo leer. */
async function leerPermisos(red: Pick<RedLlave, "simular">, e: CuentaParaControlar, reglas: number, ledger: number | null): Promise<PermisoEnLaCuenta[] | ResultadoDelControl> {
  const lecturas = await Promise.allSettled(Array.from({ length: reglas - 1 }, (_, i) => red.simular(lecturaDeLaCuenta(e.passphrase, e.cuenta, "get_context_rule", [xdr.ScVal.scvU32(i + 1)]), "record")));
  const permisos: PermisoEnLaCuenta[] = [];
  let sinRespuesta: ResultadoDelControl | null = null;
  for (const [i, l] of lecturas.entries()) {
    const s = deLaSimulacion(l, "permiso");
    // Un nodo atrasado todavía no vio la regla recién abierta que otro ya contó: eso no prueba nada, y marcar la cuenta no tiene vuelta.
    if (s.tipo === "error-del-contrato" && s.codigo === CODIGO_REGLA_AUSENTE) {
      sinRespuesta = { estado: "sin-respuesta", detalle: "permiso-ausente" };
      continue;
    }
    if (s.tipo === "error-del-contrato") return { estado: "alterada", motivo: "otra-regla" };
    if (s.tipo === "sin-respuesta") {
      sinRespuesta = { estado: "sin-respuesta", detalle: s.detalle };
      continue;
    }
    const leida = leerReglaDePermiso(s.retorno, i + 1, e, ledger);
    if ("permiso" in leida) permisos.push(leida.permiso);
    else if (esIlegible(leida.motivo)) sinRespuesta = { estado: "sin-respuesta", detalle: leida.motivo };
    else return { estado: "alterada", motivo: "otra-regla" };
  }
  return sinRespuesta ?? permisos;
}

/** Las tres lecturas, en paralelo, y el veredicto (ver el comentario del archivo). Lanza solo un error que no es de la red. */
export async function controlEnVivo(red: Pick<RedLlave, "leerEntradas" | "simular">, e: CuentaParaControlar): Promise<ResultadoDelControl> {
  const firmante = firmanteExterno(e.verificador, e.llave, e.credencial);
  const instancia = claveDeInstancia(e.cuenta);
  const clave = instancia.toXdr("base64");
  const [leida, cantidadSim, reglaSim] = await Promise.allSettled([
    red.leerEntradas([clave]),
    red.simular(lecturaDeLaCuenta(e.passphrase, e.cuenta, "get_context_rules_count"), "record"),
    red.simular(lecturaDeLaCuenta(e.passphrase, e.cuenta, "get_context_rule", [xdr.ScVal.scvU32(0)]), "record"),
  ]);
  if (leida.status === "rejected" && !(leida.reason instanceof ErrorDeRed)) throw leida.reason;
  const cantidad = deLaSimulacion(cantidadSim, "cantidad");
  const regla = deLaSimulacion(reglaSim, "regla");
  const entrada = leida.status === "fulfilled" ? leida.value.entradas.get(clave) : undefined;
  const huellas = [cantidad, regla].flatMap((s) => {
    const h = s.tipo === "bien" ? leerHuellaDeLaSimulacion(s.datos, instancia) : null;
    return h ? [h] : [];
  });
  const motivoInstancia = entrada ? revisarInstancia(entrada.datos, e.cuenta, e.codigoCuenta) : null;
  const reglas = cantidad.tipo === "bien" ? reglasConPermisos(cantidad.retorno) : null;
  const motivoCantidad = cantidad.tipo === "bien" && reglas === null ? revisarCantidadDeReglas(cantidad.retorno) : null;
  const motivoRegla = regla.tipo === "bien" ? revisarRegla(regla.retorno, firmante) : null;
  const prueba = (m: string | null): m is string => m !== null && !esIlegible(m);
  // Primero lo que prueba una alteración: contenido legible y distinto, en cualquiera de las lecturas.
  if (prueba(motivoInstancia)) return { estado: "alterada", motivo: motivoInstancia };
  // El código que corrió la simulación es el de la instancia: otro prueba la alteración aunque la instancia no se haya leído.
  if (huellas.some((h) => h.codigos.some((c) => c !== e.codigoCuenta))) return { estado: "alterada", motivo: "otro-codigo" };
  if (prueba(motivoCantidad)) return { estado: "alterada", motivo: motivoCantidad };
  if (prueba(motivoRegla)) return { estado: "alterada", motivo: motivoRegla };
  if (cantidad.tipo === "error-del-contrato") return { estado: "alterada", motivo: "cantidad-error-del-contrato" };
  if (regla.tipo === "error-del-contrato") return { estado: "alterada", motivo: "regla-error-del-contrato" };
  // Las reglas de más: una que no es un permiso también prueba la alteración.
  const permisos = reglas === null ? [] : await leerPermisos(red, e, reglas, leida.status === "fulfilled" ? leida.value.ledger : null);
  if (!Array.isArray(permisos) && permisos.estado === "alterada") return permisos;
  // Después, lo que no contestó o no se puede leer: no se decide nada.
  if (leida.status === "rejected") return { estado: "sin-respuesta", detalle: "instancia" };
  if (motivoInstancia !== null) return { estado: "sin-respuesta", detalle: motivoInstancia };
  if (cantidad.tipo === "sin-respuesta") return { estado: "sin-respuesta", detalle: cantidad.detalle };
  if (motivoCantidad !== null) return { estado: "sin-respuesta", detalle: motivoCantidad };
  if (regla.tipo === "sin-respuesta") return { estado: "sin-respuesta", detalle: regla.detalle };
  if (motivoRegla !== null) return { estado: "sin-respuesta", detalle: motivoRegla };
  if (!Array.isArray(permisos)) return permisos;
  const conPermisos = permisos.length > 0 ? { permisos } : {};
  const archivadaPorLaSimulacion = huellas.some((h) => h.instanciaArchivada && h.codigos.length > 0);
  // La red no devolvió la instancia, o la devolvió sin su vida: archivada solo si la simulación la lista entre las archivadas y
  // corrió el código propio.
  if (!entrada || entrada.vivaHasta === null) return archivadaPorLaSimulacion ? { estado: "archivada", ...conPermisos } : { estado: "sin-respuesta", detalle: entrada ? "ttl-ilegible" : "sin-instancia" };
  return { estado: entrada.vivaHasta < leida.value.ledger ? "archivada" : "ok", ...conPermisos };
}
