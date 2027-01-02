/**
 * Conecta las pantallas del celular (`DepsDelCelular`) con lo de verdad en una campaña de personas: la sala, el botón de Google
 * del sitio y la llave de este celular. Hace lo mismo que `conectar.ts` para las campañas de cuentas, sin billetera: la persona
 * entra con Google, la página le manda su token de identidad a la sala y la sala la anota por su línea. No se carga el kit del
 * proveedor de cuentas ni se espera ninguna cuenta.
 *
 * Reglas que se cumplen acá:
 *  - El token de Google vive solo en esta función, en una variable, hasta que el alta sale bien o la sala lo rechaza. No se
 *    guarda, no se escribe en la consola ni en ningún error.
 *  - Lo único que el celular recuerda es la llave de este aparato y el recuerdo de siempre (`memoria.ts`), sin cuenta. Quien
 *    vuelve a abrir el enlace ve que está adentro por esa llave, sin entrar de nuevo.
 *  - Con 150 celulares a la vez, las consultas se desparraman en el tiempo y los reintentos del alta tienen tope.
 *  - El permiso para guardar el perfil (`perfil: true`) viaja en el alta solo si la pantalla le dijo a la persona qué se guarda.
 *    Eso pide dos cosas: que esta página se construyó para guardarlo (`permisoDePerfil`) y que la sala, en su estado público,
 *    dijo que lo guarda. Sin eso la pantalla dice lo de siempre y el cuerpo del alta es el de siempre, letra por letra: una
 *    página vieja en la memoria de un celular, o una sala apagada, nunca hacen guardar nada ni prometen que se guarda.
 *  - El permiso es el de la nota que la persona tenía a la vista cuando tocó el botón de Google, y no el de la última vez que se
 *    pintó la nota. El botón avisa del toque (`click_listener` del botón de Google) y en ese instante se fija lo que decía la nota
 *    pintada junto a él. Si el botón no avisa, vale la nota de cuando llega el token, y solo si no cambió nunca con esta página
 *    abierta: ante la duda no hay permiso. Después de entrar, los dos textos siguen a ese permiso, para que la pantalla no diga
 *    que se guarda lo que no se va a guardar, y el alta lo manda solo si la sala sigue diciendo que guarda.
 */

import type { Lang } from "../idioma";
import { cifrarEquipo } from "../equipos/datos";
import { hayLlaveDelCelular, llaveDelCelular, olvidarLlaveDelCelular } from "../equipos/celular";
import { estadoPublico, type DependenciasDeCampana, type SosiegoDelAlta } from "../sala/campana";
import {
  anotarPersonaEnCampana,
  miCodigoVisto,
  miEstadoDePersona,
  resultadoDeCampanaDePersona,
  soltarEnLaSala,
  type CuerpoDeAltaDePersona,
} from "../sala/celular-persona";
import { servicioDeSala } from "../sala/cliente";
import type { NetworkName } from "../stellar/config";
import { pintarResultado, textoDeErrorDeAlta } from "./adentro";
import { aislarDelGuion } from "./aislar";
import type { DepsDelCelular, EstadoPropio, EstadoPublico, Fase, ResultadoDelAlta } from "./celular";
import { avisarLasSueltas, cerrarSuCuenta, dejarLaDeQuienVolvio, hayAlguienQueVolvio, llaveSinGuardar, quedaSuCuenta, sacarLaDeQuienVolvio, soltarLaLlave } from "./celular-prestado";
import { MIRAR_EL_SELLO_MS, crearEnVivo } from "./en-vivo";
import type { Campana } from "./modelo";
import { botonDeGoogle, cargarElGuionDeGoogle, nombreDeLaCredencial, type BotonDeGoogleDeVerdad } from "./google";
import {
  almacenEnMemoria,
  CONSULTA_ESTIRADA_MS,
  ESPERA_DE_LA_PRIMERA_MS,
  type BaseDelCelular,
} from "./conectar";
import { borrarMemoria, conCandado, leerMemoria, SIN_CUENTA } from "./memoria";
import { PANTALLAS_DE_PERSONA } from "./pantallas-persona";
import { boton, caja, paraSeguir } from "./piezas";
import { permisoDePerfil } from "./persona-bandera";
import { sustituir } from "./sustituir";
import { TEXTOS_DEL_PERFIL, claveConPerfil, enlaceALosTerminos } from "./textos-perfil";
import { VENTANA_RAPIDA_ENCENDIDA } from "./ventana-rapida";
import type { LugarDeVolver } from "./volver-con-google";
import { recargarPagina } from "../se-va";

// La página lo pide con esta misma descarga cuando la sala ya no existe: uno aparte lo tendría que nombrar la entrada, que está en su tope.
export { salaBorrada } from "./sala-borrada";

export interface PiezasDeLaPersona {
  base: BaseDelCelular;
  campana: Campana;
  servicio: string;
  sala: string;
  /** La clave del QR, que cifra el nombre. Viene del fragmento de la dirección y no sale de la página. */
  clave: string;
  /** El pase del QR, o null si el enlace no lo trae. */
  pase: string | null;
  /** El botón de Google del sitio. */
  google: BotonDeGoogleDeVerdad;
  /** Donde vive la memoria del celular (`localStorage`), o null si el navegador lo bloquea. */
  memoria: Storage | null;
  red: NetworkName;
  /** Si el navegador dice que no hay conexión: sin ella no se manda nada. */
  enLinea: () => boolean;
  /** El enlace de esta página. */
  enlace: () => string;
  /** Un solo alta a la vez por celular, aunque haya dos pestañas. */
  bloquear?: <T>(nombre: string, trabajo: () => Promise<T>) => Promise<T>;
  /** Para pedir sin la red de verdad. */
  dep?: DependenciasDeCampana;
  /** Empieza la página de nuevo, con lo que la sala diga ahora de este celular. */
  recargar?: () => void;
}

/**
 * Cuánto se da por abierta la ventana de Google después de un toque en su botón. Google no avisa cuando la persona la cierra
 * sin entrar: pasado este tiempo la entrada se da por abandonada, y la pantalla puede volver a pintarse.
 */
export const ENTRADA_EN_CURSO_MS = 3 * 60_000;

/** Las pantallas de antes del sorteo. */
const ANTES_DEL_SORTEO: readonly string[] = ["lista", "previa", "hola", "adentro"];
/** Las que no dicen en qué va el sorteo. */
const noDiceNada = (pantalla: string): boolean => ["sin-red", "pase", "llena", "apagada"].includes(pantalla);

const esperar = (ms: number): Promise<void> =>
  new Promise((resolver) => {
    setTimeout(resolver, ms);
  });

/**
 * Las dependencias del celular de personas con lo del navegador: el botón de Google del sitio (su guion baja recién cuando la
 * pantalla necesita el botón, y antes la página deja de decir de dónde viene, ver `aislar.ts`), la sala de esta página, el
 * almacenamiento y el candado entre pestañas. Vive acá y no en la página (`participar.ts`): solo lo usa una campaña de personas,
 * y así baja con su conexión en lugar de con la entrada que baja todo celular.
 */
export function depsDePersonaEnElNavegador(o: {
  base: BaseDelCelular;
  campana: Campana;
  enlace: { sala: string; clave: string; pase: string | null };
  clienteId: string;
  memoria: Storage | null;
  red: NetworkName;
}): DepsDelCelular {
  return depsDePersona({
    base: o.base,
    campana: o.campana,
    servicio: servicioDeSala(),
    sala: o.enlace.sala,
    clave: o.enlace.clave,
    pase: o.enlace.pase,
    google: botonDeGoogle({
      clienteId: o.clienteId,
      idioma: o.base.idioma,
      oscuro: temaOscuro,
      // Antes de que el guion de Google entre a la página: sin referencia (ver `aislar.ts`).
      cargar: () => {
        aislarDelGuion();
        return cargarElGuionDeGoogle();
      },
    }),
    memoria: o.memoria,
    red: o.red,
    enLinea: () => navigator.onLine !== false,
    enlace: () => location.href,
    ...conCandado(),
  });
}

/** Si la página está en tema oscuro: el de la dirección, o el del sistema si la dirección no fuerza ninguno. */
function temaOscuro(): boolean {
  const forzado = document.documentElement.dataset.theme;
  if (forzado === "dark") return true;
  if (forzado === "light") return false;
  return typeof window.matchMedia === "function" && window.matchMedia("(prefers-color-scheme: dark)").matches;
}

/**
 * Lo que se le dice a quien tiene más de un celular, o salió de la lista y puede volver. Los que empiezan con `quien` son para el celular que
 * alguien dejó por otro: lo puede estar mirando ella o quien se lo prestó, y sirven para los dos.
 */
type TextoDeSusCelulares =
  | "puedeVolver" | "cerroAntes" | "escanea" | "suCodigo" | "verloAca" | "quienGano" | "quienCodigo" | "quienSalio" | "quienMotivo" | "quienPuede" | "quienCerro" | "quienEscanea";
export const TEXTOS_DE_SUS_CELULARES: Record<Lang, Record<TextoDeSusCelulares, string>> = {
  es: {
    puedeVolver: "Ya podés volver a la lista. Anotate de nuevo.",
    cerroAntes: "La lista cerró antes de que te anotaras de nuevo.",
    escanea: "Todavía no estás en la lista. Escaneá el QR del stand para anotarte de nuevo.",
    suCodigo: "Tu código está guardado. Si este celular es tuyo, miralo acá.",
    verloAca: "Verlo acá",
    quienGano: "Quien se anotó acá ganó",
    quienCodigo: "Si sos vos, tu código está en el otro celular donde entraste. Si no lo tenés, preguntá en el stand.",
    quienSalio: "Quien se anotó acá salió de la lista",
    quienMotivo: "Si sos vos, mirá el motivo en el otro celular donde entraste.",
    quienPuede: "Quien se anotó acá puede volver a la lista. Si sos vos, anotate de nuevo.",
    quienCerro: "La lista cerró antes de que se anotara de nuevo.",
    quienEscanea: "Quien se anotó acá todavía no está en la lista. Para anotarte, escaneá el QR del stand.",
  },
  en: {
    puedeVolver: "You can get back on the list. Sign up again.",
    cerroAntes: "The list closed before you signed up again.",
    escanea: "You're not on the list yet. Scan the QR at the booth to sign up again.",
    suCodigo: "Your code is safe. If this is your phone, see it here.",
    verloAca: "See it here",
    quienGano: "Whoever signed up here won",
    quienCodigo: "If that's you, your code is on the other phone you signed in on. If you don't have it, ask at the booth.",
    quienSalio: "Whoever signed up here is off the list",
    quienMotivo: "If that's you, see the reason on the other phone you signed in on.",
    quienPuede: "Whoever signed up here can get back on the list. If that's you, sign up again.",
    quienCerro: "The list closed before they signed up again.",
    quienEscanea: "Whoever signed up here is not on the list yet. To sign up, scan the QR at the booth.",
  },
};

/** Las dependencias del celular de una campaña de personas, con lo de verdad. */
export function depsDePersona(p: PiezasDeLaPersona): DepsDelCelular {
  const dep: DependenciasDeCampana = p.dep ?? {};
  const ahora = dep.ahora ?? ((): number => Date.now());
  const azar = dep.azar ?? Math.random;
  const almacenDeLlaves = p.memoria ?? almacenEnMemoria();
  const sosiego: SosiegoDelAlta = { finalDeFamiliaEn: null };
  const bloquear = p.bloquear ?? (<T>(_nombre: string, trabajo: () => Promise<T>): Promise<T> => trabajo());
  /** El token de identidad que entregó Google, hasta que el alta sale bien o la sala lo rechaza. */
  let credencial: string | null = null;
  let primeraConsulta = true;
  /** Si la sala dijo, en su última consulta, que guarda el perfil. Mientras no lo diga, la pantalla no promete nada. */
  let salaGuardaPerfil = false;
  /** Si la sala dijo que con la lista cerrada quien se anotó puede volver a entrar con su Google, o solo quien tiene un premio por recibir. */
  let salaDejaVolver: EstadoPublico["vuelve"];
  /** En qué va la campaña, según la última consulta de la sala. */
  let fase: Fase | null = null;
  /** Cuándo lo dijo, o `null` si a la última consulta no contestó. */
  let faseDesde: number | null = null;
  const avisarQueSeSolto = (): Promise<void> => avisarLasSueltas(almacenDeLlaves, p.sala, (x) => soltarEnLaSala(p.servicio, p.sala, x, dep));
  const laSalaDijo = (r: { fase: Fase } | string): void => {
    if (typeof r !== "string") {
      fase = r.fase;
      void avisarQueSeSolto();
    }
    faseDesde = typeof r === "string" ? null : ahora();
  };
  /** Si lo que dijo vale para lo que está a la vista ahora: pasado un rato sin respuesta, la lista pudo haberse sellado. */
  const faseAlDia = (): boolean => faseDesde !== null && Math.abs(ahora() - faseDesde) <= 1.4 * MIRAR_EL_SELLO_MS;
  /** Desde cuándo está abierta la ventana de Google de quien vuelve, o `null`: sacar su botón en ese rato perdería la respuesta. */
  let volviendoDesde: number | null = null;
  const estaVolviendo = (): boolean => volviendoDesde !== null && Math.abs(ahora() - volviendoDesde) < ENTRADA_EN_CURSO_MS;
  /** La lista se borró y la sala no reconoce a quien este celular recuerda: quien lo tiene ahora puede ser otra persona. */
  let recuerdoSuelto = false;
  /** Si esta pestaña está mirando el sorteo mientras pasa. */
  const enVivo = crearEnVivo(p.sala, ahora);
  /** Cómo poner y sacar la entrada de después del cierre. Baja sola la primera vez que hace falta (`volver-con-google.ts`). */
  let volver: Promise<(raiz: HTMLElement, lugar: LugarDeVolver | null) => void> | null = null;
  let lugarDeVolver: LugarDeVolver | null = null;
  let pantallaDeAhora = "";
  let mirarDespues: ReturnType<typeof setTimeout> | undefined;
  /** Con Ya cerró a la vista, cómo mirar en el momento en que la persona vuelve a la página. */
  let mirarAlVolver: (() => void) | null = null;

  /**
   * Dónde se ofrece volver a entrar en cada pantalla. Donde la página no sabe quién es, a la vista. Donde ya dice el resultado de alguien,
   * al pie. Con la lista sellada y durante el anuncio no se ofrece: en el momento del sorteo no aparece nada nuevo. Si alguien volvió a
   * entrar acá, o dejó este celular por otro, en todas va cómo sacarlo, con la misma espera, y no se va aunque el sorteo haya terminado.
   */
  function dondeVa(pantalla: string): LugarDeVolver | null {
    if (ANTES_DEL_SORTEO.includes(pantalla)) enVivo.espera();
    const entra = pantalla === "termino" ? recuerdoSuelto : !!salaDejaVolver && (pantalla === "cerrada" || pantalla === "sorteada");
    if (pantalla !== "inicial" && (hayAlguienQueVolvio(almacenDeLlaves, p.sala) || dejado)) {
      // Con la lista abierta la espera ya trae No soy yo, y quien se está anotando ya dijo quién es.
      if (dejado && (pantalla === "hola" || (pantalla === "adentro" && fase === "abierta"))) return null;
      // Con la lista sellada el sorteo está por pasar. En una pantalla que no sabe en qué va, puede estar pasando.
      if (noDiceNada(pantalla) ? enVivo.mirando() : fase === "sellada" && pantalla !== "cerrada") return null;
      return entra ? "abajo-y-sacar" : dejado || ["adentro", "gano", "otra", "salio"].includes(pantalla) ? "sacar" : "sacar-otra";
    }
    if (entra) return "abajo";
    return salaDejaVolver && (pantalla === "gano" || pantalla === "otra") && !p.base.enApp ? "pie" : null;
  }

  /** Cuánto falta para poder ofrecerlo en esa pantalla. */
  function faltaParaOfrecer(pantalla: string): number {
    if (ANTES_DEL_SORTEO.includes(pantalla) || noDiceNada(pantalla) || (pantalla === "salio" && fase !== "sorteada")) return 0;
    if (pantalla === "cerrada" && fase !== "sorteada") {
      enVivo.espera();
      // Con muchos celulares a la vez, no preguntan todos en el mismo segundo.
      return Math.round(MIRAR_EL_SELLO_MS * (0.8 + azar() * 0.4));
    }
    return enVivo.falta();
  }

  function ofrecerVolver(raiz: HTMLElement, pantalla: string): void {
    clearTimeout(mirarDespues);
    mirarAlVolver = null;
    pantallaDeAhora = pantalla;
    let lugar = dondeVa(pantalla);
    const falta = lugar === null ? 0 : faltaParaOfrecer(pantalla);
    if (falta > 0) {
      // Con la lista cerrada y sin sellar puede estar: quien cambió de celular entra antes del sorteo. Apenas se sella, se va, y también si
      // la sala dejó de contestar: sin saberlo, el sorteo puede estar pasando.
      if (pantalla !== "cerrada" || fase !== "cerrada" || !(faseAlDia() || estaVolviendo())) lugar = null;
      const mirar = (): void => {
        // Ya cerró no vuelve a preguntar sola: se mira acá si la lista se selló y si el sorteo terminó.
        const mira = fase !== "sorteada" && p.base.visible() ? consultarPublico().catch(() => null) : Promise.resolve();
        void mira.then(() => {
          if (raiz.isConnected) ofrecerVolver(raiz, pantalla);
        });
      };
      mirarDespues = setTimeout(mirar, falta);
      if (pantalla === "cerrada") {
        mirarAlVolver = () => {
          // Primero se saca lo que ya no se sabe si vale, y recién después se pregunta.
          ofrecerVolver(raiz, pantalla);
          clearTimeout(mirarDespues);
          mirar();
        };
      }
    }
    lugarDeVolver = lugar;
    if (lugar === null && volver === null) return;
    volver ??= import("./volver-con-google").then((m) =>
      m.crearVolver({
        sala: p.sala,
        tx: p.base.tx,
        idioma: p.base.idioma,
        soloPremios: () => salaDejaVolver === "premio",
        dejaVolver: () => !!salaDejaVolver && pantallaDeAhora !== "salio",
        diceLoSuyo: () => dejado !== null,
        textoDelMotivo: (motivo) => textoDeErrorDeAlta({ tx: p.base.tx, persona: true }, motivo),
        // En el navegador de una app Google no deja entrar: se ofrece abrir la página afuera.
        ...(p.base.enApp ? { enApp: { enlace: p.enlace } } : {}),
        montar: (contenedor, alEntrar, alFallar, textoDeEspera) => {
          volviendoDesde = null;
          return p.google.montar(
            contenedor,
            alEntrar,
            (falla) => {
              volviendoDesde = null;
              alFallar(falla);
            },
            textoDeEspera,
            () => {
              volviendoDesde = ahora();
            },
          );
        },
        entrar: async (token) => {
          credencial = token;
          // No es un alta: no se guarda nada nuevo de la persona.
          permisoDeLaEntrada = null;
          // Con una llave suya: la que tenía este celular queda aparte, porque puede ser el de otra persona.
          const suya = llaveSinGuardar(p.sala);
          const r = await bloquear(`tinkazo.campana.alta.${p.sala}`, () => anotarEnLaSala(null, () => undefined, ahora(), suya));
          volviendoDesde = null;
          if (r.ok) dejarLaDeQuienVolvio(almacenDeLlaves, p.sala, suya);
          return r;
        },
        alVolver: empezarDeNuevo,
        alSacar: () => {
          soltarElCelular();
          if (quedaSuCuenta(almacenDeLlaves, p.sala)) void cerrarSuCuenta(almacenDeLlaves, p.sala).then(empezarDeNuevo);
          else empezarDeNuevo();
        },
      }),
    );
    void volver.then((poner) => {
      if (!raiz.isConnected) return;
      poner(raiz, lugarDeVolver);
      // La barra dice cómo ver lo suyo ahí mismo, y ocupa el lugar de la línea que dice dónde está el código. Mientras no sale, la línea queda.
      const linea = lugarDeVolver === "abajo-y-sacar" && pantalla === "sorteada" && dejado?.gano ? raiz.querySelector("#cmp-estado .cmp-hero > .cmp-apoyo:last-child") : null;
      if (linea && linea.textContent === textoSuyo("cpPreguntaEnStand")) linea.remove();
    }, () => {
      // Sin conexión no bajó: la próxima pintura lo vuelve a pedir.
      volver = null;
    });
  }
  /** Otra persona en este celular: lo que recordaba era de quien estaba antes. */
  function empezarDeNuevo(): void {
    borrarMemoria(p.memoria, p.sala);
    (p.recargar ?? recargarPagina)();
  }
  /**
   * La nota junto al botón de Google, como quedó pintada: si dice que se guarda el perfil, y si alguna vez cambió con esta página
   * abierta. Null mientras no se pintó.
   */
  let nota: { conPerfil: boolean; cambio: boolean } | null = null;
  /** El último toque en el botón de Google: lo que decía la nota pintada junto a ese botón en ese instante. */
  let toque: { conPerfil: boolean } | null = null;
  /**
   * Desde cuándo hay una ventana de Google abierta por un toque, o null. Se cierra cuando llega el token, cuando el botón avisa
   * que la entrada falló, cuando se arma un botón nuevo o al salir. Va aparte del toque, que sigue valiendo para el permiso de
   * un token que llegue tarde.
   */
  let entradaDesde: number | null = null;
  const entrando = (): boolean => Math.abs(ahora() - (entradaDesde ?? -Infinity)) < ENTRADA_EN_CURSO_MS;
  /** El permiso de quien entró por esta página, fijado cuando llegó su token. Null mientras nadie entró, o desde que salió. */
  let permisoDeLaEntrada: boolean | null = null;

  /** La pantalla pintó la nota: se anota qué dice y si cambió desde la vez anterior. */
  function pintarNota(conPerfil: boolean): void {
    if (nota === null) nota = { conPerfil, cambio: false };
    else if (nota.conPerfil !== conPerfil) nota = { conPerfil, cambio: true };
  }

  /**
   * La nota que dice qué se guarda termina con el enlace al recuadro de los Términos que lo cuenta entero. La pantalla la pinta
   * en la misma barra que el lugar del botón de Google, justo antes, y arma el botón después: se busca ahí al armarlo. Se suma
   * acá y no en la pantalla porque la entrada de la página del celular tiene un tope de peso. Una sola vez por nota: probar de
   * nuevo arma el botón otra vez junto a la misma nota. El enlace lleva el idioma de la pantalla, así los Términos abren en el
   * mismo idioma que la nota. Cambiar el idioma pinta otra nota y arma otro botón, y con ellos otro enlace.
   */
  function sumarLosTerminos(lugarDelBoton: HTMLElement): void {
    const linea = lugarDelBoton.parentElement?.querySelector<HTMLElement>(":scope > .cmp-apoyo");
    if (linea && !linea.querySelector("a")) enlaceALosTerminos(linea, p.base.tx("navTerminos"), p.base.idioma());
  }

  /**
   * El permiso de quien acaba de entrar con Google. Con el aviso del toque, lo que decía la nota de ese botón cuando lo tocó. Sin
   * el aviso, la nota de ahora, y solo si nunca cambió: si cambió, la persona pudo tocar con el otro texto a la vista.
   */
  function permisoAlEntrar(): boolean {
    const tocado = toque;
    toque = null;
    entradaDesde = null;
    if (tocado !== null) return tocado.conPerfil;
    return nota !== null && nota.conPerfil && !nota.cambio;
  }
  /** La llave se lee de nuevo cada vez: con dos pestañas abiertas, las dos usan la que quedó guardada. */
  const llave = (): string => llaveDelCelular(p.sala, almacenDeLlaves);

  async function consultarPublico(): Promise<EstadoPublico | "red" | "terminada"> {
    let r = await estadoPublico(p.servicio, p.sala, p.pase, dep);
    if (primeraConsulta) {
      primeraConsulta = false;
      if (r === "red") {
        await esperar(ESPERA_DE_LA_PRIMERA_MS);
        r = await estadoPublico(p.servicio, p.sala, p.pase, dep);
      }
    }
    laSalaDijo(r);
    if (r !== "red" && r !== "terminada") {
      salaGuardaPerfil = r.perfil === true;
      salaDejaVolver = r.vuelve;
      // Con la lista cerrada el pase ya no abre nada, y uno vencido mandaría a escanear un QR que no está. Quien se anotó vuelve con su Google.
      if (salaDejaVolver && fase !== "lista" && fase !== "abierta") return { ...r, pase: "sin" };
    } else if (r === "terminada") {
      salaDejaVolver = undefined;
      recuerdoSuelto = false;
    }
    return r;
  }

  async function anotarEnLaSala(
    nombre: string | null,
    alReintentar: (motivo: "mucha" | "creando") => void,
    inicio: number,
    conLlave: string = llave(),
  ): Promise<ResultadoDelAlta> {
    if (!p.enLinea()) return { ok: false, motivo: "red" };
    const google = credencial;
    // Sin el token no hay con qué anotarse: se entra de nuevo con el botón.
    if (google === null) return { ok: false, motivo: "sesion" };
    const d = await cifrarEquipo(p.clave, { nombre: nombre ?? "", integrantes: [] });
    const cuerpo: CuerpoDeAltaDePersona = {
      google,
      d,
      llave: conLlave,
      p: p.pase,
      // El permiso va con el pedido, y solo si la pantalla dijo qué se guarda: sitio construido para guardar, nota con ese texto a
      // la vista cuando la persona tocó el botón de Google y sala que lo sigue confirmando. Sin él queda sin definir y no viaja.
      perfil: permisoDeLaEntrada === true && salaGuardaPerfil ? permisoDePerfil() : undefined,
    };
    const opciones = { inicio, sosiego };
    let r = await anotarPersonaEnCampana(p.servicio, p.sala, cuerpo, dep, alReintentar, opciones);
    // La sala pudo anotarla y perderse la respuesta. Lo que contesta la llave del celular no prueba nada: ese celular pudo
    // anotar antes a otra persona. Se repite el mismo alta, que la sala reconoce por la persona del token y contesta `ya`.
    // Sigue dentro del tope del toque: pasado ese tiempo es un solo pedido.
    if (!r.ok && (r.motivo === "red" || r.motivo === "proveedor")) {
      const otra = await anotarPersonaEnCampana(p.servicio, p.sala, cuerpo, dep, alReintentar, opciones);
      if (otra.ok || otra.motivo === "sesion") r = otra;
    }
    if (r.ok) {
      credencial = null;
      // Desde ahora este celular es el suyo.
      vuelta = dejado = null;
      return { ok: true, ya: r.ya };
    }
    // Un token que la sala rechazó no sirve para repetir: hay que entrar de nuevo.
    if (r.motivo === "sesion") credencial = null;
    return { ok: false, motivo: r.motivo };
  }

  /**
   * El sorteo terminó y lo que este celular recuerda puede ser de otra persona que quien lo tiene ahora: en su lugar va el aviso de siempre,
   * sin el resultado de nadie. Se pinta en el mismo turno que la pantalla, así que no se llega a ver.
   */
  function taparElRecuerdo(raiz: HTMLElement): void {
    const { tx } = p.base;
    pintarResultado(
      raiz,
      "cmp-estado cmp-termino",
      { titulo: tx("cpTermino"), rotulos: [sustituir(tx("cpTitulo"), { empresa: p.campana.empresa.nombre })], apoyo: [tx("cpPreguntaEnStand")] },
      paraSeguir(tx, leerMemoria(p.memoria, p.sala, ahora())?.comprobante ?? null),
    );
  }

  /** El resultado que este celular recuerda, si lo sabe. */
  const loQueRecuerda = (): "gano" | "otra" | null => leerMemoria(p.memoria, p.sala, ahora())?.resultado ?? null;

  async function loPropio(): Promise<EstadoPropio | "red" | "terminada"> {
    // Si la llave que se soltó es la que sigue en este celular, la sala lo tiene que saber antes de contestar. El aviso tiene su tope.
    await avisarQueSeSolto();
    const r = await miEstadoDePersona(p.servicio, p.sala, llave(), dep);
    if (typeof r !== "string") {
      laSalaDijo(r);
      vuelta = r.volvio ? "puede" : r.tarde ? "tarde" : null;
      dejado = r.mira ? r : null;
    }
    recuerdoSuelto = false;
    if (typeof r === "string" || r.anotada || r.fase !== "sorteada" || !loQueRecuerda()) return r;
    // Este celular ya sabía cómo le fue, y la sala no la reconoce. Si es porque la lista ya se borró, para ella el sorteo terminó. A quien le
    // falta su premio la sala la sigue reconociendo: la pantalla no dice el resultado de nadie y deja entrar a buscarlo.
    const publico = await consultarPublico();
    if (typeof publico === "string" || publico.vuelve !== "premio") return r;
    recuerdoSuelto = true;
    return "terminada";
  }

  /** La dejaron volver y todavía no se anotó: con la lista abierta puede hacerlo, y `tarde`, la lista cerró antes. Lo dice la sala. */
  let vuelta: "puede" | "tarde" | null = null;
  /** Lo que dijo la sala si quien se anotó acá entró después en otro celular: este solo `mira`, y pudo ser prestado. No se recuerda. */
  let dejado: EstadoPropio | null = null;
  /** Quien volvió a entrar acá pidió ver su código en este celular. */
  let loVeAca = false;
  const codigoEnOtro = (): boolean => !loVeAca && hayAlguienQueVolvio(almacenDeLlaves, p.sala);
  /** En lugar del código, que está guardado y Verlo acá. Se cambia en el mismo turno en que se pinta: el código no se llega a ver. */
  function ofrecerVerloAca(raiz: HTMLElement, repintar: () => void): void {
    const estado = raiz.querySelector("#cmp-estado");
    // La pantalla no cambió desde la otra vez.
    if (!estado || estado.querySelector("[data-verlo]")) return;
    const linea = estado.querySelector(".cmp-codigo-linea");
    if (linea) linea.textContent = textoSuyo("cpEntregaL") ?? "";
    // Probar de nuevo no hace falta: el código llega con la próxima consulta.
    estado.querySelector(":scope > .cmp-accion")?.remove();
    const accion = caja("cmp-accion");
    accion.dataset.verlo = "";
    boton(accion, TEXTOS_DE_SUS_CELULARES[p.base.idioma()].verloAca, "primary", () => {
      loVeAca = true;
      repintar();
    });
    estado.append(accion);
  }
  /** Lo que cambia en los textos de la página según lo que la sala dijo de este celular, o `undefined` si va el de siempre. */
  function textoSuyo(clave: string): string | undefined {
    const t = TEXTOS_DE_SUS_CELULARES[p.base.idioma()];
    if (clave === "cpTeSacaron" && vuelta === "tarde") return dejado ? t.quienCerro : t.cerroAntes;
    if (clave === "cpPaseVencido" && vuelta === "puede") return dejado ? t.quienEscanea : t.escanea;
    if (clave === "cpEntregaL" && codigoEnOtro()) return t.suCodigo;
    if (!dejado) return undefined;
    if (clave === "cpSaliste") return t.quienSalio;
    if (clave === "cpTeSacaron") return t.quienMotivo;
    if (!dejado.gano) return undefined;
    return clave === "cpSorteado" ? t.quienGano : clave === "cpPreguntaEnStand" ? t.quienCodigo : undefined;
  }
  /**
   * Este celular ya no es de quien se anotó: la próxima persona no hereda su llave ni lo que la sala dijo de ella. Si no era el de su fila, la
   * sala también lo olvida, apenas conteste. Si era de otra, vuelve a ser de quien era, también si las dos se anotaron con la misma llave.
   */
  function soltarElCelular(): void {
    const volvio = hayAlguienQueVolvio(almacenDeLlaves, p.sala);
    const quedaOtra = dejado?.queda;
    if (volvio || dejado) soltarLaLlave(almacenDeLlaves, p.sala, llave());
    vuelta = dejado = null;
    if (volvio) sacarLaDeQuienVolvio(almacenDeLlaves, p.sala);
    else if (!quedaOtra) olvidarLlaveDelCelular(p.sala, almacenDeLlaves);
    void avisarQueSeSolto();
  }
  /** Con la previa a la vista, a quien puede volver se le dice que todavía no está: la página que tenía abierta decía que sí. */
  function decirQueVuelva(raiz: HTMLElement): void {
    const accion = vuelta === "puede" ? raiz.querySelector("#cmp-saber .cmp-accion") : null;
    if (!accion || accion.querySelector(".cmp-olvidar-aviso")) return;
    const linea = document.createElement("p");
    linea.className = "cmp-apoyo cmp-olvidar-aviso";
    linea.setAttribute("role", "status");
    const t = TEXTOS_DE_SUS_CELULARES[p.base.idioma()];
    linea.textContent = !dejado ? t.puedeVolver : t.quienPuede;
    accion.prepend(linea);
  }

  p.base.alVolver(() => {
    if (p.base.visible()) mirarAlVolver?.();
  });
  /** La última pantalla que se pintó. */
  let pintada = "";
  /** Lo propio que se acaba de leer al preguntar por lo público: la página lo pide enseguida, y es la misma respuesta. */
  let recienLeido: EstadoPropio | null = null;
  /**
   * La página está por ofrecer anotarse y este celular ya se anotó alguna vez: puede que la persona ya haya entrado, desde otro de sus
   * celulares. Si está en la lista, la página lo dice en lugar de ofrecerlo. Con una entrada con Google en curso no se mira.
   */
  async function yaEstaDesdeOtroLado(r: EstadoPublico): Promise<boolean> {
    if (r.fase !== "abierta" || credencial !== null || entrando() || !hayLlaveDelCelular(p.sala, almacenDeLlaves)) return false;
    // Al abrir la página con un recuerdo ya se va a preguntar. Con la previa a la vista, el recuerdo lo dejó otra pestaña.
    if (pintada !== "previa" && leerMemoria(p.memoria, p.sala, ahora())) return false;
    const propio = await loPropio();
    // Si salió de la lista, también: no se le ofrece algo que la sala le va a negar.
    if (typeof propio === "string" || !(propio.anotada || (propio.quitada && !propio.volvio))) return false;
    recienLeido = propio;
    // Vale para la pregunta que sigue en este mismo turno, y nada más.
    setTimeout(() => {
      recienLeido = null;
    });
    return true;
  }
  // Quien volvió se fue de este celular sin conexión, y su cuenta quedó abierta.
  if (!hayAlguienQueVolvio(almacenDeLlaves, p.sala)) void cerrarSuCuenta(almacenDeLlaves, p.sala);

  return {
    ...p.base,
    // Los dos textos que dicen qué se guarda cambian por los del perfil si esta página se construyó para guardarlo Y la sala dijo que
    // lo guarda, y, después de entrar, si la persona entró con ese permiso. Acá y no en la pantalla: la entrada de la página del
    // celular tiene un tope de peso y esto solo lo necesita una campaña de personas. Por lo mismo, los textos del perfil vienen de
    // su propio diccionario, que se baja con esta conexión.
    tx: (clave) => {
      const suyo = textoSuyo(clave);
      if (suyo !== undefined) return suyo;
      const c = salaGuardaPerfil && permisoDeLaEntrada !== false ? claveConPerfil(clave) : clave;
      if (clave === "cpEntrarNotaPersona") pintarNota(c !== clave);
      return c === clave ? p.base.tx(c) : (TEXTOS_DEL_PERFIL[p.base.idioma()][c] ?? p.base.tx(clave));
    },
    // Las consultas de cada 15 segundos pasan a 30, y cada celular elige su propio ritmo: no pegan todos en el mismo segundo.
    cada: (f, ms, modo) => p.base.cada(f, modo === "exacta" ? ms : Math.round((modo === "azar" || ms !== 15_000 ? ms : CONSULTA_ESTIRADA_MS) * (0.8 + azar() * 0.4))),
    campana: p.campana,
    publico: async () => {
      const r = await consultarPublico();
      // Con la lista abierta la página no pregunta por lo propio a quien no recuerda. Dicho cerrada, pregunta, y vale lo que eso contesta.
      if (typeof r !== "string" && (await yaEstaDesdeOtroLado(r))) return { ...r, fase: "cerrada" };
      // Con la lista ya borrada, primero se ve si la sala reconoce a quien este celular recuerda: si no, su premio no llega a la pantalla.
      return typeof r !== "string" && r.vuelve === "premio" && loQueRecuerda() && (await loPropio()) === "terminada" ? "terminada" : r;
    },
    // Sin cuenta no hay sesión que retomar: quien ya se anotó se reconoce por la llave de este celular.
    sesion: async () => null,
    // La entrada es el botón de Google (`persona.google`): esto no se usa y no abre ninguna ventana.
    entrar: () => Promise.reject(new Error("google")),
    persona: {
      pantallas: PANTALLAS_DE_PERSONA,
      visto: () => miCodigoVisto(p.servicio, p.sala, llave(), dep),
      codigoEnOtro,
      alPintar: (raiz, pantalla, repintar) => {
        // Quien miraba Ganaste cuando la sala terminó lo conserva: esa pantalla es otra.
        const recuerda = raiz.querySelector<HTMLElement>("#cmp-estado.cmp-termino");
        if (pantalla === "termino" && recuerda && (recuerdoSuelto || hayAlguienQueVolvio(almacenDeLlaves, p.sala))) taparElRecuerdo(raiz);
        // Lo de quien dejó este celular no se recuerda: al recargar vale lo que la sala conteste.
        if (dejado) borrarMemoria(p.memoria, p.sala);
        // Si la sala terminó con Ganaste a la vista, sigue siendo Ganaste: el código que ya había llegado tampoco se ve sin pedirlo.
        const conCodigo = pantalla === "gano" || (pantalla === "termino" && !!raiz.querySelector("#cmp-estado.cmp-gano .cmp-codigo-linea"));
        if (conCodigo && codigoEnOtro()) ofrecerVerloAca(raiz, repintar);
        ofrecerVolver(raiz, pantalla);
        if (pantalla === "previa") decirQueVuelva(raiz);
        pintada = pantalla;
      },
      google: {
        montar: (contenedor, alEntrar, alFallar, textoDeEspera) => {
          // La nota que se pintó junto a este botón. Cambia solo con una pintura nueva de la previa, que arma otro botón.
          const conPerfil = nota?.conPerfil === true;
          if (conPerfil) sumarLosTerminos(contenedor);
          // Un botón nuevo: si quedaba una ventana del anterior, ya no tiene a quién contestarle.
          entradaDesde = null;
          return p.google.montar(
            contenedor,
            (token) => {
              credencial = token;
              permisoDeLaEntrada = permisoAlEntrar();
              alEntrar({ cuenta: SIN_CUENTA, nombre: nombreDeLaCredencial(token) });
            },
            (falla) => {
              entradaDesde = null;
              alFallar(falla);
            },
            textoDeEspera,
            () => {
              toque = { conPerfil };
              entradaDesde = ahora();
            },
          );
        },
      },
    },
    // Mientras la ventana de Google está abierta (la persona tocó el botón y el token no llegó), la previa no se repinta por un
    // cambio de lo que la sala dice que guarda: sacar el botón con la ventana abierta puede perder la respuesta de Google. Un
    // toque viejo ya no cuenta: quien cerró la ventana sin entrar no deja la previa sin ponerse al día.
    // Sin entrada la resta da infinito. Un reloj del equipo que se corrige unos segundos hacia atrás no corta la entrada en
    // curso, y uno que retrocede más que el plazo la da por abandonada: nunca queda en curso para siempre.
    entradaEnCurso: entrando,
    // El toque se cuenta desde que este celular tiene el candado: esperar a que otra pestaña termine no gasta el tiempo del toque.
    anotar: (nombre, alReintentar) =>
      bloquear(`tinkazo.campana.alta.${p.sala}`, () => anotarEnLaSala(nombre, alReintentar, ahora())),
    yo: async () => {
      const leido = recienLeido;
      recienLeido = null;
      return leido ?? loPropio();
    },
    llaveGuardada: () => hayLlaveDelCelular(p.sala, almacenDeLlaves),
    // La ventana rápida del resultado, como en `conectar.ts`: con su interruptor y con el azar que reparte el primer pedido.
    ...(VENTANA_RAPIDA_ENCENDIDA ? { ventanaRapida: true } : {}),
    azar,
    resultado: async () => {
      const r = await resultadoDeCampanaDePersona(p.servicio, p.sala, dep);
      if (r === "terminada" || r === "red" || r === null || r.comprobante !== null) return r === "terminada" ? "red" : r;
      // Pasadas las 24 horas la sala no guarda el comprobante: vale el que este celular recuerda.
      return { ...r, comprobante: leerMemoria(p.memoria, p.sala, ahora())?.comprobante ?? null };
    },
    // En una campaña de personas el premio se entrega en mano: la página no ofrece recibir nada.
    recibir: () => undefined,
    // Quien dice que este celular no es suyo suelta también su llave: la próxima persona no hereda lo que anotó la anterior, ni
    // el permiso que dio. Decide con la nota que vea ella.
    salir: async () => {
      credencial = null;
      permisoDeLaEntrada = null;
      toque = null;
      entradaDesde = null;
      soltarElCelular();
    },
    // Sin cuenta que mover no hay costo de retiro que decir.
    costoDelRetiro: () => null,
    enlace: p.enlace,
    memoria: p.memoria,
    sala: p.sala,
  };
}
