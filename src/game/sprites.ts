import { BotEntity, CropId, TileData } from './types';

export const TILE = 16;
export const SKY_H = 34;

function px(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  color: string
) {
  ctx.fillStyle = color;
  ctx.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h));
}

export function lerpColor(hexA: string, hexB: string, t: number): string {
  const a = parseInt(hexA.slice(1), 16);
  const b = parseInt(hexB.slice(1), 16);
  const ar = (a >> 16) & 255;
  const ag = (a >> 8) & 255;
  const ab = a & 255;
  const br = (b >> 16) & 255;
  const bg = (b >> 8) & 255;
  const bb = b & 255;
  const r = Math.round(ar + (br - ar) * t);
  const g = Math.round(ag + (bg - ag) * t);
  const bl = Math.round(ab + (bb - ab) * t);
  return `rgb(${r},${g},${bl})`;
}

export function getDayColors(dayTime: number) {
  // dayTime in [0, 1): 0-0.55 sunny day, 0.55-0.78 golden sunset, 0.78-0.92 cozy dusk, 0.92-1.0 dawn
  if (dayTime < 0.55) {
    return {
      skyTop: '#8cc9e8',
      skyBot: '#d9f0e1',
      hillFar: '#93c497',
      hillNear: '#79b37d',
      duskAlpha: 0,
      isDusk: false,
      label: { zh: '暖阳午后', en: 'Sunny Afternoon' },
    };
  }
  if (dayTime < 0.78) {
    const t = (dayTime - 0.55) / 0.23;
    return {
      skyTop: lerpColor('#8cc9e8', '#e38c67', t),
      skyBot: lerpColor('#d9f0e1', '#f7cf86', t),
      hillFar: lerpColor('#93c497', '#9b9d72', t),
      hillNear: lerpColor('#79b37d', '#7c8c5e', t),
      duskAlpha: t * 0.14,
      isDusk: t > 0.55,
      label: { zh: '黄金下班时', en: 'Golden Hour' },
    };
  }
  if (dayTime < 0.92) {
    const t = (dayTime - 0.78) / 0.14;
    return {
      skyTop: lerpColor('#e38c67', '#45517a', t),
      skyBot: lerpColor('#f7cf86', '#8d748d', t),
      hillFar: lerpColor('#9b9d72', '#526068', t),
      hillNear: lerpColor('#7c8c5e', '#465854', t),
      duskAlpha: 0.14 + t * 0.18,
      isDusk: true,
      label: { zh: '治愈夜灯', en: 'Cozy Dusk' },
    };
  }
  const t = (dayTime - 0.92) / 0.08;
  return {
    skyTop: lerpColor('#45517a', '#8cc9e8', t),
    skyBot: lerpColor('#8d748d', '#d9f0e1', t),
    hillFar: lerpColor('#526068', '#93c497', t),
    hillNear: lerpColor('#465854', '#79b37d', t),
    duskAlpha: 0.32 * (1 - t),
    isDusk: t < 0.5,
    label: { zh: '清晨打卡', en: 'Morning Dew' },
  };
}

export function drawBackdrop(
  ctx: CanvasRenderingContext2D,
  viewW: number,
  camX: number,
  time: number,
  dayTime: number
) {
  const colors = getDayColors(dayTime);

  // Sky bands (pixel gradient)
  px(ctx, 0, 0, viewW, 12, colors.skyTop);
  px(ctx, 0, 12, viewW, 10, lerpColor(colors.skyTop, colors.skyBot, 0.5));
  px(ctx, 0, 22, viewW, SKY_H - 22, colors.skyBot);

  // Soft pixel sun / moon
  const sunX = (viewW * 0.78 - camX * 0.05) % (viewW + 40);
  const sunY = colors.isDusk ? 11 : 9;
  px(ctx, sunX - 3, sunY - 3, 7, 7, colors.isDusk ? '#fff3c4' : '#fff5b8');
  px(ctx, sunX - 2, sunY - 4, 5, 9, colors.isDusk ? '#ffeaa0' : '#ffef99');

  // Drifting pixel clouds
  for (let i = 0; i < 8; i++) {
    const cx = (((i * 92 + time * (2.2 + (i % 3) * 0.6) - camX * 0.12) % (viewW + 80)) + viewW + 80) % (viewW + 80) - 40;
    const cy = 5 + (i % 3) * 5;
    const cloudCol = colors.isDusk ? '#d5c7cf' : '#ffffff';
    const cloudShade = colors.isDusk ? '#b7a6b6' : '#e6f0ec';
    px(ctx, cx, cy + 2, 16, 3, cloudShade);
    px(ctx, cx + 1, cy + 1, 14, 3, cloudCol);
    px(ctx, cx + 4, cy - 1, 7, 3, cloudCol);
  }

  // Far rolling hills (parallax)
  for (let x = 0; x < viewW; x += 2) {
    const wx = x + camX * 0.25;
    const h = Math.round(7 + Math.sin(wx * 0.03) * 3 + Math.cos(wx * 0.015) * 2);
    px(ctx, x, SKY_H - h - 5, 2, h + 5, colors.hillFar);
  }

  // Distant windmills on hills
  for (let i = 0; i < 5; i++) {
    const wx = Math.round(i * 140 + 48 - camX * 0.35);
    if (wx < -20 || wx > viewW + 20) continue;
    const wy = SKY_H - 13;
    // tower
    px(ctx, wx, wy, 4, 8, '#d9cfc1');
    px(ctx, wx + 1, wy - 1, 2, 2, '#b85c4b');
    // spinning blades
    const ang = time * 1.4 + i;
    const cx = wx + 2;
    const cy = wy + 1;
    for (let b = 0; b < 4; b++) {
      const a = ang + (b * Math.PI) / 2;
      for (let r = 1; r <= 5; r++) {
        px(ctx, cx + Math.cos(a) * r, cy + Math.sin(a) * r, 1, 1, '#f4efe6');
      }
    }
  }

  // Near rolling hills
  for (let x = 0; x < viewW; x += 2) {
    const wx = x + camX * 0.45;
    const h = Math.round(5 + Math.sin(wx * 0.045 + 1.5) * 2);
    px(ctx, x, SKY_H - h - 2, 2, h + 2, colors.hillNear);
  }

  // Back wooden picket fence along the grass border
  const startPost = Math.floor(camX / 12) * 12;
  for (let wx = startPost - 12; wx < camX + viewW + 16; wx += 12) {
    const sx = Math.round(wx - camX);
    // rails
    px(ctx, sx, SKY_H - 5, 12, 1, '#9d6b43');
    px(ctx, sx, SKY_H - 2, 12, 1, '#845633');
    // post
    px(ctx, sx, SKY_H - 7, 2, 7, '#b57e50');
    px(ctx, sx, SKY_H - 7, 1, 7, '#c99364');
  }

  // Cozy pixel trees & bushes peeking behind the fence across the valley
  for (let i = 0; i < 16; i++) {
    const tx = Math.round(i * 54 + 18 - camX);
    if (tx < -24 || tx > viewW + 24) continue;
    // Skip right behind the cottage
    if (i === 1) continue;
    const isPine = i % 2 === 0;
    if (isPine) {
      px(ctx, tx + 4, SKY_H - 9, 2, 4, '#6e472b');
      px(ctx, tx + 1, SKY_H - 13, 8, 5, '#467d47');
      px(ctx, tx + 2, SKY_H - 17, 6, 4, '#569454');
      px(ctx, tx + 4, SKY_H - 20, 2, 3, '#68ab62');
    } else {
      px(ctx, tx + 4, SKY_H - 9, 3, 4, '#7d5030');
      px(ctx, tx, SKY_H - 16, 11, 8, '#538f4c');
      px(ctx, tx + 2, SKY_H - 18, 7, 5, '#6eb05d');
      if (i % 3 === 0) {
        px(ctx, tx + 3, SKY_H - 14, 1, 1, '#ff9980');
        px(ctx, tx + 7, SKY_H - 12, 1, 1, '#ff9980');
      }
    }
  }
}

export function drawGrassTile(
  ctx: CanvasRenderingContext2D,
  sx: number,
  sy: number,
  tile: TileData,
  time: number
) {
  const alt = (tile.col + tile.row) % 2 === 0;
  px(ctx, sx, sy, TILE, TILE, alt ? '#85be6b' : '#7eb765');

  // Subtle grass tufts / wildflowers
  if (tile.variant % 7 === 0) {
    px(ctx, sx + 3, sy + 5, 1, 2, '#6ca354');
    px(ctx, sx + 4, sy + 6, 1, 1, '#6ca354');
  } else if (tile.variant % 11 === 0) {
    const sway = Math.sin(time * 2 + tile.col) > 0.3 ? 1 : 0;
    px(ctx, sx + 10, sy + 11, 1, 2, '#5c9145');
    px(ctx, sx + 10 + sway, sy + 10, 1, 1, tile.variant % 2 === 0 ? '#fff29c' : '#ffd1dc');
  } else if (tile.variant % 13 === 0) {
    px(ctx, sx + 6, sy + 12, 2, 1, '#95cc7a');
  }
}

export function drawCottage(
  ctx: CanvasRenderingContext2D,
  sx: number,
  sy: number,
  time: number,
  isDusk: boolean
) {
  // Cottage occupies a 2x2 footprint visually anchored on its top-left tile
  const baseX = sx;
  const baseY = sy - 10;

  // Ground shadow
  px(ctx, baseX + 1, sy + TILE * 2 - 4, 30, 4, 'rgba(35,55,28,0.28)');

  // Chimney
  px(ctx, baseX + 23, baseY - 2, 4, 9, '#9e5c4a');
  px(ctx, baseX + 22, baseY - 3, 6, 2, '#7d4436');

  // Curling chimney smoke
  for (let i = 0; i < 3; i++) {
    const phase = (time * 0.7 + i * 0.33) % 1;
    const smX = baseX + 24 + Math.sin(time * 2 + i * 2) * 2 + phase * 3;
    const smY = baseY - 5 - phase * 10;
    const alpha = Math.max(0, 0.75 - phase * 0.8);
    ctx.fillStyle = `rgba(248,246,240,${alpha.toFixed(2)})`;
    ctx.fillRect(Math.round(smX), Math.round(smY), 3, 2);
  }

  // Roof (warm terracotta cottage)
  px(ctx, baseX + 3, baseY + 2, 26, 4, '#c75942');
  px(ctx, baseX + 1, baseY + 6, 30, 5, '#b64a35');
  px(ctx, baseX, baseY + 11, 32, 3, '#983b2a');
  // Roof highlight shingles
  px(ctx, baseX + 5, baseY + 3, 22, 1, '#de7259');
  px(ctx, baseX + 3, baseY + 7, 26, 1, '#cf5d46');

  // Cottage walls (warm cream timber)
  px(ctx, baseX + 3, baseY + 14, 26, 16, '#efe3ca');
  px(ctx, baseX + 3, baseY + 14, 26, 2, '#d8c8aa');
  // Timber beams
  px(ctx, baseX + 3, baseY + 14, 2, 16, '#8f5d38');
  px(ctx, baseX + 27, baseY + 14, 2, 16, '#8f5d38');
  px(ctx, baseX + 3, baseY + 28, 26, 2, '#7a5235');

  // Cozy wooden door
  px(ctx, baseX + 7, baseY + 20, 7, 10, '#824f2d');
  px(ctx, baseX + 8, baseY + 21, 5, 9, '#9c623b');
  px(ctx, baseX + 12, baseY + 25, 1, 1, '#ffd966'); // doorknob

  // Glowing window
  px(ctx, baseX + 17, baseY + 18, 7, 6, '#7a4d2e');
  px(ctx, baseX + 18, baseY + 19, 5, 4, isDusk ? '#ffe066' : '#a8d8ea');
  px(ctx, baseX + 20, baseY + 19, 1, 4, '#7a4d2e');
  px(ctx, baseX + 18, baseY + 21, 5, 1, '#7a4d2e');

  if (isDusk) {
    ctx.fillStyle = 'rgba(255, 224, 102, 0.22)';
    ctx.fillRect(Math.round(baseX + 15), Math.round(baseY + 17), 11, 10);
  }

  // Cute red mailbox next to door
  px(ctx, baseX + 1, baseY + 25, 1, 5, '#6e472b');
  px(ctx, baseX, baseY + 23, 3, 2, '#d64545');
}

export function drawFarmPlot(
  ctx: CanvasRenderingContext2D,
  sx: number,
  sy: number,
  tile: TileData,
  time: number
) {
  const watered = !!tile.watered;
  const borderCol = watered ? '#5c3c24' : '#8a623c';
  const soilCol = watered ? '#734b2c' : '#b28252';
  const furrowCol = watered ? '#5e3c22' : '#9c6e42';

  // Soil bed
  px(ctx, sx + 1, sy + 1, TILE - 2, TILE - 2, borderCol);
  px(ctx, sx + 2, sy + 2, TILE - 4, TILE - 4, soilCol);

  // Horizontal tilled furrows
  px(ctx, sx + 3, sy + 4, TILE - 6, 1, furrowCol);
  px(ctx, sx + 3, sy + 8, TILE - 6, 1, furrowCol);
  px(ctx, sx + 3, sy + 12, TILE - 6, 1, furrowCol);

  // Subtle moisture glint if watered
  if (watered && Math.sin(time * 3 + tile.col * 2) > 0.4) {
    px(ctx, sx + 11, sy + 3, 1, 1, '#7bd5f5');
  }

  if (tile.cropId) {
    drawCrop(ctx, sx, sy, tile.cropId, tile.growth ?? 0, time, tile.col + tile.row);
  }
}

function drawCrop(
  ctx: CanvasRenderingContext2D,
  sx: number,
  sy: number,
  cropId: CropId,
  growth: number,
  time: number,
  seed: number
) {
  const stage = growth >= 1 ? 3 : growth >= 0.66 ? 2 : growth >= 0.33 ? 1 : 0;
  const sway = stage >= 2 ? Math.round(Math.sin(time * 2.8 + seed) * 0.8) : 0;

  // Stage 0: tiny seeds / sprout
  if (stage === 0) {
    px(ctx, sx + 5, sy + 9, 2, 2, '#6eb84d');
    px(ctx, sx + 9, sy + 7, 2, 2, '#6eb84d');
    return;
  }

  // Stage 1: leafy sapling
  if (stage === 1) {
    px(ctx, sx + 4, sy + 7, 3, 3, '#529c3b');
    px(ctx, sx + 9, sy + 6, 3, 3, '#64b548');
    px(ctx, sx + 6, sy + 9, 4, 2, '#41822e');
    return;
  }

  // Stage 2 & 3: distinct pixel crops!
  const ripe = stage === 3;
  const bob = ripe ? Math.round(Math.sin(time * 4 + seed) * 0.6) : 0;

  if (cropId === 'wheat') {
    const col = ripe ? '#f2c94c' : '#b7d457';
    const hi = ripe ? '#fff099' : '#d8e87d';
    for (let i = 0; i < 3; i++) {
      const bx = sx + 4 + i * 4 + sway;
      px(ctx, bx, sy + 4 + bob, 2, 7, col);
      px(ctx, bx, sy + 3 + bob, 1, 3, hi);
      px(ctx, bx, sy + 10, 2, 2, '#7d9e44');
    }
  } else if (cropId === 'carrot') {
    // bushy greens
    px(ctx, sx + 5 + sway, sy + 3 + bob, 6, 4, '#4aa83b');
    px(ctx, sx + 6 + sway, sy + 2 + bob, 4, 2, '#68c752');
    if (ripe) {
      px(ctx, sx + 6, sy + 7, 4, 5, '#f07c29');
      px(ctx, sx + 7, sy + 12, 2, 2, '#d46217');
      px(ctx, sx + 7, sy + 8, 1, 2, '#ffab5e');
    } else {
      px(ctx, sx + 7, sy + 8, 2, 3, '#e08943');
    }
  } else if (cropId === 'turnip') {
    px(ctx, sx + 5 + sway, sy + 2 + bob, 6, 4, '#56ab46');
    const bodyW = ripe ? 6 : 4;
    const bx = ripe ? sx + 5 : sx + 6;
    px(ctx, bx, sy + 6, bodyW, 3, '#b45ec4');
    px(ctx, bx, sy + 9, bodyW, 3, '#f3edf7');
    if (ripe) px(ctx, sx + 6, sy + 7, 2, 1, '#d98de6');
  } else if (cropId === 'strawberry') {
    px(ctx, sx + 3, sy + 5, 10, 6, '#3f9438');
    px(ctx, sx + 4, sy + 4, 8, 3, '#58b34e');
    if (ripe) {
      px(ctx, sx + 4, sy + 7 + bob, 3, 3, '#e83f52');
      px(ctx, sx + 9, sy + 6 + bob, 3, 3, '#e83f52');
      px(ctx, sx + 6, sy + 9 + bob, 3, 3, '#ff5c6c');
      px(ctx, sx + 5, sy + 8 + bob, 1, 1, '#ffe484');
      px(ctx, sx + 10, sy + 7 + bob, 1, 1, '#ffe484');
    } else {
      px(ctx, sx + 5, sy + 7, 2, 2, '#f5a9b8');
      px(ctx, sx + 9, sy + 7, 2, 2, '#f5a9b8');
    }
  } else if (cropId === 'pumpkin') {
    px(ctx, sx + 7, sy + 3 + bob, 2, 2, '#478f32');
    const col = ripe ? '#eb7b1e' : '#96a83b';
    px(ctx, sx + 3, sy + 5 + bob, 10, 7, col);
    px(ctx, sx + 4, sy + 4 + bob, 8, 9, col);
    if (ripe) {
      px(ctx, sx + 6, sy + 5 + bob, 1, 7, '#c45b0e');
      px(ctx, sx + 9, sy + 5 + bob, 1, 7, '#c45b0e');
      px(ctx, sx + 5, sy + 6 + bob, 1, 3, '#ffad4d');
    }
  } else if (cropId === 'coffee') {
    px(ctx, sx + 4 + sway, sy + 4, 8, 8, '#3a7d3c');
    px(ctx, sx + 5 + sway, sy + 3, 6, 4, '#509e52');
    if (ripe) {
      px(ctx, sx + 5 + sway, sy + 6 + bob, 2, 2, '#ffd452');
      px(ctx, sx + 9 + sway, sy + 5 + bob, 2, 2, '#ffd452');
      px(ctx, sx + 7 + sway, sy + 9 + bob, 2, 2, '#ffae2b');
    } else {
      px(ctx, sx + 6, sy + 6, 2, 2, '#8a4f2b');
      px(ctx, sx + 9, sy + 8, 2, 2, '#8a4f2b');
    }
  }

  // Golden harvest-ready sparkle!
  if (ripe && Math.sin(time * 5 + seed * 3) > 0.35) {
    px(ctx, sx + 12, sy + 2 + bob, 2, 2, '#fff9b0');
    px(ctx, sx + 11, sy + 3 + bob, 4, 1, '#fff9b0');
  }
}

export function drawWaterWell(
  ctx: CanvasRenderingContext2D,
  sx: number,
  sy: number,
  time: number
) {
  // Shadow
  px(ctx, sx + 2, sy + 13, 12, 2, 'rgba(30,50,25,0.25)');
  // Stone base
  px(ctx, sx + 3, sy + 8, 10, 6, '#8f969e');
  px(ctx, sx + 4, sy + 9, 8, 4, '#a8b0b8');
  px(ctx, sx + 4, sy + 9, 8, 2, '#4ea8de'); // water surface
  if (Math.sin(time * 4) > 0) {
    px(ctx, sx + 6, sy + 9, 2, 1, '#9be0ff');
  }
  // Wooden posts
  px(ctx, sx + 3, sy + 2, 2, 7, '#875734');
  px(ctx, sx + 11, sy + 2, 2, 7, '#875734');
  // Mini roof
  px(ctx, sx + 1, sy + 1, 14, 3, '#b8533b');
  px(ctx, sx + 3, sy - 1, 10, 2, '#cf664c');
}

export function drawConverter(
  ctx: CanvasRenderingContext2D,
  sx: number,
  sy: number,
  tile: TileData,
  time: number
) {
  const working = (tile.storedCrops ?? 0) > 0;
  // Shadow
  px(ctx, sx + 1, sy + 13, 14, 2, 'rgba(30,50,25,0.28)');
  // Exhaust pipe
  px(ctx, sx + 11, sy - 2, 3, 6, '#5f686e');
  px(ctx, sx + 10, sy - 3, 5, 2, '#495057');

  // Main boiler body
  px(ctx, sx + 2, sy + 4, 12, 10, '#4f6d5a');
  px(ctx, sx + 3, sy + 5, 10, 8, '#62856e');
  // Brass trim
  px(ctx, sx + 2, sy + 4, 12, 2, '#c89b3c');
  px(ctx, sx + 2, sy + 12, 12, 2, '#9e7728');

  // Glowing biofuel gauge
  const fill = Math.min(1, tile.convertProgress ?? 0);
  px(ctx, sx + 4, sy + 7, 3, 4, '#243028');
  const h = Math.max(1, Math.round(fill * 4));
  px(ctx, sx + 4, sy + 11 - h, 3, h, working ? '#7ef78e' : '#4a8556');

  // Spinning gear indicator
  const gColor = working && Math.floor(time * 8) % 2 === 0 ? '#ffe066' : '#d4a64a';
  px(ctx, sx + 9, sy + 7, 3, 3, gColor);
  px(ctx, sx + 10, sy + 8, 1, 1, '#3b4a40');
}

export function drawCoffeeStand(
  ctx: CanvasRenderingContext2D,
  sx: number,
  sy: number,
  time: number
) {
  px(ctx, sx + 1, sy + 13, 14, 2, 'rgba(30,50,25,0.25)');
  // Counter
  px(ctx, sx + 2, sy + 8, 12, 6, '#96613b');
  px(ctx, sx + 2, sy + 8, 12, 2, '#c48a5a');
  // Poles
  px(ctx, sx + 2, sy + 2, 1, 6, '#7a4d2c');
  px(ctx, sx + 13, sy + 2, 1, 6, '#7a4d2c');
  // Striped awning
  for (let i = 0; i < 6; i++) {
    px(ctx, sx + 1 + i * 2 + (i > 2 ? 2 : 0) * 0, sy + 1, 2, 3, i % 2 === 0 ? '#d9534f' : '#fff5e4');
  }
  px(ctx, sx + 1, sy, 14, 2, '#c44541');
  // Steaming coffee cup on counter
  px(ctx, sx + 6, sy + 5, 4, 3, '#fff9f0');
  px(ctx, sx + 10, sy + 6, 1, 1, '#fff9f0');
  const steamOff = Math.round(Math.sin(time * 4) * 0.8);
  px(ctx, sx + 7 + steamOff, sy + 3, 1, 1, 'rgba(255,255,255,0.8)');
}

export function drawOfficeCat(
  ctx: CanvasRenderingContext2D,
  sx: number,
  sy: number,
  time: number
) {
  // Cushion
  px(ctx, sx + 2, sy + 10, 12, 4, '#d96b6b');
  px(ctx, sx + 3, sy + 9, 10, 4, '#ef8c86');
  // Ginger loaf body
  px(ctx, sx + 4, sy + 7, 8, 5, '#f0943e');
  px(ctx, sx + 5, sy + 8, 2, 2, '#d47424'); // stripes
  px(ctx, sx + 8, sy + 8, 2, 2, '#d47424');
  // Head & ears
  px(ctx, sx + 3, sy + 5, 4, 4, '#f5a553');
  px(ctx, sx + 3, sy + 4, 1, 1, '#f5a553');
  px(ctx, sx + 6, sy + 4, 1, 1, '#f5a553');
  // Happy closed eyes
  px(ctx, sx + 4, sy + 7, 1, 1, '#3b2416');
  // Wagging tail
  const wag = Math.sin(time * 3.5) > 0 ? 0 : 1;
  px(ctx, sx + 12, sy + 8 - wag, 2, 2, '#f0943e');
}

export function drawScarecrow(
  ctx: CanvasRenderingContext2D,
  sx: number,
  sy: number,
  time: number
) {
  const sway = Math.round(Math.sin(time * 2) * 0.5);
  px(ctx, sx + 7, sy + 7, 2, 8, '#7d4e2d');
  px(ctx, sx + 3, sy + 6 + sway, 10, 2, '#7d4e2d');
  // Shirt
  px(ctx, sx + 5, sy + 5, 6, 5, '#4b86b4');
  px(ctx, sx + 6, sy + 6, 4, 2, '#d9534f');
  // Head + straw hat
  px(ctx, sx + 6, sy + 2, 4, 3, '#f2d0a4');
  px(ctx, sx + 4 + sway, sy + 1, 8, 2, '#e8c15a');
  px(ctx, sx + 6 + sway, sy - 1, 4, 2, '#d9ae43');
}

export function drawLantern(
  ctx: CanvasRenderingContext2D,
  sx: number,
  sy: number,
  time: number,
  isDusk: boolean
) {
  px(ctx, sx + 7, sy + 6, 2, 9, '#63412a');
  px(ctx, sx + 5, sy + 3, 6, 5, '#4a3525');
  const flicker = Math.sin(time * 7 + sx) > -0.3;
  px(ctx, sx + 6, sy + 4, 4, 3, isDusk ? (flicker ? '#ffe680' : '#ffd24d') : '#f5d78e');
  if (isDusk) {
    ctx.fillStyle = 'rgba(255, 224, 110, 0.25)';
    ctx.fillRect(Math.round(sx + 1), Math.round(sy - 1), 14, 14);
  }
}

export function drawBot(
  ctx: CanvasRenderingContext2D,
  bot: BotEntity,
  camX: number,
  time: number
) {
  const sx = Math.round(bot.x * TILE - camX);
  const sy = Math.round(SKY_H + bot.y * TILE);
  const moving = bot.state === 'moving' || bot.state === 'delivering';
  const bob = moving ? Math.round(Math.abs(Math.sin(bot.bobPhase)) * 1.5) : Math.round(Math.sin(time * 2.5 + bot.x) * 0.5);

  // Soft shadow
  px(ctx, sx + 3, sy + 12, 10, 3, 'rgba(25,40,20,0.28)');

  const bodyColors: Record<BotEntity['role'], { main: string; hi: string; dark: string }> = {
    rusty: { main: '#d96b38', hi: '#f08c55', dark: '#a34922' },
    water: { main: '#4ea8de', hi: '#7ec8f2', dark: '#3077a6' },
    harvest: { main: '#e8b339', hi: '#ffd466', dark: '#b3831e' },
    planter: { main: '#52b788', hi: '#82d6ad', dark: '#34825e' },
  };
  const pal = bodyColors[bot.role];

  // Treads / little wheels
  px(ctx, sx + 4, sy + 11, 3, 2, '#3d3d42');
  px(ctx, sx + 9, sy + 11, 3, 2, '#3d3d42');

  // Body
  px(ctx, sx + 3, sy + 4 - bob, 10, 7, pal.dark);
  px(ctx, sx + 4, sy + 5 - bob, 8, 5, pal.main);
  px(ctx, sx + 4, sy + 5 - bob, 8, 2, pal.hi);

  // Face visor
  const eyeOff = bot.facing > 0 ? 1 : 0;
  px(ctx, sx + 4 + eyeOff, sy + 6 - bob, 7, 3, '#263038');
  px(ctx, sx + 5 + eyeOff, sy + 7 - bob, 2, 1, bot.boostTimer > 0 ? '#ff99c8' : '#7ef9ff');
  px(ctx, sx + 8 + eyeOff, sy + 7 - bob, 2, 1, bot.boostTimer > 0 ? '#ff99c8' : '#7ef9ff');

  // Role signature hat / topper
  if (bot.role === 'rusty') {
    // Iconic Rusty straw farmer hat!
    px(ctx, sx + 1, sy + 3 - bob, 14, 2, '#e8c456');
    px(ctx, sx + 4, sy + 1 - bob, 8, 2, '#d4aa3b');
    px(ctx, sx + 4, sy + 2 - bob, 8, 1, '#c44d3b'); // red hat band
  } else if (bot.role === 'water') {
    px(ctx, sx + 7, sy + 2 - bob, 2, 2, '#a3e4ff');
    px(ctx, sx + 7, sy + 1 - bob, 1, 1, '#ffffff');
  } else if (bot.role === 'harvest') {
    px(ctx, sx + 5, sy + 2 - bob, 6, 2, '#c48629');
  } else if (bot.role === 'planter') {
    px(ctx, sx + 7, sy + 2 - bob, 2, 2, '#64c953');
    px(ctx, sx + 9, sy + 1 - bob, 2, 1, '#8be876');
  }

  // Carried crop badge
  if (bot.carryingCrop) {
    const cx = sx + (bot.facing > 0 ? 12 : 1);
    px(ctx, cx, sy + 6 - bob, 3, 3, '#ffd452');
    px(ctx, cx + 1, sy + 5 - bob, 1, 1, '#58b34e');
  }

  // Watering can effect when watering
  if (bot.state === 'working' && bot.taskType === 'water') {
    const wx = sx + (bot.facing > 0 ? 13 : 0);
    px(ctx, wx, sy + 8, 2, 2, '#73d2ff');
  }
}
