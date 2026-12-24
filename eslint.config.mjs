import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
    // Supabase Edge Function 은 Deno 런타임이다. Next/브라우저 규칙 대상이 아니다.
    "supabase/functions/**",
    // Capacitor 네이티브 프로젝트의 빌드 산출물 및 복사된 번들은 린트 대상이 아니다.
    "android/**",
    "ios/**",
  ]),
]);

export default eslintConfig;
