import { env } from "./config/env.js";
import { buildServer } from "./server.js";
import { startCartReaper } from "./jobs/cart-reaper.js";
import { startCatalogImportWorker } from "./jobs/catalog-import.worker.js";

const start = async () => {
  const app = await buildServer();

  try {
    await app.listen({ port: env.PORT, host: env.HOST });
    console.log(`AuraZone V2 API running at http://${env.HOST}:${env.PORT}`);
    
    // Start background jobs
    startCartReaper();
    await startCatalogImportWorker();
  } catch (err) {
    app.log.error(err);
    process.exit(1);
  }
};

start();