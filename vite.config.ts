import { defineConfig } from 'vite';

// IPv4 loopback avoids Windows localhost/IPv6 resolution mismatches. Vite
// chooses the next port if 5173 is occupied and prints the actual URL.
export default defineConfig({
  server: { host: '127.0.0.1', port: 5173, strictPort: false, watch: { ignored: ['**/*.mp4', '**/*.webm', '**/*.mov'] } },
  preview: { host: '127.0.0.1', port: 4173, strictPort: false },
});
