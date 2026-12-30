import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// https://vitejs.dev/config/
export default defineConfig({
  // В desktop-оболочке (WebView2) сборка отдаётся через виртуальный хост
  // https://easydto.local/, у которого корень = папке wwwroot. Поэтому
  // абсолютные пути к ассетам (base '/') разрешаются корректно.
  plugins: [react()],
})
