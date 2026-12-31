import { AlertTriangle, CheckCircle2, ExternalLink, Share2, Trash2 } from "lucide-react";
import { useCallback, useDeferredValue, useEffect, useMemo, useState } from "react";
import { decodePacket, PROTOCOL_BY_ID, PROTOCOLS, SAMPLE_PACKETS } from "../lib/registry";
import type { DecodedField, ProtocolId } from "../lib/types";
import { ByteMapPanel } from "./ByteMapPanel";
import { CopyButton } from "./CopyButton";
import { BmsCellPanel, LocationStrip } from "./PacketSummaryPanels";
import { QrShareButton } from "./QrShareButton";
import { RecentHistory } from "./RecentHistory";

interface Props {
  initialProtocol?: ProtocolId | "auto";
}

function encodeHash(input: string, proto: ProtocolId | "auto"): string {
  const params = new URLSearchParams();
  if (proto !== "auto") params.set("proto", proto);
  if (input.trim()) params.set("p", input.trim());
  return `#${params.toString()}`;
}

export function DecoderWorkbench({ initialProtocol = "auto" }: Props) {
  const [proto, setProto] = useState<ProtocolId | "auto">(initialProtocol);
  const [rawInput, setRawInput] = useState(() => {
    const sample =
      initialProtocol === "auto"
        ? SAMPLE_PACKETS.find((s) => s.id === "gt06-loc")
        : SAMPLE_PACKETS.find((s) => s.protocol === initialProtocol);
    return sample?.input ?? "";
  });
  const [activeFieldKey, setActiveFieldKey] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<"fields" | "json">("fields");
  const [shareUrl, setShareUrl] = useState("");
  const [hydrated, setHydrated] = useState(false);

  // Restore payload from URL hash (never hits any server)
  useEffect(() => {
    if (typeof window === "undefined") return;
    const rawHash = window.location.hash.replace(/^#/, "");
    if (rawHash) {
      const hp = new URLSearchParams(rawHash);
      const p = hp.get("p") ?? hp.get("hex");
      const pr = hp.get("proto") as ProtocolId | null;
      if (p) setRawInput(p);
      if (pr && (pr in PROTOCOL_BY_ID)) setProto(pr);
    }
    setHydrated(true);
  }, []);

  // Debounced shareable hash sync (avoids main-thread replaceState churn on long payloads)
  useEffect(() => {
    if (!hydrated || typeof window === "undefined") return;
    const timer = window.setTimeout(() => {
      const nextHash = encodeHash(rawInput, proto);
      if (window.location.hash !== nextHash) {
        window.history.replaceState(null, "", `${window.location.pathname}${window.location.search}${nextHash}`);
      }
      setShareUrl(window.location.href);
    }, 250);
    return () => window.clearTimeout(timer);
  }, [rawInput, proto, hydrated]);

  const deferredInput = useDeferredValue(rawInput);
  const outcome = useMemo(() => decodePacket(deferredInput, proto), [deferredInput, proto]);
  const packet = outcome.ok ? outcome.packet : null;
  const handleSelectField = useCallback((key: string) => {
    setActiveFieldKey((prev) => (prev === key ? null : key));
  }, []);
  const handleSelectHistory = useCallback((input: string, p: ProtocolId) => {
    setProto(initialProtocol === "auto" ? "auto" : p);
    setRawInput(input);
    setActiveFieldKey(null);
  }, [initialProtocol]);
  const latestHistory = useMemo(
    () => (packet && rawInput.trim() ? { input: rawInput.trim(), protocol: packet.protocol, packetType: packet.packetType } : null),
    [packet, rawInput],
  );

  const activeField: DecodedField | undefined = useMemo(
    () => packet?.fields.find((f) => f.key === activeFieldKey),
    [packet, activeFieldKey],
  );

  const jsonOutput = useMemo(() => {
    if (!packet) return "";
    return JSON.stringify(
      {
        protocol: packet.protocol,
        variant: packet.variant,
        packetType: packet.packetType,
        imei: packet.imei,
        checksum: packet.checksum,
        location: packet.location,
        bms: packet.bms,
        expectedAck: packet.expectedAck,
        fields: packet.fields.map(({ key, label, value, unit, raw, note }) => ({
          key,
          label,
          value,
          ...(unit ? { unit } : {}),
          ...(raw ? { raw } : {}),
          ...(note ? { note } : {}),
        })),
        warnings: packet.warnings,
      },
      null,
      2,
    );
  }, [packet]);

  const visibleSamples = useMemo(
    () =>
      initialProtocol === "auto"
        ? SAMPLE_PACKETS
        : SAMPLE_PACKETS.filter((s) => s.protocol === initialProtocol),
    [initialProtocol],
  );

  const funnel = packet ? PROTOCOL_BY_ID[packet.protocol].funnelTarget : null;

  return (
    <>
      <div className="workbench-grid">
        {/* LEFT COLUMN: Input + Interactive Byte-Map */}
        <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
          <section className="panel">
            <div className="panel-head">
              <span className="panel-title">Raw Frame Input</span>
              <div style={{ display: "flex", gap: 6, alignItems: "center", flexWrap: "wrap" }}>
                <select
                  aria-label="Protocol selector"
                  className="field-select"
                  value={proto}
                  onChange={(e) => {
                    setProto(e.target.value as ProtocolId | "auto");
                    setActiveFieldKey(null);
                  }}
                >
                  <option value="auto">Auto-Detect Protocol</option>
                  {PROTOCOLS.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.shortName}
                    </option>
                  ))}
                </select>
                <CopyButton value={shareUrl} label="Share Link" ariaLabel="Copy shareable hash link" />
                <CopyButton
                  value={
                    shareUrl
                      ? `<iframe src="${shareUrl.split(/[?#]/)[0]}?embed=1#${shareUrl.split("#")[1] ?? ""}" width="100%" height="560" style="border:1px solid #e2e8f0;border-radius:12px;" loading="lazy"></iframe>`
                      : ""
                  }
                  label="Embed"
                  ariaLabel="Copy embeddable iframe snippet"
                />
                <QrShareButton url={shareUrl} />
                {rawInput.trim() && (
                  <a
                    className="btn"
                    href={`/tools/diff/#a=${encodeURIComponent(rawInput.trim())}`}
                    title="Open this packet as baseline in Diff tool"
                  >
                    Diff
                  </a>
                )}
                <button
                  type="button"
                  className="btn"
                  onClick={() => {
                    setRawInput("");
                    setActiveFieldKey(null);
                  }}
                  aria-label="Clear input"
                >
                  <Trash2 size={13} aria-hidden="true" />
                  Clear
                </button>
              </div>
            </div>
            <div className="panel-body">
              <textarea
                className="input-mono"
                aria-label="Raw hex or ASCII packet payload"
                placeholder="Paste GT06 hex (7878...), Teltonika (00000000...), AIS-140 ($PVT,...), Daly (A5...), JBD (DD...77), CAN (100#...), JT701, or JT709A (7E...7E)"
                value={rawInput}
                onChange={(e) => {
                  setRawInput(e.target.value);
                  setActiveFieldKey(null);
                }}
              />
              <div className="chip-row" aria-label="Sample packets">
                <span style={{ fontSize: 11.5, color: "var(--ink-muted)", alignSelf: "center", fontWeight: 600 }}>Samples:</span>
                {visibleSamples.map((s) => (
                  <button
                    key={s.id}
                    type="button"
                    className={`chip ${rawInput.trim() === s.input ? "active" : ""}`}
                    onClick={() => {
                      setProto(initialProtocol === "auto" ? "auto" : s.protocol);
                      setRawInput(s.input);
                      setActiveFieldKey(null);
                    }}
                  >
                    {s.label}
                  </button>
                ))}
              </div>
              {!outcome.ok && rawInput.trim() && (
                <div className="alert-box alert-err" role="alert">
                  <strong>Parse Error:</strong> {outcome.error}
                  {outcome.offset !== undefined ? ` (offset ${outcome.offset})` : ""}
                </div>
              )}
              <RecentHistory
                latest={latestHistory}
                filterProtocol={initialProtocol === "auto" ? undefined : initialProtocol}
                onSelect={handleSelectHistory}
              />
            </div>
          </section>

          {packet && (
            <ByteMapPanel
              packet={packet}
              activeField={activeField}
              activeFieldKey={activeFieldKey}
              onSelectField={handleSelectField}
            />
          )}
        </div>

        {/* RIGHT COLUMN: Decoded Output + Map/BMS + Field Table */}
        <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
          {packet ? (
            <section className="panel">
              <div className="panel-head">
                <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                  <span className="panel-title">{packet.protocolName}</span>
                  <span className="badge badge-info">{packet.packetType}</span>
                  {packet.checksum && (
                    <span className={`badge ${packet.checksum.valid ? "badge-ok" : "badge-err"}`}>
                      {packet.checksum.valid ? <CheckCircle2 size={12} /> : <AlertTriangle size={12} />}
                      {packet.checksum.valid ? "Checksum Valid" : `CRC Invalid (exp ${packet.checksum.expected})`}
                    </span>
                  )}
                </div>
                <CopyButton value={jsonOutput} label="Copy JSON" ariaLabel="Copy decoded JSON" />
              </div>

              <div className="tablist" role="tablist" aria-label="Output view">
                <button
                  type="button"
                  role="tab"
                  className="tab-btn"
                  aria-selected={activeTab === "fields"}
                  onClick={() => setActiveTab("fields")}
                >
                  Decoded Fields ({packet.fields.length})
                </button>
                <button
                  type="button"
                  role="tab"
                  className="tab-btn"
                  aria-selected={activeTab === "json"}
                  onClick={() => setActiveTab("json")}
                >
                  JSON Output
                </button>
              </div>

              <div className="panel-body">
                {packet.warnings.map((w, idx) => (
                  <div key={idx} className="alert-box alert-warn" style={{ marginTop: idx === 0 ? 0 : 6, marginBottom: 8 }}>
                    {w}
                  </div>
                ))}

                {packet.location && <LocationStrip location={packet.location} />}

                {packet.bms && <BmsCellPanel bms={packet.bms} />}

                {activeTab === "fields" ? (
                  <div className="table-wrapper" tabIndex={0} role="region" aria-label="Decoded packet fields">
                    <table>
                      <thead>
                        <tr>
                          <th>Field</th>
                          <th>Value</th>
                          <th>Span</th>
                          <th>Raw</th>
                        </tr>
                      </thead>
                      <tbody>
                        {packet.fields.map((f) => (
                          <tr
                            key={f.key}
                            className={activeFieldKey === f.key ? "row-active" : ""}
                            onClick={() => setActiveFieldKey(activeFieldKey === f.key ? null : f.key)}
                          >
                            <th scope="row" style={{ fontWeight: 600, color: "var(--ink-primary)" }}>
                              {f.label}
                              {f.note && <div style={{ fontSize: 11, fontWeight: 400, color: "var(--ink-muted)" }}>{f.note}</div>}
                            </th>
                            <td className="val-cell" data-label="Value">
                              {String(f.value)}
                              {f.unit ? ` ${f.unit}` : ""}
                            </td>
                            <td className="mono" data-label="Span" style={{ color: "var(--ink-muted)", whiteSpace: "nowrap" }}>
                              {f.start}..{f.end}
                            </td>
                            <td className="mono" data-label="Raw" style={{ color: "var(--ink-secondary)", maxWidth: 170, overflowWrap: "anywhere" }}>
                              {f.raw ?? ""}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ) : (
                  <pre
                    tabIndex={0}
                    style={{
                      padding: 12,
                      background: "#0f172a",
                      color: "#e2e8f0",
                      borderRadius: 8,
                      fontFamily: "var(--font-mono)",
                      fontSize: 12,
                      overflow: "auto",
                      maxHeight: 440,
                    }}
                  >
                    {jsonOutput}
                  </pre>
                )}
              </div>
            </section>
          ) : (
            <section className="panel">
              <div className="panel-body" style={{ padding: 28, textAlign: "center", color: "var(--ink-muted)" }}>
                <Share2 size={24} style={{ margin: "0 auto 8px", color: "var(--accent)" }} aria-hidden="true" />
                <p style={{ fontWeight: 600, color: "var(--ink-primary)" }}>Paste any packet or pick a sample on the left</p>
                <p style={{ fontSize: 12.5, marginTop: 4 }}>All decoding executes locally in your browser — nothing is uploaded.</p>
              </div>
            </section>
          )}
        </div>
      </div>

      {funnel && (
        <div className="funnel-bar">
          <p>{funnel.pitch}</p>
          <a href={funnel.url} target="_blank" rel="noopener noreferrer" className="btn btn-primary">
            Explore {funnel.label} <ExternalLink size={13} aria-hidden="true" />
          </a>
        </div>
      )}
    </>
  );
}
