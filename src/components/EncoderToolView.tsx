import { useMemo, useState } from "react";
import {
  DEFAULT_ENCODER_INPUT,
  encodePacket,
  type EncoderInput,
  type EncoderProtocol,
} from "../lib/tools/encoder";
import { CopyButton } from "./CopyButton";

const PRESET_LOCS = [
  { label: "New Delhi", lat: 28.613939, lon: 77.209021 },
  { label: "Mumbai", lat: 19.07609, lon: 72.877426 },
  { label: "Kolkata", lat: 22.572646, lon: 88.363895 },
  { label: "Bengaluru", lat: 12.971599, lon: 77.594566 },
];

export function EncoderToolView() {
  const [proto, setProto] = useState<EncoderProtocol>("gt06");
  const [inp, setInp] = useState<EncoderInput>(DEFAULT_ENCODER_INPUT);

  const built = useMemo(() => encodePacket(proto, inp), [proto, inp]);
  const update = <K extends keyof EncoderInput>(k: K, v: EncoderInput[K]) =>
    setInp((prev) => ({ ...prev, [k]: v }));

  return (
    <section className="panel">
      <div className="tablist" role="tablist" aria-label="Encoder protocol tabs">
        {(["gt06", "ais140", "jt808", "teltonika", "bms"] as const).map((p) => (
          <button
            key={p}
            type="button"
            role="tab"
            className="tab-btn"
            aria-selected={proto === p}
            onClick={() => setProto(p)}
          >
            {p === "gt06" ? "GT06 (0x22)" : p === "ais140" ? "AIS-140 ($PVT)" : p === "jt808" ? "JT808 (0x0200)" : p === "teltonika" ? "Teltonika (Codec 8)" : "Daly BMS (0x90)"}
          </button>
        ))}
      </div>

      <div className="panel-body">
        {proto !== "bms" ? (
          <>
            <div className="chip-row" style={{ marginTop: 0, marginBottom: 12 }}>
              <span style={{ fontSize: 11.5, color: "var(--ink-muted)", alignSelf: "center", fontWeight: 600 }}>Preset:</span>
              {PRESET_LOCS.map((l) => (
                <button
                  key={l.label}
                  type="button"
                  className="chip"
                  onClick={() => setInp((prev) => ({ ...prev, lat: l.lat, lon: l.lon }))}
                >
                  {l.label}
                </button>
              ))}
            </div>
            <div className="row-form">
              <label>IMEI / Device ID<input className="field-input mono" value={inp.imei} onChange={(e) => update("imei", e.target.value)} /></label>
              <label>Latitude<input className="field-input mono" type="number" step="0.0001" value={inp.lat} onChange={(e) => update("lat", Number(e.target.value) || 0)} /></label>
              <label>Longitude<input className="field-input mono" type="number" step="0.0001" value={inp.lon} onChange={(e) => update("lon", Number(e.target.value) || 0)} /></label>
              <label>Speed (km/h)<input className="field-input mono" type="number" min={0} max={255} value={inp.speedKmh} onChange={(e) => update("speedKmh", Number(e.target.value) || 0)} /></label>
              <label>Course (°)<input className="field-input mono" type="number" min={0} max={359} value={inp.course} onChange={(e) => update("course", Number(e.target.value) || 0)} /></label>
              <label>Altitude (m)<input className="field-input mono" type="number" value={inp.altitudeM} onChange={(e) => update("altitudeM", Number(e.target.value) || 0)} /></label>
              <label>Satellites<input className="field-input mono" type="number" min={0} max={30} value={inp.satellites} onChange={(e) => update("satellites", Number(e.target.value) || 0)} /></label>
              {(proto === "gt06" || proto === "jt808") && (
                <label>Serial #<input className="field-input mono" type="number" min={0} max={65535} value={inp.serial} onChange={(e) => update("serial", Number(e.target.value) || 0)} /></label>
              )}
            </div>
            <div style={{ display: "flex", gap: 16, marginBottom: 12, fontSize: 12.5, color: "var(--ink-primary)" }}>
              <label style={{ display: "inline-flex", gap: 6, alignItems: "center", cursor: "pointer" }}>
                <input type="checkbox" checked={inp.ignition} onChange={(e) => update("ignition", e.target.checked)} />
                Ignition (ACC ON)
              </label>
              {(proto === "ais140" || proto === "jt808") && (
                <label style={{ display: "inline-flex", gap: 6, alignItems: "center", cursor: "pointer" }}>
                  <input type="checkbox" checked={inp.sos} onChange={(e) => update("sos", e.target.checked)} />
                  SOS / Emergency Flag
                </label>
              )}
            </div>
          </>
        ) : (
          <div className="row-form">
            <label>Pack Voltage (V)<input className="field-input mono" type="number" step="0.1" value={inp.packVoltageV} onChange={(e) => update("packVoltageV", Number(e.target.value) || 0)} /></label>
            <label>Current (A, +charge / -discharge)<input className="field-input mono" type="number" step="0.5" value={inp.currentA} onChange={(e) => update("currentA", Number(e.target.value) || 0)} /></label>
            <label>SoC (%)<input className="field-input mono" type="number" step="0.5" min={0} max={100} value={inp.socPct} onChange={(e) => update("socPct", Number(e.target.value) || 0)} /></label>
          </div>
        )}

        <div className="code-box" style={{ wordBreak: "break-all" }}>
          <span>{built.output}</span>
          <CopyButton value={built.output} label="Copy" />
        </div>
        <div style={{ marginTop: 8, display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 8 }}>
          <span style={{ fontSize: 12, color: "var(--ink-muted)" }}>
            {built.note} ({built.byteCount} {built.mode === "hex" ? "bytes" : "chars"})
          </span>
          <a
            className="btn btn-primary"
            href={`/#proto=${built.protocol}&p=${encodeURIComponent(built.mode === "hex" ? built.output.replace(/\s+/g, "") : built.output)}`}
          >
            Verify in Decoder
          </a>
        </div>
      </div>
    </section>
  );
}
