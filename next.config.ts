import type { NextConfig } from "next";
import createNextIntlPlugin from "next-intl/plugin";

const withNextIntl = createNextIntlPlugin("./src/i18n/request.ts");

const nextConfig: NextConfig = {
  // Pin the workspace root to this app (the parent folder has its own lockfile).
  turbopack: {
    root: import.meta.dirname,
  },
  // Ship a self-contained server bundle for the container (see Dockerfile).
  output: "standalone",
  // Opt these out of Server Components bundling and let Node require() them
  // natively. They are large, CJS-heavy, and do dynamic requires that the
  // bundler cannot follow — exactly what this option exists for.
  serverExternalPackages: [
    "@langchain/langgraph",
    "@langchain/core",
    "@langchain/langgraph-checkpoint",
    "langsmith",
    "js-tiktoken",
  ],
};

export default withNextIntl(nextConfig);
