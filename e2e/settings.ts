import path from "node:path";

/**
 * Settings for the isolated end-to-end stack. The ports differ from the normal
 * dev servers (3000 and 8080), so a test run never reuses them or their database.
 *
 * Database host and credentials come from `backend/.env` locally, or from the
 * environment in CI. Only the database name is forced here.
 */
export const WEB_URL = "http://localhost:3100";
const API_PORT = "8181";
const API_BASE_PATH = "/KUBO_Resort/Management-System/v0.0.1";
export const API_URL = `http://localhost:${API_PORT}${API_BASE_PATH}`;

export const BACKEND_DIR = path.resolve(__dirname, "../backend");
export const FRONTEND_DIR = path.resolve(__dirname, "../frontend");

/** Overrides `backend/.env`, because dotenv never replaces a variable that is already set. */
export const backendEnv: Record<string, string> = {
  DB_NAME: process.env.E2E_DB_NAME ?? "kubo_beach_resort_system_e2e_test",
  PORT: API_PORT,
  NODE_ENV: "test",
  FR_ORIGIN: WEB_URL,
  API_BASE_PATH,
  JWT_SECRET: "e2e-only-secret-not-used-anywhere-else",
  JWT_EXPIRES_IN: "1h",
};

/** Demo accounts created by `npm run db:seed` in `backend/`. */
export const ACCOUNTS = {
  admin: { username: "admin", password: "Admin@123" },
  staff: { username: "staff", password: "Staff@123" },
} as const;

/** Saved sessions written by `specs/auth.setup.ts`. */
export const SESSIONS = {
  admin: path.resolve(__dirname, ".auth/admin.json"),
  staff: path.resolve(__dirname, ".auth/staff.json"),
} as const;
