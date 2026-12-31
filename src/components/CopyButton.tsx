import { Check, Copy } from "lucide-react";
import { useRef, useState } from "react";

interface Props {
  value: string;
  label?: string;
  ariaLabel?: string;
}

let lastAnnouncement = "";

function fallbackCopy(text: string): boolean {
  const prev = document.activeElement as HTMLElement | null;
  const ta = document.createElement("textarea");
  ta.value = text;
  ta.setAttribute("readonly", "");
  ta.style.cssText = "position:fixed;inset-block-start:0;opacity:0";
  document.body.appendChild(ta);
  ta.select();
  try {
    return document.execCommand("copy");
  } finally {
    ta.remove();
    prev?.focus?.({ preventScroll: true });
  }
}

export function CopyButton({ value, label = "Copy", ariaLabel }: Props) {
  const [state, setState] = useState<"idle" | "copied" | "failed">("idle");
  const [announcement, setAnnouncement] = useState("");
  const timerRef = useRef<number | null>(null);

  const handleCopy = async () => {
    if (!value) return;
    if (timerRef.current) window.clearTimeout(timerRef.current);

    let ok = false;
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(value);
        ok = true;
      } else {
        ok = fallbackCopy(value);
      }
    } catch {
      ok = fallbackCopy(value);
    }

    let msg = ok ? "Copied" : "Copy failed";
    if (msg === lastAnnouncement) msg += "\u00A0";
    lastAnnouncement = msg;

    setState(ok ? "copied" : "failed");
    setAnnouncement("");
    requestAnimationFrame(() => setAnnouncement(msg));

    timerRef.current = window.setTimeout(() => {
      setState("idle");
      setAnnouncement("");
    }, 1800);
  };

  return (
    <span className="copy-wrap">
      <button
        type="button"
        className="copy-btn"
        onClick={handleCopy}
        aria-label={ariaLabel ?? label}
        data-copied={state === "copied" ? "" : undefined}
        data-failed={state === "failed" ? "" : undefined}
      >
        {state === "copied" ? <Check size={13} aria-hidden="true" /> : <Copy size={13} aria-hidden="true" />}
        <span>{state === "copied" ? "Copied" : label}</span>
      </button>
      <span className="copy-tip" role="status">
        {announcement}
      </span>
    </span>
  );
}
