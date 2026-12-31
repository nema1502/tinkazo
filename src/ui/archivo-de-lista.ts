import { decodeText } from "./csv";

/** Lo que se puede elegir en Subir archivo y en Rearmar: una lista de texto, un CSV o una de Excel. */
export const ARCHIVOS_DE_LISTA = ".csv,.txt,.xlsx";

/** Cómo empieza el archivo con la lista ya preparada que deja el paquete para asistentes (`packages/mcp`). */
export const LISTA_PREPARADA = "list-for-tinkazo";
/** Esa lista ya es la que se va a sellar: el sitio no la interpreta, así entra tal cual se preparó. */
export const esListaPreparada = (archivo: string): boolean => archivo.toLowerCase().startsWith(LISTA_PREPARADA);

/**
 * El texto de un archivo con una lista, sea de texto, CSV o de Excel, o `null` si no se puede leer.
 *
 * Lo de Excel se baja recién acá. Si no baja, si el navegador es muy viejo para abrirlo o si el archivo no es una lista de Excel
 * (un documento, una foto comprimida), es `null` y la pantalla ofrece pegar los nombres.
 */
export async function textoDelArchivo(bytes: Uint8Array): Promise<string | null> {
  const texto = decodeText(bytes);
  // Todo `.xlsx` es un zip, que empieza con PK.
  if (texto !== null || bytes[0] !== 0x50 || bytes[1] !== 0x4b) return texto;
  try {
    return await (await import("./excel")).textoDeExcel(bytes);
  } catch {
    return null;
  }
}
