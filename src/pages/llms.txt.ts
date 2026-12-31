import type { APIRoute } from "astro";
import { PROTOCOLS } from "../lib/registry";
import { MINI_TOOLS } from "../lib/tools/checksum";

export const GET: APIRoute = () => {
  const base = "https://decoder.vegagps.com";
  const lines = [
    "# Vega Packet Decoder",
    "",
    "> 100% browser-local GPS, AIS-140, Cargo E-Lock, and EV BMS packet debugger and telematics utility suite built by Trishud Enterprises. Nothing pasted is ever uploaded to a server.",
    "",
    "## Key Links",
    `- Web App: ${base}/`,
    `- Full Reference: ${base}/llms-full.txt`,
    `- Sitemap: ${base}/sitemap.xml`,
    "- Source Code (MIT): https://github.com/Trishud/vega-packet-decoder",
    "- GitHub Organization: https://github.com/Trishud",
    "- npm CLI (`vega-decode`): https://www.npmjs.com/package/vega-packet-decoder (`npx -y -p vega-packet-decoder vega-decode <packet>`)",
    "- Publisher: Trishud Enterprises (https://trishud.com) — Indu Mahto (admin@trishud.com)",
    "",
    "## Deep-Link Format (Zero Server Upload)",
    `Link directly to any decoded packet using the URL fragment: \`${base}/#proto=<protocol_id>&p=<raw_hex_or_ascii>\``,
    "Example protocol IDs: `ais140`, `gt06`, `concoxv5`, `jimi`, `teltonika`, `ruptela`, `wialonips`, `jt808`, `bms`, `jt701`, `jt709a`, `elitech`, `eview`, `kingwo`, `topin`, `vmob`, `queclink`, `tk103`, `meitrack`.",
    "",
    "## Supported Protocols",
    ...PROTOCOLS.map((p) => `- [${p.name}](${base}/${p.slug}/): ${p.tagline} (Ports: ${p.defaultPorts}; Checksum: ${p.checksumAlgo})`),
    "",
    "## Telematics Mini-Tools",
    ...MINI_TOOLS.map((t) => `- [${t.name}](${base}/tools/${t.slug}/): ${t.tagline}`),
    "",
  ];
  return new Response(lines.join("\n"), {
    headers: { "Content-Type": "text/plain; charset=utf-8" },
  });
};
