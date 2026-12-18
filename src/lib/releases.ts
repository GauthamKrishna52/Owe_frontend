export const reminderInterval = 7 * 24 * 60 * 60 * 1000;

function parts(version: string) {
  return /^v?\d+\.\d+\.\d+$/.test(version) ? version.replace(/^v/, '').split('.').map(Number) : [];
}

export function newerRelease(current: string, payload: unknown) {
  if (!payload || typeof payload !== 'object') return;
  const data = payload as Record<string, unknown>;
  const tag = data.version ?? data.tag_name;
  const url = data.url && data.version ? data.url : data.html_url;
  if (typeof tag !== 'string' || typeof url !== 'string' || !/^https:\/\/[^/\s]+(?:\/\S*)?$/i.test(url)) return;
  const installed = parts(current);
  const latest = parts(tag);
  if (!installed.length || !latest.length || data.prerelease || data.draft) return;
  const index = latest.findIndex((value, i) => value !== installed[i]);
  if (index >= 0 && latest[index] > installed[index]) return { version: tag.replace(/^v/, ''), url };
}

export function reminderDue(last: string | null, now: number) {
  return !last || !Number.isFinite(Number(last)) || now - Number(last) >= reminderInterval;
}
