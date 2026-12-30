// Saves a copy of the database to backend/backups, and keeps the newest 14 copies.
//   npm run backup
// Needs PostgreSQL's own "pg_dump" program, which is installed together with PostgreSQL.
// Photos are files, not database rows: copy the uploads folder separately (see DEPLOY.md in this folder).
import fs from 'node:fs'
import path from 'node:path'
import zlib from 'node:zlib'
import { spawn, spawnSync } from 'node:child_process'
import { pipeline } from 'node:stream/promises'
import { fileURLToPath } from 'node:url'
import config from '../config.js'

const KEEP = 14
const folder = process.env.BACKUP_DIR || fileURLToPath(new URL('../../backups', import.meta.url))

// pg_dump is often installed but not on the PATH on Windows
const findPgDump = () => {
  if (process.env.PG_DUMP) return process.env.PG_DUMP
  if (spawnSync('pg_dump', ['--version']).status === 0) return 'pg_dump'
  const root = 'C:\\Program Files\\PostgreSQL'
  if (fs.existsSync(root)) {
    const versions = fs.readdirSync(root).sort((a, b) => Number(b) - Number(a))
    for (const version of versions) {
      const exe = path.join(root, version, 'bin', 'pg_dump.exe')
      if (fs.existsSync(exe)) return exe
    }
  }
  return null
}

const pgDump = findPgDump()
if (!pgDump) {
  console.error('Could not find pg_dump. Install the PostgreSQL command-line tools, or set PG_DUMP to the full path of pg_dump.')
  process.exit(1)
}

fs.mkdirSync(folder, { recursive: true })
// The name carries the date and time (UTC). The copy is written under a temporary name first,
// so a backup that fails can never damage or replace a good one.
const stamp = new Date().toISOString().replace(/[:T]/g, '-').slice(0, 19)
const file = path.join(folder, `nestnbest-${stamp}.sql.gz`)
const partial = `${file}.partial`

// The address holds the database password, so it goes in through the environment, never on the command line
const url = new URL(config.databaseUrl)
const child = spawn(pgDump, ['--no-owner', '--no-privileges', '--format=plain'], {
  env: {
    ...process.env,
    PGHOST: url.hostname, PGPORT: url.port || '5432', PGUSER: decodeURIComponent(url.username),
    PGPASSWORD: decodeURIComponent(url.password), PGDATABASE: url.pathname.slice(1),
    ...(config.databaseSsl ? { PGSSLMODE: 'require' } : {}),
  },
  stdio: ['ignore', 'pipe', 'pipe'],
})
let problem = ''
child.stderr.on('data', (chunk) => { problem += chunk })
const finished = new Promise((resolve) => child.on('close', resolve))

try {
  await pipeline(child.stdout, zlib.createGzip(), fs.createWriteStream(partial))
  const code = await finished
  if (code !== 0) throw new Error(problem.trim() || `pg_dump stopped with code ${code}`)
} catch (err) {
  fs.rmSync(partial, { force: true })
  console.error(`The backup failed: ${err.message}`)
  process.exit(1)
}

const size = fs.statSync(partial).size
if (size < 1000) {
  fs.rmSync(partial, { force: true })
  console.error('The backup came out empty, so it was not kept. Check DATABASE_URL.')
  process.exit(1)
}

fs.renameSync(partial, file)

// Keep the newest copies only
const old = fs.readdirSync(folder).filter((f) => /^nestnbest-.*\.sql\.gz$/.test(f)).sort().reverse().slice(KEEP)
old.forEach((f) => fs.rmSync(path.join(folder, f)))

console.log(`Backup saved: ${file} (${Math.round(size / 1024)} KB)`)
if (old.length) console.log(`Removed ${old.length} older backup(s); the newest ${KEEP} are kept.`)
console.log('Remember: photos are in the uploads folder and need their own copy.')
