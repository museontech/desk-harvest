export type Lang = 'zh' | 'en';

export type CropId =
  | 'wheat'
  | 'carrot'
  | 'turnip'
  | 'pumpkin'
  | 'strawberry'
  | 'coffee';

export interface CropDef {
  id: CropId;
  name: Record<Lang, string>;
  seedCost: number; // spare parts
  growTime: number; // seconds when watered
  biofuelYield: number;
  partsYield: number;
  unlockHarvests: number;
  color: string;
  accent: string;
  desc: Record<Lang, string>;
}

export type BuildingType = 'plot' | 'well' | 'converter' | 'coffee_stand' | 'cat' | 'lantern' | 'scarecrow';

export interface BuildingDef {
  type: BuildingType;
  name: Record<Lang, string>;
  costParts: number;
  costBiofuel: number;
  desc: Record<Lang, string>;
  icon: string;
}

export type BotRole = 'rusty' | 'water' | 'harvest' | 'planter';

export interface BotDef {
  role: Exclude<BotRole, 'rusty'>;
  name: Record<Lang, string>;
  costParts: number;
  costBiofuel: number;
  desc: Record<Lang, string>;
  color: string;
  icon: string;
}

export type UpgradeId = 'bot_speed' | 'crop_yield' | 'auto_water' | 'biofuel_eff';

export interface UpgradeDef {
  id: UpgradeId;
  name: Record<Lang, string>;
  desc: Record<Lang, string>;
  baseCostParts: number;
  baseCostBiofuel: number;
  maxLevel: number;
  icon: string;
}

export interface TileData {
  col: number;
  row: number;
  kind: 'grass' | 'cottage' | BuildingType;
  // For farm plots:
  cropId?: CropId | null;
  growth?: number; // 0..1
  watered?: boolean;
  waterTimer?: number; // seconds left before drying
  // For converter:
  storedCrops?: number;
  convertProgress?: number; // 0..1
  // Decor animation seed:
  variant: number;
}

export type BotState =
  | 'idle'
  | 'moving'
  | 'working'
  | 'refilling'
  | 'delivering'
  | 'coffee_break';

export interface BotEntity {
  id: string;
  role: BotRole;
  x: number; // world tile units (float)
  y: number;
  targetX: number;
  targetY: number;
  targetCol?: number;
  targetRow?: number;
  taskType?: 'plant' | 'water' | 'harvest' | 'deliver' | 'refill' | 'wander';
  state: BotState;
  stateTimer: number;
  facing: 1 | -1;
  waterCharge: number; // 0..4
  carryingCrop: CropId | null;
  bobPhase: number;
  boostTimer: number; // when petted!
  bubbleText?: string;
  bubbleTimer: number;
}

export interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  color: string;
  size: number;
  kind: 'dot' | 'water' | 'steam' | 'heart' | 'sparkle' | 'leaf';
}

export interface FloatingText {
  x: number;
  y: number;
  text: string;
  color: string;
  life: number;
  maxLife: number;
}

export type ToolMode =
  | { kind: 'interact' }
  | { kind: 'build'; building: BuildingType };

export type BackdropMode = 'office' | 'zen' | 'expanded';

export interface GameSnapshot {
  parts: number;
  biofuel: number;
  totalHarvested: number;
  slackingSeconds: number;
  selectedCrop: CropId;
  tool: ToolMode;
  botCounts: Record<BotRole, number>;
  upgrades: Record<UpgradeId, number>;
  plotCount: number;
  dayPhaseLabel: Record<Lang, string>;
}

export const CROPS: CropDef[] = [
  {
    id: 'wheat',
    name: { zh: '黄金小麦', en: 'Golden Wheat' },
    seedCost: 0,
    growTime: 10,
    biofuelYield: 6,
    partsYield: 5,
    unlockHarvests: 0,
    color: '#e8c451',
    accent: '#f9e38c',
    desc: { zh: '免费种子 · 10秒成熟 · 摸鱼起步神器', en: 'Free seeds · 10s · Starter crop' },
  },
  {
    id: 'carrot',
    name: { zh: '脆甜胡萝卜', en: 'Crisp Carrot' },
    seedCost: 4,
    growTime: 14,
    biofuelYield: 12,
    partsYield: 11,
    unlockHarvests: 3,
    color: '#ef7b32',
    accent: '#59a948',
    desc: { zh: '收益翻倍 · 14秒成熟', en: 'Double yield · 14s' },
  },
  {
    id: 'turnip',
    name: { zh: '紫皮小萝卜', en: 'Purple Turnip' },
    seedCost: 10,
    growTime: 18,
    biofuelYield: 22,
    partsYield: 20,
    unlockHarvests: 10,
    color: '#b65ec4',
    accent: '#f5eff7',
    desc: { zh: '高生物燃料 · 18秒成熟', en: 'High biofuel · 18s' },
  },
  {
    id: 'strawberry',
    name: { zh: '奶油草莓', en: 'Sweet Berry' },
    seedCost: 18,
    growTime: 22,
    biofuelYield: 36,
    partsYield: 34,
    unlockHarvests: 20,
    color: '#e64758',
    accent: '#ffd86b',
    desc: { zh: '下午茶必备 · 22秒成熟', en: 'Afternoon treat · 22s' },
  },
  {
    id: 'pumpkin',
    name: { zh: '大胖南瓜', en: 'Jumbo Pumpkin' },
    seedCost: 30,
    growTime: 28,
    biofuelYield: 60,
    partsYield: 58,
    unlockHarvests: 35,
    color: '#e57920',
    accent: '#f4a835',
    desc: { zh: '巨额燃料产出 · 28秒成熟', en: 'Massive fuel · 28s' },
  },
  {
    id: 'coffee',
    name: { zh: '续命金咖啡豆', en: 'Gold Coffee' },
    seedCost: 50,
    growTime: 32,
    biofuelYield: 105,
    partsYield: 100,
    unlockHarvests: 55,
    color: '#8a4f2b',
    accent: '#ffd452',
    desc: { zh: '打工人终极作物 · 顶级收益', en: 'Ultimate office crop · Top yield' },
  },
];

export const BUILDINGS: BuildingDef[] = [
  {
    type: 'plot',
    name: { zh: '开垦农田', en: 'Farm Plot' },
    costParts: 15,
    costBiofuel: 0,
    desc: { zh: '在草地上新增一块可耕种土地', en: 'Till a new farm plot on grass' },
    icon: '🟫',
  },
  {
    type: 'well',
    name: { zh: '石砌水井', en: 'Water Well' },
    costParts: 35,
    costBiofuel: 10,
    desc: { zh: '缩短浇水机器人往返补水距离', en: 'Faster water refills nearby' },
    icon: '💧',
  },
  {
    type: 'converter',
    name: { zh: '生物燃料机', en: 'Biofuel Press' },
    costParts: 50,
    costBiofuel: 15,
    desc: { zh: '更快把收获的作物转化为燃料与零件币', en: 'Turns crops into Biofuel & Parts' },
    icon: '⚙️',
  },
  {
    type: 'coffee_stand',
    name: { zh: '摸鱼咖啡摊', en: 'Coffee Stand' },
    costParts: 65,
    costBiofuel: 30,
    desc: { zh: '全场机器人干活速度 +15%（可叠加）', en: 'All bots work +15% faster' },
    icon: '☕',
  },
  {
    type: 'cat',
    name: { zh: '监工橘猫', en: 'Office Cat' },
    costParts: 40,
    costBiofuel: 15,
    desc: { zh: '全场作物生长 +10%，点击可撸猫', en: '+10% crop growth · Click to pet!' },
    icon: '🐱',
  },
  {
    type: 'scarecrow',
    name: { zh: '草帽稻草人', en: 'Scarecrow' },
    costParts: 25,
    costBiofuel: 8,
    desc: { zh: '田园氛围担当，周围作物收获 +15%', en: '+15% harvest bonus vibes' },
    icon: '🌾',
  },
  {
    type: 'lantern',
    name: { zh: '暖光田园灯', en: 'Cozy Lantern' },
    costParts: 20,
    costBiofuel: 5,
    desc: { zh: '傍晚自动亮起暖黄微光，超治愈', en: 'Glows warmly at golden dusk' },
    icon: '🏮',
  },
];

export const BOTS: BotDef[] = [
  {
    role: 'water',
    name: { zh: '浇水小蓝', en: 'Waterbot' },
    costParts: 30,
    costBiofuel: 15,
    desc: { zh: '自动去水井打水并浇灌干涸农田', en: 'Auto-refills at well & waters crops' },
    color: '#4ea8de',
    icon: '💧',
  },
  {
    role: 'harvest',
    name: { zh: '收割小黄', en: 'Harvestbot' },
    costParts: 45,
    costBiofuel: 25,
    desc: { zh: '自动收割成熟作物并送往生物燃料机', en: 'Auto-harvests & hauls to Biofuel Press' },
    color: '#f4b942',
    icon: '🌾',
  },
  {
    role: 'planter',
    name: { zh: '播种小绿', en: 'Planterbot' },
    costParts: 55,
    costBiofuel: 35,
    desc: { zh: '自动在空地上播撒当前选中的种子', en: 'Auto-plants selected crop on empty plots' },
    color: '#52b788',
    icon: '🌱',
  },
];

export const UPGRADES: UpgradeDef[] = [
  {
    id: 'bot_speed',
    name: { zh: '润滑履带', en: 'Oiled Treads' },
    desc: { zh: '所有机器人移动与作业速度 +20%', en: 'All bots move & work +20% faster' },
    baseCostParts: 40,
    baseCostBiofuel: 20,
    maxLevel: 5,
    icon: '⚡',
  },
  {
    id: 'crop_yield',
    name: { zh: '有机肥配方', en: 'Rich Compost' },
    desc: { zh: '作物转化零件币与生物燃料 +25%', en: '+25% Parts & Biofuel per harvest' },
    baseCostParts: 50,
    baseCostBiofuel: 25,
    maxLevel: 5,
    icon: '🌿',
  },
  {
    id: 'auto_water',
    name: { zh: '晨露保湿', en: 'Morning Dew' },
    desc: { zh: '浇水后土地湿润时长大幅延长', en: 'Watered soil stays moist much longer' },
    baseCostParts: 35,
    baseCostBiofuel: 18,
    maxLevel: 4,
    icon: '💦',
  },
  {
    id: 'biofuel_eff',
    name: { zh: '涡轮发酵仓', en: 'Turbo Boiler' },
    desc: { zh: '生物燃料机转化速度 +35%', en: 'Biofuel converters run +35% faster' },
    baseCostParts: 60,
    baseCostBiofuel: 30,
    maxLevel: 5,
    icon: '🔥',
  },
];

export const QUIPS: Record<Lang, string[]> = {
  zh: [
    '你开会，我帮你种田',
    '摸鱼能量 +1 ☕',
    '别卷了，看看麦子吧',
    '假装在看报表...',
    '浇完这片就喝咖啡',
    '今天也是丰收的一天',
    '老板走了吗？',
    '周报写完没呀？',
    '田里风好大，真舒服',
    '生物燃料咕嘟咕嘟~',
    '带薪种地，快乐加倍',
  ],
  en: [
    'Watering while you meet...',
    'Slacking energy +1 ☕',
    'Pretending to look busy...',
    'Coffee break soon!',
    'Crops growing nicely~',
    'Boss nearby? Press ESC!',
    'Paid to farm!',
    'Biofuel bubbling away~',
    'Cozy breeze today~',
  ],
};
