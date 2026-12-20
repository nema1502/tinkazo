import { roundTime } from "../protocol/quicknet";
import { app } from "../state";
import { sinGrabar } from "../ensayo-modo";
import { getLang, textos } from "../idioma";
import { network } from "../stellar/config";
import {
  activoDePagos,
  cuentasDescartadasDe,
  cuentasQuePagan,
  esDireccionG,
  pagosActivos,
} from "../stellar/pagos";
import { crearLectorDePagos } from "../stellar/pagos-red";
import { hayCuentas, montarGanadores, type FilaPagable, type ManejadorDePagar } from "./panel-ganadores";
import { pagarPremioEn } from "./pagar-premio";
import { currentSession } from "./wallet-ui";
import { esSesionPropia, hacerDeLaTecla } from "../ingreso/tecla";
import { textoDelIngreso } from "../ingreso/textos";
import { loDeAntes } from "../ingreso/las-de-antes";
import { hayLaQuePaga, retomarLaQuePaga } from "./cuenta-que-paga";

/**
 * El panel de ganadores en la pantalla del resultado, para quien organiza.
 *
 * Solo con la bandera prendida, con un sorteo anclado (el número del sorteo va en la nota del pago) y cuando entre los
 * ganadores hay cuentas de Stellar: con una lista de nombres no hay a quién pagarle desde acá. Con una cuenta abierta,
 * cada fila con cuenta trae "Pagar premio"; sin ella, el panel solo muestra el estado, como en el comprobante.
 */

/** Un solo lector para la página: lo que ya se leyó no se vuelve a pedir enseguida. */
const lector = crearLectorDePagos();

/**
 * La cuenta de quien ganó en un puesto, releída de la lista sellada en este momento (`app.frozen` y `app.drawn`): nunca de
 * lo que quedó pintado en la pantalla ni de un campo que se pueda editar. Es `null` si el sorteo que está en la página ya
 * no es el de `raffleId`, si el puesto no existe o si lo que dice la lista en ese puesto no es una cuenta de Stellar.
 */
export function destinoDeLaLista(raffleId: string, puesto: number): string | null {
  const { frozen, drawn } = app;
  if (!frozen || !drawn || frozen.raffleId === undefined || String(frozen.raffleId) !== raffleId) return null;
  const indice = drawn.winners[puesto];
  if (indice === undefined) return null;
  const entrada = frozen.names[indice];
  return typeof entrada === "string" && esDireccionG(entrada) ? entrada : null;
}

export function mostrarPagosDelResultado(): void {
  const caja = document.getElementById("pagos-box");
  const { frozen, drawn } = app;
  if (!caja || !pagosActivos() || sinGrabar() || !frozen || !drawn || frozen.raffleId === undefined) return;
  const entradas = drawn.winners.map((i) => frozen.names[i] ?? "");
  if (!hayCuentas(entradas)) return;

  // Con el ingreso propio, una sesión sin cuenta que pague: su panel, sin Pagar premio.
  if ((import.meta.env.VITE_INGRESO_PROPIO === "1" || import.meta.env.VITE_INGRESO_PROPIO === "piloto") && esSesionPropia(currentSession())) {
    pagosConLaSesionPropia(caja);
    return;
  }
  const raffleId = String(frozen.raffleId);
  const sesion = currentSession();
  // Valen los pagos de la cuenta con que se selló (la que está abierta) y de las cuentas de evento configuradas.
  const pagadoras = new Set<string>(cuentasQuePagan());
  if (sesion && esDireccionG(sesion.address)) pagadoras.add(sesion.address);
  // La ronda nace en un instante fijo y público: de ahí se cuentan los 7 días.
  const sorteoEn = roundTime(drawn.beacon.round);
  const activo = activoDePagos(network.name);
  const desde = sorteoEn - 600;

  const destinoDe = (puesto: number): string | null => destinoDeLaLista(raffleId, puesto);
  montarGanadores(caja, {
    red: network.name,
    raffleId,
    premio: frozen.prize,
    activo,
    ganadores: drawn.winners.map((i, puesto) => ({ puesto, entrada: frozen.names[i] ?? "" })),
    sorteoEn,
    desde,
    pagadoras,
    lector,
    ...(sesion ? { pagar: pagarPremioEn({ red: network.name, raffleId, premio: frozen.prize, activo, pagadoras, desde, destinoDe }) } : {}),
  });
  // Un typo en la lista de cuentas que pagan no se paga solo: si la bandera está prendida y la
  // configuración trae algo que no es una dirección, se dice en el panel (montarGanadores rellena
  // la caja: el aviso va después, para que no lo borre). Avisa también cuando se descarta solo una de varias.
  if (cuentasDescartadasDe() > 0) {
    const ninguna = cuentasQuePagan().length === 0;
    const aviso = document.createElement("p");
    aviso.dataset.pagos = ninguna ? "sin-cuentas" : "cuentas-descartadas";
    const texto = textos(getLang())[ninguna ? "pgSinCuentas" : "pgCuentasDescartadas"];
    aviso.textContent = typeof texto === "string" ? texto : "";
    caja.append(aviso);
  }
  caja.style.display = "block";
}

/** Lo que espera a que entre la cuenta que paga, del panel de la sesión propia pintado por última vez. */
let alEntrarLaQuePaga: (() => void) | null = null;

/**
 * El panel con la sesión del ingreso propio (#557): esa sesión no tiene una cuenta que pague. Muestra el estado de cada ganador y
 * reconoce como suyos los pagos de sus cuentas de antes.
 *
 * - Si en este navegador quedó guardada la cuenta de Google del proveedor y la persona tiene cuentas de antes, cada fila trae Pagar
 *   premio, como antes de la bandera: el toque retoma esa cuenta sin ninguna ventana (`cuenta-que-paga.ts`), solo si es una de sus
 *   cuentas de antes, y abre el pago ahí mismo. Si no se puede, la fila dice cómo seguir, con el botón que abre la cuenta.
 * - Si no, debajo dice cómo seguir, con un botón que abre la cuenta para pagar (la misma puerta que la tecla). Cuando esa cuenta entra,
 *   con el mismo sorteo en la página, el panel se vuelve a pintar con Pagar premio, sin recargar.
 *
 * Es el resultado: el momento del sorteo ya terminó. Solo detrás del literal de `VITE_INGRESO_PROPIO`.
 */
function pagosConLaSesionPropia(caja: HTMLElement): void {
  const { frozen, drawn } = app;
  const sesion = currentSession();
  if (!frozen || !drawn || frozen.raffleId === undefined || !sesion) return;
  if (alEntrarLaQuePaga) document.removeEventListener("tinkazo:sesion", alEntrarLaQuePaga);
  const raffleId = frozen.raffleId;
  const alEntrar = (): void => {
    const ahora = currentSession();
    const mismo = app.frozen?.raffleId === raffleId && app.drawn === drawn;
    if (mismo && (!ahora || esSesionPropia(ahora))) return;
    document.removeEventListener("tinkazo:sesion", alEntrar);
    if (alEntrarLaQuePaga === alEntrar) alEntrarLaQuePaga = null;
    if (mismo) mostrarPagosDelResultado();
  };
  alEntrarLaQuePaga = alEntrar;
  document.addEventListener("tinkazo:sesion", alEntrar);
  const deAntes = loDeAntes(sesion.address).cuentas;
  const pagadoras = new Set<string>(cuentasQuePagan());
  for (const g of deAntes) pagadoras.add(g);
  const sorteoEn = roundTime(drawn.beacon.round);
  const activo = activoDePagos(network.name);
  const desde = sorteoEn - 600;
  const conLaGuardada = deAntes.length > 0 && hayLaQuePaga();
  const idioma = getLang() === "en" ? "en" : "es";
  /** La línea que dice cómo seguir, con el botón que abre la cuenta para pagar. */
  const comoSeguir = (): HTMLParagraphElement => {
    const aviso = document.createElement("p");
    aviso.dataset.pagos = "sesion-propia";
    aviso.textContent = textoDelIngreso("inPagarConTuCuenta", idioma);
    const seguir = document.createElement("button");
    seguir.type = "button";
    seguir.className = "ghost mini";
    seguir.textContent = textoDelIngreso("inAbrirTuCuenta", idioma);
    seguir.addEventListener("click", () => hacerDeLaTecla("abrir-proveedor"));
    aviso.append(" ", seguir);
    return aviso;
  };

  /** El pago de verdad, una vez retomada la cuenta que paga. */
  let real: ManejadorDePagar | null = null;
  let retomando = false;
  const pagar: ManejadorDePagar = Object.assign(
    (fila: FilaPagable, cajaDeLaFila: HTMLElement, alTerminar: (yaEstaba?: boolean) => void, alCambiar?: () => void): void => {
      if (real) return real(fila, cajaDeLaFila, alTerminar, alCambiar);
      if (retomando) return;
      if (cajaDeLaFila.firstElementChild) {
        cajaDeLaFila.replaceChildren();
        return;
      }
      retomando = true;
      const espera = document.createElement("p");
      espera.className = "note";
      espera.setAttribute("role", "status");
      espera.textContent = textoDelIngreso("inEspera", idioma);
      cajaDeLaFila.replaceChildren(espera);
      // El panel queda como está mientras se retoma y se abre el pago: no se vuelve a pintar encima.
      document.removeEventListener("tinkazo:sesion", alEntrar);
      void retomarLaQuePaga((g) => deAntes.includes(g)).then((cuenta) => {
        retomando = false;
        const mismo = app.frozen?.raffleId === raffleId && app.drawn === drawn;
        if (!cuenta || !mismo) {
          if (alEntrarLaQuePaga === alEntrar) document.addEventListener("tinkazo:sesion", alEntrar);
          cajaDeLaFila.replaceChildren(comoSeguir());
          return;
        }
        if (alEntrarLaQuePaga === alEntrar) alEntrarLaQuePaga = null;
        pagadoras.add(cuenta);
        const destinoDe = (puesto: number): string | null => destinoDeLaLista(String(raffleId), puesto);
        real = pagarPremioEn({ red: network.name, raffleId: String(raffleId), premio: frozen.prize, activo, pagadoras, desde, destinoDe });
        cajaDeLaFila.replaceChildren();
        real(fila, cajaDeLaFila, alTerminar, alCambiar);
      });
    },
    { sinConfirmar: async (fila: FilaPagable): Promise<boolean> => (real?.sinConfirmar ? real.sinConfirmar(fila) : false) },
  );

  montarGanadores(caja, {
    red: network.name,
    raffleId: String(frozen.raffleId),
    premio: frozen.prize,
    activo,
    ganadores: drawn.winners.map((i, puesto) => ({ puesto, entrada: frozen.names[i] ?? "" })),
    sorteoEn,
    desde,
    pagadoras,
    lector,
    ...(conLaGuardada ? { pagar } : {}),
  });
  if (!conLaGuardada) caja.append(comoSeguir());
  caja.style.display = "block";
}
