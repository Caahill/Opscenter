import { spawn } from 'node:child_process';

process.env.NEXT_DIST_DIR = '.next-dev';

const next = process.platform === 'win32' ? 'next.cmd' : 'next';
const child = spawn(next, ['dev', '-p', '3000'], {
  env: process.env,
  stdio: 'inherit',
  shell: process.platform === 'win32',
});

child.on('exit', (code, signal) => {
  if (signal) process.kill(process.pid, signal);
  else process.exit(code ?? 1);
});
