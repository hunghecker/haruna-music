import { timeoutSignal } from './abort';

const repository = 'hunghecker/haruna-music';
const stable = /^v?(\d{1,8})\.(\d{1,8})\.(\d{1,8})$/;

export function newerRelease(current: string, tag: string) {
  const a = stable.exec(current);
  const b = stable.exec(tag);
  if (!a || !b) return false;
  for (let i = 1; i <= 3; i++) {
    if (+a[i] !== +b[i]) return +b[i] > +a[i];
  }
  return false;
}

export async function latestRelease() {
  const response = await fetch('https://api.github.com/repos/' + repository + '/releases/latest', {
    signal: timeoutSignal(9000), credentials: 'omit', referrerPolicy: 'no-referrer', cache: 'no-store',
  });
  if (!response.ok) throw Error('Release check failed');
  const data = await response.json();
  if (data.draft || data.prerelease || typeof data.tag_name !== 'string' || !stable.test(data.tag_name)) {
    throw Error('Invalid release');
  }
  return data.tag_name as string;
}

export function releaseUrl(tag: string) {
  return 'https://github.com/' + repository + '/releases/tag/' + encodeURIComponent(tag);
}
