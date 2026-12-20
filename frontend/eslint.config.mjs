import { dirname } from "path";
import { fileURLToPath } from "url";
import { FlatCompat } from "@eslint/eslintrc";

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

const compat = new FlatCompat({
  baseDirectory: __dirname,
});

const eslintConfig = [
  {
    ignores: [".next/**", "out/**", "build/**", "next-env.d.ts", "node_modules/**"],
  },
  ...compat.extends("next/core-web-vitals", "next/typescript"),
  {
    rules: {
      "@typescript-eslint/no-explicit-any": "error",
      "@typescript-eslint/consistent-type-imports": [
        "error",
        {
          prefer: "type-imports",
          fixStyle: "inline-type-imports",
        },
      ],
      "@typescript-eslint/no-unused-vars": [
        "error",
        {
          argsIgnorePattern: "^_",
          varsIgnorePattern: "^_",
        },
      ],
      "no-console": ["warn", { allow: ["warn", "error"] }],
    },
  },
  {
    files: ["src/**/*.ts", "src/**/*.tsx"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            {
              group: ["../../*"],
              message: "Use the `@/*` path alias instead of deep relative parent imports.",
            },
          ],
        },
      ],
    },
  },
  {
    files: [
      "src/components/**/*.ts",
      "src/components/**/*.tsx",
      "src/features/**/*.ts",
      "src/features/**/*.tsx",
    ],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            {
              group: ["../../*"],
              message: "Use the `@/*` path alias instead of deep relative parent imports.",
            },
            {
              group: ["@/server", "@/server/*", "**/server/**"],
              message: "UI components and features must not import server-only modules.",
            },
            {
              group: ["@/lib/env.server", "@/lib/env.server.*", "**/env.server*"],
              message: "UI components and features must not import server environment secrets.",
            },
            {
              group: ["next/headers"],
              message: "UI components and features must not import server-only `next/headers`.",
            },
          ],
        },
      ],
    },
  },
  {
    files: ["src/types/**/*.ts", "src/schemas/**/*.ts"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            {
              group: [
                "@/app/*",
                "@/components/*",
                "@/features/*",
                "@/server/*",
                "@/lib/env.server*",
              ],
              message: "Shared types and schemas must stay independent of UI and server layers.",
            },
          ],
        },
      ],
    },
  },
  {
    files: ["src/server/solver/**/*.ts"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            {
              group: [
                "@/app/*",
                "@/components/*",
                "@/features/*",
                "@/server/adapters/*",
                "@/lib/env.server*",
              ],
              message:
                "Deterministic solver modules must remain pure and isolated from UI/adapters.",
            },
          ],
        },
      ],
    },
  },
];

export default eslintConfig;
