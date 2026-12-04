import tsParser from "@typescript-eslint/parser";

export default [{
  files: ["apps/web/src/**/*.{ts,tsx}"],
  languageOptions: { parser: tsParser, parserOptions: { ecmaFeatures: { jsx: true } } },
  rules: {
    "no-constant-condition": "error",
    "no-debugger": "error",
    "no-duplicate-case": "error",
    "no-fallthrough": "error",
    "no-unreachable": "error",
    "valid-typeof": "error",
  },
}];
