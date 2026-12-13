// Una sola pasada. No se convierte en éxito un error de entorno.
import { spawnSync } from 'node:child_process'
import { preview } from 'vite'

function run(command, env = {}) {
  console.log('>', command)
  const [bin, ...args] = command.split(' ')
  const result = spawnSync(bin, args, {
    stdio: 'inherit',
    env: { ...process.env, ...env },
  })
  if (result.error) throw result.error
  if (result.status !== 0) {
    throw new Error(command + ': ' + (result.signal ?? result.status))
  }
}

run('git diff --check origin/main')
run('pnpm typecheck')
for (const service of ['sala', 'cuenta', 'enlaces', 'musica', 'vigilante']) {
  run('pnpm exec tsc -p workers/' + service)
}
const markers = {
  VITE_VERCEL_GIT_COMMIT_MESSAGE: 'mensaje-de-prueba',
  VITE_VERCEL_GIT_COMMIT_AUTHOR_NAME: 'autor-de-prueba',
  VITE_VERCEL_GIT_COMMIT_AUTHOR_LOGIN: 'usuario-de-prueba',
}
run('pnpm build', markers)
run('pnpm check:peso-participar')
run('pnpm check:lore')
run('pnpm check:glosario')
run('pnpm check:escritura')
run('pnpm check:sin-prueba-de-llave')
run('node scripts/check-sin-entorno-del-sistema.mjs dist')
run('pnpm exec vite build --outDir dist-llave', {
  ...markers, VERCEL_ENV: '', GITHUB_ACTIONS: 'true', VITE_PRUEBA_LLAVE: '1',
})
run('node scripts/check-sin-prueba-de-llave.mjs dist-llave --presente')
run('node scripts/check-sin-entorno-del-sistema.mjs dist-llave')

const server = await preview({ preview: { host: '127.0.0.1', port: 4173, strictPort: true } })
try {
  // El servidor comparte el bucle de eventos: esta prueba no puede bloquearlo.
  const { execFile } = await import('node:child_process')
  const { promisify } = await import('node:util')
  const result = await promisify(execFile)(process.execPath, [
    'scripts/check-paginas.mjs', '--base', 'http://127.0.0.1:4173',
  ])
  process.stdout.write(result.stdout)
  process.stderr.write(result.stderr)
} finally {
  await server.close()
}
run('pnpm audit --prod --audit-level=high')
// preview() deja NODE_ENV en production y rompe la carga de módulos de Node en jsdom.
run('pnpm test', { NODE_ENV: 'test' })
run('npx --yes wrangler@4.168.0 --version')
run('node workers/sala/prueba-local/correr.mjs')
run('cargo fmt --all -- --check')
run('cargo clippy --workspace --all-targets')
run('cargo test --workspace')
run('cargo build --release --target wasm32v1-none -p tinkazo-raffle')
run('pnpm audit:todo --noche --json --progreso')
