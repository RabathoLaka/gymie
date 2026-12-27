import { existsSync } from 'node:fs';
import { spawnSync } from 'node:child_process';

// Studio supplies this file outside Git. Its normal build must include the
// account gate, even when the deployment runner uses the default npm command.
const household = existsSync('firebase-applet-config.json') || process.env.VITE_HOUSEHOLD_SERVER === 'true';
const child = spawnSync(process.execPath, [process.env.npm_execpath, 'run', household ? 'build:private' : 'build:pages'], { stdio:'inherit' });
process.exitCode = child.status ?? 1;
