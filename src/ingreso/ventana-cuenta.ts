/**
 * Lo que el piloto de entrar y Tu cuenta (#662) le suma a la ventana de entrar (`ventana.ts`): la llama que saluda en la primera parada
 * del camino (la segunda es la llave de acceso), Entrar con mi correo en lugar de Más formas y, con él, el correo en la misma ventana
 * (A2), en dos pasos: el correo y el código. Con un Gmail avisa que es mejor entrar con Google, y deja seguir con el correo.
 *
 * Los textos son los de `textos-cuenta.ts`. El correo se entra con el proveedor de cuentas, como en la ventana de siempre: lo hace quien
 * abre la ventana (`CorreoDeLaVentana`). Lo que falla se dice en la misma ventana, con la causa de verdad (`errorDeCodigo`).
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
}

const tx = (clave: ClaveDeLaCuenta): string => textoDeLaCuenta(clave, getLang() === "en" ? "en" : "es");

/** El sobre del correo, decorativo: el nombre del botón es su texto. */
const SOBRE =
  '<svg class="cu-icono" viewBox="0 0 24 24" aria-hidden="true" focusable="false" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3.5 5.5h17v13h-17z"/><path d="M3.8 6l8.2 6.6L20.2 6"/></svg>';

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
}

/**
 * Abre el paso del correo en la misma ventana. Volver deja la ventana como estaba, con el botón de Google ya armado. Devuelve cómo
 * sacarlo (lo mismo que Volver).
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

  function sacar(): void {
    caja.remove();
    for (const el of escondidos) el.hidden = false;
    if (terminos) terminos.hidden = terminosEscondidos;
    l.titulo.textContent = antes.titulo;
    l.linea.textContent = antes.linea;
  }
  volver.addEventListener("click", sacar);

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
    });
    return { form, input, ir, error, aviso };
  }

  const decir = (error: HTMLParagraphElement, texto: string): void => {
    error.textContent = texto;
    error.hidden = false;
  };

  /** El primer paso: el correo. */
  function pasoDelCorreo(valor = ""): void {
    l.titulo.textContent = tx("cuCorreoTitulo");
    l.linea.textContent = antes.linea;
    caja.querySelector(".cu-form")?.remove();
    caja.querySelector(".cu-otro")?.remove();
    const f = formulario("cuTuCorreo", "cuMandame", { type: "email", inputMode: "email", autocomplete: "email", spellcheck: false, value: valor });
    /** Con un Gmail se avisó una vez: el toque siguiente sigue con el correo. */
    let avisado = false;
    f.input.addEventListener("input", () => {
      if (!avisado) return;
      avisado = false;
      f.aviso.textContent = "";
      f.ir.textContent = tx("cuMandame");
    });
    f.form.addEventListener("submit", (e) => {
      e.preventDefault();
      const mail = f.input.value.trim();
      if (!correoBien(mail)) return decir(f.error, tx("cuCorreoMal"));
      if (esGmail(mail) && !avisado) {
        avisado = true;
        f.aviso.textContent = tx("cuGmail");
        f.ir.textContent = tx("cuSeguirConCorreo");
        return;
      }
      f.ir.disabled = true;
      f.ir.textContent = tx("cuMandando");
      void correo.mandar(mail).then(
        () => pasoDelCodigo(mail),
        (err: unknown) => {
          f.ir.disabled = false;
          f.ir.textContent = tx(avisado ? "cuSeguirConCorreo" : "cuMandame");
          decir(f.error, errorDeCodigo(err, "enviar", f.error));
        },
      );
    });
    caja.append(f.form);
    f.input.focus({ preventScroll: true });
  }

  /** El segundo paso: el código que llegó al correo. */
  function pasoDelCodigo(mail: string): void {
    l.titulo.textContent = tx("cuCodigoTitulo");
    l.linea.textContent = tx("cuCodigoLinea").replace("{correo}", ocultarCorreo(mail) || mail);
    caja.querySelector(".cu-form")?.remove();
    const f = formulario("cuCodigo", "cuEntrar", { type: "text", inputMode: "numeric", autocomplete: "one-time-code", maxLength: 10 });
    const codigo = (): string => f.input.value.replace(/\s+/gu, "");
    f.form.addEventListener("submit", (e) => {
      e.preventDefault();
      if (codigo().length < 4) return;
      f.ir.disabled = true;
      f.ir.textContent = tx("cuRevisando");
      void correo.entrar(codigo(), l.cerrar, l.fondo).then(
        () => undefined,
        (err: unknown) => {
          f.ir.disabled = false;
          f.ir.textContent = tx("cuEntrar");
          decir(f.error, errorDeCodigo(err, "verificar", f.error));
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
      void correo.mandar(mail).then(
        () => {
          f.aviso.textContent = tx("cuOtroMandado");
          otro.disabled = false;
        },
        (err: unknown) => {
          decir(f.error, errorDeCodigo(err, "enviar", f.error));
          otro.disabled = false;
        },
      );
    });
    caja.append(f.form, otro);
    f.input.focus({ preventScroll: true });
  }

  pasoDelCorreo();
  return sacar;
}
