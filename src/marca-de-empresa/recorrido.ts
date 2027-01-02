import "./mapa.css";
import type { Recorrido } from "../campana/crear/cara";
import { comoLogo } from "../campana/crear/logo-suelto";
import type { LogoDelFormulario } from "../campana/crear/estado";
import { direccionDelPanel } from "../campana/direccion-del-panel";
import { salaDeCampanaActiva } from "../campana/en-curso";
import { conSusEstilos } from "../carga-con-salida";
import { avisarError } from "../errores/aviso";
import { irSolo } from "../sin-vueltas";
import { sortearConMiMarca } from "./activa";
import { avanceDe, esAparte, type Estacion } from "./camino";
import { DIRECCION_DE_SORTEAR, conIdiomaYTema } from "./direcciones";
import { crearMapa, tiraDelCamino } from "./mapa";
import { MAXIMO_DEL_NOMBRE } from "./marca";
import { loQueCuestaSinPremio, tc } from "./textos-camino";
import { irAPagina } from "../se-va";

/**
 * Cómo entra una empresa: por el mapa, y de ahí a cada parada, que es un paso del creador de siempre. El Atrás del teléfono vuelve al mapa y
 * no saca de la página, y de Pedir que te sigan o Leer las bases vuelve a la última parada. Si el celular recarga la página, sigue en la parada
 * donde estaba. Quien ya abrió su campaña va derecho a ella. Una sola vez por pestaña: si de ahí vuelve, es que quiere otra cosa, y
 * encuentra el mapa con las dos salidas a la vista. Sin eso, una campaña que esa cuenta no puede abrir la llevaría y la traería sin fin.
 */
const CLAVE_DE_IDA = "tinkazo.empresa.ida";
/** Se pasó del premio en dólares al premio en mano, o al revés: es otra dirección, y la página que abre sigue en esa parada. */
const CLAVE_DEL_PREMIO = "tinkazo.empresa.premio";

/** El cambio de dirección vive aparte para que una prueba lo mire. El que ocurre solo pasa por el freno. */
export const viaje = { reemplazar: irSolo, ir: irAPagina };

/** Lo que dice el historial adentro de una parada. `aparte`: con Pedir que te sigan o Leer las bases abierto encima. */
const enUnaParada = (x: unknown): x is { parada: Estacion; aparte?: boolean } => typeof x === "object" && x !== null && "parada" in x;

/**
 * La página se recargó con algo abierto encima, como el editor del logo (`ui/atras-cierra.ts`): sus pasos del historial quedaron arriba, y ya
 * no cierran nada. Se gastan, así el primer Atrás vuelve a servir. El de abajo es de esta misma página y no los tiene: no puede repetirse.
 * Devuelve si había.
 */
function gastarLoDeArriba(x: unknown): boolean {
  const pasos = typeof x === "object" && x !== null ? Object.keys(x).filter((k) => k !== "parada" && k !== "aparte").length : 0;
  if (pasos) history.go(-pasos);
  return pasos > 0;
}

const anotarElPremio = (e: MouseEvent): void => {
  if (e.ctrlKey || e.metaKey || e.shiftKey || !(e.target as Element).closest("#ccp-pasar-modo")) return;
  try {
    sessionStorage.setItem(CLAVE_DEL_PREMIO, "1");
  } catch {
    /* sin almacenamiento se vuelve a entrar desde el mapa */
  }
};
function vieneAlPremio(): boolean {
  try {
    const si = sessionStorage.getItem(CLAVE_DEL_PREMIO) === "1";
    sessionStorage.removeItem(CLAVE_DEL_PREMIO);
    return si;
  } catch {
    return false;
  }
}
/**
 * Lo que se estaba poniendo en Verlo con mi marca: el celular puede recargar la página al volver de la cámara. El logo se anota sin su placa
 * de noche, y se la pone de nuevo al volver: así el editor y Tu marca siguen con el de verdad.
 */
const CLAVE_DE_LA_PRUEBA = "tinkazo.empresa.prueba";
interface LaPrueba {
  nombre: string;
  logo: LogoDelFormulario | null;
}
function anotarLaPrueba(lo: LaPrueba | null): void {
  try {
    if (lo) sessionStorage.setItem(CLAVE_DE_LA_PRUEBA, JSON.stringify(lo));
    else sessionStorage.removeItem(CLAVE_DE_LA_PRUEBA);
  } catch {
    /* sin almacenamiento se vuelve a escribir */
  }
}
function laPruebaAMedias(): LaPrueba | null {
  try {
    const lo = JSON.parse(sessionStorage.getItem(CLAVE_DE_LA_PRUEBA) ?? "null") as Partial<LaPrueba> | null;
    anotarLaPrueba(null);
    return lo && typeof lo.nombre === "string" ? { nombre: lo.nombre.slice(0, MAXIMO_DEL_NOMBRE), logo: comoLogo(lo.logo) } : null;
  } catch {
    return null;
  }
}
function yaFue(evento: string): boolean {
  try {
    if (sessionStorage.getItem(CLAVE_DE_IDA) === evento) return true;
    sessionStorage.setItem(CLAVE_DE_IDA, evento);
    // Un navegador que no guarda no sabría que ya fue: ahí se queda en el mapa.
    return sessionStorage.getItem(CLAVE_DE_IDA) !== evento;
  } catch {
    return true;
  }
}

export const recorrido: Recorrido = ({ raiz, deps, montar }) => {
  const consulta = new URLSearchParams(deps.consulta ?? ""), suCampana = direccionDelPanel(deps.consulta ?? "");
  const sala = salaDeCampanaActiva("mainnet");
  // Con el sorteo ya hecho no hay nada que seguir: el mapa ofrece verla o hacer otra.
  if (sala && sala.fase !== "sorteada" && !yaFue(sala.evento)) viaje.reemplazar(suCampana);
  let abierta = sala !== null, hayTus = false;
  /** Se entró con `?marca=1`, a sortear ya con su logo: ahí Tu marca no se abre para volver a la campaña. */
  let aSortear = false;

  const decirEnElMapa = (que: string): void => {
    const dice = document.getElementById("mapa-sigue");
    if (dice) dice.textContent = que;
  };
  const abrirSuMarca = deps.marca?.abrir;
  const creador = montar(raiz, {
    ...deps,
    // Tu marca se abre también desde el mapa: de ahí, Hacer una campaña entra a la primera parada, y si no baja se dice donde se tocó.
    ...(deps.marca && abrirSuMarca
      ? {
          marca: {
            ...deps.marca,
            abrir: async (alHacerCampana, alCerrar) => {
              // Adentro de una parada ya se está haciendo la campaña: Listo vuelve a donde estaba.
              const desdeElMapa = raiz.hidden || aSortear;
              try {
                await abrirSuMarca(
                  desdeElMapa
                    ? () => {
                        alHacerCampana?.();
                        if (raiz.hidden) entrar("marca");
                      }
                    : null,
                  () => {
                    alCerrar?.();
                    if (raiz.hidden) mapa.pintar();
                  },
                );
              } catch (e) {
                if (raiz.hidden) decirEnElMapa(deps.tx("ccMarcaNoAbre"));
                throw e;
              }
            },
          },
        }
      : {}),
    tusDisponible: async () => {
      const hay = (await deps.tusDisponible?.()) ?? null;
      if (hay === true) {
        hayTus = true;
        mapa.pintar();
      }
      return hay;
    },
    camino: {
      tira: (estado, ahora, ir) => tiraDelCamino(estado, ahora, ir, volver),
      dice: (que) => tc(({ "titulo-codigo": "tituloCodigo", "titulo-cuando": "cuando", "sacar-codigo": "abrirla", listo: "listo", pedir: "pedirSigan", bases: "leerBases" } as const)[que]),
      despues: (e, { cuesta, enMano, abre, dia, gratis }) => {
        if (gratis) return tc(({ marca: "despuesMarcaGratis", premio: "despuesPremioMano", cuando: "despuesCuandoGratis", codigo: "saleCodigo" } as const)[e]);
        if (e === "marca") return tc("despuesMarca");
        // Desde que elige el premio ve cuánto pone en total. De qué se compone lo dice la última parada: el pie no pasa de dos renglones.
        if (e === "premio") {
          if (!cuesta) return tc(enMano ? "despuesPremioMano" : "despuesPremio");
          return cuesta.total === undefined ? loQueCuestaSinPremio(cuesta) : tc(enMano ? "ponesPremioMano" : "ponesPremio", { total: cuesta.total });
        }
        if (e === "cuando") return tc("despuesCuando");
        return tc(dia ? "pagasElDia" : "pagas", { total: cuesta?.total ?? cuesta?.servicio ?? "", abre, dia });
      },
      aparte: (abierto) => {
        const x: unknown = history.state;
        if (!enUnaParada(x) || raiz.hidden || abierto === (x.aparte === true)) return;
        if (abierto) history.pushState({ parada: x.parada, aparte: true }, "");
        else history.back();
      },
      cambioElLogo: () => {
        if (raiz.hidden) mapa.pintar();
      },
    },
  });

  function mostrar(mapaALaVista: boolean): void {
    raiz.hidden = mapaALaVista;
    mapa.raiz.hidden = !mapaALaVista;
    if (mapaALaVista) mapa.pintar();
  }
  function entrar(e: Estacion): void {
    history.pushState({ parada: e }, "");
    mostrar(false);
    creador.irA(e);
  }
  function volver(): void {
    // Los pasos del historial que abrieron la parada se gastan al volver: así Atrás no la abre otra vez.
    const x: unknown = history.state;
    if (enUnaParada(x)) return history.go(x.aparte ? -2 : -1);
    mostrar(true);
    mapa.enfocar();
  }
  window.addEventListener("popstate", (e) => {
    const x: unknown = e.state, adentro = enUnaParada(x);
    if (adentro === !raiz.hidden) {
      if (adentro && !x.aparte && esAparte(creador.formulario().paso)) creador.irA("codigo");
      return;
    }
    mostrar(!adentro);
    if (!adentro) mapa.enfocar();
  });

  /** Verlo con mi marca. `aMedias`: lo que se estaba poniendo cuando se recargó la página. */
  const probar = (aMedias: LaPrueba | null = null): void => {
    const suya = creador.camino(), nombre = aMedias?.nombre ?? suya.nombre;
    void Promise.all([conSusEstilos(import("./prueba")), aMedias?.logo ? creador.vestirElLogo(aMedias.logo) : suya.logo])
      .then(([{ abrirPrueba }, logo]) =>
        abrirPrueba({
          nombre,
          logo,
          achicar: async (archivo) => {
            const chico = await deps.achicar(archivo, { blanco: false });
            return chico && { tipo: chico.tipo, datos: chico.datos };
          },
          vestir: creador.vestirElLogo,
          ...(deps.marca ? { editar: (e) => deps.marca!.editar({ ...e, logo: creador.suelto(e.logo), propia: false }) } : {}),
          ...(deps.demo ? {} : { anotar: (lo) => anotarLaPrueba(lo && { ...lo, logo: creador.suelto(lo.logo) }) }),
          seguir: (suNombre, suLogo) => {
            creador.ponerMarca(suNombre, suLogo);
            entrar(creador.camino().sigue);
          },
          cerrar: (suNombre, suLogo) => {
            // Lo que escribió no se pierde: el mapa ya lo muestra. Era una prueba: lo que ya había, acá y en Tu marca, sigue como estaba.
            if (suNombre || suLogo) creador.ponerMarca(suNombre, suLogo, true);
            mapa.pintar();
            document.getElementById("mapa-probar")?.focus({ preventScroll: true });
          },
        }),
      )
      .catch((e: unknown) => {
        avisarError("ccNoSalio", "abrir", e, "#mapa-sigue");
        decirEnElMapa(deps.tx("ccMarcaNoAbre"));
      });
  };

  const mapa = crearMapa({
    // Con la campaña abierta el camino está hecho entero, diga lo que diga el formulario que quedó guardado.
    estado: () => (abierta ? { ...creador.camino(), ...avanceDe(() => false, true) } : creador.camino()),
    abierta: () => abierta,
    salio: () => sala?.fase === "sorteada",
    entrar,
    direccion: () => suCampana,
    probar: () => probar(),
    ...(deps.marca?.abrir ? { sortear: () => (sortearConMiMarca() ? viaje.ir(conIdiomaYTema(DIRECCION_DE_SORTEAR, deps.consulta ?? "")) : creador.tuMarca()) } : {}),
    otra: () => {
      abierta = false;
      if (sala) creador.empezarOtra(sala.evento);
      mapa.pintar();
      mapa.enfocar();
    },
    tusHay: () => hayTus,
  });
  raiz.before(mapa.raiz);
  raiz.addEventListener("click", anotarElPremio);
  // Se recargó adentro de una parada, por ejemplo al volver de la cámara: sigue ahí. Con la campaña ya abierta, el mapa la muestra.
  const antes: unknown = history.state, alPremio = vieneAlPremio(), aLaMarca = consulta.get("marca") === "1", aMedias = deps.demo ? null : laPruebaAMedias();
  if (!sala && enUnaParada(antes)) {
    if (!gastarLoDeArriba(antes)) history.replaceState(antes.aparte && esAparte(creador.formulario().paso) ? { parada: antes.parada, aparte: true } : { parada: antes.parada }, "");
    mostrar(false);
  } else {
    if (enUnaParada(antes) || alPremio || aLaMarca || !gastarLoDeArriba(antes)) history.replaceState(null, "");
    mostrar(true);
    if (alPremio) {
      abierta = false;
      entrar("premio");
    } else if (aLaMarca) entrar("marca");
    else if (aMedias && !sala) probar(aMedias);
  }

  return {
    pintar: () => {
      creador.pintar();
      mapa.pintar();
    },
    tuMarca: () => {
      aSortear = true;
      creador.tuMarca();
      aSortear = false;
    },
  };
};
