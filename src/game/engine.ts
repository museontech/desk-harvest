import { audio } from './audio';
import {
  drawBackdrop,
  drawBot,
  drawCoffeeStand,
  drawConverter,
  drawCottage,
  drawFarmPlot,
  drawGrassTile,
  drawLantern,
  drawOfficeCat,
  drawScarecrow,
  drawWaterWell,
  getDayColors,
  SKY_H,
  TILE,
} from './sprites';
import {
  BOTS,
  BotEntity,
  BotRole,
  BUILDINGS,
  BuildingType,
  CROPS,
  CropDef,
  CropId,
  FloatingText,
  GameSnapshot,
  Lang,
  Particle,
  QUIPS,
  TileData,
  ToolMode,
  UPGRADES,
  UpgradeId,
} from './types';

const COLS = 44;
const ROWS = 4;
const VIRTUAL_H = SKY_H + ROWS * TILE; // 98 virtual px
const SAVE_KEY = 'desk_harvest_save_v1';

interface SavedState {
  parts: number;
  biofuel: number;
  totalHarvested: number;
  slackingSeconds: number;
  selectedCrop: CropId;
  upgrades: Record<UpgradeId, number>;
  tiles: Array<{
    col: number;
    row: number;
    kind: TileData['kind'];
    cropId?: CropId | null;
    growth?: number;
    watered?: boolean;
    storedCrops?: number;
  }>;
  bots: Array<{ role: BotRole; x: number; y: number }>;
}

export class FarmEngine {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private onSnapshot: (snap: GameSnapshot) => void;

  public lang: Lang = 'zh';
  public parts = 45;
  public biofuel = 18;
  public totalHarvested = 0;
  public slackingSeconds = 0;
  public selectedCrop: CropId = 'wheat';
  public tool: ToolMode = { kind: 'interact' };
  public upgrades: Record<UpgradeId, number> = {
    bot_speed: 0,
    crop_yield: 0,
    auto_water: 0,
    biofuel_eff: 0,
  };

  private tiles: TileData[][] = [];
  private bots: BotEntity[] = [];
  private particles: Particle[] = [];
  private floats: FloatingText[] = [];

  private camX = 16;
  private targetCamX = 16;
  private pixelScale = 3;
  private viewW = 360;

  private hoverTile: { col: number; row: number } | null = null;
  private isDragging = false;
  private dragStartX = 0;
  private dragCamStart = 0;
  private dragMoved = false;

  private keys = new Set<string>();
  private time = 0;
  private dayTime = 0.18; // starts in sunny afternoon
  private lastFrame = 0;
  private snapTimer = 0;
  private saveTimer = 0;
  private rafId = 0;
  private paused = false;

  constructor(canvas: HTMLCanvasElement, onSnapshot: (snap: GameSnapshot) => void) {
    this.canvas = canvas;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('2D context unavailable');
    this.ctx = ctx;
    this.onSnapshot = onSnapshot;

    this.initGrid();
    if (!this.load()) {
      this.setupStarterFarm();
    }
    this.bindEvents();
    this.resize();
    this.emitSnapshot();
  }

  private initGrid() {
    this.tiles = [];
    for (let r = 0; r < ROWS; r++) {
      const row: TileData[] = [];
      for (let c = 0; c < COLS; c++) {
        row.push({
          col: c,
          row: r,
          kind: 'grass',
          variant: (c * 31 + r * 17 + c * r * 7) % 97,
        });
      }
      this.tiles.push(row);
    }
  }

  private setupStarterFarm() {
    this.initGrid();
    this.parts = 45;
    this.biofuel = 18;
    this.totalHarvested = 0;
    this.slackingSeconds = 0;
    this.selectedCrop = 'wheat';
    this.upgrades = { bot_speed: 0, crop_yield: 0, auto_water: 0, biofuel_eff: 0 };

    // Cottage 2x2 at col 3..4, row 0..1
    this.tiles[0][3].kind = 'cottage';
    this.tiles[0][4].kind = 'cottage';
    this.tiles[1][3].kind = 'cottage';
    this.tiles[1][4].kind = 'cottage';

    // Cozy lantern + Office Cat
    this.tiles[1][5].kind = 'lantern';
    this.tiles[2][3].kind = 'cat';

    // 8 starter farm plots (rows 1..2, cols 6..9)
    for (let r = 1; r <= 2; r++) {
      for (let c = 6; c <= 9; c++) {
        const t = this.tiles[r][c];
        t.kind = 'plot';
        if (c <= 7) {
          t.cropId = 'wheat';
          t.growth = r === 1 ? 0.85 : 0.45;
          t.watered = true;
          t.waterTimer = 28;
        } else if (c === 8) {
          t.cropId = 'wheat';
          t.growth = 0.2;
          t.watered = false;
          t.waterTimer = 0;
        } else {
          t.cropId = null;
          t.growth = 0;
          t.watered = false;
        }
      }
    }

    // Water well & Biofuel converter
    this.tiles[1][11].kind = 'well';
    this.tiles[1][12].kind = 'converter';
    this.tiles[1][12].storedCrops = 1;
    this.tiles[1][12].convertProgress = 0.35;

    // Scarecrow for charm
    this.tiles[0][10].kind = 'scarecrow';

    // Spawn Rusty!
    this.bots = [this.createBot('rusty', 6.2, 2.2)];
    this.bots[0].bubbleText = this.lang === 'zh' ? '你开会，我帮你种田~' : 'Farming while you work~';
    this.bots[0].bubbleTimer = 4.5;

    this.camX = 12;
    this.targetCamX = 12;
  }

  private createBot(role: BotRole, x: number, y: number): BotEntity {
    return {
      id: `${role}_${Math.random().toString(36).slice(2, 7)}`,
      role,
      x,
      y,
      targetX: x,
      targetY: y,
      state: 'idle',
      stateTimer: 0.3,
      facing: 1,
      waterCharge: 4,
      carryingCrop: null,
      bobPhase: Math.random() * Math.PI * 2,
      boostTimer: 0,
      bubbleTimer: 0,
    };
  }

  public start() {
    this.lastFrame = performance.now();
    const loop = (now: number) => {
      const dt = Math.min(0.1, (now - this.lastFrame) / 1000);
      this.lastFrame = now;
      if (!this.paused) {
        this.update(dt);
        this.render();
      }
      this.rafId = requestAnimationFrame(loop);
    };
    this.rafId = requestAnimationFrame(loop);
  }

  public stop() {
    cancelAnimationFrame(this.rafId);
  }

  public setPaused(p: boolean) {
    this.paused = p;
  }

  public resize() {
    const rect = this.canvas.parentElement?.getBoundingClientRect();
    if (!rect || rect.width < 10 || rect.height < 10) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    this.canvas.width = Math.round(rect.width * dpr);
    this.canvas.height = Math.round(rect.height * dpr);
    this.pixelScale = rect.height / VIRTUAL_H;
    this.viewW = Math.ceil(rect.width / this.pixelScale);
    this.clampCam();
  }

  private clampCam() {
    const maxCam = Math.max(0, COLS * TILE - this.viewW);
    this.targetCamX = Math.max(0, Math.min(maxCam, this.targetCamX));
    this.camX = Math.max(0, Math.min(maxCam, this.camX));
  }

  private bindEvents() {
    window.addEventListener('resize', () => this.resize());

    window.addEventListener('keydown', (e) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement || (e.target as HTMLElement)?.isContentEditable) {
        return;
      }
      this.keys.add(e.key.toLowerCase());
      if (e.key === 'Escape' && this.tool.kind === 'build') {
        this.tool = { kind: 'interact' };
        this.emitSnapshot();
      }
    });
    window.addEventListener('keyup', (e) => {
      this.keys.delete(e.key.toLowerCase());
    });

    this.canvas.addEventListener('pointerdown', (e) => {
      if (e.button === 2) {
        if (this.tool.kind === 'build') {
          this.tool = { kind: 'interact' };
          this.emitSnapshot();
        }
        return;
      }
      this.isDragging = true;
      this.dragMoved = false;
      this.dragStartX = e.clientX;
      this.dragCamStart = this.targetCamX;
      this.canvas.setPointerCapture(e.pointerId);
    });

    this.canvas.addEventListener('pointermove', (e) => {
      const pt = this.screenToWorld(e.clientX, e.clientY);
      if (pt.row >= 0 && pt.row < ROWS && pt.col >= 0 && pt.col < COLS) {
        this.hoverTile = { col: pt.col, row: pt.row };
      } else {
        this.hoverTile = null;
      }

      if (this.isDragging) {
        const dx = e.clientX - this.dragStartX;
        if (Math.abs(dx) > 6) this.dragMoved = true;
        if (this.dragMoved) {
          this.targetCamX = this.dragCamStart - dx / this.pixelScale;
          this.clampCam();
        }
      }
    });

    this.canvas.addEventListener('pointerup', (e) => {
      if (this.isDragging && !this.dragMoved) {
        this.handleClick(e.clientX, e.clientY);
      }
      this.isDragging = false;
    });

    this.canvas.addEventListener('pointerleave', () => {
      this.hoverTile = null;
      this.isDragging = false;
    });

    this.canvas.addEventListener(
      'wheel',
      (e) => {
        e.preventDefault();
        const delta = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
        this.targetCamX += delta * 0.25;
        this.clampCam();
      },
      { passive: false }
    );

    this.canvas.addEventListener('contextmenu', (e) => e.preventDefault());
  }

  private screenToWorld(clientX: number, clientY: number) {
    const rect = this.canvas.getBoundingClientRect();
    const vx = (clientX - rect.left) / this.pixelScale + this.camX;
    const vy = (clientY - rect.top) / this.pixelScale;
    const col = Math.floor(vx / TILE);
    const row = Math.floor((vy - SKY_H) / TILE);
    return { vx, vy, col, row };
  }

  private handleClick(clientX: number, clientY: number) {
    const { vx, vy, col, row } = this.screenToWorld(clientX, clientY);

    // Check if player clicked a bot to pet/boost it!
    if (this.tool.kind === 'interact') {
      for (const bot of this.bots) {
        const bx = (bot.x + 0.5) * TILE;
        const by = SKY_H + (bot.y + 0.5) * TILE;
        if (Math.hypot(vx - bx, vy - by) < 11) {
          bot.boostTimer = 8;
          const quips = QUIPS[this.lang];
          bot.bubbleText = quips[Math.floor(Math.random() * quips.length)];
          bot.bubbleTimer = 3.6;
          this.spawnParticles(bx, by - 4, '#ff7aa2', 6, 'heart');
          audio.playPet();
          return;
        }
      }
    }

    if (row < 0 || row >= ROWS || col < 0 || col >= COLS) return;
    const tile = this.tiles[row][col];

    if (this.tool.kind === 'build') {
      this.tryBuild(tile, this.tool.building);
      return;
    }

    // Interact mode:
    if (tile.kind === 'cat') {
      const cx = (col + 0.5) * TILE;
      const cy = SKY_H + (row + 0.3) * TILE;
      this.spawnParticles(cx, cy, '#ff7aa2', 6, 'heart');
      this.addFloat(cx, cy - 4, this.lang === 'zh' ? '喵~ 摸鱼+1' : 'Purr~ +1', '#ffd6e0');
      audio.playPet();
      return;
    }

    if (tile.kind === 'plot') {
      if (tile.cropId && (tile.growth ?? 0) >= 1) {
        this.harvestPlot(tile, true);
      } else if (!tile.cropId) {
        this.plantPlot(tile, this.selectedCrop, true);
      } else if (!tile.watered) {
        this.waterPlot(tile, true);
      }
    }
  }

  private tryBuild(tile: TileData, building: BuildingType) {
    if (tile.kind !== 'grass') {
      audio.playError();
      this.addFloat((tile.col + 0.5) * TILE, SKY_H + tile.row * TILE, this.lang === 'zh' ? '这里已有建筑' : 'Occupied!', '#ff8080');
      return;
    }
    const def = BUILDINGS.find((b) => b.type === building);
    if (!def) return;
    if (this.parts < def.costParts || this.biofuel < def.costBiofuel) {
      audio.playError();
      this.addFloat((tile.col + 0.5) * TILE, SKY_H + tile.row * TILE, this.lang === 'zh' ? '资源不足' : 'Not enough!', '#ff8080');
      return;
    }

    this.parts -= def.costParts;
    this.biofuel -= def.costBiofuel;
    tile.kind = building;
    if (building === 'plot') {
      tile.cropId = null;
      tile.growth = 0;
      tile.watered = false;
      tile.waterTimer = 0;
    } else if (building === 'converter') {
      tile.storedCrops = 0;
      tile.convertProgress = 0;
    }
    const cx = (tile.col + 0.5) * TILE;
    const cy = SKY_H + (tile.row + 0.5) * TILE;
    this.spawnParticles(cx, cy, '#f5e6c8', 8, 'dot');
    this.addFloat(cx, cy - 5, def.name[this.lang], '#fff3b0');
    audio.playBuild();
    this.emitSnapshot();
  }

  public setSelectedCrop(id: CropId) {
    const def = CROPS.find((c) => c.id === id);
    if (!def || this.totalHarvested < def.unlockHarvests) return;
    this.selectedCrop = id;
    this.tool = { kind: 'interact' };
    audio.playClick();
    this.emitSnapshot();
  }

  public setBuildTool(building: BuildingType | null) {
    this.tool = building ? { kind: 'build', building } : { kind: 'interact' };
    audio.playClick();
    this.emitSnapshot();
  }

  public hireBot(role: Exclude<BotRole, 'rusty'>): boolean {
    const def = BOTS.find((b) => b.role === role);
    if (!def) return false;
    const count = this.bots.filter((b) => b.role === role).length;
    const costParts = Math.round(def.costParts * Math.pow(1.45, count));
    const costBio = Math.round(def.costBiofuel * Math.pow(1.45, count));
    if (this.parts < costParts || this.biofuel < costBio) {
      audio.playError();
      return false;
    }
    this.parts -= costParts;
    this.biofuel -= costBio;
    const bot = this.createBot(role, 5.2 + Math.random() * 2, 2.1);
    bot.bubbleText = this.lang === 'zh' ? '报到！开始替你打工' : 'Reporting for duty!';
    bot.bubbleTimer = 3.5;
    this.bots.push(bot);
    this.spawnParticles(bot.x * TILE + 8, SKY_H + bot.y * TILE + 6, def.color, 10, 'sparkle');
    audio.playBuild();
    this.emitSnapshot();
    return true;
  }

  public getBotCost(role: Exclude<BotRole, 'rusty'>) {
    const def = BOTS.find((b) => b.role === role)!;
    const count = this.bots.filter((b) => b.role === role).length;
    return {
      parts: Math.round(def.costParts * Math.pow(1.45, count)),
      biofuel: Math.round(def.costBiofuel * Math.pow(1.45, count)),
    };
  }

  public getUpgradeCost(id: UpgradeId) {
    const def = UPGRADES.find((u) => u.id === id)!;
    const lv = this.upgrades[id];
    return {
      parts: Math.round(def.baseCostParts * Math.pow(1.65, lv)),
      biofuel: Math.round(def.baseCostBiofuel * Math.pow(1.65, lv)),
    };
  }

  public buyUpgrade(id: UpgradeId): boolean {
    const def = UPGRADES.find((u) => u.id === id);
    if (!def) return false;
    if (this.upgrades[id] >= def.maxLevel) return false;
    const cost = this.getUpgradeCost(id);
    if (this.parts < cost.parts || this.biofuel < cost.biofuel) {
      audio.playError();
      return false;
    }
    this.parts -= cost.parts;
    this.biofuel -= cost.biofuel;
    this.upgrades[id] += 1;
    audio.playConvert();
    this.emitSnapshot();
    return true;
  }

  public resetFarm() {
    localStorage.removeItem(SAVE_KEY);
    this.setupStarterFarm();
    this.emitSnapshot();
  }

  private getCropDef(id: CropId): CropDef {
    return CROPS.find((c) => c.id === id) ?? CROPS[0];
  }

  private countBuildings(kind: BuildingType): number {
    let n = 0;
    for (let r = 0; r < ROWS; r++) {
      for (let c = 0; c < COLS; c++) {
        if (this.tiles[r][c].kind === kind) n++;
      }
    }
    return n;
  }

  private plantPlot(tile: TileData, cropId: CropId, byPlayer: boolean) {
    if (tile.kind !== 'plot' || tile.cropId) return false;
    let def = this.getCropDef(cropId);
    if (this.parts < def.seedCost) {
      // Fallback to free wheat for bots so farm never stalls!
      if (!byPlayer) {
        def = CROPS[0];
      } else {
        audio.playError();
        this.addFloat((tile.col + 0.5) * TILE, SKY_H + tile.row * TILE, this.lang === 'zh' ? '零件币不足' : 'Low parts', '#ff8080');
        return false;
      }
    }
    this.parts -= def.seedCost;
    tile.cropId = def.id;
    tile.growth = 0;
    const cx = (tile.col + 0.5) * TILE;
    const cy = SKY_H + (tile.row + 0.5) * TILE;
    this.spawnParticles(cx, cy, '#8c6239', 5, 'dot');
    if (byPlayer) audio.playPlant();
    return true;
  }

  private waterPlot(tile: TileData, byPlayer: boolean) {
    if (tile.kind !== 'plot') return;
    tile.watered = true;
    tile.waterTimer = 26 + this.upgrades.auto_water * 14;
    const cx = (tile.col + 0.5) * TILE;
    const cy = SKY_H + (tile.row + 0.5) * TILE;
    this.spawnParticles(cx, cy, '#63c7ff', 6, 'water');
    if (byPlayer) audio.playWater();
  }

  private harvestPlot(tile: TileData, byPlayer: boolean): CropId | null {
    if (tile.kind !== 'plot' || !tile.cropId || (tile.growth ?? 0) < 1) return null;
    const harvestedId = tile.cropId;
    tile.cropId = null;
    tile.growth = 0;
    this.totalHarvested += 1;

    const cx = (tile.col + 0.5) * TILE;
    const cy = SKY_H + (tile.row + 0.4) * TILE;
    const def = this.getCropDef(harvestedId);
    this.spawnParticles(cx, cy, def.color, 7, 'sparkle');

    if (byPlayer) {
      // Direct click gives instant reward + feeds converter
      const mult = this.getYieldMultiplier();
      const gainedParts = Math.round(def.partsYield * mult);
      const gainedFuel = Math.round(def.biofuelYield * mult);
      this.parts += gainedParts;
      this.biofuel += gainedFuel;
      this.addFloat(cx, cy - 3, `+${gainedParts}🪙 +${gainedFuel}⚡`, '#ffe875');
      audio.playHarvest();
      this.emitSnapshot();
    }
    return harvestedId;
  }

  private getYieldMultiplier(): number {
    const scarecrows = this.countBuildings('scarecrow');
    return 1 + this.upgrades.crop_yield * 0.25 + scarecrows * 0.15;
  }

  private getGrowthMultiplier(): number {
    const cats = this.countBuildings('cat');
    return 1 + cats * 0.1;
  }

  private getBotSpeedMultiplier(): number {
    const stands = this.countBuildings('coffee_stand');
    return 1 + this.upgrades.bot_speed * 0.2 + stands * 0.15;
  }

  private update(dt: number) {
    this.time += dt;
    this.slackingSeconds += dt;
    this.dayTime = (this.dayTime + dt * 0.0045) % 1; // ~3.7 min full cozy day cycle

    // Keyboard camera pan
    const panSpeed = 95;
    if (this.keys.has('arrowleft') || this.keys.has('a')) this.targetCamX -= panSpeed * dt;
    if (this.keys.has('arrowright') || this.keys.has('d')) this.targetCamX += panSpeed * dt;
    this.clampCam();
    this.camX += (this.targetCamX - this.camX) * Math.min(1, dt * 12);

    // Update farm plots & converters
    const growthMult = this.getGrowthMultiplier();
    const convMult = 1 + this.upgrades.biofuel_eff * 0.35;

    for (let r = 0; r < ROWS; r++) {
      for (let c = 0; c < COLS; c++) {
        const t = this.tiles[r][c];
        if (t.kind === 'plot') {
          if (t.watered && (t.waterTimer ?? 0) > 0) {
            t.waterTimer = Math.max(0, (t.waterTimer ?? 0) - dt);
            if (t.waterTimer <= 0) t.watered = false;
          }
          if (t.cropId && (t.growth ?? 0) < 1) {
            const def = this.getCropDef(t.cropId);
            const rate = (t.watered ? 1.0 : 0.25) * growthMult;
            t.growth = Math.min(1, (t.growth ?? 0) + (dt / def.growTime) * rate);
          }
        } else if (t.kind === 'converter') {
          if ((t.storedCrops ?? 0) > 0) {
            t.convertProgress = (t.convertProgress ?? 0) + dt * 0.36 * convMult;
            if (Math.random() < dt * 2.5) {
              this.spawnParticles((c + 0.78) * TILE, SKY_H + r * TILE - 1, '#f4f4ee', 1, 'steam');
            }
            if (t.convertProgress >= 1) {
              t.convertProgress = 0;
              t.storedCrops = Math.max(0, (t.storedCrops ?? 1) - 1);
              const def = this.getCropDef(this.selectedCrop);
              const mult = this.getYieldMultiplier();
              const gainedFuel = Math.round(def.biofuelYield * mult);
              const gainedParts = Math.round(def.partsYield * mult);
              this.biofuel += gainedFuel;
              this.parts += gainedParts;
              this.addFloat((c + 0.5) * TILE, SKY_H + r * TILE - 3, `+${gainedParts}🪙 +${gainedFuel}⚡`, '#99f7a3');
              this.spawnParticles((c + 0.5) * TILE, SKY_H + r * TILE + 4, '#8cf59a', 5, 'sparkle');
            }
          }
        }
      }
    }

    // Update bots
    for (const bot of this.bots) {
      this.updateBot(bot, dt);
    }

    // Update particles
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life -= dt;
      if (p.life <= 0) {
        this.particles.splice(i, 1);
        continue;
      }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      if (p.kind === 'water' || p.kind === 'dot') p.vy += 28 * dt;
    }

    // Update floating texts
    for (let i = this.floats.length - 1; i >= 0; i--) {
      const f = this.floats[i];
      f.life -= dt;
      f.y -= 9 * dt;
      if (f.life <= 0) this.floats.splice(i, 1);
    }

    this.snapTimer += dt;
    if (this.snapTimer >= 0.35) {
      this.snapTimer = 0;
      this.emitSnapshot();
    }

    this.saveTimer += dt;
    if (this.saveTimer >= 5) {
      this.saveTimer = 0;
      this.save();
    }
  }

  private findNearestTile(
    fromX: number,
    fromY: number,
    predicate: (t: TileData) => boolean
  ): TileData | null {
    let best: TileData | null = null;
    let bestDist = Infinity;
    for (let r = 0; r < ROWS; r++) {
      for (let c = 0; c < COLS; c++) {
        const t = this.tiles[r][c];
        if (!predicate(t)) continue;
        const d = Math.hypot(c - fromX, r - fromY);
        if (d < bestDist) {
          bestDist = d;
          best = t;
        }
      }
    }
    return best;
  }

  private updateBot(bot: BotEntity, dt: number) {
    if (bot.boostTimer > 0) bot.boostTimer = Math.max(0, bot.boostTimer - dt);
    if (bot.bubbleTimer > 0) {
      bot.bubbleTimer = Math.max(0, bot.bubbleTimer - dt);
      if (bot.bubbleTimer <= 0) bot.bubbleText = undefined;
    } else if (Math.random() < dt * 0.055) {
      const quips = QUIPS[this.lang];
      bot.bubbleText = quips[Math.floor(Math.random() * quips.length)];
      bot.bubbleTimer = 3.6;
    }

    const speed = (bot.role === 'rusty' ? 2.1 : 1.95) * this.getBotSpeedMultiplier() * (bot.boostTimer > 0 ? 1.5 : 1);

    if (bot.state === 'idle') {
      bot.stateTimer -= dt;
      if (bot.stateTimer > 0) return;
      this.assignBotTask(bot);
      return;
    }

    if (bot.state === 'moving' || bot.state === 'delivering') {
      const dx = bot.targetX - bot.x;
      const dy = bot.targetY - bot.y;
      const dist = Math.hypot(dx, dy);
      if (Math.abs(dx) > 0.05) bot.facing = dx >= 0 ? 1 : -1;
      bot.bobPhase += dt * 11;

      if (dist <= speed * dt + 0.08) {
        bot.x = bot.targetX;
        bot.y = bot.targetY;
        bot.state = 'working';
        bot.stateTimer = bot.taskType === 'wander' ? 1.4 : 0.55 / this.getBotSpeedMultiplier();
      } else {
        bot.x += (dx / dist) * speed * dt;
        bot.y += (dy / dist) * speed * dt;
      }
      return;
    }

    if (bot.state === 'working') {
      bot.stateTimer -= dt;
      if (bot.stateTimer > 0) return;

      if (bot.targetCol !== undefined && bot.targetRow !== undefined) {
        const tile = this.tiles[bot.targetRow]?.[bot.targetCol];
        if (tile) {
          if (bot.taskType === 'harvest' && tile.kind === 'plot' && (tile.growth ?? 0) >= 1) {
            const crop = this.harvestPlot(tile, false);
            if (crop) {
              bot.carryingCrop = crop;
            }
          } else if (bot.taskType === 'deliver' && tile.kind === 'converter' && bot.carryingCrop) {
            tile.storedCrops = (tile.storedCrops ?? 0) + 1;
            bot.carryingCrop = null;
            this.spawnParticles((tile.col + 0.5) * TILE, SKY_H + tile.row * TILE, '#ffe875', 4, 'dot');
          } else if (bot.taskType === 'water' && tile.kind === 'plot') {
            this.waterPlot(tile, false);
            bot.waterCharge = Math.max(0, bot.waterCharge - 1);
          } else if (bot.taskType === 'refill' && tile.kind === 'well') {
            bot.waterCharge = 4;
            this.spawnParticles((tile.col + 0.5) * TILE, SKY_H + tile.row * TILE + 4, '#63c7ff', 5, 'water');
          } else if (bot.taskType === 'plant' && tile.kind === 'plot' && !tile.cropId) {
            this.plantPlot(tile, this.selectedCrop, false);
          }
        }
      }

      bot.state = 'idle';
      bot.stateTimer = 0.2;
      bot.taskType = undefined;
    }
  }

  private assignBotTask(bot: BotEntity) {
    // 1. Delivering carried crop takes top priority
    if (bot.carryingCrop) {
      const conv = this.findNearestTile(bot.x, bot.y, (t) => t.kind === 'converter');
      if (conv) {
        this.sendBotTo(bot, conv.col, conv.row, 'deliver', 'delivering');
        return;
      } else {
        // Fallback if somehow no converter
        const def = this.getCropDef(bot.carryingCrop);
        this.parts += def.partsYield;
        this.biofuel += def.biofuelYield;
        bot.carryingCrop = null;
      }
    }

    // 2. Harvest ripe crops (Rusty & Harvestbot)
    if (bot.role === 'rusty' || bot.role === 'harvest') {
      const ripe = this.findNearestTile(bot.x, bot.y, (t) => t.kind === 'plot' && !!t.cropId && (t.growth ?? 0) >= 1);
      if (ripe) {
        this.sendBotTo(bot, ripe.col, ripe.row, 'harvest', 'moving');
        return;
      }
    }

    // 3. Water dry plots (Rusty & Waterbot)
    if (bot.role === 'rusty' || bot.role === 'water') {
      const dry = this.findNearestTile(bot.x, bot.y, (t) => t.kind === 'plot' && !!t.cropId && !t.watered);
      if (dry) {
        if (bot.waterCharge <= 0) {
          const well = this.findNearestTile(bot.x, bot.y, (t) => t.kind === 'well');
          if (well) {
            this.sendBotTo(bot, well.col, well.row, 'refill', 'moving');
            return;
          }
          bot.waterCharge = 4;
        }
        this.sendBotTo(bot, dry.col, dry.row, 'water', 'moving');
        return;
      }
    }

    // 4. Plant empty plots (Rusty & Planterbot)
    if (bot.role === 'rusty' || bot.role === 'planter') {
      const empty = this.findNearestTile(bot.x, bot.y, (t) => t.kind === 'plot' && !t.cropId);
      if (empty) {
        this.sendBotTo(bot, empty.col, empty.row, 'plant', 'moving');
        return;
      }
    }

    // 5. Cozy wander around the farm
    const wx = Math.max(2, Math.min(COLS - 3, bot.x + (Math.random() - 0.5) * 6));
    const wy = Math.max(0.4, Math.min(ROWS - 1.1, Math.random() * (ROWS - 1)));
    bot.targetX = wx;
    bot.targetY = wy;
    bot.targetCol = undefined;
    bot.targetRow = undefined;
    bot.taskType = 'wander';
    bot.state = 'moving';
  }

  private sendBotTo(
    bot: BotEntity,
    col: number,
    row: number,
    taskType: NonNullable<BotEntity['taskType']>,
    state: 'moving' | 'delivering'
  ) {
    bot.targetCol = col;
    bot.targetRow = row;
    bot.targetX = col;
    bot.targetY = row;
    bot.taskType = taskType;
    bot.state = state;
  }

  private spawnParticles(x: number, y: number, color: string, count: number, kind: Particle['kind']) {
    for (let i = 0; i < count; i++) {
      this.particles.push({
        x: x + (Math.random() - 0.5) * 6,
        y: y + (Math.random() - 0.5) * 4,
        vx: (Math.random() - 0.5) * (kind === 'steam' ? 6 : 24),
        vy: kind === 'steam' || kind === 'heart' ? -10 - Math.random() * 8 : -14 - Math.random() * 14,
        life: 0.45 + Math.random() * 0.45,
        maxLife: 0.9,
        color,
        size: kind === 'heart' ? 2 : 1.5,
        kind,
      });
    }
  }

  private addFloat(x: number, y: number, text: string, color: string) {
    this.floats.push({ x, y, text, color, life: 1.3, maxLife: 1.3 });
  }

  private render() {
    const ctx = this.ctx;
    const dpr = this.canvas.width / (this.canvas.clientWidth || 1);
    const scale = this.pixelScale * dpr;

    ctx.save();
    ctx.imageSmoothingEnabled = false;
    ctx.scale(scale, scale);

    const dayColors = getDayColors(this.dayTime);

    // 1. Sky, clouds, rolling hills, windmills & fence
    drawBackdrop(ctx, this.viewW + 2, this.camX, this.time, this.dayTime);

    // 2. Visible tile range
    const startCol = Math.max(0, Math.floor(this.camX / TILE) - 1);
    const endCol = Math.min(COLS - 1, Math.ceil((this.camX + this.viewW) / TILE) + 1);

    // Grass base pass
    for (let r = 0; r < ROWS; r++) {
      for (let c = startCol; c <= endCol; c++) {
        const sx = Math.round(c * TILE - this.camX);
        const sy = SKY_H + r * TILE;
        drawGrassTile(ctx, sx, sy, this.tiles[r][c], this.time);
      }
    }

    // Plots & buildings row-by-row (depth sorted with bots!)
    for (let r = 0; r < ROWS; r++) {
      for (let c = startCol; c <= endCol; c++) {
        const t = this.tiles[r][c];
        const sx = Math.round(c * TILE - this.camX);
        const sy = SKY_H + r * TILE;
        if (t.kind === 'plot') {
          drawFarmPlot(ctx, sx, sy, t, this.time);
        } else if (t.kind === 'well') {
          drawWaterWell(ctx, sx, sy, this.time);
        } else if (t.kind === 'converter') {
          drawConverter(ctx, sx, sy, t, this.time);
        } else if (t.kind === 'coffee_stand') {
          drawCoffeeStand(ctx, sx, sy, this.time);
        } else if (t.kind === 'cat') {
          drawOfficeCat(ctx, sx, sy, this.time);
        } else if (t.kind === 'scarecrow') {
          drawScarecrow(ctx, sx, sy, this.time);
        } else if (t.kind === 'lantern') {
          drawLantern(ctx, sx, sy, this.time, dayColors.isDusk);
        }
      }

      // Draw cottage on row 1 (anchored at row 0, col 3)
      if (r === 1 && 3 >= startCol - 2 && 3 <= endCol + 1) {
        drawCottage(ctx, Math.round(3 * TILE - this.camX), SKY_H, this.time, dayColors.isDusk);
      }

      // Draw bots whose Y falls in this row
      const rowBots = this.bots
        .filter((b) => Math.round(b.y) === r)
        .sort((a, b) => a.y - b.y);
      for (const bot of rowBots) {
        drawBot(ctx, bot, this.camX, this.time);
      }
    }

    // Hover highlight / build preview
    if (this.hoverTile) {
      const { col, row } = this.hoverTile;
      const sx = Math.round(col * TILE - this.camX);
      const sy = SKY_H + row * TILE;
      const t = this.tiles[row][col];
      if (this.tool.kind === 'build') {
        const canPlace = t.kind === 'grass';
        ctx.fillStyle = canPlace ? 'rgba(126, 247, 142, 0.32)' : 'rgba(255, 92, 92, 0.35)';
        ctx.fillRect(sx, sy, TILE, TILE);
        ctx.strokeStyle = canPlace ? '#7ef78e' : '#ff6b6b';
        ctx.lineWidth = 1;
        ctx.strokeRect(sx + 0.5, sy + 0.5, TILE - 1, TILE - 1);
      } else if (t.kind === 'plot' || t.kind === 'cat') {
        ctx.strokeStyle = 'rgba(255, 245, 180, 0.75)';
        ctx.lineWidth = 0.8;
        ctx.strokeRect(sx + 0.5, sy + 0.5, TILE - 1, TILE - 1);
      }
    }

    // Particles
    for (const p of this.particles) {
      const sx = Math.round(p.x - this.camX);
      const sy = Math.round(p.y);
      ctx.globalAlpha = Math.max(0, Math.min(1, p.life / p.maxLife));
      ctx.fillStyle = p.color;
      if (p.kind === 'heart') {
        ctx.fillRect(sx, sy, 2, 2);
        ctx.fillRect(sx + 2, sy, 2, 2);
        ctx.fillRect(sx + 1, sy + 1, 2, 2);
      } else {
        ctx.fillRect(sx, sy, Math.ceil(p.size), Math.ceil(p.size));
      }
    }
    ctx.globalAlpha = 1;

    // Dusk warm tint overlay
    if (dayColors.duskAlpha > 0.01) {
      ctx.fillStyle = `rgba(34, 38, 72, ${dayColors.duskAlpha.toFixed(3)})`;
      ctx.fillRect(0, 0, this.viewW + 2, VIRTUAL_H);
    }

    ctx.restore();

    // Crisp screen-space speech bubbles & floating texts (so Chinese text is razor-sharp!)
    ctx.save();
    ctx.scale(dpr, dpr);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    // Speech bubbles above bots
    ctx.font = '600 11px "PingFang SC", "Microsoft YaHei", system-ui, sans-serif';
    for (const bot of this.bots) {
      if (!bot.bubbleText || bot.bubbleTimer <= 0) continue;
      const sx = (bot.x * TILE + 8 - this.camX) * this.pixelScale;
      const sy = (SKY_H + bot.y * TILE - 4) * this.pixelScale;
      if (sx < -60 || sx > this.canvas.clientWidth + 60) continue;
      const alpha = Math.min(1, bot.bubbleTimer * 2);
      ctx.globalAlpha = alpha;
      const tw = ctx.measureText(bot.bubbleText).width + 14;
      const th = 20;
      const bx = Math.round(sx - tw / 2);
      const by = Math.round(sy - th);

      ctx.fillStyle = 'rgba(255, 250, 238, 0.94)';
      ctx.strokeStyle = '#6e4c2e';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.roundRect(bx, by, tw, th, 6);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#3d2817';
      ctx.fillText(bot.bubbleText, sx, by + th / 2 + 0.5);
    }

    // Floating gain numbers
    ctx.font = '700 12px "PingFang SC", system-ui, sans-serif';
    for (const f of this.floats) {
      const sx = (f.x - this.camX) * this.pixelScale;
      const sy = f.y * this.pixelScale;
      ctx.globalAlpha = Math.max(0, Math.min(1, f.life / f.maxLife));
      ctx.fillStyle = 'rgba(30, 20, 10, 0.8)';
      ctx.fillText(f.text, sx + 1, sy + 1);
      ctx.fillStyle = f.color;
      ctx.fillText(f.text, sx, sy);
    }

    ctx.globalAlpha = 1;
    ctx.restore();
  }

  private emitSnapshot() {
    const botCounts: Record<BotRole, number> = { rusty: 0, water: 0, harvest: 0, planter: 0 };
    for (const b of this.bots) botCounts[b.role]++;
    this.onSnapshot({
      parts: Math.floor(this.parts),
      biofuel: Math.floor(this.biofuel),
      totalHarvested: this.totalHarvested,
      slackingSeconds: Math.floor(this.slackingSeconds),
      selectedCrop: this.selectedCrop,
      tool: this.tool,
      botCounts,
      upgrades: { ...this.upgrades },
      plotCount: this.countBuildings('plot'),
      dayPhaseLabel: getDayColors(this.dayTime).label,
    });
  }

  private save() {
    try {
      const tiles: SavedState['tiles'] = [];
      for (let r = 0; r < ROWS; r++) {
        for (let c = 0; c < COLS; c++) {
          const t = this.tiles[r][c];
          if (t.kind !== 'grass') {
            tiles.push({
              col: c,
              row: r,
              kind: t.kind,
              cropId: t.cropId,
              growth: t.growth,
              watered: t.watered,
              storedCrops: t.storedCrops,
            });
          }
        }
      }
      const data: SavedState = {
        parts: this.parts,
        biofuel: this.biofuel,
        totalHarvested: this.totalHarvested,
        slackingSeconds: this.slackingSeconds,
        selectedCrop: this.selectedCrop,
        upgrades: this.upgrades,
        tiles,
        bots: this.bots.map((b) => ({ role: b.role, x: b.x, y: b.y })),
      };
      localStorage.setItem(SAVE_KEY, JSON.stringify(data));
    } catch {
      // ignore quota errors
    }
  }

  private load(): boolean {
    try {
      const raw = localStorage.getItem(SAVE_KEY);
      if (!raw) return false;
      const data = JSON.parse(raw) as SavedState;
      if (!Array.isArray(data.tiles) || !Array.isArray(data.bots) || data.bots.length === 0) {
        return false;
      }
      this.initGrid();
      this.parts = data.parts ?? 45;
      this.biofuel = data.biofuel ?? 18;
      this.totalHarvested = data.totalHarvested ?? 0;
      this.slackingSeconds = data.slackingSeconds ?? 0;
      this.selectedCrop = data.selectedCrop ?? 'wheat';
      this.upgrades = {
        bot_speed: data.upgrades?.bot_speed ?? 0,
        crop_yield: data.upgrades?.crop_yield ?? 0,
        auto_water: data.upgrades?.auto_water ?? 0,
        biofuel_eff: data.upgrades?.biofuel_eff ?? 0,
      };
      for (const st of data.tiles) {
        const t = this.tiles[st.row]?.[st.col];
        if (!t) continue;
        t.kind = st.kind;
        t.cropId = st.cropId ?? null;
        t.growth = st.growth ?? 0;
        t.watered = st.watered ?? false;
        t.waterTimer = st.watered ? 22 : 0;
        t.storedCrops = st.storedCrops ?? 0;
        t.convertProgress = 0;
      }
      this.bots = data.bots.map((b) => this.createBot(b.role, b.x, b.y));
      return true;
    } catch {
      return false;
    }
  }
}
