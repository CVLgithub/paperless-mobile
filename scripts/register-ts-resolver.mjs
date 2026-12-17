// Lets `node --test` resolve extensionless relative imports (`./utils`) to
// `.ts` files, the way Metro and tsc do. Node strips the types itself.
import { registerHooks } from 'node:module';

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (
      (specifier.startsWith('./') || specifier.startsWith('../')) &&
      !/\.[a-z]+$/i.test(specifier)
    ) {
      for (const suffix of ['.ts', '.tsx', '/index.ts']) {
        try {
          return nextResolve(`${specifier}${suffix}`, context);
        } catch {
          // try the next candidate
        }
      }
    }
    return nextResolve(specifier, context);
  },
});
