import { defineConfig } from "tsup";

export default defineConfig([
  {
    entry: { index: "src/index.ts" },
    format: ["esm", "cjs"],
    dts: true,
    target: "node18",
    platform: "neutral",
  },
  {
    entry: { bin: "src/bin.ts" },
    format: ["esm"],
    target: "node18",
    platform: "node",
  },
]);
