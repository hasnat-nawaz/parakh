// Turns the raw probe JSON (from parakh-probe.ps1) into a clean card.device.
// Rules (from the build brief):
//  - Any field can be null. Never invent a value.
//  - Battery cycles: 0 cycles with health < 95% is a firmware lie -> null + "not checked".
//  - Disk wear: 0% wear with no power-on hours means Windows didn't really read it -> null.
//  - Clean names for display: strip (R), (TM), "Inc." etc.
// This function never throws on weird input: it coerces and falls back to null.

import type { Device, DiskInfo } from './types';

type Obj = Record<string, unknown>;

const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v);

/** PowerShell sometimes turns a one-item array into a plain object. Always give back an array. */
export function asArray(v: unknown): unknown[] {
  if (v === null || v === undefined) return [];
  return Array.isArray(v) ? v : [v];
}

export function num(v: unknown): number | null {
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  if (typeof v === 'string' && v.trim() !== '' && Number.isFinite(Number(v))) return Number(v);
  return null;
}

export function str(v: unknown, max = 200): string | null {
  if (typeof v === 'number' || typeof v === 'boolean') v = String(v);
  if (typeof v !== 'string') return null;
  const s = v.replace(/\s+/g, ' ').trim();
  return s ? s.slice(0, max) : null;
}

export function bool(v: unknown): boolean | null {
  if (typeof v === 'boolean') return v;
  if (v === 'true' || v === 'True') return true;
  if (v === 'false' || v === 'False') return false;
  return null;
}

/** Remove trademark junk: "Intel(R) Core(TM)" -> "Intel Core". */
export function stripMarks(s: string): string {
  return s
    .replace(/\((R|TM|C)\)/gi, '')
    .replace(/[®™©]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export function cleanMake(make: string | null): string | null {
  if (!make) return null;
  const m = stripMarks(make);
  const lower = m.toLowerCase();
  if (lower.startsWith('dell')) return 'Dell';
  if (lower.includes('hewlett') || lower === 'hp' || lower.startsWith('hp ')) return 'HP';
  if (lower.startsWith('lenovo')) return 'Lenovo';
  if (lower.startsWith('asus')) return 'ASUS';
  if (lower.startsWith('acer')) return 'Acer';
  if (lower.startsWith('apple')) return 'Apple';
  if (lower.startsWith('microsoft')) return 'Microsoft';
  if (lower.startsWith('toshiba') || lower.startsWith('dynabook')) return 'Toshiba';
  if (lower.startsWith('samsung')) return 'Samsung';
  if (lower.startsWith('msi') || lower.startsWith('micro-star')) return 'MSI';
  if (lower.startsWith('huawei')) return 'Huawei';
  if (lower.startsWith('fujitsu')) return 'Fujitsu';
  // Generic clean-up: drop company suffixes.
  const cleaned = m.replace(/[,.]?\s*(Inc|Corp|Corporation|Co|Ltd|Limited|LLC|Computer)\.?$/i, '').trim();
  return cleaned || null;
}

/** "12th Gen Intel(R) Core(TM) i7-1265U" -> "Intel Core i7-1265U (12th Gen)" */
export function cleanCpu(cpu: string | null): string | null {
  if (!cpu) return null;
  let c = stripMarks(cpu)
    .replace(/\bCPU\b/gi, '')
    .replace(/@\s*[\d.]+\s*GHz/i, '')
    .replace(/\s+with Radeon.*$/i, '')
    .replace(/\s+\d+-Core Processor$/i, '')
    .replace(/\s+Processor$/i, '')
    .replace(/\s+/g, ' ')
    .trim();
  const gen = c.match(/^(\d+(?:st|nd|rd|th) Gen)\s+(.*)$/i);
  if (gen) c = `${gen[2]} (${gen[1]})`;
  return c || null;
}

export function cleanOs(os: string | null): string | null {
  if (!os) return null;
  return stripMarks(os).replace(/^Microsoft\s+/i, '').trim() || null;
}

export function cleanGpu(gpu: string | null): string | null {
  if (!gpu) return null;
  return stripMarks(gpu)
    .split('/')
    .map((g) => g.trim())
    .filter(Boolean)
    .join(' + ');
}

const SMBIOS_RAM: Record<number, string> = {
  18: 'DDR', 19: 'DDR2', 20: 'DDR', 21: 'DDR2', 24: 'DDR3', 26: 'DDR4',
  27: 'LPDDR', 28: 'LPDDR2', 29: 'LPDDR3', 30: 'LPDDR4', 34: 'DDR5', 35: 'LPDDR5',
};

export function ramTypeFromSmbios(code: number | null): string {
  if (code === null) return 'Unknown';
  return SMBIOS_RAM[code] ?? 'Unknown';
}

function round(n: number | null, digits = 0): number | null {
  if (n === null) return null;
  const f = 10 ** digits;
  return Math.round(n * f) / f;
}

/** Lenovo reports a machine-type code like "20XW0026US" as the model. The probe also sends modelName. */
function pickModel(make: string | null, model: string | null, modelName: string | null): string | null {
  const looksLikeCode = !!model && /^[0-9A-Z]{8,12}$/.test(model) && /\d/.test(model);
  if (modelName && (looksLikeCode || !model) && !/^(none|default string|to be filled)/i.test(modelName)) {
    return modelName;
  }
  if (make && model && model.toLowerCase().startsWith(make.toLowerCase() + ' ')) {
    return model.slice(make.length + 1).trim();
  }
  return model;
}

export interface NormalizeResult {
  device: Device;
  fingerprint: string;
}

export function normalizeProbe(raw: unknown): NormalizeResult {
  const r: Obj = isObj(raw) ? raw : {};
  const win: Obj = isObj(r.windows) ? r.windows : {};
  const notChecked = new Set<string>(asArray(r.notChecked).map((x) => str(x)).filter((x): x is string => !!x));
  const notes: string[] = [];

  const make = cleanMake(str(r.make));
  const model = pickModel(make, str(r.model ? stripMarks(String(r.model)) : null), str(r.modelName));

  // ---- Battery (prefer the top-level summary, fall back to the first pack) ----
  let battery: Device['battery'] = null;
  const packs = asArray(win.batteryPacks).filter(isObj);
  const b: Obj | null = isObj(r.battery) ? r.battery : packs[0] ?? null;
  if (b) {
    const designMWh = num(b.designMWh);
    const fullMWh = num(b.fullMWh);
    let healthPct = num(b.healthPct);
    if (healthPct === null && designMWh && fullMWh) healthPct = Math.round((100 * fullMWh) / designMWh);
    let cycles = num(b.cycles);
    let note: string | null = null;
    if (healthPct !== null) healthPct = Math.max(0, Math.min(100, Math.round(healthPct)));
    if (cycles === 0 && healthPct !== null && healthPct < 95) {
      cycles = null;
      note = 'Firmware reports 0 cycles; not trusted';
      notChecked.add('battery.cycles');
    }
    if (healthPct !== null || designMWh !== null || fullMWh !== null) {
      battery = { healthPct, designMWh, fullMWh, cycles, note };
    }
  }
  if (!battery) notChecked.add('battery.healthPct');

  // ---- Disks ----
  const disks: DiskInfo[] = asArray(r.disks)
    .filter(isObj)
    .map((d, i) => {
      let wearPct = num(d.wearPct);
      const powerOnHours = num(d.powerOnHours);
      if (wearPct === 0 && powerOnHours === null) {
        wearPct = null;
        notChecked.add(`disks[${i}].wearPct`);
      }
      const sizeGb = num(d.sizeGb);
      return {
        type: str(d.type),
        sizeGb: sizeGb === null ? null : Math.round(sizeGb),
        bus: str(d.bus),
        model: str(d.model ? stripMarks(String(d.model)) : null),
        health: str(d.health),
        wearPct,
        powerOnHours,
      };
    });

  // ---- RAM ----
  const modules = asArray(win.memoryModules).filter(isObj);
  const firstType = modules.length ? num(modules[0].smbiosMemoryType) : null;
  const speeds = modules.map((m) => num(m.configuredSpeedMTs)).filter((x): x is number => x !== null);
  const ramGb = num(r.ramGb);

  // ---- Screen ----
  const panel: Obj = isObj(win.internalPanel) ? win.internalPanel : {};
  const mode: Obj = isObj(win.activeDisplayMode) ? win.activeDisplayMode : {};
  const w = num(panel.preferredWidthPx) ?? num(mode.widthPx);
  const h = num(panel.preferredHeightPx) ?? num(mode.heightPx);

  // ---- User accounts ----
  const profiles: Obj = isObj(r.userProfiles) ? r.userProfiles : {};
  const userAccountsLeft = num(profiles.count);
  if (userAccountsLeft !== null && userAccountsLeft > 1) {
    notes.push('Old user account found: wipe before sale');
  }

  const device: Device = {
    type: str(r.type) ?? 'laptop',
    make,
    model,
    serialLast4: str(r.serialLast4, 4),
    cpu: cleanCpu(str(r.cpu)),
    cores: num(r.cores),
    threads: num(win.logicalProcessors),
    ramGb: ramGb === null ? null : round(ramGb, ramGb >= 4 ? 0 : 1),
    ramType: modules.length ? ramTypeFromSmbios(firstType) : null,
    ramSpeedMTs: speeds.length ? Math.max(...speeds) : null,
    ramModules: modules.length || null,
    gpu: cleanGpu(str(r.gpu)),
    os: cleanOs(str(r.os)),
    windowsLicensed: bool(win.windowsLicensed),
    screen: {
      sizeInches: round(num(panel.approximateSizeInches), 1),
      resolution: w && h ? `${w}x${h}` : null,
      refreshHz: num(mode.refreshHz),
      touch: bool(r.touchscreen),
    },
    battery,
    disks,
    hardware: {
      camera: bool(win.cameraDetected),
      wifi: bool(win.wiFiAdapterDetected),
      bluetooth: bool(win.bluetoothDeviceDetected),
      audio: bool(win.audioEndpointDetected),
      tpm: bool(win.tpmPresent),
    },
    userAccountsLeft,
    notChecked: [...notChecked].sort(),
    notes,
    probeVersion: str(r.probeVersion, 20),
    collectedAt: str(r.collectedAt, 40),
  };

  const fingerprint = [device.make, device.model, device.serialLast4, device.cpu, device.ramGb]
    .map((x) => String(x ?? '').toLowerCase())
    .join('|');

  return { device, fingerprint };
}

/** True if the report has at least something that identifies the machine. */
export function probeLooksValid(raw: unknown): boolean {
  if (!isObj(raw)) return false;
  return !!(str(raw.make) || str(raw.model) || str(raw.cpu));
}

/** Human label for a notChecked path, e.g. "disks[0].wearPct" -> "SSD wear level". */
export function notCheckedLabel(path: string): string {
  const p = path.replace(/disks\[\d+\]/, 'disk');
  const map: Record<string, string> = {
    'battery.cycles': 'Battery charge cycles',
    'battery.healthPct': 'Battery health',
    'battery.designMWh': 'Battery design capacity',
    'battery.fullMWh': 'Battery full capacity',
    'disk.wearPct': 'SSD wear level',
    'disk.powerOnHours': 'SSD power-on hours',
    'disk.uncorrectedReadErrors': 'SSD read error count',
    'disk.uncorrectedWriteErrors': 'SSD write error count',
    'disk.health': 'Disk health',
    'disk.type': 'Disk type',
    disks: 'Storage',
    serialLast4: 'Serial number',
    touchscreen: 'Touchscreen',
    'windows.windowsLicensed': 'Windows license',
    'windows.cameraDetected': 'Camera',
    'windows.wiFiAdapterDetected': 'Wi-Fi',
    'windows.bluetoothDeviceDetected': 'Bluetooth',
    'windows.audioEndpointDetected': 'Speakers / audio',
    'windows.batteryChargePct': 'Battery charge level',
    'windows.internalPanel': 'Screen panel details',
    'windows.tpmPresent': 'TPM chip',
    'windows.secureBootEnabled': 'Secure Boot',
    'userProfiles.count': 'Old user accounts',
  };
  if (map[p]) return map[p];
  const last = p.split('.').pop() ?? p;
  return last.replace(/([a-z])([A-Z])/g, '$1 $2').replace(/^./, (c) => c.toUpperCase());
}

/** Only these "not checked" items are worth showing to a buyer. */
export function buyerRelevantNotChecked(paths: string[]): string[] {
  const keep = /^(battery\.|disks\[\d+\]\.(wearPct|powerOnHours|health|uncorrected)|touchscreen|windows\.(windowsLicensed|cameraDetected|wiFiAdapterDetected|bluetoothDeviceDetected|audioEndpointDetected)|disks$)/;
  return [...new Set(paths.filter((p) => keep.test(p)).map(notCheckedLabel))];
}
