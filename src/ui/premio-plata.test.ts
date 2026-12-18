// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { T } from "../i18n";
import { marcarEnsayo, marcarStand } from "../ensayo-modo";
import { fijarPorCampana } from "./ganadores";
import { actualizarLugares, montarPremios, ponerPremio, reiniciarPremios } from "./premios";
import { avisoDePlataVisible, montarAvisoDePlata, parecePremioEnPlata, reiniciarAvisoDePlata } from "./premio-plata";

/**
 * El aviso del premio en plata (25 de noviembre de 2026). Quien escribe qué sortea y pone un monto ("50 USD") ve, debajo del
 * campo, que una campaña de empresa se lo paga a quien gana. Es un aviso que se cierra y no vuelve en la sesión: nunca frena
 * Sellar la lista ni suma un segundo botón principal. Solo existe con las campañas abiertas y solo en el modo de sortear premios.
 */
const html = readFileSync("index.html", "utf8");

const premio = (): HTMLInputElement => document.getElementById("prize") as HTMLInputElement;
const aviso = (): HTMLElement => document.getElementById("prize-plata") as HTMLElement;
const escribir = (campo: HTMLInputElement, valor: string): void => {
  campo.value = valor;
  campo.dispatchEvent(new Event("input", { bubbles: true }));
};
/** La persona sale del campo: `hacia` es lo que recibe el foco, si algo lo recibe. */
const salir = (campo: HTMLInputElement, hacia: HTMLElement | null = null): void => {
  campo.dispatchEvent(new FocusEvent("focusout", { bubbles: true, relatedTarget: hacia }));
};
const escribirYSalir = (campo: HTMLInputElement, valor: string): void => {
  escribir(campo, valor);
  salir(campo);
};

/** Lo que dice el navegador sobre la ventana: en estas pruebas, por defecto, con el foco y a la vista. */
let ventanaConFoco = true;
let paginaVisible = true;

beforeEach(() => {
  document.body.innerHTML = html.slice(html.indexOf("<body>") + 6, html.indexOf("</body>"));
  sessionStorage.clear();
  reiniciarAvisoDePlata();
  ventanaConFoco = true;
  paginaVisible = true;
  vi.spyOn(document, "hasFocus").mockImplementation(() => ventanaConFoco);
  Object.defineProperty(document, "visibilityState", { configurable: true, get: () => (paginaVisible ? "visible" : "hidden") });
});
afterEach(() => {
  reiniciarAvisoDePlata();
  vi.restoreAllMocks();
  delete (document as unknown as Record<string, unknown>).visibilityState;
  fijarPorCampana(false);
  marcarEnsayo(false);
  marcarStand(false);
});

describe("qué es un premio en plata", () => {
  it("reconoce un monto con su unidad, en las formas que ya reconoce Pagar premio", () => {
    for (const texto of ["50 USD", "USDC 50", "$50", "12,5 dólares", "Tarjeta de regalo USD 25", "Entrada $10"]) {
      expect(parecePremioEnPlata(texto), texto).toBe(true);
    }
  });

  it("no se dispara con la moneda de otro país: el aviso habla de dólares digitales", () => {
    for (const texto of ["R$ 50", "R$50", "MX$ 100", "COP$ 20000", "ARS$ 5000", "Entrada R$10"]) {
      expect(parecePremioEnPlata(texto), texto).toBe(false);
    }
    // Los dólares con su sigla sí cuentan, pegada o no al signo.
    for (const texto of ["US$ 50", "US$50", "USD$ 50", "usd$50", "50 US$"]) {
      expect(parecePremioEnPlata(texto), texto).toBe(true);
    }
    // Una moneda ajena en un campo no tapa un monto en dólares escrito aparte.
    expect(parecePremioEnPlata("R$ 50 o 20 USD")).toBe(true);
  });

  it("no se dispara con un premio común ni con un número suelto", () => {
    for (const texto of ["", "Polera", "Libro", "2 entradas", "Kit de bienvenida", "10 stickers"]) {
      expect(parecePremioEnPlata(texto), texto).toBe(false);
    }
  });

  it("reconoce U$S como dólar, escrito antes o después del monto", () => {
    for (const texto of ["U$S 50", "u$s 50", "50 U$S", "U$S50", "Entrada U$S 10"]) {
      expect(parecePremioEnPlata(texto), texto).toBe(true);
    }
  });

  it("U$S no cuenta si está pegado a otras letras", () => {
    for (const texto of ["MU$S 50", "U$Sx 50"]) {
      expect(parecePremioEnPlata(texto), texto).toBe(false);
    }
  });

  it("un monto dentro de un número largo no cuenta", () => {
    for (const texto of ["Código 12345678901 USD", "Tel 70123456789 $", "Ticket 1.234.567 $", "Pedido 2026.12.05 USD", "$ 12345678901"]) {
      expect(parecePremioEnPlata(texto), texto).toBe(false);
    }
  });

  it("los montos normales siguen contando con la regla de los números largos", () => {
    for (const texto of ["$5000", "100000 USD", "12,5 dólares", "USD 1.5", "Premio 2026 de 50 USD"]) {
      expect(parecePremioEnPlata(texto), texto).toBe(true);
    }
  });

  it("avisa con un monto de miles y decimales con coma: 1.250,00 USD", () => {
    expect(parecePremioEnPlata("1.250,00 USD")).toBe(true);
  });

  it("avisa con un monto de miles y decimales con punto: 1,250.50 USD", () => {
    expect(parecePremioEnPlata("1,250.50 USD")).toBe(true);
  });

  it("avisa con la moneda adelante: USD 1.250,00", () => {
    expect(parecePremioEnPlata("USD 1.250,00")).toBe(true);
  });

  it("avisa con varios grupos de miles y decimales: 1.234.567,89 USD", () => {
    expect(parecePremioEnPlata("1.234.567,89 USD")).toBe(true);
  });

  it("avisa con una lista de montos pegados por comas: 30,20,10 USD", () => {
    expect(parecePremioEnPlata("30,20,10 USD")).toBe(true);
  });

  it("avisa con una lista de montos de tres cifras pegados por comas: 100,200,300 USD", () => {
    expect(parecePremioEnPlata("100,200,300 USD")).toBe(true);
  });

  it("avisa con una lista de montos donde uno tiene cuatro cifras: 20,10,5000 USD y 1000,50,25 USD", () => {
    expect(parecePremioEnPlata("20,10,5000 USD")).toBe(true);
    expect(parecePremioEnPlata("1000,50,25 USD")).toBe(true);
  });

  it("avisa con un monto de millones escrito con comas: 1,500,000 USD", () => {
    expect(parecePremioEnPlata("1,500,000 USD")).toBe(true);
  });

  it("no avisa con una fecha que termina en el año: 05.12.2026 USD", () => {
    expect(parecePremioEnPlata("05.12.2026 USD")).toBe(false);
  });

  it("no avisa con miles de varios grupos sin decimales: 1.500.000 USD", () => {
    expect(parecePremioEnPlata("1.500.000 USD")).toBe(false);
  });

  it("no avisa con un ticket de varios grupos: Ticket 1.234.567 $", () => {
    expect(parecePremioEnPlata("Ticket 1.234.567 $")).toBe(false);
  });

  it("no avisa con una fecha con puntos pegada a USD", () => {
    expect(parecePremioEnPlata("2026.12.05 USD")).toBe(false);
  });

  it("no avisa con un teléfono de diez dígitos o más pegado a USD", () => {
    expect(parecePremioEnPlata("70123456789 USD")).toBe(false);
  });

  it("un número largo escrito aparte no tapa un monto en dólares", () => {
    expect(parecePremioEnPlata("Tel 70123456789 y 20 USD")).toBe(true);
  });
});

describe("el aviso debajo del campo del premio", () => {
  it("nace escondido y, con las campañas abiertas, aparece al escribir un monto", () => {
    montarAvisoDePlata(true);
    expect(aviso().hidden).toBe(true);
    escribirYSalir(premio(), "Polera");
    expect(aviso().hidden).toBe(true);
    escribirYSalir(premio(), "50 USD");
    expect(aviso().hidden).toBe(false);
    expect(avisoDePlataVisible()).toBe(true);
    // Lleva a armar la campaña.
    expect(aviso().querySelector("a")?.getAttribute("href")).toBe("/crear-campana.html");
    // Y se va si se borra el monto.
    escribirYSalir(premio(), "Termo");
    expect(aviso().hidden).toBe(true);
  });

  it("no aparece mientras se escribe: no empuja Sellar la lista. Aparece al salir del campo", () => {
    montarAvisoDePlata(true);
    escribir(premio(), "5");
    escribir(premio(), "50");
    escribir(premio(), "50 USD");
    expect(aviso().hidden).toBe(true);
    salir(premio());
    expect(aviso().hidden).toBe(false);
  });

  it("con el teclado el aviso aparece al pasar a un botón o a un enlace: nadie lo está tocando", () => {
    montarAvisoDePlata(true);
    const sellar = document.getElementById("btn-freeze") as HTMLButtonElement;
    escribir(premio(), "50 USD");
    // Tab desde el campo: el foco llega al botón sin que nadie lo toque. El aviso se ve y el botón conserva el foco.
    salir(premio(), sellar);
    expect(aviso().hidden).toBe(false);
    reiniciarAvisoDePlata();
    document.body.innerHTML = html.slice(html.indexOf("<body>") + 6, html.indexOf("</body>"));
    montarAvisoDePlata(true);
    escribir(premio(), "50 USD");
    const enlace = document.querySelector<HTMLElement>("#prize-plata a")!;
    salir(premio(), enlace);
    expect(aviso().hidden).toBe(false);
  });

  it("con el mouse o el dedo sobre un botón no aparece en ese momento: la persona ya está tocando otra cosa", () => {
    montarAvisoDePlata(true);
    const sellar = document.getElementById("btn-freeze") as HTMLButtonElement;
    escribir(premio(), "50 USD");
    sellar.dispatchEvent(new Event("pointerdown", { bubbles: true }));
    salir(premio(), sellar);
    expect(aviso().hidden).toBe(true);
  });

  it("al pasar a un campo de otro lugar, que no es un botón, el aviso se ve", () => {
    montarAvisoDePlata(true);
    escribir(premio(), "50 USD");
    const lugares = document.getElementById("prize-lugares") as HTMLElement;
    lugares.hidden = false;
    lugares.innerHTML = '<input data-lugar="2" type="text" />';
    salir(premio(), lugares.querySelector("input"));
    expect(aviso().hidden).toBe(false);
  });

  it("con las campañas cerradas no aparece nunca, ni escribiendo un monto", () => {
    montarAvisoDePlata(false);
    escribirYSalir(premio(), "50 USD");
    expect(aviso().hidden).toBe(true);
    expect(avisoDePlataVisible()).toBe(false);
  });

  it("también mira los campos de los demás lugares", () => {
    montarAvisoDePlata(true);
    const lugares = document.getElementById("prize-lugares") as HTMLElement;
    lugares.hidden = false;
    lugares.innerHTML = '<input data-lugar="2" type="text" />';
    escribirYSalir(lugares.querySelector("input") as HTMLInputElement, "20 dólares");
    expect(aviso().hidden).toBe(false);
  });

  it("no aparece en los modos de turnos ni de amigo secreto: ahí el campo es el nombre del orden", () => {
    montarAvisoDePlata(true);
    for (const modo of ["turnos", "amigo"]) {
      (document.getElementById("modo-botones") as HTMLElement).dataset.modo = modo;
      escribirYSalir(premio(), "");
      escribirYSalir(premio(), "50 USD");
      expect(aviso().hidden, modo).toBe(true);
    }
    (document.getElementById("modo-botones") as HTMLElement).dataset.modo = "sorteo";
    escribirYSalir(premio(), "");
    escribirYSalir(premio(), "50 USD");
    expect(aviso().hidden).toBe(false);
  });

  it("se cierra, no vuelve en la sesión y sigue cerrado al recargar la página", () => {
    montarAvisoDePlata(true);
    escribirYSalir(premio(), "50 USD");
    (document.getElementById("prize-plata-x") as HTMLButtonElement).click();
    expect(aviso().hidden).toBe(true);
    escribirYSalir(premio(), "");
    escribirYSalir(premio(), "100 USD");
    expect(aviso().hidden).toBe(true);
    // Otra carga de la página dentro de la misma pestaña.
    reiniciarAvisoDePlata();
    document.body.innerHTML = html.slice(html.indexOf("<body>") + 6, html.indexOf("</body>"));
    montarAvisoDePlata(true);
    escribirYSalir(premio(), "50 USD");
    expect(aviso().hidden).toBe(true);
  });

  it("al cerrarlo el foco no vuelve a un campo de texto: en un celular abriría el teclado", () => {
    montarAvisoDePlata(true);
    escribirYSalir(premio(), "50 USD");
    const x = document.getElementById("prize-plata-x") as HTMLButtonElement;
    x.focus();
    x.click();
    const activo = document.activeElement;
    expect(activo instanceof HTMLInputElement || activo instanceof HTMLTextAreaElement).toBe(false);
    expect(aviso().hidden).toBe(true);
  });

  /** Se ve: ni él ni lo que lo contiene están escondidos. */
  const seVe = (el: Element | null): boolean => {
    for (let e = el as HTMLElement | null; e; e = e.parentElement) if (e.hidden || getComputedStyle(e).display === "none") return false;
    return el !== null;
  };

  it("al cerrarlo con Sumar uno apagado (la cantidad ya llegó al tope), el foco cae en un control habilitado y a la vista", () => {
    montarAvisoDePlata(true);
    escribirYSalir(premio(), "50 USD");
    (document.getElementById("nw-mas") as HTMLButtonElement).disabled = true;
    const x = document.getElementById("prize-plata-x") as HTMLButtonElement;
    x.focus();
    x.click();
    const activo = document.activeElement as HTMLElement;
    expect(activo).not.toBe(document.body);
    expect((activo as HTMLButtonElement).disabled ?? false).toBe(false);
    expect(seVe(activo)).toBe(true);
    expect(activo instanceof HTMLInputElement || activo instanceof HTMLTextAreaElement).toBe(false);
    expect(activo.id).not.toBe("btn-freeze");
  });

  it("al cerrarlo con cuántos ganan escondido, el foco cae en un control a la vista", () => {
    montarAvisoDePlata(true);
    escribirYSalir(premio(), "50 USD");
    (document.getElementById("ganadores-control") as HTMLElement).style.display = "none";
    const x = document.getElementById("prize-plata-x") as HTMLButtonElement;
    x.focus();
    x.click();
    const activo = document.activeElement as HTMLElement;
    expect(activo).not.toBe(document.body);
    expect(seVe(activo)).toBe(true);
    expect(activo instanceof HTMLInputElement || activo instanceof HTMLTextAreaElement).toBe(false);
  });

  it("el enlace a armar la campaña abre en otra pestaña y no saca a quien organiza de la lista que está armando", () => {
    const enlaceDelAviso = aviso().querySelector("a");
    expect(enlaceDelAviso?.getAttribute("target")).toBe("_blank");
    expect(enlaceDelAviso?.getAttribute("rel")).toContain("noopener");
    // Es un botón con su ícono, no un texto subrayado, y es el único lugar de la ficha que nombra las campañas.
    expect(enlaceDelAviso?.classList.contains("ghost")).toBe(true);
    expect(enlaceDelAviso?.dataset.ico).toBeTruthy();
    expect(document.querySelectorAll('#sec-participants a[href="/crear-campana.html"]')).toHaveLength(1);
  });

  it("sin almacenamiento sigue funcionando: el cierre vale mientras dura la página", () => {
    const original = Storage.prototype.setItem;
    Storage.prototype.setItem = () => {
      throw new Error("sin almacenamiento");
    };
    try {
      montarAvisoDePlata(true);
      escribirYSalir(premio(), "50 USD");
      (document.getElementById("prize-plata-x") as HTMLButtonElement).click();
      expect(aviso().hidden).toBe(true);
    } finally {
      Storage.prototype.setItem = original;
    }
  });

  it("nunca frena Sellar la lista ni suma un botón principal", () => {
    montarAvisoDePlata(true);
    const sellar = document.getElementById("btn-freeze") as HTMLButtonElement;
    const antes = sellar.disabled;
    escribirYSalir(premio(), "50 USD");
    expect(aviso().hidden).toBe(false);
    expect(sellar.disabled).toBe(antes);
    expect(aviso().querySelector(".primary")).toBeNull();
    expect(aviso().getAttribute("role")).toBe("status");
    // El cierre se toca con el pulgar.
    expect(document.getElementById("prize-plata-x")?.getAttribute("aria-label") ?? "").not.toBe("");
  });
});

describe("con los premios armados, escribir no mueve Sellar la lista", () => {
  beforeEach(() => {
    reiniciarPremios();
    montarPremios();
    montarAvisoDePlata(true);
  });
  afterEach(() => reiniciarPremios());

  it("cada letra del campo llama a lo que pinta el largo y el aviso sigue escondido hasta salir del campo", () => {
    premio().focus();
    escribir(premio(), "5");
    escribir(premio(), "50 USD");
    expect(aviso().hidden).toBe(true);
    premio().blur();
    salir(premio());
    expect(aviso().hidden).toBe(false);
  });

  it("también en los campos de los demás lugares", () => {
    const nw = document.getElementById("nw") as HTMLInputElement;
    nw.value = "3";
    nw.dispatchEvent(new Event("input", { bubbles: true }));
    const otro = document.querySelector<HTMLInputElement>("#prize-lugares input") as HTMLInputElement;
    otro.focus();
    escribir(otro, "20 dólares");
    expect(aviso().hidden).toBe(true);
  });

  it("un cambio hecho por código, con el foco fuera del campo, sí lo actualiza", () => {
    (document.getElementById("btn-freeze") as HTMLButtonElement).focus();
    ponerPremio("50 USD");
    expect(aviso().hidden).toBe(false);
    ponerPremio("Termo");
    expect(aviso().hidden).toBe(true);
  });
});

describe("donde el aviso no corresponde", () => {
  beforeEach(() => {
    reiniciarPremios();
    montarPremios();
    montarAvisoDePlata(true);
  });
  afterEach(() => reiniciarPremios());

  it("en un sorteo que ya viene de una campaña no se ofrece armar una campaña, y se esconde si estaba a la vista", () => {
    (document.getElementById("btn-freeze") as HTMLButtonElement).focus();
    ponerPremio("50 USD");
    expect(aviso().hidden).toBe(false);
    // La campaña pasa a sorteo real: fija la cantidad y los campos la siguen.
    fijarPorCampana(true);
    actualizarLugares();
    expect(aviso().hidden).toBe(true);
    escribirYSalir(premio(), "100 USD");
    expect(aviso().hidden).toBe(true);
    // Al soltar el sello vuelve a valer lo escrito.
    fijarPorCampana(false);
    escribirYSalir(premio(), "100 USD");
    expect(aviso().hidden).toBe(false);
  });

  it("en el ensayo no aparece y, si estaba a la vista, se esconde: ahí no se graba ni se paga nada", () => {
    (document.getElementById("btn-freeze") as HTMLButtonElement).focus();
    ponerPremio("50 USD");
    expect(aviso().hidden).toBe(false);
    marcarEnsayo(true);
    ponerPremio("60 USD");
    expect(aviso().hidden).toBe(true);
    escribirYSalir(premio(), "70 USD");
    expect(aviso().hidden).toBe(true);
    marcarEnsayo(false);
    escribirYSalir(premio(), "70 USD");
    expect(aviso().hidden).toBe(false);
  });

  it("al entrar al ensayo o al modo stand el aviso que estaba a la vista se esconde solo, sin tocar el campo", () => {
    (document.getElementById("btn-freeze") as HTMLButtonElement).focus();
    ponerPremio("50 USD");
    expect(aviso().hidden).toBe(false);
    marcarEnsayo(true);
    expect(aviso().hidden).toBe(true);
    marcarEnsayo(false);
    escribirYSalir(premio(), "50 USD");
    expect(aviso().hidden).toBe(false);
    marcarStand(true);
    expect(aviso().hidden).toBe(true);
  });

  it("en el modo stand tampoco", () => {
    marcarStand(true);
    escribirYSalir(premio(), "50 USD");
    expect(aviso().hidden).toBe(true);
    marcarStand(false);
    escribirYSalir(premio(), "50 USD");
    expect(aviso().hidden).toBe(false);
  });

  it("en la demostración (?demo=) tampoco: no graba nada, como el ensayo y el modo stand", () => {
    const antes = location.pathname + location.search;
    history.replaceState(null, "", "/?demo=wheel");
    try {
      montarAvisoDePlata(true);
      escribirYSalir(premio(), "50 USD");
      expect(aviso().hidden).toBe(true);
      expect(avisoDePlataVisible()).toBe(false);
    } finally {
      history.replaceState(null, "", antes);
    }
    escribirYSalir(premio(), "50 USD");
    expect(aviso().hidden).toBe(false);
  });

  it("si la ventana pierde el foco (cambio de pestaña o de aplicación) el campo no se da por abandonado", () => {
    premio().focus();
    escribir(premio(), "50 USD");
    ventanaConFoco = false;
    salir(premio());
    expect(aviso().hidden).toBe(true);
    // El navegador avisa además que la página quedó oculta.
    ventanaConFoco = true;
    paginaVisible = false;
    salir(premio());
    expect(aviso().hidden).toBe(true);
  });

  it("cuando la ventana recupera el foco se vuelve a mirar el campo, y solo si la persona no sigue escribiendo", () => {
    premio().focus();
    escribir(premio(), "50 USD");
    ventanaConFoco = false;
    salir(premio());
    expect(aviso().hidden).toBe(true);
    // La ventana vuelve con el foco en el campo: sigue escribiendo y el aviso espera.
    ventanaConFoco = true;
    window.dispatchEvent(new Event("focus"));
    expect(aviso().hidden).toBe(true);
    // Si el foco se había ido del campo mientras la ventana estaba afuera, ahora sí se mira lo escrito.
    ventanaConFoco = false;
    premio().blur();
    expect(aviso().hidden).toBe(true);
    ventanaConFoco = true;
    window.dispatchEvent(new Event("focus"));
    expect(aviso().hidden).toBe(false);
  });
});

describe("tocar un botón justo después de escribir, en un navegador que no da foco a los botones", () => {
  const tocar = (destino: Element): void => {
    destino.dispatchEvent(new Event("pointerdown", { bubbles: true }));
  };

  it("Safari no da foco al botón al tocarlo: el foco sale sin destino, pero el toque fue a Sellar la lista", () => {
    montarAvisoDePlata(true);
    escribir(premio(), "50 USD");
    tocar(document.getElementById("btn-freeze") as HTMLElement);
    salir(premio(), null);
    expect(aviso().hidden).toBe(true);
  });

  it("un toque en otro lado, o uno viejo, no lo frena", () => {
    montarAvisoDePlata(true);
    escribir(premio(), "50 USD");
    tocar(document.body);
    salir(premio());
    expect(aviso().hidden).toBe(false);

    reiniciarAvisoDePlata();
    document.body.innerHTML = html.slice(html.indexOf("<body>") + 6, html.indexOf("</body>"));
    montarAvisoDePlata(true);
    escribir(premio(), "50 USD");
    const ahora = vi.spyOn(performance, "now");
    ahora.mockReturnValue(1000);
    tocar(document.getElementById("btn-freeze") as HTMLElement);
    ahora.mockReturnValue(5000);
    salir(premio());
    ahora.mockRestore();
    expect(aviso().hidden).toBe(false);
  });
});

describe("los textos, en los dos idiomas", () => {
  const CLAVES = ["plBoton", "plCerrar", "plAyuda"];

  it("existen en español y en inglés, y el HTML dice lo mismo que el diccionario", () => {
    for (const k of CLAVES) {
      expect(typeof T.es[k], `es.${k}`).toBe("string");
      expect(typeof T.en[k], `en.${k}`).toBe("string");
      expect(T.en[k], k).not.toBe(T.es[k]);
    }
    for (const k of ["plBoton"]) {
      expect(html.match(new RegExp(`data-i="${k}">([^<]+)<`))?.[1], k).toBe(T.es[k]);
    }
    expect(html).toContain('data-i-aria="plCerrar"');
  });

  it("sin comillas angulares, punto y coma ni las palabras que no van", () => {
    for (const l of ["es", "en"] as const) {
      for (const k of CLAVES) {
        const v = T[l][k] as string;
        expect(v, `${l}.${k}`).not.toMatch(/[«»;]/);
        const vedadas = /rifa|loter|raffle|ticket|boleto|apuesta|suerte|plata|dinero|money|cash/i;
        expect(v, `${l}.${k}`).not.toMatch(vedadas);
      }
    }
  });

  it("es solo un botón de hasta tres palabras que nombra lo que pasa, no el producto, sin ninguna frase al lado", () => {
    expect(T.es.plBoton).toBe("Pagar el premio");
    expect(T.en.plBoton).toBe("Pay the prize");
    const caja = new DOMParser().parseFromString(html, "text/html").getElementById("prize-plata");
    expect(caja?.textContent?.trim().split(/\s+/).length).toBeLessThanOrEqual(3);
    expect(T.es.plBoton).not.toMatch(/campa/i);
    expect(caja?.querySelector("p")).toBeNull();
  });

  it("lo que hace se dice al pasar el mouse y al lector de pantalla, que nombra primero lo que se ve, y que se arma en otra pestaña", () => {
    const boton = new DOMParser().parseFromString(html, "text/html").querySelector<HTMLAnchorElement>("#prize-plata a");
    expect(boton?.dataset.iTitle).toBe("plAyuda");
    expect(boton?.dataset.iAria).toBe("plAyuda");
    expect(boton?.getAttribute("aria-label")).toBe(T.es.plAyuda);
    for (const l of ["es", "en"] as const) {
      expect(String(T[l].plAyuda).startsWith(String(T[l].plBoton)), l).toBe(true);
      expect(T[l].plAyuda, l).toMatch(/pestaña|tab/);
    }
  });
});
