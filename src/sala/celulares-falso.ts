/**
 * La sala de verdad en memoria y los celulares de verdad, en la misma prueba: cada celular es la página que abre quien se anota a una campaña
 * de personas (`celular.ts` con `conectar-persona.ts`), con su propio almacenamiento, y habla con la sala por sus rutas. No viaja en el sitio.
 *
 * Quien la usa corre en jsdom e imita `cloudflare:workers`, lo que la sala lee del contrato y la verificación del token de Google: acá el
 * token dice de quién es en su `sub`. Los turnos del reloj de la página los da la prueba (`turno`).
 */
import { readFileSync } from "node:fs";
import { vi } from "vitest";
import { listHash } from "../protocol/canonical";
import { huellaDeLlave, listaDeLaSala } from "../../workers/sala/src/campana";
import type { Ejecutar, ValorSql } from "../../workers/sala/src/registro";
import { getLang, texto, usarTextos } from "../idioma";
import { montarCelular, type DepsDelCelular } from "../campana/celular";
import { depsDePersona } from "../campana/conectar-persona";
import * as despues from "../campana/despues";
import { campanaDeEjemplo } from "../campana/ejemplo";
import { TEXTOS_CAMPANA } from "../campana/textos";
import { llaveDelCelular } from "../equipos/celular";
import { todoQuieto } from "../prueba-todo-quieto";
import { estadoPublico } from "./campana";
import { comprobanteDePrueba } from "./comprobante-de-prueba";
import { campanaDePrueba, firmarParaLaPrueba, montarMundo, sesionDePrueba, type SalaDeCampana } from "./mundo-sala";

usarTextos(TEXTOS_CAMPANA);

const SERVICIO = "http://127.0.0.1:8792";
const CLIENTE = "cliente-de-prueba.apps.example.org";
const RONDA = 40_000_000;
const SORTEO = "123456789";
const cuerpoDeLaPagina = /<main[\s\S]*<\/main>/.exec(readFileSync("participar.html", "utf8"))?.[0] ?? "";

function almacenNuevo(): Storage {
  const datos = new Map<string, string>();
  return {
    get length() {
      return datos.size;
    },
    clear: () => datos.clear(),
    getItem: (clave) => datos.get(clave) ?? null,
    key: (n) => [...datos.keys()][n] ?? null,
    removeItem: (clave) => void datos.delete(clave),
    setItem: (clave, valor) => void datos.set(clave, valor),
  };
}

/** Una pestaña de la página en un celular. */
export interface Pestana {
  /** El título que se lee. */
  titulo(): string;
  /** Todo lo que se lee. */
  seLee(): string;
  /** Si lo que ofrece es entrar con Google para anotarse. */
  ofreceAnotarse(): boolean;
  /** El próximo turno del reloj de la página, `ms` después. */
  turno(ms?: number): Promise<void>;
  /** Vuelve a mirar la pestaña. */
  mirar(): Promise<void>;
  esconder(): void;
  /** Entra con Google y toca Acepto y me anoto. */
  anotarse(usuario: string): Promise<void>;
  /** Lo que se lee en la barra que ofrece volver a entrar y debajo de ella, o nada. */
  barra(): string;
  /** Entra con Google en esa barra. */
  entrarConGoogle(usuario: string): Promise<void>;
  /** Toca el botón que dice eso. */
  tocar(texto: string): Promise<void>;
  /** Cierra la pestaña: nada más sale de ella. */
  cerrar(): void;
  /** Todos los títulos que se llegaron a leer, en orden. */
  leidos: string[];
}

export interface Celular {
  almacen: Storage;
  llave(): string;
  /**
   * Abre el enlace. `vieja`: la página publicada antes de este cambio, que no entiende `volvio` ni pregunta por lo propio antes de ofrecer.
   * `pase`: el del QR que escaneó. `adelanto`: cuánto adelanta el reloj de ese celular.
   */
  abrir(o?: { vieja?: boolean; pase?: string; adelanto?: number }): Promise<Pestana>;
}

/** `lectura` es lo que la sala lee del contrato: quien la usa imita con ella `workers/sala/src/cadena.ts`. */
export async function montarCelulares(
  lectura: { valor: unknown },
  cambios: Record<string, unknown> = {},
  variables: Record<string, string> = {},
  delSitio: Record<string, unknown> = {},
) {
  const ahora = Date.now();
  const mundo = await montarMundo({ DIFERIDA: "1", GOOGLE_CLIENT_ID: CLIENTE, ...variables });
  const firmada = firmarParaLaPrueba(mundo.llavePrivada, campanaDePrueba(ahora, { identidad: "persona", premios: ["50000000"], ...cambios }));
  const creada = await mundo.pedir("/v1/campana", { cuerpo: { ...firmada, ...delSitio } });
  if (creada.status !== 201) throw new Error(`la campaña de prueba no se creó: ${creada.status}`);
  const sala = (await creada.json()) as SalaDeCampana;
  const cabeceras = { Authorization: `Bearer ${sala.token}` };
  const pedir = (resto: string, cuerpo?: unknown, metodo?: string): Promise<Response> =>
    mundo.pedir(`/v1/sala/${sala.id}/campana${resto}`, { ...(metodo ? { metodo } : {}), ...(cuerpo === undefined ? {} : { cuerpo }), cabeceras });
  const poner = async (fase: string, mas: Record<string, unknown> = {}): Promise<number> => (await pedir("/fase", { fase, ...mas }, "PUT")).status;
  await poner("abierta");
  const sql = ((consulta: string, ...p: ValorSql[]) => mundo.ejecutar(`sala:${sala.id}`, consulta, ...p)) as unknown as Ejecutar;

  /** La fila de quien se anotó con esa llave. */
  const filaDe = async (celular: Celular): Promise<{ n: number; cuenta: string } | undefined> =>
    sql<{ n: number; cuenta: string }>("SELECT n, cuenta FROM equipos WHERE llave = ?", await huellaDeLlave(celular.llave()))[0];
  /** Quien organiza saca a la que se anotó con ese celular y devuelve su línea. */
  const quitar = async (celular: Celular): Promise<string> => {
    const fila = await filaDe(celular);
    if (!fila) throw new Error("ese celular no figura en la lista");
    const r = await pedir("/quitar", { n: fila.n, motivo: "evento" });
    if (r.status !== 204) throw new Error(`no se quitó: ${r.status}`);
    return fila.cuenta;
  };
  /** El pase que muestra ahora la pantalla del stand. */
  const paseDeAhora = async (): Promise<string> => ((await (await pedir("/pase")).json()) as { p: string }).p;
  const dejarVolver = async (linea: string): Promise<number> => (await pedir("/volver", { cuenta: linea })).status;
  const enLaLista = (): number => Number(sql<{ c: number }>("SELECT COUNT(*) AS c FROM equipos")[0]?.c);

  /** Cierra, sella y sortea: gana la fila de esa línea. */
  async function sortear(ganadora: string): Promise<void> {
    if (sql<{ v: string }>("SELECT v FROM sala WHERE k = 'fase'")[0]?.v === "abierta") await poner("cerrada");
    const lista = listaDeLaSala(sql);
    const sello = { listHash: Buffer.from(listHash(lista)).toString("hex"), count: lista.length, numWinners: 1, sorteado: false, organizador: null, ronda: RONDA };
    lectura.valor = { sello, ganadores: null };
    if ((await poner("sellada", { sorteo: SORTEO })) !== 204) throw new Error("la lista no se selló");
    lectura.valor = { sello: { ...sello, sorteado: true }, ganadores: [lista.indexOf(ganadora)] };
    const r = await pedir("/resultado", { sorteo: SORTEO, comprobante: comprobanteDePrueba(SORTEO) }, "PUT");
    if (r.status !== 204) throw new Error(`el resultado no se guardó: ${r.status}`);
    await mundo.esperarSegundoPlano();
  }

  /** Con `sinRed`, los celulares no llegan a la sala. Quien organiza sí. */
  const corte = { sinRed: false };
  function celular(): Celular {
    const almacen = almacenNuevo();
    return {
      almacen,
      llave: () => llaveDelCelular(sala.id, almacen),
      abrir: async ({ vieja = false, pase = null, adelanto = 0 }: { vieja?: boolean; pase?: string | null; adelanto?: number } = {}) => {
        const raiz = document.createElement("div");
        raiz.innerHTML = cuerpoDeLaPagina;
        document.body.append(raiz);
        const pagina = raiz.querySelector<HTMLElement>(".cmp") as HTMLElement;
        let enCurso = 0;
        const red: typeof fetch = async (url, init) => {
          const u = new URL(String(url));
          const cuerpo = typeof init?.body === "string" ? init.body : undefined;
          enCurso++;
          try {
            if (corte.sinRed) throw new TypeError("sin red");
            const deLaVieja = vieja && u.pathname.endsWith("/yo");
            const r = await mundo.pedir(`${u.pathname}${deLaVieja ? "" : u.search}`, {
              metodo: init?.method ?? "GET",
              ...(cuerpo === undefined ? {} : { cuerpo: JSON.parse(cuerpo) as unknown }),
              cabeceras: { "CF-Connecting-IP": "190.129.10.20" },
            });
            if (!deLaVieja) return r;
            const { volvio: _v, tarde: _t, mira: _m, queda: _q, ...deAntes } = (await r.json()) as Record<string, unknown>;
            return new Response(JSON.stringify(deAntes), { status: r.status });
          } finally {
            enCurso--;
          }
        };
        const turnos = new Map<number, () => void>();
        const vueltas: (() => void)[] = [];
        let visible = true;
        let entrar: (credencial: string) => void = () => undefined;
        const leidos: string[] = [];
        const dep = { fetch: red, azar: () => 0.5, ahora: () => Date.now() + adelanto };
        const campana = { ...campanaDeEjemplo(ahora), identidad: "persona" as const, cierraMs: ahora + 3_600_000, sorteoMs: ahora + 7_200_000 };
        const deps: DepsDelCelular = depsDePersona({
          base: {
            tx: texto,
            idioma: getLang,
            enApp: false,
            ahora: dep.ahora,
            cada: (f, ms) => {
              turnos.set(ms, f);
              return () => void (turnos.get(ms) === f && turnos.delete(ms));
            },
            visible: () => visible,
            alVolver: (f) => {
              vueltas.push(f);
              return () => undefined;
            },
            vibrar: () => undefined,
            movimientoReducido: () => true,
          },
          campana,
          servicio: SERVICIO,
          sala: sala.id,
          clave: "C".repeat(22),
          pase,
          google: {
            montar: (contenedor, alEntrar) => {
              const boton = document.createElement("button");
              boton.className = "google-de-prueba";
              contenedor.append(boton);
              entrar = alEntrar;
              return () => boton.remove();
            },
          },
          memoria: almacen,
          red: "testnet",
          enLinea: () => true,
          enlace: () => "https://tinkazo.example.org/participar.html",
          dep,
          // Quien prueba abre la página de nuevo.
          recargar: () => undefined,
        });
        const vista = montarCelular(pagina, {
          ...deps,
          bajarDespues: () => despues,
          ...(vieja ? { publico: () => estadoPublico(SERVICIO, sala.id, pase, dep) } : {}),
        });
        const titulo = (): string =>
          [...pagina.querySelectorAll<HTMLElement>("section:not([hidden]) :is(h1, .cmp-grande)")].map((h) => h.textContent ?? "").join(" | ");
        const quieto = async (): Promise<void> => {
          do await todoQuieto();
          while (enCurso > 0);
          if (leidos[leidos.length - 1] !== titulo()) leidos.push(titulo());
        };
        await quieto();
        return {
          titulo,
          leidos,
          seLee: () => [...pagina.querySelectorAll<HTMLElement>("section:not([hidden])")].map((s) => s.textContent ?? "").join(" "),
          ofreceAnotarse: () => pagina.querySelector("section:not([hidden]) .google-de-prueba") !== null,
          turno: async (ms = 60_000) => {
            vi.setSystemTime(Date.now() + ms);
            for (const f of [...turnos.values()]) f();
            await quieto();
          },
          mirar: async () => {
            visible = true;
            for (const f of vueltas) f();
            await quieto();
          },
          esconder: () => {
            visible = false;
          },
          anotarse: async (usuario) => {
            entrar(sesionDePrueba(usuario));
            await quieto();
            pagina.querySelector<HTMLButtonElement>("#cmp-hola .cmp-accion .primary")?.click();
            await quieto();
          },
          barra: () => [...pagina.querySelectorAll(".cmp-volver")].map((s) => s.textContent ?? "").join(" "),
          entrarConGoogle: async (usuario) => {
            entrar(sesionDePrueba(usuario));
            await quieto();
          },
          tocar: async (texto) => {
            const boton = [...pagina.querySelectorAll<HTMLButtonElement>("section:not([hidden]) button")].find((b) => b.textContent === texto);
            if (!boton) throw new Error(`no hay un botón que diga ${texto}`);
            boton.click();
            await quieto();
          },
          cerrar: () => {
            vista.desmontar();
            raiz.remove();
          },
        };
      },
    };
  }

  return Object.assign(corte, { mundo, sala, sql, celular, poner, pedir, quitar, dejarVolver, paseDeAhora, filaDe, enLaLista, sortear });
}
