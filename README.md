# 扫码小助手

基于 Tauri 2、Rust、React、TypeScript、Vite 的 Windows 桌面二维码工具。

## 环境要求

- Windows 10/11 x64
- Node.js LTS 与 npm
- Rust stable（MSVC 工具链）
- Microsoft C++ Build Tools（MSVC）
- WebView2 Runtime

## 开发运行

```powershell
npm install
npm run tauri dev
```

## 构建 Windows 安装包

```powershell
npm install
npm run tauri build
```

安装包通常生成在 `src-tauri/target/release/bundle/`。

## 说明

`originals/` 保存恢复时的原始 App.tsx 和 lib.rs。当前窗口尺寸、应用标识、版本号及打包目标属于重建配置，并非从原始源码中恢复出的历史配置。
