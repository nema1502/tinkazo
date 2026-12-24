import "./mapa.css";
import type { Recorrido } from "../campana/crear/cara";
import { direccionDelPanel } from "../campana/direccion-del-panel";
import { salaDeCampanaActiva } from "../campana/en-curso";
import { conSusEstilos } from "../carga-con-salida";
import { avisarError } from "../errores/aviso";
import { sortearConMiMarca } from "./activa";
import { avanceDe, type Estacion } from "./camino";
import { DIRECCION_DE_SORTEAR, conIdiomaYTema } from "./direcciones";
import { crearMapa, tiraDelCamino } from "./mapa";
import { tc } from "./textos-camino";

/**
 * Cómo entra una empresa: por el mapa, y de ahí a cada parada, que es un paso del creador de siempre. El Atrás del teléfono vuelve al mapa y
 * no saca de la página. Quien ya abrió su campaña va derecho a ella. Una sola vez por pestaña: si de ahí vuelve, es que quiere otra cosa, y
 * encuentra el mapa con las dos salidas a la vista. Sin eso, una campaña que esa cuenta no puede abrir la llevaría y la traería sin fin.
 */
const CLAVE_DE_IDA = "tinkazo.empresa.ida";

/** El cambio de dirección vive aparte para que una prueba lo mire. */
export const viaje = { reemplazar: (a: string): void => location.replace(a), ir: (a: string): void => location.assign(a) };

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
              try {
                await abrirSuMarca(
                  () => {
                    alHacerCampana();
                    if (raiz.hidden) entrar("marca");
                  },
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
      despues: (e, { cuesta, enMano, abre, dia }) => {
        if (e === "marca") return tc("despuesMarca");
        if (e === "premio") return tc(enMano ? "despuesPremioMano" : "despuesPremio");
        if (e === "cuando") return tc("despuesCuando");
        return tc(dia ? "pagasElDia" : "pagas", { servicio: cuesta?.servicio ?? "", abre, dia });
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
  const enUnaParada = (x: unknown): x is { parada: Estacion } => typeof x === "object" && x !== null && "parada" in x;
  function volver(): void {
    // El paso del historial que abrió la parada se gasta al volver: así Atrás no la abre otra vez.
    if (enUnaParada(history.state)) return history.back();
    mostrar(true);
    mapa.enfocar();
  }
  window.addEventListener("popstate", (e) => {
    const adentro = enUnaParada(e.state);
    if (adentro === !raiz.hidden) return;
    mostrar(!adentro);
    if (!adentro) mapa.enfocar();
  });

  const mapa = crearMapa({
    // Con la campaña abierta el camino está hecho entero, diga lo que diga el formulario que quedó guardado.
    estado: () => (abierta ? { ...creador.camino(), ...avanceDe(() => false, true) } : creador.camino()),
    abierta: () => abierta,
    salio: () => sala?.fase === "sorteada",
    entrar,
    direccion: () => suCampana,
    probar: () => {
      const { nombre, logo } = creador.camino();
      void conSusEstilos(import("./prueba"))
        .then(({ abrirPrueba }) =>
          abrirPrueba({
            nombre,
            logo,
            achicar: async (archivo) => {
              const chico = await deps.achicar(archivo, { blanco: false });
              return chico && { tipo: chico.tipo, datos: chico.datos };
            },
            seguir: (suNombre, suLogo) => {
              creador.ponerMarca(suNombre, suLogo);
              entrar(creador.camino().sigue);
            },
            cerrar: (suNombre, suLogo) => {
              // Lo que escribió no se pierde: el mapa ya lo muestra. Era una prueba: lo que Tu marca ya tenía sigue como estaba.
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
    },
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
  history.replaceState(null, "");
  mostrar(true);
  if (consulta.get("marca") === "1") entrar("marca");

  return {
    pintar: () => {
      creador.pintar();
      mapa.pintar();
    },
    tuMarca: creador.tuMarca,
  };
};
