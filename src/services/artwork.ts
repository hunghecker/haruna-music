export function getCoverSources(src: string): string[] {
  let url: URL;
  try {
    url = new URL(src);
  } catch {
    return [src];
  }
  if (url.protocol !== 'https:') return [src];

  const host = url.hostname;
  if (/^(?:[a-z\d-]+\.)+(?:googleusercontent\.com|ggpht\.com)$/.test(host)) {
    const size = /=(?:w(\d+)-h(\d+)|s(\d+))(-[a-z\d-]+)?$/i.exec(url.pathname);
    if (!size) return [src];
    const width = Number(size[1] || size[3]);
    const height = Number(size[2] || size[3]);
    if (Math.min(width, height) >= 1024) return [src];
    url.pathname = `${url.pathname.slice(0, size.index)}=w1024-h1024${size[4] || ''}`;
    return [url.href, src];
  }

  if (/^(?:i\d*\.ytimg\.com|img\.youtube\.com)$/.test(host)) {
    const still = /^(\/(?:vi|vi_webp)\/[\w-]{11}\/)\w+\.(jpg|webp)$/i.exec(url.pathname);
    if (!still) return [src];
    const sources = ['maxresdefault', 'sddefault'].map(variant => {
      url.pathname = `${still[1]}${variant}.${still[2]}`;
      return url.href;
    });
    return [...new Set([...sources, src])];
  }
  return [src];
}
