import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// https://vite.dev/config/
export default defineConfig({
  devtools: {
    // Remove this `apply` property to enable devtools for build as well
    apply: 'serve',
  },
  plugins: [react()],
  server: {
    proxy: {
      '/api': {
        target: 'http://localhost:8080',
        configure(proxy) {
          // Let the app handle 401 responses instead of triggering Safari's
          // repeated native Basic Auth dialog for proxied API requests.
          proxy.on('proxyRes', (proxyResponse) => {
            delete proxyResponse.headers['www-authenticate']
          })
        },
      },
    },
  },
})
