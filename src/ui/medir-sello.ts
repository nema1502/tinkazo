/** Un reloj por toque. No recibe lista, cuenta ni datos del sello. */
export function medirSello(permiso: boolean, ahora = () => performance.now()) {
  const inicio = ahora();
  let alDesbloquear: number | undefined;
  return {
    desbloqueado() { alDesbloquear = ahora(); },
    fin(consulta: boolean, duda: boolean, confirmado: boolean) {
      const desde = consulta ? inicio : alDesbloquear;
      return {
        camino: consulta ? "consulta" : permiso ? "permiso" : "huella",
        ...(!consulta && !permiso && alDesbloquear !== undefined ? { desbloqueo: alDesbloquear - inicio > 20_000 ? "mas-de-20s" : "hasta-20s" } : {}),
        ...(desde !== undefined ? { desenlaceMs: Math.round(ahora() - desde) } : {}),
        confirmado, duda,
      };
    },
  };
}
