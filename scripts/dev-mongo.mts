/**
 * Local development database: runs a real, disk-backed mongod on port 27027
 * (data in ./.mongo-local, git-ignored). Use MongoDB Atlas in production.
 *
 *   npm run db:local
 */
import fs from "node:fs";
import path from "node:path";
import { MongoMemoryServer } from "mongodb-memory-server";

const dbPath = path.resolve(process.cwd(), ".mongo-local");
fs.mkdirSync(dbPath, { recursive: true });

const server = await MongoMemoryServer.create({
  instance: {
    port: 27027,
    dbPath,
    storageEngine: "wiredTiger",
    args: ["--wiredTigerCacheSizeGB", "1"],
  },
});
console.log(`Local MongoDB running at ${server.getUri()} (data: ${dbPath})`);
console.log("Press Ctrl+C to stop.");

const stop = async () => {
  await server.stop({ doCleanup: false });
  process.exit(0);
};
process.on("SIGINT", stop);
process.on("SIGTERM", stop);
setInterval(() => {}, 1 << 30);
