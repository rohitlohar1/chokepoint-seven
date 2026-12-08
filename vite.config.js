import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

const rulesPath=fileURLToPath(new URL('./public/chokepoint-data.json',import.meta.url));
const rulesModule='\0chokepoint-default-rules';
export default defineConfig({
  plugins: [{
    name:'chokepoint-bundled-rules',
    enforce:'pre',
    // Public assets are ordinarily served as URLs. Bundle this JSON explicitly
    // while retaining a native JSON import for Node validation and tooling.
    resolveId(source,importer){
      if(source==='../../public/chokepoint-data.json'&&importer?.endsWith('/src/game/data.js'))return rulesModule;
    },
    load(id){
      if(id!==rulesModule)return;
      this.addWatchFile(rulesPath);
      return `export default ${JSON.stringify(JSON.parse(readFileSync(rulesPath,'utf8')))};`;
    },
  }],
  server: { proxy: { '/ws': { target: 'ws://127.0.0.1:8080', ws: true }, '/health': 'http://127.0.0.1:8080' } },
  test: { environment: 'node' },
});
