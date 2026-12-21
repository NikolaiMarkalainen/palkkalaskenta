import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    // docs/private/ on gitignoroitu: sinne voi kirjoittaa omia testejä oikeilla laskelmilla.
    include: ['src/**/*.test.ts', 'docs/private/**/*.test.ts'],
  },
})
