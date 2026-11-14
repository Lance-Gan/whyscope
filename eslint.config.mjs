import js from "@eslint/js";
import { defineConfig } from "eslint/config";
import tseslint from "typescript-eslint";

export default defineConfig(
  { ignores: ["**/dist/**", ".cache/**", "coverage/**"] },
  {
    files: ["**/*.{mjs,ts,tsx}"],
    extends: [js.configs.recommended, tseslint.configs.recommended],
    languageOptions: { globals: { console: "readonly" } },
  },
  {
    files: ["apps/demo-app/public/**/*.mjs"],
    languageOptions: { globals: { window: "readonly", document: "readonly", fetch: "readonly" } },
  },
);
