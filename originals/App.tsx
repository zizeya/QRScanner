import { useState, useEffect, useRef } from "react";
import { Html5Qrcode, Html5QrcodeScannerState } from "html5-qrcode";
import { invoke } from "@tauri-apps/api/core";
import React from "react";

function App() {
  const [result, setResult] = useState("等待操作...");
  const [resultType, setResultType] = useState<"info" | "success" | "error">("info");
  const [showCamera, setShowCamera] = useState(false);
  const [loading, setLoading] = useState(false);

  const qrRef = useRef<Html5Qrcode | null>(null);
  const isScanningRef = useRef(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // ── 工具：补全协议头，支持完整URL / 裸域名 / IP ─────────────────────────
  function normalizeUrl(text: string): string | null {
    if (/^https?:\/\//i.test(text)) return text;
    const host = text.split('/')[0].split('?')[0].split(':')[0];
    if (/^(\d{1,3}\.){3}\d{1,3}$/.test(host)) return "https://" + text;
    const VALID_TLD = /\.(com|cn|net|org|io|gov|edu|co|app|dev|me|tv|cc|info|biz|xyz|top|vip|ltd|com\.cn|net\.cn|org\.cn)$/i;
    if (VALID_TLD.test(host) && /^[\w.-]+$/.test(host)) return "https://" + text;
    return null;
  }

  // ── 截图扫码 ─────────────────────────────────────────────────────────────
  async function handleScanScreen() {
    if (loading) return;
    setLoading(true);
    setResultType("info");
    setResult("正在抓取屏幕...");
    try {
      const content: string = await invoke("scan_screen");
      setResultType("success");
      setResult("屏幕识别成功: " + content);
      const url = normalizeUrl(content);
      if (url) {
        try {
          await invoke("open_link", { url });
        } catch (e) {
          setResultType("error");
          setResult("识别成功但打开链接失败: " + String(e));
        }
      }
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : String(e);
      if (msg.includes("未发现二维码")) {
        setResultType("info");
        setResult("未在屏幕上发现二维码，请确认二维码已显示在屏幕中");
      } else {
        setResultType("error");
        setResult("扫码失败: " + msg);
      }
    } finally {
      setLoading(false);
    }
  }

  // ── 图片扫码 ─────────────────────────────────────────────────────────────
  async function handleScanFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    e.target.value = "";
    setLoading(true);
    setResultType("info");
    setResult("正在识别图片...");
    const tempId = "qr-file-scanner";
    let tempDiv = document.getElementById(tempId);
    if (!tempDiv) {
      tempDiv = document.createElement("div");
      tempDiv.id = tempId;
      tempDiv.style.display = "none";
      document.body.appendChild(tempDiv);
    }
    const scanner = new Html5Qrcode(tempId);
    try {
      const decodedText = await scanner.scanFile(file, false);
      setResultType("success");
      setResult("图片识别成功: " + decodedText);
      const url = normalizeUrl(decodedText);
      if (url) {
        try {
          await invoke("open_link", { url });
        } catch (err) {
          setResultType("error");
          setResult("识别成功但打开链接失败: " + String(err));
        }
      }
    } catch (err) {
      const msg = String(err);
      if (msg.includes("No QR code found") || msg.includes("No MultiFormat")) {
        setResultType("info");
        setResult("图片中未发现二维码，请换一张图片试试");
      } else {
        setResultType("error");
        setResult("图片识别失败: " + msg);
      }
    } finally {
      setLoading(false);
    }
  }

  // ── 开关相机 ─────────────────────────────────────────────────────────────
  async function handleToggleCamera() {
    if (showCamera) {
      if (qrRef.current) {
        try { await qrRef.current.stop(); } catch (_) {}
        qrRef.current = null;
      }
      isScanningRef.current = false;
      setShowCamera(false);
    } else {
      isScanningRef.current = false;
      setShowCamera(true);
    }
  }

  // ── 相机生命周期 ─────────────────────────────────────────────────────────
  useEffect(() => {
    if (!showCamera) return;

    const html5QrCode = new Html5Qrcode("reader");
    qrRef.current = html5QrCode;

    Html5Qrcode.getCameras()
      .then((devices) => {
        if (!devices || devices.length === 0) {
          setResultType("error");
          setResult("未检测到可用摄像头");
          setShowCamera(false);
          return;
        }

        html5QrCode.start(
          devices[0].id,
          {
            fps: 15,           // 提高帧率，增加识别频次
            qrbox: { width: 280, height: 280 }, // 稍大的扫描区，兼顾远近
            aspectRatio: 1,
            experimentalFeatures: {
              useBarCodeDetectorIfSupported: true, // 启用原生 BarcodeDetector，速度更快
            },
            rememberLastUsedCamera: true,
          },
          async (decodedText) => {
            if (isScanningRef.current) return;
            isScanningRef.current = true;
            setResultType("success");
            setResult("识别成功: " + decodedText);
            const url = normalizeUrl(decodedText);
            if (url) {
              try {
                await invoke("open_link", { url });
              } catch (e) {
                setResultType("error");
                setResult("识别成功但打开链接失败: " + String(e));
              }
            }
            try { await html5QrCode.stop(); } catch (_) {}
            qrRef.current = null;
            setShowCamera(false);
          },
          () => {}
        );
      })
      .catch((e) => {
        setResultType("error");
        setResult("获取摄像头失败: " + String(e));
        setShowCamera(false);
      });

    return () => {
      if (qrRef.current) {
        qrRef.current.stop().catch(() => {});
        qrRef.current = null;
      }
    };
  }, [showCamera]);

  // ── 渲染 ─────────────────────────────────────────────────────────────────
  return (
    <div style={wrap}>
      {/* 扫描线动画 */}
      <style>{`
        @keyframes scanLine {
          0%   { top: 10%; }
          50%  { top: 85%; }
          100% { top: 10%; }
        }
        .scan-line {
          position: absolute;
          left: 5%;
          width: 90%;
          height: 2px;
          background: linear-gradient(90deg, transparent, #00e5ff, transparent);
          box-shadow: 0 0 8px #00e5ff;
          animation: scanLine 2s ease-in-out infinite;
          pointer-events: none;
        }
        /* 隐藏 html5-qrcode 自带的默认 UI 元素 */
        #reader__scan_region > img { display: none !important; }
        #reader__dashboard { display: none !important; }
      `}</style>

      <div style={card}>
        <h2>📱 扫码小助手</h2>

        <div style={{ marginBottom: 15 }}>
          <button onClick={handleScanScreen} style={btn} disabled={loading}>
            {loading ? "识别中..." : "🔍 截图扫码"}
          </button>
          <button
            onClick={handleToggleCamera}
            style={{ ...btn, background: showCamera ? "#ff4d4f" : "#52c41a" }}
            disabled={loading}
          >
            {showCamera ? "🚫 关闭相机" : "📸 开启相机"}
          </button>
          <button
            onClick={() => fileInputRef.current?.click()}
            style={{ ...btn, background: "#722ed1" }}
            disabled={loading}
          >
            🖼️ 图片扫码
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            style={{ display: "none" }}
            onChange={handleScanFile}
          />
        </div>

        {showCamera && (
          // scaleX(-1) 抵消 html5-qrcode 的镜像
          <div style={{ transform: "scaleX(-1)", width: "100%", overflow: "hidden", borderRadius: 10 }}>
            {/* 自定义扫描框覆盖层 */}
            <div style={scanWrapper}>
              <div id="reader" style={{ width: "100%" }} />
              {/* 四角装饰 */}
              <div style={{ ...corner, top: 8,  left: 8,  borderTop: "3px solid #00e5ff", borderLeft:  "3px solid #00e5ff" }} />
              <div style={{ ...corner, top: 8,  right: 8, borderTop: "3px solid #00e5ff", borderRight: "3px solid #00e5ff" }} />
              <div style={{ ...corner, bottom: 8, left: 8,  borderBottom: "3px solid #00e5ff", borderLeft:  "3px solid #00e5ff" }} />
              <div style={{ ...corner, bottom: 8, right: 8, borderBottom: "3px solid #00e5ff", borderRight: "3px solid #00e5ff" }} />
              {/* 扫描线 */}
              <div className="scan-line" />
            </div>
          </div>
        )}

        <div style={{ ...resultBox, borderLeft: `4px solid ${resultColor[resultType]}` }}>
          <p style={{ margin: 0, color: resultColor[resultType] }}>{result}</p>
        </div>
      </div>
    </div>
  );
}

// ── 样式 ──────────────────────────────────────────────────────────────────
const resultColor = { info: "#595959", success: "#52c41a", error: "#ff4d4f" };

const wrap: React.CSSProperties = {
  minHeight: "100vh",
  display: "flex",
  justifyContent: "center",
  alignItems: "center",
  background: "#f0f2f5",
};

const card: React.CSSProperties = {
  width: 400,
  padding: 20,
  background: "#fff",
  borderRadius: 12,
  textAlign: "center",
  boxShadow: "0 2px 12px rgba(0,0,0,0.08)",
};

const btn: React.CSSProperties = {
  margin: 5,
  padding: "10px 20px",
  border: "none",
  borderRadius: 6,
  background: "#0078d4",
  color: "#fff",
  cursor: "pointer",
  transition: "opacity 0.2s",
};

const scanWrapper: React.CSSProperties = {
  position: "relative",
  width: "100%",
  background: "#000",
  borderRadius: 10,
  overflow: "hidden",
};

const corner: React.CSSProperties = {
  position: "absolute",
  width: 20,
  height: 20,
  zIndex: 10,
};

const resultBox: React.CSSProperties = {
  marginTop: 20,
  padding: "10px 14px",
  background: "#fafafa",
  borderRadius: 8,
  textAlign: "center",
};

export default App;
