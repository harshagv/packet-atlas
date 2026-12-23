// @ts-check
// Runs ShellCheck on every shell script in the repository.
import { spawnSync } from 'node:child_process';

const list = spawnSync('git', ['ls-files', '--cached', '--others', '--exclude-standard', '*.sh'], { encoding: 'utf8' });
const files = list.stdout.split('\n').filter(Boolean);
if (files.length === 0) {
  console.log('No shell scripts to check yet.');
  process.exit(0);
}
const run = spawnSync('shellcheck', files, { stdio: 'inherit' });
if (run.error) console.error('ShellCheck is not installed: https://www.shellcheck.net');
else if (run.status === 0) console.log(`${files.length} shell scripts are clean.`);
process.exit(run.status ?? 1);
