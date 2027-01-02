/**
 * Todas las pantallas que puede ver una persona, con datos de ejemplo. Las recorren la prueba (`pantalla.test.ts`) y el muestrario que les saca una
 * foto a todas (`prueba-local/muestrario.mjs`). No entra en la página que se publica.
 */
import { comunDe, contratoDe } from "../../../src/dolares/ayuda-de-pruebas";
import type { Envio, Estado, PedidoVivo } from "./camino";

export const NORA = comunDe("nora"), CASA = "0x5aAeb6053F3E94C9b9A09f33669435E7Ef1BeAed";
const ANA = contratoDe("ana"), D = 10_000_000n, H = "ab".repeat(32);
const aCuenta: Envio = { por: "cuenta", a: NORA, monto: 20n * D, costo: 0n, esPrueba: false, ojo: null };
const aCasa: Envio = { por: "casa", a: CASA, monto: 20n * D, costo: 579_010n, esPrueba: false, ojo: null };
const prueba: Envio = { ...aCasa, monto: D, esPrueba: true };
const pruebaACuenta: Envio = { ...aCuenta, monto: D, esPrueba: true };
const vivo: PedidoVivo = { a: NORA, monto: 20n * D, minutos: 118 };

export const TODAS: Record<string, Estado> = {
  "otro-navegador": { en: "otro-navegador" },
  "otro-lugar": { en: "otro-lugar" },
  inicio: { en: "inicio" },
  "inicio-aviso": { en: "inicio", aviso: "no-se-completo" },
  huella: { en: "huella" },
  buscando: { en: "trabajando", que: "buscando" },
  mandando: { en: "trabajando", que: "mandando" },
  "sin-cuenta": { en: "sin-cuenta" },
  "no-abre": { en: "no-abre" },
  "no-se-sabe": { en: "no-se-sabe" },
  "mi-direccion": { en: "mi-direccion", falla: "no-es" },
  "mi-direccion-secreta": { en: "mi-direccion", falla: "secreta" },
  anulando: { en: "trabajando", que: "anulando" },
  hay: { en: "hay", monto: 20n * D },
  "hay-con-pedido": { en: "hay", monto: 20n * D, solo: true, pedido: vivo, aviso: "no-se-anulo" },
  "hay-pedido-mandado": { en: "hay", monto: 19n * D, aviso: "pedido-mandado" },
  dudosa: { en: "dudosa", montos: [0n, 20n * D] },
  vacia: { en: "vacia", yaSaco: false },
  "ya-saco": { en: "vacia", yaSaco: true },
  "a-donde": { en: "a-donde", monto: 20n * D },
  "sin-lugar": { en: "sin-lugar" },
  "pegar-casa": { en: "pegar", por: "casa", texto: "", falla: null },
  "pegar-cuenta": { en: "pegar", por: "cuenta", texto: "", falla: null },
  "pegar-de-base": { en: "pegar", por: "cuenta", texto: CASA, falla: "es-de-base" },
  "pegar-de-una-casa": { en: "pegar", por: "cuenta", texto: "", falla: "de-una-casa" },
  "pegar-del-dolar": { en: "pegar", por: "casa", texto: "", falla: "no-es-una-cuenta" },
  "pegar-sin-puente": { en: "pegar", por: "casa", texto: CASA, falla: "puente-caido" },
  "confirmar-con-pedido": { en: "confirmar", envio: aCuenta, pedido: vivo },
  "confirmar-prueba-cuenta": { en: "confirmar", envio: { ...pruebaACuenta, ojo: "sin-saber-de-quien" } },
  "confirmar-parece-casa": { en: "confirmar", envio: { ...pruebaACuenta, ojo: "parece-de-una-casa" } },
  "confirmar-parece-casa-todo": { en: "confirmar", envio: { ...aCuenta, monto: D, ojo: "parece-de-una-casa" } },
  "confirmar-cuenta": { en: "confirmar", envio: aCuenta },
  "confirmar-casa": { en: "confirmar", envio: { ...aCasa, ojo: "sin-control" }, aviso: "paso-el-tiempo" },
  "confirmar-prueba": { en: "confirmar", envio: prueba },
  "falta-una": { en: "falta-una", envio: aCasa },
  "falta-una-costo": { en: "falta-una", envio: aCasa, aviso: "costo-de-nuevo" },
  "falta-pagar": { en: "falta-pagar", envio: aCuenta, ajeno: false, conOtra: true },
  "falta-pagar-ajeno": { en: "falta-pagar", envio: aCuenta, ajeno: true, conOtra: false },
  "para-otro": { en: "para-otro", envio: aCuenta, falta: 1 },
  pedido: { en: "pedido", envio: aCuenta, texto: "SALIDA-PRUEBA1.AAAA.FIN" },
  "no-salio": { en: "no-salio", porque: "otra", ajeno: false },
  "no-salio-no-abre": { en: "no-salio", porque: "no-abre", ajeno: false },
  "no-salio-ajeno": { en: "no-salio", porque: "otra", ajeno: true },
  "no-se-sabe-si-salio": { en: "no-se-sabe-si-salio", ajeno: false },
  "no-se-sabe-si-salio-ajeno": { en: "no-se-sabe-si-salio", ajeno: true },
  "listo-cuenta": { en: "listo", envio: aCuenta, comprobante: H, llego: true, ajeno: false },
  "listo-sin-comprobante": { en: "listo", envio: aCuenta, comprobante: null, llego: true, ajeno: false },
  "en-camino": { en: "listo", envio: aCasa, comprobante: H, llego: false, ajeno: false },
  "en-camino-prueba": { en: "listo", envio: prueba, comprobante: null, llego: false, ajeno: false },
  tarda: { en: "listo", envio: aCasa, comprobante: H, llego: false, ajeno: false, tarda: true },
  "tarda-prueba": { en: "listo", envio: prueba, comprobante: H, llego: false, ajeno: false, tarda: true },
  "sin-terminar": { en: "listo", envio: aCasa, comprobante: H, llego: false, ajeno: false, tarda: true, datos: "receiveMessage" },
  "sin-terminar-prueba": { en: "listo", envio: prueba, comprobante: null, llego: false, ajeno: false, tarda: true, datos: "receiveMessage" },
  "llego-la-prueba": { en: "llego-la-prueba", envio: prueba, comprobante: `0x${H}` },
  "llego-la-prueba-cuenta": { en: "llego-la-prueba", envio: pruebaACuenta, comprobante: H },
  "no-llego": { en: "no-llego", envio: prueba, comprobante: null },
  "no-llego-cuenta": { en: "no-llego", envio: pruebaACuenta, comprobante: H },
  ayudar: { en: "ayudar", falla: "vencido" },
  "ayudar-ver": { en: "ayudar-ver", envio: aCuenta, de: ANA },
  "ayudar-listo": { en: "listo", envio: aCuenta, comprobante: H, llego: true, ajeno: true },
};
