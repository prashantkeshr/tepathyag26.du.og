// Lets Node run the app's TypeScript as it is: resolves "@/..." and imports
// written without an extension, and stands in for the browser's storage.
import { registerHooks } from "node:module";
import { existsSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";

const src = new URL("../src/", import.meta.url);

registerHooks({
  resolve(specifier, context, next) {
    const local = specifier.startsWith("@/") || specifier.startsWith(".");
    if (local && !context.parentURL?.includes("node_modules")) {
      const base = specifier.startsWith("@/") ? new URL(specifier.slice(2), src) : new URL(specifier, context.parentURL);
      for (const ext of [".ts", "/index.ts"]) {
        const file = fileURLToPath(base) + ext;
        if (existsSync(file)) return next(pathToFileURL(file).href, context);
      }
    }
    return next(specifier, context);
  },
});

const store = new Map();
globalThis.localStorage = {
  getItem: (k) => store.get(k) ?? null,
  setItem: (k, v) => store.set(k, String(v)),
  removeItem: (k) => store.delete(k),
  clear: () => store.clear(),
};
