import { existsSync } from 'node:fs';
/** CLI-only environment loading. Runtime Next.js handles .env.local itself. Explicit process variables win. */
export function loadScriptEnv():void {
 for(const file of ['.env.local','.env'])if(existsSync(file))process.loadEnvFile(file);
}
