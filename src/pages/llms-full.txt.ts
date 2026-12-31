import type { APIRoute } from "astro";
import { PROTOCOLS, SAMPLE_PACKETS } from "../lib/registry";
import { MINI_TOOLS } from "../lib/tools/checksum";

export const GET: APIRoute = () => {
  const base = "https://decoder.vegagps.com";
  const lines: string[] = [
    "# Vega Packet Decoder — Full Technical Reference",
    "",
    "100% client-side TypeScript packet debugger hosted at https://decoder.vegagps.com (MIT License, Trishud Enterprises).",
    "Privacy guarantee: all hex/ASCII parsing executes inside the user's browser; shareable links store payloads solely in the URL hash fragment (`#proto=...&p=...`).",
    "",
    "## Protocol Specifications",
  ];

  for (const p of PROTOCOLS) {
    lines.push(
      "",
      `### ${p.name} (\`${p.id}\`)`,
      `- URL: ${base}/${p.slug}/`,
      `- Mode: ${p.mode}`,
      `- Typical Ports: ${p.defaultPorts}`,
      `- Checksum: ${p.checksumAlgo}`,
      `- Frame Layout: \`${p.frameFormat}\``,
      `- Summary: ${p.tagline}`,
    );
    const samples = SAMPLE_PACKETS.filter((s) => s.protocol === p.id);
    if (samples.length > 0) {
      lines.push("- Verified Samples:");
      for (const s of samples) {
        lines.push(`  - ${s.label}: \`${s.input}\` (${s.description})`);
      }
    }
  }

  lines.push("", "## Mini-Tools");
  for (const t of MINI_TOOLS) {
    lines.push(`- **${t.name}** (${base}/tools/${t.slug}/): ${t.tagline}`);
  }

  lines.push(
    "",
    "## Related Trishud Platforms",
    "- VegaGPS: https://vegagps.com",
    "- TeleBridge API: https://telebridge.trishud.com",
    "- VegaGeo API: https://geocode.vegagps.com",
    "- VoltGrid BMS: https://battery.vegagps.com",
    "- Source (MIT): https://github.com/Trishud/vega-packet-decoder",
    "- GitHub Organization: https://github.com/Trishud",
    "- npm CLI (`vega-decode`): https://www.npmjs.com/package/vega-packet-decoder",
    "- Contact: Indu Mahto (admin@trishud.com)",
    "",
  );

  return new Response(lines.join("\n"), {
    headers: { "Content-Type": "text/plain; charset=utf-8" },
  });
};
