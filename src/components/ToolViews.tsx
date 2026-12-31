import { useDeferredValue, useMemo, useState } from "react";
import { bytesToHex, hexToBytes } from "../lib/bytes";
import { buildGt06Ack, buildJt808Ack, buildTeltonikaAck, buildWialonAck } from "../lib/tools/ack";
import { computeAllChecksums, fixChecksumFrame } from "../lib/tools/checksum";
import { convertCoords, haversineKmAndBearing } from "../lib/tools/coords";
import { inspectHexBytes } from "../lib/tools/inspector";
import { splitTcpHexStream } from "../lib/tools/splitter";
import { CopyButton } from "./CopyButton";

export function ChecksumTool() {
  const [mode, setMode] = useState<"hex" | "ascii">("hex");
  const [input, setInput] = useState("78 78 0D 01 03 55 17 21 01 78 96 99 0F 45 00 00 0D 0A");
  const [fixMsg, setFixMsg] = useState<string | null>(null);

  const deferredInput = useDeferredValue(input);
  const res = useMemo(() => computeAllChecksums(deferredInput, mode), [deferredInput, mode]);
  const fixRes = useMemo(() => fixChecksumFrame(deferredInput, mode), [deferredInput, mode]);

  const handleFix = () => {
    const applied = fixChecksumFrame(input, mode);
    if (!applied.ok) {
      setFixMsg(applied.error);
      return;
    }
    setInput(applied.result.fixed);
    setFixMsg(
      applied.result.changed
        ? `Fixed ${applied.result.algorithm}: ${applied.result.oldChecksum} → ${applied.result.newChecksum}`
        : `${applied.result.algorithm} checksum already valid (${applied.result.newChecksum}).`,
    );
  };

  return (
    <section className="panel">
      <div className="panel-head">
        <span className="panel-title">Multi-Protocol Checksum Calculator</span>
        <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
          <button type="button" className="btn btn-primary" style={{ padding: "4px 10px", fontSize: 12 }} onClick={handleFix}>
            Fix Checksum
          </button>
          <button type="button" className={`chip ${mode === "hex" ? "active" : ""}`} onClick={() => { setMode("hex"); setFixMsg(null); }}>
            Hex Bytes
          </button>
          <button
            type="button"
            className={`chip ${mode === "ascii" ? "active" : ""}`}
            onClick={() => {
              setMode("ascii");
              setFixMsg(null);
              if (!input.startsWith("$")) {
                setInput("$LGN,DEMO,0000,860000000000001,2.1.7,AIS140,19.0286255,N,72.8880692,E*02");
              }
            }}
          >
            ASCII / AIS-140
          </button>
        </div>
      </div>
      <div className="panel-body">
        <textarea className="input-mono" value={input} onChange={(e) => { setInput(e.target.value); setFixMsg(null); }} aria-label="Input bytes or ASCII text" />
        {fixMsg && (
          <div className={`alert-box ${fixMsg.startsWith("Fixed") || fixMsg.includes("valid") ? "alert-ok" : "alert-warn"}`}>
            {fixMsg}
          </div>
        )}
        {fixRes.ok && (
          <div className="code-box" style={{ marginTop: 10 }}>
            <span style={{ fontSize: 12 }}>
              Detected <strong>{fixRes.result.algorithm}</strong>: got <code>{fixRes.result.oldChecksum}</code>, expected <code>{fixRes.result.newChecksum}</code>
              {" "}
              <span className={`badge ${fixRes.result.changed ? "badge-err" : "badge-ok"}`}>
                {fixRes.result.changed ? "MISMATCH" : "VALID"}
              </span>
            </span>
            <CopyButton value={fixRes.result.fixed} label="Copy Fixed" />
          </div>
        )}
        {!res.ok ? (
          <div className="alert-box alert-err">{res.error}</div>
        ) : (
          <div className="table-wrapper" style={{ marginTop: 12 }} tabIndex={0} role="region" aria-label="Checksum results">
            <table>
              <thead>
                <tr>
                  <th>Algorithm</th>
                  <th>Used By</th>
                  <th>Result</th>
                  <th>Notes</th>
                  <th>Action</th>
                </tr>
              </thead>
              <tbody>
                {res.rows.map((r) => (
                  <tr key={r.id}>
                    <th scope="row" style={{ color: "var(--ink-primary)", fontWeight: 600 }}>{r.name}</th>
                    <td data-label="Used By">{r.usedBy}</td>
                    <td className="mono val-cell" data-label="Result">{r.value}</td>
                    <td data-label="Notes" style={{ color: "var(--ink-muted)" }}>{r.note}</td>
                    <td data-label="Action"><CopyButton value={r.value} label="Copy" /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </section>
  );
}

export function AckBuilderTool() {
  const [proto, setProto] = useState<"gt06" | "teltonika" | "jt808" | "wialon">("gt06");
  const [gtProto, setGtProto] = useState("01");
  const [serial, setSerial] = useState(1);
  const [teltoMode, setTeltoMode] = useState<"imei_accept" | "imei_reject" | "records">("records");
  const [recCount, setRecCount] = useState(1);
  const [devId, setDevId] = useState("012345678901");
  const [msgId, setMsgId] = useState("0002");
  const [wialonType, setWialonType] = useState<"login" | "data" | "ping" | "short_data">("login");

  const output = useMemo(() => {
    if (proto === "gt06") return buildGt06Ack(gtProto, serial);
    if (proto === "teltonika") return buildTeltonikaAck(teltoMode, recCount);
    if (proto === "jt808") return buildJt808Ack(devId, serial, msgId, 0);
    return buildWialonAck(wialonType);
  }, [proto, gtProto, serial, teltoMode, recCount, devId, msgId, wialonType]);

  return (
    <section className="panel">
      <div className="tablist" role="tablist" aria-label="Protocol ACK tabs">
        {(["gt06", "teltonika", "jt808", "wialon"] as const).map((p) => (
          <button key={p} type="button" role="tab" className="tab-btn" aria-selected={proto === p} onClick={() => setProto(p)}>
            {p === "gt06" ? "GT06 (0x7878)" : p === "teltonika" ? "Teltonika" : p === "jt808" ? "JT808 / JT709A" : "Wialon IPS"}
          </button>
        ))}
      </div>
      <div className="panel-body">
        {proto === "gt06" && (
          <div className="row-form">
            <label>
              Protocol ID (hex)
              <select className="field-select" value={gtProto} onChange={(e) => setGtProto(e.target.value)}>
                <option value="01">0x01 — Login</option>
                <option value="13">0x13 — Heartbeat</option>
                <option value="16">0x16 — Alarm</option>
                <option value="22">0x22 — GPS/LBS2</option>
                <option value="26">0x26 — GPS/LBS Status</option>
              </select>
            </label>
            <label>
              Serial Number (0–65535)
              <input className="field-input mono" type="number" min={0} max={65535} value={serial} onChange={(e) => setSerial(Number(e.target.value) || 0)} />
            </label>
          </div>
        )}
        {proto === "teltonika" && (
          <div className="row-form">
            <label>
              ACK Type
              <select className="field-select" value={teltoMode} onChange={(e) => setTeltoMode(e.target.value as typeof teltoMode)}>
                <option value="records">AVL Data Count (4 bytes)</option>
                <option value="imei_accept">IMEI Accept (0x01)</option>
                <option value="imei_reject">IMEI Reject (0x00)</option>
              </select>
            </label>
            {teltoMode === "records" && (
              <label>
                Accepted Records
                <input className="field-input mono" type="number" min={0} value={recCount} onChange={(e) => setRecCount(Number(e.target.value) || 0)} />
              </label>
            )}
          </div>
        )}
        {proto === "jt808" && (
          <div className="row-form">
            <label>
              Device ID (12 BCD digits)
              <input className="field-input mono" value={devId} onChange={(e) => setDevId(e.target.value)} />
            </label>
            <label>
              Ack Msg ID (hex)
              <input className="field-input mono" value={msgId} onChange={(e) => setMsgId(e.target.value)} />
            </label>
            <label>
              Sequence #
              <input className="field-input mono" type="number" min={0} max={65535} value={serial} onChange={(e) => setSerial(Number(e.target.value) || 0)} />
            </label>
          </div>
        )}
        {proto === "wialon" && (
          <div className="row-form">
            <label>
              Packet Type
              <select className="field-select" value={wialonType} onChange={(e) => setWialonType(e.target.value as typeof wialonType)}>
                <option value="login">Login (#L#)</option>
                <option value="data">Data (#D#)</option>
                <option value="short_data">Short Data (#SD#)</option>
                <option value="ping">Ping (#P#)</option>
              </select>
            </label>
          </div>
        )}
        <div className="code-box">
          <span>{output}</span>
          <CopyButton value={output} label="Copy ACK" />
        </div>
      </div>
    </section>
  );
}

export function HexInspectorTool() {
  const [raw, setRaw] = useState("26 08 15 10 20 30");
  const res = useMemo(() => inspectHexBytes(raw), [raw]);

  const toggleBit = (bitIndexFromLeft: number) => {
    try {
      const b = hexToBytes(raw);
      if (b.length === 0) return;
      const copy = new Uint8Array(b);
      copy[0] ^= 1 << (7 - bitIndexFromLeft);
      setRaw(bytesToHex(copy, " "));
    } catch {
      // ignore invalid hex while user is typing
    }
  };

  return (
    <section className="panel">
      <div className="panel-head"><span className="panel-title">Hex / ASCII / BCD / Bitmask Inspector</span></div>
      <div className="panel-body">
        <textarea className="input-mono" style={{ minHeight: 62 }} value={raw} onChange={(e) => setRaw(e.target.value)} aria-label="Hex bytes to inspect" />
        {!res.ok ? (
          <div className="alert-box alert-err">{res.error}</div>
        ) : (
          <>
            <div style={{ marginTop: 10, fontSize: 11.5, fontWeight: 700, color: "var(--ink-primary)" }}>
              Byte 0 Bit Flags (click to toggle):
            </div>
            <div className="bit-grid">
              {res.data.firstByteBits.map((on, i) => (
                <button key={i} type="button" className={`bit-btn ${on ? "on" : ""}`} onClick={() => toggleBit(i)}>
                  <small>b{7 - i}</small>
                  <span>{on ? "1" : "0"}</span>
                </button>
              ))}
            </div>
            <div className="stat-strip" style={{ marginTop: 12 }}>
              <div className="stat-card"><div className="stat-label">ASCII</div><div className="stat-val">{res.data.ascii}</div></div>
              <div className="stat-card"><div className="stat-label">uint8 / int8</div><div className="stat-val">{res.data.uint8} / {res.data.int8}</div></div>
              {res.data.uint16BE !== undefined && <div className="stat-card"><div className="stat-label">uint16 BE / LE</div><div className="stat-val">{res.data.uint16BE} / {res.data.uint16LE}</div></div>}
              {res.data.int16BE !== undefined && <div className="stat-card"><div className="stat-label">int16 BE / LE</div><div className="stat-val">{res.data.int16BE} / {res.data.int16LE}</div></div>}
              {res.data.uint32BE !== undefined && <div className="stat-card"><div className="stat-label">uint32 BE / LE</div><div className="stat-val" style={{ fontSize: 12 }}>{res.data.uint32BE} / {res.data.uint32LE}</div></div>}
              {res.data.float32BE !== undefined && <div className="stat-card"><div className="stat-label">float32 BE</div><div className="stat-val">{res.data.float32BE}</div></div>}
              {res.data.bcdTimestamp && <div className="stat-card"><div className="stat-label">BCD Timestamp</div><div className="stat-val" style={{ fontSize: 12 }}>{res.data.bcdTimestamp}</div></div>}
              {res.data.binTimestamp && <div className="stat-card"><div className="stat-label">Binary Timestamp</div><div className="stat-val" style={{ fontSize: 12 }}>{res.data.binTimestamp}</div></div>}
            </div>
          </>
        )}
      </div>
    </section>
  );
}

export function FrameSplitterTool() {
  const [raw, setRaw] = useState(
    "78780d0103551721017896990f45f68d0d0a78780a13440604000204279e800d0a7E00020000012345678901007D02F47E",
  );
  const deferredRaw = useDeferredValue(raw);
  const res = useMemo(() => splitTcpHexStream(deferredRaw), [deferredRaw]);

  return (
    <section className="panel">
      <div className="panel-head"><span className="panel-title">TCP Stream Frame Splitter</span></div>
      <div className="panel-body">
        <textarea className="input-mono" value={raw} onChange={(e) => setRaw(e.target.value)} aria-label="Concatenated hex dump" />
        {!res.ok ? (
          <div className="alert-box alert-err">{res.error}</div>
        ) : (
          <>
            <div className="table-wrapper" style={{ marginTop: 12 }} tabIndex={0} role="region" aria-label="Extracted frames">
              <table>
                <thead>
                  <tr>
                    <th>#</th>
                    <th>Protocol</th>
                    <th>Type</th>
                    <th>Len</th>
                    <th>CRC</th>
                    <th>Summary</th>
                    <th>Open</th>
                  </tr>
                </thead>
                <tbody>
                  {res.frames.map((f) => (
                    <tr key={f.index}>
                      <td className="mono">{f.index}</td>
                      <td><span className="badge badge-info">{f.protocol}</span></td>
                      <td className="mono">{f.packetType}</td>
                      <td className="mono">{f.byteLength}B</td>
                      <td>
                        {f.checksumValid === undefined ? "—" : (
                          <span className={`badge ${f.checksumValid ? "badge-ok" : "badge-err"}`}>
                            {f.checksumValid ? "OK" : "BAD"}
                          </span>
                        )}
                      </td>
                      <td style={{ fontSize: 12 }}>{f.summary}</td>
                      <td>
                        <a
                          className="btn"
                          style={{ padding: "3px 8px", fontSize: 11.5 }}
                          href={`/#proto=${f.protocol}&p=${encodeURIComponent(f.hex.replace(/\s+/g, ""))}`}
                        >
                          Decode
                        </a>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {res.leftoverHex && (
              <div className="alert-box alert-warn">
                <strong>Unframed trailing bytes:</strong> <code style={{ fontFamily: "var(--font-mono)" }}>{res.leftoverHex}</code>
              </div>
            )}
          </>
        )}
      </div>
    </section>
  );
}

export function CoordsTool() {
  const [lat1, setLat1] = useState("28.613939");
  const [lon1, setLon1] = useState("77.209021");
  const [lat2, setLat2] = useState("19.076090");
  const [lon2, setLon2] = useState("72.877426");

  const nLat1 = Number.parseFloat(lat1);
  const nLon1 = Number.parseFloat(lon1);
  const nLat2 = Number.parseFloat(lat2);
  const nLon2 = Number.parseFloat(lon2);

  const conv = Number.isFinite(nLat1) && Number.isFinite(nLon1) ? convertCoords(nLat1, nLon1) : null;
  const dist =
    Number.isFinite(nLat1) && Number.isFinite(nLon1) && Number.isFinite(nLat2) && Number.isFinite(nLon2)
      ? haversineKmAndBearing(nLat1, nLon1, nLat2, nLon2)
      : null;

  return (
    <section className="panel">
      <div className="panel-head"><span className="panel-title">GPS Coordinate Converter & Haversine Distance</span></div>
      <div className="panel-body">
        <div className="row-form">
          <label>Point A Latitude<input className="field-input mono" value={lat1} onChange={(e) => setLat1(e.target.value)} /></label>
          <label>Point A Longitude<input className="field-input mono" value={lon1} onChange={(e) => setLon1(e.target.value)} /></label>
          <label>Point B Latitude<input className="field-input mono" value={lat2} onChange={(e) => setLat2(e.target.value)} /></label>
          <label>Point B Longitude<input className="field-input mono" value={lon2} onChange={(e) => setLon2(e.target.value)} /></label>
        </div>

        {conv && (
          <div className="table-wrapper" tabIndex={0} role="region" aria-label="Converted coordinate formats">
            <table>
              <thead>
                <tr><th>Format</th><th>Value</th><th>Copy</th></tr>
              </thead>
              <tbody>
                <tr><th scope="row">Decimal Degrees (DD)</th><td className="mono val-cell">{conv.dd}</td><td><CopyButton value={conv.dd} label="Copy" /></td></tr>
                <tr><th scope="row">NMEA / AIS-140 (DDM)</th><td className="mono val-cell">{conv.ddm}</td><td><CopyButton value={conv.ddm} label="Copy" /></td></tr>
                <tr><th scope="row">DMS (Concox DWXX)</th><td className="mono val-cell">{conv.dms}</td><td><CopyButton value={conv.dms} label="Copy" /></td></tr>
                <tr><th scope="row">GT06 Scaled (int32 × 1.8M)</th><td className="mono val-cell">{conv.gt06Hex}</td><td><CopyButton value={conv.gt06Hex} label="Copy" /></td></tr>
                <tr><th scope="row">Teltonika Scaled (int32 × 10M)</th><td className="mono val-cell">{conv.teltonikaHex}</td><td><CopyButton value={conv.teltonikaHex} label="Copy" /></td></tr>
              </tbody>
            </table>
          </div>
        )}

        {dist && (
          <div className="stat-strip" style={{ marginTop: 12 }}>
            <div className="stat-card"><div className="stat-label">Haversine Distance (A → B)</div><div className="stat-val">{dist.distanceKm} km</div></div>
            <div className="stat-card"><div className="stat-label">Initial Bearing</div><div className="stat-val">{dist.bearingDeg}°</div></div>
          </div>
        )}
      </div>
    </section>
  );
}
