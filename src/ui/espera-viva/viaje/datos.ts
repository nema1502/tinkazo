/**
 * El dato de cada escena del viaje (#626), de 5 a 8 palabras con su fuente. Va apagado: el paseo se entiende sin leer.
 * Se prende solo con `?dato=1`, y este archivo se baja aparte, solo entonces.
 */

import type { EscenaId } from "./ruta";

export const DATOS: Readonly<Record<"es" | "en", Readonly<Partial<Record<EscenaId, string>>>>> = {
  es: {
    // Manfredo Kempff Suárez, "La vieja Santa Cruz", eju.tv, 24-sep-2011, https://eju.tv/2011/09/la-vieja-santa-cruz/:
    // "Encontrarse en el camino con otro carretón era motivo suficiente para detenerse y saludar."
    carreton: "Si dos carretones se cruzaban, paraban a saludar",
    // El Deber, 24-may-2025, https://eldeber.com.bo/santa-cruz/el-toborochi-en-flor-un-simbolo-que-pinta-de-rosa-santa-cruz_515706/:
    // "Cada año, entre mayo y junio, Santa Cruz de la Sierra se transforma."
    toborochi: "El toborochi florece entre mayo y junio",
    // Nino Gandarilla Guardia, "Historia del Gran Corso cruceño", eju.tv, 28-feb-2014,
    // https://eju.tv/2014/02/historia-del-gran-corso-cruceno/: las comparsas "permanecen como unidad social durante todo
    // el año y hasta toda la vida de sus integrantes".
    comparsa: "Una comparsa puede durar toda la vida",
    // Florida Museum of Natural History,
    // https://www.floridamuseum.ufl.edu/envarch/research/peruvian-zooarchaeology/origins-of-animal-domestication-in-the-andes/:
    // "Llamas, alpacas, and guinea pigs were domesticated in the highlands approximately 6000 years ago."
    cordillera: "Se crían llamas desde hace unos 6.000 años",
    // José María Arguedas, Los ríos profundos (1958), capítulo VI,
    // https://ddd.uab.cat/pub/expbib/2011/76878/jmarguedas/text2.pdf: "El trompo dio su salto armonioso, bajó casi
    // lentamente, cantando por todos sus ojos."
    patio: "El zumbayllu es un trompo que canta",
    // INAH, https://www.inah.gob.mx/foto-del-dia/acolman-cuatro-siglos-de-posadas-y-tradicionales-pinatas: la piñata
    // "originalmente [era] una olla de barro [...] provista de siete picos".
    fiesta: "La piñata empezó siendo una olla de barro",
  },
  en: {
    carreton: "Ox carts that met stopped to say hello",
    toborochi: "The toborochi blooms in May and June",
    comparsa: "A comparsa can last a lifetime",
    cordillera: "Llamas have been raised for about 6,000 years",
    patio: "The zumbayllu is a top that sings",
    fiesta: "The pinata started out as a clay pot",
  },
};
