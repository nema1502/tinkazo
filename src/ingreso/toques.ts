/**
 * Los toques de quien organiza con el ingreso propio, paso por paso según el diseño (docs/ux.md). Cada paso es lo que la persona
 * toca o lo que el aparato le pide (el desbloqueo: huella, cara o clave). El auditor de flujo mide la primera vez desde la portada
 * y la cuenta lista y la lista vacía (`scripts/audit-flujo.mjs --toques`, que deja `toques.json` y compara con esta lista); los
 * demás recorridos siguen contados a mano, y si el flujo cambia hay que cambiar esta lista a mano.
 *
 * La primera vez en un aparato, como queda con este cambio (`PRIMERA_VEZ`):
 * 1. Entrar y sortear gratis (la portada) o Entrar para sellar (la tecla): abre la ventana de entrar.
 * 2. El botón de Google de la ventana.
 * 3. Elegir su cuenta en la ventana de Google.
 * 4. Preparar este celular (o esta compu), enseguida. El aparato pide el primer desbloqueo.
 * 5. Pegar la lista.
 * 6. Sellar la lista. El aparato pide el segundo desbloqueo, y es lo único entre el toque y la espera del show.
 *
 * Desde la tecla, con la lista ya pegada, son los mismos 6 en otro orden.
 *
 * La meta es 5 (`META_PRIMERA_VEZ`): con el botón de Google en la portada y en la tecla mismas, el primer toque ya es el de Google. El
 * botón lo dibuja Google y no se puede tocar desde otro: falta dibujarlo ahí (con el desafío del servicio traído antes) o entrar por
 * redirección con un botón nuestro. Lo dice docs/ux.md, y lo sigue #639.
 *
 * Todos se cuentan con Pegar a la vista, desde 1100 px. En una ventana más angosta, también en una tableta y en un celular, la lista
 * se abre antes con Traé a tu gente (`TOQUE_EN_ANGOSTO`): un toque más en cada recorrido. Medido: 6 y 2 en compu y 7 y 2 en tableta
 * y celular la primera vez; 2 y 1 en compu y 3 y 1 en tableta y celular con la cuenta lista.
 *
 * Con la cuenta y el aparato listos: Pegar y Sellar, más el desbloqueo. Una vez por mes, si los sorteos que quedan no alcanzan y los
 * del mes están para pedir (`CON_LOS_DEL_MES_POR_PEDIR`), la tecla dice Recibir mis sorteos del mes antes de Sellar: un toque más, que
 * va antes del de sellar y nunca en el momento del sorteo. Lo dice docs/ux.md.
 *
 * Con el permiso por horas (`VITE_PERMISO`, apagada), la primera vez suma un toque, Confirmar que soy yo, con el segundo desbloqueo ahí
 * (`PRIMERA_VEZ_CON_PERMISO`): después de crear la cuenta, el navegador ya no deja pedir la huella sin otro toque. A cambio, entre Sortear
 * y el show no queda nada, y desde ahí cada sorteo del evento son Pegar y Sortear (`CON_EL_PERMISO`).
 *
 * En un aparato que no guarda la llave (`SIN_LA_LLAVE`): en vez de Preparar, la ventana de Otra forma de sellar con Seguir con Pollar
 * y el Google del proveedor, que pide elegir la cuenta otra vez. Son 7 toques y ningún desbloqueo: sella la cuenta del proveedor. Su
 * meta es 6, con el mismo botón de Google en la portada. Con Ahora no en Preparar (`CON_AHORA_NO`), dos más: Ahora no solo cierra, y la
 * tecla, que dice Elegir tu cuenta para sellar, abre esa ventana. Lo dice docs/ux.md.
 *
 * Sin imports: la leen sus pruebas y el documento de la experiencia.
 */

export type Paso = { tipo: "toque"; que: string } | { tipo: "desbloqueo" };

/** Desde el toque de sellar en adelante es el momento del sorteo: lo que va después de ese toque. */
export const TOQUE_DE_SELLAR = "Sellar la lista";

/** Por debajo de 1100 px, el toque que abre dónde pegar la lista. */
export const TOQUE_EN_ANGOSTO = "Traé a tu gente";

/** El mismo recorrido en una ventana angosta: ese toque va justo antes de Pegar la lista. */
export const enAngosto = (pasos: readonly Paso[]): readonly Paso[] =>
  pasos.flatMap((p) => (p.tipo === "toque" && p.que === "Pegar la lista" ? [{ tipo: "toque", que: TOQUE_EN_ANGOSTO } as const, p] : [p]));

export const PRIMERA_VEZ: readonly Paso[] = [
  { tipo: "toque", que: "Entrar y sortear gratis" },
  { tipo: "toque", que: "El botón de Google" },
  { tipo: "toque", que: "Elegir la cuenta de Google" },
  { tipo: "toque", que: "Preparar este celular" },
  { tipo: "desbloqueo" },
  { tipo: "toque", que: "Pegar la lista" },
  { tipo: "toque", que: TOQUE_DE_SELLAR },
  { tipo: "desbloqueo" },
];

/** La meta: el botón de Google en la portada, sin la ventana en el medio. */
export const META_PRIMERA_VEZ: readonly Paso[] = PRIMERA_VEZ.filter((p) => !(p.tipo === "toque" && p.que === "Entrar y sortear gratis"));

export const CON_LA_CUENTA_LISTA: readonly Paso[] = [{ tipo: "toque", que: "Pegar la lista" }, { tipo: "toque", que: TOQUE_DE_SELLAR }, { tipo: "desbloqueo" }];

/** La primera vez, con el permiso por horas: las dos huellas van antes de la lista. */
export const PRIMERA_VEZ_CON_PERMISO: readonly Paso[] = [...PRIMERA_VEZ.slice(0, 5), { tipo: "toque", que: "Confirmar que soy yo" }, { tipo: "desbloqueo" }, { tipo: "toque", que: "Pegar la lista" }, { tipo: "toque", que: TOQUE_DE_SELLAR }];

/** Con la cuenta lista y el permiso vivo: cada sorteo que sigue en el evento. */
export const CON_EL_PERMISO: readonly Paso[] = CON_LA_CUENTA_LISTA.filter((p) => p.tipo !== "desbloqueo");

/** Con la cuenta lista, el mes en que los sorteos que quedan no alcanzan y los del mes están para pedir. */
export const CON_LOS_DEL_MES_POR_PEDIR: readonly Paso[] = [
  { tipo: "toque", que: "Pegar la lista" },
  { tipo: "toque", que: "Recibir mis sorteos del mes" },
  { tipo: "toque", que: TOQUE_DE_SELLAR },
  { tipo: "desbloqueo" },
];

/**
 * Volver a entrar en un aparato que ya tiene su llave, con `VITE_HUELLA_ENTRA` (#557): Entrar y la huella. Sin esa bandera son 3 toques, los
 * tres primeros de `PRIMERA_VEZ`. En una compu nueva con su Gmail puede ser un toque más, el de la ventana del sistema.
 */
export const VOLVER_A_ENTRAR: readonly Paso[] = [{ tipo: "toque", que: "Entrar" }, { tipo: "desbloqueo" }];

/** Cuántos toques y cuántos desbloqueos tiene un recorrido. */
export function contar(pasos: readonly Paso[]): { toques: number; desbloqueos: number } {
  return { toques: pasos.filter((p) => p.tipo === "toque").length, desbloqueos: pasos.filter((p) => p.tipo === "desbloqueo").length };
}

/** Lo que pasa entre el toque de sellar y el show: tiene que ser solo un desbloqueo. */
export function despuesDeSellar(pasos: readonly Paso[]): readonly Paso[] {
  const i = pasos.findIndex((p) => p.tipo === "toque" && p.que === TOQUE_DE_SELLAR);
  return i < 0 ? [] : pasos.slice(i + 1);
}

/** En un aparato que no guarda la llave, la primera vez. */
export const SIN_LA_LLAVE: readonly Paso[] = [
  { tipo: "toque", que: "Entrar y sortear gratis" },
  { tipo: "toque", que: "El botón de Google" },
  { tipo: "toque", que: "Elegir la cuenta de Google" },
  { tipo: "toque", que: "Seguir con Pollar" },
  { tipo: "toque", que: "Elegir la cuenta de Google otra vez" },
  { tipo: "toque", que: "Pegar la lista" },
  { tipo: "toque", que: TOQUE_DE_SELLAR },
];

/** Su meta: el botón de Google en la portada, sin la ventana en el medio. */
export const META_SIN_LA_LLAVE: readonly Paso[] = SIN_LA_LLAVE.filter((p) => !(p.tipo === "toque" && p.que === "Entrar y sortear gratis"));

/** Quien dice Ahora no en Preparar, al entrar: solo cierra. La tecla abre después el mismo camino que sin la llave, antes de sellar. */
export const CON_AHORA_NO: readonly Paso[] = [...SIN_LA_LLAVE.slice(0, 3), { tipo: "toque", que: "Ahora no" }, { tipo: "toque", que: "Elegir tu cuenta para sellar" }, ...SIN_LA_LLAVE.slice(3)];
