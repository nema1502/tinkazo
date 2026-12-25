/** Piezas que comparten las pantallas de la campaña: contenedores, datos destacados y avisos a pantalla completa. */

/** Un contenedor con su clase, para armar las columnas y la barra de acción. */
export function caja(clase: string): HTMLDivElement {
  const elemento = document.createElement("div");
  elemento.className = clase;
  return elemento;
}

/** Un renglón al final de `raiz`. */
export function parrafo(raiz: HTMLElement, texto: string, clase = ""): HTMLParagraphElement {
  const p = document.createElement("p");
  if (clase) p.className = clase;
  p.textContent = texto;
  raiz.append(p);
  return p;
}

/** Un botón al final de `raiz`. */
export function boton(raiz: HTMLElement, texto: string, clase: string, alHacer: () => void): HTMLButtonElement {
  const elemento = document.createElement("button");
  elemento.type = "button";
  elemento.className = clase;
  elemento.textContent = texto;
  elemento.addEventListener("click", alHacer);
  raiz.append(elemento);
  return elemento;
}

/**
 * Escribe una plantilla con un dato en su propio elemento, para que el número o la hora se vean más grandes.
 * El texto completo sigue siendo el mismo: quien usa un lector de pantalla oye la frase entera.
 */
export function conDestacado(
  destino: HTMLElement,
  plantilla: string,
  clave: string,
  valor: string,
  clase: string,
): void {
  const partes = plantilla.split(`{${clave}}`);
  destino.replaceChildren();
  partes.forEach((parte, indice) => {
    if (indice > 0) {
      const dato = document.createElement("span");
      dato.className = clase;
      dato.textContent = valor;
      destino.append(dato);
    }
    if (parte) destino.append(document.createTextNode(parte));
  });
}

/** La tilde grande dentro de un círculo. El festejo la hace saltar cuando algo sale bien. */
export function marcaDeTilde(): HTMLDivElement {
  const marca = caja("cmp-marca");
  marca.setAttribute("aria-hidden", "true");
  marca.textContent = "✓";
  return marca;
}

/**
 * La llama que acompaña un aviso, parada sobre su cartel: espera y, si algo falló, se preocupa. Su imagen va en la hoja, con la silueta
 * abajo, así un aviso sin conexión también la muestra y esta página no baja nada más.
 */
export function llama(): HTMLDivElement {
  const dibujo = caja("cmp-llama");
  dibujo.setAttribute("aria-hidden", "true");
  return dibujo;
}

/** Uno o dos renglones en versalitas, encima del título de una pantalla, para saber de qué sorteo se habla. */
export function rotulosChicos(textos: readonly string[]): HTMLDivElement {
  const bloque = caja("cmp-rotulos");
  for (const texto of textos) {
    const linea = document.createElement("p");
    linea.className = "cmp-premio-etiqueta";
    linea.textContent = texto;
    bloque.append(linea);
  }
  return bloque;
}

/** El botón de un aviso: una acción con su texto, o un enlace si lleva a otra página. */
export interface AccionDeAviso {
  texto: string;
  alHacer?: () => void;
  enlace?: string;
}

/** A dónde seguir cuando el sorteo no es para esta persona: a comprobarlo si ya salió, o a ver cómo funciona. Nadie queda sin salida. */
export const paraSeguir = (tx: (clave: string) => string, comprobante: string | null): { texto: string; enlace: string } =>
  ({ texto: tx(comprobante ? "cpComoSeEligio" : "navComo"), enlace: comprobante ?? "/como-funciona.html" });

/**
 * El botón de un estado de carga (`pintarEstadoDeCarga`): probar de nuevo donde sirve, y si no, a dónde seguir. Un QR que ya cambió
 * se arregla escaneando el de la pantalla, y lo dice el aviso: un botón a otra página alejaría a la persona de anotarse.
 */
export function accionDeCarga(tx: (clave: string) => string, estado: string, reintentar?: () => void): AccionDeAviso | null {
  if (estado === "sin-red" || (estado === "mal" && reintentar)) return { texto: tx("cpProbarDeNuevo"), alHacer: reintentar };
  return estado === "pase-vencido" ? null : paraSeguir(tx, null);
}

/**
 * Un aviso a pantalla completa: el mensaje grande y centrado en el alto, y abajo su botón si lo tiene.
 * Un aviso de problema usa el fondo neutro de la página en lugar del color de la empresa.
 * Los rótulos, si hay, van arriba y chicos: de quién es el sorteo y lo que ayude a ubicarse.
 */
export function pintarAviso(
  raiz: HTMLElement,
  texto: string,
  accion: AccionDeAviso | null = null,
  problema = false,
  rotulos: readonly string[] = [],
): void {
  raiz.replaceChildren();
  raiz.hidden = false;
  raiz.className = "cmp-estado cmp-solo";
  const hero = marcoDelAviso(raiz, accion, problema, rotulos);
  const mensaje = document.createElement("p");
  mensaje.className = "cmp-grande";
  mensaje.textContent = texto;
  hero.append(mensaje);
}

/** El resultado y los avisos comparten el bloque de color y la barra de acción principal. */
export function marcoDelAviso(
  raiz: HTMLElement,
  accion: AccionDeAviso | null,
  problema = false,
  rotulos: readonly string[] = [],
): HTMLElement {
  const hero = caja(problema ? "cmp-izq cmp-hero cmp-alerta" : "cmp-izq cmp-hero");
  if (rotulos.length > 0) hero.append(rotulosChicos(rotulos));
  hero.append(llama());
  raiz.append(hero);
  if (!accion) return hero;
  const barra = caja("cmp-accion");
  if (accion.enlace) {
    const enlace = document.createElement("a");
    enlace.className = "primary";
    enlace.href = accion.enlace;
    enlace.textContent = accion.texto;
    barra.append(enlace);
  } else {
    const boton = document.createElement("button");
    boton.type = "button";
    boton.className = "primary";
    boton.textContent = accion.texto;
    boton.addEventListener("click", () => accion.alHacer?.());
    barra.append(boton);
  }
  raiz.append(barra);
  return hero;
}
