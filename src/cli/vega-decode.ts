import { decodePacket, PROTOCOLS } from "../lib/registry";
import type { ProtocolId } from "../lib/types";

function printHelp() {
  const list = PROTOCOLS.map((p) => p.id).join(", ");
  console.log(`vega-decode — 100% local GPS, AIS-140, Cargo E-Lock & EV BMS packet decoder

Usage:
  vega-decode [options] "<hex-or-ascii-frame>"
  echo "<frame>" | vega-decode [options]

Options:
  --proto <id>   Force protocol (${list})
  --json         Output JSON instead of formatted summary
  --help, -h     Show this help message
`);
}

function readStdin(): Promise<string> {
  return new Promise((resolve) => {
    if (process.stdin.isTTY) {
      resolve("");
      return;
    }
    let data = "";
    process.stdin.setEncoding("utf8");
    process.stdin.on("data", (chunk) => {
      data += chunk;
    });
    process.stdin.on("end", () => resolve(data.trim()));
  });
}

async function main() {
  const args = process.argv.slice(2);
  let jsonMode = false;
  let proto: ProtocolId | "auto" = "auto";
  const rest: string[] = [];

  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (a === "--help" || a === "-h") {
      printHelp();
      return;
    }
    if (a === "--json") {
      jsonMode = true;
      continue;
    }
    if (a === "--proto" && i + 1 < args.length) {
      proto = args[++i] as ProtocolId;
      continue;
    }
    rest.push(a);
  }

  const input = rest.join(" ").trim() || (await readStdin());
  if (!input) {
    printHelp();
    process.exitCode = 1;
    return;
  }

  const outcome = decodePacket(input, proto);
  if (jsonMode) {
    console.log(JSON.stringify(outcome, null, 2));
    if (!outcome.ok) process.exitCode = 1;
    return;
  }

  if (!outcome.ok) {
    console.error(`Error: ${outcome.error}`);
    process.exitCode = 1;
    return;
  }

  const p = outcome.packet;
  console.log(`${p.protocolName} · ${p.packetType}${p.variant ? ` (${p.variant})` : ""}`);
  if (p.imei) console.log(`IMEI/ID:  ${p.imei}`);
  if (p.checksum) {
    console.log(`Checksum: ${p.checksum.valid ? "VALID" : "INVALID"} (${p.checksum.algorithm}: got ${p.checksum.actual}, exp ${p.checksum.expected})`);
  }
  if (p.location) {
    console.log(`Location: ${p.location.lat}, ${p.location.lon}${p.location.speedKmh !== undefined ? ` · ${p.location.speedKmh} km/h` : ""}${p.location.satellites !== undefined ? ` · ${p.location.satellites} sats` : ""}`);
  }
  if (p.expectedAck) {
    console.log(`ACK:      ${p.expectedAck.hex ?? p.expectedAck.ascii}`);
  }
  console.log("\nFields:");
  for (const f of p.fields) {
    const val = `${String(f.value)}${f.unit ? ` ${f.unit}` : ""}`;
    console.log(`  ${f.label.padEnd(24)} ${val}${f.note ? `  (${f.note})` : ""}`);
  }
  if (p.warnings.length > 0) {
    console.log("\nWarnings:");
    for (const w of p.warnings) console.log(`  - ${w}`);
  }
}

void main();
