use rqrr::PreparedImage;
use screenshots::Screen;
use tauri_plugin_opener::OpenerExt;

// ── 工具函数：补全协议头，支持完整URL / 裸域名 / IP ──────────────────────
fn normalize_url(s: &str) -> Option<String> {
    // 已有协议头，用 url crate 验证合法性
    if s.starts_with("http://") || s.starts_with("https://") {
        return match url::Url::parse(s) {
            Ok(_) => Some(s.to_string()),
            Err(_) => None,
        };
    }

    // 切出 host 部分（去掉路径、query、端口）
    let host = s.split('/').next().unwrap_or("")
                .split('?').next().unwrap_or("")
                .split(':').next().unwrap_or("");

    // IP 地址判断（四段均为 0-255 的数字）
    let parts: Vec<&str> = host.split('.').collect();
    if parts.len() == 4 && parts.iter().all(|p| p.parse::<u8>().is_ok()) {
        return Some(format!("https://{s}"));
    }

    // 合法 TLD 判断
    const VALID_TLD: &[&str] = &[
        ".com", ".cn", ".net", ".org", ".io", ".gov", ".edu",
        ".co", ".app", ".dev", ".me", ".tv", ".cc", ".info",
        ".biz", ".xyz", ".top", ".vip", ".ltd", ".com.cn", ".net.cn", ".org.cn",
    ];
    let looks_like_domain = VALID_TLD.iter().any(|tld| host.ends_with(tld))
        && host.chars().all(|c| c.is_ascii_alphanumeric() || c == '-' || c == '.');
    if looks_like_domain {
        return Some(format!("https://{s}"));
    }

    None
}

// 1. 屏幕截图并识别
#[tauri::command]
async fn scan_screen() -> Result<String, String> {
    // Fix #3: 对 screens 做越界保护，避免空列表时 panic
    let screens = Screen::all().map_err(|e| e.to_string())?;
    let screen = screens
        .into_iter()
        .next()
        .ok_or_else(|| "未找到任何显示器".to_string())?;

    let capture = screen.capture().map_err(|e| e.to_string())?;

    // screenshots 0.8 使用的 image 类型可能与 rqrr 使用的 image 0.25 不同。
    // 通过原始 RGBA 字节重新构造 image 0.25 的图像，避免跨版本类型冲突。
    let (width, height) = (capture.width(), capture.height());
    let rgba_img = image::ImageBuffer::<image::Rgba<u8>, Vec<u8>>::from_raw(
        width,
        height,
        capture.into_raw(),
    )
    .ok_or_else(|| "屏幕截图图像数据无效".to_string())?;

    let luma_img = image::DynamicImage::ImageRgba8(rgba_img).to_luma8();
    let mut prepared_img = PreparedImage::prepare(luma_img);
    let grids = prepared_img.detect_grids();

    if grids.is_empty() {
        return Err("屏幕上未发现二维码".to_string());
    }

    let (_meta, content) = grids[0].decode().map_err(|e| e.to_string())?;

    // 跳转逻辑已移至前端统一处理
    Ok(content)
}

// 2. 专门给前端调用的打开链接函数
// Fix #4: 改为返回 Result<(), String>，前端可感知失败
#[tauri::command]
fn open_link(app: tauri::AppHandle, url: String) -> Result<(), String> {
    let normalized = normalize_url(&url)
        .ok_or_else(|| format!("非法或不支持的 URL: {url}"))?;
    app.opener()
        .open_url(&normalized, None::<String>)
        .map_err(|e| format!("打开链接失败: {e}"))?;
    Ok(())
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .invoke_handler(tauri::generate_handler![scan_screen, open_link])
        .run(tauri::generate_context!())
        .expect("运行 Tauri 应用失败");
}
