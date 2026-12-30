/**
 * El sello Firmado con Tinkazo como imagen (#849), para mandar por el chat o poner en una historia. Con las mismas letras, los mismos colores y
 * el mismo pintor que las fotos de un resultado (`src/foto/`). No nombra a quien ganó ni a nadie de la lista: habla del sorteo.
 *
 * La que se manda lleva el QR que lo comprueba. La que se baja y la vertical no: terminan donde las ve cualquiera, y el enlace abre la lista.
 */
import { marcarQr } from "../../contar";
import { base, COLOR, CHICA, DIRECCION, encajar, type Medidor, NOMBRE, PREMIO, type Pieza, type Plan, renglones, suelto, tinkazo, TITULO } from "../../foto/medir";
import { lienzoDe, pngDe } from "../../foto/pintar";
import { LADO_DEL_QR } from "../../foto/resultado";
import type { Lang } from "../../idioma";
import { CUADRITO_MINIMO } from "../../ui/foto";
import type { FotosEnCamino } from "../../ui/pantalla-compartir";
import { qrLienzo } from "../../ui/qr";
import type { QuienOrganiza } from "./quien";
import { diaEscrito, ta } from "./textos";

export interface DatosDelSello {
  lang: Lang;
  /** Qué se sorteó, como quedó en el sello. Vacío si no se escribió ningún premio. */
  premio: string;
  /** Cuándo se selló, en segundos. */
  fecha: number | null;
  prueba: boolean;
  quien: QuienOrganiza | null;
}

const TURQUESA = "#17c3b2", TURQUESA_OSCURO = "#0b7a70", W = 1080, M = 56, ADENTRO = 54;

/** Un bloque de renglones que ya sabe cuánto mide. */
interface Bloque {
  alto: number;
  en: (arriba: number) => Pieza[];
}

function parrafo(medir: Medidor, texto: string, x: number, w: number, o: { tope: number; piso: number; maximo: number; letra: typeof NOMBRE; color: string; que: "titulo" | "premio" | "fecha" | "nombre" }): Bloque {
  const ALTO = 1.16, c = encajar(medir, texto, w, Infinity, { tope: o.tope, piso: o.piso, maximo: o.maximo, alto: ALTO, letra: o.letra });
  return { alto: c.renglones.length * c.tam * ALTO, en: (y) => renglones(medir, o.que, c, x, y, ALTO, o.letra, o.color) };
}

/** Quién organiza, en su propia caja, con lo mismo que dice el cartel de la página. */
function deQuien(medir: Medidor, q: QuienOrganiza, lang: Lang, x: number, w: number, e: number): Bloque {
  const P = Math.round(30 * e), chica = Math.max(30, Math.round(34 * e)), dentro = w - 2 * P;
  const nombre = parrafo(medir, ta("verificada", lang).replace("{n}", () => q.nombre), x + P, dentro, { tope: 52 * e, piso: 38 * e, maximo: 2, letra: NOMBRE, color: COLOR.tinta, que: "nombre" });
  const alto = 2 * P + chica * 1.3 * 2 + 12 + nombre.alto;
  return {
    alto,
    en: (y) => [
      { tipo: "caja", x, y, w, h: alto, radio: 28, color: "#d5efe6" },
      suelto(medir, "fecha", ta("organizo", lang), x + P, base(y + P, chica, 1.3), chica, CHICA, COLOR.tinta, dentro),
      ...nombre.en(y + P + chica * 1.3 + 4),
      suelto(medir, "fecha", ta("desde", lang).replace("{f}", diaEscrito(q.desde, lang)), x + P, base(y + P + chica * 1.3 + 12 + nombre.alto, chica, 1.3), chica, CHICA, COLOR.tinta, dentro),
    ],
  };
}

/** De cuánto a cuánto se achica todo junto cuando el nombre y el premio son muy largos. */
const ESCALAS = [1, 0.92, 0.85, 0.78] as const;

export function planDelSello(medir: Medidor, d: DatosDelSello, o: { alto: number; conQr: boolean }): Plan {
  const { lang } = d, vertical = o.alto > W, techo = vertical ? 256 : 44, piso = vertical ? 1670 : W;
  const x = M + ADENTRO, w = W - 2 * x, PIE = vertical ? 190 : 250;
  // El día de quien la manda, como en las demás fotos.
  const fecha = d.fecha ? new Intl.DateTimeFormat(lang === "en" ? "en-US" : "es", { day: "numeric", month: "long", year: "numeric" }).format(new Date(d.fecha * 1000)) : "";
  // Un premio que ya dice Sorteo no lo repite.
  const que = !d.premio ? ta("sorteo", lang) : /^(?:sorteo|draw)\b/i.test(d.premio) ? d.premio : `${ta("sorteo", lang)}: ${d.premio}`;
  const armar = (e: number) => {
    const LLAMA = Math.round((vertical ? 150 : 112) * e), aire = Math.round((vertical ? 40 : 24) * e), etiqueta = d.prueba ? 74 : 0;
    const bloques: Bloque[] = [
      parrafo(medir, ta("queEs", lang), x, w, { tope: (vertical ? 60 : 44) * e, piso: 38 * e, maximo: vertical ? 5 : 3, letra: PREMIO, color: COLOR.tinta, que: "titulo" }),
      parrafo(medir, que, x, w, { tope: (vertical ? 56 : 42) * e, piso: 36 * e, maximo: 2, letra: NOMBRE, color: TURQUESA_OSCURO, que: "premio" }),
      ...(d.quien ? [deQuien(medir, d.quien, lang, x, w, e)] : []),
    ];
    const titulo = parrafo(medir, ta("firmado", lang), x + LLAMA + 28, w - LLAMA - 28, { tope: (vertical ? 104 : 88) * e, piso: 50 * e, maximo: 2, letra: TITULO, color: COLOR.tinta, que: "titulo" });
    const cabeza = Math.max(LLAMA, titulo.alto);
    return { LLAMA, aire, etiqueta, bloques, titulo, cabeza, alto: 2 * ADENTRO + etiqueta + cabeza + bloques.reduce((n, b) => n + b.alto + aire, 0) };
  };
  const cabe = piso - PIE - techo - 16, tamanos = ESCALAS.map(armar), { LLAMA, aire, etiqueta, bloques, titulo, cabeza, alto } = (tamanos.find((t) => t.alto <= cabe) ?? tamanos.at(-1)) as (typeof tamanos)[number];
  const y0 = Math.max(techo, Math.round(techo + (piso - PIE - techo - alto) / 2));
  const piezas: Pieza[] = [
    { tipo: "caja", x: 0, y: 0, w: W, h: o.alto, color: COLOR.noche },
    { tipo: "rayos", x: W / 2, y: y0 + alto / 2, color: TURQUESA },
    { tipo: "resplandor", x: W / 2, y: y0 + alto / 2, radio: 760, color: TURQUESA },
    // El canto abajo, el borde turquesa y la hoja: el mismo cartel de la página.
    { tipo: "caja", x: M, y: y0 + 16, w: W - 2 * M, h: alto, radio: 52, color: TURQUESA_OSCURO },
    { tipo: "caja", x: M, y: y0, w: W - 2 * M, h: alto, radio: 52, color: TURQUESA },
    { tipo: "caja", x: M + 14, y: y0 + 14, w: W - 2 * M - 28, h: alto - 28, radio: 40, color: "#fffaf0" },
  ];
  let y = y0 + ADENTRO;
  if (d.prueba) {
    const texto = ta("prueba", lang), tam = 36, ancho = Math.ceil(medir(texto, PREMIO) * tam) + 44;
    piezas.push({ tipo: "caja", x, y: y - 6, w: ancho, h: 60, radio: 18, color: COLOR.naranja }, suelto(medir, "etiqueta", texto, x + 22, base(y - 6, tam, 60 / tam), tam, PREMIO, COLOR.tinta));
    y += etiqueta;
  }
  piezas.push({ tipo: "llama", x, y: Math.round(y + (cabeza - LLAMA) / 2), lado: LLAMA }, ...titulo.en(y + (cabeza - titulo.alto) / 2));
  y += cabeza + aire;
  for (const b of bloques) {
    piezas.push(...b.en(Math.round(y)));
    y += b.alto + aire;
  }
  // El pie: de quién es el sello, cuándo, y el código que lo abre.
  const arriba = piso - PIE + (vertical ? 40 : 66), ancho = W - 2 * M - (o.conQr ? LADO_DEL_QR + 28 : 0);
  piezas.push(...tinkazo(medir, M, arriba + 44, 54, COLOR.crema, COLOR.rosa), suelto(medir, "direccion", "tinkazo.app", M, arriba + 98, 42, DIRECCION, COLOR.crema, ancho));
  if (fecha) piezas.push(suelto(medir, "fecha", fecha, M, arriba + 148, 38, CHICA, COLOR.apagado, ancho));
  if (o.conQr) piezas.push({ tipo: "qr", x: W - M - LADO_DEL_QR, y: W - LADO_DEL_QR - 20, lado: LADO_DEL_QR });
  return { w: W, h: o.alto, piezas };
}

/** El QR del comprobante, con la marca de que se llegó por él, y sin ella si así no entra. Null si no se leería: el mensaje trae el enlace igual. */
async function qrDe(enlace: string): Promise<{ lienzo: HTMLCanvasElement; lado: number } | null> {
  for (const texto of new Set([marcarQr(enlace), enlace])) {
    const q = await qrLienzo(texto, LADO_DEL_QR, 1, { nivel: "M", margen: 3 }).catch(() => null);
    if (q && q.modulo >= CUADRITO_MINIMO && q.lado <= LADO_DEL_QR) return { lienzo: q.canvas, lado: q.lado };
  }
  return null;
}

/** Las tres imágenes, cada una a su tiempo. */
export function fotosDelSello(d: DatosDelSello, enlace: string): FotosEnCamino {
  const mandar = pngDe(async () => {
    const qr = await qrDe(enlace);
    return lienzoDe((medir) => planDelSello(medir, d, { alto: W, conQr: !!qr }), { qr });
  });
  const bajar = mandar.then(() => pngDe(() => lienzoDe((medir) => planDelSello(medir, d, { alto: W, conQr: false }))));
  return { mandar, bajar, historia: bajar.then(() => pngDe(() => lienzoDe((medir) => planDelSello(medir, d, { alto: 1920, conQr: false })))) };
}
