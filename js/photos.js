// Lab photos on the home page. The owner uploads real ones in Admin → Settings; until then the
// gallery shows sample pictures (AI-made, not of our labs), each marked "Illustration".

export const SAMPLE_PHOTOS = [
  { url: 'assets/gallery/reception.webp', caption: 'Reception and waiting area' },
  { url: 'assets/gallery/collection.webp', caption: 'Sample collection room' },
  { url: 'assets/gallery/lab-bench.webp', caption: 'Testing in the lab' },
  { url: 'assets/gallery/home-visit.webp', caption: 'Home sample collection' },
].map((p) => ({ ...p, sample: true }));

export const MAX_PHOTOS = 12;

const okUrl = (u) => typeof u === 'string' && (/^https:\/\//.test(u) || /^data:image\/(jpeg|png|webp);base64,/.test(u));

/** The owner's own photos if there are any, otherwise the marked samples. */
export function labPhotos(s) {
  const own = (s?.photos || []).filter((p) => p && okUrl(p.url));
  return own.length ? own : SAMPLE_PHOTOS;
}

/** Shrink a camera photo before upload: at most `max` px on the long side, JPEG. */
export async function resizeImage(file, { max = 1600, quality = 0.82 } = {}) {
  if (!/^image\/(jpeg|png|webp|heic|heif)$/i.test(file.type || '')) throw new Error('Please choose a photo (JPG, PNG or WebP).');
  let bmp;
  try { bmp = await createImageBitmap(file); } catch { throw new Error('This photo could not be read. Try a JPG or PNG.'); }
  const k = Math.min(1, max / Math.max(bmp.width, bmp.height));
  const w = Math.round(bmp.width * k); const h = Math.round(bmp.height * k);
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  c.getContext('2d').drawImage(bmp, 0, 0, w, h);
  bmp.close?.();
  return new Promise((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error('This photo could not be read.'))), 'image/jpeg', quality));
}
