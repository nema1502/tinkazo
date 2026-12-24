/** El texto que se manda al final. Recibe solo lo que se va a leer: el secreto no llega hasta acá. */
import type { Aparato } from "./aparato";
import type { Donde } from "./marcas";
import type { CodigoDeFallo, Final, Respuesta } from "./prueba";
import { type Idioma, TEXTOS } from "./textos";

/** La prueba no se pudo terminar: por qué, en qué paso y dónde quedó la huella, si ya estaba creada. */
export interface SinTerminar {
  codigo: CodigoDeFallo;
  al: "crear" | "usar";
  donde: Donde | null;
}

/** `enElOtro`: se tocó "Ya la hice en otro celular". */
export function textoDelResultado(idioma: Idioma, aparato: Aparato, final: Final | SinTerminar, enElOtro: boolean): string {
  const t = TEXTOS[idioma];
  const resultados: Readonly<Record<Respuesta, string>> = { anda: t.rAnda, "no-da": t.rNoDa, distintas: t.rDistintas, prestada: t.rPrestada, "no-es-copia": t.rNoEsCopia };
  const motivos: Readonly<Record<CodigoDeFallo, string>> = { "sin-terminar": t.rSinMotivo, "no-deja": t.noDeja, "otro-aparato": t.rOtroAparato };
  const termino = "respuesta" in final;
  const navegador = [aparato.navegador, aparato.adentroDeOtraApp ? t.rAdentro : ""].filter(Boolean).join(", ");
  return [
    enElOtro ? t.rTituloOtro : t.rTitulo,
    `${t.rAparato}: ${aparato.nombre || t.rNoSeSabe}`,
    `${t.rNavegador}: ${navegador || t.rNoSeSabe}`,
    `${t.rResultado}: ${termino ? resultados[final.respuesta] : `${t.rSinTerminar[final.al]} ${motivos[final.codigo]}`}`,
    ...(final.donde ? [`${t.rDonde}: ${t.donde[final.donde]}`] : []),
    ...(termino ? [`${t.rLetras}: ${final.letras ?? t.rSinLetras}`] : []),
  ].join("\n");
}
