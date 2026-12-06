import {dirname,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {existsSync} from 'node:fs';
import {defineConfig,loadEnv} from 'vite';
import {framecraftApi} from './server/vite.js';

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
  const repositoryRoot=existsSync(resolve(projectDir,'../.startup.sh'))?resolve(projectDir,'..'):projectDir;
  const referenceDir=resolve(process.env.FRAMECRAFT_ENV_DIR||repositoryRoot,'reference-videos');
  return {cacheDir,plugins:[framecraftApi({workspaceDir,referenceDir})],server:{fs:{deny:['.env','.env.*','*.{crt,pem}','**/.git/**','**/.framecraft/**','**/reference-videos/**']}}};
});
