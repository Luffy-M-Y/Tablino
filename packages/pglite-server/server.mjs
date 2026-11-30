// Base PostgreSQL jetable pour les tests d'intégration : PGlite en mémoire,
// migrations du dépôt appliquées, exposée sur 127.0.0.1 par pglite-socket.
// Lancée comme processus enfant par packages/db/tests-integration/_pglite.ts :
//   node server.mjs <dossier des migrations>
// Écrit une ligne JSON {"ready":true,"port":N} quand elle est prête, puis
// s'arrête quand son entrée standard se ferme (fin des tests) ou sur SIGTERM.
// Volontairement dans un paquet séparé : @tablino/db ne dépend pas de PGlite
// (sinon drizzle-orm change de variante de types pour tout le dépôt).
import { readFile } from "node:fs/promises";
import { createServer } from "node:net";
import { resolve } from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { PGLiteSocketServer } from "@electric-sql/pglite-socket";

const migrationsDir = process.argv[2];
if (typeof migrationsDir !== "string" || migrationsDir === "") {
  process.stderr.write("pglite_server_missing_migrations_dir\n");
  process.exit(2);
}

function freePort() {
  return new Promise((resolvePort, reject) => {
    const probe = createServer();
    probe.once("error", reject);
    probe.listen(0, "127.0.0.1", () => {
      const address = probe.address();
      const port = typeof address === "object" && address !== null ? address.port : 0;
      probe.close(() => resolvePort(port));
    });
  });
}

async function main() {
  const pglite = await PGlite.create();
  const journal = JSON.parse(await readFile(resolve(migrationsDir, "meta", "_journal.json"), "utf8"));
  const entries = [...journal.entries].sort((a, b) => a.idx - b.idx);
  for (const entry of entries) {
    const sqlText = await readFile(resolve(migrationsDir, `${entry.tag}.sql`), "utf8");
    for (const statement of sqlText.split("--> statement-breakpoint")) {
      if (statement.trim() !== "") await pglite.exec(statement);
    }
  }

  const port = await freePort();
  // 2 connexions : le pool de l'application (1) et un client ponctuel des tests.
  const server = new PGLiteSocketServer({ db: pglite, host: "127.0.0.1", port, maxConnections: 2 });
  await server.start();

  let stopping = false;
  async function stop() {
    if (stopping) return;
    stopping = true;
    await server.stop();
    await pglite.close();
    process.exit(0);
  }
  process.stdin.on("end", stop);
  process.stdin.on("close", stop);
  process.stdin.resume();
  process.on("SIGTERM", stop);
  process.on("SIGINT", stop);

  process.stdout.write(JSON.stringify({ ready: true, port, migrations: entries.length }) + "\n");
}

main().catch((error) => {
  const code = error && typeof error === "object" && "code" in error ? String(error.code).slice(0, 32) : "unknown";
  process.stderr.write(JSON.stringify({ code: "pglite_server_failed", errorCode: code, message: String(error?.message ?? "").slice(0, 200) }) + "\n");
  process.exit(1);
});
