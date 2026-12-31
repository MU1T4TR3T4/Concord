import { defineConfig } from 'electron-vite';
import react from '@vitejs/plugin-react';
import { quadrosSoDoConcord } from './csp';

export default defineConfig({
  main: {},
  preload: {},
  renderer: {
    plugins: [react(), quadrosSoDoConcord()],
    // o editor de mapas usa o conferidor e a ficha da pasta games/, fora do app
    server: { fs: { allow: ['../../..', '..'] } },
  },
});
