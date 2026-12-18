/**
 * EK3 — iconos del producto "CSD Chat" (Android). Genera con sharp (offline):
 *   android/app/src/chat/res/mipmap-<dpi>/ic_launcher{,_round,_foreground,_background}.png
 *   android/app/src/chatDev/res/mipmap-<dpi>/ic_launcher{,_round,_foreground}.png  (con banda DEV)
 * Glifo: burbuja de chat naranja con 3 puntos navy sobre fondo navy. Colores de la casa.
 * Run: node scripts/gen-icons-chat.mjs
 */
import sharp from 'sharp';
import { mkdirSync } from 'node:fs';

const NAVY = '#0f1f33';
const ORANGE = '#ff5f00';
const DPI = { mdpi: 1, hdpi: 1.5, xhdpi: 2, xxhdpi: 3, xxxhdpi: 4 };

// Burbuja (viewBox 1024). `s` escala el glifo (el foreground adaptativo usa zona segura ~66%).
const bubble = (s) => `
  <g transform="translate(512 512) scale(${s}) translate(-512 -512)">
    <path d="M300 280 h424 a80 80 0 0 1 80 80 v204 a80 80 0 0 1 -80 80 h-250 l-120 100 a14 14 0 0 1 -23 -11 v-89 h-31 a80 80 0 0 1 -80 -80 v-204 a80 80 0 0 1 80 -80 z" fill="${ORANGE}"/>
    <circle cx="392" cy="462" r="38" fill="${NAVY}"/>
    <circle cx="512" cy="462" r="38" fill="${NAVY}"/>
    <circle cx="632" cy="462" r="38" fill="${NAVY}"/>
  </g>`;
const svg = (inner) => `<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1024" viewBox="0 0 1024 1024">${inner}</svg>`;

const devOverlay = `
  <g transform="rotate(-45 800 800)">
    <rect x="470" y="740" width="660" height="150" fill="${ORANGE}"/>
    <text x="800" y="848" font-family="Arial, Helvetica, sans-serif" font-weight="900" font-size="120" fill="#ffffff" text-anchor="middle" letter-spacing="8">DEV</text>
  </g>`;

const full = (dev) => svg(`<rect width="1024" height="1024" rx="205" fill="${NAVY}"/>${bubble(1.1)}${dev ? devOverlay : ''}`);
const round = (dev) => svg(`<defs><clipPath id="c"><circle cx="512" cy="512" r="512"/></clipPath></defs><g clip-path="url(#c)"><rect width="1024" height="1024" fill="${NAVY}"/>${bubble(1.0)}${dev ? devOverlay : ''}</g>`);
const fg = (dev) => svg(`${bubble(0.72)}${dev ? devOverlay : ''}`);
const bg = svg(`<rect width="1024" height="1024" fill="${NAVY}"/>`);

async function out(path, s, size) {
  await sharp(Buffer.from(s)).resize(size, size).png().toFile(path);
}

for (const dev of [false, true]) {
  const set = dev ? 'chatDev' : 'chat';
  for (const [d, k] of Object.entries(DPI)) {
    const dir = `android/app/src/${set}/res/mipmap-${d}`;
    mkdirSync(dir, { recursive: true });
    await out(`${dir}/ic_launcher.png`, full(dev), Math.round(48 * k));
    await out(`${dir}/ic_launcher_round.png`, round(dev), Math.round(48 * k));
    await out(`${dir}/ic_launcher_foreground.png`, fg(dev), Math.round(108 * k));
    if (!dev) await out(`${dir}/ic_launcher_background.png`, bg, Math.round(108 * k));
  }
}
// PWA (CSD Chat web): public/icons-chat (prod) y public/icons-chat-dev (con banda DEV).
for (const dev of [false, true]) {
  const dir = dev ? 'public/icons-chat-dev' : 'public/icons-chat';
  mkdirSync(dir, { recursive: true });
  for (const size of [72, 96, 128, 144, 152, 192, 384, 512]) await out(`${dir}/icon-${size}x${size}.png`, full(dev), size);
}
console.log('✓ iconos CSD Chat generados (android chat + chatDev, PWA icons-chat + icons-chat-dev)');
