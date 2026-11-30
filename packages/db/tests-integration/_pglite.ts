// Base PostgreSQL jetable pour les tests d'intégration. Le serveur PGlite tourne
// dans un processus enfant (paquet @tablino/pglite-server), avec toutes les
// migrations du dépôt. Le code applicatif s'y connecte par DATABASE_URL, comme en
// vrai. Aucune base réelle n'est touchée : tout disparaît à l'arrêt.
//
// Limites :
// - PGlite n'a qu'une session : pool limité à 1 connexion, la concurrence réelle
//   (verrous entre deux connexions) n'est pas testée ici.
// - Une erreur SQL coupe la connexion qui l'a reçue. Les tests qui attendent une
//   erreur de contrainte passent donc par `expectSqlError` (client ponctuel).
import { spawn, type ChildProcessWithoutNullStreams } from "node:child_process";
import { resolve } from "node:path";
import { Client } from "pg";

const SERVER = resolve(__dirname, "..", "..", "pglite-server", "server.mjs");
const MIGRATIONS_DIR = resolve(__dirname, "..", "migrations");
const START_TIMEOUT_MS = 60_000;

export type IntegrationDatabase = {
  url: string;
  /** Exécute une requête qui DOIT échouer ; renvoie le message d'erreur PostgreSQL. */
  expectSqlError: (text: string, values?: unknown[]) => Promise<string>;
  /** Requête SQL brute sur un client ponctuel (lecture de contrôle). */
  query: <T>(text: string, values?: unknown[]) => Promise<T[]>;
  stop: () => Promise<void>;
};

function waitForReady(child: ChildProcessWithoutNullStreams): Promise<number> {
  return new Promise((resolvePort, reject) => {
    let buffer = "";
    let errors = "";
    const timer = setTimeout(() => reject(new Error("pglite_server_start_timeout")), START_TIMEOUT_MS);
    child.stdout.on("data", (chunk: Buffer) => {
      buffer += chunk.toString("utf8");
      const line = buffer.split("\n").find((item) => item.includes("\"ready\""));
      if (line) {
        clearTimeout(timer);
        resolvePort((JSON.parse(line) as { port: number }).port);
      }
    });
    child.stderr.on("data", (chunk: Buffer) => { errors += chunk.toString("utf8"); });
    child.once("exit", (code) => {
      clearTimeout(timer);
      reject(new Error(`pglite_server_exit_${code}: ${errors.slice(0, 300)}`));
    });
  });
}

async function withClient<T>(url: string, run: (client: Client) => Promise<T>): Promise<T> {
  const client = new Client({ connectionString: url });
  await client.connect();
  try {
    return await run(client);
  } finally {
    await client.end().catch(() => {});
  }
}

/** Démarre la base jetable et pose DATABASE_URL. À appeler AVANT d'importer ../src. */
export async function startIntegrationDatabase(): Promise<IntegrationDatabase> {
  if (process.env.DATABASE_URL !== undefined) {
    throw new Error("DATABASE_URL déjà défini : refus (aucune base réelle dans ces tests).");
  }
  const child = spawn(process.execPath, [SERVER, MIGRATIONS_DIR], { stdio: "pipe" });
  const port = await waitForReady(child);
  const url = `postgres://postgres@127.0.0.1:${port}/postgres`;

  process.env.DATABASE_URL = url;
  process.env.DATABASE_POOL_MAX = "1";
  process.env.NEXTAUTH_SECRET ??= "integration-secret-at-least-32-characters";

  return {
    url,
    async expectSqlError(text, values = []) {
      try {
        await withClient(url, (client) => client.query(text, values));
      } catch (error) {
        return error instanceof Error ? error.message : String(error);
      }
      throw new Error("La requête devait échouer.");
    },
    async query<T>(text: string, values: unknown[] = []) {
      return withClient(url, async (client) => (await client.query(text, values)).rows as T[]);
    },
    async stop() {
      const client = await import("../src/client");
      await client.pool.end();
      child.stdin.end();
      await new Promise<void>((done) => {
        if (child.exitCode !== null) return done();
        const timer = setTimeout(() => { child.kill(); done(); }, 5_000);
        child.once("exit", () => { clearTimeout(timer); done(); });
      });
    },
  };
}
