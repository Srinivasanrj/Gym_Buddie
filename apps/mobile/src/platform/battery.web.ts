type Battery = { charging: boolean; level: number };

// Only Chrome, Edge and Opera tell. Elsewhere this is null, and nothing is asked.
export async function batteryLeft(): Promise<number | null> {
  try { const b = await (navigator as { getBattery?: () => Promise<Battery> }).getBattery?.(); return b && !b.charging ? b.level : null; } catch { return null; }
}
