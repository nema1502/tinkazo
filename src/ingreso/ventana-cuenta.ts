/**
 * Lo que el piloto de entrar y Tu cuenta (#662) le suma a la ventana de entrar (`ventana.ts`): la llama que saluda en la primera parada
 * del camino (la segunda es la llave de acceso), Entrar con mi correo en lugar de Más formas y, con él, el correo en la misma ventana
 * (A2), en dos pasos: el correo y el código. Con un Gmail manda el código igual y avisa, en una línea, que es mejor entrar con Google,
 * con Entrar con Google, que vuelve a la ventana con su botón. Junto a Entrar con mi correo, Tengo una billetera, para quien entra con
 * una billetera de Stellar: abre la ventana de siempre, con todas sus formas.
 *
 * Los textos son los de `textos-cuenta.ts`. El correo se entra con el proveedor de cuentas, como en la ventana de siempre: lo hace quien
 * abre la ventana (`CorreoDeLaVentana`). Lo que falla se dice en la misma ventana, con la causa de verdad (`errorDeCodigo`), y la página le
 * suma la salida de la ventana de siempre si no hay internet (`alFallar`).
 */
import { getLang } from "../i18n";
import { acompanar } from "../ui/llama-guia";
import { ocultarCorreo } from "../ui/cuenta-estado";
import { errorDeCodigo } from "../ui/ingreso-errores";
import { textoDeLaCuenta, type ClaveDeLaCuenta } from "./textos-cuenta";

/**
 * Entrar con el correo desde la ventana de entrar: mandar el código y entrar con él. `cerrar` cierra la ventana al entrar, y `fondo` es
 * el fondo de la ventana, donde la página puede seguir con lo que falte de la cuenta.
 */
export interface CorreoDeLaVentana {
  mandar(correo: string): Promise<void>;
  entrar(codigo: string, cerrar: () => void, fondo: HTMLElement): Promise<void>;
  /** Empieza un intento, o la persona vuelve a escribir: lo que se le sumó al error anterior (la salida) se va. */
  alIntentar?(error: HTMLElement): void;
  /**
   * Mandar el código o entrar con él falló, y el error ya se dice: la página le suma la salida cuando el chequeo de internet confirma
   * que no hay red (la misma de la ventana de siempre). `cerrar` cierra esta ventana, para seguir por la salida.
   */
  alFallar?(error: HTMLElement, err: unknown, paso: "enviar" | "verificar", cerrar: () => void): void;
}

const tx = (clave: ClaveDeLaCuenta): string => textoDeLaCuenta(clave, getLang() === "en" ? "en" : "es");

/** El sobre del correo, decorativo: el nombre del botón es su texto. */
const SOBRE =
  '<svg class="cu-icono" viewBox="0 0 24 24" aria-hidden="true" focusable="false" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3.5 5.5h17v13h-17z"/><path d="M3.8 6l8.2 6.6L20.2 6"/></svg>';

/** La billetera, decorativa: el nombre del botón es su texto. */
const BILLETERA =
  '<svg class="cu-icono" viewBox="0 0 24 24" aria-hidden="true" focusable="false" fill="none" stroke="currentColor" stroke-width="2" ' +
  'stroke-linecap="round" stroke-linejoin="round"><path d="M4 7.5V18a1.5 1.5 0 0 0 1.5 1.5h13A1.5 1.5 0 0 0 20 18V9a1.5 1.5 0 0 0-1.5-1.5H4z' +
  'm0 0A1.5 1.5 0 0 1 5.5 6H16"/><path d="M20 11.5h-3.5a1.75 1.75 0 0 0 0 3.5H20"/><path d="M16.75 13.25h.01"/></svg>';

/**
 * Lo que tarda en escribirse un aviso en una región viva recién puesta. Si nace con su texto, o cambia en el mismo momento en que el foco
 * se mueve, el lector de pantalla no lo dice (como el anuncio de la tecla, `tecla.ts`).
 */
const PAUSA_DEL_AVISO_MS = 150;

/** Cuántos campos se armaron: cada uno con su propio id, para su etiqueta. */
let campos = 0;

/** Un correo con forma de correo. El proveedor revisa el resto. */
function correoBien(s: string): boolean {
  const c = s.trim();
  if (!c || /\s/u.test(c)) return false;
  const partes = c.split("@");
  if (partes.length !== 2 || !partes[0]) return false;
  const dominio = partes[1] ?? "";
  const punto = dominio.lastIndexOf(".");
  return punto > 0 && dominio.length - punto - 1 >= 2;
}
/** Un correo de Gmail: con Google se entra mejor, y no quedan dos cuentas de la misma persona. */
const esGmail = (s: string): boolean => {
  const c = s.trim().toLowerCase();
  return c.endsWith("@gmail.com") || c.endsWith("@googlemail.com");
};

/** La llama que saluda arriba de la ventana de entrar, en la primera parada del camino. Paso 1 de 2 para el lector de pantalla. */
export function llamaDeEntrar(cuerpo: HTMLElement): void {
  acompanar(cuerpo, { pose: "saluda", linea: "", paso: 1, total: 2 });
}

/** Entrar con mi correo: una acción de texto, con el sobre. */
export function botonDelCorreo(alTocar: () => void): HTMLButtonElement {
  const b = document.createElement("button");
  b.type = "button";
  b.className = "login-modo cu-correo";
  b.insertAdjacentHTML("afterbegin", SOBRE);
  b.append(tx("cuConCorreo"));
  b.addEventListener("click", alTocar);
  return b;
}

/**
 * Tengo una billetera: el camino de quien entra con una billetera de Stellar (Varial, Albedo u otra), que antes daba Más formas de entrar.
 * Con su texto a la vista, como Entrar con mi correo: en el celular nadie adivina un dibujo.
 */
export function botonDeLaBilletera(alTocar: () => void): HTMLButtonElement {
  const b = document.createElement("button");
  b.type = "button";
  b.className = "login-modo cu-billetera";
  b.insertAdjacentHTML("afterbegin", BILLETERA);
  b.append(tx("cuTengoBilletera"));
  b.addEventListener("click", alTocar);
  return b;
}

/** Seguir en Prueba, gratis: la salida del fallo de Google. */
export function botonDePrueba(alTocar: () => void): HTMLButtonElement {
  const b = document.createElement("button");
  b.type = "button";
  b.className = "login-modo cu-prueba";
  b.textContent = tx("cuSeguirEnPrueba");
  b.addEventListener("click", alTocar);
  return b;
}

export interface LugaresDelCorreo {
  /** El título de la ventana. */
  titulo: HTMLElement;
  /** La línea debajo del título. */
  linea: HTMLElement;
  /** Lo que se esconde mientras se entra con el correo (el botón de Google, su estado y las acciones del pie). */
  esconder: HTMLElement[];
  /** Cierra la ventana (al entrar). */
  cerrar: () => void;
  /** El fondo de la ventana. */
  fondo: HTMLElement;
  /** Al volver de todo, el foco va acá (Entrar con mi correo). */
  volverA?: HTMLElement;
  /** Se llama al volver de todo, con la ventana ya como estaba. */
  alSacar?: () => void;
}

/**
 * Abre el paso del correo en la misma ventana. Desde el código, Volver lleva al correo con lo que se escribió. Desde el correo, deja la
 * ventana como estaba, con el botón de Google ya armado y el foco en `volverA`. Devuelve cómo sacarlo del todo.
 */
export function abrirElCorreo(l: LugaresDelCorreo, correo: CorreoDeLaVentana): () => void {
  const antes = { titulo: l.titulo.textContent ?? "", linea: l.linea.textContent ?? "" };
  const escondidos = l.esconder.filter((el) => !el.hidden);
  for (const el of escondidos) el.hidden = true;
  // Los términos se aceptan también al entrar con el correo: si el fallo de Google los escondió, vuelven.
  const terminos = l.linea.parentElement?.querySelector<HTMLElement>(".login-terminos") ?? null;
  const terminosEscondidos = terminos?.hidden === true;
  if (terminos) terminos.hidden = false;
  const caja = document.createElement("div");
  caja.className = "cu-correo-paso";
  const volver = document.createElement("button");
  volver.type = "button";
  volver.className = "login-link cu-volver";
  volver.textContent = tx("cuVolver");
  caja.append(volver);
  l.linea.after(caja);

  /** En el paso del código, el correo al que se mandó: Volver lleva al correo con él. */
  let enElCodigo: string | null = null;
  /**
   * Cuántas veces cambió el paso (el correo, el código o volver de todo). Lo que contesta tarde (mandar, reenviar o entrar) solo toca la
   * ventana si sigue en el mismo paso: Volver mientras se manda el código no deja el título del código sobre el botón de Google.
   */
  let paso = 0;
  const sigue = (este: number): boolean => este === paso && caja.isConnected;

  /** Saca el paso del correo. El foco va a `foco`: por defecto Entrar con mi correo, o el título si se volvió con Entrar con Google. */
  function sacar(foco: HTMLElement | undefined = l.volverA): void {
    paso++;
    caja.remove();
    for (const el of escondidos) el.hidden = false;
    if (terminos) terminos.hidden = terminosEscondidos;
    l.titulo.textContent = antes.titulo;
    l.linea.textContent = antes.linea;
    l.alSacar?.();
    // El botón que tenía el foco ya no está: el foco vuelve a Entrar con mi correo (o al título), no al cuerpo de la página.
    if (foco === l.titulo && !foco.hasAttribute("tabindex")) foco.tabIndex = -1;
    if (foco?.isConnected && !foco.hidden) foco.focus({ preventScroll: true });
  }
  volver.addEventListener("click", () => {
    if (enElCodigo === null) return sacar();
    pasoDelCorreo(enElCodigo);
  });

  /** Un formulario de un campo: su etiqueta, el campo, el error y el botón principal. */
  function formulario(etiqueta: ClaveDeLaCuenta, boton: ClaveDeLaCuenta, campo: Partial<HTMLInputElement>): { form: HTMLFormElement; input: HTMLInputElement; ir: HTMLButtonElement; error: HTMLParagraphElement; aviso: HTMLParagraphElement } {
    const form = document.createElement("form");
    form.className = "login-form cu-form";
    form.noValidate = true;
    const id = `cu-campo-${++campos}`;
    const label = document.createElement("label");
    label.htmlFor = id;
    label.textContent = tx(etiqueta);
    const input = document.createElement("input");
    input.id = id;
    Object.assign(input, campo);
    const aviso = document.createElement("p");
    aviso.className = "cu-aviso";
    aviso.setAttribute("role", "status");
    const error = document.createElement("p");
    error.className = "login-err";
    error.setAttribute("role", "alert");
    error.hidden = true;
    const ir = document.createElement("button");
    ir.type = "submit";
    ir.className = "login-go";
    ir.textContent = tx(boton);
    form.append(label, input, aviso, error, ir);
    input.addEventListener("input", () => {
      error.hidden = true;
      input.removeAttribute("aria-invalid");
      correo.alIntentar?.(error);
    });
    return { form, input, ir, error, aviso };
  }

  const decir = (error: HTMLParagraphElement, texto: string): void => {
    error.textContent = texto;
    error.hidden = false;
  };
  /** Lo que escribió no sirve todavía: lo dice, marca el campo y deja el foco ahí para corregirlo. */
  const corregir = (f: { input: HTMLInputElement; error: HTMLParagraphElement }, texto: string): void => {
    decir(f.error, texto);
    f.input.setAttribute("aria-invalid", "true");
    f.input.focus({ preventScroll: true });
  };
  /** Un fallo de mandar o de entrar: el error de siempre al instante, y la salida sin internet la suma la página. */
  const fallo = (error: HTMLParagraphElement, err: unknown, paso: "enviar" | "verificar"): void => {
    decir(error, errorDeCodigo(err, paso, error));
    correo.alFallar?.(error, err, paso, l.cerrar);
  };

  /** El primer paso: el correo. */
  function pasoDelCorreo(valor = ""): void {
    const este = ++paso;
    enElCodigo = null;
    l.titulo.textContent = tx("cuCorreoTitulo");
    // La línea de entrar, no la que tenía la ventana: si Google no cargó, esa decía que se pruebe de nuevo.
    l.linea.textContent = tx("cuLinea");
    // Lo del paso del código se va: Mandar otro código y, con un Gmail, Entrar con Google.
    for (const el of caja.querySelectorAll(".cu-form, .cu-otro, .cu-a-google")) el.remove();
    const f = formulario("cuTuCorreo", "cuMandame", { type: "email", inputMode: "email", autocomplete: "email", spellcheck: false, value: valor });
    f.form.addEventListener("submit", (e) => {
      e.preventDefault();
      const mail = f.input.value.trim();
      if (!correoBien(mail)) return corregir(f, tx("cuCorreoMal"));
      f.ir.disabled = true;
      f.ir.textContent = tx("cuMandando");
      correo.alIntentar?.(f.error);
      void correo.mandar(mail).then(
        () => {
          if (sigue(este)) pasoDelCodigo(mail);
        },
        (err: unknown) => {
          if (!sigue(este)) return;
          f.ir.disabled = false;
          f.ir.textContent = tx("cuMandame");
          fallo(f.error, err, "enviar");
        },
      );
    });
    caja.append(f.form);
    f.input.focus({ preventScroll: true });
  }

  /** El segundo paso: el código que llegó al correo. */
  function pasoDelCodigo(mail: string): void {
    const este = ++paso;
    enElCodigo = mail;
    l.titulo.textContent = tx("cuCodigoTitulo");
    l.linea.textContent = tx("cuCodigoLinea").replace("{correo}", ocultarCorreo(mail) || mail);
    caja.querySelector(".cu-form")?.remove();
    const f = formulario("cuCodigo", "cuEntrar", { type: "text", inputMode: "numeric", autocomplete: "one-time-code", maxLength: 10 });
    const codigo = (): string => f.input.value.replace(/\s+/gu, "");
    f.form.addEventListener("submit", (e) => {
      e.preventDefault();
      // Faltan números: lo dice, nunca un botón que no hace nada.
      if (codigo().length < 4) return corregir(f, tx("cuCodigoCorto"));
      f.ir.disabled = true;
      f.ir.textContent = tx("cuRevisando");
      correo.alIntentar?.(f.error);
      void correo.entrar(codigo(), l.cerrar, l.fondo).then(
        () => undefined,
        (err: unknown) => {
          if (!sigue(este)) return;
          f.ir.disabled = false;
          f.ir.textContent = tx("cuEntrar");
          fallo(f.error, err, "verificar");
          f.input.select();
        },
      );
    });
    const otro = document.createElement("button");
    otro.type = "button";
    otro.className = "login-link cu-otro";
    otro.textContent = tx("cuOtroCodigo");
    otro.addEventListener("click", () => {
      otro.disabled = true;
      correo.alIntentar?.(f.error);
      void correo.mandar(mail).then(
        () => {
          if (!sigue(este)) return;
          f.aviso.textContent = tx("cuOtroMandado");
          otro.disabled = false;
        },
        (err: unknown) => {
          if (!sigue(este)) return;
          fallo(f.error, err, "enviar");
          otro.disabled = false;
        },
      );
    });
    // Con un Gmail, el consejo trae su acción: Entrar con Google vuelve en un toque a la ventana con el botón de Google, con el foco en
    // el título (el botón que se tocó ya no está). Ocupa el lugar de Mandar otro código, así la pantalla queda en 25 palabras o menos:
    // para otro código está Volver.
    if (esGmail(mail)) {
      const aGoogle = document.createElement("button");
      aGoogle.type = "button";
      aGoogle.className = "login-link cu-a-google";
      aGoogle.textContent = tx("cuIrAGoogle");
      aGoogle.addEventListener("click", () => sacar(l.titulo));
      caja.append(f.form, aGoogle);
    } else caja.append(f.form, otro);
    f.input.focus({ preventScroll: true });
    // Con un Gmail, el código salió igual: el aviso queda como una línea, sin pedir otro toque. Entra en su región viva cuando ya está en
    // la ventana y el foco ya llegó al campo: así el lector de pantalla lo dice después del nombre del campo, sin que el foco lo tape.
    if (esGmail(mail)) {
      setTimeout(() => {
        if (enElCodigo === mail && f.aviso.isConnected && !f.aviso.textContent) f.aviso.textContent = tx("cuGmail");
      }, PAUSA_DEL_AVISO_MS);
    }
  }

  pasoDelCorreo();
  return sacar;
}
