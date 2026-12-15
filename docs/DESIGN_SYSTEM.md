# 設計系統（DESIGN_SYSTEM）

> 已確認風格：**現代地圖 × 日系旅行手帳**。
> 所有色彩、字體、間距以 Design Tokens 實作（Tailwind v4 `@theme` CSS 變數），元件不得直接寫死色碼。
> 頁面版型見 [UI_SPEC.md](./UI_SPEC.md)。

---

## 1. 雙模式

| | 探索模式（Explore） | 回憶模式（Memory） |
|---|---|---|
| 用途 | 地圖、搜尋、路線、登記表單、設定 | 旅行日誌、生活圖鑑、護照、年度回顧 |
| 氣質 | 現代地圖工具：簡潔、清楚、快速 | 日系旅行手帳：溫暖、紙張、收藏感 |
| 背景 | Surface `#FFFCF6`，地圖滿版 | Canvas `#F5F0E5` 手帳米白，可加細微紙紋 |
| 標題字 | 裝置內建黑體（D-34） | Noto Serif TC |
| 裝飾 | 低：無紙紋、無傾斜、陰影極淡 | 中：復古車票、郵戳、拍立得相框、印章、時間軸 |
| 動畫 | 僅功能性過場（≤ 200ms） | 印章蓋下、翻頁等點綴（遵守減少動畫偏好） |

實作：頁面根元素設定 `data-mode="explore" | "memory"`，Token 依模式切換部分語意色（背景、標題字族）。

---

## 2. 色彩 Tokens

### 2.1 品牌色（原始值，已確認）
| Token | 色碼 | 名稱 |
|---|---|---|
| `--color-primary` | `#46624F` | 森林綠 |
| `--color-canvas` | `#F5F0E5` | 手帳米白 |
| `--color-surface` | `#FFFCF6` | 暖白紙張 |
| `--color-accent` | `#B66C59` | 復古磚紅 |
| `--color-collectible` | `#C5A46D` | 車票古金 |
| `--color-rail` | `#547A9B` | 鐵道霧藍 |
| `--color-text` | `#29352F` | 墨綠黑 |
| `--color-muted` | `#69746E` | 岩石灰綠 |
| `--color-border` | `#DED8CB` | 紙張分隔線 |

### 2.2 車站狀態色（已確認）
| Token | 色碼 | 狀態 | 必須搭配的圖示 | 文字 |
|---|---|---|---|---|
| `--status-unvisited` | `#B9B9B9` | 未造訪 | 空心圓 ○ | 未造訪 |
| `--status-passed` | `#D1AB59` | 曾經過 | 虛線圓 ◌ | 曾經過 |
| `--status-unlocked` | `#64876B` | 已解鎖 | 實心印章 ● | 已解鎖 |
| `--status-explored` | `#B66C59` | 深度探索 | 星形印章 ★ | 深度探索 |

**不可僅依賴顏色**：地圖點位以形狀區分（空心／虛線／實心／星形），列表與面板一律附文字標籤。

### 2.3 對比度檢查（WCAG 2.2，Phase 0 計算）
| 前景 | 背景 | 對比 | 結論 |
|---|---|---|---|
| Text `#29352F` | Canvas | 11.24 | 內文 AA/AAA ✓ |
| Primary `#46624F` | Surface | 6.57 | 內文 AA ✓；白字在 Primary 上 6.73 ✓（主要按鈕） |
| Muted `#69746E` | Surface | 4.74 | 內文 AA ✓ |
| Muted `#69746E` | Canvas | **4.27** | 小字 ✗ → 回憶模式小字改用 `--color-muted-strong` |
| Accent `#B66C59` | Surface | **3.89** | 僅限大字（≥ 24px 或 18.66px 粗體）、圖示 ✓；小字 ✗ |
| Rail `#547A9B` | Surface | **4.43** | 小字差一點 ✗ → 文字用 `--color-rail-strong` |
| Collectible `#C5A46D` | Surface | **2.30** | 只用於裝飾、填色；不可作為文字或唯一辨識 |
| 狀態色（未造訪、曾經過） | 任何淺底 | < 3 | 只作填色，必須配深色外框與文字標籤 |

### 2.4 衍生文字色（D-23 已確認）
為通過 AA 4.5:1，新增下列「文字專用」深色變體，不取代品牌原色（2026-12-14 使用者同意）：
| Token | 色碼 | Canvas 對比 | Surface 對比 | 用途 |
|---|---|---|---|---|
| `--color-muted-strong` | `#5E6862` | 5.09 | 5.65 | 回憶模式小字、說明文字 |
| `--color-accent-strong` | `#96503F` | 5.26 | 5.83 | 磚紅色文字連結、錯誤文字 |
| `--color-rail-strong` | `#44698A` | 5.09 | 5.64 | 鐵道霧藍文字 |
| `--color-collectible-strong` | `#7D6128` | 5.11 | 5.68 | 金色文字（印章日期） |
| `--color-unlocked-strong` | `#4F7356` | 4.71 | 5.23 | 「已解鎖」文字標籤 |

### 2.5 語意色
| Token | 對應 |
|---|---|
| `--color-bg` | 探索：surface；回憶：canvas |
| `--color-fg` | text |
| `--color-action` | primary |
| `--color-danger` | accent-strong（刪除、錯誤） |
| `--color-focus-ring` | rail（3px，外加 2px surface 間隔） |
| `--color-overlay` | text 之 50% 不透明度 |

暗色模式：**不做**（D-24，2026-12-14 使用者決定）。

### 2.6 Phase 1 實作對照
Token 定義在 `src/app/globals.css`（唯一允許寫色碼的檔案，`npm run check:tokens` 檢查 `src/components`、`src/features`）。shadcn/ui 的語意名稱與品牌名稱容易混淆（D-35），對照如下：

| 規格名稱（本文件） | CSS 變數 | Tailwind 類別 | 備註 |
|---|---|---|---|
| Primary 森林綠 | `--brand-forest` → `--primary` | `bg-forest`／`bg-primary` | 主要按鈕、目前導覽 |
| Canvas 手帳米白 | `--brand-canvas` | `bg-canvas` | 回憶模式背景；shadcn 的 `secondary`、`muted`、`accent`（懸停底色）也指向此色 |
| Surface 暖白紙張 | `--brand-surface` → `--background`、`--card` | `bg-surface`／`bg-background` | 探索模式背景、卡片 |
| Accent 復古磚紅 | `--brand-brick` | `bg-brick` | **不是** shadcn 的 `accent` |
| accent-strong | `--brand-brick-strong` → `--destructive` | `text-brick-strong`／`text-destructive` | 錯誤、刪除 |
| Collectible 車票古金 | `--brand-gold`、`--brand-gold-strong` | `bg-gold`、`text-gold-strong` | |
| Rail 鐵道霧藍 | `--brand-rail` → `--ring`；`--brand-rail-strong` | `ring-ring`、`text-rail-strong` | 焦點環 |
| Text 墨綠黑 | `--brand-ink` → `--foreground` | `text-ink`／`text-foreground` | |
| Muted 岩石灰綠 | `--brand-stone`；`--brand-stone-strong` → `--muted-foreground` | `text-muted-foreground` | 說明文字一律用 strong 版 |
| Border 紙張分隔線 | `--brand-line` → `--border` | `border-line`／`border-border` | 卡片、分隔線 |
| 表單邊框（D-36） | `--brand-control-line` `#7F8680` → `--input` | `border-input` | 輸入框、核取方塊（3:1） |
| 車站狀態 | `--status-*`、`--status-unlocked-strong` | `bg-status-passed` 等 | 一律搭配圖示與文字 |

模式切換：頁面容器設 `data-mode="explore"`（背景暖白）或 `data-mode="memory"`（背景米白、懸停色略深），由 `Page` 元件處理。

自訂字級類別（`text-nav`、`text-stat`）須在 `src/lib/utils.ts` 的 `cn` 設定中註冊，否則合併類別時會被誤判為文字顏色而刪除（Phase 1 實際踩到，已加單元測試）。

---

## 3. 字體

| 用途 | 字族 | 字重 |
|---|---|---|
| 介面、表單、內文 | 裝置內建黑體：蘋方（Apple）、微軟正黑體（Windows）、Noto Sans CJK（Android）（D-34） | 400 / 500 / 700 |
| 回憶模式標題、日誌標題、品牌字標 | Noto Serif TC（**只用於標題**，內文不用） | 500 / 700 |
| 英文、數字、統計、站碼 | Inter（`font-variant-numeric: tabular-nums`） | 400 / 600 |

- 載入：Inter 與 Noto Serif TC 使用 `next/font/google` 自託管（建置時下載，執行時不連 Google），以 `font-display: swap`；介面中文不下載網頁字型。
- 首屏字型預算 ≤ 300KB，由 `tests/e2e/fonts.spec.ts` 檢查。原本使用 Noto Sans TC 時實測 490～863KB 未達標，改採 [D-34](./DECISIONS.md#d-34-中文網頁字型-2026-12-14-使用者採用方案-a) 方案 A 後：手機地圖頁約 47KB、回憶模式頁約 273KB。明體每片約 70KB，回憶模式頁已接近上限，新增明體用途前要重跑測試。
- CSS 字族順序（`--font-sans`）：`Inter → PingFang TC → Heiti TC → Microsoft JhengHei → Noto Sans CJK TC → Noto Sans TC → Source Han Sans TC → system-ui`。拉丁字母與數字由 Inter 顯示，中文落到裝置內建黑體；各平台字形略有差異屬預期。
- 字級（rem，基準 16px）：

| Token | 大小 / 行高 | 用途 |
|---|---|---|
| `text-xs` | 12 / 16 | 標註、印章日期（僅限 Inter 數字） |
| `text-sm` | 14 / 20 | 次要資訊 |
| `text-base` | 16 / 24 | 內文、表單（手機輸入框不小於 16px，避免 iOS 自動放大） |
| `text-lg` | 18 / 28 | 卡片標題 |
| `text-xl` | 20 / 28 | 區塊標題 |
| `text-2xl` | 24 / 32 | 頁面標題 |
| `text-3xl` | 30 / 36 | 回憶模式大標 |
| `text-stat` | 36 / 40 Inter 600 | 統計大數字 |
| `text-nav` | 13 / 16 | 手機底部導覽文字（5 格 × 5 字內不折行） |

---

## 4. 間距、圓角、陰影

- 間距：4px 基準（Tailwind 預設刻度）。常用 4 / 8 / 12 / 16 / 24 / 32 / 48。
- 頁面左右邊距：手機 16px、平板 24px、桌面 32px。
- 圓角：`--radius-sm 6px`（輸入框、標籤）、`--radius-md 10px`（卡片、按鈕）、`--radius-lg 16px`（Bottom Sheet、對話框）、`--radius-full`（狀態點、頭像）。車票元件使用缺角（CSS mask），不用大圓角。Phase 1 已將 shadcn 元件對齊：輸入框與下拉選單 `rounded-sm`、按鈕與卡片 `rounded-md`、對話框 `rounded-lg`（D-39）。
- 陰影：探索模式 `0 1px 2px rgb(41 53 47 / 0.08)`；浮動面板 `0 8px 24px rgb(41 53 47 / 0.12)`。回憶模式拍立得 `0 2px 6px rgb(41 53 47 / 0.15)`。

---

## 5. 斷點與版面

| 斷點 | 寬度 | 版面 |
|---|---|---|
| 預設（手機） | < 768px | 底部五大導覽、全幅地圖、Bottom Sheet、單欄 |
| `md` 平板 | ≥ 768px | 底部導覽改側邊收合列；雙欄卡片 |
| `lg` 桌面 | ≥ 1024px | 左側導覽列（240px，可收合為 72px）、中央主地圖、右側資訊面板（380px） |
| `xl` | ≥ 1280px | 照片與生活圖鑑 3–4 欄 |

- 手機主要操作按鈕點擊區域 **≥ 44×44px**（目標 48px）。
- 支援安全區域：`env(safe-area-inset-*)`，底部導覽與 Bottom Sheet 加上 `padding-bottom: max(12px, env(safe-area-inset-bottom))`。
- `viewport-fit=cover`；使用 `dvh` 單位處理手機瀏覽器網址列。

---

## 6. 圖示
- Lucide Icons（ISC 授權），線寬 1.75–2px，尺寸 20px（介面）／24px（導覽）。
- 五大導覽圖示（Phase 1 已確認 lucide-react 1.91 可用）：探索地圖 `Map`、鐵道路線 `TrainTrack`、旅行日誌 `BookOpen`、生活圖鑑 `Sparkles`（收藏、圖鑑意象，涵蓋美食、課程、貓咪等多類別，比 `Store` 貼切）、我們的足跡 `Footprints`。側邊導覽品牌標誌暫用 `TrainFront`。
- 狀態圖示為自製 SVG（與印章風格一致），不依賴 emoji。
- **貓掌圖示**：自製原創 SVG（四個趾墊＋掌墊），20／24px 兩種尺寸，用於地圖貓咪圖層、時間軸、FAB 選單、生活圖鑑分頁；Lucide 若有相近圖示可參考，但最終以自製版本統一風格。

---

## 7. 核心元件清單（Phase 1 建立，shadcn/ui 為基礎）

| 類別 | 元件 |
|---|---|
| 基礎 | Button（primary / secondary / ghost / danger）、IconButton、Input、Textarea、Select、Combobox（車站搜尋）、DatePicker（含「只記得年／月」）、Checkbox、RadioGroup、Switch、Tabs、Badge、Tooltip |
| 版面 | AppShell、BottomNav、SideNav、PageHeader、Sheet（Bottom Sheet / 右側面板）、Dialog、Card、EmptyState、Skeleton、ErrorState、Toast（sonner） |
| 業務 | StationStatusBadge、StationStatusMarker、ParticipantPicker（頭像切換）、PerspectiveSwitcher（共同／我／另一半／任一）、CompletionMeter（分子／分母＋百分比）、LineColorChip |
| 回憶模式 | TicketCard（復古車票）、PostmarkDate（郵戳日期）、StampSvg（數位紀念章）、PolaroidPhoto、TimelineItem、JournalHeading |
| 鐵道貓咪 | CatCollectionCard（個體收藏卡）、CatNumberBadge（收藏編號）、CatPawMarker（地圖貓掌）、CoatColorDots（毛色小色點）、CatEncounterTimelineItem、CatMergeDialog、AnimalFriendlyNote |

**Phase 1 已建立**（其餘元件於使用它的 Phase 建立）：
- 基礎（`src/components/ui/`，shadcn/ui）：Button（含圖示尺寸，取代獨立 IconButton）、Input、Textarea、Select、Checkbox、RadioGroup、Switch、Tabs、Badge、Tooltip、Label、Card、Dialog、Sheet、Separator、Skeleton、DropdownMenu、Toast（sonner）。
- 版面（`src/components/layout/`）：AppShell（含「跳至主要內容」）、BottomNav、SideNav、UserMenu、Page、PageHeader。
- 狀態（`src/components/states/`）：EmptyState、ErrorState、PageSkeleton。
- 業務：StationStatusBadge、StationStatusIcon（`src/components/station/`，原創 SVG：空心圓／虛線圓／實心印章／星形印章）。
- 未建立：Combobox、DatePicker（Phase 4 登記表單）、ParticipantPicker、PerspectiveSwitcher、CompletionMeter（Phase 4）、回憶模式與貓咪元件（Phase 5–6）、StationStatusMarker、LineColorChip（Phase 3）。
- 展示頁：開發模式開啟 `/design` 檢視所有 Token 與元件；正式建置回 404。

元件規範：
- 每個元件提供 loading、disabled、error 狀態。
- 所有互動元件可用鍵盤操作，具可見焦點環。
- 表單元件與 `<label>` 綁定，錯誤訊息以 `aria-describedby` 連結。

---

## 8. 地圖樣式

| 圖層 | 樣式 |
|---|---|
| 底圖 | 低彩度向量底圖（淡米白陸地、淡藍水域、道路淺灰），讓鐵道成為視覺主角 |
| 未搭乘路段 | 2px，`--status-unvisited` 60% 不透明度（Phase 3A 沒有搭乘圖層，暫以不透明、2～3px 隨縮放顯示，D-58） |
| 已搭乘路段 | 4px，路線官方代表色；無代表色則用 `--color-rail` |
| 歷史路線 | 2px 虛線，`--color-muted` |
| 車站點位 | 依 §2.2 形狀 + 顏色，外框 1.5px `--color-text`；縮放 < 9 時只顯示轉乘站與已解鎖站，其餘群聚 |
| 轉乘群組 | 圓角膠囊，內含各系統小色點 |
| 選取狀態 | 外圈 3px `--color-focus-ring` + 放大 1.25 倍 |
| 願望清單 | 右上角小旗標 |
| 貓咪圖層 | 車站點位右下角貓掌徽章（16px，Surface 底＋`--color-text` 線條）；不改變車站狀態形狀與顏色。圖層開啟且縮放 < 9 時只在群聚數字旁加貓掌 |

- 地圖標籤由地圖圖磚的字型檔（glyphs）繪製，與網頁字型無關（D-34 不影響）；暫定 Noto Sans TC，需確認圖磚服務的字型是否支援繁體中文（D-13）。
- 地圖必須提供等效的**列表檢視**供螢幕閱讀器與鍵盤使用者操作（地圖畫布本身無法完整無障礙）。

---

## 9. 動畫與無障礙
- `prefers-reduced-motion: reduce` 時：關閉印章蓋下、翻頁、地圖飛行動畫（改為直接跳轉）。
- 動畫時長：微互動 120–200ms；Sheet 開合 250ms；印章 400ms（回憶模式限定）。
- 色彩之外的狀態辨識（§2.2）。
- 螢幕閱讀器：地圖區域加 `role="application"` 與說明文字；狀態以 `aria-label="板橋（臺鐵）：已解鎖，首次造訪 2024 年 3 月"` 形式描述。

---

## 10. 數位紀念章
- **原創 SVG**，由程式依車站資料產生（站名、英文名、系統、首次造訪日期），不使用任何業者或第三方的商標、Logo、官方印章圖樣。
- 各系統印章風格（`rail.systems.stamp_style`）：

| 風格鍵 | 系統 | 外型（原創） |
|---|---|---|
| `tra` | 臺鐵 | 圓形雙框 + 鐵軌紋 |
| `thsr` | 高鐵 | 流線長橢圓 |
| `forest` | 阿里山林業鐵路 | 樹葉外框 |
| `tourist` | 觀光鐵道 | 花邊郵票框 |
| `sugar` | 糖業鐵道 | 方形木刻感 |
| `metro` | 各捷運 | 圓角方形 + 路線色條 |
| `light_rail` | 輕軌 | 圓角菱形 |
| `heritage` | 歷史車站 | 八角形 + 「舊」字郵戳 |

- 印章色：以系統主色（若無則 `--color-collectible-strong`）單色呈現，模擬墨水不均勻質感（SVG filter，可關閉）。
- 未解鎖時顯示淡灰輪廓與「？」。

---

## 11. 鐵道貓咪圖鑑視覺
> 功能規格見 [modules/RAILWAY_CATS.md](./modules/RAILWAY_CATS.md)。屬回憶模式，沿用既有 Tokens，不新增品牌色。

| 元素 | 規格 |
|---|---|
| 個體收藏卡（CatCollectionCard） | 暖白 Surface 卡片＋拍立得照片框（白邊、底部留白寫暱稱，Noto Serif TC）；左上角收藏編號；右上角最愛愛心（本人／另一半以頭像小點區分） |
| 收藏編號（CatNumberBadge） | `No.007` 格式，Inter tabular-nums，`--color-collectible-strong` 文字、細框；待確認個體顯示「待確認」標籤（文字＋虛線框，不只靠顏色） |
| 相遇郵戳 | 沿用 PostmarkDate，加貓掌小圖示；日期精度不足時顯示「2019 年」 |
| 毛色小色點（CoatColorDots） | 每種毛色一個 12px 圓點並附文字（tooltip 與螢幕閱讀器文字）；虎斑、三花等以圖樣而非純色表示 |
| 相遇時間軸 | 沿用 TimelineItem，左側貓掌節點 |
| 待確認卡片 | 照片加淡灰濾鏡＋「？」角標，文字標示「尚未確認身分」 |
| 動物友善提醒 | 小字說明列（`--color-muted-strong`），貓掌圖示＋「保持距離、不打擾、不擅自餵食」 |

- 所有照片替代文字預設為「{暱稱}，{日期}於{車站}」。
- 不使用任何現成貓咪角色、品牌吉祥物或受著作權保護的插圖；空白狀態插圖為原創線稿。
