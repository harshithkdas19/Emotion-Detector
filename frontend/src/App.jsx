import { useState, useRef, useEffect, useCallback } from "react";

const API_BASE = "http://localhost:8000";

const EMOTION_CONFIG = {
  happy:    { emoji: "😊", color: "#FFD700", bg: "rgba(255,215,0,0.85)",    text: "#7a4f00" },
  sad:      { emoji: "😢", color: "#6495ED", bg: "rgba(100,149,237,0.85)",  text: "#fff" },
  angry:    { emoji: "😠", color: "#FF4500", bg: "rgba(255,69,0,0.85)",     text: "#fff" },
  surprise: { emoji: "😲", color: "#FF69B4", bg: "rgba(255,105,180,0.85)", text: "#fff" },
  fear:     { emoji: "😨", color: "#9370DB", bg: "rgba(147,112,219,0.85)", text: "#fff" },
  disgust:  { emoji: "🤢", color: "#32CD32", bg: "rgba(50,205,50,0.85)",   text: "#fff" },
  neutral:  { emoji: "😐", color: "#A9A9A9", bg: "rgba(169,169,169,0.85)", text: "#fff" },
};

function LiveStats({ history }) {
  if (history.length === 0) return null;
  const counts = {};
  history.forEach(h => { counts[h] = (counts[h] || 0) + 1; });
  const sorted = Object.entries(counts).sort((a, b) => b[1] - a[1]);
  const total = history.length;
  return (
    <div style={{ background: "rgba(255,255,255,0.15)", backdropFilter: "blur(10px)", borderRadius: 16, padding: 16, marginTop: 16 }}>
      <div style={{ fontSize: 13, fontWeight: 700, color: "#fff", marginBottom: 10 }}>📊 Session Stats ({total} frames)</div>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
        {sorted.map(([emotion, count]) => {
          const c = EMOTION_CONFIG[emotion] || EMOTION_CONFIG.neutral;
          return (
            <div key={emotion} style={{ background: c.bg, borderRadius: 20, padding: "4px 12px", display: "flex", alignItems: "center", gap: 5 }}>
              <span style={{ fontSize: 16 }}>{c.emoji}</span>
              <span style={{ fontSize: 12, fontWeight: 700, color: c.text }}>{Math.round(count / total * 100)}%</span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

export default function App() {
  const [mode, setMode] = useState("webcam");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [isStreaming, setIsStreaming] = useState(false);
  const [history, setHistory] = useState([]);
  const [uploadPreview, setUploadPreview] = useState(null);
  const [uploadResult, setUploadResult] = useState(null);

  // Overlay state drawn on canvas
  const [overlayData, setOverlayData] = useState(null);

  const videoRef = useRef(null);
  const canvasRef = useRef(null);      // hidden capture canvas
  const overlayRef = useRef(null);     // visible overlay canvas
  const streamRef = useRef(null);
  const intervalRef = useRef(null);
  const fileRef = useRef(null);
  const detectingRef = useRef(false);

  async function startWebcam() {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: { width: 640, height: 480 } });
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        videoRef.current.play();
      }
      setError("");
    } catch (e) {
      setError("Could not access webcam. Please allow camera permission in your browser.");
    }
  }

  function stopWebcam() {
    if (streamRef.current) { streamRef.current.getTracks().forEach(t => t.stop()); streamRef.current = null; }
    if (intervalRef.current) { clearInterval(intervalRef.current); intervalRef.current = null; }
    setIsStreaming(false);
  }

  useEffect(() => {
    if (mode === "webcam") startWebcam();
    else stopWebcam();
    return () => stopWebcam();
  }, [mode]);

  // Draw overlay on canvas over the video
  useEffect(() => {
    if (!overlayRef.current || !videoRef.current) return;
    const canvas = overlayRef.current;
    const ctx = canvas.getContext("2d");
    ctx.clearRect(0, 0, canvas.width, canvas.height);

    if (!overlayData || overlayData.length === 0) return;

    const vw = videoRef.current.videoWidth || 640;
    const vh = videoRef.current.videoHeight || 480;
    const scaleX = canvas.width / vw;
    const scaleY = canvas.height / vh;

    overlayData.forEach(face => {
      const r = face.region;
      if (!r) return;
      const x = r.x * scaleX;
      const y = r.y * scaleY;
      const w = r.w * scaleX;
      const h = r.h * scaleY;
      const cfg = EMOTION_CONFIG[face.dominant_emotion] || EMOTION_CONFIG.neutral;

      // Draw bounding box
      ctx.strokeStyle = cfg.color;
      ctx.lineWidth = 3;
      ctx.strokeRect(x, y, w, h);

      // Draw label background
      const label = `${cfg.emoji} ${face.label} ${Math.round(face.score)}%`;
      ctx.font = "bold 15px Nunito, sans-serif";
      const tw = ctx.measureText(label).width;
      ctx.fillStyle = cfg.bg;
      ctx.beginPath();
      ctx.roundRect(x, y - 30, tw + 16, 28, 8);
      ctx.fill();

      // Draw label text
      ctx.fillStyle = cfg.text;
      ctx.fillText(label, x + 8, y - 10);
    });
  }, [overlayData]);

  const detectFrame = useCallback(async () => {
    if (detectingRef.current || !videoRef.current || !canvasRef.current) return;
    detectingRef.current = true;

    const canvas = canvasRef.current;
    const ctx = canvas.getContext("2d");
    canvas.width = videoRef.current.videoWidth || 640;
    canvas.height = videoRef.current.videoHeight || 480;
    ctx.drawImage(videoRef.current, 0, 0);
    const b64 = canvas.toDataURL("image/jpeg", 0.6); // lower quality = faster

    try {
      const res = await fetch(`${API_BASE}/detect`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ image: b64 }),
      });
      const data = await res.json();
      if (data.faces?.length > 0) {
        // Add score to face for display
        const faces = data.faces.map(f => ({
          ...f,
          score: f.emotions?.[0]?.score || 100,
        }));
        setOverlayData(faces);
        setHistory(prev => [...prev.slice(-29), data.faces[0].dominant_emotion]);
      } else {
        setOverlayData([]);
      }
    } catch (e) { /* silent */ }

    detectingRef.current = false;
  }, []);

  function toggleStreaming() {
    if (isStreaming) {
      clearInterval(intervalRef.current);
      intervalRef.current = null;
      setIsStreaming(false);
      setOverlayData(null);
    } else {
      setIsStreaming(true);
      intervalRef.current = setInterval(detectFrame, 600); // every 600ms = faster
    }
  }

  async function captureOnce() {
    setLoading(true);
    await detectFrame();
    setLoading(false);
  }

  async function handleUpload(e) {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = async (ev) => {
      const b64 = ev.target.result;
      setUploadPreview(b64);
      setLoading(true);
      setError("");
      try {
        const res = await fetch(`${API_BASE}/detect`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ image: b64 }),
        });
        const data = await res.json();
        setUploadResult(data);
        if (data.faces?.[0]) setHistory(prev => [...prev.slice(-29), data.faces[0].dominant_emotion]);
      } catch (err) {
        setError("Backend not running. Start with: uvicorn main:app --host 0.0.0.0 --port 8000");
      }
      setLoading(false);
    };
    reader.readAsDataURL(file);
  }

  return (
    <>
      <style>{`
        @import url('https://fonts.googleapis.com/css2?family=Nunito:wght@400;600;700;800;900&display=swap');
        * { box-sizing: border-box; margin: 0; padding: 0; }
        body { font-family: 'Nunito', sans-serif; background: linear-gradient(135deg,#667eea,#764ba2); min-height: 100vh; }
        @keyframes bounce { 0%,100%{transform:translateY(0)} 50%{transform:translateY(-6px)} }
        @keyframes pulse { 0%,100%{opacity:1} 50%{opacity:0.4} }
      `}</style>

      {/* Header */}
      <div style={{ background: "rgba(255,255,255,0.12)", backdropFilter: "blur(12px)", borderBottom: "1px solid rgba(255,255,255,0.2)", padding: "14px 28px", display: "flex", alignItems: "center", justifyContent: "space-between" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
          <span style={{ fontSize: 28, animation: "bounce 2s infinite" }}>🎭</span>
          <div>
            <div style={{ fontSize: 18, fontWeight: 900, color: "#fff" }}>Emotion Detector</div>
            <div style={{ fontSize: 11, color: "rgba(255,255,255,0.65)" }}>DeepFace + OpenCV + Groq</div>
          </div>
        </div>
        <div style={{ display: "flex", gap: 8 }}>
          {["webcam", "upload"].map(m => (
            <button key={m} onClick={() => { setMode(m); setUploadResult(null); setUploadPreview(null); setOverlayData(null); setError(""); }} style={{
              padding: "7px 18px", borderRadius: 20, border: "2px solid rgba(255,255,255,0.4)",
              background: mode === m ? "#fff" : "transparent", color: mode === m ? "#764ba2" : "#fff",
              fontFamily: "inherit", fontWeight: 700, fontSize: 13, cursor: "pointer",
            }}>
              {m === "webcam" ? "📷 Webcam" : "🖼️ Upload"}
            </button>
          ))}
        </div>
      </div>

      <div style={{ maxWidth: 900, margin: "0 auto", padding: "28px 20px" }}>

        {error && (
          <div style={{ background: "rgba(255,255,255,0.95)", borderRadius: 14, padding: "12px 18px", marginBottom: 16, color: "#FF4500", fontWeight: 700, fontSize: 13 }}>
            ⚠ {error}
          </div>
        )}

        {mode === "webcam" && (
          <>
            {/* Camera with overlay */}
            <div style={{ position: "relative", borderRadius: 20, overflow: "hidden", boxShadow: "0 20px 60px rgba(0,0,0,0.3)", background: "#000" }}>
              <video ref={videoRef} style={{ width: "100%", display: "block", maxHeight: 420, objectFit: "cover" }} muted playsInline />
              <canvas ref={overlayRef} width={640} height={480} style={{ position: "absolute", top: 0, left: 0, width: "100%", height: "100%", pointerEvents: "none" }} />

              {/* LIVE badge */}
              {isStreaming && (
                <div style={{ position: "absolute", top: 12, left: 12, background: "#FF4500", borderRadius: 20, padding: "4px 12px", fontSize: 11, fontWeight: 800, color: "#fff", display: "flex", alignItems: "center", gap: 5, animation: "pulse 1s infinite" }}>
                  <div style={{ width: 6, height: 6, borderRadius: "50%", background: "#fff" }} /> LIVE
                </div>
              )}

              {/* Big emotion display when detected */}
              {overlayData?.length > 0 && (
                <div style={{ position: "absolute", top: 12, right: 12, background: EMOTION_CONFIG[overlayData[0].dominant_emotion]?.bg || "rgba(0,0,0,0.7)", borderRadius: 14, padding: "8px 14px", display: "flex", alignItems: "center", gap: 8 }}>
                  <span style={{ fontSize: 28 }}>{EMOTION_CONFIG[overlayData[0].dominant_emotion]?.emoji}</span>
                  <div>
                    <div style={{ fontSize: 14, fontWeight: 800, color: EMOTION_CONFIG[overlayData[0].dominant_emotion]?.text || "#fff" }}>
                      {overlayData[0].label}
                    </div>
                    <div style={{ fontSize: 11, color: EMOTION_CONFIG[overlayData[0].dominant_emotion]?.text || "#fff", opacity: 0.8 }}>
                      {overlayData[0].emotions?.[0] ? `${overlayData[0].emotions[0].score.toFixed(0)}% confident` : ""}
                    </div>
                  </div>
                </div>
              )}
            </div>

            {/* Hidden capture canvas */}
            <canvas ref={canvasRef} style={{ display: "none" }} />

            {/* Buttons */}
            <div style={{ display: "flex", gap: 12, marginTop: 16 }}>
              <button onClick={toggleStreaming} style={{
                flex: 1, padding: "13px 0", borderRadius: 14, border: "none",
                background: isStreaming ? "linear-gradient(135deg,#FF4500,#DC143C)" : "linear-gradient(135deg,#667eea,#764ba2)",
                color: "#fff", fontFamily: "inherit", fontWeight: 800, fontSize: 15, cursor: "pointer",
              }}>
                {isStreaming ? "⏹ Stop Live Detection" : "▶ Start Live Detection"}
              </button>
              <button onClick={captureOnce} disabled={loading} style={{
                flex: 1, padding: "13px 0", borderRadius: 14, border: "none",
                background: "linear-gradient(135deg,#FFD700,#FFA500)",
                color: "#7a4f00", fontFamily: "inherit", fontWeight: 800, fontSize: 15, cursor: "pointer",
              }}>
                {loading ? "⏳ Detecting..." : "📸 Snap & Detect"}
              </button>
            </div>

            <LiveStats history={history} />
          </>
        )}

        {mode === "upload" && (
          <>
            <div onClick={() => fileRef.current?.click()} style={{
              borderRadius: 20, overflow: "hidden", cursor: "pointer", position: "relative",
              background: uploadPreview ? "#000" : "rgba(255,255,255,0.15)",
              backdropFilter: "blur(10px)", border: "2px dashed rgba(255,255,255,0.4)",
              minHeight: 280, display: "flex", alignItems: "center", justifyContent: "center",
              boxShadow: "0 20px 60px rgba(0,0,0,0.2)",
            }}>
              {uploadPreview ? (
                <div style={{ position: "relative", width: "100%" }}>
                  <img src={uploadPreview} alt="preview" style={{ width: "100%", maxHeight: 400, objectFit: "contain", display: "block" }} />
                  {/* Show emotion overlay on uploaded image */}
                  {uploadResult?.faces?.map((face, i) => (
                    <div key={i} style={{
                      position: "absolute", top: "50%", left: "50%", transform: "translate(-50%,-50%)",
                      background: EMOTION_CONFIG[face.dominant_emotion]?.bg || "rgba(0,0,0,0.7)",
                      borderRadius: 16, padding: "12px 20px", textAlign: "center",
                      boxShadow: `0 0 30px ${EMOTION_CONFIG[face.dominant_emotion]?.color}88`,
                    }}>
                      <div style={{ fontSize: 48 }}>{EMOTION_CONFIG[face.dominant_emotion]?.emoji}</div>
                      <div style={{ fontSize: 18, fontWeight: 800, color: EMOTION_CONFIG[face.dominant_emotion]?.text || "#fff" }}>{face.label}</div>
                    </div>
                  ))}
                </div>
              ) : (
                <div style={{ textAlign: "center" }}>
                  <div style={{ fontSize: 48, marginBottom: 12 }}>🖼️</div>
                  <div style={{ fontSize: 16, fontWeight: 700, color: "#fff" }}>Click to upload image</div>
                  <div style={{ fontSize: 13, color: "rgba(255,255,255,0.6)", marginTop: 4 }}>JPG, PNG supported</div>
                </div>
              )}
            </div>
            <input ref={fileRef} type="file" accept="image/*" onChange={handleUpload} style={{ display: "none" }} />

            {loading && (
              <div style={{ textAlign: "center", padding: "20px 0", color: "#fff", fontSize: 15, fontWeight: 700 }}>
                ⏳ Analyzing emotions...
              </div>
            )}

            {uploadResult?.faces?.length > 0 && (
              <div style={{ marginTop: 16, display: "grid", gridTemplateColumns: "repeat(auto-fill,minmax(200px,1fr))", gap: 12 }}>
                {uploadResult.faces.map((face, i) => {
                  const cfg = EMOTION_CONFIG[face.dominant_emotion] || EMOTION_CONFIG.neutral;
                  return (
                    <div key={i} style={{ background: cfg.bg, borderRadius: 16, padding: 16, textAlign: "center" }}>
                      <div style={{ fontSize: 40 }}>{cfg.emoji}</div>
                      <div style={{ fontSize: 16, fontWeight: 800, color: cfg.text, marginTop: 6 }}>{face.label}</div>
                      <div style={{ fontSize: 12, color: cfg.text, opacity: 0.8, marginTop: 2 }}>Face {i + 1}</div>
                    </div>
                  );
                })}
              </div>
            )}

            {uploadResult?.faces?.length === 0 && !loading && (
              <div style={{ textAlign: "center", padding: 20, color: "#fff", fontSize: 15, fontWeight: 600 }}>
                🤷 No face detected. Try a clearer photo.
              </div>
            )}

            <LiveStats history={history} />
          </>
        )}
      </div>
    </>
  );
}