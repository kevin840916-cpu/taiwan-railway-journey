// TDX 擷取：OAuth2 client credentials 取得 token，下載端點原始回應到 data/raw/（.gitignore，不進 Git）。
// 金鑰只從環境變數讀取（TDX_CLIENT_ID、TDX_CLIENT_SECRET），不寫入任何檔案或日誌。
// ⚠️ Phase 2A 尚未對真實 API 執行（沒有金鑰）；Phase 2B 首次執行時需確認回應格式與速率限制。
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { TDX_API_BASE, TDX_SYSTEMS, TDX_TOKEN_URL, type TdxEndpointSet } from "./systems.mts";
import type { TdxRawBundle } from "./normalize.mts";

const RAW_ROOT = "data/raw/tdx";

async function fetchToken(): Promise<string> {
  const id = process.env.TDX_CLIENT_ID;
  const secret = process.env.TDX_CLIENT_SECRET;
  if (!id || !secret) {
    throw new Error(
      "缺少 TDX_CLIENT_ID／TDX_CLIENT_SECRET（請以雲端環境秘密提供，不要寫入檔案）。",
    );
  }
  const res = await fetch(TDX_TOKEN_URL, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "client_credentials",
      client_id: id,
      client_secret: secret,
    }),
  });
  if (!res.ok) throw new Error(`TDX token 取得失敗：HTTP ${res.status}`);
  const body = (await res.json()) as { access_token?: string };
  if (!body.access_token) throw new Error("TDX token 回應缺少 access_token");
  return body.access_token;
}

async function fetchJson(path: string, token: string): Promise<unknown> {
  const url = `${TDX_API_BASE}${path}?%24format=JSON`;
  for (let attempt = 1; ; attempt++) {
    const res = await fetch(url, {
      headers: { authorization: `Bearer ${token}`, accept: "application/json" },
    });
    if (res.ok) return res.json();
    // 429 超過頻率、423 並行過多：退避後重試（規格見 DATA_SOURCES §3.2）
    if ((res.status === 429 || res.status === 423) && attempt < 4) {
      await new Promise((r) => setTimeout(r, 2000 * attempt));
      continue;
    }
    throw new Error(`TDX ${path} 失敗：HTTP ${res.status}`);
  }
}

/** 下載單一系統的四個端點，回傳原始檔目錄。 */
export async function fetchSystem(systemCode: string, now = new Date()): Promise<string> {
  const endpoints = TDX_SYSTEMS[systemCode];
  if (!endpoints) throw new Error(`TDX 不支援系統 ${systemCode}`);
  const token = await fetchToken();
  const dir = join(RAW_ROOT, systemCode, now.toISOString().replace(/[:.]/g, "-"));
  await mkdir(dir, { recursive: true });
  const entries = Object.entries(endpoints).filter(
    (e): e is [keyof TdxRawBundle, string] => typeof e[1] === "string",
  );
  for (const [name, path] of entries) {
    const body = await fetchJson(path, token);
    await writeFile(join(dir, `${name}.json`), JSON.stringify(body));
  }
  await writeFile(
    join(dir, "manifest.json"),
    JSON.stringify({ systemCode, fetchedAt: now.toISOString(), endpoints }, null, 2),
  );
  return dir;
}

/** 讀取 fetchSystem 存下的原始檔。 */
export async function readRawBundle(
  dir: string,
  endpoints: TdxEndpointSet,
): Promise<{ raw: TdxRawBundle; fetchedAt: string | null }> {
  const read = async (name: string) =>
    JSON.parse(await readFile(join(dir, `${name}.json`), "utf8")) as unknown;
  const optional = async (name: string) => {
    try {
      return await read(name);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") return null;
      throw error;
    }
  };
  const manifest = (await optional("manifest")) as { fetchedAt?: string } | null;
  return {
    raw: {
      station: await read("station"),
      line: endpoints.line ? await read("line") : null,
      stationOfLine: await read("stationOfLine"),
      s2sDistance: await optional("s2sDistance"),
    },
    fetchedAt: manifest?.fetchedAt ?? null,
  };
}
