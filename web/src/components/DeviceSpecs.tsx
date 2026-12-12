import { notCheckedLabel } from '../../../shared/normalize';
import { ramText, screenText, storageText } from '../../../shared/format';
import type { Device } from '../../../shared/types';
import { BatteryBar } from './ui';

const yesNo = (v: boolean | null) => (v == null ? null : v ? 'Yes' : 'No');

export function KeySpecs({ device, compact = false }: { device: Omit<Device, 'serialLast4'>; compact?: boolean }) {
  const items = [
    { k: 'CPU', v: device.cpu },
    { k: 'RAM', v: ramText(device) },
    { k: 'Storage', v: storageText(device) },
    { k: 'Screen', v: screenText(device) },
  ];
  return (
    <div className={`grid grid-cols-2 gap-2 ${compact ? '' : 'sm:grid-cols-4'}`}>
      {items.map((i) => (
        <div key={i.k} className="rounded-xl bg-ink/[.03] px-3 py-2.5">
          <div className="text-[11px] font-medium uppercase tracking-wide text-muted">{i.k}</div>
          <div className="mt-0.5 text-sm font-semibold leading-snug">{i.v ?? 'Not checked'}</div>
        </div>
      ))}
    </div>
  );
}

export function HealthBlock({ device, hideUnknown = false }: { device: Omit<Device, 'serialLast4'>; hideUnknown?: boolean }) {
  const b = device.battery;
  const batteryPct = b?.healthPct ?? null;
  const cycles = b?.cycles ?? null;
  return (
    <div className="space-y-4">
      {(!hideUnknown || batteryPct !== null || cycles !== null) && (
        <div>
          <div className="mb-1.5 flex items-center justify-between text-sm">
            <span className="font-medium">{batteryPct === null && hideUnknown ? 'Battery' : 'Battery health'}</span>
            {(!hideUnknown || cycles !== null) && (
              <span className="text-xs text-muted">Cycles: {cycles ?? 'Not checked'}</span>
            )}
          </div>
          {(!hideUnknown || batteryPct !== null) && <BatteryBar pct={batteryPct} />}
          {!hideUnknown && b?.note && <p className="mt-1 text-xs text-muted">{b.note}</p>}
        </div>
      )}
      {(!hideUnknown || device.disks.length > 0) && (
        <div className="space-y-1.5">
          <div className="text-sm font-medium">{hideUnknown ? 'Storage' : 'Storage health'}</div>
          {device.disks.length === 0 && <p className="text-sm text-muted">Not checked</p>}
          {device.disks.map((d, i) => {
            const health = hideUnknown && d.health?.toLowerCase() === 'unknown' ? null : d.health;
            const status = [health ?? (hideUnknown ? null : 'Not checked'), d.wearPct == null ? null : `${d.wearPct}% wear`]
              .filter(Boolean)
              .join(' · ');
            return (
              <div key={i} className="flex items-center justify-between rounded-xl bg-ink/[.03] px-3 py-2 text-sm">
                <span>{[d.sizeGb ? `${d.sizeGb} GB` : null, d.type, d.bus].filter(Boolean).join(' · ') || 'Disk'}</span>
                {status && <span className={`font-semibold ${health === 'Healthy' ? 'text-fir' : health ? 'text-danger' : 'text-muted'}`}>{status}</span>}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

export function FullSpecs({ device, showSerial = false, hideUnknown = false }: {
  device: Device | Omit<Device, 'serialLast4'>;
  showSerial?: boolean;
  hideUnknown?: boolean;
}) {
  const rows: [string, string | number | null][] = [
    ['Make / model', [device.make, device.model].filter(Boolean).join(' ') || null],
    ['CPU', device.cpu],
    ['Cores / threads', device.cores ? `${device.cores} / ${device.threads ?? '?'}` : null],
    ['RAM', device.ramGb ? `${device.ramGb} GB ${device.ramType ?? ''}${device.ramSpeedMTs ? ` · ${device.ramSpeedMTs} MT/s` : ''}${device.ramModules ? ` · ${device.ramModules} stick(s)` : ''}` : null],
    ['Graphics', device.gpu],
    ['Screen', screenText(device)],
    ['Touchscreen', yesNo(device.screen.touch)],
    ['Windows', device.os ? `${device.os}${device.windowsLicensed === true ? ' (activated)' : device.windowsLicensed === false ? ' (not activated)' : ''}` : null],
    ['Camera', yesNo(device.hardware.camera)],
    ['Wi-Fi', yesNo(device.hardware.wifi)],
    ['Bluetooth', yesNo(device.hardware.bluetooth)],
    ['Speakers / audio', yesNo(device.hardware.audio)],
  ];
  if (showSerial && 'serialLast4' in device) rows.push(['Serial (last 4)', device.serialLast4 ? `••••${device.serialLast4}` : null]);
  if (showSerial) rows.push(['User accounts on laptop', device.userAccountsLeft]);
  return (
    <dl className="divide-y divide-ink/8 text-sm">
      {rows.filter(([, value]) => !hideUnknown || value != null).map(([k, v]) => (
        <div key={k} className="flex justify-between gap-4 py-2">
          <dt className="text-muted">{k}</dt>
          <dd className="text-right font-medium">{v ?? 'Not checked'}</dd>
        </div>
      ))}
    </dl>
  );
}

export function NotCheckedList({ device }: { device: Omit<Device, 'serialLast4'> }) {
  const list = [...new Set(device.notChecked.map(notCheckedLabel))];
  if (!list.length) return null;
  return (
    <div className="flex flex-wrap gap-1.5">
      {list.map((x) => (
        <span key={x} className="rounded-full border border-dashed border-ink/25 px-2.5 py-0.5 text-xs text-muted">
          {x}: not checked
        </span>
      ))}
    </div>
  );
}
