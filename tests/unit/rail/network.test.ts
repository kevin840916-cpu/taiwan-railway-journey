// 靜態鐵道資料（D-53）：匯出檔可通過驗證，筆數與 manifest 一致，參照完整。
import { describe, expect, it } from "vitest";
import manifest from "@/data/rail/generated/manifest.json";
import raw from "@/data/rail/generated/rail-network.json";
import { buildRailNetwork, currentSite, getRailNetwork } from "@/data/rail/network";

describe("rail-network.json", () => {
  const net = getRailNetwork();

  it("筆數與 manifest 一致", () => {
    expect(net.systems).toHaveLength(manifest.counts.systems);
    expect(net.lines).toHaveLength(manifest.counts.lines);
    expect(net.stations).toHaveLength(manifest.counts.stations);
    expect(net.groups).toHaveLength(manifest.counts.groups);
    expect(net.segments).toHaveLength(manifest.counts.segments);
    for (const [system, n] of Object.entries(manifest.stationsBySystem)) {
      expect(net.stationsBySystem.get(system), system).toHaveLength(n);
    }
  });

  it("車站代碼唯一，現行站址都有座標（未知位置不得補假座標）", () => {
    expect(new Set(net.stations.map((s) => s.code)).size).toBe(net.stations.length);
    const missing = net.stations.filter((s) => {
      const site = currentSite(s);
      return !site || site.lon === null || site.lat === null;
    });
    expect(missing.map((s) => s.code)).toEqual([]);
  });

  it("每座有路線的系統，車站都掛在至少一條路線上", () => {
    const orphan = net.stations.filter(
      (s) => (net.linesBySystem.get(s.system)?.length ?? 0) > 0 && !net.linesByStation.has(s.code),
    );
    expect(orphan.map((s) => s.code)).toEqual([]);
  });

  it("轉乘群組成員屬於不同系統（BR-20、BR-22）", () => {
    for (const g of net.groups) {
      const systems = g.stations.map((c) => net.stationByCode.get(c)!.system);
      expect(new Set(systems).size, g.code).toBe(systems.length);
    }
  });
});

describe("buildRailNetwork 拒絕不一致的資料", () => {
  const clone = () => structuredClone(raw) as unknown as ReturnType<typeof getRailNetwork>;

  it("路線引用不存在的車站", () => {
    const d = clone();
    d.lines[0].variants[0].stations.push("no-such-station");
    expect(() => buildRailNetwork(d)).toThrow(/路線/);
  });

  it("群組成員與車站的群組欄位不一致", () => {
    const d = clone();
    const g = d.groups[0];
    d.stations.find((s) => s.code === g.stations[0])!.group = null;
    expect(() => buildRailNetwork(d)).toThrow(/群組/);
  });

  it("座標超出範圍", () => {
    const d = clone();
    d.stations[0].sites[0].lat = 123;
    expect(() => buildRailNetwork(d)).toThrow();
  });
});
