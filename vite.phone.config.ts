// Dev server for testing on a phone. Phones only allow GPS and motion sensors on https pages,
// so this serves a self-signed certificate on the local network. Run: npm run dev:phone
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import basicSsl from '@vitejs/plugin-basic-ssl';

export default defineConfig({
  plugins: [react(), tailwindcss(), basicSsl()],
  server: { port: 5174, host: true },
});
