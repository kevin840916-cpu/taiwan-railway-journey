import { redirect } from "next/navigation";

// 首頁預設為探索地圖（ROUTES.md）。Phase 4 起未登入者改導向 /login。
export default function Home() {
  redirect("/map");
}
