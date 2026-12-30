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
    // Copied from pdfjs-dist.
    "public/pdf.worker.min.mjs",
  ]),
  {
    // LangGraph is adopted for ORCHESTRATION ONLY, in document ingestion.
    // The rest of the LangChain ecosystem is deliberately out of scope: model
    // access goes through the provider registry in src/lib/llm.ts, which owns
    // the four providers (including the claude-code subscription bridge), the
    // per-call cost accounting and the Langfuse instrumentation. Importing a
    // LangChain chat model or retriever would fork all three.
    // Rationale + the conditions to revisit: docs/adr-001-langchain-langgraph-scope.md
    files: ["src/**/*.{ts,tsx}"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            {
              group: ["@langchain/*", "langchain", "langchain/*"],
              message:
                "LangChain is out of scope here. Only src/lib/rag/ingest-graph.ts may " +
                "import @langchain/langgraph (orchestration only). Model access goes " +
                "through src/lib/llm.ts — see docs/adr-001-langchain-langgraph-scope.md.",
            },
          ],
        },
      ],
    },
  },
  {
    // The one module allowed to orchestrate with LangGraph, plus its gate test.
    files: ["src/lib/rag/ingest-graph.ts", "src/lib/rag/ingest-graph.gate.test.ts"],
    rules: { "no-restricted-imports": "off" },
  },
]);

export default eslintConfig;
