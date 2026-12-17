import {dirname,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {defineConfig,loadEnv} from 'vite';
import {framecraftApi} from './vite-plugin.js';

// Put Vite's cache beside the installed dependencies, including when they are hoisted.
const vitePackage=dirname(fileURLToPath(import.meta.resolve('vite/package.json')));
const cacheDir=resolve(vitePackage,'../.vite/framecraft');
const projectDir=dirname(fileURLToPath(import.meta.url));

export default defineConfig(({mode}) => {
  const keys = ['SARVAM_API_KEY','GEMINI_API_KEY','OPENAI_API_KEY','DEEPSEEK_API_KEY','PEXELS_API_KEY','UNSPLASH_ACCESS_KEY','PIXABAY_API_KEY'];
  const env = {
    ...loadEnv(mode,projectDir,keys),
    ...loadEnv(mode,process.env.FRAMECRAFT_ENV_DIR || process.cwd(),keys)
  };
  for (const key of keys) {
    if (env[key] && !process.env[key]) process.env[key]=env[key];
  }
  const workspaceDir=resolve(process.env.FRAMECRAFT_ENV_DIR||projectDir,'.framecraft');
  // The same folders the Next.js server uses (fe-apis/framecraft/reference/<folder>/), unless overridden.
  const referenceDir=process.env.FRAMECRAFT_REFERENCE_DIR?resolve(process.env.FRAMECRAFT_REFERENCE_DIR):
    resolve(projectDir,'../../../fe-apis/framecraft/reference');
  return {cacheDir,plugins:[framecraftApi({workspaceDir,referenceDir})],server:{fs:{deny:['.env','.env.*','*.{crt,pem}','**/.git/**','**/.framecraft/**','**/framecraft/reference/**']}}};
});
