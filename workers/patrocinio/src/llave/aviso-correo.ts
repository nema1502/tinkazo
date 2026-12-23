/**
 * El correo de aviso de la llave de quien organiza (decisión 5 del diseño, interruptor `LLAVE_AVISO_CORREO`): cuando se está
 * preparando un aparato nuevo para sellar (una vez por creación, apenas su sobre salió a la red) y al marcar uno perdido. Dice
 * solo lo que es verdad en ese momento, también si la creación después falla: que se está preparando, y que la ayuda es
 * respondiendo el correo, porque la pantalla de los aparatos todavía no existe (lo marca quien opera: `perdida-a-mano.ts`). Va a la
 * dirección del token de Google de ese pedido, o a la que escribió si lo marca quien opera. Esa dirección vive en memoria y nunca se
 * guarda, se anota ni se devuelve. Si el envío falla, la acción sigue: el aviso nunca hace fallar ni esperar a la ruta.
 *
 * El de perdido dice lo mismo en los dos casos, sin decir quién lo marcó: si alguien escribió haciéndose pasar por la persona, este
 * correo es el que le llega a ella. No dice que se cerró su sesión del sitio, porque marcarlo solo corta las de este servicio.
 *
 * Usa el camino de correo que ya tiene el portero (`correo-bienvenida.ts`: el enlace de envío de Cloudflare, el remitente de
 * `CORREO_DE` y su tope de espera). Los dos idiomas en el mismo correo, español primero, como la bienvenida sin idioma. Sin
 * palabras técnicas, sin el nombre de ningún proveedor y sin nada que rastree.
 */
import { type ContenidoDelCorreo, DIRECCION, ENLACE_OFICIAL, type Mensajero, PARRAFO, carta, esCorreo, escaparHtml, paginaHtml } from "../correo-bienvenida";

export type QueAviso = "crear" | "perdida";

/** Lo que dice cada aviso, en los dos idiomas. El inglés, sin tildes ni punto y coma. */
const PALABRAS: Record<QueAviso, Record<"es" | "en", { asunto: string; lineas: string[] }>> = {
  crear: {
    es: {
      asunto: "Se está preparando un aparato para sellar tus sorteos",
      lineas: ["Hola.", "Se está preparando un aparato nuevo para sellar los sorteos oficiales de tu cuenta de Tinkazo.", "Si fuiste vos, no tenés que hacer nada.", "Si no fuiste vos, respondé este correo y te ayudamos a marcar ese aparato como perdido."],
    },
    en: {
      asunto: "A new device is being set up to seal your draws",
      lineas: ["Hi.", "A new device is being set up to seal the official draws of your Tinkazo account.", "If this was you, there is nothing else to do.", "If this wasn't you, reply to this email and we will help you mark that device as lost."],
    },
  },
  perdida: {
    es: {
      asunto: "Un aparato ya no sella tus sorteos",
      lineas: ["Hola.", "Un aparato quedó marcado como perdido. Ya no puede sellar los sorteos oficiales de tu cuenta.", "Tus sorteos siguen en tu cuenta. Si tenés ese aparato, podés prepararlo otra vez desde Tinkazo.", "Si no lo pediste vos, respondé este correo y te ayudamos."],
    },
    en: {
      asunto: "A device can no longer seal your draws",
      lineas: ["Hi.", "A device was marked as lost. It can no longer seal the official draws of your account.", "Your draws are still in your account. If you have that device, you can set it up again from Tinkazo.", "If you didn't ask for this, reply to this email and we will help you."],
    },
  },
};

/** Las palabras de un aviso, en su carta. No llevan tecla: la dirección va escrita y se toca. */
const cartaDelAviso = (idioma: "es" | "en", lineas: readonly string[], separada: boolean): string =>
  carta(idioma, [
    ...lineas.map((l) => `<p style="${PARRAFO}">${escaparHtml(l)}</p>`),
    `<p style="font-size:16px;line-height:1.5;margin:0 0 14px;"><a href="${escaparHtml(ENLACE_OFICIAL)}" class="e" style="${DIRECCION}">${escaparHtml(ENLACE_OFICIAL)}</a></p>`,
  ], separada);

/** El asunto, el texto plano y el HTML de un aviso, en los dos idiomas. */
export function textoDeAviso(que: QueAviso): ContenidoDelCorreo {
  const es = PALABRAS[que].es;
  const en = PALABRAS[que].en;
  const asunto = `${es.asunto} / ${en.asunto}`;
  const plano = (p: { lineas: string[] }) => [...p.lineas, "", ENLACE_OFICIAL].join("\n");
  const html = paginaHtml("es", asunto, [cartaDelAviso("es", es.lineas, false), cartaDelAviso("en", en.lineas, true)]);
  return { asunto, texto: [plano(es), "", "------", "", plano(en)].join("\n"), html };
}

/** Manda un aviso sin esperarlo: nunca lanza ni hace esperar a quien llama. */
export type Aviso = (para: string, que: QueAviso) => void;

/**
 * El aviso por correo con un mensajero (el de Cloudflare en el objeto, uno de mentira en las pruebas). Una dirección sin forma
 * de correo no se manda. Lo que pasa se anota solo con nombres fijos (`llave-aviso`, con `que` y el resultado o el código fijo
 * del error): nunca la dirección.
 */
export function avisoPorCorreo(mensajero: Mensajero, registrar?: (evento: string, datos: Record<string, string | number>) => void): Aviso {
  return (para, que) => {
    if (!esCorreo(para)) {
      registrar?.("llave-aviso", { que, resultado: "sin-correo" });
      return;
    }
    let envio: Promise<{ ok: true } | { ok: false; codigo: string }>;
    try {
      envio = mensajero.mandar(para, textoDeAviso(que));
    } catch {
      registrar?.("llave-aviso", { que, resultado: "error" });
      return;
    }
    void envio.then(
      (r) => registrar?.("llave-aviso", r.ok ? { que, resultado: "ok" } : { que, resultado: "error", codigo: r.codigo }),
      () => registrar?.("llave-aviso", { que, resultado: "error" }),
    );
  };
}
