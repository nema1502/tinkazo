import { quitarNumeracion } from "../ui/csv";

/**
 * Los papelitos: una hoja con el nombre de cada persona, para imprimir, cortar, doblar y meter en una bolsa.
 *
 * Se dibuja en un lienzo, y ese mismo dibujo es la vista previa y la hoja del PDF: lo que se ve es lo que sale. Nada sale del
 * navegador. Acá no se sortea nada: la suerte la pone la mano que saca el papelito.
 *
 * La tecla de la guía es, de entrada, un enlace al PDF en blanco. Si este archivo no carga, igual sirve.
 */

const COLUMNAS = 3;
const FILAS = 8;
export const POR_HOJA = COLUMNAS * FILAS;

/** La hoja mide lo que entra a la vez en carta (216 x 279 mm) y en A4 (210 x 297 mm): en las dos sale a tamaño real. */
const ANCHO = 210;
const ALTO = 279.4;
const AL_COSTADO = 10;
const ARRIBA = 15;
const ABAJO = 11;
const ANCHO_PAPELITO = (ANCHO - 2 * AL_COSTADO) / COLUMNAS;
const ALTO_PAPELITO = (ALTO - ARRIBA - ABAJO) / FILAS;
/** Puntos del lienzo por milímetro: 8 son 203 por pulgada, nítido para una letra de más de tres milímetros. */
const PUNTOS = 8;
const LETRA = 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';

export interface Dichos {
  /** Arriba de cada hoja, en la parte que se corta: para contar los papelitos antes de mezclarlos. */
  cabecera(hoja: number, hojas: number, papelitos: number): string;
  cuantos(papelitos: number, hojas: number): string;
  tecla(papelitos: number): string;
  repetido(nombre: string, veces: number): string;
  armando: string;
  fallo: string;
  listo: string;
  archivo: string;
  vista(papelitos: number): string;
}

const varias = (n: number, uno: string, muchos: string): string => (n === 1 ? uno : muchos);

export const DICHOS: Record<"es" | "en", Dichos> = {
  es: {
    cabecera: (h, de, n) => `Hoja ${h} de ${de}. Cortá por las líneas y contá los papelitos: tienen que ser ${n}.`,
    cuantos: (n, h) => `${n} ${varias(n, "papelito", "papelitos")} en ${varias(h, "una hoja", `${h} hojas`)}`,
    tecla: (n) => (n ? `Bajar mis ${n} papelitos` : "Bajar papelitos en blanco"),
    repetido: (nombre, veces) => `${nombre} está ${veces} veces. Si son personas distintas, sumá el apellido.`,
    armando: "Armando el PDF…",
    fallo: "No se pudo armar el PDF. Probá de nuevo.",
    listo: "Listo. Abrí el archivo e imprimilo.",
    archivo: "papelitos.pdf",
    vista: (n) => (n ? `La primera hoja, con ${Math.min(n, POR_HOJA)} ${varias(n, "papelito", "papelitos")}` : "Una hoja de papelitos en blanco"),
  },
  en: {
    cabecera: (h, de, n) => `Sheet ${h} of ${de}. Cut along the lines and count the slips: there must be ${n}.`,
    cuantos: (n, h) => `${n} ${varias(n, "slip", "slips")} on ${varias(h, "one sheet", `${h} sheets`)}`,
    tecla: (n) => (n ? `Get my ${n} slips` : "Get blank slips"),
    repetido: (nombre, veces) => `${nombre} is on the list ${veces} times. If they are different people, add a last name.`,
    armando: "Preparing the PDF…",
    fallo: "Could not prepare the PDF. Try again.",
    listo: "Done. Open the file and print it.",
    archivo: "name-slips.pdf",
    vista: (n) => (n ? `The first sheet, with ${Math.min(n, POR_HOJA)} ${varias(n, "slip", "slips")}` : "A sheet of blank slips"),
  },
};

/* ------------------------------------------------------------------ la lista */

/**
 * Los nombres de lo que se pegó, en su orden: uno por renglón, sin espacios de más, sin renglones vacíos y sin la numeración si la
 * lista venía numerada. Si vino todo en un renglón con comas (como se copia de un mensaje), se parte en las comas. Con varios
 * renglones la coma es parte del nombre (Rojas, Ana).
 */
export function nombresDe(texto: string): string[] {
  const limpio = (t: string): string => t.replace(/[\s\u200b\ufeff]+/g, " ").trim();
  const renglones = texto.split(/\r\n?|\n/).map(limpio).filter(Boolean);
  const unico = renglones.length === 1 ? (renglones[0] as string) : "";
  const nombres = /[,;]/.test(unico) ? unico.split(/[,;]/).map(limpio).filter(Boolean) : renglones;
  // La numeración se saca igual que en la herramienta: la misma lista da la misma gente.
  return quitarNumeracion(nombres.join("\n")).text.split("\n").filter(Boolean);
}

/** El primer nombre que está más de una vez, sin mirar mayúsculas ni acentos. Van los dos papelitos igual: capaz son dos personas. */
export function repetido(nombres: readonly string[]): { nombre: string; veces: number } | null {
  const clave = (n: string): string => n.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
  const veces = new Map<string, number>();
  for (const n of nombres) veces.set(clave(n), (veces.get(clave(n)) ?? 0) + 1);
  const nombre = nombres.find((n) => (veces.get(clave(n)) ?? 0) > 1);
  return nombre === undefined ? null : { nombre, veces: veces.get(clave(nombre)) as number };
}

export const hojasPara = (papelitos: number): number => Math.max(1, Math.ceil(papelitos / POR_HOJA));

/* ------------------------------------------------------------------ el dibujo */

/** Parte un nombre en renglones que entren en `ancho`. Una palabra más larga que el renglón queda sola y no entra: hay que achicar. */
function enRenglones(ctx: CanvasRenderingContext2D, nombre: string, ancho: number): string[] {
  const salida: string[] = [];
  let actual = "";
  for (const palabra of nombre.split(" ")) {
    const junto = actual ? `${actual} ${palabra}` : palabra;
    if (actual && ctx.measureText(junto).width > ancho) {
      salida.push(actual);
      actual = palabra;
    } else actual = junto;
  }
  return actual ? [...salida, actual] : salida;
}

/** La letra más grande con la que el nombre entra: primero en un renglón, después en dos y al final en tres. En milímetros. */
function acomodar(ctx: CanvasRenderingContext2D, nombre: string, ancho: number, alto: number): { letra: number; renglones: string[] } {
  for (const [renglones, desde, hasta] of [[1, 8, 5.5], [2, 7, 4.5], [3, 6, 2.4]] as const) {
    for (let letra = desde; letra >= hasta; letra -= 0.25) {
      ctx.font = `800 ${letra}px ${LETRA}`;
      const partes = enRenglones(ctx, nombre, ancho);
      if (partes.length <= renglones && partes.length * letra * 1.15 <= alto && partes.every((p) => ctx.measureText(p).width <= ancho)) return { letra, renglones: partes };
    }
  }
  // Una sola palabra larguísima: se corta donde llega, con tres puntos.
  ctx.font = `800 4px ${LETRA}`;
  const letras = [...nombre];
  while (letras.length > 1 && ctx.measureText(`${letras.join("")}...`).width > ancho) letras.pop();
  return { letra: 4, renglones: [`${letras.join("")}...`] };
}

/** Dibuja una hoja. Sin nombres, sale en blanco, con un renglón para escribir en cada papelito. */
export function dibujarHoja(lienzo: HTMLCanvasElement, nombres: readonly string[], hoja: number, dichos: Dichos): void {
  lienzo.width = Math.round(ANCHO * PUNTOS);
  lienzo.height = Math.round(ALTO * PUNTOS);
  const ctx = lienzo.getContext("2d");
  if (!ctx) return;
  ctx.scale(PUNTOS, PUNTOS);
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, ANCHO, ALTO);
  ctx.fillStyle = "#191919";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.font = `600 3.4px ${LETRA}`;
  // La hoja en blanco no lleva palabras: es un solo archivo para todos los idiomas.
  if (nombres.length) ctx.fillText(dichos.cabecera(hoja + 1, hojasPara(nombres.length), nombres.length), ANCHO / 2, ARRIBA - 5);

  // Las líneas de corte, también las de afuera: así todos los papelitos quedan del mismo tamaño y ninguno se reconoce al tocarlo.
  const suyos = nombres.length ? nombres.slice(hoja * POR_HOJA, (hoja + 1) * POR_HOJA) : [];
  const filas = nombres.length ? Math.ceil(suyos.length / COLUMNAS) : FILAS;
  ctx.strokeStyle = "#8a8a8a";
  ctx.lineWidth = 0.25;
  ctx.setLineDash([2, 1.6]);
  ctx.beginPath();
  for (let f = 0; f <= filas; f++) {
    ctx.moveTo(AL_COSTADO, ARRIBA + f * ALTO_PAPELITO);
    ctx.lineTo(ANCHO - AL_COSTADO, ARRIBA + f * ALTO_PAPELITO);
  }
  for (let c = 0; c <= COLUMNAS; c++) {
    ctx.moveTo(AL_COSTADO + c * ANCHO_PAPELITO, ARRIBA);
    ctx.lineTo(AL_COSTADO + c * ANCHO_PAPELITO, ARRIBA + filas * ALTO_PAPELITO);
  }
  ctx.stroke();
  ctx.setLineDash([]);

  for (let i = 0; i < filas * COLUMNAS; i++) {
    const x = AL_COSTADO + ((i % COLUMNAS) + 0.5) * ANCHO_PAPELITO;
    const y = ARRIBA + (Math.floor(i / COLUMNAS) + 0.5) * ALTO_PAPELITO;
    const nombre = suyos[i];
    if (nombre === undefined) {
      if (nombres.length) continue;
      ctx.beginPath();
      ctx.moveTo(x - ANCHO_PAPELITO / 2 + 7, y + 4);
      ctx.lineTo(x + ANCHO_PAPELITO / 2 - 7, y + 4);
      ctx.stroke();
      continue;
    }
    const { letra, renglones } = acomodar(ctx, nombre, ANCHO_PAPELITO - 8, ALTO_PAPELITO - 7);
    ctx.font = `800 ${letra}px ${LETRA}`;
    renglones.forEach((r, k) => ctx.fillText(r, x, y + (k - (renglones.length - 1) / 2) * letra * 1.15));
  }
}

/* ------------------------------------------------------------------ el PDF */

/** El PDF más simple que hay: cada hoja es una foto del lienzo. Así entra cualquier alfabeto sin llevar ninguna letra adentro. */
export async function pdfDe(nombres: readonly string[], dichos: Dichos, lienzo: HTMLCanvasElement = document.createElement("canvas")): Promise<Blob> {
  const enBytes = new TextEncoder();
  const partes: BlobPart[] = [];
  const lugares: number[] = [];
  let largo = 0;
  const poner = (p: string | Uint8Array<ArrayBuffer>): void => {
    const bytes = typeof p === "string" ? enBytes.encode(p) : p;
    partes.push(bytes);
    largo += bytes.length;
  };
  const objeto = (n: number, cuerpo: string, datos?: Uint8Array<ArrayBuffer>): void => {
    lugares[n] = largo;
    poner(`${n} 0 obj\n${cuerpo}\n`);
    if (datos) {
      poner("stream\n");
      poner(datos);
      poner("\nendstream\n");
    }
    poner("endobj\n");
  };
  const hojas = hojasPara(nombres.length);
  const caja = `[0 0 ${((ANCHO / 25.4) * 72).toFixed(2)} ${((ALTO / 25.4) * 72).toFixed(2)}]`;
  poner("%PDF-1.4\n");
  // A una sola cara, aunque la impresora traiga puesta la doble: si no, cada papelito sale con otro nombre en el dorso.
  objeto(1, "<< /Type /Catalog /Pages 2 0 R /ViewerPreferences << /Duplex /Simplex >> >>");
  objeto(2, `<< /Type /Pages /Count ${hojas} /Kids [${Array.from({ length: hojas }, (_, h) => `${3 + h * 3} 0 R`).join(" ")}] >>`);
  for (let h = 0; h < hojas; h++) {
    dibujarHoja(lienzo, nombres, h, dichos);
    const foto = await new Promise<Blob | null>((listo) => lienzo.toBlob(listo, "image/jpeg", 0.92));
    if (!foto) throw new Error("el navegador no pudo dibujar la hoja");
    const bytes = new Uint8Array(await foto.arrayBuffer());
    const n = 3 + h * 3;
    const dibujo = `q ${((ANCHO / 25.4) * 72).toFixed(2)} 0 0 ${((ALTO / 25.4) * 72).toFixed(2)} 0 0 cm /Hoja Do Q`;
    objeto(n, `<< /Type /Page /Parent 2 0 R /MediaBox ${caja} /Contents ${n + 1} 0 R /Resources << /XObject << /Hoja ${n + 2} 0 R >> >> >>`);
    objeto(n + 1, `<< /Length ${dibujo.length} >>`, enBytes.encode(dibujo));
    objeto(n + 2, `<< /Type /XObject /Subtype /Image /Width ${lienzo.width} /Height ${lienzo.height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${bytes.length} >>`, bytes);
  }
  const indice = largo;
  poner(`xref\n0 ${lugares.length}\n0000000000 65535 f \n`);
  for (let n = 1; n < lugares.length; n++) poner(`${String(lugares[n]).padStart(10, "0")} 00000 n \n`);
  poner(`trailer\n<< /Size ${lugares.length} /Root 1 0 R >>\nstartxref\n${indice}\n%%EOF\n`);
  return new Blob(partes, { type: "application/pdf" });
}

/* ------------------------------------------------------------------ a la herramienta */

/** La lista que la herramienta pone al abrirse, y la que se está armando en ella: las dos, solo en esta pestaña (`src/ui/participants.ts`). */
const PARA_LA_HERRAMIENTA = "tinkazo.stand-lista";
const ARMANDOSE = "tinkazo.borrador";
/** La última que se llevó desde acá: si se vuelve a corregirla, la nueva la reemplaza. */
const LLEVADA = "tinkazo.papelitos";

/**
 * Quien pasa a sortear en pantalla no pega la lista otra vez: la herramienta abre con los mismos nombres. No sale del aparato. Si allá ya
 * se estaba armando otra lista, queda esa.
 */
function llevarALaHerramienta(nombres: readonly string[]): void {
  if (!nombres.length) return;
  try {
    const { texto } = (JSON.parse(sessionStorage.getItem(ARMANDOSE) ?? "null") ?? {}) as { texto?: unknown };
    const armada = typeof texto === "string" ? nombresDe(texto).join("\n") : "";
    if (armada && armada !== sessionStorage.getItem(LLEVADA)) return;
    for (const clave of [PARA_LA_HERRAMIENTA, LLEVADA]) sessionStorage.setItem(clave, nombres.join("\n"));
  } catch {
    /* sin almacenamiento, la lista se pega allá, como siempre */
  }
}

/* ------------------------------------------------------------------ la página */

/** Prende los papelitos de una guía: el cuadro de los nombres, cuántos son, la hoja a la vista y la tecla. */
export function montar(raiz: HTMLElement, idioma: "es" | "en"): void {
  const dichos = DICHOS[idioma];
  const cuadro = raiz.querySelector("textarea");
  const lienzo = raiz.querySelector("canvas");
  const tecla = raiz.querySelector<HTMLAnchorElement>("a[data-bajar]");
  const estado = raiz.querySelector<HTMLElement>("[data-estado]");
  if (!cuadro || !lienzo || !tecla || !estado) return;
  let nombres: string[] = [];
  let armando = false;
  tecla.download = dichos.archivo;

  const pintar = (): void => {
    nombres = nombresDe(cuadro.value);
    const dos = repetido(nombres);
    estado.textContent = nombres.length ? `${dichos.cuantos(nombres.length, hojasPara(nombres.length))}.${dos ? ` ${dichos.repetido(dos.nombre, dos.veces)}` : ""}` : "";
    if (!armando) tecla.textContent = dichos.tecla(nombres.length);
    dibujarHoja(lienzo, nombres, 0, dichos);
    lienzo.setAttribute("aria-label", dichos.vista(nombres.length));
  };

  tecla.addEventListener("click", async (e) => {
    if (armando) return e.preventDefault();
    // Sin nombres, la tecla es lo que dice el HTML: el PDF en blanco.
    if (!nombres.length) return;
    e.preventDefault();
    armando = true;
    // Lo que se dijo del intento anterior se va: uno que falló no queda escrito al lado de uno que sale bien.
    pintar();
    tecla.setAttribute("aria-disabled", "true");
    tecla.textContent = dichos.armando;
    try {
      const hoja = document.createElement("canvas");
      if (!hoja.getContext("2d")) {
        estado.textContent = dichos.fallo;
        return;
      }
      const archivo = new File([await pdfDe(nombres, dichos, hoja)], dichos.archivo, { type: "application/pdf" });
      // En el celular, la hoja de compartir: de ahí se imprime, se guarda o se manda a donde imprimen.
      if (matchMedia("(pointer: coarse)").matches && navigator.canShare?.({ files: [archivo] })) {
        try {
          await navigator.share({ files: [archivo] });
          return;
        } catch (error) {
          // Cerró la hoja sin elegir: no hace falta nada más. Si el navegador no dejó compartir, se baja.
          if (error instanceof DOMException && error.name === "AbortError") return;
        }
      }
      const enlace = document.createElement("a");
      enlace.href = URL.createObjectURL(archivo);
      enlace.download = dichos.archivo;
      document.body.append(enlace);
      enlace.click();
      enlace.remove();
      window.setTimeout(() => URL.revokeObjectURL(enlace.href), 10_000);
      estado.textContent = dichos.listo;
    } catch {
      estado.textContent = dichos.fallo;
    } finally {
      armando = false;
      tecla.removeAttribute("aria-disabled");
      tecla.textContent = dichos.tecla(nombres.length);
    }
  });
  for (const a of document.querySelectorAll("a[data-a-la-herramienta]")) a.addEventListener("click", () => llevarALaHerramienta(nombres));
  cuadro.addEventListener("input", pintar);
  pintar();
}
