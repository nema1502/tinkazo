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

import { cifrarEquipo } from "../equipos/datos";
import { hayLlaveDelCelular, llaveDelCelular, olvidarLlaveDelCelular } from "../equipos/celular";
import { estadoPublico, type DependenciasDeCampana, type SosiegoDelAlta } from "../sala/campana";
import {
  anotarPersonaEnCampana,
  miEstadoDePersona,
  resultadoDeCampanaDePersona,
  type CuerpoDeAltaDePersona,
} from "../sala/celular-persona";
import { servicioDeSala } from "../sala/cliente";
import type { NetworkName } from "../stellar/config";
import { aislarDelGuion } from "./aislar";
import type { DepsDelCelular, EstadoPublico, ResultadoDelAlta } from "./celular";
import type { Campana } from "./modelo";
import { botonDeGoogle, cargarElGuionDeGoogle, nombreDeLaCredencial, type BotonDeGoogleDeVerdad } from "./google";
import {
  almacenEnMemoria,
  CONSULTA_ESTIRADA_MS,
  ESPERA_DE_LA_PRIMERA_MS,
} from "./conexion-base";
import type { BaseDelCelular } from "./conectar";
import { SIN_CUENTA } from "./memoria";
import { PANTALLAS_DE_PERSONA } from "./pantallas-persona";
import { permisoDePerfil } from "./persona-bandera";
import { TEXTOS_DEL_PERFIL, claveConPerfil, enlaceALosTerminos } from "./textos-perfil";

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
}

/**
 * Cuánto se da por abierta la ventana de Google después de un toque en su botón. Google no avisa cuando la persona la cierra
 * sin entrar: pasado este tiempo la entrada se da por abandonada, y la pantalla puede volver a pintarse.
 */
export const ENTRADA_EN_CURSO_MS = 3 * 60_000;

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
    ...(typeof navigator.locks?.request === "function"
      ? { bloquear: <T>(nombre: string, trabajo: () => Promise<T>): Promise<T> => navigator.locks.request(nombre, trabajo) }
      : {}),
  });
}

/** Si la página está en tema oscuro: el de la dirección, o el del sistema si la dirección no fuerza ninguno. */
function temaOscuro(): boolean {
  const forzado = document.documentElement.dataset.theme;
  if (forzado === "dark") return true;
  if (forzado === "light") return false;
  return typeof window.matchMedia === "function" && window.matchMedia("(prefers-color-scheme: dark)").matches;
}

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
    if (r !== "red" && r !== "terminada") salaGuardaPerfil = r.perfil === true;
    return r;
  }

  async function anotarEnLaSala(
    nombre: string | null,
    alReintentar: (motivo: "mucha" | "creando") => void,
    inicio: number,
  ): Promise<ResultadoDelAlta> {
    if (!p.enLinea()) return { ok: false, motivo: "red" };
    const google = credencial;
    // Sin el token no hay con qué anotarse: se entra de nuevo con el botón.
    if (google === null) return { ok: false, motivo: "sesion" };
    const d = await cifrarEquipo(p.clave, { nombre: nombre ?? "", integrantes: [] });
    const cuerpo: CuerpoDeAltaDePersona = {
      google,
      d,
      llave: llave(),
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
      return { ok: true, ya: r.ya };
    }
    // Un token que la sala rechazó no sirve para repetir: hay que entrar de nuevo.
    if (r.motivo === "sesion") credencial = null;
    return { ok: false, motivo: r.motivo };
  }

  return {
    ...p.base,
    // Los dos textos que dicen qué se guarda cambian por los del perfil si esta página se construyó para guardarlo Y la sala dijo que
    // lo guarda, y, después de entrar, si la persona entró con ese permiso. Acá y no en la pantalla: la entrada de la página del
    // celular tiene un tope de peso y esto solo lo necesita una campaña de personas. Por lo mismo, los textos del perfil vienen de
    // su propio diccionario, que se baja con esta conexión.
    tx: (clave) => {
      const c = salaGuardaPerfil && permisoDeLaEntrada !== false ? claveConPerfil(clave) : clave;
      if (clave === "cpEntrarNotaPersona") pintarNota(c !== clave);
      return c === clave ? p.base.tx(c) : (TEXTOS_DEL_PERFIL[p.base.idioma()][c] ?? p.base.tx(clave));
    },
    // Las consultas de cada 15 segundos pasan a 30, y cada celular elige su propio ritmo: no pegan todos en el mismo segundo.
    cada: (f, ms, modo) => p.base.cada(f, modo === "exacta" ? ms : Math.round((modo === "azar" || ms !== 15_000 ? ms : CONSULTA_ESTIRADA_MS) * (0.8 + azar() * 0.4))),
    campana: p.campana,
    publico: consultarPublico,
    // Sin cuenta no hay sesión que retomar: quien ya se anotó se reconoce por la llave de este celular.
    sesion: async () => null,
    // La entrada es el botón de Google (`persona.google`): esto no se usa y no abre ninguna ventana.
    entrar: () => Promise.reject(new Error("google")),
    persona: {
      pantallas: PANTALLAS_DE_PERSONA,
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
    entradaEnCurso: () => Math.abs(ahora() - (entradaDesde ?? -Infinity)) < ENTRADA_EN_CURSO_MS,
    // El toque se cuenta desde que este celular tiene el candado: esperar a que otra pestaña termine no gasta el tiempo del toque.
    anotar: (nombre, alReintentar) =>
      bloquear(`tinkazo.campana.alta.${p.sala}`, () => anotarEnLaSala(nombre, alReintentar, ahora())),
    yo: () => miEstadoDePersona(p.servicio, p.sala, llave(), dep),
    llaveGuardada: () => hayLlaveDelCelular(p.sala, almacenDeLlaves),
    azar,
    resultado: async () => {
      const r = await resultadoDeCampanaDePersona(p.servicio, p.sala, dep);
      return r === "terminada" ? "red" : r;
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
      olvidarLlaveDelCelular(p.sala, almacenDeLlaves);
    },
    // Sin cuenta que mover no hay costo de retiro que decir.
    costoDelRetiro: () => null,
    enlace: p.enlace,
    memoria: p.memoria,
    sala: p.sala,
  };
}
