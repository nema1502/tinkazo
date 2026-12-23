/**
 * La entrada de quien ganó un premio (`/?red=oficial&premio=1`): abre la ventana del saldo, que lleva al paso de la cuenta
 * con textos de premio, y deja el permiso del paso a nombre de esa cuenta. Sin DOM ni red: lo que toca la página llega por
 * `DepsDelPremio` (las reales salen de `campana-arranque.ts`, las pruebas pasan las suyas).
 *
 * Sin sesión no abre ninguna ventana sola: la portada dice que ganó, con un botón que abre el ingreso de la cuenta donde llega el premio
 * (`noticia-del-premio.ts`), y cuando llega la sesión se abre el saldo.
 */
export interface DepsDelPremio {
  /** Esta página recibió la entrada del premio y puede atenderla (`pideElPremioAqui`). */
  pideElPremio: () => boolean;
  cuentaDeLaSesion: () => string | null;
  /** Avisa cada vez que cambia la sesión: la cuenta, o `null` si se cerró. */
  alEntrar: (f: (cuenta: string | null) => void) => void;
  /** La sala, la espera o un sorteo sellado tapan la página: no se abre nada encima. */
  nadaSeAbreSolo: () => boolean;
  /** Deja el permiso pendiente en esta pestaña hasta la primera sesión (la ventana de Google la copia). */
  esperarla: () => void;
  /** El permiso del paso para una cuenta. Con `null`, se apaga. */
  permitir: (cuenta: string | null) => void;
  abrir: (cuenta: string) => void;
  quitarDeLaDireccion: () => void;
  /** Entra por donde llega el premio. Se llama dentro del toque. */
  entrar: () => void;
  /** Se cumple cuando la sesión guardada ya volvió o no va a volver: antes no se sabe si hace falta pedir que entre. */
  retoma: () => Promise<void>;
}

/**
 * Con el ingreso propio (#557), la sesión de quien entró con el Google de Tinkazo se nombra con su clave (`tk:`), que no es una cuenta:
 * el premio no se abre ni se permite para ella. Se espera a la cuenta del proveedor, que es por donde entra quien ganó, y mientras
 * tanto una línea lo dice, con el botón que la abre.
 */
const esClavePropia = (cuenta: string | null): boolean => cuenta !== null && cuenta.startsWith("tk:");

/** Con el ingreso propio: pone (o saca) la línea que dice dónde llega el premio (`src/ingreso/premio.ts`). Nunca lanza. */
function lineaDelPremio(si: boolean): void {
  void import("../ingreso/premio")
    .then((m) => (si ? m.decirDondeLlegaElPremio() : m.sacarLaLineaDelPremio()))
    .catch(() => undefined);
}

/** Sin sesión: pone (o saca) la noticia de la portada. Lee la sesión al llegar la pieza, así una que entró mientras bajaba no la ve. */
function noticiaDelPremio(d: DepsDelPremio, recibir: (() => void) | null, yaLoVio = false): void {
  void import("./noticia-del-premio")
    .then((m) => (recibir !== null && d.cuentaDeLaSesion() === null ? m.decirQueGano(recibir, yaLoVio) : m.sacarLoDeQuienGano()))
    .catch(() => undefined);
}

export function arrancarPremio(d: DepsDelPremio): void {
  if (!d.pideElPremio()) return;
  // Una recarga no vuelve a abrir la ventana sola: `premio` sale de la dirección y queda `red`. Todo va en el mismo turno
  // y sin esperar nada, así que el flujo de la cuenta no ve un hueco entre la dirección limpia y el permiso.
  d.quitarDeLaDireccion();
  let abierta: string | null = null;
  /** La ventana del premio ya se abrió en esta página: al salir, la noticia no dice que falta recibirlo. */
  let seAbrio = false;
  /** Con el ingreso propio: el permiso se apagó porque entró la sesión propia, no otra cuenta ni una salida. */
  let apagadoPorLaPropia = false;
  /** Volvió a pedir su premio después de salir: la cuenta que llegue vale como la primera. */
  let pideOtraVez = false;
  const recibir = (): void => {
    pideOtraVez = abierta !== null;
    d.esperarla();
    d.entrar();
  };
  const alCambiar = (cuenta: string | null): void => {
    noticiaDelPremio(d, cuenta === null ? recibir : null, seAbrio);
    if (pideOtraVez && cuenta !== null) {
      pideOtraVez = false;
      abierta = null;
    }
    // Con la sesión propia adentro, una línea dice dónde llega el premio, con el botón que abre esa cuenta. Con otra cuenta, se va.
    if ((import.meta.env.VITE_INGRESO_PROPIO === "1" || import.meta.env.VITE_INGRESO_PROPIO === "piloto")) lineaDelPremio(abierta === null && esClavePropia(cuenta));
    // Ya abierto con la cuenta que ganó, la sesión propia apaga el permiso, y si vuelve esa misma cuenta, lo recupera: es la misma
    // persona, que pasó un rato por su sesión propia. Antes quedaba apagado hasta recargar.
    if ((import.meta.env.VITE_INGRESO_PROPIO === "1" || import.meta.env.VITE_INGRESO_PROPIO === "piloto") && abierta !== null) {
      if (esClavePropia(cuenta)) apagadoPorLaPropia = true;
      else if (apagadoPorLaPropia && cuenta === abierta) {
        apagadoPorLaPropia = false;
        d.permitir(cuenta);
        return;
      } else apagadoPorLaPropia = false;
    }
    if ((import.meta.env.VITE_INGRESO_PROPIO === "1" || import.meta.env.VITE_INGRESO_PROPIO === "piloto") && esClavePropia(cuenta)) cuenta = null;
    if (abierta !== null) {
      // Otra cuenta, o ninguna, después de abrir: el permiso era de la cuenta que ganó.
      if (cuenta !== abierta) d.permitir(null);
      return;
    }
    if (!cuenta) return;
    // La primera sesión decide: el permiso es suyo aunque la sala tape la página (ahí no se abre nada encima, ni ahora ni
    // después, y la persona llega al paso por Tus dólares).
    abierta = cuenta;
    d.permitir(cuenta);
    if (d.nadaSeAbreSolo()) return;
    seAbrio = true;
    d.abrir(cuenta);
  };
  if ((import.meta.env.VITE_INGRESO_PROPIO === "1" || import.meta.env.VITE_INGRESO_PROPIO === "piloto") && esClavePropia(d.cuentaDeLaSesion())) lineaDelPremio(true);
  const ya = (import.meta.env.VITE_INGRESO_PROPIO === "1" || import.meta.env.VITE_INGRESO_PROPIO === "piloto") && esClavePropia(d.cuentaDeLaSesion()) ? null : d.cuentaDeLaSesion();
  if (ya) alCambiar(ya);
  else d.esperarla();
  d.alEntrar(alCambiar);
  if (d.cuentaDeLaSesion() === null) void d.retoma().then(() => noticiaDelPremio(d, recibir, seAbrio));
}
