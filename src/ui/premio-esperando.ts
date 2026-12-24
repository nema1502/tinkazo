/**
 * Tenés un premio esperando (issue 848). Quien ganó en un evento y entra solo a la página, desde cualquier aparato, lo ve apenas entra: una
 * línea debajo de la cabecera con el botón que lleva derecho a recibirlo. No hace falta el enlace del evento ni acordarse de su nombre.
 *
 * La sala contesta solo los premios de quien pregunta, y hay tres formas de probar quién es: el token que Google entrega en el momento de
 * entrar (`preguntarConGoogle`, desde la ventana de entrar), el pase que la sala dio esa vez, para quien vuelve con su sesión abierta, o la
 * sesión del proveedor de cuentas. Las dos últimas, una vez por cuenta y por página. Nunca se manda un correo escrito.
 *
 * Es una línea y no una ventana, y no se pone en el momento del sorteo: si la respuesta llega tarde, queda para la próxima vez que abra la
 * página. Si la sala no contesta no se dice nada.
 */
import { getLang, onLangChange } from "../i18n";
import type { Lang } from "../idioma";
import { servicioDeSala } from "../sala/cliente";
import { senalConPlazo } from "../senal-con-plazo";
import { activeWallet } from "../stellar/wallet-lite";
import { ponerBajoLaCabecera } from "./bajo-la-cabecera";
import { nadaSeAbreSolo } from "./cuenta-lista-flujo";
import "./cupon-franja.css";
import { seEstaSellando } from "./modo-ui";
import { type PremioQueEspera, elPaseDe, guardarElPase, guardarLosQueEsperan, losQueEsperanA, olvidarElPase, olvidarElPaseSiSalio, premiosDe, recienDijoQueNo } from "./premio-esperando-guardado";
import { pideLaVentanaDelPremio } from "./premio-pide";
import { currentSession } from "./wallet-ui";

export const TEXTOS_DEL_QUE_ESPERA: Record<Lang, { titulo: string; da: string; boton: string; falta: string; faltaSinNombre: string; verCodigo: string }> = {
  es: {
    titulo: "Tenés un premio esperando.",
    da: "Lo da {empresa}.",
    boton: "Recibir mi premio",
    falta: "Falta que {empresa} vea tu código.",
    faltaSinNombre: "Falta que quien organiza vea tu código.",
    verCodigo: "Ver mi código",
  },
  en: {
    titulo: "You have a prize waiting.",
    da: "It is given by {empresa}.",
    boton: "Get my prize",
    falta: "{empresa} still has to see your code.",
    faltaSinNombre: "The organizer still has to see your code.",
    verCodigo: "See my code",
  },
};

const ID = "premio-espera";
/** Cuánto se espera a la sala. */
const TOPE_MS = 10_000;

/** Lo que contestó la sala. `pase` viene solo al preguntar con el token de Google. */
interface MisPremios {
  premios: PremioQueEspera[];
  pase?: string;
}

/** Los premios de quien prueba ser con `quien`, `no-vale` si eso ya no prueba nada, o `null` si la sala no contestó o no lo atiende. */
export async function pedirMisPremios(quien: { google: string } | { sesion: string } | { pase: string }, servicio: string = servicioDeSala(), pedir: typeof fetch = fetch): Promise<MisPremios | "no-vale" | null> {
  try {
    // Sin tipo de contenido: un pedido simple no pide permiso antes al servicio.
    const r = await pedir(`${servicio}/v1/mis-premios`, { method: "POST", body: JSON.stringify(quien), signal: senalConPlazo(TOPE_MS) });
    if (!r.ok) return r.status === 401 ? "no-vale" : null;
    const x = (await r.json()) as { premios?: unknown; pase?: unknown } | null;
    return { premios: premiosDe(x?.premios), ...(typeof x?.pase === "string" ? { pase: x.pase } : {}) };
  } catch {
    return null;
  }
}

/** A dónde lleva el botón: recibir ese premio, en el modo oficial. En una prueba local sigue hablando con la misma sala. */
export function direccionDeRecibir(sala: string, aca: string): string {
  const { hostname, searchParams } = new URL(aca);
  const p = new URLSearchParams({ red: "oficial", premio: "1", cobrar: sala });
  const otra = searchParams.get("sala");
  if (otra !== null && ["localhost", "127.0.0.1"].includes(hostname)) p.set("sala", otra);
  return `/?${p.toString()}`;
}

/** En la página que ya está recibiendo un premio, o en una demostración, la línea no va. Tampoco donde su botón no abriría nada. */
function vaEnEstaPagina(): boolean {
  const p = new URLSearchParams(location.search);
  return pideLaVentanaDelPremio("mainnet") && !["premio", "demo", "pose"].some((k) => p.has(k));
}

/** Pone, cambia o saca la línea, según lo que se sabe de la cuenta que está adentro. */
function pintar(): void {
  const cuenta = currentSession()?.address ?? null;
  const premio = cuenta === null || !vaEnEstaPagina() ? undefined : losQueEsperanA(cuenta, Date.now())[0];
  const puesta = document.getElementById(ID);
  if (premio === undefined) return puesta?.remove();
  // En el momento del sorteo no aparece nada nuevo.
  if (!puesta && (seEstaSellando() || nadaSeAbreSolo())) return;
  const t = TEXTOS_DEL_QUE_ESPERA[getLang()];
  const linea = puesta ?? document.createElement("div");
  const texto = document.createElement("p");
  texto.className = "cupon-franja-t";
  const falta = premio.falta === "codigo";
  const deQuien = premio.empresa === "" ? (falta ? [t.faltaSinNombre] : []) : [t[falta ? "falta" : "da"].replace("{empresa}", () => premio.empresa)];
  texto.textContent = [t.titulo, ...deQuien].join(" ");
  const boton = document.createElement("button");
  boton.type = "button";
  boton.className = "cupon-franja-b";
  boton.textContent = falta ? t.verCodigo : t.boton;
  boton.addEventListener("click", () => location.assign(direccionDeRecibir(premio.sala, location.href)));
  linea.replaceChildren(texto, boton);
  if (puesta) return;
  linea.id = ID;
  linea.className = "cupon-franja";
  linea.setAttribute("role", "status");
  ponerBajoLaCabecera(linea);
}

/** Lo que contestó la sala, hasta que se sepa a nombre de qué cuenta guardarlo: la ventana de entrar lo pide antes de que la página la tome. */
let recienDichos: MisPremios | null = null;

/** La cuenta que nace del Google de Tinkazo se nombra con su clave (`tk:`). */
const esPropia = (cuenta: string): boolean => cuenta.startsWith("tk:");

function alCambiarLaSesion(): void {
  const cuenta = currentSession()?.address ?? null;
  if (cuenta !== null && recienDichos !== null && esPropia(cuenta)) {
    guardarLosQueEsperan(cuenta, recienDichos.premios);
    if (recienDichos.pase !== undefined) guardarElPase(cuenta, recienDichos.pase);
    recienDichos = null;
    // Se acaba de preguntar: el pase es para la próxima vez que abra la página.
    preguntadas.add(cuenta);
  }
  if (cuenta === null) olvidarElPaseSiSalio();
  pintar();
  if (cuenta !== null) void preguntarConLaSesion(cuenta);
}

/** Quien acaba de entrar con el Google de Tinkazo: se pregunta con ese token, que no se guarda. Nunca lanza. */
export async function preguntarConGoogle(token: unknown): Promise<void> {
  if (typeof token !== "string") return;
  const dichos = await pedirMisPremios({ google: token });
  if (dichos === null || dichos === "no-vale") return;
  recienDichos = dichos;
  mirarSiHayUnPremio();
  alCambiarLaSesion();
}

const preguntadas = new Set<string>();

/** Con qué prueba quién es la cuenta que ya estaba adentro: su pase, con el Google de Tinkazo, o su sesión del proveedor de cuentas. */
function pruebaDe(cuenta: string): (() => Promise<{ pase: string } | { sesion: string } | null>) | null {
  if (esPropia(cuenta)) {
    const pase = elPaseDe(cuenta);
    return pase === null ? null : async () => ({ pase });
  }
  const w = activeWallet() as unknown as { tokenDeSesion?: () => Promise<string | null> } | null;
  const token = w?.tokenDeSesion;
  if (typeof token !== "function") return null;
  return async () => {
    const sesion = await token.call(w).catch(() => null);
    return sesion === null ? null : { sesion };
  };
}

/**
 * Quien ya estaba adentro: se pregunta una vez por cuenta en esta página. Con la sesión del proveedor cada pregunta es también un pedido a él:
 * si hace un rato no había ninguno, no se repite.
 */
async function preguntarConLaSesion(cuenta: string): Promise<void> {
  if (preguntadas.has(cuenta) || !vaEnEstaPagina() || recienDijoQueNo(cuenta, Date.now())) return;
  const prueba = pruebaDe(cuenta);
  if (prueba === null) return;
  preguntadas.add(cuenta);
  const quien = await prueba();
  const dichos = quien === null ? null : await pedirMisPremios(quien);
  if (dichos === "no-vale" && quien !== null && "pase" in quien) olvidarElPase();
  if (dichos === null || dichos === "no-vale" || currentSession()?.address !== cuenta) return;
  guardarLosQueEsperan(cuenta, dichos.premios, esPropia(cuenta) ? undefined : Date.now());
  pintar();
}

let escuchando = false;

/** Empieza a mirar quién entra. Una sola vez por página. */
export function mirarSiHayUnPremio(): void {
  if (escuchando) return;
  escuchando = true;
  document.addEventListener("tinkazo:sesion", alCambiarLaSesion);
  onLangChange(pintar);
  alCambiarLaSesion();
}
