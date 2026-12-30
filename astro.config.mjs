// @ts-check
import { defineConfig } from 'astro/config';
import { fileURLToPath } from 'node:url';

import svelte from '@astrojs/svelte';
import tailwindcss from '@tailwindcss/vite';
import mdx from '@astrojs/mdx';
import cloudflare from '@astrojs/cloudflare';
import remarkDirective from 'remark-directive';
import { remarkCallouts } from './src/lib/remark-callouts.mjs';

// 本地开发由 Node 直接读写内容，部署仍使用 Cloudflare Worker。
const fileDev = process.argv.includes('dev');

export default defineConfig({
  integrations: [
    svelte(),
    mdx(),
  ],

  output: 'server',

  vite: {
    plugins: [tailwindcss()],
    ...(fileDev && {
      resolve: { alias: { 'cloudflare:workers': fileURLToPath(new URL('./scripts/dev-env.mjs', import.meta.url)) } },
      ssr: { external: ['wrangler'] },
      server: { fs: { deny: ['.env', '.env.*', '*.{crt,pem}', '**/.git/**', '**/.content-sync/**', '**/src/content/drafts/**', '**/.dev.vars*'] } },
    }),
  },

  adapter: fileDev ? undefined : cloudflare(),

  markdown: {
    remarkPlugins: [remarkDirective, remarkCallouts],
    shikiConfig: {
      theme: 'tokyo-night',
    },
  },
});
