import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  base:"./",
  server: {
    // 💡 localhost ではなく明示的に 127.0.0.1 (IPv4) を指定する
    host: '127.0.0.1',
    // 💡 HMRの通信バグを防ぐ設定
    hmr: {
      protocol: 'ws',
      host: '127.0.0.1',
    },
  }
})
