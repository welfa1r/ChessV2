// Almacenamiento de salas.
// - En producción (Vercel) usa Redis por REST (Upstash, desde el Marketplace de Vercel).
// - En local, si no hay variables de entorno, guarda las salas en memoria.

const URL = process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL;
const TOKEN = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN;
const TTL_SECONDS = 60 * 60 * 24; // las salas caducan tras 24 h sin uso

export const usingRedis = Boolean(URL && TOKEN);

const g = globalThis as unknown as { __rooms?: Map<string, string> };
const memory = (g.__rooms ??= new Map<string, string>());

async function redis(cmd: (string | number)[]): Promise<unknown> {
  const res = await fetch(URL!, {
    method: "POST",
    headers: { Authorization: `Bearer ${TOKEN}`, "Content-Type": "application/json" },
    body: JSON.stringify(cmd),
    cache: "no-store",
  });
  if (!res.ok) throw new Error(`Redis respondió ${res.status}`);
  const data = (await res.json()) as { result?: unknown; error?: string };
  if (data.error) throw new Error(data.error);
  return data.result;
}

export async function getRaw(key: string): Promise<string | null> {
  if (!usingRedis) return memory.get(key) ?? null;
  return (await redis(["GET", key])) as string | null;
}

export async function setRaw(key: string, value: string): Promise<void> {
  if (!usingRedis) {
    memory.set(key, value);
    return;
  }
  await redis(["SET", key, value, "EX", TTL_SECONDS]);
}

export async function insertRaw(key: string, value: string): Promise<boolean> {
  if (usingRedis) return await redis(["SET", key, value, "NX", "EX", TTL_SECONDS]) === "OK";
  if (memory.has(key)) return false;
  memory.set(key, value);
  return true;
}

const localLocks = new Map<string, Promise<void>>();

// Bloqueo sencillo para que dos jugadas simultáneas no se pisen.
export async function withLock<T>(key: string, fn: () => Promise<T>): Promise<T> {
  if (!usingRedis) {
    const previous = localLocks.get(key) ?? Promise.resolve();
    const run = previous.then(fn);
    const done = run.then(() => {}, () => {});
    localLocks.set(key, done);
    try {
      return await run;
    } finally {
      if (localLocks.get(key) === done) localLocks.delete(key);
    }
  }
  const lockKey = `lock:${key}`;
  for (let i = 0; i < 20; i++) {
    const ok = await redis(["SET", lockKey, "1", "NX", "PX", 3000]);
    if (ok === "OK") {
      try {
        return await fn();
      } finally {
        await redis(["DEL", lockKey]).catch(() => {});
      }
    }
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error("La sala está ocupada, inténtalo otra vez.");
}
