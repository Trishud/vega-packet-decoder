import { History, X } from "lucide-react";
import { memo, useEffect, useState } from "react";
import type { ProtocolId } from "../lib/types";

export interface HistoryEntry {
  input: string;
  protocol: ProtocolId;
  packetType: string;
  ts: number;
}

const STORAGE_KEY = "vega_decoder_history_v1";
const MAX_ITEMS = 8;

export function loadHistory(): HistoryEntry[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.slice(0, MAX_ITEMS) : [];
  } catch {
    return [];
  }
}

export function saveHistoryEntry(entry: Omit<HistoryEntry, "ts">): HistoryEntry[] {
  const prev = loadHistory();
  const trimmed = entry.input.trim();
  if (!trimmed || trimmed.length > 4000) return prev;
  const next: HistoryEntry[] = [
    { ...entry, input: trimmed, ts: Date.now() },
    ...prev.filter((h) => h.input !== trimmed),
  ].slice(0, MAX_ITEMS);
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  } catch {
    // ignore storage quota / private mode
  }
  return next;
}

interface Props {
  latest: Omit<HistoryEntry, "ts"> | null;
  filterProtocol?: ProtocolId;
  onSelect: (input: string, protocol: ProtocolId) => void;
}

export const RecentHistory = memo(function RecentHistory({ latest, filterProtocol, onSelect }: Props) {
  const [items, setItems] = useState<HistoryEntry[]>([]);

  useEffect(() => {
    setItems(loadHistory());
  }, []);

  useEffect(() => {
    if (!latest) return;
    const t = window.setTimeout(() => {
      setItems(saveHistoryEntry(latest));
    }, 600);
    return () => window.clearTimeout(t);
  }, [latest?.input, latest?.protocol, latest?.packetType]);

  const visibleItems = filterProtocol ? items.filter((h) => h.protocol === filterProtocol) : items;
  if (visibleItems.length === 0) return null;

  const clear = () => {
    setItems([]);
    try {
      window.localStorage.removeItem(STORAGE_KEY);
    } catch {
      // ignore
    }
  };

  return (
    <div className="chip-row" aria-label="Recent local history" style={{ marginTop: 8, alignItems: "center" }}>
      <span style={{ fontSize: 11.5, color: "var(--ink-muted)", fontWeight: 600, display: "inline-flex", alignItems: "center", gap: 4 }}>
        <History size={12} aria-hidden="true" /> Recent:
      </span>
      {visibleItems.map((h) => (
        <button
          key={h.input}
          type="button"
          className="chip"
          title={h.input.slice(0, 100)}
          onClick={() => onSelect(h.input, h.protocol)}
        >
          {h.protocol.toUpperCase()} · {h.packetType}
        </button>
      ))}
      <button
        type="button"
        className="chip"
        aria-label="Clear recent history"
        title="Clear local history"
        onClick={clear}
        style={{ padding: "3px 6px" }}
      >
        <X size={11} aria-hidden="true" />
      </button>
    </div>
  );
});
