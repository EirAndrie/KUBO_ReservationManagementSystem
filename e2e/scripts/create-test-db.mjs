/**
 * Drops and recreates the end-to-end database so every run starts empty.
 *
 * Because it drops a database, it refuses anything but a name ending in
 * `_e2e_test` on this machine. Run from `backend/` so `.env` supplies the
 * connection settings.
 */
import "dotenv/config";
import pg from "pg";

const { DB_HOST, DB_PORT, DB_USERNAME, DB_PASSWORD, DB_NAME } = process.env;

if (!/^[a-z0-9_]+_e2e_test$/.test(DB_NAME ?? "")) {
  throw new Error(`Refusing to reset "${DB_NAME}": the name must end in _e2e_test.`);
}
if (!["localhost", "127.0.0.1", "::1"].includes(DB_HOST ?? "")) {
  throw new Error("Refusing to reset a database that is not on this machine. Set DB_HOST=localhost.");
}

const client = new pg.Client({
  host: DB_HOST,
  port: Number(DB_PORT),
  user: DB_USERNAME,
  password: DB_PASSWORD,
  database: "postgres",
});

await client.connect();
try {
  await client.query(`DROP DATABASE IF EXISTS "${DB_NAME}" WITH (FORCE)`);
  await client.query(`CREATE DATABASE "${DB_NAME}"`);
  console.log(`[e2e] Created an empty ${DB_NAME}.`);
} finally {
  await client.end();
}
