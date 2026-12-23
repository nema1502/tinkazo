/** Lo que hereda cada clase de objeto cuando corre fuera de Cloudflare. En las pruebas y los ensayos va en lugar de `cloudflare:workers`. */
export class DurableObject {
  constructor(
    protected ctx: unknown,
    protected env: unknown,
  ) {}
}
