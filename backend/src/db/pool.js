import pg from 'pg'
import config from '../config.js'

const pool = new pg.Pool({
  connectionString: config.databaseUrl,
  ssl: config.databaseSsl ? { rejectUnauthorized: false } : undefined,
  max: 10,
})

pool.on('error', (err) => {
  console.error('Unexpected database error:', err.message)
})

// query('select * from users where id = $1', [id]) -> result
export const query = (text, params) => pool.query(text, params)

// Run several queries in one transaction: await withTransaction(async (client) => { ... })
export const withTransaction = async (fn) => {
  const client = await pool.connect()
  try {
    await client.query('BEGIN')
    const result = await fn(client)
    await client.query('COMMIT')
    return result
  } catch (err) {
    await client.query('ROLLBACK')
    throw err
  } finally {
    client.release()
  }
}

export default pool
