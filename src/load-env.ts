import { existsSync } from 'node:fs';

// Local development only: load .env if it exists. Must be the first import in main.ts,
// because modules such as EventsModule read process.env when they are imported.
// Real environment variables win over the file, and containers have no .env
// (.dockerignore), so compose and CI behave exactly as before.
if (existsSync('.env')) {
  process.loadEnvFile('.env');
}
