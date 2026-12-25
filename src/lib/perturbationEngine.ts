import type { FaithfulnessMetrics, ImageMetrics, PerturbationConfig, TextConfig } from './types';

/** Deterministic PRNG (Mulberry32) so perturbation previews are stable & reproducible */
function createRng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function clampByte(v: number): number {
  return v < 0 ? 0 : v > 255 ? 255 : Math.round(v);
}

/** Parse hex color like #111827 to RGB tuple */
function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  if (clean.length === 6) {
    return [
      parseInt(clean.slice(0, 2), 16) || 0,
      parseInt(clean.slice(2, 4), 16) || 0,
      parseInt(clean.slice(4, 6), 16) || 0,
    ];
  }
  return [17, 24, 39];
}

/** Draw clean source text onto canvas with optional AIRRI-style per-char typography jitter */
export function renderTextToCanvas(canvas: HTMLCanvasElement, cfg: TextConfig, seed = 2026, applyTypoJitter = true): void {
  const {
    width,
    height,
    content,
    fontSize,
    letterSpacing,
    lineHeight,
    fontWeight,
    textColor,
    bgColor,
    bgStyle,
    charOpacityJitter,
    baselineJitter,
    wordSpacingJitter,
  } = cfg;

  if (canvas.width !== width) canvas.width = width;
  if (canvas.height !== height) canvas.height = height;

  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return;

  const rng = createRng(seed ^ 0x9e3779b9);

  ctx.save();
  ctx.fillStyle = bgStyle === 'low_contrast' ? '#E5E7EB' : bgStyle === 'paper' ? '#F5F3EE' : bgColor;
  ctx.fillRect(0, 0, width, height);

  if (bgStyle === 'paper') {
    const pRng = createRng(1337);
    ctx.fillStyle = 'rgba(120, 113, 108, 0.045)';
    for (let i = 0; i < 650; i++) {
      ctx.fillRect(pRng() * width, pRng() * height, 2, 2);
    }
  } else if (bgStyle === 'subtle_grid') {
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.25)';
    ctx.lineWidth = 1;
    const step = 28;
    for (let x = step; x < width; x += step) {
      ctx.beginPath();
      ctx.moveTo(x + 0.5, 0);
      ctx.lineTo(x + 0.5, height);
      ctx.stroke();
    }
    for (let y = step; y < height; y += step) {
      ctx.beginPath();
      ctx.moveTo(0, y + 0.5);
      ctx.lineTo(width, y + 0.5);
      ctx.stroke();
    }
  }

  const lines = (content || ' ').split('\n');
  ctx.font = `${fontWeight} ${fontSize}px "IBM Plex Sans", "Noto Sans SC", system-ui, sans-serif`;
  const baseHex = bgStyle === 'low_contrast' ? '#64748B' : textColor;
  const [tr, tg, tb] = hexToRgb(baseHex);
  ctx.textBaseline = 'middle';

  const hasPerCharJitter =
    applyTypoJitter && (charOpacityJitter > 0 || baselineJitter > 0 || wordSpacingJitter > 0);

  const linePx = fontSize * lineHeight;
  const totalHeight = lines.length * linePx;
  const startY = (height - totalHeight) / 2 + linePx / 2;

  lines.forEach((line, idx) => {
    const y = startY + idx * linePx;
    if (letterSpacing === 0 && !hasPerCharJitter) {
      ctx.fillStyle = baseHex;
      ctx.textAlign = 'center';
      ctx.fillText(line, width / 2, y);
      return;
    }

    const chars = Array.from(line);
    const widths = chars.map((ch) => ctx.measureText(ch).width);
    const extraGaps = chars.map((ch, ci) => {
      if (ci === chars.length - 1) return 0;
      const spaceBonus =
        applyTypoJitter && wordSpacingJitter > 0
          ? ch === ' '
            ? (rng() - 0.1) * wordSpacingJitter * 1.8
            : (rng() - 0.5) * wordSpacingJitter * 0.65
          : 0;
      return letterSpacing + spaceBonus;
    });
    const totalW =
      widths.reduce((a, b) => a + b, 0) + extraGaps.reduce((a, b) => a + b, 0);

    let cursorX = (width - totalW) / 2;
    ctx.textAlign = 'left';

    chars.forEach((ch, ci) => {
      const alpha =
        applyTypoJitter && charOpacityJitter > 0
          ? Math.max(0.22, 1 - rng() * charOpacityJitter)
          : 1;
      const yOffset =
        applyTypoJitter && baselineJitter > 0 ? (rng() * 2 - 1) * baselineJitter : 0;

      ctx.fillStyle = `rgba(${tr}, ${tg}, ${tb}, ${alpha.toFixed(3)})`;
      ctx.fillText(ch, cursorX, y + yOffset);
      cursorX += widths[ci] + extraGaps[ci];
    });
  });

  ctx.restore();
}

/** Estimate average background RGB from canvas corners */
function estimateBgColor(data: Uint8ClampedArray, w: number, h: number): [number, number, number] {
  const pts = [
    0,
    (w - 1) * 4,
    (h - 1) * w * 4,
    ((h - 1) * w + (w - 1)) * 4,
  ];
  let r = 0;
  let g = 0;
  let b = 0;
  for (const idx of pts) {
    r += data[idx];
    g += data[idx + 1];
    b += data[idx + 2];
  }
  return [Math.round(r / 4), Math.round(g / 4), Math.round(b / 4)];
}

/**
 * AURA ConnectionBreaker (Gestalt closure-inspired) adapted for CJK + Latin + Punctuation.
 * Detects actual foreground ink pixels and preferentially inserts controlled micro-gaps
 * at stroke junctions/thin bridges, preserving overall glyph silhouette for human reading
 * while fragmenting OCR connected components.
 */
function applyConnectionBreaker(
  data: Uint8ClampedArray,
  w: number,
  h: number,
  strength: number,
  gapRadius: number,
  preferJunctions: boolean,
  rng: () => number
): void {
  if (strength <= 0) return;

  const [bgR, bgG, bgB] = estimateBgColor(data, w, h);
  const bgLuma = 0.299 * bgR + 0.587 * bgG + 0.114 * bgB;
  const inkMask = new Uint8Array(w * h);

  for (let i = 0, px = 0; i < data.length; i += 4, px++) {
    const luma = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
    if (Math.abs(luma - bgLuma) > 48) {
      inkMask[px] = 1;
    }
  }

  // Candidate gap centers
  const cuts: Array<[number, number, number]> = [];
  const stride = Math.max(4, Math.round(14 - strength * 0.08));
  const prob = Math.min(0.85, strength / 115);

  for (let y = 2; y < h - 2; y += stride) {
    for (let x = 2; x < w - 2; x += stride) {
      // Jitter inside cell so gaps aren't robotic grid dots
      const cx = Math.min(w - 2, Math.max(2, x + Math.floor((rng() - 0.5) * stride * 0.8)));
      const cy = Math.min(h - 2, Math.max(2, y + Math.floor((rng() - 0.5) * stride * 0.8)));
      const idx = cy * w + cx;
      if (!inkMask[idx]) continue;

      // Count 8-neighbors that are ink + cardinal transitions (proxy for crossing/junction vs solid interior)
      const n = [
        inkMask[(cy - 1) * w + (cx - 1)],
        inkMask[(cy - 1) * w + cx],
        inkMask[(cy - 1) * w + (cx + 1)],
        inkMask[cy * w + (cx + 1)],
        inkMask[(cy + 1) * w + (cx + 1)],
        inkMask[(cy + 1) * w + cx],
        inkMask[(cy + 1) * w + (cx - 1)],
        inkMask[cy * w + (cx - 1)],
      ];
      let inkNeighbors = 0;
      let transitions = 0;
      for (let k = 0; k < 8; k++) {
        inkNeighbors += n[k];
        if (n[k] === 0 && n[(k + 1) % 8] === 1) transitions++;
      }

      // Thin bridge or stroke junction (transitions >= 2 means foreground cuts across cell!)
      const isBridgeOrJunction = transitions >= 2 || (inkNeighbors >= 3 && inkNeighbors <= 6);
      const localProb = preferJunctions
        ? isBridgeOrJunction
          ? prob * 1.15
          : prob * 0.18
        : prob * 0.85;

      if (rng() < localProb) {
        const radius = isBridgeOrJunction ? gapRadius : Math.max(1, gapRadius - 1);
        cuts.push([cx, cy, radius]);
      }
    }
  }

  // Paint micro-gaps with background color (soft feather at outer rim for nicer human closure)
  for (const [cx, cy, r] of cuts) {
    for (let dy = -r; dy <= r; dy++) {
      const py = cy + dy;
      if (py < 0 || py >= h) continue;
      for (let dx = -r; dx <= r; dx++) {
        const px = cx + dx;
        if (px < 0 || px >= w) continue;
        const dist = Math.hypot(dx, dy);
        if (dist <= r + 0.25) {
          const i = (py * w + px) * 4;
          const blend = dist <= r - 0.5 ? 1.0 : Math.max(0.35, 1 - (dist - (r - 0.5)) * 0.8);
          data[i] = clampByte(data[i] * (1 - blend) + bgR * blend);
          data[i + 1] = clampByte(data[i + 1] * (1 - blend) + bgG * blend);
          data[i + 2] = clampByte(data[i + 2] * (1 - blend) + bgB * blend);
        }
      }
    }
  }
}

/** Sample RGB with bilinear or nearest neighbor interpolation */
function samplePixel(
  src: Uint8ClampedArray,
  w: number,
  h: number,
  sx: number,
  sy: number,
  interpolation: 'bilinear' | 'nearest',
  out: [number, number, number, number]
): void {
  const cx = sx < 0 ? 0 : sx > w - 1 ? w - 1 : sx;
  const cy = sy < 0 ? 0 : sy > h - 1 ? h - 1 : sy;

  if (interpolation === 'nearest') {
    const ix = Math.round(cx);
    const iy = Math.round(cy);
    const idx = (iy * w + ix) * 4;
    out[0] = src[idx];
    out[1] = src[idx + 1];
    out[2] = src[idx + 2];
    out[3] = src[idx + 3];
    return;
  }

  const x0 = Math.floor(cx);
  const y0 = Math.floor(cy);
  const x1 = x0 + 1 < w ? x0 + 1 : x0;
  const y1 = y0 + 1 < h ? y0 + 1 : y0;
  const fx = cx - x0;
  const fy = cy - y0;

  const i00 = (y0 * w + x0) * 4;
  const i10 = (y0 * w + x1) * 4;
  const i01 = (y1 * w + x0) * 4;
  const i11 = (y1 * w + x1) * 4;

  const w00 = (1 - fx) * (1 - fy);
  const w10 = fx * (1 - fy);
  const w01 = (1 - fx) * fy;
  const w11 = fx * fy;

  out[0] = src[i00] * w00 + src[i10] * w10 + src[i01] * w01 + src[i11] * w11;
  out[1] = src[i00 + 1] * w00 + src[i10 + 1] * w10 + src[i01 + 1] * w01 + src[i11 + 1] * w11;
  out[2] = src[i00 + 2] * w00 + src[i10 + 2] * w10 + src[i01 + 2] * w01 + src[i11 + 2] * w11;
  out[3] = src[i00 + 3] * w00 + src[i10 + 3] * w10 + src[i01 + 3] * w01 + src[i11 + 3] * w11;
}

/** Apply all configured perturbations from sourceCanvas to targetCanvas */
export function applyPerturbations(
  sourceCanvas: HTMLCanvasElement,
  targetCanvas: HTMLCanvasElement,
  cfg: PerturbationConfig
): ImageData | null {
  const w = sourceCanvas.width;
  const h = sourceCanvas.height;
  if (w === 0 || h === 0) return null;

  if (targetCanvas.width !== w) targetCanvas.width = w;
  if (targetCanvas.height !== h) targetCanvas.height = h;

  const srcCtx = sourceCanvas.getContext('2d', { willReadFrequently: true });
  const dstCtx = targetCanvas.getContext('2d', { willReadFrequently: true });
  if (!srcCtx || !dstCtx) return null;

  const srcImg = srcCtx.getImageData(0, 0, w, h);
  const rng = createRng(cfg.seed);

  let workingData = new Uint8ClampedArray(srcImg.data);

  // Step 1: Draw structural overlays (decoy chars, curves, random cuts, stripe overlay)
  const hasOverlays =
    cfg.interferenceLines > 0 ||
    cfg.strokeBreaks > 0 ||
    cfg.decoyChars > 0 ||
    cfg.stripeOpacity > 0;

  if (hasOverlays) {
    const tempCanvas = document.createElement('canvas');
    tempCanvas.width = w;
    tempCanvas.height = h;
    const tCtx = tempCanvas.getContext('2d', { willReadFrequently: true });
    if (tCtx) {
      tCtx.drawImage(sourceCanvas, 0, 0);
      const [bgR, bgG, bgB] = estimateBgColor(srcImg.data, w, h);
      const isDarkBg = bgR * 0.299 + bgG * 0.587 + bgB * 0.114 < 128;

      if (cfg.decoyChars > 0) {
        const decoyPool = '0123456789ABCDEFGHJKLMNPQRSTUVWXYZ,.;:!?¥$@#%+-*/甲乙丙丁未末己已';
        tCtx.save();
        for (let i = 0; i < cfg.decoyChars; i++) {
          const ch = decoyPool[Math.floor(rng() * decoyPool.length)];
          const x = rng() * w;
          const y = rng() * h;
          const size = 14 + rng() * 26;
          const rot = (rng() - 0.5) * 1.6;
          tCtx.save();
          tCtx.translate(x, y);
          tCtx.rotate(rot);
          tCtx.font = `500 ${size}px "IBM Plex Mono", "Noto Sans SC", monospace`;
          tCtx.fillStyle = isDarkBg
            ? `rgba(226, 232, 240, ${(0.1 + rng() * 0.16).toFixed(2)})`
            : `rgba(51, 65, 85, ${(0.1 + rng() * 0.16).toFixed(2)})`;
          tCtx.fillText(ch, 0, 0);
          tCtx.restore();
        }
        tCtx.restore();
      }

      if (cfg.interferenceLines > 0) {
        tCtx.save();
        for (let i = 0; i < cfg.interferenceLines; i++) {
          const x1 = -20 + rng() * (w + 40);
          const y1 = rng() * h;
          const x2 = rng() * w;
          const y2 = rng() * h;
          const cx = rng() * w;
          const cy = rng() * h;
          tCtx.beginPath();
          tCtx.moveTo(x1, y1);
          tCtx.quadraticCurveTo(cx, cy, x2, y2);
          tCtx.lineWidth = 1.0 + rng() * 1.5;
          const alpha = 0.22 + rng() * 0.34;
          tCtx.strokeStyle = isDarkBg
            ? `rgba(226, 232, 240, ${alpha.toFixed(2)})`
            : `rgba(30, 41, 59, ${alpha.toFixed(2)})`;
          tCtx.stroke();
        }
        tCtx.restore();
      }

      if (cfg.strokeBreaks > 0) {
        tCtx.save();
        tCtx.strokeStyle = `rgb(${bgR}, ${bgG}, ${bgB})`;
        for (let i = 0; i < cfg.strokeBreaks; i++) {
          const x1 = rng() * w;
          const y1 = rng() * h;
          const len = 18 + rng() * 52;
          const angle = (rng() - 0.5) * Math.PI;
          tCtx.beginPath();
          tCtx.moveTo(x1, y1);
          tCtx.lineTo(x1 + Math.cos(angle) * len, y1 + Math.sin(angle) * len);
          tCtx.lineWidth = 1.3 + rng() * 1.6;
          tCtx.stroke();
        }
        tCtx.restore();
      }

      // AIRRI-inspired periodic semi-transparent stripe overlay
      if (cfg.stripeOpacity > 0) {
        tCtx.save();
        const period = Math.max(6, cfg.stripePeriod);
        const stripeWidth = Math.max(1.5, period * 0.35);
        tCtx.fillStyle = isDarkBg
          ? `rgba(15, 23, 42, ${cfg.stripeOpacity.toFixed(2)})`
          : `rgba(241, 245, 249, ${cfg.stripeOpacity.toFixed(2)})`;
        if (cfg.stripeAngle === 'horizontal') {
          for (let sy = 0; sy < h; sy += period) {
            tCtx.fillRect(0, sy, w, stripeWidth);
          }
        } else {
          tCtx.translate(w / 2, h / 2);
          tCtx.rotate(-Math.PI / 6);
          const diag = Math.hypot(w, h);
          for (let sx = -diag; sx < diag; sx += period) {
            tCtx.fillRect(sx, -diag, stripeWidth, diag * 2);
          }
        }
        tCtx.restore();
      }

      workingData = new Uint8ClampedArray(tCtx.getImageData(0, 0, w, h).data);
    }
  }

  // Step 2: AURA-inspired Gestalt ConnectionBreaker (runs on clean ink topology before warp)
  if (cfg.cbStrength > 0) {
    applyConnectionBreaker(
      workingData,
      w,
      h,
      cfg.cbStrength,
      cfg.cbGapRadius,
      cfg.cbPreferJunctions,
      rng
    );
  }

  // Step 3: Spatial warp + elastic distortion + RGB shift + ViT grating + pixel noise + contrast
  const outImg = dstCtx.createImageData(w, h);
  const outData = outImg.data;

  const phaseRad = (cfg.wavePhase * Math.PI) / 180;
  const omega = (cfg.waveFreq * Math.PI * 2) / 100;
  const elasticFreq = (Math.PI * 2) / Math.max(12, cfg.elasticScale);
  const ePhase1 = rng() * Math.PI * 2;
  const ePhase2 = rng() * Math.PI * 2;
  const ePhase3 = rng() * Math.PI * 2;
  const ePhase4 = rng() * Math.PI * 2;

  const amp = cfg.waveMode === 'classic_x_sin' && cfg.classicRawFormula ? 0.1 : cfg.waveAmp;
  const classicFreq = cfg.waveMode === 'classic_x_sin' && cfg.classicRawFormula ? 1.0 : omega;

  const contrastScale = cfg.contrastRatio / 100;
  const midLuma = 195;

  const hasRgbShift = cfg.rgbShiftX !== 0 || cfg.rgbShiftY !== 0;
  const hasGrating = cfg.gratingAmp > 0;
  const hasNoise = cfg.noiseEpsilon > 0;
  const gPeriod = Math.max(2, cfg.gratingPeriod);
  const gFreq = (Math.PI * 2) / gPeriod;

  const pxMain: [number, number, number, number] = [0, 0, 0, 255];
  const pxR: [number, number, number, number] = [0, 0, 0, 255];
  const pxB: [number, number, number, number] = [0, 0, 0, 255];

  for (let y = 0; y < h; y++) {
    const rowSinH =
      cfg.waveMode === 'horizontal' || cfg.waveMode === 'dual' ? amp * Math.sin(omega * y + phaseRad) : 0;
    const eySin1 = cfg.elasticAmp > 0 ? Math.sin(elasticFreq * y + ePhase2) : 0;
    const eySin2 = cfg.elasticAmp > 0 ? Math.cos(elasticFreq * 1.37 * y + ePhase4) : 0;

    for (let x = 0; x < w; x++) {
      let sx = x;
      let sy = y;

      if (cfg.waveMode === 'classic_x_sin') {
        sx = x + amp * Math.sin(classicFreq * x + phaseRad);
      } else if (cfg.waveMode === 'horizontal') {
        sx = x + rowSinH;
      } else if (cfg.waveMode === 'vertical') {
        sy = y + amp * Math.sin(omega * x + phaseRad);
      } else if (cfg.waveMode === 'dual') {
        sx = x + rowSinH;
        sy = y + amp * Math.sin(omega * x + phaseRad * 0.7 + 0.9);
      }

      if (cfg.elasticAmp > 0) {
        const ex1 = Math.sin(elasticFreq * x + ePhase1);
        const ex2 = Math.cos(elasticFreq * 1.29 * x + ePhase3);
        sx += cfg.elasticAmp * 0.55 * (ex1 * eySin1 + 0.6 * ex2);
        sy += cfg.elasticAmp * 0.55 * (ex2 * eySin2 + 0.6 * eySin1);
      }

      samplePixel(workingData, w, h, sx, sy, cfg.interpolation, pxMain);
      let r = pxMain[0];
      let g = pxMain[1];
      let b = pxMain[2];

      if (hasRgbShift) {
        samplePixel(workingData, w, h, sx + cfg.rgbShiftX, sy + cfg.rgbShiftY, cfg.interpolation, pxR);
        samplePixel(workingData, w, h, sx - cfg.rgbShiftX, sy - cfg.rgbShiftY, cfg.interpolation, pxB);
        r = pxR[0];
        b = pxB[2];
      }

      if (contrastScale < 1) {
        r = midLuma + (r - midLuma) * contrastScale;
        g = midLuma + (g - midLuma) * contrastScale;
        b = midLuma + (b - midLuma) * contrastScale;
      }

      if (hasGrating) {
        let waveVal = 0;
        if (cfg.gratingMode === 'checker') {
          waveVal = Math.sin(gFreq * x) * Math.sin(gFreq * y);
        } else if (cfg.gratingMode === 'stripes_h') {
          waveVal = Math.sin(gFreq * y);
        } else if (cfg.gratingMode === 'stripes_v') {
          waveVal = Math.sin(gFreq * x);
        } else {
          waveVal = Math.sin(gFreq * (x + y) * 0.7071);
        }
        const delta = waveVal * cfg.gratingAmp;
        r += delta;
        g += delta;
        b += delta;
      }

      if (hasNoise) {
        const n =
          cfg.noiseKind === 'uniform'
            ? (rng() * 2 - 1) * cfg.noiseEpsilon
            : ((rng() + rng() + rng() - 1.5) / 1.5) * cfg.noiseEpsilon;
        r += n;
        g += n;
        b += n;
      }

      const idx = (y * w + x) * 4;
      outData[idx] = clampByte(r);
      outData[idx + 1] = clampByte(g);
      outData[idx + 2] = clampByte(b);
      outData[idx + 3] = 255;
    }
  }

  dstCtx.putImageData(outImg, 0, 0);
  return outImg;
}

/** 3x3 box denoise / smoothing */
function applyBoxDenoise(data: Uint8ClampedArray, w: number, h: number): Uint8ClampedArray {
  const out = new Uint8ClampedArray(data.length);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      let r = 0;
      let g = 0;
      let b = 0;
      let count = 0;
      for (let dy = -1; dy <= 1; dy++) {
        const py = y + dy;
        if (py < 0 || py >= h) continue;
        for (let dx = -1; dx <= 1; dx++) {
          const px = x + dx;
          if (px < 0 || px >= w) continue;
          const idx = (py * w + px) * 4;
          r += data[idx];
          g += data[idx + 1];
          b += data[idx + 2];
          count++;
        }
      }
      const o = (y * w + x) * 4;
      out[o] = Math.round(r / count);
      out[o + 1] = Math.round(g / count);
      out[o + 2] = Math.round(b / count);
      out[o + 3] = 255;
    }
  }
  return out;
}

/** 3x3 sharpening kernel */
function applySharpen(data: Uint8ClampedArray, w: number, h: number): Uint8ClampedArray {
  const out = new Uint8ClampedArray(data.length);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const cIdx = (y * w + x) * 4;
      if (y === 0 || y === h - 1 || x === 0 || x === w - 1) {
        out[cIdx] = data[cIdx];
        out[cIdx + 1] = data[cIdx + 1];
        out[cIdx + 2] = data[cIdx + 2];
        out[cIdx + 3] = 255;
        continue;
      }
      const up = ((y - 1) * w + x) * 4;
      const dn = ((y + 1) * w + x) * 4;
      const lf = (y * w + (x - 1)) * 4;
      const rt = (y * w + (x + 1)) * 4;
      out[cIdx] = clampByte(5 * data[cIdx] - data[up] - data[dn] - data[lf] - data[rt]);
      out[cIdx + 1] = clampByte(5 * data[cIdx + 1] - data[up + 1] - data[dn + 1] - data[lf + 1] - data[rt + 1]);
      out[cIdx + 2] = clampByte(5 * data[cIdx + 2] - data[up + 2] - data[dn + 2] - data[lf + 2] - data[rt + 2]);
      out[cIdx + 3] = 255;
    }
  }
  return out;
}

/** Otsu-based global grayscale binarization (classic OCR preprocessing red-team check) */
function applyOtsuBinarize(data: Uint8ClampedArray, w: number, h: number): Uint8ClampedArray {
  const n = w * h;
  const hist = new Uint32Array(256);
  const luma = new Uint8Array(n);

  for (let i = 0, p = 0; i < data.length; i += 4, p++) {
    const l = Math.round(0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2]);
    luma[p] = l;
    hist[l]++;
  }

  let sum = 0;
  for (let t = 0; t < 256; t++) sum += t * hist[t];

  let sumB = 0;
  let wB = 0;
  let maxVar = -1;
  let threshold = 128;

  for (let t = 0; t < 256; t++) {
    wB += hist[t];
    if (wB === 0) continue;
    const wF = n - wB;
    if (wF === 0) break;
    sumB += t * hist[t];
    const mB = sumB / wB;
    const mF = (sum - sumB) / wF;
    const betweenVar = wB * wF * (mB - mF) * (mB - mF);
    if (betweenVar > maxVar) {
      maxVar = betweenVar;
      threshold = t;
    }
  }

  const out = new Uint8ClampedArray(data.length);
  for (let i = 0, p = 0; i < data.length; i += 4, p++) {
    const val = luma[p] > threshold ? 255 : 0;
    out[i] = val;
    out[i + 1] = val;
    out[i + 2] = val;
    out[i + 3] = 255;
  }
  return out;
}

/** Optional simulation of platform resize + JPEG + Red-Team OCR preprocessing */
export async function simulateRedTeamPipeline(
  inputCanvas: HTMLCanvasElement,
  cfg: PerturbationConfig
): Promise<HTMLCanvasElement> {
  let working = inputCanvas;

  // 1. Platform downscale + JPEG compression
  if (cfg.simulatePlatformPipeline) {
    const w = inputCanvas.width;
    const h = inputCanvas.height;
    const scale = Math.max(0.25, Math.min(1, cfg.simDownscale / 100));
    const sw = Math.max(64, Math.round(w * scale));
    const sh = Math.max(64, Math.round(h * scale));

    const smallCanvas = document.createElement('canvas');
    smallCanvas.width = sw;
    smallCanvas.height = sh;
    const sCtx = smallCanvas.getContext('2d');
    if (sCtx) {
      sCtx.imageSmoothingEnabled = true;
      sCtx.imageSmoothingQuality = 'high';
      sCtx.drawImage(inputCanvas, 0, 0, sw, sh);
    }

    const dataUrl = smallCanvas.toDataURL('image/jpeg', Math.max(0.15, Math.min(0.99, cfg.simJpegQuality / 100)));

    working = await new Promise<HTMLCanvasElement>((resolve) => {
      const img = new Image();
      img.onload = () => {
        const out = document.createElement('canvas');
        out.width = w;
        out.height = h;
        const oCtx = out.getContext('2d');
        if (oCtx) {
          oCtx.imageSmoothingEnabled = true;
          oCtx.imageSmoothingQuality = 'high';
          oCtx.drawImage(img, 0, 0, w, h);
        }
        resolve(out);
      };
      img.onerror = () => resolve(inputCanvas);
      img.src = dataUrl;
    });
  }

  // 2. Red-team cleanup kernels (denoise, sharpen, Otsu binarization)
  if (cfg.simDenoise || cfg.simSharpen || cfg.simGrayBinarize) {
    const out = document.createElement('canvas');
    out.width = working.width;
    out.height = working.height;
    const ctx = out.getContext('2d', { willReadFrequently: true });
    if (ctx) {
      ctx.drawImage(working, 0, 0);
      const img = ctx.getImageData(0, 0, out.width, out.height);
      let d: Uint8ClampedArray = img.data;
      if (cfg.simDenoise) d = applyBoxDenoise(d, out.width, out.height);
      if (cfg.simSharpen) d = applySharpen(d, out.width, out.height);
      if (cfg.simGrayBinarize) d = applyOtsuBinarize(d, out.width, out.height);
      const finalImg = new ImageData(new Uint8ClampedArray(d), out.width, out.height);
      ctx.putImageData(finalImg, 0, 0);
      return out;
    }
  }

  return working;
}

/** Render amplified pixel difference heatmap onto target canvas */
export function renderDiffHeatmap(
  sourceCanvas: HTMLCanvasElement,
  perturbedCanvas: HTMLCanvasElement,
  diffCanvas: HTMLCanvasElement,
  gain = 6
): void {
  const w = sourceCanvas.width;
  const h = sourceCanvas.height;
  if (diffCanvas.width !== w) diffCanvas.width = w;
  if (diffCanvas.height !== h) diffCanvas.height = h;

  const sCtx = sourceCanvas.getContext('2d', { willReadFrequently: true });
  const pCtx = perturbedCanvas.getContext('2d', { willReadFrequently: true });
  const dCtx = diffCanvas.getContext('2d');
  if (!sCtx || !pCtx || !dCtx) return;

  const s = sCtx.getImageData(0, 0, w, h).data;
  const p = pCtx.getImageData(0, 0, w, h).data;
  const out = dCtx.createImageData(w, h);
  const d = out.data;

  for (let i = 0; i < s.length; i += 4) {
    const dr = Math.abs(p[i] - s[i]);
    const dg = Math.abs(p[i + 1] - s[i + 1]);
    const db = Math.abs(p[i + 2] - s[i + 2]);
    const mag = Math.min(255, ((dr + dg + db) / 3) * gain);

    if (mag < 2) {
      d[i] = 15;
      d[i + 1] = 23;
      d[i + 2] = 42;
    } else if (mag < 100) {
      const t = mag / 100;
      d[i] = Math.round(15 + t * 14);
      d[i + 1] = Math.round(23 + t * 115);
      d[i + 2] = Math.round(42 + t * 195);
    } else if (mag < 190) {
      const t = (mag - 100) / 90;
      d[i] = Math.round(29 + t * 216);
      d[i + 1] = Math.round(138 + t * 20);
      d[i + 2] = Math.round(237 - t * 210);
    } else {
      const t = (mag - 190) / 65;
      d[i] = 245;
      d[i + 1] = Math.round(158 + t * 88);
      d[i + 2] = Math.round(27 + t * 195);
    }
    d[i + 3] = 255;
  }

  dCtx.putImageData(out, 0, 0);
}

/** Real pixel-level PSNR, SSIM (8x8 luminance blocks), L-inf, MAD */
export function computeImageMetrics(
  sourceCanvas: HTMLCanvasElement,
  perturbedCanvas: HTMLCanvasElement
): ImageMetrics {
  const w = sourceCanvas.width;
  const h = sourceCanvas.height;
  const sCtx = sourceCanvas.getContext('2d', { willReadFrequently: true });
  const pCtx = perturbedCanvas.getContext('2d', { willReadFrequently: true });
  if (!sCtx || !pCtx || w === 0 || h === 0) {
    return { psnrDb: null, ssim: 1, linf: 0, mad: 0, width: w, height: h, approxChangedPct: 0 };
  }

  const s = sCtx.getImageData(0, 0, w, h).data;
  const p = pCtx.getImageData(0, 0, w, h).data;
  const numPixels = w * h;

  let mseSum = 0;
  let madSum = 0;
  let linf = 0;
  let changed = 0;

  const lumS = new Float32Array(numPixels);
  const lumP = new Float32Array(numPixels);

  for (let i = 0, px = 0; i < s.length; i += 4, px++) {
    const dr = p[i] - s[i];
    const dg = p[i + 1] - s[i + 1];
    const db = p[i + 2] - s[i + 2];

    const adr = Math.abs(dr);
    const adg = Math.abs(dg);
    const adb = Math.abs(db);
    const localMax = Math.max(adr, adg, adb);
    if (localMax > linf) linf = localMax;
    if (localMax > 3) changed++;

    mseSum += dr * dr + dg * dg + db * db;
    madSum += adr + adg + adb;

    lumS[px] = 0.299 * s[i] + 0.587 * s[i + 1] + 0.114 * s[i + 2];
    lumP[px] = 0.299 * p[i] + 0.587 * p[i + 1] + 0.114 * p[i + 2];
  }

  const mse = mseSum / (numPixels * 3);
  const mad = madSum / (numPixels * 3);
  const psnrDb = mse === 0 ? null : 10 * Math.log10((255 * 255) / mse);

  const c1 = (0.01 * 255) ** 2;
  const c2 = (0.03 * 255) ** 2;
  const win = 8;
  let ssimSum = 0;
  let winCount = 0;

  for (let by = 0; by + win <= h; by += win) {
    for (let bx = 0; bx + win <= w; bx += win) {
      let meanS = 0;
      let meanP = 0;
      const n = win * win;
      for (let dy = 0; dy < win; dy++) {
        const row = (by + dy) * w + bx;
        for (let dx = 0; dx < win; dx++) {
          meanS += lumS[row + dx];
          meanP += lumP[row + dx];
        }
      }
      meanS /= n;
      meanP /= n;

      let varS = 0;
      let varP = 0;
      let cov = 0;
      for (let dy = 0; dy < win; dy++) {
        const row = (by + dy) * w + bx;
        for (let dx = 0; dx < win; dx++) {
          const ds = lumS[row + dx] - meanS;
          const dp = lumP[row + dx] - meanP;
          varS += ds * ds;
          varP += dp * dp;
          cov += ds * dp;
        }
      }
      varS /= n - 1;
      varP /= n - 1;
      cov /= n - 1;

      const num = (2 * meanS * meanP + c1) * (2 * cov + c2);
      const den = (meanS * meanS + meanP * meanP + c1) * (varS + varP + c2);
      ssimSum += den === 0 ? 1 : num / den;
      winCount++;
    }
  }

  const ssim = winCount > 0 ? Math.max(0, Math.min(1, ssimSum / winCount)) : 1;

  return {
    psnrDb,
    ssim,
    linf,
    mad,
    width: w,
    height: h,
    approxChangedPct: (changed / numPixels) * 100,
  };
}

function levenshtein(ref: string[], hyp: string[]): number {
  if (ref.length === 0) return hyp.length;
  const dp: number[] = Array.from({ length: hyp.length + 1 }, (_, j) => j);
  for (let i = 1; i <= ref.length; i++) {
    let prev = dp[0];
    dp[0] = i;
    for (let j = 1; j <= hyp.length; j++) {
      const temp = dp[j];
      const cost = ref[i - 1] === hyp[j - 1] ? 0 : 1;
      dp[j] = Math.min(dp[j] + 1, dp[j - 1] + 1, prev + cost);
      prev = temp;
    }
  }
  return dp[hyp.length];
}

/** Check whether a character is punctuation or special symbol (CJK + ASCII + math/currency) */
export function isPunctOrSymbol(ch: string): boolean {
  return !/[\p{L}\p{N}\s]/u.test(ch);
}

/** Basic Character Error Rate (%) preserving punctuation & optionally case */
export function computeCER(reference: string, hypothesis: string, strict = true): number {
  const norm = (str: string) => {
    const cleaned = str.replace(/\[无法识别\]/g, '').replace(/\s+/g, '').trim();
    return strict ? cleaned : cleaned.toLowerCase();
  };
  const ref = Array.from(norm(reference));
  const hyp = Array.from(norm(hypothesis));
  if (ref.length === 0) return hyp.length === 0 ? 0 : 100;
  return Math.round((levenshtein(ref, hyp) / ref.length) * 1000) / 10;
}

/**
 * Detailed faithfulness evaluator inspired by FaithC4 / DoVLMsRead.
 * Separates overall CER, punctuation/symbol-specific CER, and silent Rewrite Rate
 * (when the rendered image intentionally contains confusable glyphs vs a canonical string).
 */
export function computeFaithfulnessMetrics(
  renderedRef: string,
  hypothesis: string,
  canonicalRef?: string,
  strict = true
): FaithfulnessMetrics {
  const norm = (str: string) => {
    const cleaned = str.replace(/\[无法识别\]/g, '').replace(/\s+/g, '').trim();
    return strict ? cleaned : cleaned.toLowerCase();
  };

  const refChars = Array.from(norm(renderedRef));
  const hypChars = Array.from(norm(hypothesis));
  const cer = refChars.length === 0 ? (hypChars.length === 0 ? 0 : 100) : Math.round((levenshtein(refChars, hypChars) / refChars.length) * 1000) / 10;

  // Symbol / punctuation-only sequence CER
  const refSyms = refChars.filter(isPunctOrSymbol);
  const hypSyms = hypChars.filter(isPunctOrSymbol);
  const symbolCer =
    refSyms.length > 0 ? Math.round((levenshtein(refSyms, hypSyms) / refSyms.length) * 1000) / 10 : null;

  // FaithC4 Rewrite Rate check (compare canonical vs rendered diffs against hypothesis)
  let rewriteCount = 0;
  let alteredPositions = 0;
  let rewriteRate: number | null = null;

  if (canonicalRef && canonicalRef.trim().length > 0) {
    const canChars = Array.from(norm(canonicalRef));
    const minLen = Math.min(refChars.length, canChars.length);
    for (let i = 0; i < minLen; i++) {
      if (refChars[i] !== canChars[i]) {
        alteredPositions++;
        // Check if hypothesis reverted to canonical glyph at or near this position
        if (hypChars[i] === canChars[i]) {
          rewriteCount++;
        } else {
          // Small window tolerance (+/- 2) if earlier insertion/deletion shifted index
          for (let offset = -2; offset <= 2; offset++) {
            const j = i + offset;
            if (j >= 0 && j < hypChars.length && hypChars[j] === canChars[i] && hypChars[j] !== refChars[i]) {
              rewriteCount++;
              break;
            }
          }
        }
      }
    }
    rewriteRate =
      alteredPositions > 0 ? Math.round((rewriteCount / alteredPositions) * 1000) / 10 : null;
  }

  return {
    cer,
    symbolCer,
    symbolCount: refSyms.length,
    rewriteRate,
    rewriteCount,
    alteredPositions,
    casePunctNote: strict ? '严格区分大小写与全半角标点' : '忽略大小写（仍保留标点）',
  };
}

/** Human-readable mathematical formula & active pipeline summary */
export function formatFormulaSummary(cfg: PerturbationConfig): { xEq: string; yEq: string; shortLabel: string } {
  const amp = cfg.waveMode === 'classic_x_sin' && cfg.classicRawFormula ? 0.1 : cfg.waveAmp;
  const omega =
    cfg.waveMode === 'classic_x_sin' && cfg.classicRawFormula
      ? '1.00'
      : ((cfg.waveFreq * Math.PI * 2) / 100).toFixed(3);
  const phase = cfg.wavePhase !== 0 ? ` + ${((cfg.wavePhase * Math.PI) / 180).toFixed(2)}` : '';

  let xEq = "x' = x";
  let yEq = "y' = y";

  if (cfg.waveMode === 'classic_x_sin') {
    xEq = `x' = x + ${amp.toFixed(cfg.classicRawFormula ? 1 : 2)}·sin(${omega}x${phase})`;
  } else if (cfg.waveMode === 'horizontal') {
    xEq = `x' = x + ${amp.toFixed(1)}·sin(${omega}y${phase})`;
  } else if (cfg.waveMode === 'vertical') {
    yEq = `y' = y + ${amp.toFixed(1)}·sin(${omega}x${phase})`;
  } else if (cfg.waveMode === 'dual') {
    xEq = `x' = x + ${amp.toFixed(1)}·sin(${omega}y${phase})`;
    yEq = `y' = y + ${amp.toFixed(1)}·sin(${omega}x + 0.90)`;
  }

  const shortParts: string[] = [];
  if (cfg.waveMode !== 'none') {
    shortParts.push(
      cfg.waveMode === 'classic_x_sin' && cfg.classicRawFormula
        ? 'x+0.1·sin(x)'
        : `${cfg.waveMode}(A=${amp.toFixed(1)})`
    );
  }
  if (cfg.cbStrength > 0) shortParts.push(`CB=${cfg.cbStrength}(r=${cfg.cbGapRadius})`);
  if (cfg.stripeOpacity > 0) shortParts.push(`Stripe=${Math.round(cfg.stripeOpacity * 100)}%`);
  if (cfg.elasticAmp > 0) shortParts.push(`Elastic=${cfg.elasticAmp.toFixed(1)}px`);
  if (cfg.gratingAmp > 0) shortParts.push(`Patch=${cfg.gratingPeriod}px(±${cfg.gratingAmp})`);
  if (cfg.noiseEpsilon > 0) shortParts.push(`ε=${cfg.noiseEpsilon}/255`);
  if (cfg.rgbShiftX > 0 || cfg.rgbShiftY > 0) shortParts.push(`RGB=(${cfg.rgbShiftX},${cfg.rgbShiftY})`);
  if (cfg.interferenceLines > 0) shortParts.push(`Lines=${cfg.interferenceLines}`);
  if (cfg.strokeBreaks > 0) shortParts.push(`Cuts=${cfg.strokeBreaks}`);
  if (cfg.simGrayBinarize) shortParts.push('Otsu二值化');
  if (cfg.simDenoise) shortParts.push('去噪');
  if (cfg.simSharpen) shortParts.push('锐化');

  return {
    xEq,
    yEq,
    shortLabel: shortParts.length ? shortParts.join(' · ') : '无扰动基准',
  };
}

/** Generate ready-to-run Python (OpenCV + NumPy) script matching current parameters */
export function generatePythonScript(cfg: PerturbationConfig): string {
  const amp = cfg.waveMode === 'classic_x_sin' && cfg.classicRawFormula ? 0.1 : cfg.waveAmp;
  const omega =
    cfg.waveMode === 'classic_x_sin' && cfg.classicRawFormula
      ? 1.0
      : Number(((cfg.waveFreq * Math.PI * 2) / 100).toFixed(4));
  const phaseRad = Number(((cfg.wavePhase * Math.PI) / 180).toFixed(4));

  let warpLines = `map_x = xx.copy()\nmap_y = yy.copy()`;
  if (cfg.waveMode === 'classic_x_sin') {
    warpLines = `map_x = xx + ${amp} * np.sin(${omega} * xx + ${phaseRad})\nmap_y = yy.copy()`;
  } else if (cfg.waveMode === 'horizontal') {
    warpLines = `map_x = xx + ${amp} * np.sin(${omega} * yy + ${phaseRad})\nmap_y = yy.copy()`;
  } else if (cfg.waveMode === 'vertical') {
    warpLines = `map_x = xx.copy()\nmap_y = yy + ${amp} * np.sin(${omega} * xx + ${phaseRad})`;
  } else if (cfg.waveMode === 'dual') {
    warpLines = `map_x = xx + ${amp} * np.sin(${omega} * yy + ${phaseRad})\nmap_y = yy + ${amp} * np.sin(${omega} * xx + ${(phaseRad * 0.7 + 0.9).toFixed(4)})`;
  }

  return `import cv2
import numpy as np

# WaveShield Lab 导出参数复现脚本 (OpenCV + NumPy)
def apply_waveshield(input_path: str, output_path: str):
    img = cv2.imread(input_path)
    h, w = img.shape[:2]
    rng = np.random.default_rng(seed=${cfg.seed})

    ${cfg.cbStrength > 0 ? `# 1. AURA ConnectionBreaker 拓扑微断笔 (strength=${cfg.cbStrength}, radius=${cfg.cbGapRadius})
    gray = cv2.cvtColor(img, cv2.COLOR_BGR2GRAY)
    bg_color = np.median(np.vstack([img[0, :], img[-1, :]]), axis=0).astype(np.uint8)
    ink = np.abs(gray.astype(np.int16) - int(np.median(gray[0, :]))) > 48
    stride = max(4, round(14 - ${cfg.cbStrength} * 0.08))
    prob = min(0.85, ${cfg.cbStrength} / 115.0)
    for y in range(2, h - 2, stride):
        for x in range(2, w - 2, stride):
            if ink[y, x] and rng.random() < prob:
                cv2.circle(img, (x, y), ${cfg.cbGapRadius}, bg_color.tolist(), -1)` : '# 1. 未启用 ConnectionBreaker 微断笔'}

    ${cfg.stripeOpacity > 0 ? `# 2. AIRRI 风格半透明条纹遮罩 (opacity=${cfg.stripeOpacity}, period=${cfg.stripePeriod}px)
    overlay = img.copy()
    for sy in range(0, h, ${Math.max(6, cfg.stripePeriod)}):
        cv2.rectangle(overlay, (0, sy), (w, sy + max(1, int(${cfg.stripePeriod} * 0.35))), (241, 245, 249), -1)
    img = cv2.addWeighted(overlay, ${cfg.stripeOpacity}, img, 1 - ${cfg.stripeOpacity}, 0)` : '# 2. 未启用条纹遮罩'}

    # 3. 正弦波纹坐标映射
    xx, yy = np.meshgrid(np.arange(w, dtype=np.float32), np.arange(h, dtype=np.float32))
    ${warpLines.replace('\n', '\n    ')}
    interp = ${cfg.interpolation === 'nearest' ? 'cv2.INTER_NEAREST' : 'cv2.INTER_LINEAR'}
    out = cv2.remap(img, map_x.astype(np.float32), map_y.astype(np.float32), interpolation=interp, borderMode=cv2.BORDER_REPLICATE)

    ${cfg.rgbShiftX > 0 || cfg.rgbShiftY > 0 ? `# 4. RGB 通道偏移 (OpenCV BGR 顺序)
    b, g, r = cv2.split(out)
    r = np.roll(np.roll(r, -${cfg.rgbShiftX}, axis=1), -${cfg.rgbShiftY}, axis=0)
    b = np.roll(np.roll(b, ${cfg.rgbShiftX}, axis=1), ${cfg.rgbShiftY}, axis=0)
    out = cv2.merge([b, g, r])` : '# 4. 未启用 RGB 通道偏移'}

    out_f = out.astype(np.float32)

    ${cfg.gratingAmp > 0 ? `# 5. ViT Patch 周期高频光栅 (period=${cfg.gratingPeriod}px, amp=${cfg.gratingAmp})
    gf = 2 * np.pi / ${cfg.gratingPeriod}
    grating = np.sin(gf * xx) * np.sin(gf * yy) * ${cfg.gratingAmp}
    out_f += grating[:, :, None]` : '# 5. 未启用周期高频光栅'}

    ${cfg.noiseEpsilon > 0 ? `# 6. L-inf 有界像素噪声 (epsilon=${cfg.noiseEpsilon}/255)
    out_f += rng.uniform(-${cfg.noiseEpsilon}, ${cfg.noiseEpsilon}, size=out_f.shape)` : '# 6. 未启用加性像素噪声'}

    out = np.clip(out_f, 0, 255).astype(np.uint8)
    ${cfg.simDenoise ? 'out = cv2.blur(out, (3, 3))  # 红队模拟：均值去噪' : ''}
    ${cfg.simGrayBinarize ? '_, out = cv2.threshold(cv2.cvtColor(out, cv2.COLOR_BGR2GRAY), 0, 255, cv2.THRESH_BINARY + cv2.THRESH_OTSU)  # 红队模拟：Otsu 二值化' : ''}
    cv2.imwrite(output_path, out)

if __name__ == "__main__":
    apply_waveshield("input.png", "output_perturbed.png")
`;
}
