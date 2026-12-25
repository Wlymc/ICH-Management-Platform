#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';
import { MODELS } from '../src/model-assets.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function parseArgs(argv) {
  const flags = {};
  for (let i = 0; i < argv.length; i += 1) {
    if (!argv[i].startsWith('--')) continue;
    const key = argv[i].slice(2);
    const value = argv[i + 1];
    if (value === undefined || value.startsWith('--')) flags[key] = true;
    else {
      flags[key] = value;
      i += 1;
    }
  }
  return flags;
}

const pct = (value, total) => (total ? `${((value / total) * 100).toFixed(1)}%` : '0.0%');

function csvCell(value) {
  const text = value === null || value === undefined ? '' : String(value);
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

function writeCsv(filePath, headers, rows) {
  const lines = [
    headers.join(','),
    ...rows.map((row) => row.map(csvCell).join(',')),
  ];
  fs.writeFileSync(filePath, `\uFEFF${lines.join('\r\n')}\r\n`, 'utf8');
}

function readProjectCoverage(db) {
  return db.prepare(`
    SELECT
      COUNT(*) AS total,
      SUM(CASE WHEN status='published' THEN 1 ELSE 0 END) AS published,
      SUM(CASE WHEN status='published' AND TRIM(COALESCE(cover_path,''))<>'' THEN 1 ELSE 0 END) AS cover,
      SUM(CASE WHEN status='published' AND TRIM(COALESCE(summary,''))<>'' THEN 1 ELSE 0 END) AS summary,
      SUM(CASE WHEN status='published' AND TRIM(COALESCE(history,''))<>'' THEN 1 ELSE 0 END) AS history,
      SUM(CASE WHEN status='published' AND TRIM(COALESCE(feature,''))<>'' THEN 1 ELSE 0 END) AS feature,
      SUM(CASE WHEN status='published' AND TRIM(COALESCE(lineage,''))<>'' THEN 1 ELSE 0 END) AS lineage,
      SUM(CASE WHEN status='published' AND TRIM(COALESCE(keywords,''))<>'' THEN 1 ELSE 0 END) AS keywords,
      SUM(CASE WHEN status='published' AND TRIM(COALESCE(region_text,''))<>'' THEN 1 ELSE 0 END) AS region_text,
      SUM(CASE WHEN status='published' AND TRIM(COALESCE(protection_unit,''))<>'' THEN 1 ELSE 0 END) AS protection_unit,
      SUM(CASE WHEN status='published' AND TRIM(COALESCE(source_url,''))<>'' THEN 1 ELSE 0 END) AS source_url
    FROM project
  `).get();
}

function buildMarkdown(snapshot) {
  const p = snapshot.projects;
  const rows = [
    ['封面', p.cover],
    ['摘要', p.summary],
    ['历史渊源', p.history],
    ['技艺特征', p.feature],
    ['传承谱系', p.lineage],
    ['关键词', p.keywords],
    ['申报地区原文', p.region_text],
    ['保护单位', p.protection_unit],
    ['项目来源链接', p.source_url],
  ];
  return `# 内容完整度审计报告

生成日期：${snapshot.generatedAt}

本报告由 \`scripts/content-audit.js\` 只读扫描数据库生成，不修改任何档案。

## 项目字段覆盖

项目共 ${p.total} 条，已发布 ${p.published} 条。

| 字段 | 非空数量 | 覆盖率 |
| --- | ---: | ---: |
${rows.map(([label, value]) => `| ${label} | ${value} / ${p.published} | ${pct(value, p.published)} |`).join('\n')}

## 关联与语料

| 指标 | 数量 |
| --- | ---: |
| 至少关联一位传承人的项目 | ${snapshot.withInheritor} / ${p.published} |
| 至少有一件附件的项目 | ${snapshot.withAttachment} / ${p.published} |
| 至少有一张图片附件的项目 | ${snapshot.withImage} / ${p.published} |
| 已发布传承人 | ${snapshot.inheritors.published} |
| 已发布机构 | ${snapshot.organizations.published} |
| 知识条目 | ${snapshot.knowledge.total} |
| 项目传承人关系 | ${snapshot.projectInheritorRelations} |
| FTS 索引条目 | ${snapshot.fts.total} |

## 传承人字段

| 字段 | 非空数量 | 覆盖率 |
| --- | ---: | ---: |
| 从艺经历 | ${snapshot.inheritors.experience} / ${snapshot.inheritors.published} | ${pct(snapshot.inheritors.experience, snapshot.inheritors.published)} |
| 技艺特点 | ${snapshot.inheritors.skill} / ${snapshot.inheritors.published} | ${pct(snapshot.inheritors.skill, snapshot.inheritors.published)} |
| 荣誉 | ${snapshot.inheritors.honors} / ${snapshot.inheritors.published} | ${pct(snapshot.inheritors.honors, snapshot.inheritors.published)} |
| 照片 | ${snapshot.inheritors.photo} / ${snapshot.inheritors.published} | ${pct(snapshot.inheritors.photo, snapshot.inheritors.published)} |
| 来源链接 | ${snapshot.inheritors.source_url} / ${snapshot.inheritors.published} | ${pct(snapshot.inheritors.source_url, snapshot.inheritors.published)} |

## 附件与许可

附件共 ${snapshot.attachments.total} 件。

| 字段 | 非空数量 | 覆盖率 |
| --- | ---: | ---: |
| 来源链接 | ${snapshot.attachments.source_url} / ${snapshot.attachments.total} | ${pct(snapshot.attachments.source_url, snapshot.attachments.total)} |
| 来源类型 | ${snapshot.attachments.source_kind} / ${snapshot.attachments.total} | ${pct(snapshot.attachments.source_kind, snapshot.attachments.total)} |
| 许可 | ${snapshot.attachments.license} / ${snapshot.attachments.total} | ${pct(snapshot.attachments.license, snapshot.attachments.total)} |
| 摄影者 | ${snapshot.attachments.photographer} / ${snapshot.attachments.total} | ${pct(snapshot.attachments.photographer, snapshot.attachments.total)} |
| 授权时间 | ${snapshot.attachments.authorized_at} / ${snapshot.attachments.total} | ${pct(snapshot.attachments.authorized_at, snapshot.attachments.total)} |

## 3D 模型

- 模型数量：${snapshot.models.total}
- 覆盖项目：${snapshot.models.projects}
- 作者、许可、来源完整：${snapshot.models.completeMetadata} / ${snapshot.models.total}
- 许可分布：${Object.entries(snapshot.models.licenses).map(([name, count]) => `${name} ${count}`).join('，')}

## 建议

1. 优先补齐首页精选、演示项目、3D 项目和随机抽查项目的摘要、核心文本与来源链接。
2. 优先处理图片许可、摄影者和授权记录，未确认授权的素材不得用于商业方案。
3. 首页和推荐位只选择内容完整项目，未补齐项目明确标记为“基础名录信息”。
4. 补充知识条目，避免 RAG 只能检索项目和传承人。
`;
}

function main() {
  const flags = parseArgs(process.argv.slice(2));
  const outDir = path.resolve(String(flags.out || path.join(ROOT, 'docs', 'reports')));
  const dbPath = path.join(ROOT, 'data', 'ich.db');
  if (!fs.existsSync(dbPath)) throw new Error(`数据库不存在：${dbPath}`);
  const db = new DatabaseSync(dbPath, { readOnly: true });
  const generatedAt = new Date().toISOString().slice(0, 10);

  try {
    const projects = readProjectCoverage(db);
    const published = Number(projects.published || 0);
    const withInheritor = Number(db.prepare(`
      SELECT COUNT(*) AS n FROM project p
      WHERE p.status='published' AND EXISTS (
        SELECT 1 FROM project_inheritor pi WHERE pi.project_id=p.id
      )
    `).get().n);
    const withAttachment = Number(db.prepare(`
      SELECT COUNT(DISTINCT p.id) AS n
      FROM project p JOIN attachment a ON a.owner_type='project' AND a.owner_id=p.id
      WHERE p.status='published'
    `).get().n);
    const withImage = Number(db.prepare(`
      SELECT COUNT(DISTINCT p.id) AS n
      FROM project p JOIN attachment a ON a.owner_type='project' AND a.owner_id=p.id
      WHERE p.status='published' AND a.kind='image'
    `).get().n);
    const inheritors = db.prepare(`
      SELECT COUNT(*) AS total,
        SUM(CASE WHEN status='published' THEN 1 ELSE 0 END) AS published,
        SUM(CASE WHEN status='published' AND TRIM(COALESCE(experience,''))<>'' THEN 1 ELSE 0 END) AS experience,
        SUM(CASE WHEN status='published' AND TRIM(COALESCE(skill,''))<>'' THEN 1 ELSE 0 END) AS skill,
        SUM(CASE WHEN status='published' AND TRIM(COALESCE(honors,''))<>'' THEN 1 ELSE 0 END) AS honors,
        SUM(CASE WHEN status='published' AND TRIM(COALESCE(photo_path,''))<>'' THEN 1 ELSE 0 END) AS photo,
        SUM(CASE WHEN status='published' AND TRIM(COALESCE(source_url,''))<>'' THEN 1 ELSE 0 END) AS source_url
      FROM inheritor
    `).get();
    const organizations = db.prepare(`
      SELECT COUNT(*) AS total,
        SUM(CASE WHEN status='published' THEN 1 ELSE 0 END) AS published
      FROM organization
    `).get();
    const knowledge = db.prepare('SELECT COUNT(*) AS total FROM knowledge_entry').get();
    const attachments = db.prepare(`
      SELECT COUNT(*) AS total,
        SUM(CASE WHEN TRIM(COALESCE(source_url,''))<>'' THEN 1 ELSE 0 END) AS source_url,
        SUM(CASE WHEN TRIM(COALESCE(source_kind,''))<>'' THEN 1 ELSE 0 END) AS source_kind,
        SUM(CASE WHEN TRIM(COALESCE(license,''))<>'' THEN 1 ELSE 0 END) AS license,
        SUM(CASE WHEN TRIM(COALESCE(photographer,''))<>'' THEN 1 ELSE 0 END) AS photographer,
        SUM(CASE WHEN TRIM(COALESCE(authorized_at,''))<>'' THEN 1 ELSE 0 END) AS authorized_at
      FROM attachment
    `).get();
    const fts = db.prepare('SELECT COUNT(*) AS total FROM search_index').get();
    const projectInheritorRelations = db.prepare(
      'SELECT COUNT(*) AS total FROM project_inheritor',
    ).get();

    const modelProjects = new Set(MODELS.map((model) => Number(model.projectId)).filter(Boolean));
    const modelLicenses = {};
    const completeMetadata = MODELS.filter(
      (model) => model.author && model.license && model.sourceUrl,
    ).length;
    for (const model of MODELS) {
      modelLicenses[model.license || '(empty)'] = (modelLicenses[model.license || '(empty)'] || 0) + 1;
    }
    const snapshot = {
      generatedAt,
      projects,
      withInheritor,
      withAttachment,
      withImage,
      inheritors,
      organizations,
      knowledge,
      attachments,
      fts,
      projectInheritorRelations: Number(projectInheritorRelations.total || 0),
      models: {
        total: MODELS.length,
        projects: modelProjects.size,
        completeMetadata,
        licenses: modelLicenses,
      },
    };

    fs.mkdirSync(outDir, { recursive: true });
    const markdownPath = path.join(outDir, 'content-completeness.md');
    fs.writeFileSync(markdownPath, buildMarkdown(snapshot), 'utf8');

    const csvRows = [
      ['project', 'published', published, projects.total],
      ...['cover', 'summary', 'history', 'feature', 'lineage', 'keywords', 'region_text', 'protection_unit', 'source_url'].map(
        (key) => ['project', key, Number(projects[key] || 0), published],
      ),
      ['inheritor', 'published', Number(inheritors.published || 0), inheritors.total],
      ...['experience', 'skill', 'honors', 'photo', 'source_url'].map((key) => [
        'inheritor',
        key,
        Number(inheritors[key] || 0),
        Number(inheritors.published || 0),
      ]),
      ['attachment', 'source_url', Number(attachments.source_url || 0), attachments.total],
      ['attachment', 'source_kind', Number(attachments.source_kind || 0), attachments.total],
      ['attachment', 'license', Number(attachments.license || 0), attachments.total],
      ['attachment', 'photographer', Number(attachments.photographer || 0), attachments.total],
      ['attachment', 'authorized_at', Number(attachments.authorized_at || 0), attachments.total],
    ].map(([entity, metric, nonempty, total]) => [
      entity,
      metric,
      nonempty,
      total,
      pct(Number(nonempty), Number(total)),
    ]);
    const csvPath = path.join(outDir, 'content-completeness.csv');
    writeCsv(csvPath, ['entity', 'metric', 'nonempty', 'total', 'coverage'], csvRows);

    const gapRows = db.prepare(`
      SELECT id, name,
        CASE WHEN TRIM(COALESCE(summary,''))='' THEN 'summary ' ELSE '' END ||
        CASE WHEN TRIM(COALESCE(history,''))='' THEN 'history ' ELSE '' END ||
        CASE WHEN TRIM(COALESCE(feature,''))='' THEN 'feature ' ELSE '' END ||
        CASE WHEN TRIM(COALESCE(lineage,''))='' THEN 'lineage ' ELSE '' END ||
        CASE WHEN TRIM(COALESCE(source_url,''))='' THEN 'source_url' ELSE '' END AS missing_fields
      FROM project
      WHERE status='published'
        AND (
          TRIM(COALESCE(summary,''))='' OR TRIM(COALESCE(history,''))='' OR
          TRIM(COALESCE(feature,''))='' OR TRIM(COALESCE(lineage,''))='' OR
          TRIM(COALESCE(source_url,''))=''
        )
      ORDER BY featured DESC, id
    `).all();
    const gapsPath = path.join(outDir, 'content-gaps.csv');
    writeCsv(
      gapsPath,
      ['id', 'name', 'missing_fields'],
      gapRows.map((row) => [row.id, row.name, String(row.missing_fields || '').trim()]),
    );

    console.log(`Content audit written: ${markdownPath}`);
    console.log(`CSV: ${csvPath}`);
    console.log(`Gaps: ${gapsPath} (${gapRows.length} projects)`);
  } finally {
    db.close();
  }
}

try {
  main();
} catch (error) {
  console.error(`Content audit failed: ${error.message}`);
  process.exit(1);
}
