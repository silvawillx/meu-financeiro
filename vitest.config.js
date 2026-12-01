import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: ["src/**/*.test.js", "supabase/**/*.test.js"],
    globalSetup: ["./vitest.setup.js"],
  },
});
