import { createServer } from 'node:http';
import bcrypt from 'bcryptjs';
import { app } from './app.js';
import { attachHub } from './hub.js';
import { migrate, query } from './db.js';
import { load, bowl } from './match.js';

const { DATABASE_URL, JWT_SECRET, ADMIN_EMAIL, ADMIN_PASSWORD, PORT = 8080, TICK_MS = 2500 } = process.env;
if (!DATABASE_URL || !JWT_SECRET) throw new Error('Set DATABASE_URL and JWT_SECRET');

await migrate();
if (ADMIN_EMAIL && ADMIN_PASSWORD) {
  await query(`INSERT INTO users (email,name,password_hash,role) VALUES ($1,'Admin',$2,'admin') ON CONFLICT DO NOTHING`,
    [ADMIN_EMAIL.toLowerCase(), await bcrypt.hash(ADMIN_PASSWORD, 10)]);
}
await load();
const server = createServer(app);
attachHub(server);
server.listen(PORT, () => console.log(`Krikbuzz Live on :${PORT}`));

let busy = false;
setInterval(async () => {
  if (busy) return;
  busy = true;
  try { await bowl(); } catch (e) { console.error(e); } finally { busy = false; }
}, Number(TICK_MS));
