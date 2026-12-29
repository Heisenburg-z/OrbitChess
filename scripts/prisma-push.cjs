// Use a fresh database by default; never modify the inherited db.sql.
const { spawnSync } = require('node:child_process');
const cli = require.resolve('prisma/build/index.js');
const result = spawnSync(process.execPath, [
  cli, 'db', 'push', '--schema', 'apps/chessroulette-web/prisma/schema.prisma'
], {
  stdio: 'inherit',
  env: { ...process.env, DATABASE_URL: process.env.DATABASE_URL || 'file:./orbitchess-local.db' }
});
if (result.error) throw result.error;
process.exitCode = result.status ?? 1;
