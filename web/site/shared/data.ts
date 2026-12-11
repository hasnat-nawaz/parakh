// All data here is SYNTHETIC — a made-up shop for UI mockups only.

export type Step = 'front' | 'back' | 'edges' | 'ends' | 'imei' | 'battery'
export type DefectType = 'scratch' | 'deep_scratch' | 'crack' | 'chip' | 'dent' | 'dead_pixels' | 'worn_keys'
export type Severity = 'light' | 'medium' | 'heavy'
export type Box = [number, number, number, number] // x1,y1,x2,y2 scaled 0–1000

export interface Defect {
  id: string
  step: Step
  type: DefectType
  severity: Severity
  area: 'screen' | 'body'
  box: Box
  confidence: number
  source: 'ai' | 'manual'
}

export interface Device {
  id: string
  type: 'phone' | 'laptop'
  make: string
  model: string
  storage: string
  color: string // body colour used in the illustration
  imeiLast4: string
  battery: number
  price: number
  status: 'review' | 'sealed' | 'sold'
  scannedAgo: string
  cardId?: string
  pta: string
  photo?: string // normalized studio photo; missing = shop still needs to add one
  /** The photo already shows its defects for real, so the app draws only the boxes, no extra scratch. */
  photoMarks?: boolean
  defects: Defect[]
}

export const SHOP = {
  name: 'Bilal Mobiles & Laptops',
  synthetic: '(SYNTHETIC)',
  city: 'Hafeez Centre, Lahore',
  whatsapp: '923001234567',
  owner: 'Bilal',
}

export const STEPS: { key: Step; title: string; hint: string; short: string }[] = [
  { key: 'front', title: 'Show the screen', hint: 'Screen off', short: 'Front' },
  { key: 'back', title: 'Show the back', hint: '', short: 'Back' },
  { key: 'edges', title: 'Show the sides', hint: 'Left and right', short: 'Sides' },
  { key: 'ends', title: 'Show top and bottom', hint: '', short: 'Ends' },
  { key: 'imei', title: 'Dial *#06#', hint: 'To show the IMEI', short: 'IMEI' },
  { key: 'battery', title: 'Open battery health', hint: 'Settings › Battery', short: 'Battery Health' },
]

let n = 0
const d = (step: Step, type: DefectType, severity: Severity, area: 'screen' | 'body', box: Box, confidence = 0.86): Defect => ({
  id: `df_${++n}`, step, type, severity, area, box, confidence, source: 'ai',
})

export const HERO_CARD_ID = 'PK-7F3K2'

// Photo boxes (0–1000) where the device sits in each normalized photo:
// iphone [304,110,696,890] · android [319,110,680,890] · laptop [90,219,910,780]
// Each listing gets its own photo or none. Never reuse a photo across listings.
const P = (id: string) => `/photos/${id}.jpg`

export const DEVICES: Device[] = [
  {
    id: 'd_8f2k', type: 'phone', make: 'Apple', model: 'iPhone 15 Pro', storage: '256 GB', color: '#4a5560', photo: P('iphone-graphite'),
    imeiLast4: '4821', battery: 87, price: 285000, status: 'review', scannedAgo: '2 min ago', cardId: HERO_CARD_ID, pta: 'Approved',
    defects: [
      d('back', 'scratch', 'light', 'body', [470, 610, 600, 660], 0.84),
      d('front', 'scratch', 'light', 'screen', [400, 330, 600, 380], 0.78),
    ],
  },
  {
    id: 'd_3m9q', type: 'phone', make: 'Samsung', model: 'Galaxy Z Fold5', storage: '256 GB', color: '#1d1d1f', photo: P('android-black'),
    imeiLast4: '0937', battery: 93, price: 262000, status: 'review', scannedAgo: '9 min ago', cardId: 'PK-H4WQ9', pta: 'Approved', defects: [],
  },
  {
    id: 'd_k4p1', type: 'laptop', make: 'Dell', model: 'Latitude 7420', storage: '256 GB SSD', color: '#3a3d42', photo: P('d_k4p1'), photoMarks: true,
    imeiLast4: '7Q2C', battery: 82, price: 96000, status: 'review', scannedAgo: '24 min ago', cardId: 'PK-D7LX4', pta: 'Not needed',
    defects: [d('front', 'worn_keys', 'light', 'body', [295, 455, 410, 530], 0.8)],
  },
  {
    id: 'd_7x2w', type: 'phone', make: 'Xiaomi', model: 'Redmi Note 12', storage: '128 GB', color: '#1d1d1f', photo: P('d_7x2w'), photoMarks: true,
    imeiLast4: '5512', battery: 88, price: 38000, status: 'review', scannedAgo: '31 min ago', cardId: 'PK-R5NE8', pta: 'Approved',
    defects: [d('back', 'scratch', 'light', 'body', [455, 640, 580, 700], 0.76)],
  },
  {
    id: 'd_m1a9', type: 'laptop', make: 'Apple', model: 'MacBook Pro 14', storage: '512 GB SSD', color: '#c9cbcf', photo: P('laptop-silver'),
    imeiLast4: 'F3K9', battery: 92, price: 289000, status: 'sealed', scannedAgo: 'Yesterday', cardId: 'PK-M2AV7', pta: 'Not needed', defects: [],
  },
  {
    id: 'd_q8n5', type: 'phone', make: 'Apple', model: 'iPhone 13', storage: '128 GB', color: '#4a5560', photo: P('d_q8n5'),
    imeiLast4: '3306', battery: 91, price: 139000, status: 'sealed', scannedAgo: 'Yesterday', cardId: 'PK-Q8TN5', pta: 'Approved', defects: [],
  },
  {
    id: 'd_t14g', type: 'laptop', make: 'Lenovo', model: 'ThinkPad T14', storage: '512 GB SSD', color: '#222', photo: P('d_t14g'),
    imeiLast4: '9P1T', battery: 85, price: 89000, status: 'sealed', scannedAgo: '2 days ago', cardId: 'PK-T4WG2', pta: 'Not needed', defects: [],
  },
  {
    id: 'd_v2r7', type: 'phone', make: 'Oppo', model: 'Reno 8', storage: '256 GB', color: '#1d1d1f', photo: P('d_v2r7'), photoMarks: true,
    imeiLast4: '8840', battery: 89, price: 62000, status: 'sealed', scannedAgo: '2 days ago', cardId: 'PK-M8TZ3', pta: 'Approved',
    defects: [d('back', 'scratch', 'light', 'body', [425, 428, 590, 485], 0.8)],
  },
  {
    id: 'd_e840', type: 'laptop', make: 'HP', model: 'EliteBook 840 G8', storage: '512 GB SSD', color: '#b8babd', photo: P('d_e840'), photoMarks: true,
    imeiLast4: '2H8E', battery: 78, price: 84000, status: 'sold', scannedAgo: '3 days ago', cardId: 'PK-E8HB6', pta: 'Not needed',
    defects: [d('front', 'scratch', 'light', 'body', [645, 688, 785, 738], 0.77)],
  },
  {
    id: 'd_z1c6', type: 'phone', make: 'Apple', model: 'iPhone 11', storage: '64 GB', color: '#4a5560', photo: P('d_z1c6'),
    imeiLast4: '1295', battery: 84, price: 72000, status: 'sold', scannedAgo: '3 days ago', cardId: 'PK-R2JX6', pta: 'Approved', defects: [],
  },
]

/** The step whose photo stands for the device in listings. */
export const coverStep = (dev: Device): Step => (dev.type === 'laptop' ? 'front' : 'back')
export const deviceByCard = (id?: string) => DEVICES.find(x => x.cardId === id) ?? DEVICES[0]

export const HERO = DEVICES[0]

export const CARD = {
  id: HERO_CARD_ID,
  sealedAt: '11 Dec 2026, 4:42 PM',
  sha256: '9f2c4e81a7d03b6e5f1c28a94d70e3b2c6f8a15d40e97b3c21f6d8a0e4b7c935',
  warranty: '7 days on screen & board, from the shop',
  warrantyFull: '7 days on screen & board, from the shop',
  pta: 'Approved',
  ptaDate: '10 Dec',
  notTested: 'Not checked: water damage, inside repairs',
}

export const rs = (v: number) => 'Rs ' + v.toLocaleString('en-IN')
export const maskImei = (last4: string) => `•• •••••• ••• ${last4}`
export const waLink = (cardId: string) => `https://wa.me/${SHOP.whatsapp}?text=Parakh%20${cardId}`
