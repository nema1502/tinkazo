import "../../src/styles.css";
import "../../src/iconos.css";
import { setLang } from "../../src/i18n";
import { hablarDeEventos } from "../../src/evento-textos";
import { abrirCompra } from "../../src/ui/comprar";
import { abrirHojaDeSumar } from "../../src/ui/sumar-sorteos";
import { abrirTuCuenta } from "../../src/ingreso/cuenta";
import { anotarDelMomento } from "../../src/ingreso/tecla";
import { marcaPara } from "../../src/llave/dueno";
import { vestirVentanas } from "../../src/ui/ventanas/vestir";
const q = new URLSearchParams(location.search);
const que = q.get("que") ?? "";
document.documentElement.dataset.theme = q.get("tema") ?? "light";
setLang(q.get("lang") === "en" ? "en" : "es");
localStorage.clear();
hablarDeEventos(true);
const idioma = (): "es" | "en" => (q.get("lang") === "en" ? "en" : "es");
const ANA = `tk:${"a".repeat(64)}`;
const correo = "ana.flores.organiza@example.org";
vestirVentanas({ cuenta: () => ({ label: "Tinkazo", address: ANA, name: "Ana Flores", mail: correo }) as never, enElMomento: () => false } as never);
const nunca = new Promise<never>(() => undefined);
const venta = { alta: null, paquetes: [{ id: "sorteo", usdc: "0.49", sorteos: 1, dias: 365, unidad: { minimo: 1, maximo: 50, paso: 1 } }] };
const [zona, caso] = que.split(":");
if (zona === "sumar") {
  const mis = { saldo: caso === "falta" ? "1.0000000" : "10.0000000", ventana: caso !== "siempre", correo, ...(caso === "siempre" ? {} : { solo: true }) };
  void abrirHojaDeSumar({ desde: "cuenta", venta: true, cupon: true, qrActiva: true, puedePrueba: () => false, regalo: async () => (caso === "siempre" || caso === "tarde" ? 5 : null), oferta: async () => venta, acceso: async () => true, recibir: async () => "error", misDolares: { leer: () => (caso === "leyendo" || caso === "tarde" ? nunca : Promise.resolve(mis)), ...(caso === "tarde" ? { soloPara: undefined } : {}), cantidad: caso === "siempre" ? 8 : null } } as never);
}
if (zona === "comprar") {
  let pagando = false;
  const abre = ["cerrada", "bloqueada", "otra", "elegir", "sin-red"].includes(caso ?? "");
  const pagos: Record<string, unknown> = { "en-camino": { estado: "incierto" }, llego: { estado: "salio", hash: "" }, listo: { estado: "salio", hash: "" }, vencio: { estado: "no-salio", motivo: "vencio" }, pausa: { estado: "no-salio", motivo: "pausa" }, "otro-pago": { estado: "no-salio", motivo: "otro-en-curso" }, "no-entro": { estado: "no-salio", motivo: "cancelado" } };
  if (caso === "sin-saber") pagando = true;
  const c = { persona: ANA, orden: "7KQ2M9XA", producto: "sorteo", cantidad: 5, total: "2.45", dias: 365, vale: Date.now() + 9e6, hasta: Date.now() - 1000 };
  void abrirCompra(caso === "sin-saber" ? { retomar: c } : { producto: "sorteo", cantidad: 5, total: "2.45", dias: 365, tenia: "10.0000000" }, {
    persona: ANA, correo, idioma,
    cuenta: { conVentana: () => caso === "google", abrir: async () => (caso === "google" ? nunca : abre ? { que: caso } : { que: "cuenta", cuenta: "G" }) as never },
    orden: async () => (caso === "pagando" ? nunca : { ok: true, datos: { id: "7KQ2M9XA", producto: "sorteo", usdc: caso === "cambio" ? "3" : "2.45", sorteos: 5, destino: "G", nota: "", memoId: "", enlace: "", vence: Date.now() + 9e6 } }) as never,
    pago: async () => (!pagando ? { ok: true, datos: { pagada: false, recibido: caso === "parte" ? "1" : "0", total: "2.45", minimo: "2.45" } } : caso === "sin-saber" ? { ok: false, clave: "", vars: {}, motivo: "orden-cerrada", estado: 410 } : caso === "listo" ? { ok: true, datos: { pagada: true, sorteos: { quedan: 8, proximoVence: null }, sigue: "lista" } } : { ok: false, clave: "", vars: {}, motivo: "sin-red", estado: 0 }) as never,
    armar: async () => (caso === "no-alcanza" ? { ok: false, motivo: "sin-saldo", falta: "1.4500000" } : { ok: true, xdr: "" }) as never,
    comprar: async () => (pagando = true) && pagos[caso ?? ""] as never,
    termino: () => undefined, alListo: () => undefined,
  });
}
if (zona === "cuenta") {
  localStorage.setItem("tinkazo.llave.mainnet.cuentas", JSON.stringify([{ cuenta: "CADH6HCP45N4TT2KTW2WXAXAJU63BAK5OHWX6SXUDALWAZTKUQXG23IW", dueno: marcaPara(ANA) }]));
  anotarDelMomento({ leida: true, quedan: caso === "cero" ? 0 : 3, de: ANA });
  abrirTuCuenta({ nombre: "Ana Flores", foto: "", correo, salir: () => undefined, persona: ANA, red: "mainnet" });
  if (caso === "plata") document.getElementById("in-mi-plata")?.click();
}
