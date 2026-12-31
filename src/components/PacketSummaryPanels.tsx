import { ExternalLink, MapPin } from "lucide-react";
import { memo } from "react";
import type { BmsCellData, LocationPoint } from "../lib/types";

export const LocationStrip = memo(function LocationStrip({ location }: { location: LocationPoint }) {
  return (
    <div className="stat-strip">
      <div className="stat-card">
        <div className="stat-label">Coordinates</div>
        <div className="stat-val" style={{ fontSize: 12.5 }}>
          {location.lat}, {location.lon}
        </div>
        <div style={{ display: "flex", gap: 8, marginTop: 4 }}>
          <a
            href={`https://www.openstreetmap.org/?mlat=${location.lat}&mlon=${location.lon}#map=15/${location.lat}/${location.lon}`}
            target="_blank"
            rel="noopener noreferrer"
            style={{ fontSize: 11.5, color: "var(--accent)", fontWeight: 600, display: "inline-flex", alignItems: "center", gap: 3 }}
          >
            <MapPin size={11} /> OSM <ExternalLink size={10} />
          </a>
          <a
            href={`https://www.google.com/maps?q=${location.lat},${location.lon}`}
            target="_blank"
            rel="noopener noreferrer"
            style={{ fontSize: 11.5, color: "var(--accent)", fontWeight: 600, display: "inline-flex", alignItems: "center", gap: 3 }}
          >
            GMaps <ExternalLink size={10} />
          </a>
        </div>
      </div>
      {location.speedKmh !== undefined && (
        <div className="stat-card">
          <div className="stat-label">Speed</div>
          <div className="stat-val">{location.speedKmh} km/h</div>
        </div>
      )}
      {location.satellites !== undefined && (
        <div className="stat-card">
          <div className="stat-label">Satellites</div>
          <div className="stat-val">{location.satellites}</div>
        </div>
      )}
    </div>
  );
});

export const BmsCellPanel = memo(function BmsCellPanel({ bms }: { bms: BmsCellData }) {
  if (bms.cellsMv.length === 0) return null;
  return (
    <div style={{ marginBottom: 12 }}>
      <div className="stat-strip">
        <div className="stat-card">
          <div className="stat-label">Cell Min</div>
          <div className="stat-val">{bms.cellMinMv} mV</div>
        </div>
        <div className="stat-card">
          <div className="stat-label">Cell Max</div>
          <div className="stat-val">{bms.cellMaxMv} mV</div>
        </div>
        <div className="stat-card">
          <div className="stat-label">Cell Δ</div>
          <div className="stat-val">{bms.cellDiffMv} mV</div>
        </div>
      </div>
      <div className="cell-bars" aria-label="BMS cell voltages bar chart">
        {bms.cellsMv.map((mv, i) => {
          const min = bms.cellMinMv ?? mv;
          const max = bms.cellMaxMv ?? mv;
          const span = Math.max(20, max - min);
          const pct = Math.max(18, Math.min(100, Math.round(((mv - min + span * 0.25) / (span * 1.25)) * 100)));
          const cls = mv === min ? "is-min" : mv === max ? "is-max" : "";
          return (
            <div key={i} className="cell-col">
              <span>{mv}</span>
              <div className="cell-bar-track">
                <div className={`cell-bar-fill ${cls}`} style={{ height: `${pct}%` }} />
              </div>
              <span style={{ color: "var(--ink-muted)" }}>C{i + 1}</span>
            </div>
          );
        })}
      </div>
    </div>
  );
});
