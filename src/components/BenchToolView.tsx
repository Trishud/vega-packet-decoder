import { Radio, Square, Usb, Wifi } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { bytesToHex, hexToBytes } from "../lib/bytes";
import { decodePacket } from "../lib/registry";
import type { BmsCellData, DecodedPacket } from "../lib/types";
import { BmsCellPanel } from "./PacketSummaryPanels";

interface StreamRow {
  id: number;
  time: string;
  packet: DecodedPacket;
  raw: string;
}

const DALY_POLL_90 = "A5 40 90 08 00 00 00 00 00 00 00 00 7D";
const JBD_POLL_03 = "DD A5 03 00 FF FD 77";
const JBD_POLL_04 = "DD A5 04 00 FF FC 77";

export function BenchToolView() {
  const [source, setSource] = useState<"idle" | "serial" | "ws" | "sim">("idle");
  const [baudRate, setBaudRate] = useState(9600);
  const [wsUrl, setWsUrl] = useState("ws://localhost:8765");
  const [error, setError] = useState<string | null>(null);
  const [rows, setRows] = useState<StreamRow[]>([]);
  const [latestBms, setLatestBms] = useState<BmsCellData | null>(null);

  const counterRef = useRef(0);
  const simRef = useRef<number | null>(null);
  const wsRef = useRef<WebSocket | null>(null);
  const portRef = useRef<any>(null);
  const readerRef = useRef<any>(null);

  const pushFrame = useCallback((raw: string) => {
    const res = decodePacket(raw);
    if (!res.ok) return;
    const p = res.packet;
    if (p.bms) {
      setLatestBms((prev) => ({
        ...prev,
        ...p.bms,
        cellsMv: p.bms!.cellsMv.length > 0 ? p.bms!.cellsMv : prev?.cellsMv ?? [],
        cellMinMv: p.bms!.cellsMv.length > 0 ? p.bms!.cellMinMv : prev?.cellMinMv,
        cellMaxMv: p.bms!.cellsMv.length > 0 ? p.bms!.cellMaxMv : prev?.cellMaxMv,
        cellDiffMv: p.bms!.cellsMv.length > 0 ? p.bms!.cellDiffMv : prev?.cellDiffMv,
        tempsC: p.bms!.tempsC.length > 0 ? p.bms!.tempsC : prev?.tempsC ?? [],
      }));
    }
    const id = ++counterRef.current;
    const time = new Date().toLocaleTimeString("en-GB", { hour12: false });
    setRows((prev) => [{ id, time, packet: p, raw }, ...prev].slice(0, 100));
  }, []);

  const stopAll = useCallback(async () => {
    if (simRef.current !== null) {
      window.clearInterval(simRef.current);
      simRef.current = null;
    }
    if (wsRef.current) {
      wsRef.current.close();
      wsRef.current = null;
    }
    if (readerRef.current) {
      try { await readerRef.current.cancel(); } catch { /* benign disconnect */ }
      readerRef.current = null;
    }
    if (portRef.current) {
      try { await portRef.current.close(); } catch { /* benign disconnect */ }
      portRef.current = null;
    }
    setSource("idle");
  }, []);

  useEffect(() => () => { void stopAll(); }, [stopAll]);

  const startSerial = async () => {
    setError(null);
    const nav = navigator as any;
    if (!nav.serial) {
      setError("Web Serial API is not supported in this browser. Use Chrome or Edge on desktop (HTTPS).");
      return;
    }
    try {
      await stopAll();
      const port = await nav.serial.requestPort();
      await port.open({ baudRate });
      portRef.current = port;
      setSource("serial");
      const reader = port.readable.getReader();
      readerRef.current = reader;
      let buf = new Uint8Array(0);
      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        if (!value) continue;
        const merged = new Uint8Array(buf.length + value.length);
        merged.set(buf);
        merged.set(value, buf.length);
        buf = merged;
        if (buf.length >= 13 && buf[0] === 0xa5) {
          pushFrame(bytesToHex(buf.slice(0, 13)));
          buf = buf.slice(13);
        } else if (buf.length >= 4 && buf[0] === 0xdd) {
          const total = 4 + buf[3] + 3;
          if (buf.length >= total) {
            pushFrame(bytesToHex(buf.slice(0, total)));
            buf = buf.slice(total);
          }
        } else if (buf.length > 512) {
          pushFrame(bytesToHex(buf));
          buf = new Uint8Array(0);
        }
      }
    } catch (e) {
      setError((e as Error).message || "Serial connection failed.");
      setSource("idle");
    }
  };

  const sendSerialHex = async (hexStr: string) => {
    if (!portRef.current?.writable) return;
    try {
      const writer = portRef.current.writable.getWriter();
      await writer.write(hexToBytes(hexStr));
      writer.releaseLock();
    } catch (e) {
      setError((e as Error).message);
    }
  };

  const startWs = async () => {
    setError(null);
    await stopAll();
    try {
      const ws = new WebSocket(wsUrl);
      wsRef.current = ws;
      ws.onopen = () => setSource("ws");
      ws.onmessage = (e) => {
        if (typeof e.data === "string") pushFrame(e.data.trim());
      };
      ws.onerror = () => setError(`WebSocket error connecting to ${wsUrl}`);
      ws.onclose = () => setSource("idle");
    } catch (e) {
      setError((e as Error).message);
      setSource("idle");
    }
  };

  const startSim = async () => {
    setError(null);
    await stopAll();
    setSource("sim");
    const samples = [
      "DD0400080D160D190D150D1AFF6677",
      "A50190080214021475940352C8",
      "787826221a080f053228cf025903b00964b04a2e1541019533536700a79c0100000013544007b317b60d0a",
      "7E020000280138001234560005000000000000000301B49D33049A1DBD00D8021C00B426081510203001040000303930011C31010C147E",
    ];
    let i = 0;
    pushFrame(samples[0]);
    simRef.current = window.setInterval(() => {
      i = (i + 1) % samples.length;
      pushFrame(samples[i]);
    }, 900);
  };

  return (
    <section className="panel">
      <div className="panel-head">
        <span className="panel-title">Live Bench Mode (Web Serial / WebSocket)</span>
        <div style={{ display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center" }}>
          <span className={`badge ${source === "idle" ? "badge-info" : "badge-ok"}`}>
            {source === "idle" ? "IDLE" : `LIVE: ${source.toUpperCase()}`}
          </span>
          {source !== "idle" && (
            <button type="button" className="btn" onClick={() => void stopAll()}>
              <Square size={12} /> Stop
            </button>
          )}
          <button type="button" className="btn" onClick={() => { setRows([]); setLatestBms(null); }}>
            Clear
          </button>
        </div>
      </div>

      <div className="panel-body">
        <div className="row-form">
          <label>
            Baud Rate (Serial)
            <select className="field-select" value={baudRate} onChange={(e) => setBaudRate(Number(e.target.value))}>
              <option value={9600}>9600 (Daly/JBD)</option>
              <option value={19200}>19200</option>
              <option value={38400}>38400</option>
              <option value={115200}>115200 (GPS/ESP32)</option>
            </select>
          </label>
          <button type="button" className="btn btn-primary" onClick={() => void startSerial()}>
            <Usb size={13} /> Connect USB Serial
          </button>
          <label style={{ minWidth: 200 }}>
            Local WebSocket
            <input className="field-input mono" value={wsUrl} onChange={(e) => setWsUrl(e.target.value)} />
          </label>
          <button type="button" className="btn" onClick={() => void startWs()}>
            <Wifi size={13} /> Connect WS
          </button>
          <button type="button" className="btn" onClick={() => void startSim()}>
            <Radio size={13} /> Demo Stream
          </button>
        </div>

        {source === "serial" && (
          <div className="chip-row" style={{ marginTop: 0, marginBottom: 12 }}>
            <span style={{ fontSize: 11.5, color: "var(--ink-muted)", alignSelf: "center", fontWeight: 600 }}>TX Poll:</span>
            <button type="button" className="chip" onClick={() => void sendSerialHex(DALY_POLL_90)}>Daly 0x90 (SoC)</button>
            <button type="button" className="chip" onClick={() => void sendSerialHex(JBD_POLL_03)}>JBD 0x03 (Basic)</button>
            <button type="button" className="chip" onClick={() => void sendSerialHex(JBD_POLL_04)}>JBD 0x04 (Cells)</button>
          </div>
        )}

        {error && <div className="alert-box alert-err" role="alert" style={{ marginBottom: 10 }}>{error}</div>}
        {latestBms && <BmsCellPanel bms={latestBms} />}

        <div className="table-wrapper" tabIndex={0} role="region" aria-label="Live decoded frames">
          <table>
            <thead>
              <tr>
                <th>Time</th>
                <th>Proto</th>
                <th>Type</th>
                <th>CRC</th>
                <th>Summary</th>
                <th>Open</th>
              </tr>
            </thead>
            <tbody>
              {rows.length === 0 ? (
                <tr style={{ cursor: "default" }}>
                  <td colSpan={6} style={{ textAlign: "center", padding: 20, color: "var(--ink-muted)" }}>
                    Connect a USB-UART BMS/GPS tracker, local WebSocket bridge, or click <strong>Demo Stream</strong>.
                  </td>
                </tr>
              ) : (
                rows.map((r) => (
                  <tr key={r.id} style={{ cursor: "default" }}>
                    <td className="mono" style={{ color: "var(--ink-muted)" }}>{r.time}</td>
                    <td><span className="badge badge-info">{r.packet.protocol}</span></td>
                    <td className="mono">{r.packet.packetType}</td>
                    <td>
                      {r.packet.checksum ? (
                        <span className={`badge ${r.packet.checksum.valid ? "badge-ok" : "badge-err"}`}>
                          {r.packet.checksum.valid ? "OK" : "BAD"}
                        </span>
                      ) : "—"}
                    </td>
                    <td style={{ fontSize: 12 }}>{r.packet.summary}</td>
                    <td>
                      <a
                        className="btn"
                        style={{ padding: "2px 7px", fontSize: 11 }}
                        href={`/#proto=${r.packet.protocol}&p=${encodeURIComponent(r.raw)}`}
                      >
                        Decode
                      </a>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </section>
  );
}
