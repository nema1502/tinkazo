import { almacenDeMentira, eventoDePrueba } from "./ayuda-de-pruebas";
import { Cuaderno } from "./cuaderno";
import { leerCuadro, numeroDelEvento, salioElNumero, ultimaTanda, type EventoV3 } from "./estado";
import { Fila } from "./fila";
import type { Firmante } from "./firmantes";
import { guardarYa, releerEvento } from "./guardado";
import { cerrarEvento, grabarTanda, seguirPedido, sellarTanda, type FinDeLaGrabacion, type FinDelCierre, type FinDelSello, type Medios } from "./mandar";
import { firmaDe } from "./numeros-de-mentira";
import { planDeLaTanda, type PedidoDeTanda, type PlanDeLaTanda } from "./plan";
import { faltaPara, type RedDeMentira } from "./red-de-mentira";
import { huellaDeLosQueLlegan } from "./sal-del-evento";

export type Pide = Omit<PedidoDeTanda, "huellaDeLosQueLlegan">;

/** Un aparato de quien organiza, para las pruebas del envío: su evento, lo que tiene guardado y su cuenta. No viaja en el sitio. */
export class Aparato {
  cuaderno: Cuaderno;
  /** Cuántas veces se recargó. */
  recargas = 0;
  private pagina: number;
  private fila = new Fila(null);
  private conexion;

  constructor(
    readonly red: RedDeMentira,
    readonly nombre: string,
    readonly quien: Firmante,
    evento: EventoV3,
    readonly almacen = almacenDeMentira(),
  ) {
    this.pagina = red.paginaNueva(nombre);
    this.conexion = red.red(nombre, this.pagina);
    this.cuaderno = this.abrirCuaderno(evento);
  }

  private abrirCuaderno(e: EventoV3): Cuaderno {
    const { pagina } = this;
    // Una página cerrada no guarda más nada, aunque acá su código siga vivo.
    return new Cuaderno(e, (x) => (pagina === this.pagina ? Promise.resolve(guardarYa(x, this.almacen)) : new Promise(() => undefined)));
  }

  get e(): EventoV3 {
    return this.cuaderno.evento;
  }
  get medios(): Medios {
    return { red: this.conexion, quien: this.quien, fila: this.fila, reloj: this.red.reloj };
  }
  /** El evento como está en la red. */
  get enLaRed() {
    return this.red.evento(numeroDelEvento(this.e));
  }

  escribir(nombres: readonly string[]): Promise<unknown> {
    return this.cuaderno.cambiar((e) => leerCuadro(e, nombres.join("\n")).evento);
  }
  planear(pide: Pide): PlanDeLaTanda {
    const r = planDeLaTanda(this.e, { ...pide, huellaDeLosQueLlegan: huellaDeLosQueLlegan(this.e) });
    if (!r.ok) throw new Error(`el plan no sale: ${r.freno}`);
    return r.plan;
  }
  sellar(pide: Pide): Promise<FinDelSello> {
    return sellarTanda(this.cuaderno, this.planear(pide), this.medios);
  }
  grabar(): Promise<FinDeLaGrabacion> {
    return grabarTanda(this.cuaderno, this.e.tandas.length, this.medios, { conToque: true });
  }
  cerrar(): Promise<FinDelCierre> {
    return cerrarEvento(this.cuaderno, this.medios);
  }
  seguir(): ReturnType<typeof seguirPedido> {
    return seguirPedido(this.cuaderno, this.medios);
  }

  /** Espera a que nazca el número de la última tanda y anota quiénes salieron. */
  async sale(): Promise<void> {
    const t = ultimaTanda(this.e);
    if (!t) return;
    const ronda = BigInt(t.ronda);
    await this.red.reloj.dormir(faltaPara(this.red, ronda));
    const f = firmaDe(ronda);
    await this.cuaderno.cambiar((e) => salioElNumero(e, t.tanda, f.semilla, f.comprimida));
  }

  /** Se cierra la página de golpe. */
  apagar(): void {
    this.red.matar(this.nombre, this.pagina);
    this.pagina = -1;
  }

  /** Se cierra la página de golpe y se abre de nuevo, con lo que haya guardado. */
  recargar(): void {
    const guardado = releerEvento(this.e, this.almacen);
    if (guardado === null) throw new Error("no quedó nada guardado");
    this.apagar();
    this.recargas++;
    this.pagina = this.red.paginaNueva(this.nombre);
    this.conexion = this.red.red(this.nombre, this.pagina);
    this.fila = new Fila(null);
    this.cuaderno = this.abrirCuaderno(guardado);
  }

  /** Lo que sabe este aparato, en otro que está anotado en el evento. */
  otro(nombre: string, quien: Firmante): Aparato {
    const e = JSON.parse(JSON.stringify(this.e)) as EventoV3;
    return new Aparato(this.red, nombre, quien, { ...e, revision: 0 });
  }
}

/** Un evento sin abrir de esa cuenta, con sus premios. */
export const eventoDe = (quien: Firmante, premios: readonly string[], aparatos: readonly Firmante[] = [], clave?: string): EventoV3 => ({
  ...eventoDePrueba(premios, false, clave),
  cuenta: quien.cuenta,
  aparatos: aparatos.map((x) => x.cuenta),
});
