const { buildSync } = require('esbuild');
const { mkdtempSync, realpathSync, rmSync } = require('node:fs');
const { tmpdir } = require('node:os');
const { basename, dirname, join } = require('node:path');
const { spawnSync } = require('node:child_process');

const carpeta = mkdtempSync(join(tmpdir(), 'hotel-visita-pruebas-'));
try {
  const salida = join(carpeta, 'visita.test.cjs');
  buildSync({
    entryPoints: [join(__dirname, 'visita.spec.ts')],
    outfile: salida,
    bundle: true,
    platform: 'node',
    target: 'node22',
    format: 'cjs',
    logLevel: 'warning',
    tsconfigRaw: { compilerOptions: { experimentalDecorators: true } }
  });
  const resultado = spawnSync(process.execPath, ['--test', salida], {
    stdio: 'inherit'
  });
  process.exitCode = resultado.status ?? 1;
} finally {
  const destino = realpathSync(carpeta);
  if (
    dirname(destino) !== realpathSync(tmpdir()) ||
    !basename(destino).startsWith('hotel-visita-pruebas-')
  ) {
    throw new Error('La carpeta temporal no es la esperada.');
  }
  rmSync(destino, { recursive: true, force: true });
}
