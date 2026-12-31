import "leaflet/dist/leaflet.css";
import { Pause, Play, RotateCcw } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import type { LogRecord } from "../lib/tools/logAnalyzer";

interface Props {
  records: LogRecord[];
}

export function RouteReplayMap({ records }: Props) {
  const points = useMemo(
    () =>
      records.filter(
        (r) =>
          r.lat !== undefined &&
          r.lon !== undefined &&
          Number.isFinite(r.lat) &&
          Number.isFinite(r.lon) &&
          !(Math.abs(r.lat) < 0.0001 && Math.abs(r.lon) < 0.0001),
      ),
    [records],
  );

  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<import("leaflet").Map | null>(null);
  const activeMarkerRef = useRef<import("leaflet").CircleMarker | null>(null);
  const [idx, setIdx] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState<1 | 2 | 4>(1);

  useEffect(() => {
    setIdx(0);
    setPlaying(false);
  }, [points.length]);

  useEffect(() => {
    if (!playing || points.length <= 1) return;
    const ms = Math.round(900 / speed);
    const timer = window.setInterval(() => {
      setIdx((prev) => {
        if (prev + 1 >= points.length) {
          setPlaying(false);
          return prev;
        }
        return prev + 1;
      });
    }, ms);
    return () => window.clearInterval(timer);
  }, [playing, speed, points.length]);

  useEffect(() => {
    let cancelled = false;
    if (!containerRef.current || points.length === 0) return;

    (async () => {
      const L = await import("leaflet");
      if (cancelled || !containerRef.current) return;

      if (mapRef.current) {
        mapRef.current.remove();
        mapRef.current = null;
      }

      const map = L.map(containerRef.current, { scrollWheelZoom: true });
      mapRef.current = map;

      L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
        maxZoom: 19,
        attribution: "&copy; OpenStreetMap contributors",
      }).addTo(map);

      const latLngs: Array<[number, number]> = points.map((p) => [p.lat!, p.lon!]);
      if (latLngs.length >= 2) {
        L.polyline(latLngs, { color: "#0284c7", weight: 3, opacity: 0.85 }).addTo(map);
      }

      points.forEach((p, i) => {
        const isFirst = i === 0;
        const isLast = i === points.length - 1;
        const color = p.anomaly ? "#d97706" : isFirst ? "#059669" : isLast ? "#002467" : "#0284c7";
        L.circleMarker([p.lat!, p.lon!], {
          radius: isFirst || isLast || p.anomaly ? 6 : 4,
          color: "#ffffff",
          weight: 1.5,
          fillColor: color,
          fillOpacity: 0.95,
        })
          .bindTooltip(
            `#${p.index} ${p.protocol.toUpperCase()} (${p.packetType})<br/>${p.lat}, ${p.lon}${p.speedKmh !== undefined ? ` · ${p.speedKmh} km/h` : ""}${p.anomaly ? `<br/><b>${p.anomaly}</b>` : ""}`,
          )
          .on("click", () => {
            setPlaying(false);
            setIdx(i);
          })
          .addTo(map);
      });

      const first = latLngs[0];
      activeMarkerRef.current = L.circleMarker(first, {
        radius: 9,
        color: "#002467",
        weight: 2.5,
        fillColor: "#009bfe",
        fillOpacity: 0.9,
      }).addTo(map);

      if (latLngs.length === 1) {
        map.setView(first, 14);
      } else {
        map.fitBounds(L.latLngBounds(latLngs), { padding: [28, 28], maxZoom: 15 });
      }
    })();

    return () => {
      cancelled = true;
      if (mapRef.current) {
        mapRef.current.remove();
        mapRef.current = null;
      }
    };
  }, [points]);

  useEffect(() => {
    const p = points[idx];
    if (!p || !activeMarkerRef.current || !mapRef.current) return;
    activeMarkerRef.current.setLatLng([p.lat!, p.lon!]);
    if (playing) {
      mapRef.current.panTo([p.lat!, p.lon!], { animate: true, duration: 0.3 });
    }
  }, [idx, points, playing]);

  if (points.length === 0) {
    return (
      <div className="alert-box alert-warn" style={{ marginTop: 0 }}>
        No valid non-zero GPS coordinates found in the current filtered records.
      </div>
    );
  }

  const current = points[idx] ?? points[0];

  return (
    <div>
      <div
        ref={containerRef}
        aria-label="Interactive GPS route replay map"
        style={{
          width: "100%",
          height: 390,
          borderRadius: 10,
          border: "1px solid var(--border)",
          background: "#e2e8f0",
          zIndex: 1,
        }}
      />

      <div
        style={{
          marginTop: 10,
          display: "flex",
          flexWrap: "wrap",
          gap: 8,
          alignItems: "center",
          justifyContent: "space-between",
        }}
      >
        <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => {
              if (idx + 1 >= points.length) setIdx(0);
              setPlaying((p) => !p);
            }}
          >
            {playing ? <Pause size={13} /> : <Play size={13} />}
            {playing ? "Pause" : "Replay"}
          </button>
          <button
            type="button"
            className="btn"
            onClick={() => {
              setPlaying(false);
              setIdx(0);
            }}
            aria-label="Reset replay"
          >
            <RotateCcw size={13} />
          </button>
          <select
            className="field-select"
            aria-label="Replay speed"
            value={speed}
            onChange={(e) => setSpeed(Number(e.target.value) as 1 | 2 | 4)}
          >
            <option value={1}>1×</option>
            <option value={2}>2×</option>
            <option value={4}>4×</option>
          </select>
        </div>

        <input
          type="range"
          min={0}
          max={Math.max(0, points.length - 1)}
          value={idx}
          onChange={(e) => {
            setPlaying(false);
            setIdx(Number(e.target.value));
          }}
          aria-label="Route replay scrubber"
          style={{ flex: 1, minWidth: 160, accentColor: "var(--accent)" }}
        />

        <span className="mono" style={{ fontSize: 12, color: "var(--ink-primary)", whiteSpace: "nowrap" }}>
          {idx + 1}/{points.length} · #{current.index} {current.protocol.toUpperCase()} ({current.lat}, {current.lon})
        </span>
      </div>
    </div>
  );
}
