# WaveBench AI 大模型接入指南（MCP Server）

WaveBench 从 `v0.7.0` 起内置了**零外部依赖的标准 stdio MCP Server**（`mcp/server.mjs`）。接入后，任何支持 **Model Context Protocol (MCP)** 的 AI 大模型与编程 Agent（**Antigravity、Cursor、Claude Code、Codex、Windsurf** 等）都可以直接调用 WaveBench 的底层渲染与校验引擎：

- 🗣️ **自然语言画图**：口述协议流程（SPI / I2C / AXI4-Lite / SerDes 4:1 Mux / CSR 寄存器），AI 自动生成符合 WaveDrom / Datasheet 视觉标准的矢量 `.svg` 与可继续编辑的 `.json`。
- 💻 **从 RTL / Spec 文档自动出图**：让 AI 读取你的 Verilog / SystemVerilog 模块或 Markdown 规范，自动提取端口时序和寄存器位域并输出图形插入文档。
- ✏️ **AI 生成 + 人工可视化精修闭环**：AI 输出的 `.json` 文件可直接通过 WaveBench 网页端「文件 → 导入 JSON」打开，用鼠标微调沿位置、拖拽光标或增补标注；后续也可以让 AI 增量修改同一份 JSON。

---

## 一、环境准备

1. **获取仓库源码**（仅需源码文件，运行 MCP Server **无需 `npm install`**）：
   ```bash
   git clone https://github.com/JesseWang-IC/wavebench-timing-editor.git
   ```
   或者直接在 GitHub 仓库页面点击 `Code → Download ZIP` 解压到本地固定路径（例如 `D:/tools/wavebench-timing-editor` 或 `~/tools/wavebench-timing-editor`）。

2. **Node.js 22.13 或更高版本**：
   WaveBench MCP Server 直接利用 Node.js 22.13+ 原生 TypeScript 类型剥离（`--experimental-strip-types`），零第三方依赖启动。
   ```bash
   node -v   # 确认 >= v22.13.0
   ```

> **Windows 无管理员权限 / 未安装全局 Node.js 技巧**：
> 如果你的电脑没有全局安装 Node.js，可以从 [GitHub Releases](https://github.com/JesseWang-IC/wavebench-timing-editor/releases) 下载 WaveBench Windows 独立免安装版 ZIP 并解压，然后把下方配置里的 `"command": "node"` 替换为免安装版自带的 Node 路径，例如：
> `"command": "D:/tools/WaveBench-Windows-x64/runtime/node.exe"`

---

## 二、主流 AI 客户端配置

> 以下示例中的 `/ABS/PATH/TO/wavebench-timing-editor/mcp/server.mjs` 请替换为你的本机**绝对路径**。
> Windows 路径建议统一使用**正斜杠 `/`**（如 `D:/tools/wavebench-timing-editor/mcp/server.mjs`），可避免 JSON 转义出错。

### 1. Antigravity

在 Antigravity 的 MCP 配置文件（`mcp_config.json`）中添加 `wavebench`：

```json
{
  "mcpServers": {
    "wavebench": {
      "command": "node",
      "args": [
        "--experimental-strip-types",
        "D:/tools/wavebench-timing-editor/mcp/server.mjs"
      ]
    }
  }
}
```

### 2. Cursor

在项目根目录创建 `.cursor/mcp.json`（或在 Cursor Settings → Tools & MCP 中添加全局配置）：

```json
{
  "mcpServers": {
    "wavebench": {
      "command": "node",
      "args": [
        "--experimental-strip-types",
        "/ABS/PATH/TO/wavebench-timing-editor/mcp/server.mjs"
      ]
    }
  }
}
```

### 3. Claude Code

一行命令即可注册（推荐）：

```bash
claude mcp add wavebench -- node --experimental-strip-types /ABS/PATH/TO/wavebench-timing-editor/mcp/server.mjs
```

或在项目根目录放置 `.mcp.json`：

```json
{
  "mcpServers": {
    "wavebench": {
      "command": "node",
      "args": [
        "--experimental-strip-types",
        "/ABS/PATH/TO/wavebench-timing-editor/mcp/server.mjs"
      ]
    }
  }
}
```

### 4. OpenAI Codex CLI

在 `~/.codex/config.toml` 中加入：

```toml
[mcp_servers.wavebench]
command = "node"
args = ["--experimental-strip-types", "/ABS/PATH/TO/wavebench-timing-editor/mcp/server.mjs"]
```

### 5. Windsurf 及其他 MCP 客户端

在客户端的 `mcp_config.json` 中使用标准 stdio 配置：

```json
{
  "mcpServers": {
    "wavebench": {
      "command": "node",
      "args": [
        "--experimental-strip-types",
        "/ABS/PATH/TO/wavebench-timing-editor/mcp/server.mjs"
      ]
    }
  }
}
```

---

## 三、提供的 6 个 MCP 工具

接入成功后，AI 会自动发现以下 6 个工具：

| 工具名称 | 核心用途 |
| :--- | :--- |
| `wavebench_create_timing_diagram` | 创建数字时序波形图（`clock` 时钟、`bit` 单比特 `0/1/X/Z` 控制信号、`data` 数据总线含 `span` 合并与 `X/Z`、`//` 时间省略断层、光标、`t_su`/`t_h`/`t_co` 边沿标注），可输出 `.json` 与独立矢量 `.svg`。 |
| `wavebench_edit_timing_diagram` | 基于已有的 WaveBench 时序 `.json` 做**增量修改**（新增/删除信号、补充标注或 `//` 断层、更新光标与时间轴参数），并可顺带重渲染 `.svg`。 |
| `wavebench_create_bitfield_diagram` | 创建 **8 / 16 / 32 / 64-bit 寄存器 / 指令位域图**（WaveDrom `reg` 风格），支持多行 Lanes、MSB/LSB 方向、自动 `[msb:lsb]` 编号、固定二进制 opcode 拆分、Reserved 斜线阴影、读写属性 + 复位值及多行注释。 |
| `wavebench_render_svg` | 将任意既有 WaveBench 时序图（兼容 `v0.4`–`v0.7`）或位域图 `.json` 渲染为浅色（`light`）或暗色（`dark`）独立 `.svg`。 |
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

## 四、工具参数示例

### 示例 1：创建带 `//` 断层与 `t_su` / `t_co` 标注的时序图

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
      "clockArrows": { "r0": "up", "r1": "up" }
    },
    {
      "name": "CS_N",
      "kind": "bit",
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

> **提示**：
> - `signals[].cells` 支持简写数组，每个元素可用 `span` 合并多拍，用 `kind: "X" | "Z"` 表示未知态 / 高阻态，颜色可用预设名（`blue` / `green` / `red` / `purple` / `yellow` / `orange` / `white`）或任意 `#rrggbb`。
> - `annotations` 直接通过信号名称（`fromSignal` / `toSignal`）绑定，无需手动拼接内部信号 ID；标签里的 `t_su`、`t_co`、`D0_1` 会自动渲染为矢量下标。

### 示例 2：创建 32-bit 寄存器位域图

```json
{
  "title": "PLL_CTRL_REG (Offset 0x04)",
  "totalBits": 32,
  "lanes": 1,
  "msbLeft": true,
  "showAttrRow": true,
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

## 五、IC 工程师常用提示词（Prompt）模板

配置好 MCP 后，可以直接在对话中这样对 AI 说：

1. **根据需求直接画时序图**：
   > “调用 `wavebench` 画一张 AXI4-Lite 读事务时序图，包含 `ACLK`、`ARVALID`、`ARREADY`、`ARADDR`、`RVALID`、`RREADY`、`RDATA`，周期 10 ns，在握手处标注 `t_co` 因果箭头，保存为 `docs/axi_read.svg` 和 `docs/axi_read.json`。”

2. **读 RTL 代码自动生成时序 + 寄存器文档配图**：
   > “读取 `rtl/spi_master.sv` 的状态机和 CSR 寄存器定义，用 `wavebench` 生成：1）一张标准读写时序图 `docs/spi_timing.svg`；2）一张 `CTRL_REG` 32 位寄存器位域图 `docs/ctrl_reg.svg`，并把它们以 Markdown 图片语法插入到 `README.md`。”

3. **增量修改已有图纸**：
   > “基于 `docs/axi_read.json`，调用 `wavebench_edit_timing_diagram` 在 35 ns 处加一条 `//` 省略断层，并新增一条 `RRESP` 总线信号（有效拍填 `OKAY`），重新导出浅色和暗色两版 SVG。”

4. **AI 出草稿 + 网页端精修**：
   > AI 生成 `*.json` 后，打开 [WaveBench 在线版](https://jessewang-ic.github.io/wavebench-timing-editor/) 或本地免安装版，点击左上角 **「文件 → 导入 JSON」**，即可直接拖拽微调边沿、修改文字下标或导出 3x/4x 高清 PNG 用于 PPT / Datasheet。

---

## 六、本地连通性自检与常见问题

### 快速自检

在仓库根目录运行内置测试套件（包含端到端 stdio MCP 集成测试）：

```bash
npm test
```

或手动执行一次 `tools/list` 冒烟验证（PowerShell）：

```powershell
'{"jsonrpc":"2.0","id":1,"method":"tools/list","params":{}}' | node --experimental-strip-types mcp/server.mjs
```

如果标准输出返回包含 6 个 `wavebench_*` 工具定义的 JSON，即表示 MCP Server 工作正常。

### 常见问题排查

- **客户端报错 `Unknown option --experimental-strip-types` 或语法报错**：
  检查当前 `node -v`，确认版本 `>= 22.13.0`。若系统存在多版本 Node，请在 MCP 配置的 `command` 中直接写死 Node 22+ 可执行文件的绝对路径。
- **Windows 路径报错 `Cannot find module`**：
  在 JSON 配置文件中请将反斜杠 `\` 写为正斜杠 `/`（例如 `D:/tools/wavebench-timing-editor/mcp/server.mjs`）或双反斜杠 `\\`。
- **生成的 SVG 想继续手工编辑**：
  调用工具时同时传入 `outputJsonPath` 和 `outputSvgPath`。`.svg` 用于文档/PPT 嵌入，`.json` 用于导入 WaveBench 网页端继续可视化编辑。
