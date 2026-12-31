import type { APIRoute } from "astro";
import { PROTOCOLS } from "../lib/registry";
import { MINI_TOOLS } from "../lib/tools/checksum";

export const GET: APIRoute = () => {
  const base = "https://decoder.trishud.com";
  const lastmod = new Date().toISOString().slice(0, 10);
  const paths = [
    { loc: "/", priority: "1.0" },
    ...PROTOCOLS.map((p) => ({ loc: `/${p.slug}/`, priority: "0.9" })),
    ...MINI_TOOLS.map((t) => ({ loc: `/tools/${t.slug}/`, priority: "0.8" })),
  ];

  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${paths
  .map(
    (u) => `  <url>
    <loc>${base}${u.loc}</loc>
    <lastmod>${lastmod}</lastmod>
    <priority>${u.priority}</priority>
  </url>`,
  )
  .join("\n")}
</urlset>`;

  return new Response(xml, {
    headers: { "Content-Type": "application/xml; charset=utf-8" },
  });
};
