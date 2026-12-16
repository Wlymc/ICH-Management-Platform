#!/usr/bin/env node
/**
 * 导入项目团队提供的探访机构实景图片。
 * 不伪造许可：公开网络下载图片统一标记“授权待核验”，license 与 authorized_at 保持为空。
 */
import fs from 'node:fs';
import path from 'node:path';
import { PATHS } from '../src/config.js';
import { get, insert, run } from '../src/db.js';
import { nowIso } from '../src/util.js';

const PICTURE_DIR = path.join(PATHS.data, 'picture');
const REL_DIR = 'media/2026-12/showcase';
const DEST_DIR = path.join(PATHS.uploads, ...REL_DIR.split('/'));

if (!fs.existsSync(PICTURE_DIR)) {
  console.error(`图片目录不存在：${PICTURE_DIR}`);
  process.exit(1);
}
fs.mkdirSync(DEST_DIR, { recursive: true });

const files = fs.readdirSync(PICTURE_DIR)
  .filter((name) => /^JD-\d{4}-.+\.(jpe?g|png|webp)$/i.test(name))
  .sort((a, b) => a.localeCompare(b, 'zh-Hans-CN'));
const now = nowIso();
let imported = 0;
let covers = 0;

for (const originalName of files) {
  const match = originalName.match(/^(JD-\d{4})-(.+?)-(封面|内部(\d+))\.(jpe?g|png|webp)$/i);
  if (!match) continue;
  const [, code, , kindLabel, insideNo, extRaw] = match;
  const org = get('SELECT id, name FROM organization WHERE code = ?', [code]);
  if (!org) {
    console.warn(`跳过未建档机构 ${code}`);
    continue;
  }
  const ext = extRaw.toLowerCase() === 'jpeg' ? 'jpg' : extRaw.toLowerCase();
  const isCover = kindLabel === '封面';
  const slug = isCover ? 'cover' : `inside-${insideNo}`;
  const outputName = `${code}-${slug}.${ext}`;
  const filePath = path.join(DEST_DIR, outputName);
  fs.copyFileSync(path.join(PICTURE_DIR, originalName), filePath);
  const relativePath = `${REL_DIR}/${outputName}`;
  const stat = fs.statSync(filePath);
  const title = isCover ? '实景封面' : `馆内实景 ${insideNo}`;
  const note = '由项目团队提供；来源为公开网络下载，使用许可待核验';
  const mime = ext === 'jpg' ? 'image/jpeg' : ext === 'png' ? 'image/png' : 'image/webp';
  const existing = get(
    "SELECT id FROM attachment WHERE owner_type = 'organization' AND owner_id = ? AND file_path = ?",
    [org.id, relativePath],
  );
  const data = {
    owner_type: 'organization',
    owner_id: org.id,
    kind: 'image',
    title,
    note,
    file_name: originalName,
    file_path: relativePath,
    file_size: stat.size,
    mime_type: mime,
    external_url: '',
    source_kind: '公开网络下载，授权待核验',
    source_page: '',
    source_url: '',
    search_page: '',
    photographer: '',
    license: '',
    authorized_at: '',
  };
  if (existing) {
    run(
      `UPDATE attachment SET title = ?, note = ?, file_name = ?, file_size = ?, mime_type = ?,
         source_kind = ?, source_page = '', source_url = '', search_page = '',
         photographer = '', license = '', authorized_at = ''
       WHERE id = ?`,
      [data.title, data.note, data.file_name, data.file_size, data.mime_type, data.source_kind, existing.id],
    );
  } else {
    insert('attachment', { ...data, uploaded_by: 1, created_at: now });
  }
  if (isCover) {
    run('UPDATE organization SET cover_path = ?, updated_at = ? WHERE id = ?', [relativePath, now, org.id]);
    covers += 1;
  }
  imported += 1;
}

// 给这 5 家机构补一条不对外显示的授权提醒。
run(
  `UPDATE organization
   SET review_note = CASE
     WHEN INSTR(COALESCE(review_note, ''), '图片为公开网络下载，授权待核验') > 0 THEN review_note
     ELSE COALESCE(review_note, '') || '；图片为公开网络下载，授权待核验。'
   END
   WHERE code IN ('JD-0013', 'JD-0014', 'JD-0015', 'JD-0016', 'JD-0017')`,
);
console.log(`已导入 ${imported} 张机构图片，其中封面 ${covers} 张；授权字段保持空白待核验。`);
