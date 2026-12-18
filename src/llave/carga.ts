/**
 * La única puerta del sitio al módulo de la llave: los únicos `import()` del módulo, detrás de los literales de
 * `import.meta.env.VITE_LLAVE`. El armado reemplaza el literal y borra las ramas que no tocan: con la llave apagada no queda
 * ningún `import()` y el `dist` no lleva el módulo, ni el código de la cuenta, ni ninguna fila de red; con `1` queda solo el
 * de la red principal y con `prueba` solo el de la red de prueba, así cada armado lleva su fila y nada de la otra (tampoco en
 * los mapas de fuentes). Lo comprueban el plugin `llaveDelSitio` de `vite.config.ts` y `scripts/check-sin-prueba-de-llave.mjs`.
 *
 * Archivo chico y sin el SDK: lo puede importar la herramienta (`index.html`) sin sumarle peso. Ninguna otra página lo importa.
 *
 * El toque de Sellar no puede esperar a bajar el módulo (sería un pedido de red entre el clic y el desbloqueo): por eso
 * `precargarLlave` lo baja con la página quieta, solo cuando va a hacer falta, y `llaveCargada` lo devuelve ya cargado, sin
 * esperar nada.
 */
import { armadoDeLlave } from "./bandera";
import { aparatoSirveParaLaLlave, type Camino, type Ingreso } from "./camino";
import type { Aparato } from "./dispositivo";
import { rpDeLaLlave } from "./rp";
import { alSalirConElModulo } from "../ui/salir-de-la-llave";

type ModuloDeLaLlave = typeof import("./modulo-principal");

let cargando: Promise<ModuloDeLaLlave> | null = null;
let cargado: ModuloDeLaLlave | null = null;

/** El `import()` del módulo de la red del armado, o null con la llave apagada. */
function importarElModulo(): Promise<ModuloDeLaLlave> | null {
  if (import.meta.env.VITE_LLAVE === "1") return import("./modulo-principal");
  if (import.meta.env.VITE_LLAVE === "prueba") return import("./modulo-de-prueba");
  return null;
}

/** Baja el módulo (una sola vez). Con la llave apagada rechaza sin bajar nada. */
export function cargarLlave(): Promise<ModuloDeLaLlave> {
  if (cargando) return cargando;
  const pedido = importarElModulo();
  if (!pedido) return Promise.reject(new Error("llave-apagada"));
  cargando = pedido.then(
    (m) => {
      cargado = m;
      // Con el módulo, cerrar la sesión del sitio olvida la del portero por él: sube su número de cierre.
      alSalirConElModulo((pestana) => m.olvidarSesiones(pestana));
      return m;
    },
    (e: unknown) => {
      cargando = null;
      throw e;
    },
  );
  return cargando;
}

/** El módulo si ya está cargado, sin esperar nada: lo que usa el toque. */
export const llaveCargada = (): ModuloDeLaLlave | null => cargado;

/** Lo que tiene que saberse de la persona y del aparato para que valga la pena bajar el módulo antes del toque. */
export interface CondicionesDeLaPrecarga {
  /** Cómo entró la persona: la llave se ofrece solo a quien entró con Google. */
  ingreso: Ingreso;
  /**
   * Su camino de sello (`caminoDeSello`): el módulo hace falta con la llave o pidiendo preparar el aparato, nunca con el
   * proveedor ni para salir de la app.
   */
  camino: Camino;
  /** Lo que dijo `revisarAparato` de este aparato. */
  aparato: Aparato;
}

/** Lo que se mira de la ventana: así una prueba pone la suya. */
export interface VentanaDeLaPrecarga {
  location: { hostname: string; origin: string };
  PublicKeyCredential?: unknown;
  navigator?: { connection?: { saveData?: unknown } };
}

let agendada = false;
let fallidas = 0;

/** Cuántas veces más se intenta bajar el módulo en una página, si la bajada falla (sin red en ese momento, un trozo que no está). */
export const REINTENTOS_DE_LA_PRECARGA = 2;

/**
 * Baja el módulo con la página quieta, solo si va a hacer falta: con la bandera prendida, en su anfitrión (`rp.ts`), con
 * WebAuthn en el navegador, con una sesión de Google, con el camino de sello en la llave o pidiendo preparar el aparato, con
 * un aparato que puede sellar (`revisarAparato`) y sin el ahorro de datos del navegador prendido. Para ofrecer preparar el aparato
 * baja enseguida, sin esperar a la página quieta. Al abrir la página todavía
 * no se sabe la sesión ni el camino: la pantalla de la cuenta vuelve a llamar con lo que sabe. Se agenda una vez por página,
 * y si la bajada falla, una llamada siguiente vuelve a intentarla, hasta 2 veces. No pide nada a la red de Stellar ni al
 * portero, y nunca lanza. `cargar` es la bajada (una prueba pone la suya).
 */
export function precargarLlave(condiciones?: CondicionesDeLaPrecarga | null, ventana: VentanaDeLaPrecarga = globalThis as never, cargar: () => Promise<unknown> = cargarLlave): void {
  if (import.meta.env.VITE_LLAVE !== "1" && import.meta.env.VITE_LLAVE !== "prueba") return;
  if (agendada || cargado) return;
  const lugar = ventana.location;
  if (!lugar || !rpDeLaLlave({ armado: armadoDeLlave(), host: lugar.hostname, origen: lugar.origin, rpIdDelArmado: import.meta.env.VITE_LLAVE_RP_ID })) return;
  if (typeof ventana.PublicKeyCredential === "undefined") return;
  if (!condiciones || condiciones.ingreso !== "google") return;
  if (condiciones.camino !== "llave" && condiciones.camino !== "pedir-aparato") return;
  // La misma condición que mira el camino de sello (`caminoDeSello`).
  if (!aparatoSirveParaLaLlave(condiciones.aparato)) return;
  if (ventana.navigator?.connection?.saveData === true) return;
  agendada = true;
  const bajar = (): void =>
    void cargar().catch(() => {
      // Si la bajada falla, la llamada siguiente puede volver a intentarla: hasta 2 veces por página.
      fallidas += 1;
      if (fallidas <= REINTENTOS_DE_LA_PRECARGA) agendada = false;
    });
  // Para ofrecer preparar el aparato baja enseguida: quien acaba de entrar con Google toca Sellar apenas vuelve, y un toque que
  // espera al módulo tarda lo que tarde la bajada. Con la cuenta de este aparato, con la página quieta.
  if (condiciones.camino === "pedir-aparato") {
    setTimeout(bajar, 0);
    return;
  }
  setTimeout(() => {
    if (typeof requestIdleCallback === "function") requestIdleCallback(bajar, { timeout: 5000 });
    else bajar();
  }, 3000);
}
