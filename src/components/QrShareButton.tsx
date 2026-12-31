import { QrCode, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { CopyButton } from "./CopyButton";

interface Props {
  url: string;
}

export function QrShareButton({ url }: Props) {
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const [open, setOpen] = useState(false);
  const [dataUrl, setDataUrl] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    if (!url) {
      setDataUrl(null);
      setError("Paste a packet first to generate a shareable QR code.");
      return;
    }
    if (url.length > 1800) {
      setDataUrl(null);
      setError(`URL is ${url.length} chars (exceeds safe QR capacity of 1,800 chars). Use Share Link instead.`);
      return;
    }
    let cancelled = false;
    setError(null);
    import("qrcode")
      .then((QR) =>
        QR.toDataURL(url, {
          width: 240,
          margin: 2,
          errorCorrectionLevel: "M",
          color: { dark: "#002467", light: "#ffffff" },
        }),
      )
      .then((res) => {
        if (!cancelled) setDataUrl(res);
      })
      .catch((e) => {
        if (!cancelled) setError((e as Error).message || "Failed to generate QR code.");
      });
    return () => {
      cancelled = true;
    };
  }, [open, url]);

  const show = () => {
    setOpen(true);
    dialogRef.current?.showModal();
  };

  const close = () => {
    dialogRef.current?.close();
    setOpen(false);
  };

  return (
    <>
      <button
        type="button"
        className="btn"
        onClick={show}
        aria-label="Show offline QR code for shareable link"
        title="Offline QR share (zero network calls)"
      >
        <QrCode size={13} aria-hidden="true" />
        QR
      </button>
      <dialog
        ref={dialogRef}
        onClose={() => setOpen(false)}
        onClick={(e) => {
          if (e.target === dialogRef.current) close();
        }}
        style={{
          margin: "auto",
          padding: 0,
          border: "1px solid var(--border)",
          borderRadius: 14,
          boxShadow: "0 20px 50px rgba(15,23,42,0.22)",
          maxWidth: 340,
          width: "92vw",
          background: "#fff",
          color: "var(--ink-primary)",
        }}
      >
        <div className="panel-head">
          <span className="panel-title">Offline QR Share</span>
          <button type="button" className="btn" style={{ padding: "3px 7px" }} onClick={close} aria-label="Close QR dialog">
            <X size={14} />
          </button>
        </div>
        <div className="panel-body" style={{ textAlign: "center" }}>
          {error ? (
            <div className="alert-box alert-warn" style={{ marginTop: 0 }}>{error}</div>
          ) : dataUrl ? (
            <>
              <img
                src={dataUrl}
                width={240}
                height={240}
                alt="QR code linking directly to this packet in Vega Packet Decoder"
                style={{ display: "block", margin: "0 auto", borderRadius: 8, border: "1px solid var(--border)" }}
              />
              <p style={{ fontSize: 12, color: "var(--ink-muted)", margin: "10px 0" }}>
                Generated strictly inside your browser. Scan to open this exact packet on a phone.
              </p>
            </>
          ) : (
            <p style={{ padding: 24, fontSize: 12.5, color: "var(--ink-muted)" }}>Generating QR…</p>
          )}
          <div style={{ display: "flex", justifyContent: "center", gap: 8, marginTop: 8 }}>
            <CopyButton value={url} label="Copy Link" />
          </div>
        </div>
      </dialog>
    </>
  );
}
