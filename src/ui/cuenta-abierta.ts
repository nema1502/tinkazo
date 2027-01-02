import { esCorreo, nombreCorto, type EstadoCuenta, type SesionVista, type Via } from "./cuenta-estado";

/**
 * De la sesión abierta a lo que muestra la cabecera. Es solo de la herramienta: las páginas de lectura saben por dónde se entró por lo guardado
 * (`viaDeLaSesionGuardada`, en `cuenta-estado.ts`) y no bajan esto.
 */

/** Las billeteras propias, por su etiqueta (`src/stellar/billeteras/catalogo.ts`; `Freighter` es la vieja de Varial). */
const esBilleteraPropia = (label: string): boolean => /^(?:Varial|Freighter|Albedo|xBull|LOBSTR|Rabet|OneKey)$/.test(label);

/**
 * La vía, por la etiqueta de la cuenta (`wallet.label`). La billetera del navegador se llama Varial desde octubre de 2026:
 * la etiqueta vieja sigue valiendo, y la vía conserva el nombre `freighter` (es la clave de la sesión guardada y de la cuenta).
 * Es la misma vía para todas las billeteras propias.
 */
export function viaDe(label: string): Via {
  if (label === "Google") return "google";
  if (label === "Email") return "email";
  if (esBilleteraPropia(label)) return "freighter";
  return "prueba";
}

/** La letra de la cara: la primera del nombre o, sin nombre, la del correo. Vacío si no hay nada con letras. */
export function inicialDe(nombre: string | undefined, correo?: string): string {
  const fuente = (nombre ?? "").trim() && !esCorreo(nombre ?? "") ? (nombre ?? "") : (correo ?? "");
  const primera = [...fuente.trim()].find((c) => /\p{L}|\p{N}/u.test(c));
  return primera ? primera.toLocaleUpperCase() : "";
}

/**
 * El estado de la cuenta. Con una sesión abierta, dentro: aunque todavía diga "retomando" por la otra vía de
 * retomar (Google y la cuenta de prueba se retoman aparte), la cuenta que ya está manda.
 */
export function estadoCuenta(e: { sesion: SesionVista | null; retomando: boolean; conectando: boolean; terminando?: boolean }): EstadoCuenta {
  const s = e.sesion;
  if (s) {
    const via = viaDe(s.label);
    const nombre = nombreCorto(s.name);
    return {
      estado: "dentro",
      via,
      nombre,
      // Sin foto ni nombre, la inicial sale del correo (la cuenta de correo); la prueba y Freighter no tienen: se dibuja la casa.
      inicial: via === "google" || via === "email" ? inicialDe(nombre, s.mail) : "",
      foto: s.avatar ?? "",
      direccion: s.address,
      ...(via === "freighter" && !/^(?:Varial|Freighter)$/.test(s.label) ? { marca: s.label } : s.entro ? { marca: s.entro } : {}),
    };
  }
  if (e.conectando) return e.terminando ? { estado: "conectando", terminando: true } : { estado: "conectando" };
  if (e.retomando) return { estado: "retomando" };
  return { estado: "fuera" };
}

/** Lo que dice la página al entrar, una línea: qué cuenta y, si se sabe, quién. */
export function claveDelAviso(c: Extract<EstadoCuenta, { estado: "dentro" }>): string {
  if (c.via === "google") return c.nombre ? "cuentaAvisoGoogle" : "cuentaAvisoGoogleSin";
  if (c.via === "email") return "cuentaAvisoCorreo";
  if (c.via === "freighter") return "cuentaAvisoFreighter";
  return "cuentaAvisoPrueba";
}
