import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    environment: 'node',
    include: ['test/**/*.test.ts', 'test/**/*.test.tsx'],
    setupFiles: ['./test/vitest.setup.tsx'],
  },
  resolve: {
    dedupe: ['react', 'react-dom'],
  },
})
