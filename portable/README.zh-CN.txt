WaveBench 时序与位域图编辑器 — Windows 独立本地版 v0.7.2
========================================================

一、如何打开
1. 右键 ZIP，选择“全部解压”，解压到自己可写的普通文件夹（请勿直接在压缩包内双击运行）。
2. 双击“启动编辑器.cmd”。默认浏览器会自动打开编辑器。
3. 如浏览器没有自动打开，手动访问 http://127.0.0.1:43180/。

无需安装 Node.js、npm 或任何开发工具；不需要联网或管理员权限。
本程序仅在本机 127.0.0.1 提供本地访问，不开放局域网，不需要开放防火墙。

二、关闭与数据说明
- 关闭浏览器标签页不会停止后台本地服务；双击“关闭编辑器.cmd”即可安全停止。
- 所有时序图、位域图与存档均保存在本机浏览器的本地存储中，不上传云端。
- 重要设计图建议通过菜单“文件 → 导出当前 JSON”备份，或导出 SVG / 高清 PNG。
- 直接删除解压目录即可卸载，不会删除浏览器中已保存的数据。

三、AI 大模型免安装接入（MCP Server，无需下载源码 / 无需安装 Node.js）
1. 完整解压本 ZIP 后，双击“生成MCP配置.cmd”。
2. 程序会自动复用本目录自带的 runtime/node.exe 和 mcp/wavebench-mcp.mjs，生成 wavebench-mcp-config.json 并自动复制到剪贴板。
3. 把剪贴板中的 JSON 粘贴到 Antigravity / Cursor / Claude Code / Windsurf 的 MCP 配置文件即可直接让 AI 画时序图和寄存器位域图。
4. 完整用法与 IC 提示词模板见同目录《AI大模型接入说明.md》。

四、v0.7.2 主要功能
- AI 大模型开箱直连（MCP Server）：内置单文件零依赖 `mcp/wavebench-mcp.mjs` 与“生成MCP配置.cmd”，也支持外部用户直接 `npx -y github:JesseWang-IC/wavebench-timing-editor` 免源码调用。
- 多标签工作台：同时支持「时序波形图」与「寄存器 / 指令位域图（Bitfield）」两种画布。
- WaveDrom 经典视觉风格：居中图纸画板、柔色数据格、微斜单比特跳变沿、细腻矢量下标。
- 时序波形编辑：周期时钟（CLK）、单比特控制信号（BIT，0/1/X/Z 自由跳变）、数据总线（BUS，Data/X/Z + 合并拆分）。
- 专业标注与测量：时钟沿箭头、边沿间时序约束标注（t_su / t_h）、因果弧线箭头（t_co）、双波浪省略断层（//）、多光标与 Δt / 频率换算。
- 位域图编辑：8/16/32/64-bit 位宽、多行 Lanes、MSB/LSB 方向、自动位号、Reserved 斜线阴影、读写属性/复位值与多行注释。
- 视口与导出：支持画板无损整体缩放（Ctrl+滚轮）、局部时间轴缩放（Alt+滚轮）、浅色/暗色切换、60 步撤销重做，以及一键导出矢量 SVG、2x–4x 高清 PNG 与复制到剪贴板。
- 兼容导入 WaveBench v0.4 / v0.5 导出的 JSON 文件。

源代码：https://github.com/JesseWang-IC/wavebench-timing-editor
许可证：GNU AGPL-3.0-only
第三方组件许可证见 licenses 文件夹及 THIRD-PARTY-NOTICES.txt。
