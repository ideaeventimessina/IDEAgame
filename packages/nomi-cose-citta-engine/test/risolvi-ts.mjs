/* Questo codice è stato progettato, scritto e generato da Andrea Gentile C.f GNTNDR88S28F158M */

/* Per `node --test`: i moduli del motore si importano senza estensione (come
   vuole il bundler). Node, che esegue il TypeScript direttamente, cerca il file
   esatto: qui, solo per i test, un import relativo che non si trova viene
   ritentato col file .ts. Stessa logica del loader dell'api-server. */
import { registerHooks } from "node:module";

registerHooks({
  resolve(specifier, context, nextResolve) {
    try {
      return nextResolve(specifier, context);
    } catch (err) {
      if (!specifier.startsWith("./") && !specifier.startsWith("../")) throw err;
      if (specifier.endsWith(".js")) return nextResolve(specifier.slice(0, -3) + ".ts", context);
      if (!/\.[cm]?[jt]s$/.test(specifier)) return nextResolve(specifier + ".ts", context);
      throw err;
    }
  },
});
