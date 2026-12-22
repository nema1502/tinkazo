import "../styles.css";
import { setLang } from "../i18n";
import { abrirTuCuenta } from "../ingreso/cuenta";
import { CLAVE_DEL_PILOTO_DE_LA_CUENTA } from "../ingreso/piloto-cuenta";
import { abrirVentanaDeEntrar, type LlaveParaLaVentana } from "../ingreso/ventana";
import { anotarDelMomento } from "../ingreso/tecla";
import { bajarElPiloto } from "../ingreso/piloto-bajado";
import { bajarLoDelPiloto } from "./piloto-bajado";
import { abrirPantalla } from "./pantalla";
import type { Pantalla } from "./vista";

/**
 * La muestra del piloto de entrar y Tu cuenta (#662), para mirar y medir las pantallas sin una cuenta de verdad: `muestras/cuenta.html`,
 * con `pnpm dev`. El build del sitio no la incluye (vite.config.ts no la nombra), así que nunca se publica. Arma cada pantalla con el
 * código de verdad, como lo hacen sus pruebas, y con la marca del piloto puesta. Nada sale a la red: el botón de Google es un dibujo
 * que ocupa su lugar, y el correo contesta solo.
 *
 *   pantalla=A1 | A1-falla | A2 | A2-codigo | A4 | A5 | A6 | A6-casi | A7 | A7-otro | A11 | A11-lista   lang=es|en   theme=light|dark   aparato=celular|compu
 *
 * Cuando la pantalla está a la vista, `window.listo` es true (para quien saca las capturas o mide las palabras).
 */

const q = new URLSearchParams(location.search);
const tema = q.get("theme");
if (tema === "light" || tema === "dark") document.documentElement.dataset.theme = tema;
setLang(q.get("lang") === "en" ? "en" : "es");
try {
  sessionStorage.setItem(CLAVE_DEL_PILOTO_DE_LA_CUENTA, "1");
} catch {
  /* sin almacén: la muestra no puede prender el piloto */
}
const aparato = q.get("aparato") === "compu" || (q.get("aparato") !== "celular" && innerWidth >= 760) ? "compu" : "celular";
anotarDelMomento({ tipo: aparato, aparato: "sirve" });
const pantalla = q.get("pantalla") ?? "A1";
const listo = (): void => void ((window as unknown as { listo: boolean }).listo = true);

/** El lugar del botón de Google: un dibujo con su forma y su texto, porque el de verdad lo pone Google desde su servidor. */
function botonDeGoogle(texto: string): HTMLElement {
  const b = document.createElement("div");
  b.className = "muestra-google";
  b.setAttribute("role", "button");
  b.tabIndex = 0;
  b.style.cssText = "display:flex;align-items:center;justify-content:center;gap:10px;min-height:44px;width:100%;max-width:320px;box-sizing:border-box;padding:0 14px;border:1px solid #747775;border-radius:4px;background:#fff;color:#1f1f1f;font:500 14px/1 Roboto,Arial,sans-serif";
  b.insertAdjacentHTML(
    "afterbegin",
    '<svg width="18" height="18" viewBox="0 0 48 48" aria-hidden="true"><path fill="#EA4335" d="M24 9.5c3.5 0 6.6 1.2 9.1 3.6l6.8-6.8C35.8 2.4 30.3 0 24 0 14.6 0 6.6 5.4 2.6 13.3l7.9 6.1C12.4 13.7 17.7 9.5 24 9.5z"/><path fill="#4285F4" d="M46.1 24.5c0-1.6-.1-3.1-.4-4.5H24v9h12.4c-.5 2.9-2.2 5.3-4.6 6.9l7.2 5.6c4.2-3.9 7.1-9.6 7.1-17z"/><path fill="#FBBC05" d="M10.5 28.6c-.5-1.4-.8-3-.8-4.6s.3-3.2.8-4.6l-7.9-6.1C1 16.6 0 20.2 0 24s1 7.4 2.6 10.7l7.9-6.1z"/><path fill="#34A853" d="M24 48c6.5 0 11.9-2.1 15.9-5.8l-7.2-5.6c-2 1.4-4.7 2.3-8.7 2.3-6.3 0-11.6-4.2-13.5-9.9l-7.9 6.1C6.6 42.6 14.6 48 24 48z"/></svg>',
  );
  b.append(texto);
  return b;
}

const es = q.get("lang") !== "en";

/** Lo de la llave para la ventana de entrar: monta el dibujo del botón de Google y no hace nada más. */
const llaveDeMuestra: LlaveParaLaVentana = {
  montarIngreso: (lugar) => {
    lugar.append(botonDeGoogle(es ? "Continuar con Google" : "Continue with Google"));
    return { sacar: () => lugar.replaceChildren(), reintentar: () => undefined, repintar: () => undefined };
  },
  cliente: { desafio: async () => ({ tipo: "sin-respuesta", detalle: "muestra" }), entrar: async () => ({ tipo: "sin-respuesta", detalle: "muestra" }) },
  clienteDeGoogle: "muestra.apps.googleusercontent.com",
  red: "mainnet",
};

const correoDeMuestra = { mandar: async () => undefined, entrar: async () => undefined };

function ventana(falla: boolean): void {
  abrirVentanaDeEntrar({
    modo: "entrar",
    llave: falla ? null : llaveDeMuestra,
    alEntrar: () => undefined,
    otrasFormas: () => undefined,
    otraVezLaLlave: async () => null,
    piloto: true,
    correo: correoDeMuestra,
    alPrueba: () => undefined,
  });
}

function tocar(texto: string): void {
  [...document.querySelectorAll<HTMLButtonElement>("button")].find((b) => b.textContent?.trim() === texto)?.click();
}

function laLlave(p: Pantalla): void {
  abrirPantalla(p, {
    aparato,
    modo: "main",
    salidas: { pasarAPrueba: () => true, cerrarSesion: () => undefined },
    montarGoogle: (lugares) => {
      const b = botonDeGoogle(es ? "Continuar como Ana" : "Continue as Ana");
      (lugares.accion ?? lugares.contenido).append(b);
      return { titulo: null, sacar: () => b.remove(), repintar: () => undefined, reintentar: () => undefined };
    },
    alAccion: () => undefined,
    alVolver: () => undefined,
    piloto: true,
    alEsconder: () => undefined,
  });
}

async function mostrar(): Promise<void> {
  // Lo del piloto baja aparte, como en la herramienta: la muestra lo espera, así cada pantalla sale con lo suyo desde el principio.
  await Promise.all([bajarElPiloto(), bajarLoDelPiloto()]);
  switch (pantalla) {
    case "A1-falla":
      ventana(true);
      break;
    case "A2":
    case "A2-codigo":
      ventana(false);
      tocar(es ? "Entrar con mi correo" : "Use my email");
      if (pantalla === "A2-codigo") {
        const campo = document.querySelector<HTMLInputElement>(".cu-form input");
        if (campo) campo.value = "nora@example.org";
        document.querySelector<HTMLFormElement>(".cu-form")?.requestSubmit();
        for (let i = 0; i < 50 && !document.querySelector(".cu-otro"); i++) await new Promise((r) => setTimeout(r, 20));
        (document.activeElement as HTMLElement | null)?.blur();
      }
      break;
    case "A1-app":
      abrirVentanaDeEntrar({ modo: "app", llave: null, alEntrar: () => undefined, otrasFormas: () => undefined, piloto: true, correo: correoDeMuestra });
      break;
    // La otra forma de sellar: con la llave por crear en este aparato, y donde no se puede.
    case "A3":
    case "A3-sin":
      abrirVentanaDeEntrar({
        modo: "proveedor",
        llave: null,
        alEntrar: () => undefined,
        otrasFormas: () => undefined,
        alProveedor: () => undefined,
        piloto: true,
        ...(pantalla === "A3" ? { preparar: { aparato, alTocar: () => undefined } } : {}),
      });
      break;
    case "A4":
      laLlave({ p: "P0" });
      break;
    case "A5":
      laLlave({ p: "P0a", proposito: "crear" });
      break;
    case "A6":
      laLlave({ p: "P2", fase: "corre" });
      break;
    case "A6-casi":
      laLlave({ p: "P2", fase: "casi-listo" });
      break;
    case "A7":
      laLlave({ p: "P3", sorteos: 8, revision: "listo", nombre: "Ana" });
      break;
    case "A7-otro":
      laLlave({ p: "P3", sorteos: 8, revision: "listo", nombre: "Ana", otraCuenta: true });
      break;
    case "A11":
    case "A11-lista":
      abrirTuCuenta({
        nombre: "Ana Quispe",
        foto: "",
        correo: "ana@example.org",
        salir: () => undefined,
        persona: `tk:${"a".repeat(64)}`,
        red: "mainnet",
        llave: pantalla === "A11-lista",
        aparato: "sirve",
        piloto: true,
      });
      break;
    default:
      ventana(false);
  }
  listo();
}

void mostrar();
