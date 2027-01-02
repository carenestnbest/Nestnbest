// The files an account leaves behind when it is deleted. The database removes the rows by itself
// (listings, projects, leads, messages); the files on the disk have to be removed by hand.
import fs from 'node:fs/promises'
import path from 'node:path'
import { query } from '../db/pool.js'
import { PRIVATE_ROOT, deleteBrochure, deletePropertyFolder, deleteUserLogo } from './storage.js'

// Call BEFORE the account is deleted: afterwards the rows that say which files were theirs are gone
export const filesOfAccount = async (userId) => {
  const [folders, projects, chats] = await Promise.all([
    // Photo folders of their listings and projects (and the ownership papers of the listings)
    query('SELECT id FROM properties WHERE owner_id = $1 UNION SELECT id FROM projects WHERE owner_id = $1', [userId]),
    query('SELECT id FROM projects WHERE owner_id = $1', [userId]),
    // Conversations they were part of, as buyer or as lister, that hold a photo
    query(
      `SELECT DISTINCT l.id FROM leads l JOIN lead_messages m ON m.lead_id = l.id
       WHERE (l.owner_id = $1 OR l.buyer_id = $1) AND m.photo IS NOT NULL`,
      [userId],
    ),
  ])
  return { userId, folders: folders.rows.map((r) => r.id), projects: projects.rows.map((r) => r.id), chats: chats.rows.map((r) => r.id) }
}

// Call AFTER the account is deleted. A file that cannot be removed never stops the deletion.
export const removeAccountFiles = async (files) => {
  const quiet = (work) => work.catch(() => {})
  await Promise.all([
    ...files.folders.map((id) => quiet(deletePropertyFolder(id))),
    ...files.projects.map((id) => quiet(deleteBrochure(id))),
    ...files.chats.map((id) => quiet(fs.rm(path.join(PRIVATE_ROOT, 'chats', id), { recursive: true, force: true }))),
    quiet(deleteUserLogo(files.userId)),
  ])
}
