/**
 * La configuración de la llave de quien organiza (`cfg.llave`): ajena a las altas y al proveedor, sin red ni objetos.
 *
 * `activa` es la única puerta de las rutas `/v1/llave/*`, y nace cerrada. Solo un "1" prende, y solo con TODO lo que el
 * contrato de las rutas pide para prenderla, bien escrito:
 *  - En la red principal: `LLAVE = "1"` y `LLAVE_MAINNET = "1"`. `LLAVE_PRUEBA` se ignora.
 *  - En la red de prueba: `LLAVE = "1"` y `LLAVE_PRUEBA = "1"`, y además cada pedido tiene que llegar a un anfitrión local
 *    (`soloLocal`: lo mira `index-llave.ts`). `LLAVE_PRUEBA` no figura en ningún wrangler.toml: la pone solo el corredor
 *    local, en su toml temporal.
 *  - En las dos: las cinco claves, `GOOGLE_CLIENT_ID` (en la red principal, nunca la audiencia de prueba), `LLAVE_RP_ID`,
 *    `LLAVE_ORIGENES`, el desplegador de la red (en la principal, el escrito en su fila: otra cuenta la deja apagada),
 *    `CUENTAS_SELLADORAS`, `SORTEO_SERVIDOR = "1"` (el sorteo de un sello con llave sale siempre por el servicio) y una
 *    sorteadora que pueda firmar: una `CUENTA_SORTEADORA` válida y `CLAVE_SORTEADORA`, una semilla cuya cuenta es esa (en la red
 *    de prueba también, desde el 9-dic: sin ella lo sellado no se podría sortear). En la de prueba, la sorteadora y el desplegador
 *    son cuentas distintas (`cuentas-repetidas`) y ninguna selladora puede ser una de las dos.
 *  - En la red principal, además, el sorteo por el servicio prendido de verdad, con la misma condición que `cfg.sorteoServidor`
 *    (`ALTAS = "1"`, además de la sorteadora); la patrocinadora y su firmante, las dos (`CUENTA_PATROCINADORA` válida tal cual la
 *    usa el portero, sin recortar, y una `CLAVE_PATROCINADOR` que el portero pueda leer: paga desde la primera y firma con la
 *    segunda, y sin cualquiera de las dos `/v1/sorteo` da 503); `CUENTA_COBROS` válida; `CLAVE_DESPLEGADOR` cuya cuenta es el
 *    desplegador (`clave-desplegador`); las cinco cuentas del portero (la patrocinadora, la sorteadora, la de cobros, la de
 *    `CLAVE_PATROCINADOR` y el desplegador) todas distintas (`cuentas-repetidas`); y ninguna selladora igual a una de esas
 *    cuentas: una selladora lleva solo su reserva, y otra clave firmando la misma cuenta haría chocar sus secuencias. En la red
 *    de prueba lo que pide la corrida local no cambia.
 * La renta de las cuentas (`renta.ts`, paquete G) tiene su propia cuenta de origen: `CUENTA_RENTA` y su semilla `CLAVE_RENTA`,
 * distinta de todas las otras cuentas del portero. Nunca usa el desplegador, así una creación de cuenta nunca espera por ella ni
 * comparte su secuencia. No es parte de lo que prende la llave: sin ella la renta no corre (y lo dice el estado), pero la llave
 * sigue. Lo que le falta va en `faltaRenta`.
 *
 * Cualquier cosa que falte o esté mal la deja apagada, con su nombre en `falta`. De `CLAVE_SORTEADORA`, `CLAVE_PATROCINADOR` y
 * `CLAVE_DESPLEGADOR` se deriva solo su cuenta pública, en el momento y leídas tal cual, como las lee el portero para firmar:
 * la semilla no se guarda en ningún lado ni se anota.
 *
 * Las claves (`SESION_SECRETO`, `PERSONA_SECRETO_V1`, `CORREO_SECRETO_V1`, `CLAVE_DESPLEGADOR` y `CLAVE_SELLADORAS`) se miran
 * acá (que estén, de 32 caracteres o más, las dos de cuentas con forma de semilla de Stellar, distintas entre sí y de
 * `CUPON_SECRETO` y `ADMIN_TOKEN`) pero no se guardan: las lee quien las usa. Lo que falta o está mal va en `falta` con
 * nombres fijos y sin valores, para la bitácora, y solo con `LLAVE = "1"`: con la llave apagada nada de esto se lee.
 */
import { Keypair, StrKey } from "@stellar/stellar-sdk/base";
import type { NombreRed } from "../config";
import { esCorreo, esEnlaceDeCorreo } from "../correo-bienvenida";
import { cuentaPatrocinadoraDe } from "../cuentas-portero";
import { desplegadorDe } from "./redes";

/**
 * Las cuentas públicas ya derivadas de las semillas de cada `env` (por el objeto `env`, que se borra con él): derivar cuesta
 * unas décimas de milisegundo y `leerConfig` corre varias veces por pedido. Guarda solo la cuenta pública, nunca la semilla.
 */
const cuentasDerivadas = new WeakMap<object, Map<string, string | null>>();

/**
 * La cuenta pública de la semilla que está en `env[variable]`, o null si no es una semilla válida. Nunca lanza. La semilla se
 * lee tal cual, sin recortar, como la lee el portero (`firmanteDe` en `index.ts`): con un espacio o un salto de línea de más,
 * el portero no puede firmar con ella, y entonces tampoco vale acá.
 */
function cuentaDeSemilla(env: Partial<EnvLlave>, variable: "CLAVE_SORTEADORA" | "CLAVE_PATROCINADOR" | "CLAVE_DESPLEGADOR" | "CLAVE_RENTA"): string | null {
  let delEnv = cuentasDerivadas.get(env);
  if (!delEnv) {
    delEnv = new Map();
    cuentasDerivadas.set(env, delEnv);
  }
  const sabida = delEnv.get(variable);
  if (sabida !== undefined) return sabida;
  const semilla = env[variable] ?? "";
  let cuenta: string | null = null;
  try {
    cuenta = StrKey.isValidEd25519SecretSeed(semilla) ? Keypair.fromSecret(semilla).publicKey() : null;
  } catch {
    cuenta = null;
  }
  delEnv.set(variable, cuenta);
  return cuenta;
}

export interface EnvLlave {
  RED?: string;
  /** Con `1`, la llave. En la red principal pide además `LLAVE_MAINNET`; en la de prueba, `LLAVE_PRUEBA`. */
  LLAVE?: string;
  LLAVE_MAINNET?: string;
  /** Solo la corrida local, nunca un wrangler.toml. En la red principal se ignora. */
  LLAVE_PRUEBA?: string;
  /** La audiencia de los tokens de Google de quien organiza. */
  GOOGLE_CLIENT_ID?: string;
  /** El RP ID de las passkeys (`tinkazo.app`; `localhost` en la corrida local). */
  LLAVE_RP_ID?: string;
  /** Los orígenes desde los que se aceptan la creación y la firma, separados por coma. */
  LLAVE_ORIGENES?: string;
  /** La cuenta G pública del desplegador. Tiene que ser la de `redes.ts` (en la red principal, la escrita en su fila). */
  CUENTA_DESPLEGADOR?: string;
  /** Las cuentas G que mandan los sellos, separadas por coma. */
  CUENTAS_SELLADORAS?: string;
  /** Con `1`, el correo de aviso al crear y al marcar una llave perdida. Pide el enlace de envío y el remitente. */
  LLAVE_AVISO_CORREO?: string;
  /** Con `1`, y con la llave prendida, el permiso por horas (`permiso.ts`): abrirlo, renovarlo y sellar con él. */
  LLAVE_PERMISO?: string;
  /** Con `1`, y con la llave prendida, entrar con la huella (`rutas-huella.ts`) y anotar quién es cada uno que entra con Google. */
  HUELLA_ENTRA?: string;
  /** El enlace de envío de correo de Cloudflare: con el aviso prendido, tiene que estar. */
  CORREO?: unknown;
  /** El remitente del correo: con el aviso prendido, una dirección con forma de correo. */
  CORREO_DE?: string;
  /** El sorteo por el servicio: la llave pide que esté en `1`, porque el sorteo de un sello con llave sale siempre por ahí. */
  SORTEO_SERVIDOR?: string;
  /** En la red principal, el sorteo por el servicio pide además las altas prendidas y la sorteadora (`cfg.sorteoServidor`). */
  ALTAS?: string;
  CUENTA_SORTEADORA?: string;
  /** La semilla de la sorteadora: en la red principal, su cuenta tiene que ser `CUENTA_SORTEADORA`. Nunca se guarda. */
  CLAVE_SORTEADORA?: string;
  /** Las otras cuentas G del portero: en la red principal, válidas, y ninguna selladora puede repetir una (ni la sorteadora). */
  CUENTA_PATROCINADORA?: string;
  CUENTA_COBROS?: string;
  /**
   * La semilla del Worker, firmante de la patrocinadora (no la patrocinadora): en la red principal tiene que poder leerse, y su
   * cuenta no puede ser una selladora. Nunca se guarda.
   */
  CLAVE_PATROCINADOR?: string;
  SESION_SECRETO?: string;
  PERSONA_SECRETO_V1?: string;
  CORREO_SECRETO_V1?: string;
  CLAVE_DESPLEGADOR?: string;
  CLAVE_SELLADORAS?: string;
  /** La cuenta G de origen de la renta de las cuentas (`renta.ts`): propia, con solo su reserva. */
  CUENTA_RENTA?: string;
  /** La semilla de la cuenta de la renta: su cuenta tiene que ser `CUENTA_RENTA`. Nunca se guarda. */
  CLAVE_RENTA?: string;
  /** Los secretos de hoy, solo para comprobar que ninguna clave de la llave los repite. */
  CUPON_SECRETO?: string;
  ADMIN_TOKEN?: string;
}

export interface ConfigLlave {
  /** Si las rutas de la llave atienden: solo con todo lo que pide el contrato. Con `false` contestan 404, como hoy. */
  activa: boolean;
  /** En la red de prueba: solo atienden pedidos a `127.0.0.1` o `localhost`. */
  soloLocal: boolean;
  googleClientId: string | null;
  rpId: string | null;
  origenes: string[];
  /** El desplegador propio, o null si es un hueco o no vino bien (entonces la llave queda apagada). */
  desplegador: string | null;
  selladoras: string[];
  avisoCorreo: boolean;
  /** El permiso por horas (`LLAVE_PERMISO`). Apagado, su ruta no existe y una firma hecha con él se rechaza como cualquier otra. */
  permiso: boolean;
  /** Entrar con la huella (`HUELLA_ENTRA`). Apagado, su ruta no existe y no se guarda el nombre de nadie. */
  huella: boolean;
  /** Lo que falta o está mal, con nombres fijos y sin valores. Vacío si `LLAVE` no es "1". */
  falta: string[];
  /**
   * La cuenta de origen de la renta (`CUENTA_RENTA`), o null si no vino bien: entonces la renta no corre, pero la llave sigue.
   * Nunca es el desplegador ni otra cuenta del portero.
   */
  renta: string | null;
  /** Por qué no hay cuenta de la renta (`cuenta-renta`, `clave-renta` o `renta-repetida`), sin valores. Vacío si la hay. */
  faltaRenta: string[];
}

/** Lo más corto que se acepta de una clave de la llave. */
export const CLAVE_LLAVE_MINIMO = 32;

/** La llave apagada: lo que vale siempre que `LLAVE` no sea "1". Un objeto nuevo cada vez: nadie comparte sus listas. */
const apagada = (): ConfigLlave => ({ activa: false, soloLocal: false, googleClientId: null, rpId: null, origenes: [], desplegador: null, selladoras: [], avisoCorreo: false, permiso: false, huella: false, falta: [], renta: null, faltaRenta: [] });

const ANFITRION = /^(?=.{1,253}$)[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)*$/;

/** El RP ID: un nombre de anfitrión en minúscula. En la red principal, con un punto y nunca `localhost`. */
function leerRpId(s: string | undefined, red: NombreRed): string | null {
  const v = (s ?? "").trim();
  if (!ANFITRION.test(v)) return null;
  if (red === "mainnet" && (v === "localhost" || !v.includes(".") || /^[\d.]+$/.test(v))) return null;
  return v;
}

/**
 * Los orígenes, separados por coma: cada uno escrito como origen (sin ruta ni barra), del RP ID o de un subdominio suyo. En
 * la red principal solo https. En la de prueba, también `http://localhost:puerto`. Uno mal escrito los deja a todos afuera.
 */
function leerOrigenes(s: string | undefined, rpId: string | null, red: NombreRed): string[] | null {
  const partes = (s ?? "")
    .split(",")
    .map((x) => x.trim())
    .filter(Boolean);
  if (!partes.length || !rpId) return null;
  const vistos = new Set<string>();
  for (const p of partes) {
    let u: URL;
    try {
      u = new URL(p);
    } catch {
      return null;
    }
    if (u.origin !== p) return null;
    const delRp = u.hostname === rpId || u.hostname.endsWith(`.${rpId}`);
    const local = red === "testnet" && u.protocol === "http:" && u.hostname === "localhost";
    if (!delRp || (u.protocol !== "https:" && !local)) return null;
    vistos.add(p);
  }
  return [...vistos];
}

/** Una cuenta G bien escrita (sin espacios alrededor), o null. Como `cuentaG` de `config.ts`. */
function cuentaG(s: string | undefined): string | null {
  const g = (s ?? "").trim();
  return g && StrKey.isValidEd25519PublicKey(g) ? g : null;
}

/**
 * Las selladoras: cuentas G distintas, ninguna igual al desplegador ni a una de `otras` (las otras cuentas del portero). Una mal
 * escrita o repetida las deja a todas afuera.
 */
function leerSelladoras(s: string | undefined, desplegador: string | null, otras: readonly string[]): string[] | null {
  const partes = (s ?? "")
    .split(",")
    .map((x) => x.trim())
    .filter(Boolean);
  if (!partes.length || new Set(partes).size !== partes.length) return null;
  return partes.every((g) => StrKey.isValidEd25519PublicKey(g) && g !== desplegador && !otras.includes(g)) ? partes : null;
}

/** Las cinco claves: las que faltan o están mal, por su nombre fijo, y si alguna repite otra o un secreto de hoy. */
function revisarClaves(env: Partial<EnvLlave>): string[] {
  const falta: string[] = [];
  const texto = (v: string | undefined) => (typeof v === "string" ? v : "");
  const secretos: Array<[string, string]> = [
    ["sesion-secreto", texto(env.SESION_SECRETO)],
    ["persona-secreto", texto(env.PERSONA_SECRETO_V1)],
    ["correo-secreto", texto(env.CORREO_SECRETO_V1)],
  ];
  for (const [nombre, valor] of secretos) if (valor.length < CLAVE_LLAVE_MINIMO) falta.push(nombre);
  const semillas: Array<[string, string]> = [
    ["clave-desplegador", texto(env.CLAVE_DESPLEGADOR)],
    ["clave-selladoras", texto(env.CLAVE_SELLADORAS)],
  ];
  for (const [nombre, valor] of semillas) if (!StrKey.isValidEd25519SecretSeed(valor)) falta.push(nombre);
  const cargadas = [...secretos, ...semillas].map(([, v]) => v).filter((v) => v.length > 0);
  const deHoy = [texto(env.CUPON_SECRETO), texto(env.ADMIN_TOKEN)].filter((v) => v.length > 0);
  if (new Set(cargadas).size !== cargadas.length || cargadas.some((v) => deHoy.includes(v))) falta.push("claves-iguales");
  return falta;
}

/**
 * `CORREO_SECRETO_V1` si se puede usar para las huellas de correo, aunque la llave esté apagada: lo pide el relleno de las
 * huellas de los regalos de antes, que se corre ANTES de prender la llave. De 32 caracteres o más y distinto de cada clave y
 * secreto cargado. null si no: las huellas hechas con otro secreto no se podrían comparar después, y el secreto no se rota.
 */
export function secretoDeCorreo(env: Partial<EnvLlave>): string | null {
  const correo = typeof env.CORREO_SECRETO_V1 === "string" ? env.CORREO_SECRETO_V1 : "";
  if (correo.length < CLAVE_LLAVE_MINIMO) return null;
  const otras = [env.SESION_SECRETO, env.PERSONA_SECRETO_V1, env.CLAVE_DESPLEGADOR, env.CLAVE_SELLADORAS, env.CUPON_SECRETO, env.ADMIN_TOKEN];
  return otras.some((v) => typeof v === "string" && v.length > 0 && v === correo) ? null : correo;
}

/** La audiencia de los tokens de mentira de la corrida local (`*.invalid`): nunca vale en la red principal. */
const AUDIENCIA_DE_PRUEBA = /\.invalid$/;

/** `cfg.llave` desde las variables del Worker. La red sale de `RED`, como en `leerConfig`. */
export function leerConfigLlave(env: Partial<EnvLlave>): ConfigLlave {
  if (env.LLAVE !== "1") return apagada();
  const red: NombreRed = env.RED === "mainnet" ? "mainnet" : "testnet";
  const falta: string[] = [];
  const interruptor = red === "mainnet" ? env.LLAVE_MAINNET === "1" : env.LLAVE_PRUEBA === "1";
  if (!interruptor) falta.push(red === "mainnet" ? "llave-mainnet" : "llave-prueba");
  const claves = revisarClaves(env);
  falta.push(...claves);
  const clienteLeido = (env.GOOGLE_CLIENT_ID ?? "").trim();
  const googleClientId = /^[A-Za-z0-9._-]{1,200}$/.test(clienteLeido) && !(red === "mainnet" && AUDIENCIA_DE_PRUEBA.test(clienteLeido)) ? clienteLeido : null;
  if (!googleClientId) falta.push("google-client-id");
  // El sorteo de un sello con llave sale siempre por el servicio: sin él, lo sellado no se podría sortear. Prendido de verdad, en
  // las dos redes: una sorteadora válida (en la principal, además, las altas: lo que pide `cfg.sorteoServidor`), cada parte con su
  // nombre.
  if (env.SORTEO_SERVIDOR !== "1") falta.push("sorteo-servidor");
  const sorteadora = cuentaG(env.CUENTA_SORTEADORA);
  if (red === "mainnet" && env.ALTAS !== "1") falta.push("altas");
  if (!sorteadora) falta.push("cuenta-sorteadora");
  // Y que la sorteadora pueda firmar: su semilla tiene que ser la de esa cuenta (sin ella, `/v1/sorteo` queda en 503).
  if (!sorteadora || cuentaDeSemilla(env, "CLAVE_SORTEADORA") !== sorteadora) falta.push("clave-sorteadora");
  const rpId = leerRpId(env.LLAVE_RP_ID, red);
  if (!rpId) falta.push("rp-id");
  const origenes = leerOrigenes(env.LLAVE_ORIGENES, rpId, red);
  if (!origenes) falta.push("origenes");
  let desplegador: string | null = null;
  try {
    desplegador = desplegadorDe(red, env.CUENTA_DESPLEGADOR);
  } catch {
    falta.push("cuenta-desplegador");
  }
  // En la red principal, las otras cuentas del portero tienen que estar, cada una con su nombre en `falta` (lo que no se pudo
  // leer nunca se saltea en silencio), y ninguna selladora repite una. La patrocinadora y la semilla del Worker van las dos,
  // sin derivar una de la otra: el portero paga desde `CUENTA_PATROCINADORA` y firma con `CLAVE_PATROCINADOR` (una firmante
  // de la patrocinadora, no la patrocinadora), y sin cualquiera de las dos `/v1/sorteo` da 503 (`servicio.ts`). La
  // patrocinadora se mira tal cual la usa el portero (`cuentaPatrocinadoraDe`, sin recortar): con un espacio de más el portero
  // no puede pagar con ella. Las cuatro, todas distintas: la de cobros mezclaría sus pagos con las cargas de otra (es la regla
  // de `cuenta-cobros-repetida`), la sorteadora igual a la patrocinadora firmaría con otra clave la misma cuenta, y la de la
  // semilla del Worker es una firmante aparte. El desplegador también entra: dos claves firmando la misma cuenta chocarían sus
  // secuencias. Y `CLAVE_DESPLEGADOR` es su maestra: su cuenta, leída tal cual como la lee el portero para firmar las
  // creaciones, tiene que ser el desplegador (`clave-desplegador`). La cuenta de la semilla del Worker tampoco puede ser una
  // selladora. En la de prueba, como lo pide la corrida local, menos la sorteadora y el desplegador: firman su propia cuenta con
  // otra clave cada uno, así que son distintos entre sí (`cuentas-repetidas`) y ninguna selladora puede ser una de los dos.
  const otras: string[] = [];
  if (red !== "mainnet") {
    const deLaPrueba = [sorteadora, desplegador].filter((g): g is string => g !== null);
    if (new Set(deLaPrueba).size !== deLaPrueba.length) falta.push("cuentas-repetidas");
    otras.push(...deLaPrueba);
  }
  if (red === "mainnet") {
    const cruda = cuentaPatrocinadoraDe(env);
    const patrocinadora = cruda !== null && StrKey.isValidEd25519PublicKey(cruda) ? cruda : null;
    const delWorker = cuentaDeSemilla(env, "CLAVE_PATROCINADOR");
    if (!patrocinadora) falta.push("cuenta-patrocinadora");
    if (!delWorker) falta.push("clave-patrocinador");
    const cobros = cuentaG(env.CUENTA_COBROS);
    if (!cobros) falta.push("cuenta-cobros");
    const delPortero = [patrocinadora, delWorker, sorteadora, cobros, desplegador].filter((g): g is string => g !== null);
    if (new Set(delPortero).size !== delPortero.length) falta.push("cuentas-repetidas");
    if (desplegador !== null && cuentaDeSemilla(env, "CLAVE_DESPLEGADOR") !== desplegador && !falta.includes("clave-desplegador")) falta.push("clave-desplegador");
    otras.push(...delPortero);
  }
  const selladoras = leerSelladoras(env.CUENTAS_SELLADORAS, desplegador, otras);
  if (!selladoras) falta.push("cuentas-selladoras");
  // La cuenta de la renta: válida, con su semilla, y distinta de todas las del portero (el desplegador, las selladoras, la
  // sorteadora, la patrocinadora y su firmante del Worker, la de cobros). Una cuenta compartida chocaría secuencias: la renta
  // tiene la suya justamente para que una creación de cuenta nunca espere por ella.
  const faltaRenta: string[] = [];
  const renta = cuentaG(env.CUENTA_RENTA);
  if (!renta) faltaRenta.push("cuenta-renta");
  else if (cuentaDeSemilla(env, "CLAVE_RENTA") !== renta) faltaRenta.push("clave-renta");
  const delPorteroTodas = [desplegador, sorteadora, cuentaPatrocinadoraDe(env), cuentaDeSemilla(env, "CLAVE_PATROCINADOR"), cuentaG(env.CUENTA_COBROS), ...(selladoras ?? [])];
  if (renta && delPorteroTodas.includes(renta)) faltaRenta.push("renta-repetida");
  // Con el aviso por correo prendido, lo que necesita para salir: sin eso se perdería en silencio un aviso de seguridad.
  if (env.LLAVE_AVISO_CORREO === "1") {
    if (!esEnlaceDeCorreo(env.CORREO)) falta.push("correo");
    if (!esCorreo((env.CORREO_DE ?? "").trim())) falta.push("correo-de");
  }
  return {
    // Prendida solo si no falta nada: el interruptor de su red también está en `falta` si no vino.
    activa: interruptor && falta.length === 0,
    soloLocal: red === "testnet",
    googleClientId,
    rpId,
    origenes: origenes ?? [],
    desplegador,
    selladoras: selladoras ?? [],
    avisoCorreo: env.LLAVE_AVISO_CORREO === "1",
    permiso: interruptor && falta.length === 0 && env.LLAVE_PERMISO === "1",
    huella: interruptor && falta.length === 0 && env.HUELLA_ENTRA === "1",
    falta,
    renta: faltaRenta.length === 0 ? renta : null,
    faltaRenta,
  };
}
