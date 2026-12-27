import pg from 'pg';

export const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL, max: 10 });
export const query = (text, params) => pool.query(text, params).then(r => r.rows);

export async function migrate() {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS users (id serial PRIMARY KEY, email text UNIQUE NOT NULL, name text NOT NULL,
      password_hash text NOT NULL, role text NOT NULL DEFAULT 'fan' CHECK (role IN ('fan','admin')));
    CREATE TABLE IF NOT EXISTS balls (match_id text, seq int, game int NOT NULL, data jsonb NOT NULL, PRIMARY KEY (match_id, seq));
    CREATE INDEX IF NOT EXISTS balls_game ON balls (match_id, game);
    CREATE TABLE IF NOT EXISTS predictions (user_id int REFERENCES users, match_id text, game int, innings int, over int,
      bucket text NOT NULL, points int, UNIQUE (user_id, match_id, game, innings, over));
    CREATE TABLE IF NOT EXISTS chat (id serial PRIMARY KEY, match_id text, user_id int REFERENCES users,
      text text NOT NULL, created_at timestamptz DEFAULT now());
  `);
}
