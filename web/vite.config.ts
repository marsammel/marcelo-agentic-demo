/// <reference types="vitest/config" />
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  test: {
    // junit-reports/ is where the acceptance evidence gate looks. The class name "test" makes it use a test's own name.
    reporters: ['default', ['junit', { classnameTemplate: 'test' }]],
    outputFile: { junit: 'junit-reports/web.xml' },
  },
})
