import { clamp, smoothstep } from '../core/math';

/** In-game clock. One day lasts DAY_SECONDS of real (simulated) time. */
export const DAY_SECONDS = 1200;
export const HOUR_SECONDS = DAY_SECONDS / 24;

export const MOON_PHASES = ['New Moon', 'Waxing Crescent', 'First Quarter', 'Waxing Gibbous', 'Full Moon', 'Waning Gibbous', 'Last Quarter', 'Waning Crescent'] as const;

export class GameTime {
  /** Total in-game hours since day 1, 00:00. */
  hours = 8;

  advance(realSeconds: number): void {
    this.hours += realSeconds / HOUR_SECONDS;
  }
  get day(): number {
    return Math.floor(this.hours / 24) + 1;
  }
  get hourOfDay(): number {
    return this.hours % 24;
  }
  get clock(): string {
    const h = Math.floor(this.hourOfDay), m = Math.floor((this.hourOfDay % 1) * 60);
    return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
  }
  /** 0 = full night, 1 = full day. Dawn 5-7, dusk 18-20. */
  get daylight(): number {
    const h = this.hourOfDay;
    if (h < 5 || h >= 20.5) return 0;
    if (h < 7.5) return smoothstep(5, 7.5, h);
    if (h > 18) return 1 - smoothstep(18, 20.5, h);
    return 1;
  }
  get isNight(): boolean {
    return this.daylight < 0.25;
  }
  /** 0..7 lunar phase; a cycle of 16 days. */
  get moonPhase(): number {
    return Math.floor(((this.hours / 24) % 16) / 2) % 8;
  }
  /** Moonlight strength 0..1 (full moon brightest). */
  get moonlight(): number {
    const p = this.moonPhase;
    return clamp(1 - Math.abs(p - 4) / 4, 0.05, 1);
  }
  get phaseName(): string {
    const h = this.hourOfDay;
    if (h < 5) return 'Deep Night';
    if (h < 7.5) return 'Dawn';
    if (h < 12) return 'Morning';
    if (h < 15) return 'Midday';
    if (h < 18) return 'Afternoon';
    if (h < 20.5) return 'Dusk';
    return 'Night';
  }
}
