// Baseline: JSON imzaları (studio/test/baselines/<ad>.json). Normal koşuda yoksa test DÜŞER, sessizce yazmaz.
// Yazma yalnız `npm run test:e2e:update` (playwright --update-snapshots=all; testInfo.config.updateSnapshots 'all'/'changed').
import { execFileSync } from 'node:child_process';
import { join } from 'node:path';
import { e2e } from '../e2e.config.js';

export const platformId = () => `${process.platform}-${process.arch}`;

const git = (args) => execFileSync('git', args, { cwd: e2e.appRoot, encoding: 'utf8', shell: false });