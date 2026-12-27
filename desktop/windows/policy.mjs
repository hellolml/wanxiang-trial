export const ORIGIN = 'http://127.0.0.1:19726';
export const CHANNEL = 'wanxiang:desktop';
export const RESULT_CHANNEL = 'wanxiang:result';
const entries = new Set(['lobby', 'rts', 'practice', 'gallery', 'rooms', 'arsenal', 'saves', 'settings']);

export function trustedURL(value) {
  try {
    const url = new URL(value);
    return url.origin === ORIGIN && !url.username && !url.password;
  } catch { return false; }
}

export function validMessage(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  if (['ready', 'return'].includes(value.type)) return true;
  if (value.type === 'route') return entries.has(value.entry);
  return ['enableLAN', 'heroAdventure'].includes(value.type)
    && typeof value.requestId === 'string' && value.requestId.length > 0 && value.requestId.length <= 128;
}

export function trustedSender(event, window) {
  return !!window && !window.isDestroyed() && event.sender === window.webContents
    && event.senderFrame === window.webContents.mainFrame && trustedURL(event.senderFrame?.url);
}

export function networkPermission(permission, contents, window, origin) {
  return ['local-network', 'local-network-access', 'loopback-network'].includes(permission)
    && !!window && !window.isDestroyed() && contents === window.webContents && trustedURL(origin);
}
