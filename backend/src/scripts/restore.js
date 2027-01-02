// Brings a backup back into a NEW, separate database, and checks what arrived.
//   npm run restore                       newest backup  ->  a test database "<name>_restore_test"
//   npm run restore -- <backup file>      that backup    ->  the same test database
//   npm run restore -- <backup file> --into <new name>   ->  a new database with that name
//
// It never writes into the database the website is using. To go back to a backup for real:
// restore it into a new database with --into, then point DATABASE_URL at that database.
// Needs PostgreSQL's own "psql" program, which is installed together with PostgreSQL.
import fs from 'node:fs'
import path from 'node:path'
import zlib from 'node:zlib'
import pg from 'pg'
import { spawn, spawnSync } from 'node:child_process'
import { pipeline } from 'node:stream/promises'
import { fileURLToPath } from 'node:url'
import config from '../config.js'

const folder = process.env.BACKUP_DIR || fileURLToPath(new URL('../../backups', import.meta.url))
const stop = (message) => { console.error(message); process.exit(1) }

// psql is often installed but not on the PATH on Windows
const findPsql = () => {
  if (process.env.PSQL) return process.env.PSQL
  if (spawnSync('psql', ['--version']).status === 0) return 'psql'
  const root = 'C:\\Program Files\\PostgreSQL'
  if (fs.existsSync(root)) {
    for (const version of fs.readdirSync(root).sort((a, b) => Number(b) - Number(a))) {
      const exe = path.join(root, version, 'bin', 'psql.exe')
      if (fs.existsSync(exe)) return exe
    }
  }
  return null
}

/* ---------- What to restore, and where ---------- */
const args = process.argv.slice(2)
const intoAt = args.indexOf('--into')
const into = intoAt >= 0 ? args[intoAt + 1] : null
// The backup file: the first word that is neither an option nor the name given after --into
const named = args.find((a, i) => !a.startsWith('--') && (intoAt < 0 || i !== intoAt + 1))

let file = named ? path.resolve(named) : null
if (!file) {
  const newest = fs.existsSync(folder) ? fs.readdirSync(folder).filter((f) => /^nestnbest-.*\.sql\.gz$/.test(f)).sort().pop() : null
  if (!newest) stop(`There is no backup in ${folder}. Make one first: npm run backup`)
  file = path.join(folder, newest)
}
if (!fs.existsSync(file)) stop(`Cannot find the backup file: ${file}`)

const url = new URL(config.databaseUrl)
const current = url.pathname.slice(1)
const target = into || `${current}_restore_test`
if (intoAt >= 0 && !into) stop('Please give a name after --into, for example: --into nestnbest_2027_01_05')
if (!/^[a-z][a-z0-9_]{2,50}$/.test(target)) stop('The new database name may have small letters, digits and _ only, and must start with a letter.')
if (target === current) stop(`"${target}" is the database the website is using. Restore into a new name; nothing was changed.`)

const psql = findPsql()
if (!psql) stop('Could not find psql. Install the PostgreSQL command-line tools, or set PSQL to the full path of psql.')

const connect = (database) => new pg.Client({
  host: url.hostname, port: Number(url.port || 5432), user: decodeURIComponent(url.username), password: decodeURIComponent(url.password),
  database, ssl: config.databaseSsl ? { rejectUnauthorized: false } : undefined,
})
// A few numbers that show whether the copy is whole
const COUNTS = [['accounts', 'users'], ['listings', 'properties'], ['photos', 'property_images'], ['leads', 'leads'], ['database updates', 'schema_migrations']]
const countsOf = async (database) => {
  const client = connect(database)
  await client.connect()
  const out = {}
  try {
    for (const [label, table] of COUNTS) {
      out[label] = await client.query(`SELECT count(*)::int AS n FROM ${table}`).then((r) => r.rows[0].n).catch(() => null)
    }
  } finally {
    await client.end()
  }
  return out
}

/* ---------- Make the empty database ---------- */
const admin = connect(current)
await admin.connect().catch((err) => stop(`Could not reach the database: ${err.message}`))
try {
  const exists = (await admin.query('SELECT 1 FROM pg_database WHERE datname = $1', [target])).rows.length > 0
  if (exists && into) stop(`A database called "${target}" already exists. Choose another name; nothing was changed.`)
  // Only the test database this script made itself is ever removed
  if (exists) await admin.query(`DROP DATABASE "${target}"`)
  await admin.query(`CREATE DATABASE "${target}"`)
} catch (err) {
  await admin.end()
  stop(`Could not make the database "${target}": ${err.message}`)
}
await admin.end()

/* ---------- Load the backup into it ---------- */
console.log(`Restoring ${path.basename(file)} into the new database "${target}" ...`)
// The address holds the database password, so it goes in through the environment, never on the command line
const child = spawn(psql, ['--quiet', '--set', 'ON_ERROR_STOP=1', '--no-psqlrc'], {
  env: {
    ...process.env,
    PGHOST: url.hostname, PGPORT: url.port || '5432', PGUSER: decodeURIComponent(url.username),
    PGPASSWORD: decodeURIComponent(url.password), PGDATABASE: target,
    ...(config.databaseSsl ? { PGSSLMODE: 'require' } : {}),
  },
  stdio: ['pipe', 'ignore', 'pipe'],
})
let problem = ''
child.stderr.on('data', (chunk) => { problem += chunk })
const finished = new Promise((resolve) => child.on('close', resolve))
try {
  await pipeline(fs.createReadStream(file), zlib.createGunzip(), child.stdin)
  const code = await finished
  if (code !== 0) throw new Error(problem.trim().split('\n').slice(-3).join(' ') || `psql stopped with code ${code}`)
} catch (err) {
  stop(`The restore failed: ${err.message}\nThe website's own database was not touched. The half-filled database "${target}" can be removed.`)
}

/* ---------- Check what arrived ---------- */
const [restored, now] = [await countsOf(target), await countsOf(current)]
console.log('\nWhat is in the restored copy, beside what the website has now:\n')
console.log(`  ${''.padEnd(18)}${'in the backup'.padStart(14)}${'now'.padStart(10)}`)
for (const [label] of COUNTS) console.log(`  ${label.padEnd(18)}${String(restored[label] ?? 'missing').padStart(14)}${String(now[label] ?? 'missing').padStart(10)}`)

const whole = COUNTS.every(([label]) => restored[label] !== null) && restored.accounts > 0 && restored['database updates'] > 0
if (!whole) stop(`\nThe restored copy is NOT complete: a table is missing or empty. Do not rely on this backup file.`)
console.log(`\nThe backup can be restored: the copy is complete.`)
console.log('The two columns differ only by what was added or removed after the backup was made.')
console.log(into
  ? `\nTo use it, set DATABASE_URL in .env to end with /${target} and restart the website.\nPhotos are files: put the copy of the uploads and private folders back as well.`
  : `\nThis was only a test. The website still uses "${current}".\nThe test database "${target}" can stay; the next test replaces it.`)
