import { defineConfig } from "vitest/config";
import { fileURLToPath } from "node:url";

const p = (rel: string) => fileURLToPath(new URL(rel, import.meta.url));

export default defineConfig({
  resolve: {
    // A ordem importa: aliases específicos antes do "@".
    alias: [
      // Módulos só de servidor que os testes unitários não precisam.
      { find: "server-only", replacement: p("./tests/stubs/vazio.ts") },
      { find: "@/app/login/actions", replacement: p("./tests/stubs/actions.ts") },
      { find: /^@\//, replacement: p("./src/") },
    ],
  },
  test: {
    include: ["tests/**/*.test.ts"],
    environment: "node",
  },
});
