import { getLang, textos, type Lang } from "./idioma";
import { mandarTexto } from "./ui/mandar";

/**
 * La lista del celular antes del sello (`lista.html`): quien se busca y no aparece tiene un botón para avisarle a quien
 * organiza, con el mensaje ya escrito y el nombre que buscó, que la persona ya escribió en el buscador (docs/ux.md,
 * principio 10). En el celular abre el menú del teléfono, en la compu WhatsApp. Con la lista ya sellada no se ofrece:
 * ya no se puede arreglar.
 *
 * Lo sellado lo dice la dirección (`?sellada=1` o `?sellada=sin`), y la llevan solo los enlaces que se arman con la
 * lista ya sellada. Un enlace mandado antes del sello sigue ofreciendo el botón después: el aviso le llega igual a quien
 * organiza, que ya no puede cambiar la lista. Para saberlo habría que leer la cadena desde esta página, que no lo hace.
 */

const cad = (lang: Lang, clave: string): string => {
  const v = textos(lang)[clave];
  return typeof v === "string" ? v : clave;
};

/** El mensaje para quien organiza: que no aparece en la lista, y con qué nombre se buscó. */
export function mensajeDeAusencia(nombre: string, lang: Lang = getLang()): string {
  return cad(lang, "listaAvisarMsg").replace("{nombre}", () => nombre.trim());
}

/** El botón, solo cuando la búsqueda no encontró a nadie, hay algo escrito y la lista todavía no está sellada. */
export function mostrarAvisar(boton: HTMLButtonElement, e: { buscado: string; encontrados: number; sellada: boolean }): void {
  boton.hidden = e.sellada || !e.buscado.trim() || e.encontrados > 0;
}

/**
 * Al tocarlo manda el mensaje, en el mismo gesto. Si solo se pudo copiar, `aMano` dice que quedó copiado y dónde pegarlo.
 * Si no salió nada (ni WhatsApp ni el portapapeles), el mensaje queda escrito en `aMano`, para copiarlo.
 */
export function enlazarAvisar(boton: HTMLButtonElement, buscado: () => string, aMano: HTMLElement): void {
  boton.addEventListener("click", () => {
    const texto = mensajeDeAusencia(buscado());
    void mandarTexto(texto).then((r) => {
      aMano.textContent = r === null ? texto : r === "copy" ? cad(getLang(), "listaAvisarCopiado") : "";
    });
  });
}
