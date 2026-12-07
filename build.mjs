import { build } from "esbuild";

await build({
  entryPoints: ["sonic.ts"],
  bundle: true,
  platform: "node",
  format: "esm",
  outfile: "dist/sonic.js",
  banner: {
    js: `#!/usr/bin/env node\nimport { createRequire } from "node:module";\nconst require = createRequire(import.meta.url);`,
  },
});
