import { app, DEFAULT_REGION } from './app.js';
import { getDbInfo, initDb, pruneExpiredCache } from './db.js';
import { getApiStatus, warmHomeFeedCache } from './movieService.js';

const PORT = Number.parseInt(process.env.PORT || '3001', 10);

async function start() {
  await initDb();
  await pruneExpiredCache();

  app.listen(PORT, () => {
    void getApiStatus(DEFAULT_REGION).then((status) => {
      const dbInfo = getDbInfo();
      console.log(`\n🎬 WatchIQ API Server running at http://localhost:${PORT}`);
      console.log(`   Database : ${dbInfo.label}`);
      console.log(`   Region   : ${DEFAULT_REGION} (India priority default)`);
      console.log(`   Live Mode: ${status.mode.toUpperCase()} — ${status.message}\n`);
    });
    warmHomeFeedCache(DEFAULT_REGION);
  });
}

start().catch((err) => {
  console.error('Failed to start WatchIQ server:', err);
  process.exit(1);
});
