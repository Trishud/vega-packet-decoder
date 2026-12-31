import { History, Pin, X } from "lucide-react";
import { memo, useEffect, useState } from "react";
import type { ProtocolId } from "../lib/types";

export interface HistoryEntry {
  input: string;
  protocol: ProtocolId;
  packetType: string;
  ts: number;
  pinned?: boolean;
}

const STORAGE_KEY = "vega_decoder_history_v1";
const MAX_ITEMS = 8;

function persistHistory(items: HistoryEntry[]): HistoryEntry[] {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(items));
  } catch {
    // ignore storage quota / private mode
  }
  return items;
}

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

export function saveHistoryEntry(entry: Omit<HistoryEntry, "ts" | "pinned">): HistoryEntry[] {
  const prev = loadHistory();
  const trimmed = entry.input.trim();
  if (!trimmed || trimmed.length > 4000) return prev;
  const existing = prev.find((h) => h.input === trimmed);
  const pinned = prev.filter((h) => h.pinned && h.input !== trimmed);
  const unpinned = prev.filter((h) => !h.pinned && h.input !== trimmed);
  const record: HistoryEntry = { ...entry, input: trimmed, ts: Date.now(), pinned: existing?.pinned };
  const next = record.pinned
    ? [record, ...pinned, ...unpinned].slice(0, MAX_ITEMS)
    : [...pinned, record, ...unpinned].slice(0, MAX_ITEMS);
  return persistHistory(next);
}

interface Props {
  latest: Omit<HistoryEntry, "ts" | "pinned"> | null;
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

  const togglePin = (input: string) => {
    const next = items.map((h) => (h.input === input ? { ...h, pinned: !h.pinned } : h));
    next.sort((a, b) => Number(Boolean(b.pinned)) - Number(Boolean(a.pinned)) || b.ts - a.ts);
    setItems(persistHistory(next));
  };

  const clear = () => {
    const kept = items.filter((h) => h.pinned);
    setItems(persistHistory(kept));
  };

  return (
    <div className="chip-row" aria-label="Recent local history" style={{ marginTop: 8, alignItems: "center" }}>
      <span style={{ fontSize: 11.5, color: "var(--ink-muted)", fontWeight: 600, display: "inline-flex", alignItems: "center", gap: 4 }}>
        <History size={12} aria-hidden="true" /> Recent:
      </span>
      {visibleItems.map((h) => (
        <span key={h.input} style={{ display: "inline-flex", alignItems: "center", gap: 2 }}>
          <button
            type="button"
            className={`chip ${h.pinned ? "active" : ""}`}
            title={h.input.slice(0, 100)}
            onClick={() => onSelect(h.input, h.protocol)}
          >
            {h.protocol.toUpperCase()} · {h.packetType}
          </button>
          <button
            type="button"
            className="chip"
            style={{ padding: "3px 5px" }}
            aria-label={h.pinned ? "Unpin favorite" : "Pin as favorite"}
            title={h.pinned ? "Unpin favorite" : "Pin favorite"}
            onClick={() => togglePin(h.input)}
          >
            <Pin size={10} aria-hidden="true" style={{ opacity: h.pinned ? 1 : 0.55 }} />
          </button>
        </span>
      ))}
      <button
        type="button"
        className="chip"
        aria-label="Clear unpinned history"
        title="Clear unpinned history"
        onClick={clear}
        style={{ padding: "3px 6px" }}
      >
        <X size={11} aria-hidden="true" />
      </button>
    </div>
  );
});
