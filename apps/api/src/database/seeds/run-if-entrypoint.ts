import path from "node:path";
import { fileURLToPath } from "node:url";

export function isEntrypoint(
  moduleUrl: string,
  argv1: string | undefined = process.argv[1],
): boolean {
  return Boolean(argv1) && path.resolve(argv1) === fileURLToPath(moduleUrl);
}

export function runIfEntrypoint(
  moduleUrl: string,
  run: () => void | Promise<void>,
  argv1: string | undefined = process.argv[1],
): void {
  if (isEntrypoint(moduleUrl, argv1)) {
    void run();
  }
}
