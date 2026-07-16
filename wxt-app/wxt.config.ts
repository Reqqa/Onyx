import { resolve } from 'node:path';
import { existsSync, mkdirSync } from 'node:fs'; // <-- Import these
import { defineConfig } from 'wxt';

// Dynamically guarantee the folder exists before Chrome tries to launch!
const profilePath = resolve('.wxt/chrome-data');
if (!existsSync(profilePath)) {
  mkdirSync(profilePath, { recursive: true });
}

export default defineConfig({
  modules: ['@wxt-dev/module-react'],
  manifest: {
    permissions: ['offscreen'],
    host_permissions: ['http://localhost:11434/*', 'http://localhost:1234/*'], // Ollama & LM Studio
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
