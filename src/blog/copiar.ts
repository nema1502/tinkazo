import { copiarTexto } from "../ui/copiar-texto";
import { mandarTexto } from "../ui/mandar";

/**
 * Los textos para copiar de una guía del blog (`data-copiar`).
 *
 * En el archivo de la guía son renglones comunes con sus huecos entre corchetes: `Bases del sorteo: [premio]`. Un buscador los
 * lee enteros, y sin este archivo se leen, se eligen y se copian igual. Con este archivo, cada hueco es un campo que se escribe
 * ahí mismo, y el mismo hueco en otro texto de la página se llena solo. Un hueco que es un número ya viene lleno: es lo que se
 * propone.
 *
 * Una caja con un `<code>` copia solo eso: es una fórmula. Con `data-con-titulos`, los `<h3>` también son renglones, con uno vacío
 * antes de cada uno: es un texto largo con sus partes. Un botón con `data-mandar` abre WhatsApp o el menú de compartir. Uno con
 * `data-otro-separador` copia la fórmula con punto y coma donde va coma, o al revés: Excel usa una u otra según el país.
 *
 * Nada de lo que se escribe sale del aparato, y tampoco se guarda.
 */
const iguales = new Map<string, HTMLInputElement[]>();

const medir = (c: HTMLInputElement): void => {
  c.size = Math.max(2, (c.value || c.placeholder).length);
};

/**
 * Una lista de nombres, uno en cada renglón, con su número. Si ya venía numerada, los números se ponen de nuevo: así se puede
 * pegar la que se mandó ayer al grupo.
 */
export const numerada = (texto: string): string =>
  texto
    .split(/\r?\n/)
    .map((r) => r.replace(/^\s*\d+\s*[.)-]\s*/, "").trim())
    .filter(Boolean)
    .map((nombre, i) => `${i + 1}. ${nombre}`)
    .join("\n");

/** El hueco de un renglón con `data-lista`: un cuadro de varios renglones, que se numera solo al salir de él. */
function cuadroDeLista(que: string): HTMLTextAreaElement {
  const c = document.createElement("textarea");
  c.className = "bl-hueco bl-lista-de-nombres";
  c.rows = 4;
  c.placeholder = que;
  c.spellcheck = false;
  c.setAttribute("aria-label", que);
  c.addEventListener("change", () => {
    c.value = numerada(c.value);
  });
  return c;
}

/** El campo de un hueco. `renglon` es la frase donde está, para decirle al lector de pantalla qué es un número suelto. */
function hueco(que: string, renglon: string): HTMLInputElement {
  const c = document.createElement("input");
  c.type = "text";
  c.className = "bl-hueco";
  c.autocomplete = "off";
  c.placeholder = que;
  if (/^\d+$/.test(que)) {
    c.inputMode = "numeric";
    c.value = que;
    c.setAttribute("aria-label", renglon);
  } else {
    c.setAttribute("aria-label", que);
    const suyos = iguales.get(que) ?? [];
    suyos.push(c);
    iguales.set(que, suyos);
    c.addEventListener("input", () => {
      for (const otro of suyos) {
        if (otro !== c) otro.value = c.value;
        medir(otro);
      }
    });
  }
  c.addEventListener("input", () => medir(c));
  medir(c);
  return c;
}

function abrirLosHuecos(p: HTMLElement): void {
  if (p.dataset.lista !== undefined) {
    p.replaceChildren(cuadroDeLista((p.textContent ?? "").replace(/[[\]]/g, "").trim()));
    return;
  }
  const frase = (p.textContent ?? "").replace(/[[\]]/g, "");
  const textos: Text[] = [];
  const leer = document.createTreeWalker(p, NodeFilter.SHOW_TEXT);
  while (leer.nextNode()) textos.push(leer.currentNode as Text);
  for (const t of textos) {
    // Texto, hueco, el punto o la coma que lo sigue, texto. El punto va pegado al hueco: si no, puede quedar solo en otro renglón.
    const partes = t.data.split(/\[([^\]]+)\]([.,:]?)/);
    if (partes.length < 2) continue;
    const quedan: (string | Node)[] = [partes[0] ?? ""];
    for (let i = 1; i < partes.length; i += 3) {
      const junto = document.createElement("span");
      junto.className = "bl-junto";
      junto.append(hueco(partes[i] ?? "", frase), partes[i + 1] ?? "");
      quedan.push(junto, partes[i + 2] ?? "");
    }
    t.replaceWith(...quedan);
  }
}

/** Lo que dice un renglón, con sus huecos llenos. El que quedó vacío va con sus corchetes, para llenarlo después de pegar. */
const loQueDice = (n: Node): string => {
  if (n instanceof HTMLInputElement) return n.value.trim() || `[${n.placeholder}]`;
  if (n instanceof HTMLTextAreaElement) return numerada(n.value) || `[${n.placeholder}]`;
  if (n instanceof Text) return n.data;
  return [...n.childNodes].map(loQueDice).join("");
};

for (const caja of document.querySelectorAll<HTMLElement>("[data-copiar]")) {
  const listo = caja.querySelector<HTMLElement>(".bl-copiado");
  const dice = listo?.textContent ?? "";
  const formula = caja.querySelector<HTMLElement>("code");
  const cuales = caja.dataset.conTitulos === undefined ? "p" : "h3, p";
  const renglones = formula ? [formula] : [...caja.querySelectorAll<HTMLElement>(cuales)].filter((p) => p !== listo);
  if (!formula) for (const p of renglones) if (p.tagName === "P") abrirLosHuecos(p);
  // El lector de pantalla dice lo que se escribe en un lugar que ya estaba, no uno que aparece escrito.
  if (listo) {
    listo.textContent = "";
    listo.hidden = false;
    listo.setAttribute("role", "status");
  }
  for (const b of caja.querySelectorAll<HTMLButtonElement>("button")) {
    b.addEventListener("click", () => {
      const dicho = renglones.map((p, i) => (i && p.tagName === "H3" ? "\n" : "") + loQueDice(p).trim()).join("\n");
      const texto = b.dataset.otroSeparador === undefined ? dicho : dicho.replace(/[;,]/g, (s) => (s === ";" ? "," : ";"));
      const manda = b.dataset.mandar !== undefined;
      void (manda ? mandarTexto(texto) : copiarTexto(texto, caja).then((ok) => (ok ? "copy" : null))).then((r) => {
        if (r === "copy" && listo) listo.textContent = dice;
        if (r !== null) return;
        // El navegador no dejó: el texto queda a la vista, ya elegido.
        const aMano = caja.querySelector<HTMLTextAreaElement>("textarea.bl-a-mano") ?? document.createElement("textarea");
        aMano.className = "bl-a-mano";
        aMano.readOnly = true;
        aMano.rows = 8;
        aMano.value = texto;
        aMano.setAttribute("aria-label", b.textContent ?? "");
        if (!aMano.isConnected) b.before(aMano);
        aMano.select();
      });
    });
  }
}

export {};
