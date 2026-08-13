import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.b20356.matrixhub',
  appName: 'Matrix Hub',
  webDir: 'dist',
  server: {
    cleartext: true
  }
};

export default config;
