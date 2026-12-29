# WaveBench AI 大模型接入指南（MCP Server）

WaveBench 内置**零外部依赖的标准 stdio MCP Server**（预构建为单文件纯 JS，兼容 **Node.js 18+**，且同时打包进 Windows 离线便携版 ZIP）。**无需手动下载或配置源码路径**，任何支持 **Model Context Protocol (MCP)** 的 AI 客户端（**Antigravity、Cursor、Claude Code、Codex、Windsurf** 等）都可直接调用 WaveBench 画图：

- 🗣️ **自然语言画图**：口述协议流程（SPI / I2C / AXI4-Lite / SerDes 4:1 Mux / 门控时钟 / CSR 寄存器），AI 自动生成出版级矢量 `.svg` 与可继续编辑的 `.json`。
- 💻 **从 RTL / Spec 文档自动出图**：让 AI 读取 Verilog / SystemVerilog 模块或 Markdown 规范，自动提取端口时序和寄存器位域并输出图形插入文档。
- ✏️ **AI 生成 + 人工可视化精修闭环**：AI 输出的 `.json` 文件可直接通过 [WaveBench 在线网页版](https://jessewang-ic.github.io/wavebench-timing-editor/) 或便携版「文件 → 导入 JSON」打开，用鼠标框选放大、拖拽微调沿位置、合并时钟或修改标注。

---

## 一、快速接入（任选其一，均无需手动下载源码）

### 方式 1：`npx` 一行配置免下载源码（推荐 · 外网 / 有 Node.js 18+）

只要本机装有 **Node.js 18+** 和 **Git**，无需克隆仓库、无需填写任何本地文件路径，直接复制下方配置即可使用（`npx` 会自动拉取并运行预编译好的单文件 `wavebench-mcp`）：

#### Antigravity / Cursor（`.cursor/mcp.json`）/ Windsurf / Claude Code（`.mcp.json`）

```json
{
  "mcpServers": {
    "wavebench": {
      "command": "npx",
      "args": ["-y", "github:JesseWang-IC/wavebench-timing-editor"]
    }
  }
}
```

#### Claude Code 命令行一键添加

```bash
claude mcp add wavebench -- npx -y github:JesseWang-IC/wavebench-timing-editor
```

#### OpenAI Codex CLI（`~/.codex/config.toml`）

```toml
[mcp_servers.wavebench]
command = "npx"
args = ["-y", "github:JesseWang-IC/wavebench-timing-editor"]
```

---

### 方式 2：Windows 离线便携版一键生成配置（推荐 · 公司内网 / 免 Node.js / 免 Git / 免管理员权限）

如果电脑在**公司内网、没有安装 Node.js 或 Git、也没有管理员权限**：

1. 前往 [GitHub Releases](https://github.com/JesseWang-IC/wavebench-timing-editor/releases) 下载最新 `WaveBench-v0.8.2-Windows-x64-*.zip`（非 `Offline-MCP` 后缀的标准桌面版）并**完整解压**。
2. 双击解压目录里的 **`生成MCP配置.cmd`**。
3. 脚本会自动复用压缩包内置的 `runtime/node.exe` 和 `mcp/wavebench-mcp.mjs`，在同目录生成 `wavebench-mcp-config.json` 并**自动把配置复制到剪贴板**（同时在窗口中打印 Claude Code 和 Codex 对应配置）。
4. 将剪贴板里的 JSON 直接粘贴进 Antigravity / Cursor / Windsurf / Claude Code 的 MCP 配置文件即可，全程**零安装、完全离线可用**！

> 💡 如移动了便携版解压目录的位置，重新双击一次 `生成MCP配置.cmd` 更新路径即可。

---

<a id="offline-kit"></a>

### 方式 3：Windows x64 离线服务器版（Offline MCP Kit，带文件权限沙箱与自检脚本）

如果需要在内网 Windows 服务器上为本地模型部署带 `Node --permission` 文件读写限制（仅放行 `work/` 目录）与 SAR ADC 演示样图的独立离线包，可直接从 [GitHub Releases](https://github.com/JesseWang-IC/wavebench-timing-editor/releases) 下载文件名以 **`Offline-MCP.zip`** 结尾的附件（或在源码目录运行 `node portable/build.mjs --offline` 自建）：

1. 将生成的 `WaveBench-*-Offline-MCP-*.zip` 复制到服务器并完整解压到当前账号可写的固定目录。
2. 双击 **`01-Setup-MCP.cmd`**（无桌面或禁用本机监听时可运行 `01-Setup-MCP.cmd --mcp-only`），看到 `PASS` 后把 `config/wavebench.json` 或 `config/wavebench.toml` 合并到客户端配置。
3. 双击 **`02-Start-Editor.cmd`** 可在本机浏览器打开 `http://127.0.0.1:43180/` 查看/导入 `work/` 目录中的图纸；关闭服务用 **`03-Stop-Editor.cmd`**。

---

### 方式 4：本地源码开发运行（仅贡献者 / 二次开发需要）

如果你本地已经克隆了源码仓库，可以直接用 `node` 运行打包后的单文件（兼容 Node 18+，无需 `--experimental-strip-types`）：

```json
{
  "mcpServers": {
    "wavebench": {
      "command": "node",
      "args": ["/ABS/PATH/TO/wavebench-timing-editor/dist-mcp/wavebench-mcp.mjs"]
    }
  }
}
```

修改 `mcp/` 或 `src/model/` 后运行 `npm run build:mcp` 即可刷新单文件产物。

---

## 二、提供的 6 个 MCP 工具

接入成功后，AI 会自动发现以下 6 个工具：

| 工具名称 | 核心用途 |
| :--- | :--- |
| `wavebench_create_timing_diagram` | 创建数字时序波形图（`clock` 时钟含 `clockLevels` 门控/间歇覆写、`bit` 单比特 `0/1/X/Z` 含 `bitEdgeStyle` 直沿/斜沿、`data` 数据总线含 `span` 合并与 `X/Z`、`//` 时间省略断层、光标、`t_su`/`t_h`/`t_co` 边沿标注），可输出 `.json` 与独立矢量 `.svg`。 |
| `wavebench_edit_timing_diagram` | 基于已有的 WaveBench 时序 `.json` 做**增量修改**（新增/删除信号、修改全局 `signalNameColor` 或通过 `signalEdits` 修改单条信号名颜色 `nameColor` / BIT 边沿样式 / CLK 合并拆分批量保持高低电平、补充标注或 `//` 断层、更新光标与时间轴参数），并可顺带重渲染 `.svg`。 |
| `wavebench_create_bitfield_diagram` | 创建 **8 / 16 / 32 / 64-bit 寄存器 / 指令位域图**，支持多行 Lanes、MSB/LSB 方向、自动 `[msb:lsb]` 编号、窄格自动竖排、防重叠阶梯折线（`annotationMode: "callout"`，默认）与 Datasheet 下方说明表（`annotationMode: "table"`）、固定二进制 opcode 拆分、Reserved 斜线阴影、读写属性 + 复位值及多行注释。 |
| `wavebench_render_svg` | 将任意既有 WaveBench 时序图（兼容 `v0.4`–`v0.8`）或位域图 `.json` 渲染为浅色（`light`）或暗色（`dark`）独立 `.svg`。 |
| `wavebench_list_templates` | 列出内置 IC 模板，或直接按 `templateId` 实例化导出 `.json` / `.svg`。 |
| `wavebench_validate_json` | 校验 WaveBench JSON 结构合法性，并自动计算返回位域图的 `[msb:lsb]` 精确位段分布，方便 AI 自检不出错。 |

### 内置模板 ID 一览（`wavebench_list_templates`）

| `templateId` | 类型 | 说明 |
| :--- | :--- | :--- |
| `serdes` | 时序图 | SerDes 4:1 Mux 时序（含 `CLK_DIV2`、`TX_EN`、多路总线、`t_su` / `t_co` 标注） |
| `spi` | 时序图 | SPI Mode-0 主从传输时序 |
| `axi` | 时序图 | AXI4-Lite 写事务握手时序 |
| `blank` | 时序图 | 空白时钟+总线起步模板 |
| `rvv` | 位域图 | 32-bit RISC-V Vector 访存指令位域编码 |
| `pll-csr` | 位域图 | 32-bit PLL 控制状态寄存器（CSR）位域 |
| `spi-frame` | 位域图 | 16-bit SPI 命令帧格式 |

---

## 三、工具参数示例

### 示例 1：创建带 `//` 断层、门控时钟与 `t_su` / `t_co` 标注的时序图

```json
{
  "title": "SPI Mode-0 Write Transaction",
  "duration": 24,
  "snap": 0.5,
  "unit": "ns",
  "signals": [
    {
      "name": "SCLK",
      "kind": "clock",
      "period": 4,
      "high": 2,
      "delay": 2,
      "clockArrows": { "r0": "up", "r1": "up" },
      "clockLevels": { "r4": 0 }
    },
    {
      "name": "CS_N",
      "kind": "bit",
      "bitEdgeStyle": "vertical",
      "transitions": [
        { "time": 0, "level": "1" },
        { "time": 1, "level": "0" },
        { "time": 21, "level": "1" }
      ]
    },
    {
      "name": "MOSI",
      "kind": "data",
      "period": 4,
      "delay": 1,
      "cells": [
        { "label": "CMD_0", "color": "blue" },
        { "label": "ADDR[7:0]", "color": "green", "span": 2 },
        { "label": "DATA_0", "color": "yellow" },
        { "kind": "Z", "label": "Hi-Z" }
      ]
    }
  ],
  "gaps": [
    { "time": 13, "label": "N cycles" }
  ],
  "annotations": [
    {
      "kind": "dimension",
      "fromSignal": "CS_N",
      "fromTime": 1,
      "toSignal": "SCLK",
      "toTime": 2,
      "label": "t_su",
      "showDelta": true
    },
    {
      "kind": "causal",
      "fromSignal": "SCLK",
      "fromTime": 2,
      "toSignal": "MOSI",
      "toTime": 5,
      "label": "t_co"
    }
  ],
  "outputJsonPath": "./docs/spi_write.wavebench.json",
  "outputSvgPath": "./docs/spi_write.svg",
  "theme": "light"
}
```

### 示例 2：v0.8.0 增量编辑 BIT 边沿样式与 CLK 门控合并（`wavebench_edit_timing_diagram`）

```json
{
  "inputJsonPath": "./docs/spi_write.wavebench.json",
  "outputJsonPath": "./docs/spi_write_v2.wavebench.json",
  "outputSvgPath": "./docs/spi_write_v2.svg",
  "signalEdits": [
    { "signal": "CS_N", "bitEdgeStyle": "slanted" },
    { "signal": "SCLK", "action": "right", "at": 4.5 },
    { "signal": "SCLK", "action": "low", "at": 16, "until": 24 }
  ]
}
```

> **说明**：
> - `signalEdits` 按顺序执行，时间沿用文档单位。
> - `BIT` 信号支持 `bitEdgeStyle: "vertical"`（默认直沿）或 `"slanted"`（斜沿）。
> - `CLK` 信号支持：`left` / `right`（与左/右同电平段合并）、`split`（还原 `at` 所在合并段）、`high` / `low` / `restore`（批量覆盖或恢复与 `[at, until)` 相交的完整电平段）、`reset`（恢复整行原始周期时钟）。
> - `signals[].cells` 支持简写数组，每个元素可用 `span` 合并多拍，用 `kind: "X" | "Z"` 表示未知态 / 高阻态，颜色可用预设名（`blue` / `green` / `red` / `purple` / `yellow` / `orange` / `white`）或任意 `#rrggbb`。
> - `annotations` 直接通过信号名称（`fromSignal` / `toSignal`）绑定；标签里的 `t_su`、`t_co`、`D0_1` 会自动渲染为矢量下标。

### 示例 3：创建 32-bit 寄存器位域图

```json
{
  "title": "PLL_CTRL_REG (Offset 0x04)",
  "totalBits": 32,
  "lanes": 1,
  "msbLeft": true,
  "showAttrRow": true,
  "annotationMode": "table",
  "fields": [
    { "bits": 1, "name": "LOCK", "attr": "RO", "reset": "0", "color": "green", "note": "1: PLL locked" },
    { "bits": 7, "name": "RSVD", "reserved": true },
    { "bits": 8, "name": "DIV_N", "attr": "RW", "reset": "0x10", "color": "cyan", "note": "Feedback divider" },
    { "bits": 4, "name": "DIV_M", "attr": "RW", "reset": "0x2", "color": "blue", "note": "Pre-divider" },
    { "bits": 4, "name": "0001", "attr": "RO", "color": "white", "note": "Fixed mode ID" },
    { "bits": 7, "name": "RSVD", "reserved": true },
    { "bits": 1, "name": "EN", "attr": "RW", "reset": "0", "color": "rose", "note": "Enable PLL" }
  ],
  "outputJsonPath": "./docs/pll_ctrl.bitfield.json",
  "outputSvgPath": "./docs/pll_ctrl.svg",
  "theme": "light"
}
```

---

## 四、IC 工程师常用提示词（Prompt）模板

配置好 MCP 后，可以直接在对话中这样对 AI 说：

1. **根据需求直接画时序图**：
   > “调用 `wavebench` 画一张 AXI4-Lite 读事务时序图，包含 `ACLK`、`ARVALID`、`ARREADY`、`ARADDR`、`RVALID`、`RREADY`、`RDATA`，周期 10 ns，在握手处标注 `t_co` 因果箭头，保存为 `docs/axi_read.svg` 和 `docs/axi_read.json`。”

2. **画带门控时钟（Gated Clock）的时序图**：
   > “基于 `docs/spi_write.wavebench.json`，调用 `wavebench_edit_timing_diagram` 把 `SCLK` 在 16–24 ns 区间保持低电平，并把 `CS_N` 改为斜沿样式，另存为 `docs/spi_gated.json` 和 `docs/spi_gated.svg`。”

3. **读 RTL 代码自动生成时序 + 寄存器文档配图**：
   > “读取 `rtl/spi_master.sv` 的状态机和 CSR 寄存器定义，用 `wavebench` 生成：1）一张标准读写时序图 `docs/spi_timing.svg`；2）一张 `CTRL_REG` 32 位寄存器位域图 `docs/ctrl_reg.svg`，并把它们以 Markdown 图片语法插入到 `README.md`。”

4. **AI 出草稿 + 网页端精修**：
   > AI 生成 `*.json` 后，打开 [WaveBench 在线版](https://jessewang-ic.github.io/wavebench-timing-editor/) 或本地免安装版，点击左上角 **「文件 → 导入 JSON」**，即可按 `Z` 框选局部放大、双击时钟合并/拆分或导出 3x/4x 高清 PNG 用于 PPT / Datasheet。

---

## 五、本地连通性自检与常见问题

### 快速自检（PowerShell）

使用 `npx` 方式自检：

```powershell
'{"jsonrpc":"2.0","id":1,"method":"tools/list","params":{}}' | npx -y github:JesseWang-IC/wavebench-timing-editor
```

使用便携版自检（将路径替换为你的解压目录）：

```powershell
'{"jsonrpc":"2.0","id":1,"method":"tools/list","params":{}}' | & "D:/tools/WaveBench/runtime/node.exe" "D:/tools/WaveBench/mcp/wavebench-mcp.mjs"
```

如果标准输出返回包含 6 个 `wavebench_*` 工具定义的 JSON，即表示 MCP Server 工作正常。

### 常见问题排查

- **方式 1 首次启动较慢或报 Git 相关错误**：
  `npx -y github:...` 首次执行会从 GitHub 拉取并缓存，需本机已安装 Git 且能访问 GitHub。如果处于内网或未安装 Git/Node.js，请改用 **方式 2（Windows 离线便携版）**。
- **需要强制拉取最新版本**：
  清除 npx 缓存或指定版本标签，例如 `"args": ["-y", "github:JesseWang-IC/wavebench-timing-editor#v0.8.2"]`。
- **生成的 SVG 想继续手工编辑**：
  调用工具时同时传入 `outputJsonPath` 和 `outputSvgPath`。`.svg` 用于文档/PPT 嵌入，`.json` 用于导入 WaveBench 网页端继续可视化编辑。
