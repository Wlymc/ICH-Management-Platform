import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const FLAGS = new Set(process.argv.slice(2));
const CHECK_ONLY = FLAGS.has('--check-only');
const NO_BROWSER = FLAGS.has('--no-browser') || process.env.ICH_NO_BROWSER === '1';
const N8N_CONTAINER = 'n8n';
const N8N_VOLUME = 'n8n_data';
const N8N_IMAGE = 'docker.n8n.io/n8nio/n8n:latest';
const N8N_HEALTH_URL = 'http://127.0.0.1:5678/healthz';
const SITE_PORT = readSitePort();
const SITE_URL = `http://localhost:${SITE_PORT}/`;
const SITE_HOME_URL = `http://127.0.0.1:${SITE_PORT}/api/public/home`;

let serverChild = null;
let n8nReady = false;

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function readSitePort() {
  let value = process.env.PORT;
  if (!value) {
    try {
      const envPath = path.join(ROOT, '.env');
      if (fs.existsSync(envPath)) {
        for (const line of fs.readFileSync(envPath, 'utf8').split(/\r?\n/)) {
          const match = line.match(/^\s*PORT\s*=\s*(.*?)\s*$/);
          if (match) {
            value = match[1].replace(/^(['"])(.*)\1$/, '$2');
            break;
          }
        }
      }
    } catch {
      // Fall back to the standard local port.
    }
  }
  const parsed = Number(value || 3000);
  return Number.isInteger(parsed) && parsed > 0 && parsed < 65536 ? parsed : 3000;
}

async function fetchOk(url, timeoutMs = 1800) {
  try {
    const response = await fetch(url, { signal: AbortSignal.timeout(timeoutMs) });
    return response.ok;
  } catch {
    return false;
  }
}

async function waitForHttp(url, timeoutMs, label, intervalMs = 500) {
  const startedAt = Date.now();
  const deadline = startedAt + timeoutMs;
  let lastNotice = 0;
  while (Date.now() < deadline) {
    if (await fetchOk(url)) return true;
    const elapsed = Date.now() - startedAt;
    if (elapsed - lastNotice >= 10_000) {
      console.log(`  仍在等待 ${label}...`);
      lastNotice = elapsed;
    }
    await sleep(intervalMs);
  }
  return false;
}

function runCommand(command, args, options = {}) {
  return spawnSync(command, args, {
    cwd: ROOT,
    encoding: 'utf8',
    windowsHide: true,
    ...options,
  });
}

function commandAvailable(command) {
  const result = runCommand(command, ['--version'], { stdio: 'ignore' });
  return result.status === 0;
}

function printDockerHelp() {
  console.error('');
  console.error('  [错误] Docker 未安装或 Docker Desktop 尚未启动。');
  console.error('  请先启动 Docker Desktop，等它显示 Engine Running 后再次双击本脚本。');
  if (process.platform !== 'win32') {
    console.error('  Linux/macOS 请确认 docker 命令已加入 PATH，且 Docker 服务正在运行。');
  }
}

function inspectN8nContainer() {
  const result = runCommand('docker', [
    'inspect',
    '--format',
    '{{.Config.Image}}|{{.State.Status}}|{{range .Mounts}}{{.Name}}:{{.Destination}},{{end}}',
    N8N_CONTAINER,
  ]);
  if (result.status !== 0) return null;
  const [image = '', status = '', mounts = ''] = result.stdout.trim().split('|');
  return { image, status, mounts };
}

function createN8nContainer() {
  console.log('  未找到现有 n8n 容器，正在使用 n8n_data 数据卷创建本地容器...');
  const result = runCommand(
    'docker',
    [
      'run',
      '-d',
      '--name',
      N8N_CONTAINER,
      '--restart',
      'unless-stopped',
      '-p',
      '127.0.0.1:5678:5678',
      '-e',
      'TZ=Asia/Shanghai',
      '-e',
      'GENERIC_TIMEZONE=Asia/Shanghai',
      '-v',
      `${N8N_VOLUME}:/home/node/.n8n`,
      N8N_IMAGE,
    ],
    { stdio: 'inherit' },
  );
  if (result.status !== 0) {
    throw new Error('创建 n8n 容器失败，请检查 Docker Desktop 或 5678 端口占用。');
  }
}

async function ensureN8n() {
  if (await fetchOk(N8N_HEALTH_URL)) {
    console.log('  n8n 已运行且健康检查通过。');
    return true;
  }

  if (!commandAvailable('docker')) {
    printDockerHelp();
    return false;
  }

  const dockerInfo = runCommand('docker', ['info'], { stdio: 'ignore' });
  if (dockerInfo.status !== 0) {
    printDockerHelp();
    return false;
  }

  const container = inspectN8nContainer();
  if (container) {
    if (!container.image.toLowerCase().includes('n8n')) {
      console.error(`  [错误] 发现同名容器 ${N8N_CONTAINER}，但它不是 n8n 镜像（${container.image}）。`);
      return false;
    }
    if (container.status !== 'running') {
      console.log('  正在启动现有 n8n 容器...');
      const started = runCommand('docker', ['start', N8N_CONTAINER], { stdio: 'inherit' });
      if (started.status !== 0) {
        console.error('  [错误] 启动现有 n8n 容器失败。');
        return false;
      }
    }
  } else {
    createN8nContainer();
  }

  console.log('  等待 n8n 健康检查...');
  const healthy = await waitForHttp(N8N_HEALTH_URL, 60_000, 'n8n');
  if (!healthy) {
    console.error('  [警告] n8n 60 秒内未通过健康检查，网站仍会启动；小遗可能暂时降级为站内检索。');
    return false;
  }
  console.log('  n8n 健康检查通过，等待工作流 Webhook 完成注册...');
  await sleep(6_000);
  console.log('  n8n Agent 已就绪。');
  return true;
}

function isPortOpen(port) {
  return new Promise((resolve) => {
    const socket = net.connect({ host: '127.0.0.1', port });
    const done = (value) => {
      socket.removeAllListeners();
      socket.destroy();
      resolve(value);
    };
    socket.setTimeout(800, () => done(false));
    socket.once('connect', () => done(true));
    socket.once('error', () => done(false));
  });
}

function openBrowser(url) {
  if (NO_BROWSER) {
    console.log(`  已跳过自动打开浏览器：${url}`);
    return;
  }

  let command;
  let args;
  if (process.platform === 'win32') {
    command = 'cmd.exe';
    args = ['/c', 'start', '', url];
  } else if (process.platform === 'darwin') {
    command = 'open';
    args = [url];
  } else {
    command = 'xdg-open';
    args = [url];
  }

  try {
    const opener = spawn(command, args, {
      detached: true,
      stdio: 'ignore',
      windowsHide: true,
    });
    opener.on('error', () => {
      console.log(`  无法自动打开浏览器，请手动访问：${url}`);
    });
    opener.unref();
  } catch {
    console.log(`  无法自动打开浏览器，请手动访问：${url}`);
  }
}

function stopServer(signal = 'SIGTERM') {
  if (serverChild && !serverChild.killed) {
    serverChild.kill(signal);
  }
}

function printReady() {
  console.log('');
  console.log('  ┌────────────────────────────────────────────┐');
  console.log('  │  遗脉·非遗数字展馆 已准备就绪              │');
  console.log('  └────────────────────────────────────────────┘');
  console.log(`  网站首页：  ${SITE_URL}`);
  console.log(`  管理端：    ${SITE_URL}admin`);
  if (n8nReady) {
    console.log('  小遗已启用：站内工具 + n8n Agent + DeepSeek');
  } else {
    console.log('  小遗提示：n8n 尚未就绪，网站可用，但问答可能降级为站内检索。');
  }
  console.log('');
  console.log('  演示期间请保持此窗口开启。');
  console.log('  按 Ctrl+C 或直接关闭窗口可停止网站服务。');
  console.log('');
}

async function startWebsite() {
  if (await fetchOk(SITE_HOME_URL)) {
    console.log(`  网站已经在运行：${SITE_URL}`);
    printReady();
    openBrowser(SITE_URL);
    return 0;
  }

  if (await isPortOpen(SITE_PORT)) {
    console.error(`  [错误] 端口 ${SITE_PORT} 已被其他程序占用，但当前不是本项目网站。`);
    console.error(`  请关闭占用 ${SITE_PORT} 端口的程序，或修改 .env 中的 PORT。`);
    return 1;
  }

  console.log('  正在启动网站服务...');
  serverChild = spawn(
    process.execPath,
    ['--disable-warning=ExperimentalWarning', 'server.js'],
    {
      cwd: ROOT,
      env: process.env,
      stdio: 'inherit',
    },
  );

  const healthPromise = waitForHttp(SITE_HOME_URL, 30_000, '网站健康检查');
  const exitPromise = new Promise((resolve) => {
    serverChild.once('exit', (code, signal) => resolve({ exited: true, code, signal }));
    serverChild.once('error', (error) => resolve({ exited: true, code: 1, error }));
  });

  const firstResult = await Promise.race([
    healthPromise.then((healthy) => ({ exited: false, healthy })),
    exitPromise,
  ]);

  if (firstResult.exited) {
    const detail = firstResult.error?.message ? `：${firstResult.error.message}` : '';
    console.error(`  [错误] 网站服务提前退出（code=${firstResult.code ?? 'null'}）${detail}`);
    return firstResult.code || 1;
  }

  if (!firstResult.healthy) {
    console.error('  [错误] 网站 30 秒内未通过健康检查。');
    stopServer();
    return 1;
  }

  printReady();
  openBrowser(SITE_URL);

  const exit = await exitPromise;
  return exit.code ?? 0;
}

async function main() {
  console.log('');
  console.log('  正在准备“遗脉·非遗数字展馆”本地演示环境...');
  console.log(`  项目目录：${ROOT}`);
  console.log('');

  n8nReady = await ensureN8n();

  if (CHECK_ONLY) {
    const siteReady = await fetchOk(SITE_HOME_URL);
    console.log('');
    console.log(`  检查结果：n8n=${n8nReady ? '正常' : '异常'}，网站=${siteReady ? '已运行' : '未启动'}`);
    return n8nReady ? 0 : 1;
  }

  return startWebsite();
}

process.on('SIGINT', () => stopServer('SIGINT'));
process.on('SIGTERM', () => stopServer('SIGTERM'));
process.on('SIGHUP', () => stopServer('SIGHUP'));
process.on('exit', () => {
  if (serverChild && !serverChild.killed) serverChild.kill();
});

main()
  .then((code) => {
    process.exitCode = code;
  })
  .catch((error) => {
    console.error('');
    console.error(`  [错误] ${error?.message || error}`);
    process.exitCode = 1;
  });
