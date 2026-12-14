import type { MetadataRoute } from "next";

// 私人網站：禁止所有搜尋引擎索引（SECURITY.md）
export default function robots(): MetadataRoute.Robots {
  return { rules: { userAgent: "*", disallow: "/" } };
}
