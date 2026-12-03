// Conserva el asiento y las preferencias de quienes jugaron con el prefijo anterior.
export function readStoredValue(storage: Storage, key: `chess-v2-${string}`): string | null {
  const value = storage.getItem(key);
  if (value !== null) return value;

  const previousKey = key.replace("-v2-", "2-");
  const previousValue = storage.getItem(previousKey);
  if (previousValue !== null) {
    try {
      storage.setItem(key, previousValue);
      storage.removeItem(previousKey);
    } catch {
      // Un navegador con la cuota llena todavía puede leer el valor anterior.
    }
  }
  return previousValue;
}
