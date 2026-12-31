import { Download, FileUp } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { analyzeLogText, recordsToCsv, type LogAnalysisResult } from "../lib/tools/logAnalyzer";
import { RouteReplayMap } from "./RouteReplayMap";

const SAMPLE_LOG = [
  "2026-08-15 05:50:43 INFO [tcp-5023] 78780d0103551721017896990f45f68d0d0a",
  "2026-08-15 05:51:00 INFO [tcp-5023] 787826221a080f053228cf025903b00964b04a2e1541019533536700a79c0100000013544007b317b60d0a",
  "2026-08-15 05:52:10 INFO [tcp-5179] $PVT,DEMO,V1.1.1,NR,01,L,860000000000001,0000,1,15082026,055043,22.817493,N,88.246110,E,42.5,142.42,14,3.6,1.3,0.6,AIRTEL,1,1,12.5,3.9,0,C,24,404,31,107B,FEA7,0,0,0,0,0000,00,12345,0,0,0,0,0,0,0,0,0*3B",
  "2026-08-15 05:53:00 INFO [tcp-5150] 7E020000280138001234560005000000000000000301B49D33049A1DBD00D8021C00B426081510203001040000303930011C31010C147E",
  "2026-08-15 05:54:00 INFO [tcp-5046] 001E0100016A80076800002B7036740B5EC7C4008C69780D003E09050000000037DE",
  "2026-08-15 05:55:00 INFO [tcp-20332] #D#150826;063045;2234.3588;N;08821.8337;E;48;120;14;11;0.9;1;0;12.4;;temp:2:26.5;0715",
  "2026-08-15 05:56:00 WARN [tcp-5023] 78780a13440604000204279e810d0a",
].join("\n");

function downloadBlob(content: string, filename: string, mime: string) {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export function LogAnalyzerView() {
  const [text, setText] = useState(SAMPLE_LOG);
  const [result, setResult] = useState<LogAnalysisResult | null>(null);
  const [running, setRunning] = useState(false);
  const [tab, setTab] = useState<"table" | "map">("table");
  const [protoFilter, setProtoFilter] = useState("all");
  const [crcFilter, setCrcFilter] = useState<"all" | "bad" | "ok">("all");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const pageSize = 25;

  const workerRef = useRef<Worker | null>(null);
  const reqIdRef = useRef(0);

  useEffect(() => {
    if (typeof Worker !== "undefined") {
      try {
        const w = new Worker(new URL("../lib/workers/logWorker.ts", import.meta.url), { type: "module" });
        w.onmessage = (e: MessageEvent<{ id: number; result: LogAnalysisResult }>) => {
          if (e.data.id === reqIdRef.current) {
            setResult(e.data.result);
            setRunning(false);
            setPage(1);
          }
        };
        workerRef.current = w;
        return () => {
          w.terminate();
          workerRef.current = null;
        };
      } catch {
        workerRef.current = null;
      }
    }
    return undefined;
  }, []);

  useEffect(() => {
    const t = window.setTimeout(() => {
      const id = ++reqIdRef.current;
      if (!text.trim()) {
        setResult(null);
        setRunning(false);
        return;
      }
      setRunning(true);
      if (workerRef.current) {
        workerRef.current.postMessage({ id, text });
      } else {
        setResult(analyzeLogText(text));
        setRunning(false);
        setPage(1);
      }
    }, 180);
    return () => window.clearTimeout(t);
  }, [text]);

  const filtered = useMemo(() => {
    if (!result) return [];
    const q = search.trim().toLowerCase();
    return result.records.filter((r) => {
      if (protoFilter !== "all" && r.protocol !== protoFilter) return false;
      if (crcFilter === "bad" && r.checksumValid !== false) return false;
      if (crcFilter === "ok" && r.checksumValid !== true) return false;
      if (q && !`${r.protocol} ${r.packetType} ${r.imei ?? ""} ${r.summary}`.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [result, protoFilter, crcFilter, search]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const pageRows = filtered.slice((safePage - 1) * pageSize, safePage * pageSize);

  const handleFile = async (file: File | undefined) => {
    if (!file) return;
    const content = await file.text();
    setText(content);
  };

  return (
    <section className="panel">
      <div className="panel-head">
        <span className="panel-title">Bulk Log Analyzer & Route Replay (Web Worker)</span>
        <div style={{ display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center" }}>
          <label className="btn" style={{ cursor: "pointer" }}>
            <FileUp size={13} aria-hidden="true" />
            Upload .log / .txt
            <input
              type="file"
              accept=".log,.txt,.csv,.dump"
              style={{ display: "none" }}
              onChange={(e) => handleFile(e.target.files?.[0])}
            />
          </label>
          <button type="button" className="btn" onClick={() => setText(SAMPLE_LOG)}>
            Load Sample Log
          </button>
          {result && result.records.length > 0 && (
            <>
              <button
                type="button"
                className="btn"
                onClick={() => downloadBlob(recordsToCsv(filtered), "vega-decoded-log.csv", "text/csv;charset=utf-8")}
              >
                <Download size={13} /> CSV
              </button>
              <button
                type="button"
                className="btn"
                onClick={() =>
                  downloadBlob(JSON.stringify(filtered, null, 2), "vega-decoded-log.json", "application/json")
                }
              >
                <Download size={13} /> JSON
              </button>
            </>
          )}
        </div>
      </div>

      <div className="panel-body">
        <textarea
          className="input-mono"
          style={{ minHeight: 110 }}
          aria-label="Paste multi-line GPS log or drag-and-drop file"
          placeholder="Paste Traccar, tcpdump, AIS-140, GT06, Teltonika, JT808, Ruptela, Wialon IPS, or BMS log lines..."
          value={text}
          onChange={(e) => setText(e.target.value)}
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => {
            e.preventDefault();
            handleFile(e.dataTransfer.files?.[0]);
          }}
        />

        {running && (
          <div style={{ fontSize: 12, color: "var(--ink-muted)", marginTop: 6 }}>
            Parsing off main thread in Web Worker…
          </div>
        )}

        {result && (
          <>
            <div className="stat-strip" style={{ marginTop: 12 }}>
              <div className="stat-card">
                <div className="stat-label">Frames Parsed</div>
                <div className="stat-val">{result.stats.total} <span style={{ fontSize: 11, fontWeight: 400, color: "var(--ink-muted)" }}>({result.elapsedMs}ms)</span></div>
              </div>
              <div className="stat-card">
                <div className="stat-label">CRC OK / BAD</div>
                <div className="stat-val">
                  <span style={{ color: "var(--ok)" }}>{result.stats.crcValid}</span> /{" "}
                  <span style={{ color: result.stats.crcInvalid > 0 ? "var(--err)" : "var(--ink-muted)" }}>{result.stats.crcInvalid}</span>
                </div>
              </div>
              <div className="stat-card">
                <div className="stat-label">GPS Fixes</div>
                <div className="stat-val">{result.stats.gpsPoints}</div>
              </div>
              <div className="stat-card">
                <div className="stat-label">Unique IMEIs</div>
                <div className="stat-val">{result.stats.imeis.length}</div>
              </div>
              <div className="stat-card">
                <div className="stat-label">Anomalies</div>
                <div className="stat-val" style={{ color: result.stats.zeroCoords + result.stats.jumpWarnings > 0 ? "var(--warn)" : "var(--ink-primary)" }}>
                  {result.stats.zeroCoords + result.stats.jumpWarnings}
                </div>
              </div>
            </div>

            {result.truncated && (
              <div className="alert-box alert-warn" style={{ marginBottom: 10 }}>
                Stopped at 5,000 frames to keep browser memory responsive.
              </div>
            )}

            <div className="row-form" style={{ marginBottom: 10 }}>
              <label style={{ flex: 1, minWidth: 180 }}>
                Search
                <input
                  className="field-input"
                  placeholder="IMEI, type, protocol, text..."
                  value={search}
                  onChange={(e) => {
                    setSearch(e.target.value);
                    setPage(1);
                  }}
                />
              </label>
              <label>
                Protocol
                <select className="field-select" value={protoFilter} onChange={(e) => { setProtoFilter(e.target.value); setPage(1); }}>
                  <option value="all">All ({result.stats.total})</option>
                  {result.stats.byProtocol.map((b) => (
                    <option key={b.protocol} value={b.protocol}>{b.protocol.toUpperCase()} ({b.count})</option>
                  ))}
                </select>
              </label>
              <label>
                Checksum
                <select className="field-select" value={crcFilter} onChange={(e) => { setCrcFilter(e.target.value as "all" | "bad" | "ok"); setPage(1); }}>
                  <option value="all">All</option>
                  <option value="ok">Valid only</option>
                  <option value="bad">Invalid only</option>
                </select>
              </label>
            </div>

            <div className="tablist" role="tablist" aria-label="Log analyzer views" style={{ marginBottom: 12 }}>
              <button type="button" role="tab" className="tab-btn" aria-selected={tab === "table"} onClick={() => setTab("table")}>
                Decoded Frames ({filtered.length})
              </button>
              <button type="button" role="tab" className="tab-btn" aria-selected={tab === "map"} onClick={() => setTab("map")}>
                Route Replay Map ({filtered.filter((r) => r.lat !== undefined && r.lon !== undefined).length})
              </button>
            </div>

            {tab === "map" ? (
              <RouteReplayMap records={filtered} />
            ) : (
              <>
                <div className="table-wrapper" tabIndex={0} role="region" aria-label="Parsed log frames">
                  <table>
                    <thead>
                      <tr>
                        <th>#</th>
                        <th>Line</th>
                        <th>Proto</th>
                        <th>Type</th>
                        <th>CRC</th>
                        <th>Summary</th>
                        <th>Actions</th>
                      </tr>
                    </thead>
                    <tbody>
                      {pageRows.map((r) => (
                        <tr key={r.index} style={{ cursor: "default" }}>
                          <td className="mono">{r.index}</td>
                          <td className="mono" style={{ color: "var(--ink-muted)" }}>{r.lineNo}</td>
                          <td><span className="badge badge-info">{r.protocol}</span></td>
                          <td className="mono">{r.packetType}</td>
                          <td>
                            {r.checksumValid === undefined ? "—" : (
                              <span className={`badge ${r.checksumValid ? "badge-ok" : "badge-err"}`}>
                                {r.checksumValid ? "OK" : "BAD"}
                              </span>
                            )}
                          </td>
                          <td style={{ fontSize: 12 }}>
                            {r.summary}
                            {r.anomaly && <span className="badge badge-warn" style={{ marginLeft: 6 }}>{r.anomaly}</span>}
                          </td>
                          <td style={{ whiteSpace: "nowrap" }}>
                            <a
                              className="btn"
                              style={{ padding: "2px 7px", fontSize: 11, marginRight: 4 }}
                              href={`/#proto=${r.protocol}&p=${encodeURIComponent(r.raw)}`}
                            >
                              Decode
                            </a>
                            <a
                              className="btn"
                              style={{ padding: "2px 7px", fontSize: 11 }}
                              href={`/tools/diff/#a=${encodeURIComponent(r.raw)}`}
                            >
                              Diff
                            </a>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                {totalPages > 1 && (
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginTop: 10 }}>
                    <span style={{ fontSize: 12, color: "var(--ink-muted)" }}>
                      Page {safePage} of {totalPages} ({filtered.length} rows)
                    </span>
                    <div style={{ display: "flex", gap: 6 }}>
                      <button type="button" className="btn" disabled={safePage <= 1} onClick={() => setPage((p) => p - 1)}>Prev</button>
                      <button type="button" className="btn" disabled={safePage >= totalPages} onClick={() => setPage((p) => p + 1)}>Next</button>
                    </div>
                  </div>
                )}
              </>
            )}
          </>
        )}
      </div>
    </section>
  );
}
