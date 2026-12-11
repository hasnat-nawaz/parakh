// Stand-in "photos": simple SVG illustrations of a device on a lightbox, one per scan step.
// Device body spans roughly x 300–700, y 100–900 in the 0–1000 box space.
import type { Device, Step } from './data'

interface Props {
  step: Step
  device: Device
  backdrop?: string // lightbox floor colour
  className?: string
}

export function DeviceArt({ step, device, backdrop = '#f3f2ee', className = '' }: Props) {
  const body = device.color
  const laptop = device.type === 'laptop'
  return (
    <svg viewBox="0 0 300 400" className={`block w-full h-full ${className}`} preserveAspectRatio="xMidYMid slice" aria-hidden>
      <defs>
        <radialGradient id={`lb-${step}`} cx="50%" cy="45%" r="75%">
          <stop offset="0%" stopColor={backdrop} />
          <stop offset="100%" stopColor={shade(backdrop, -14)} />
        </radialGradient>
        <linearGradient id={`gl-${step}`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#fff" stopOpacity=".14" />
          <stop offset="45%" stopColor="#fff" stopOpacity="0" />
        </linearGradient>
      </defs>
      <rect width="300" height="400" fill={`url(#lb-${step})`} />
      <ellipse cx="150" cy="368" rx="80" ry="8" fill="#000" opacity=".07" />

      {laptop && (step === 'front' || step === 'back') ? (
        step === 'front' ? (
          <g>
            <rect x="80" y="70" width="140" height="120" rx="8" fill="#1b1d20" />
            <rect x="87" y="77" width="126" height="104" rx="3" fill="#24272c" />
            <rect x="87" y="77" width="126" height="104" rx="3" fill={`url(#gl-${step})`} />
            <path d="M70 196 H230 L246 330 H54 Z" fill={body} />
            {Array.from({ length: 4 }).map((_, r) =>
              Array.from({ length: 10 }).map((_, c) => (
                <rect key={`${r}-${c}`} x={76 + c * 15 + r * 2} y={208 + r * 17} width="11" height="12" rx="2" fill={shade(body, -18)} />
              )),
            )}
            <rect x="125" y="282" width="50" height="30" rx="3" fill={shade(body, -10)} />
          </g>
        ) : (
          <g>
            <rect x="60" y="80" width="180" height="250" rx="10" fill={body} />
            <rect x="60" y="80" width="180" height="250" rx="10" fill={`url(#gl-${step})`} />
            <circle cx="150" cy="205" r="16" fill="none" stroke={shade(body, 22)} strokeWidth="3" />
          </g>
        )
      ) : step === 'front' ? (
        <g>
          <rect x="90" y="40" width="120" height="320" rx="20" fill="#121417" />
          <rect x="96" y="46" width="108" height="308" rx="15" fill="#1b1e22" />
          <rect x="96" y="46" width="108" height="308" rx="15" fill={`url(#gl-${step})`} />
          <rect x="133" y="54" width="34" height="9" rx="4.5" fill="#000" />
        </g>
      ) : step === 'back' ? (
        <g>
          <rect x="90" y="40" width="120" height="320" rx="20" fill={body} />
          <rect x="90" y="40" width="120" height="320" rx="20" fill={`url(#gl-${step})`} />
          <rect x="100" y="50" width="48" height="48" rx="12" fill={shade(body, -16)} />
          <circle cx="113" cy="63" r="8" fill="#111" stroke={shade(body, 20)} strokeWidth="2" />
          <circle cx="135" cy="85" r="8" fill="#111" stroke={shade(body, 20)} strokeWidth="2" />
          <circle cx="137" cy="62" r="3" fill="#e9e3c9" />
        </g>
      ) : step === 'edges' ? (
        <g>
          <rect x="110" y="40" width="22" height="320" rx="9" fill={shade(body, -6)} />
          <rect x="168" y="40" width="22" height="320" rx="9" fill={shade(body, -6)} />
          <rect x="106" y="110" width="4" height="26" rx="2" fill={shade(body, -25)} />
          <rect x="106" y="146" width="4" height="26" rx="2" fill={shade(body, -25)} />
          <rect x="190" y="130" width="4" height="40" rx="2" fill={shade(body, -25)} />
        </g>
      ) : step === 'ends' ? (
        <g>
          <rect x="75" y="140" width="150" height="22" rx="9" fill={shade(body, -6)} />
          <rect x="75" y="230" width="150" height="22" rx="9" fill={shade(body, -6)} />
          <rect x="136" y="237" width="28" height="8" rx="4" fill="#111" />
          {[100, 108, 116, 184, 192, 200].map(x => <circle key={x} cx={x} cy="241" r="2" fill="#222" />)}
        </g>
      ) : (
        <g>
          <rect x="90" y="40" width="120" height="320" rx="20" fill="#121417" />
          <rect x="96" y="46" width="108" height="308" rx="15" fill="#f7f7f8" />
          <rect x="133" y="54" width="34" height="9" rx="4.5" fill="#000" />
          {step === 'imei' ? (
            <g fontFamily="Inter, sans-serif" textAnchor="middle">
              <text x="150" y="150" fontSize="11" fontWeight="700" fill="#111">Device info</text>
              <text x="150" y="180" fontSize="8" fill="#666">IMEI1</text>
              <text x="150" y="194" fontSize="9" fill="#111" fontFamily="JetBrains Mono, monospace">35 •••••• ••• {device.imeiLast4}</text>
              <rect x="114" y="186" width="58" height="10" rx="2" fill="#cfd2d8" opacity=".9" />
              <text x="150" y="222" fontSize="8" fill="#666">IMEI2</text>
              <rect x="114" y="228" width="72" height="10" rx="2" fill="#cfd2d8" />
              <text x="150" y="262" fontSize="7" fill="#999">OK</text>
            </g>
          ) : (
            <g fontFamily="Inter, sans-serif">
              <text x="108" y="112" fontSize="10" fontWeight="700" fill="#111">Battery Health</text>
              <rect x="106" y="126" width="88" height="54" rx="6" fill="#fff" stroke="#e5e5e8" />
              <text x="114" y="146" fontSize="7" fill="#666">Maximum Capacity</text>
              <text x="114" y="168" fontSize="16" fontWeight="700" fill="#111">{device.battery}%</text>
              <rect x="106" y="190" width="88" height="40" rx="6" fill="#fff" stroke="#e5e5e8" />
              <text x="114" y="208" fontSize="7" fill="#666">Peak Performance</text>
              <text x="114" y="221" fontSize="7" fill="#1a7f3c">Normal</text>
            </g>
          )}
        </g>
      )}
    </svg>
  )
}

function shade(hex: string, pct: number) {
  const n = parseInt(hex.slice(1), 16)
  const f = (c: number) => Math.max(0, Math.min(255, Math.round(c + (pct / 100) * 255)))
  const r = f(n >> 16), g = f((n >> 8) & 255), b = f(n & 255)
  return '#' + ((r << 16) | (g << 8) | b).toString(16).padStart(6, '0')
}
