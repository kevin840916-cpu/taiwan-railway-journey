# OpenStreetMap 擷取：台北捷運（D-50）

- `elements.json`：以 `data/review/trtc-scope.yaml` 的 Overpass 查詢擷取、只保留必要標籤的 OSM 元素。
- `manifest.json`：擷取時間、OSM 資料時間、鏡像網址、查詢內容、sha256。

## 查詢範圍

台北捷運站在 OSM 多數標 `network=臺北捷運`，廣慈/奉天宮站（R01）標的是 `operator=台北捷運`，所以查詢合併兩種標籤。
南港展覽館在 OSM 有兩個車站節點（文湖線、板南線），範圍檔只對應一個，另一個列在 `ignoredOsm`。

## 授權

資料 © OpenStreetMap contributors，依 [Open Database License (ODbL) 1.0](https://www.openstreetmap.org/copyright) 提供。
本目錄是 OSM 資料庫的摘錄，依 ODbL 以相同授權提供；使用時須標示「© OpenStreetMap contributors」。

## 為什麼放進版控

雲端開發環境連不到 Geofabrik 與 overpass-api.de（B-8），目前只有 maps.mail.ru 的 Overpass 鏡像可用。
為了在鏡像失效時仍能重建資料庫，使用者決定把精簡後的擷取結果放進版控（2026-12-15）。

## 更新

```bash
npm run import -- osm-fetch trtc
```

更新後先 `npm run import -- osm trtc` 看差異報告，確認再加 `--apply`。
