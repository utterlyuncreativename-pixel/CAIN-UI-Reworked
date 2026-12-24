/*
 * The exorcist's picture. Browsers shrink a large picture in one careless step, which breaks up thin lines.
 * So a copy is halved until it fits, and laid over the picture. The picture itself stays: Foundry reads its address when saving.
 */

const copies = new Map();
const KEPT = 20;

async function shrink(src, width, height) {
  const image = new Image();
  image.src = src;
  await image.decode();
  // The same cut as "object-fit: cover".
  const ratio = Math.max(width / image.naturalWidth, height / image.naturalHeight);
  if (!(ratio <= .5)) return null;
  const cutWidth = width / ratio, cutHeight = height / ratio;
  let from = image, area = [(image.naturalWidth - cutWidth) / 2, (image.naturalHeight - cutHeight) / 2, cutWidth, cutHeight];
  for (let factor = 2 ** Math.floor(Math.log2(1 / ratio)); ; factor /= 2) {
    const canvas = document.createElement("canvas");
    canvas.width = width * factor;
    canvas.height = height * factor;
    const context = canvas.getContext("2d");
    context.imageSmoothingQuality = "high";
    context.drawImage(from, ...area, 0, 0, canvas.width, canvas.height);
    if (factor === 1) return canvas;
    from = canvas;
    area = [0, 0, canvas.width, canvas.height];
  }
}

function cover(img, copy) {
  const canvas = document.createElement("canvas");
  canvas.className = "castle-portrait castle-portrait-sharp";
  canvas.width = copy.width;
  canvas.height = copy.height;
  canvas.getContext("2d").drawImage(copy, 0, 0);
  img.after(canvas);
}

/** Lay a smoothly scaled copy over the picture. Small pictures and drawings need none, and a GIF would stop moving. */
export async function sharpen(img) {
  const src = img?.getAttribute("src");
  if (!src || /\.(svg|gif)(\?|$)/i.test(src)) return;
  const scale = window.devicePixelRatio || 1, style = getComputedStyle(img);
  const width = Math.round(parseFloat(style.width) * scale), height = Math.round(parseFloat(style.height) * scale);
  if (!width || !height) return;
  const key = `${src}|${width}|${height}`;
  // Without waiting when it is known, or the picture would flicker on every change of the sheet.
  if (copies.has(key)) {
    const copy = copies.get(key);
    if (copy) cover(img, copy);
    return;
  }
  try {
    const copy = await shrink(src, width, height);
    if (copies.size >= KEPT) copies.delete(copies.keys().next().value);
    copies.set(key, copy);
    if (copy && img.isConnected && img.getAttribute("src") === src) cover(img, copy);
  } catch (error) {
    // The plain picture is still there.
    console.debug("cain-castle | Could not scale the picture", error);
  }
}

/** Show the whole picture in a window. The GM can show it to the players from there. */
export function viewPortrait(actor) {
  new foundry.applications.apps.ImagePopout({ src: actor.img, uuid: actor.uuid, window: { title: actor.name } }).render({ force: true });
}
