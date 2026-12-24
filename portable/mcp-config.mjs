import { spawnSync } from 'node:child_process';
import { writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const rootDir = resolve(__dirname, '..');
const nodeExe = join(rootDir, 'runtime', 'node.exe').replaceAll('\\', '/');
const mcpScript = join(rootDir, 'mcp', 'wavebench-mcp.mjs').replaceAll('\\', '/');
const outJsonPath = join(rootDir, 'wavebench-mcp-config.json');

export function buildPortableMcpConfig(baseDir = rootDir) {
  const nodePath = join(baseDir, 'runtime', 'node.exe').replaceAll('\\', '/');
  const scriptPath = join(baseDir, 'mcp', 'wavebench-mcp.mjs').replaceAll('\\', '/');
  return {
    mcpServers: {
      wavebench: {
        command: nodePath,
        args: [scriptPath],
      },
    },
  };
}

const isMain = process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isMain) {
  const noClipboard = process.argv.includes('--no-clipboard');
  const config = buildPortableMcpConfig(rootDir);
  const jsonText = `${JSON.stringify(config, null, 2)}\n`;
  await writeFile(outJsonPath, jsonText, 'utf8');

  let copied = false;
  if (!noClipboard && process.platform === 'win32') {
    const res = spawnSync('clip.exe', { input: jsonText, encoding: 'utf8', windowsHide: true });
    copied = res.status === 0;
  }

  console.log('============================================================');
  console.log(' WaveBench AI 大模型 MCP 配置生成器（离线便携版免安装）');
  console.log('============================================================\n');
  console.log('已生成本机配置文件：');
  console.log(`  ${outJsonPath}`);
  if (copied) {
    console.log('并且已自动复制下方 JSON 到剪贴板，直接粘贴即可使用！\n');
  } else {
    console.log('');
  }
  console.log('--- 1) Antigravity / Cursor / Windsurf / Claude Code (.mcp.json) ---');
  console.log(jsonText.trimEnd());
  console.log('\n--- 2) Claude Code 命令行一键添加 ---');
  console.log(`claude mcp add wavebench -- "${nodeExe}" "${mcpScript}"`);
  console.log('\n--- 3) OpenAI Codex (~/.codex/config.toml) ---');
  console.log('[mcp_servers.wavebench]');
  console.log(`command = "${nodeExe}"`);
  console.log(`args = ["${mcpScript}"]`);
  console.log('\n提示：');
  console.log('- 如移动了 WaveBench 解压目录，重新双击“生成MCP配置.cmd”更新路径即可。');
  console.log('- 详细用法与 IC 提示词示例请查看同目录下的《AI大模型接入说明.md》。');
}
