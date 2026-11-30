import { realpathSync } from "node:fs";
import { resolve } from "node:path";

/**
 * True when the file was started with `node <file>`, and false when another file imports it
 * (for example a test). Pass import.meta.filename.
 */
export function isMain(moduleFilename: string): boolean {
  const entry = process.argv[1];
  if (!entry) {
    return false;
  }
  try {
    const entryPath = realpathSync(resolve(entry));
    const modulePath = realpathSync(moduleFilename);
    return process.platform === "win32"
      ? entryPath.toLowerCase() === modulePath.toLowerCase()
      : entryPath === modulePath;
  } catch {
    return false;
  }
}
