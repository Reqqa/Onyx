import { resolve } from 'node:path';
import { existsSync, mkdirSync } from 'node:fs';
import { defineConfig } from 'wxt';

const profilePath = resolve('.wxt/chrome-data');
if (!existsSync(profilePath)) {
  mkdirSync(profilePath, { recursive: true });
}

export default defineConfig({
  modules: ['@wxt-dev/module-react'],
  manifest: {

    permissions: ['offscreen', 'notifications', 'storage'],
    host_permissions: ['http://localhost:11434/*', 'http://localhost:1234/*'],
    content_security_policy: {
      // Compliance fix: Only use 'self', 'wasm-unsafe-eval', and 'object-src'
      // Completely removed 'blob:' and 'data:' to comply with Manifest V3
      extension_pages: "script-src 'self' 'wasm-unsafe-eval'; object-src 'self';",
    },
  },
  webExt: {
    chromiumProfile: profilePath,
    keepProfileChanges: true,
    chromiumArgs: [
      '--disable-features=DisableLoadExtensionCommandLineSwitch',
      '--enable-features=OptimizationGuideOnDeviceModel,PromptAPIForGeminiNano',
      '--optimization-guide-on-device-model=enabled-bypass-perf-requirement',
      '--prompt-api-for-gemini-nano=enabled',
    ],
  },
});
