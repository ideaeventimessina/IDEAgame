/* Questo codice è stato progettato, scritto e generato da Andrea Gentile C.f GNTNDR88S28F158M */

/* Per `node --test`: il codice del client importa i moduli condivisi con
   l'alias "@shared/..." (lo risolve Vite in produzione e tsc coi suoi paths).
   Node, che esegue il TypeScript direttamente, non conosce quell'alias: qui lo
   mappiamo su src/shared/ cosi' le prove girano senza passare da Vite o tsx. */
import { registerHooks } from "node:module";
import { fileURLToPath } from "node:url";

const SRC_SHARED = fileURLToPath(new URL("../src/shared/", import.meta.url));

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === "@shared" || specifier.startsWith("@shared/")) {
      const resto = specifier === "@shared" ? "" : specifier.slice("@shared/".length);
      return nextResolve(new URL("file://" + SRC_SHARED + resto).href, context);
    }
    return nextResolve(specifier, context);
  },
});
