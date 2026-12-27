import os from 'node:os';
import path from 'node:path';

export const DEFAULT_SITE_PORT = 8791;
export const DEFAULT_SITE_HOST = '127.0.0.1';
export const HOST_LOOPBACK = '127.0.0.1';
export const HOST_ANY = '0.0.0.0';

export function defaultDataDir() {
  const home = process.env.DSH_HOME || path.join(os.homedir(), '.dsh');
  return path.join(home, 'pan-shelf');
}

export function defaultConfig() {
  const dataDir = defaultDataDir();
  return {
    cookiePath: process.env.PAN_SHELF_COOKIE || path.join(dataDir, 'quark-cookie.txt'),
    dataDir,
    sitePort: DEFAULT_SITE_PORT,
    siteHost: DEFAULT_SITE_HOST,
    autoStart: true,
  };
}

export function formatBytes(bytes) {
  const value = Number(bytes) || 0;
  if (value < 1024) return `${value} B`;
  const units = ['KB', 'MB', 'GB', 'TB', 'PB'];
  let n = value;
  let unit = -1;
  while (n >= 1024 && unit < units.length - 1) {
    n /= 1024;
    unit += 1;
  }
  return `${n >= 100 ? n.toFixed(0) : n >= 10 ? n.toFixed(1) : n.toFixed(2)} ${units[unit]}`;
}
