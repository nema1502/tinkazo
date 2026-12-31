import { T } from "../i18n";
import type { Beacon, Game } from "../state";
import { juegoBase } from "./ediciones";
import { TEXTOS_DE_LORE } from "./lore-textos";
import { entradaDe } from "./pixi/kit/catalogo";

/**
 * La tarjeta de "¿por qué se llama así?".
 *
 * Nadie va a leer un párrafo en medio de un sorteo. Lo que sí pasa es que
 * alguien saca una foto de la pantalla y después la mira. Por eso esta tarjeta
 * aparece **después** del ganador, cuando la tensión ya pasó, y nunca antes.
 *
 * Tres reglas que no se negocian:
 *
 * 1. **Ningún dato sin fuente primaria.** Esto lo va a leer alguien que sabe
 *    más de Stellar que nosotros. Un dato inventado nos deja sin credibilidad
 *    justo donde el producto la necesita.
 * 2. **Dos frases.** Si no entra en dos frases, el dato no sirve para esto.
 * 3. **Bilingüe en el mismo cambio**, como todo lo visible.
 *
 * La tarjeta se sortea con la ronda, así que es determinista como el resto: la
 * misma ronda muestra siempre la misma, y un organizador que sortea cada
 * semana va viendo distintas.
 */

// Se suman al diccionario al bajar: la tarjeta se pide con `t`, como cualquier otro texto.
Object.assign(T.es, TEXTOS_DE_LORE.es);
Object.assign(T.en, TEXTOS_DE_LORE.en);

export interface Lore {
  /** Clave de la pregunta que pica la curiosidad. */
  q: string;
  /** Clave del cuerpo. Dos frases. */
  a: string;
  /** La fuente primaria. Sin esto la tarjeta no existe. */
  href: string;
  /** De dónde sale el dato, para mostrarlo. */
  src: string;
  /** Color de la pestaña, de la paleta de la casa. */
  hue: "magenta" | "orange" | "teal" | "purple" | "yellow";
  /**
   * Habla de la tecnología (drand, firmas, anchors, stroops). No sale en el
   * sorteo: la gente que sortea no sabe que abajo hay Stellar, y la meta es
   * que no haga falta saberlo. Queda acá, con su fuente, por si algún día
   * sirve en una página para quien lo busca.
   */
  tecnica?: true;
}

/**
 * Las tarjetas, por juego. Las de `any` salen con cualquiera.
 *
 * Cada texto vive en `lore-textos.ts` (los del kit, en `src/i18n.ts`) bajo la clave que dice acá. El comentario
 * de cada entrada anota la cita textual que se verificó en la fuente.
 */
export const LORE: Record<string, Lore[]> = {
  any: [
    {
      // Entrada "tincazo": "I. 1. Golpe que se da haciendo resbalar con
      //  violencia, sobre la yema del pulgar, el envés de la última falange de
      //  otro dedo de la misma mano" y "II. 1. m. Bo. tinca, presentimiento".
      // La entrada "tinkazo" (asale.org/damer/tinkazo) solo trae "Bo. tinca,
      // presentimiento": el golpecito está únicamente en "tincazo". La tarjeta
      // admite un solo enlace, así que cita la que sostiene las dos frases.
      q: "loreTinkazoQ",
      a: "loreTinkazoA",
      href: "https://www.asale.org/damer/tincazo",
      src: "Diccionario de americanismos, tincazo (asale.org)",
      hue: "magenta",
    },
    {
      q: "loreDrandQ",
      a: "loreDrandA",
      href: "https://docs.drand.love/blog/2023/10/16/quicknet-is-live/",
      src: "docs.drand.love",
      hue: "purple",
      tecnica: true,
    },
  ],
  stellar: [
    {
      // "An anchor is a Stellar-specific term for the on and off-ramps that
      //  connect the Stellar network to traditional financial rails."
      q: "loreAnchorQ",
      a: "loreAnchorA",
      href: "https://developers.stellar.org/docs/learn/fundamentals/anchors",
      src: "developers.stellar.org",
      hue: "purple",
      tecnica: true,
    },
    {
      // "Stellar only considers paths of length 5 or shorter." (En el XDR del
      // protocolo: `Asset path<5>`. La página del XDR en GitHub dejó de
      // responder sin sesión iniciada el 2 de octubre de 2026, y la CI fallaba.)
      q: "loreHopsQ",
      a: "loreHopsA",
      href: "https://developers.stellar.org/docs/build/guides/transactions/path-payments",
      src: "developers.stellar.org",
      hue: "teal",
      tecnica: true,
    },
  ],
  ledger: [
    {
      // "At 1:14pm Pacific time, May 15th, the Stellar network halted for
      //  67 minutes due to an inability to reach consensus."
      q: "loreHaltQ",
      a: "loreHaltA",
      href: "https://stellar.org/blog/developers/may-15th-network-halt",
      src: "Informe del 15 de mayo de 2019 (stellar.org)",
      hue: "orange",
      tecnica: true,
    },
    {
      // Protocolo 23, activo desde el 3 de septiembre de 2025.
      q: "loreCloseQ",
      a: "loreCloseA",
      href: "https://stellar.org/blog/developers/announcing-protocol-23",
      src: "Protocolo 23 (stellar.org)",
      hue: "teal",
      tecnica: true,
    },
  ],
  race: [
    {
      // "El 'apthapi' es la costumbre de compartir alimentos entre los miembros
      //  de una comunidad, entre amigos o familiares" y "Los comunarios tienden
      //  en el piso aguayos, los tejidos típicos andinos de colores". La carrera
      //  y la cinta son nuestras: la tarjeta cuenta solo la costumbre.
      q: "loreApthapiQ",
      a: "loreApthapiA",
      href: "https://www.lostiempos.com/tendencias/cocina/20190504/preparan-apthapi-mas-grande-del-mundo-oruro",
      src: "Los Tiempos y EFE, 2019",
      hue: "magenta",
    },
    {
      // "The Japanese soroban is the smallest and simplest abacus. Developed
      //  in the 14th century and still in use today, its design is compact and
      //  minimalist, focused on doing the essentials, and doing them well."
      q: "loreSorobanQ",
      a: "loreSorobanA",
      href: "https://stellar.org/blog/developers/soroban-a-new-smart-contract-standard",
      src: "Por qué Soroban (stellar.org)",
      hue: "orange",
      tecnica: true,
    },
  ],
  rockets: [
    {
      q: "loreAirdropQ",
      a: "loreAirdropA",
      href: "https://stellar.org/blog/foundation-news/keybase-stellar-lumens-spacedrop",
      src: "El airdrop de Keybase (stellar.org)",
      hue: "magenta",
      tecnica: true,
    },
  ],
  wheel: [
    {
      // El costo mínimo de una operación: "each would pay the minimum
      //  inclusion fee of 100 stroops (.00001 XLM)".
      q: "loreStroopQ",
      a: "loreStroopA",
      href: "https://developers.stellar.org/docs/learn/fundamentals/fees-resource-limits-metering",
      src: "Comisiones (developers.stellar.org)",
      hue: "yellow",
      tecnica: true,
    },
  ],
  pasanaku: [
    {
      // "aguayo. m. Pe, Bo, Ar:NO. Pieza rectangular de lana de colores, usada
      //  por las mujeres como complemento de su vestidura y para llevar a los
      //  niños o cargar algunas cosas."
      q: "lorePasanakuQ",
      a: "lorePasanakuA",
      href: "https://www.asale.org/damer/aguayo",
      src: "Diccionario de americanismos (asale.org)",
      hue: "orange",
    },
    {
      // "One base reserve is currently 0.5 XLM".
      q: "loreTrustlineQ",
      a: "loreTrustlineA",
      href: "https://developers.stellar.org/docs/learn/fundamentals/lumens",
      src: "Reservas (developers.stellar.org)",
      hue: "teal",
      tecnica: true,
    },
    {
      // Etimología del diccionario: "Del aim. y quech. wawa, niño".
      q: "loreAguayoQ",
      a: "loreAguayoA",
      href: "https://www.asale.org/damer/aguayo",
      src: "Diccionario de americanismos (asale.org)",
      hue: "yellow",
    },
  ],
  teleferico: [
    {
      // "Bolivia is home to Mi Teleférico, the world's biggest urban ropeway
      //  network. A total of ten lines connect the cities of La Paz and El Alto"
      // y "detachable 10-passenger gondola lifts [...] 1,396 cabins". Las
      // líneas se llaman por su color: Roja, Amarilla, Verde, Azul y seis más.
      q: "loreTelefericoQ",
      a: "loreTelefericoA",
      href: "https://www.doppelmayr.com/en/reference-projects/reference-project-mi-teleferico/",
      src: "Mi Teleférico (doppelmayr.com)",
      hue: "teal",
    },
  ],
  oruro: [
    {
      // "More than 28,000 dancers and 10,000 musicians organized in about 50
      //  groups take part in the procession" · proclamado en 2001, inscrito
      //  en 2008 · "four kilometres [...] twenty hours without interruption".
      q: "loreOruroQ",
      a: "loreOruroA",
      href: "https://ich.unesco.org/en/RL/carnival-of-oruro-00003",
      src: "Carnaval de Oruro (ich.unesco.org)",
      hue: "purple",
    },
  ],
  pinata: [
    {
      // "Acolman: cuatro siglos de posadas y tradicionales piñatas": la piñata
      //  "En la segunda mitad del siglo XVI, los frailes agustinos llegaron a la
      //  región de Acolman [...] instauraron las misas de aguinaldo" y la piñata
      //  "originalmente [era] una olla de barro [...] provista de siete picos";
      //  "Fue en Acolman, hace más de cuatro siglos, donde estas figuras se
      //  popularizaron". La página no trae el año 1586.
      q: "lorePinataQ",
      a: "lorePinataA",
      href: "https://www.inah.gob.mx/foto-del-dia/acolman-cuatro-siglos-de-posadas-y-tradicionales-pinatas",
      src: "Acolman (inah.gob.mx)",
      hue: "magenta",
    },
  ],
  sapo: [
    {
      // "Una isla boliviana quiere convertirse en santuario para la rana del Titicaca" (EFE, 13 de abril de 2019): las ranas
      //  "atraen la lluvia", y "cuando falta agua en el lugar los pobladores hacen un ritual con música autóctona y bailes para
      //  hacer «cantar» a unas cuantas ranas para que atraigan la lluvia a la isla", contó el Sullka Mallku de la isla. El coro y la
      //  corona del juego son de Tinkazo: la tarjeta no los da por costumbre.
      q: "loreSapoQ",
      a: "loreSapoA",
      href: "https://www.lostiempos.com/tendencias/interesante/20190413/isla-boliviana-quiere-convertirse-santuario-rana-del-titicaca",
      src: "Los Tiempos y EFE (lostiempos.com)",
      hue: "teal",
    },
  ],
  totora: [
    {
      // "totora. Planta perenne con tallo erecto de hasta 3 m de altura [...];
      //  se usa en la construcción de techos, paredes para cobertizos de
      //  ranchos y embarcaciones." Co, E, SO, Ec, Pe, Bo, O, Ch, Py, Ar, Ur.
      q: "loreTotoraQ",
      a: "loreTotoraA",
      href: "https://www.asale.org/damer/totora",
      src: "Diccionario de americanismos (asale.org)",
      hue: "teal",
    },
  ],
  luz: [
    {
      // drand.love: "Distributed randomness beacon" y "Verifiable,
      //  unpredictable and unbiased random numbers as a service"; "The League
      //  of Entropy is a collaborative project to provide a verifiable,
      //  decentralized randomness beacon".
      q: "loreLuzQ",
      a: "loreLuzA",
      href: "https://drand.love/",
      src: "drand.love",
      hue: "teal",
      tecnica: true,
    },
  ],
  chovena: [
    {
      // educa.com.bo: "Esta danza es de origen nativo, Chiquitano (Santa
      //  Cruz). De ritmo marcadamente autóctono y de movimientos alegres [...]
      //  frases cortas, constantemente repetidas en compás de 2/4 [...] Danzan
      //  las parejas tomadas de las manos, forman círculo haciendo filas [...]
      //  se las práctica generalmente en fiestas religiosas y de carnaval".
      q: "loreChoQ",
      a: "loreChoA",
      href: "https://www.educa.com.bo/danzas/chovena",
      src: "Danzas de Bolivia (educa.com.bo)",
      hue: "orange",
    },
  ],
  trueque: [
    {
      // Opinión (21 de noviembre de 2021), "Pongo K'asa y Confital: el trueque
      //  mantiene vigencia en la región Andina": las ferias en el kilómetro 94
      //  (sábados) y 121 (martes) de la carretera Cochabamba – Oruro; el
      //  chhalaku, "práctica ancestral", identificado con el trueque. La nota
      //  no menciona maíz ni oca, ni pisos ecológicos, ni reciprocidad: la
      //  tarjeta no los dice.
      q: "loreTruequeQ",
      a: "loreTruequeA",
      href: "https://www.opinion.com.bo/articulo/cochabamba/pongo-k-asa-confital-trueque-mantiene-vigencia-region-andina/20211120211759843995.html",
      src: "Pongo K'asa y Confital, 2021 (opinion.com.bo)",
      hue: "orange",
    },
  ],
  trompo: [
    {
      // "trompo. II. 1. m. CR, Bo; Ur, obsol. Juego de niños que se practica
      //  con peonzas."
      q: "loreTrompoQ",
      a: "loreTrompoA",
      href: "https://www.asale.org/damer/trompo",
      src: "Diccionario de americanismos (asale.org)",
      hue: "orange",
    },
  ],
};

/**
 * La historia de un juego del kit, desde su entrada del catálogo. Un borrador
 * (el texto de partida del generador, sin fuente verificada) nunca sale en un
 * sorteo: la regla uno de arriba.
 */
function historiaDelKit(game: Game): Lore[] {
  const h = entradaDe(game)?.historia;
  return h && !h.borrador ? [{ q: h.q, a: h.a, href: h.href, src: h.src, hue: h.hue }] : [];
}

/**
 * La tarjeta de este sorteo. Sale de la ronda, así que es parte del
 * comprobante: quien rehace el sorteo ve la misma.
 */
export function loreFor(juego: Game, beacon: Beacon): Lore | null {
  const game = juegoBase(juego);
  const pool = [...(LORE[game] ?? []), ...historiaDelKit(game), ...(LORE.any ?? [])].filter((l) => !l.tecnica);
  if (!pool.length) return null;
  const k = parseInt(beacon.randomness.slice(-4), 16) % pool.length;
  return pool[k] ?? null;
}
