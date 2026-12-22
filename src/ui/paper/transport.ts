// Le secret AES reste dans le fragment du QR et la mémoire des deux navigateurs.
export function encode(bytes: Uint8Array) {
  let s = '';
  for (let i = 0; i < bytes.length; i += 8192) s += String.fromCharCode(...bytes.subarray(i, i + 8192));
  return btoa(s);
}
function decode(s: string) {
  return Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
}
export function randomToken() {
  return encode(crypto.getRandomValues(new Uint8Array(32)))
    .replaceAll('+', '-')
    .replaceAll('/', '_')
    .slice(0, 43);
}
export function cameraLink(writer: string, homework = false) {
  const key = randomToken();
  return { key, url: location.origin + '/api/photo-feuille#' + writer + '.' + key + (homework ? '.d' : '') };
}
const importKey = (key: string) =>
  crypto.subtle.importKey(
    'raw',
    decode(key.replaceAll('-', '+').replaceAll('_', '/') + '='),
    'AES-GCM',
    false,
    ['encrypt', 'decrypt'],
  );

export async function sealPhoto(jpeg: string, key: string, ticket?: string) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const encrypted = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv, additionalData: ticket ? new TextEncoder().encode(ticket) : undefined },
    await importKey(key),
    decode(jpeg.split(',')[1]),
  );
  const packet = new Uint8Array(iv.length + encrypted.byteLength);
  packet.set(iv);
  packet.set(new Uint8Array(encrypted), iv.length);
  return encode(packet);
}
export async function openPhoto(packet: string, key: string, ticket?: string) {
  const bytes = decode(packet);
  const photo = await crypto.subtle.decrypt(
    {
      name: 'AES-GCM',
      iv: bytes.slice(0, 12),
      additionalData: ticket ? new TextEncoder().encode(ticket) : undefined,
    },
    await importKey(key),
    bytes.slice(12),
  );
  const jpeg = encode(new Uint8Array(photo));
  if (!jpeg.startsWith('/9j/') || jpeg.length + 23 >= 490000) throw Error('Photo illisible');
  return 'data:image/jpeg;base64,' + jpeg;
}
