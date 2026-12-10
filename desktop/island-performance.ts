// DynamicRust v1.7.3 AppConfig uses camelCase. Keep custom lower frame limits.
export function islandPerformance(config: Record<string, unknown>) {
  const fps = config.targetFps;
  return {
    memoryMode: 'ultra-low',
    targetFps: typeof fps === 'number' && Number.isInteger(fps) && fps >= 30 ? Math.min(fps, 60) : 60,
    uncapFps: false,
  };
}
