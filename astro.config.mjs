// @ts-check
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { defineConfig } from 'astro/config';
import mdx from '@astrojs/mdx';
import preact from '@astrojs/preact';
import sitemap from '@astrojs/sitemap';
import offline from './scripts/offline-integration.mjs';

// The same build has to work at https://packet-atlas.harshagv.me/ and at
// https://harshagv.github.io/packet-atlas/. Both values come from the
// environment, and the deploy workflow reads them from the Pages settings.
// Pages reports http:// until "Enforce HTTPS" is on. Canonical links and the sitemap
// must name the https address either way.
const site = (process.env.SITE_URL || 'https://packet-atlas.harshagv.me').replace(/^http:/, 'https:');
const base = process.env.BASE_PATH || '/';

// The one inline script on the site. It runs before first paint, so it cannot be
// an external file, and the CSP allows it by hash.
const boot = readFileSync(new URL('./src/scripts/boot.js', import.meta.url), 'utf8');

/** @param {string} text @returns {`sha256-${string}`} */
const sha256 = (text) => `sha256-${createHash('sha256').update(text).digest('base64')}`;

export default defineConfig({
  site,
  base,
  output: 'static',
  trailingSlash: 'always',
  // Keep normal HTML whitespace rules. Astro 7 defaults to JSX rules, which
  // silently join words around inline elements in prose.
  compressHTML: true,
  build: { format: 'directory', inlineStylesheets: 'never' },
  // Shiki writes inline style attributes, which our CSP blocks.
  markdown: { syntaxHighlight: false },
  integrations: [mdx(), preact(), sitemap(), offline()],
  security: {
    csp: {
      algorithm: 'SHA-256',
      directives: [
        "default-src 'none'",
        "img-src 'self' data:",
        "font-src 'self'",
        "connect-src 'self'",
        "worker-src 'self'",
        "base-uri 'none'",
        "form-action 'none'",
      ],
      scriptDirective: { hashes: [sha256(boot)] },
    },
  },
  vite: {
    build: {
      assetsInlineLimit: 0,
      cssTarget: ['chrome111', 'edge111', 'firefox114', 'safari16.4', 'ios16.4'],
    },
  },
});
