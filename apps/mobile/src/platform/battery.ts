import { BatteryState, getPowerStateAsync } from 'expo-battery';

// How full the battery is, from 0 to 1. null when it is charging or cannot be read.
export async function batteryLeft(): Promise<number | null> {
  try { const p = await getPowerStateAsync(); return p.batteryState === BatteryState.UNPLUGGED && p.batteryLevel >= 0 ? p.batteryLevel : null; } catch { return null; }
}
