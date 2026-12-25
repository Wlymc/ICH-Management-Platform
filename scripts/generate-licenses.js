#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const WEB = path.join(ROOT, 'web');
const LICENSES_DIR = path.join(ROOT, 'LICENSES');
const NOTICE_PATH = path.join(ROOT, 'THIRD_PARTY_NOTICES.md');
const LICENSE_FILES = ['LICENSE', 'LICENSE.md', 'LICENSE.txt', 'LICENCE', 'LICENCE.md', 'COPYING', 'COPYING.md'];

function safeName(name) {
  return name.replace(/^@/, 'at-').replace(/[\\/]+/g, '-');
}

function repositoryOf(meta) {
  if (typeof meta.repository === 'string') return meta.repository;
  return meta.repository?.url || meta.homepage || '';
}

function licenseFilesFor(dir) {
  return LICENSE_FILES.map((name) => path.join(dir, name)).filter((file) => {
    try {
      return fs.statSync(file).isFile();
    } catch {
      return false;
    }
  });
}

function writeStaticLicenses() {
  fs.writeFileSync(
    path.join(LICENSES_DIR, 'model-viewer-bsd-3-clause.txt'),
    `BSD 3-Clause License

Copyright 2017 Google LLC

Redistribution and use in source and binary forms, with or without
modification, are permitted provided that the following conditions are met:

1. Redistributions of source code must retain the above copyright notice, this
   list of conditions and the following disclaimer.

2. Redistributions in binary form must reproduce the above copyright notice,
   this list of conditions and the following disclaimer in the documentation
   and/or other materials provided with the distribution.

3. Neither the name of the copyright holder nor the names of its
   contributors may be used to endorse or promote products derived from
   this software without specific prior written permission.

THIS SOFTWARE IS PROVIDED BY THE COPYRIGHT HOLDERS AND CONTRIBUTORS "AS IS"
AND ANY EXPRESS OR IMPLIED WARRANTIES, INCLUDING, BUT NOT LIMITED TO, THE
IMPLIED WARRANTIES OF MERCHANTABILITY AND FITNESS FOR A PARTICULAR PURPOSE ARE
DISCLAIMED. IN NO EVENT SHALL THE COPYRIGHT HOLDER OR CONTRIBUTORS BE LIABLE
FOR ANY DIRECT, INDIRECT, INCIDENTAL, SPECIAL, EXEMPLARY, OR CONSEQUENTIAL
DAMAGES (INCLUDING, BUT NOT LIMITED TO, PROCUREMENT OF SUBSTITUTE GOODS OR
SERVICES; LOSS OF USE, DATA, OR PROFITS; OR BUSINESS INTERRUPTION) HOWEVER
CAUSED AND ON ANY THEORY OF LIABILITY, WHETHER IN CONTRACT, STRICT LIABILITY,
OR TORT (INCLUDING NEGLIGENCE OR OTHERWISE) ARISING IN ANY WAY OUT OF THE USE
OF THIS SOFTWARE, EVEN IF ADVISED OF THE POSSIBILITY OF SUCH DAMAGE.
`,
    'utf8',
  );
  fs.writeFileSync(
    path.join(LICENSES_DIR, 'three-js-mit.txt'),
    `MIT License

Copyright 2010-2023 Three.js Authors

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
`,
    'utf8',
  );
}

function main() {
  const pkg = JSON.parse(fs.readFileSync(path.join(WEB, 'package.json'), 'utf8'));
  const packages = new Map();
  for (const name of Object.keys(pkg.dependencies || {})) packages.set(name, '运行时');
  for (const name of Object.keys(pkg.devDependencies || {})) {
    if (!packages.has(name)) packages.set(name, '开发与构建');
  }

  fs.mkdirSync(LICENSES_DIR, { recursive: true });
  const rows = [];
  for (const [name, scope] of packages) {
    const packageDir = path.join(WEB, 'node_modules', ...name.split('/'));
    const metaPath = path.join(packageDir, 'package.json');
    if (!fs.existsSync(metaPath)) {
      rows.push({ name, scope, version: '', license: '', repository: '', copied: false });
      continue;
    }
    const meta = JSON.parse(fs.readFileSync(metaPath, 'utf8'));
    const license =
      typeof meta.license === 'string'
        ? meta.license
        : meta.license?.type || meta.licenses?.map((item) => item.type).join(' OR ') || '';
    const files = licenseFilesFor(packageDir);
    let copied = false;
    if (files.length) {
      const target = path.join(LICENSES_DIR, `${safeName(name)}.txt`);
      fs.copyFileSync(files[0], target);
      copied = true;
    }
    rows.push({
      name,
      scope,
      version: meta.version || '',
      license,
      repository: repositoryOf(meta),
      copied,
    });
  }
  writeStaticLicenses();

  const markdown = `# 第三方软件与素材声明

生成日期：${new Date().toISOString().slice(0, 10)}

本文件列出项目直接使用的第三方软件包和静态 vendor 组件。完整依赖树与版本锁定记录见 \`web/package-lock.json\`。许可证原文位于 \`LICENSES/\`。

## 前端直接依赖

| 组件 | 版本 | 用途 | 许可证 | 上游地址 | 许可文件 |
| --- | --- | --- | --- | --- | --- |
${rows
  .map(
    (item) =>
      `| ${item.name} | ${item.version} | ${item.scope} | ${item.license} | ${String(item.repository || '').replace(/\|/g, '\\|')} | ${item.copied ? '已收录' : '未找到独立文件'} |`,
  )
  .join('\n')}

## 静态 vendor 组件

| 组件 | 许可证 | 版权声明 | 说明 |
| --- | --- | --- | --- |
| model-viewer vendor bundle | BSD-3-Clause | Copyright 2017-2023 Google LLC | 文件内包含 Google model-viewer 许可声明 |
| Three.js | MIT | Copyright 2010-2023 Three.js Authors | 文件内包含 Three.js MIT 许可声明 |

静态 vendor 许可证原文：

- \`LICENSES/model-viewer-bsd-3-clause.txt\`
- \`LICENSES/three-js-mit.txt\`

## 3D 模型与图片素材

3D 模型和图片素材不适用软件许可证。模型作者、许可证和来源页应在三维器物页面及素材台账中逐项保留；图片附件的摄影者、来源、许可和授权时间需要补齐后才能用于商业方案。
`;
  fs.writeFileSync(NOTICE_PATH, markdown, 'utf8');
  console.log(`Notices: ${NOTICE_PATH}`);
  console.log(`License files: ${fs.readdirSync(LICENSES_DIR).length}`);
  console.log(`Direct packages: ${rows.length}`);
  console.log(`Missing license files: ${rows.filter((item) => !item.copied).map((item) => item.name).join(', ') || 'none'}`);
}

try {
  main();
} catch (error) {
  console.error(`License generation failed: ${error.message}`);
  process.exit(1);
}
