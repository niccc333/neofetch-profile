// Neofetch Profile API - Vercel Serverless Function
// Renders a random image from Slideshow/ as colored ASCII art, plus Montreal bird stats, as an SVG

import fs from 'fs';
import path from 'path';
import { Jimp } from 'jimp';

const THEMES = {
  'github-dark': {
    ascii: '#0000FF',
    text: '#0000FF'
  },
  'github-light': {
    ascii: '#0000FF',
    text: '#0000FF'
  }
};

// Space between the card edges and its content, in px
const MARGIN = 40;

// "About me" section shown under the image. `gap` is the space above the line, in px.
const ABOUT_ME = [
  { text: 'I love game theory, art, skiing, and hiking', size: 16 },
  { text: 'Co-founder of LeapSphere', size: 14, gap: 30 },
  { text: 'Receptor of the Solana grant for MTL Minted (F26)', size: 14, gap: 20 },
  { text: 'President of QUARCC, a Montreal-based community building quantitative finance projects', size: 14, gap: 20 }
];

// ASCII character set for image conversion (light to dark)
const ASCII_CHARS = ' `.-\':_,^=;><+!rc*/z?sLTv)J7(|Fi{C}fI31tlu[neoZ5Yxjya]2ESwqkP6h9d4VpOGbUAKXHm8RD#$Bg0MNWQ%&@';

// Convert RGB to hex color
function rgbToHex(r, g, b) {
  return '#' + [r, g, b].map(x => x.toString(16).padStart(2, '0')).join('');
}

// Convert an image file to colored ASCII art
// Pipeline: Load, Crop transparent padding, Contain, ASCII
async function imageToAscii(imagePath, gridHeight, gridWidth) {
  try {
    const image = await Jimp.read(imagePath);

    // Crop to bounding box of opaque pixels so the content fills the grid
    let minX = image.width, minY = image.height, maxX = 0, maxY = 0;
    let hasOpaquePixels = false;

    for (let y = 0; y < image.height; y++) {
      for (let x = 0; x < image.width; x++) {
        const a = image.getPixelColor(x, y) & 0xFF;
        if (a >= 128) {
          hasOpaquePixels = true;
          minX = Math.min(minX, x);
          minY = Math.min(minY, y);
          maxX = Math.max(maxX, x);
          maxY = Math.max(maxY, y);
        }
      }
    }

    if (hasOpaquePixels && (minX > 0 || minY > 0 || maxX < image.width - 1 || maxY < image.height - 1)) {
      image.crop({ x: minX, y: minY, w: maxX - minX + 1, h: maxY - minY + 1 });
    }

    // CONTAIN mode - fit image in grid area, keep aspect ratio, center
    // Each character is visually half as wide as it is tall
    const charAspect = 0.5;
    const gridVisualWidth = gridWidth * charAspect;
    const gridVisualHeight = gridHeight;
    const imgAspect = image.width / image.height;

    let visualWidth, visualHeight;
    if (imgAspect > gridVisualWidth / gridVisualHeight) {
      visualWidth = gridVisualWidth;
      visualHeight = gridVisualWidth / imgAspect;
    } else {
      visualHeight = gridVisualHeight;
      visualWidth = gridVisualHeight * imgAspect;
    }

    // Resize image to character grid dimensions (1 pixel per character)
    const charWidth = Math.round(visualWidth / charAspect);
    const charHeight = Math.round(visualHeight);
    image.resize({ w: charWidth, h: charHeight });

    const imgStartX = Math.round((gridWidth - charWidth) / 2);
    const imgStartY = Math.round((gridHeight - charHeight) / 2);

    // Average luminance decides whether to invert (dark images get inverted)
    let totalLuma = 0;
    let pixelCount = 0;
    for (let y = 0; y < image.height; y++) {
      for (let x = 0; x < image.width; x++) {
        const color = image.getPixelColor(x, y);
        if ((color & 0xFF) >= 128) {
          const r = (color >> 24) & 0xFF;
          const g = (color >> 16) & 0xFF;
          const b = (color >> 8) & 0xFF;
          totalLuma += 0.299 * r + 0.587 * g + 0.114 * b;
          pixelCount++;
        }
      }
    }
    const avgLuma = pixelCount > 0 ? totalLuma / pixelCount : 128;
    const shouldInvert = avgLuma < 128;
    const contrast = 1.2;

    const lines = [];
    for (let gridY = 0; gridY < gridHeight; gridY++) {
      const lineData = [];

      for (let gridX = 0; gridX < gridWidth; gridX++) {
        const imgX = gridX - imgStartX;
        const imgY = gridY - imgStartY;

        // Outside image bounds - render as space
        if (imgX < 0 || imgX >= image.width || imgY < 0 || imgY >= image.height) {
          lineData.push({ char: ' ', color: null });
          continue;
        }

        const color = image.getPixelColor(imgX, imgY);
        const r = (color >> 24) & 0xFF;
        const g = (color >> 16) & 0xFF;
        const b = (color >> 8) & 0xFF;
        const a = color & 0xFF;

        // Transparent pixel - render as space
        if (a < 128) {
          lineData.push({ char: ' ', color: null });
          continue;
        }

        const luma = 0.299 * r + 0.587 * g + 0.114 * b;
        let adjustedLuma = (luma - 128) * contrast + 128;
        adjustedLuma = Math.max(0, Math.min(255, adjustedLuma));
        if (shouldInvert) {
          adjustedLuma = 255 - adjustedLuma;
        }

        const charIndex = Math.floor(adjustedLuma / 255 * (ASCII_CHARS.length - 1));
        lineData.push({ char: ASCII_CHARS[charIndex], color: rgbToHex(r, g, b) });
      }

      lines.push(lineData);
    }

    return lines;
  } catch (error) {
    console.error('Failed to convert image:', error);
    return null;
  }
}

// Helper to escape XML special characters
function escapeXml(str) {
  if (!str) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function generateSvg(asciiLines, theme = 'auto', birdStats = null) {
  const light = THEMES['github-light'];
  const dark = THEMES['github-dark'];
  const isAuto = !theme || theme === 'auto';
  const colors = isAuto ? null : (THEMES[theme] || THEMES['github-dark']);

  // Image and artist line are centered; all other text is left-aligned at MARGIN
  const x = MARGIN;
  const xCenter = 492;
  const asciiTop = MARGIN + 16;
  const asciiLineHeight = 16;

  const asciiSvg = asciiLines.map((lineData, i) => {
    const y = asciiTop + i * asciiLineHeight;
    let lineContent = '';
    let currentColor = null;
    let buffer = '';

    for (const { char, color } of lineData) {
      if (color === currentColor) {
        buffer += escapeXml(char);
      } else {
        if (buffer) {
          lineContent += currentColor ? `<tspan fill="${currentColor}">${buffer}</tspan>` : buffer;
        }
        buffer = escapeXml(char);
        currentColor = color;
      }
    }
    if (buffer) {
      lineContent += currentColor ? `<tspan fill="${currentColor}">${buffer}</tspan>` : buffer;
    }

    return `<tspan x="${xCenter}" y="${y}">${lineContent}</tspan>`;
  }).join('\n');

  // Text below the image, top to bottom. `gap` is the distance from the previous baseline.
  // Body text is dimmed; headings stay at full opacity.
  const lines = [
    { text: 'Artist: Бато Дугаржапов', gap: 26, size: 14, dim: true, center: true }
  ];

  ABOUT_ME.forEach((item, i) => {
    lines.push({ text: item.text, gap: i === 0 ? 40 : item.gap, size: item.size, dim: true });
  });

  if (birdStats) {
    lines.push({ text: birdStats.title, gap: 40, size: 16, bold: true });
    lines.push({ text: birdStats.stat1, gap: 25, size: 16, dim: true });
    lines.push({ text: birdStats.notableTitle, gap: 30, size: 16 });
    (birdStats.rareBirds || []).forEach((bird, i) => {
      lines.push({ text: bird, gap: i === 0 ? 25 : 20, size: 14, dim: true });
    });
  }

  // In auto mode colors come from CSS classes; in forced mode use static fills.
  const textAttrs = isAuto ? 'class="card-text"' : `fill="${colors.text}"`;
  let y = asciiTop + (asciiLines.length - 1) * asciiLineHeight;
  const textSvg = lines.map(line => {
    y += line.gap;
    const extra = (line.bold ? ' font-weight="bold"' : '') + (line.dim ? ' opacity="0.95"' : '');
    const pos = line.center ? `x="${xCenter}" y="${y}" text-anchor="middle"` : `x="${x}" y="${y}"`;
    return `<text ${pos} ${textAttrs} font-size="${line.size}px"${extra}>${escapeXml(line.text)}</text>`;
  }).join('\n');
  const svgHeight = y + MARGIN;

  if (isAuto) {
    // Adaptive SVG: background + foreground follow the viewer's
    // prefers-color-scheme, so a single URL works in both GitHub themes.
    // Light palette is the default; dark palette applies inside the media query.
    return `<?xml version='1.0' encoding='UTF-8'?>
<svg xmlns="http://www.w3.org/2000/svg" font-family="Consolas,Monaco,monospace" width="985px" height="${svgHeight}px" font-size="16px">
<style>
@font-face {
  src: local('Consolas'), local('Monaco'), local('monospace');
  font-family: 'CardFont';
  font-display: swap;
}
text, tspan { white-space: pre; }
.ascii-fill { fill: ${light.ascii}; }
.card-text { fill: ${light.text}; }
@media (prefers-color-scheme: dark) {
  .ascii-fill { fill: ${dark.ascii}; }
  .card-text { fill: ${dark.text}; }
}
</style>
<text class="ascii-fill" text-anchor="middle">
${asciiSvg}
</text>
${textSvg}
</svg>`;
  }

  return `<?xml version='1.0' encoding='UTF-8'?>
<svg xmlns="http://www.w3.org/2000/svg" font-family="Consolas,Monaco,monospace" width="985px" height="${svgHeight}px" font-size="16px">
<style>
@font-face {
  src: local('Consolas'), local('Monaco'), local('monospace');
  font-family: 'CardFont';
  font-display: swap;
}
text, tspan { white-space: pre; }
</style>
<text fill="${colors.ascii}" text-anchor="middle">
${asciiSvg}
</text>
${textSvg}
</svg>`;
}

async function getBirdStats(apiKey) {
  if (!apiKey) {
    return {
      title: 'Montreal bird stats unavailable:',
      stat1: 'No API key configured.',
      notableTitle: '',
      rareBirds: []
    };
  }

  const regionCode = 'CA-QC-MR';
  const url = `https://api.ebird.org/v2/data/obs/${regionCode}/recent?back=3`;
  const headers = { 'x-ebirdapitoken': apiKey };

  try {
    const response = await fetch(url, { headers });
    if (!response.ok) {
      console.error('eBird API error:', response.status, await response.text());
      return null;
    }
    const observations = await response.json();

    // Use Montreal local time (Eastern: UTC-4 in summer, UTC-5 in winter)
    // Approximate: UTC offset for Eastern Time
    const now = new Date();
    const easternOffsetMs = 4 * 60 * 60 * 1000; // UTC-4 (EDT)
    const easternNow = new Date(now.getTime() - easternOffsetMs);
    const todayStr = easternNow.toISOString().split('T')[0];

    // Find the most recent date with actual observations (today or yesterday)
    // This handles the case where eBird data hasn't been posted for today yet
    const availableDates = [...new Set(
      observations.map(obs => (obs.obsDt || '').split(' ')[0]).filter(Boolean)
    )].sort().reverse();

    const targetDateStr = availableDates.includes(todayStr)
      ? todayStr
      : (availableDates[0] || todayStr);

    let maxCount = 0;
    let mostFrequentBird = null;

    for (const obs of observations) {
      const obsDate = obs.obsDt || '';
      if (obsDate.startsWith(targetDateStr)) {
        const count = obs.howMany || 0;
        if (count > maxCount) {
          maxCount = count;
          mostFrequentBird = obs.comName || 'Unknown Bird';
        }
      }
    }

    const birdStatTitle = `Montreal bird stats on ${targetDateStr}:`;
    const birdStat1 = mostFrequentBird
      ? `Most seen: ${mostFrequentBird} (x${maxCount})`
      : `Probably a pigeon.`;

    // Notable birds
    const notableUrl = `https://api.ebird.org/v2/data/obs/${regionCode}/recent/notable?back=3`;
    const notableResponse = await fetch(notableUrl, { headers });
    const rareBirdsLines = [];

    if (notableResponse.ok) {
      const notableObservations = await notableResponse.json();
      const rareBirds = new Set();

      for (const obs of notableObservations) {
        const obsDate = obs.obsDt || '';
        if (obsDate.startsWith(targetDateStr)) {
          const speciesName = obs.comName;
          if (speciesName && !rareBirds.has(speciesName)) {
            rareBirds.add(speciesName);
            rareBirdsLines.push(`${rareBirdsLines.length + 1}. ${speciesName}`);
            if (rareBirdsLines.length >= 3) break;
          }
        }
      }

      // If no notable birds for target date, check any from the last 3 days
      if (rareBirdsLines.length === 0 && notableObservations.length > 0) {
        const seen = new Set();
        for (const obs of notableObservations) {
          const speciesName = obs.comName;
          if (speciesName && !seen.has(speciesName)) {
            seen.add(speciesName);
            rareBirdsLines.push(`${rareBirdsLines.length + 1}. ${speciesName}`);
            if (rareBirdsLines.length >= 3) break;
          }
        }
      }
    }

    const notableTitle = rareBirdsLines.length > 0
      ? 'Notable birds nearby:'
      : `No rare birds reported in Montreal recently.`;

    return {
      title: birdStatTitle,
      stat1: birdStat1,
      notableTitle: notableTitle,
      rareBirds: rareBirdsLines
    };
  } catch (e) {
    console.error('Bird stats error:', e);
    return null;
  }
}

// Vercel serverless handler
export default async function handler(req, res) {
  const { theme = 'auto' } = req.query;

  try {
    const slideshowDir = path.join(process.cwd(), 'Slideshow');

    if (!fs.existsSync(slideshowDir)) {
      throw new Error('Slideshow directory not found at ' + slideshowDir);
    }

    const files = fs.readdirSync(slideshowDir).filter(f => f.match(/\.(jpg|jpeg|png|gif|webp|avif)$/i));

    if (files.length === 0) {
      throw new Error('No images found in slideshow folder');
    }

    // Select a random image every time
    const selectedFile = files[Math.floor(Math.random() * files.length)];
    const imagePath = path.join(slideshowDir, selectedFile);

    const asciiArt = await imageToAscii(imagePath, 25, 60);

    if (!asciiArt) {
      throw new Error('Failed to generate ASCII art');
    }

    const birdStats = await getBirdStats(process.env.EBIRD_API_KEY);

    const svg = generateSvg(asciiArt, theme, birdStats);

    // Disable caching to change image on every load
    res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
    res.setHeader('Pragma', 'no-cache');
    res.setHeader('Expires', '0');
    res.setHeader('Content-Type', 'image/svg+xml');
    res.status(200).send(svg);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
}
