import { useEffect, useRef, useState } from "react";
import jsQR from "jsqr";
export function Camera({
  onScan,
  onClose,
}: {
  onScan: (code: string) => void;
  onClose: () => void;
}) {
  const video = useRef<HTMLVideoElement>(null);
  const [error, setError] = useState("");
  const callback = useRef(onScan);
  callback.current = onScan;
  useEffect(() => {
    let closed = false,
      stream: MediaStream | undefined,
      timer: number | undefined;
    const canvas = document.createElement("canvas");
    async function start() {
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: "environment" } },
          audio: false,
        });
        if (closed) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        video.current!.srcObject = stream;
        await video.current!.play();
        timer = window.setInterval(() => {
          const v = video.current;
          if (closed || !v || v.readyState < 2) return;
          canvas.width = v.videoWidth;
          canvas.height = v.videoHeight;
          const ctx = canvas.getContext("2d", { willReadFrequently: true });
          if (!ctx) return;
          ctx.drawImage(v, 0, 0);
          const data = ctx.getImageData(0, 0, canvas.width, canvas.height);
          const code = jsQR(data.data, data.width, data.height);
          if (code?.data) {
            closed = true;
            stream?.getTracks().forEach((t) => t.stop());
            clearInterval(timer);
            callback.current(code.data);
          }
        }, 300);
      } catch {
        setError(
          "Camera unavailable. Allow camera access in your browser or use ticket lookup.",
        );
      }
    }
    void start();
    return () => {
      closed = true;
      clearInterval(timer);
      stream?.getTracks().forEach((t) => t.stop());
    };
  }, []);
  return (
    <div className="camera">
      <video ref={video} playsInline muted />
      <div className="camera-frame" />
      <p>{error || "Hold the ticket QR code inside the frame"}</p>
      <button className="secondary" onClick={onClose}>
        Close camera
      </button>
    </div>
  );
}
