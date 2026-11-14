import { defineConfig } from 'vite';
export default defineConfig({base:'./',server:{proxy:{'/api/rts':{target:'http://127.0.0.1:5182'}}},build:{chunkSizeWarningLimit:900,rollupOptions:{input:{main:new URL('./index.html',import.meta.url).pathname,benchmark:new URL('./benchmark.html',import.meta.url).pathname},output:{manualChunks:{three:['three']}}}}});
