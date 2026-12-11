import { describe, expect, it } from 'vitest';
import sample from './fixtures/sample-report.json';
import { asArray, cleanCpu, cleanMake, normalizeProbe, probeLooksValid } from './normalize';

describe('normalizeProbe (real Dell Latitude 7430 report)', () => {
  const { device, fingerprint } = normalizeProbe(sample);

  it('cleans names', () => {
    expect(device.make).toBe('Dell');
    expect(device.model).toBe('Latitude 7430');
    expect(device.cpu).toBe('Intel Core i7-1265U (12th Gen)');
    expect(device.gpu).toBe('Intel Iris Xe Graphics');
    expect(device.os).toBe('Windows 11 Pro');
  });

  it('reads RAM, screen, threads', () => {
    expect(device.ramGb).toBe(32);
    expect(device.ramType).toBe('DDR4');
    expect(device.ramSpeedMTs).toBe(3200);
    expect(device.ramModules).toBe(2);
    expect(device.threads).toBe(12);
    expect(device.screen).toEqual({ sizeInches: 13.9, resolution: '1920x1080', refreshHz: 60, touch: true });
  });

  it('distrusts 0 battery cycles when health < 95%', () => {
    expect(device.battery?.healthPct).toBe(73);
    expect(device.battery?.cycles).toBeNull();
    expect(device.battery?.note).toMatch(/not trusted/);
    expect(device.notChecked).toContain('battery.cycles');
  });

  it('distrusts 0% disk wear when power-on hours are missing', () => {
    expect(device.disks[0].wearPct).toBeNull();
    expect(device.disks[0].health).toBe('Healthy');
    expect(device.disks[0].sizeGb).toBe(512);
    expect(device.notChecked).toContain('disks[0].wearPct');
    expect(device.notChecked).toContain('disks[0].powerOnHours');
  });

  it('builds a stable fingerprint', () => {
    expect(fingerprint).toBe('dell|latitude 7430|ymn3|intel core i7-1265u (12th gen)|32');
  });
});

describe('normalizeProbe edge cases', () => {
  it('never throws on junk', () => {
    expect(() => normalizeProbe(null)).not.toThrow();
    expect(() => normalizeProbe('hello')).not.toThrow();
    expect(() => normalizeProbe({ disks: 'x', windows: [] })).not.toThrow();
  });

  it('accepts a single disk object instead of an array (PowerShell quirk)', () => {
    const { device } = normalizeProbe({ make: 'HP', disks: { type: 'SSD', sizeGb: 256.06, wearPct: 3, powerOnHours: 1200 } });
    expect(device.disks).toHaveLength(1);
    expect(device.disks[0].wearPct).toBe(3);
  });

  it('keeps real battery cycles', () => {
    const { device } = normalizeProbe({ make: 'HP', battery: { healthPct: 88, cycles: 210 } });
    expect(device.battery?.cycles).toBe(210);
  });

  it('keeps 0 cycles on a near-new battery', () => {
    const { device } = normalizeProbe({ make: 'HP', battery: { healthPct: 99, cycles: 0 } });
    expect(device.battery?.cycles).toBe(0);
  });

  it('flags old user accounts', () => {
    const { device } = normalizeProbe({ make: 'HP', userProfiles: { count: 3 } });
    expect(device.notes).toContain('Old user account found: wipe before sale');
  });

  it('uses modelName for Lenovo machine-type codes', () => {
    const { device } = normalizeProbe({ make: 'LENOVO', model: '20XW0026US', modelName: 'ThinkPad X1 Carbon Gen 9' });
    expect(device.make).toBe('Lenovo');
    expect(device.model).toBe('ThinkPad X1 Carbon Gen 9');
  });

  it('helpers', () => {
    expect(asArray(undefined)).toEqual([]);
    expect(asArray({ a: 1 })).toEqual([{ a: 1 }]);
    expect(cleanMake('Hewlett-Packard')).toBe('HP');
    expect(cleanCpu('AMD Ryzen 5 5500U with Radeon Graphics')).toBe('AMD Ryzen 5 5500U');
    expect(cleanCpu('Intel(R) Core(TM) i5-8350U CPU @ 1.70GHz')).toBe('Intel Core i5-8350U');
    expect(probeLooksValid({})).toBe(false);
    expect(probeLooksValid({ cpu: 'x' })).toBe(true);
  });
});
