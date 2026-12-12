import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'vn.id.qhung.harunamusic',
  appName: 'Haruna Music',
  webDir: 'dist',
  plugins: { CapacitorHttp: { enabled: true } },
  android: { backgroundColor: '#111116' },
};
export default config;
