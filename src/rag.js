import { all, get } from './db.js';
import { findProvinceInText } from './regions.js';
import { categoryAliases } from './resources.js';
import { searchAll, snippet } from './search.js';
import { applyProjectEnrichment } from './content-enrichment.js';

const QUESTION_STOPWORDS = [
  '请问', '帮我', '我想', '想知道', '告诉我', '介绍一下', '解释一下', '讲解一下',
  '是什么', '什么意思', '有哪些', '有什么', '怎么样', '怎么回事', '为什么', '如何', '怎么',
  '解释', '介绍', '讲解', '说明', '一下', '哪些', '什么', '多少', '是否', '可以', '能不能',
  '它的', '相关', '关于', '以及', '还有', '这个', '那个', '这种', '一个', '一些',
  '用了', '使用', '采用', '需要', '主要', '哪些材料', '什么材料',
  '的申报地区是哪里', '申报地区是哪里', '申报地区', '属于哪个类别', '属于哪类', '哪个类别',
  '哪里', '属于', '哪个',
];

const QUERY_EXPANSION_GROUPS = [
  {
    triggers: ['戏曲', '京剧', '川剧', '昆曲', '越剧', '黄梅戏', '皮影戏', '木偶戏', '傩戏', '目连戏', '采茶戏'],
    terms: ['传统戏剧'],
  },
  {
    triggers: ['刺绣', '苏绣', '湘绣', '蜀绣', '粤绣', '绣花'],
    terms: ['传统美术', '刺绣'],
  },
  {
    triggers: ['陶瓷', '瓷器', '青瓷', '窑'],
    terms: ['传统技艺', '烧制技艺'],
  },
  {
    triggers: ['民歌', '山歌', '长调', '小调', '古歌', '号子'],
    terms: ['传统音乐', '民歌'],
  },
  {
    triggers: ['舞蹈', '舞龙', '舞狮', '秧歌', '花鼓灯'],
    terms: ['传统舞蹈'],
  },
  {
    triggers: ['故事', '传说', '神话', '史诗', '谚语', '谜语'],
    terms: ['民间文学'],
  },
  {
    triggers: ['中医', '中药', '医药', '炮制'],
    terms: ['传统医药'],
  },
  {
    triggers: ['节日', '节庆', '习俗', '祭祖', '礼仪'],
    terms: ['民俗'],
  },
  {
    triggers: ['手工', '手艺', '工艺', '制作', '印染', '造纸'],
    terms: ['传统技艺'],
  },
  {
    triggers: ['乐器', '器乐', '唢呐', '古琴', '丝竹', '吹打'],
    terms: ['传统音乐'],
  },
];

let categoryCache = null;

function categories() {
  if (!categoryCache) {
    categoryCache = all('SELECT id, name FROM heritage_category ORDER BY sort_order, id');
  }
  return categoryCache;
}

function unique(values) {
  const seen = new Set();
  const out = [];
  for (const value of values) {
    const item = String(value || '').trim();
    if (!item || seen.has(item)) continue;
    seen.add(item);
    out.push(item);
  }
  return out;
}

function compact(value) {
  return String(value || '')
    .toLowerCase()
    .replace(/[，。！？、；：""''（）【】《》,.!?;:()\[\]<>/\\_\s-]+/g, '');
}

/**
 * 从自然语言问题里抽取检索关键词。
 * 该实现保留原项目行为，并作为基线策略的一部分。
 */
export function extractKeywords(input, { max = 40 } = {}) {
  const question = String(input || '').trim();
  if (!question) return [];
  let cleaned = question.replace(/[，。！？、；：""''（）【】《》,.!?;:()\[\]<>「」『』]/g, ' ');
  for (const word of QUESTION_STOPWORDS) cleaned = cleaned.split(word).join(' ');
  const tokens = cleaned
    .split(/\s+/)
    .map((item) => item.trim())
    .filter(Boolean);

  const candidates = [];
  const push = (value) => {
    const item = value.trim();
    if (item.length >= 2 && !candidates.includes(item)) candidates.push(item);
  };
  if (tokens.length) push(tokens.join(''));
  for (const token of tokens) {
    push(token);
    for (let size = Math.min(6, token.length); size >= 2; size -= 1) {
      for (let start = 0; start + size <= token.length; start += 1) {
        push(token.slice(start, start + size));
      }
    }
  }
  push(question);
  candidates.sort((a, b) => b.length - a.length);
  return candidates.slice(0, max);
}

function coreTokens(query) {
  let cleaned = String(query || '').trim();
  for (const word of QUESTION_STOPWORDS) cleaned = cleaned.split(word).join(' ');
  return cleaned
    .replace(/[，。！？、；：""''（）【】《》,.!?;:()\[\]<>「」『』]+/g, ' ')
    .split(/\s+/)
    .map((item) => item.trim())
    .filter((item) => item.length >= 2);
}

function expansionTerms(query) {
  const terms = [];
  for (const group of QUERY_EXPANSION_GROUPS) {
    if (group.triggers.some((trigger) => query.includes(trigger))) {
      terms.push(...group.terms);
    }
  }
  for (const category of categories()) {
    if (categoryAliases(category.name).some((alias) => query.includes(alias))) {
      terms.push(category.name);
    }
  }
  const province = findProvinceInText(query);
  if (province) {
    terms.push(province);
    terms.push(province.replace(/(壮族自治区|回族自治区|维吾尔自治区|自治区|特别行政区|省|市)$/g, ''));
  }
  return unique(terms);
}

function searchTerms(query) {
  const tokens = coreTokens(query);
  const derived = [];
  for (const token of tokens) {
    derived.push(token);
    if (token.length > 2 && /[\u4e00-\u9fff]/.test(token)) {
      for (let size = Math.min(4, token.length - 1); size >= 2; size -= 1) {
        for (let start = 0; start + size <= token.length; start += 1) {
          derived.push(token.slice(start, start + size));
        }
      }
    }
  }
  return unique([query, ...tokens, ...expansionTerms(query), ...derived]).slice(0, 14);
}

function structuredFilters(query) {
  const categoryIds = categories()
    .filter((category) => categoryAliases(category.name).some((alias) => query.includes(alias)))
    .map((category) => Number(category.id));
  const provinceName = findProvinceInText(query);
  let province = null;
  if (provinceName) {
    province = get('SELECT id, name FROM region WHERE name = ? LIMIT 1', [provinceName]);
  }
  return {
    categoryIds,
    province,
    provinceName,
  };
}

function recursiveRegionIds(regionId) {
  if (!regionId) return [];
  return all(
    `WITH RECURSIVE region_tree(id) AS (
       SELECT id FROM region WHERE id = ?
       UNION ALL
       SELECT r.id FROM region r
       JOIN region_tree parent ON r.parent_id = parent.id
     )
     SELECT id FROM region_tree`,
    [regionId],
  ).map((row) => Number(row.id));
}

function structuredProjectCandidates(filters, limit) {
  const where = ["t.status = 'published'"];
  const params = [];
  if (filters.categoryIds.length) {
    where.push(`t.category_id IN (${filters.categoryIds.map(() => '?').join(', ')})`);
    params.push(...filters.categoryIds);
  }
  const regionIds = recursiveRegionIds(filters.province?.id);
  if (regionIds.length) {
    where.push(`t.region_id IN (${regionIds.map(() => '?').join(', ')})`);
    params.push(...regionIds);
  }
  if (where.length === 1) return [];
  return all(
    `SELECT t.id, t.name, t.summary, t.history, t.feature, t.lineage
     FROM project t
     WHERE ${where.join(' AND ')}
     ORDER BY CASE WHEN t.content_source IN ('官方名录', '人工定稿') THEN 0 ELSE 1 END,
              t.featured DESC, t.id
     LIMIT ?`,
    [...params, limit],
  ).map((row) => ({
    type: 'project',
    id: Number(row.id),
    title: row.name,
    snippet: snippet(row.summary || row.history || row.feature || row.lineage, ''),
    score: 0,
    matchedBy: 'structured',
  }));
}

function collectCandidates(query, { limit, types, maxTerms = 14 }) {
  const wanted = new Set(types);
  const poolLimit = Math.max(limit * 4, 32);
  const filters = structuredFilters(query);
  const candidates = new Map();
  const add = (item, term = '') => {
    if (!item || !wanted.has(item.type)) return;
    const key = `${item.type}#${item.id}`;
    let entry = candidates.get(key);
    if (!entry) {
      entry = {
        ...item,
        queryHits: new Set(),
        firstSeen: candidates.size,
        originalMatchedBy: item.matchedBy || 'unknown',
      };
      candidates.set(key, entry);
    } else if (!entry.snippet && item.snippet) {
      entry.snippet = item.snippet;
    }
    if (term) entry.queryHits.add(term);
    if (item.matchedBy === 'structured') entry.structured = true;
    if (item.matchedBy === 'fts' && Number.isFinite(Number(item.score))) {
      entry.bm25 = Math.min(Number(entry.bm25 || 0), Number(item.score));
    }
  };

  const terms = searchTerms(query).slice(0, maxTerms);
  if (wanted.has('project') && (filters.categoryIds.length || filters.province)) {
    for (const item of structuredProjectCandidates(filters, poolLimit)) add(item, 'structured');
  }
  for (const term of terms) {
    for (const item of searchAll(term, { limit: poolLimit, types })) {
      add(item, term);
    }
  }
  return [...candidates.values()];
}

function loadProjectDetails(ids) {
  if (!ids.length) return new Map();
  const rows = all(
    `SELECT p.id, p.name, p.code, p.keywords, p.summary, p.history, p.feature, p.lineage,
            p.region_text, p.protection_unit, p.source_url, p.content_source,
            c.name AS category_name
     FROM project p
     LEFT JOIN heritage_category c ON c.id = p.category_id
     WHERE p.id IN (${ids.map(() => '?').join(', ')})`,
    ids,
  );
  return new Map(
    rows.map((row) => {
      const enriched = applyProjectEnrichment(row);
      return [Number(enriched.id), enriched];
    }),
  );
}

function loadInheritorDetails(ids) {
  if (!ids.length) return new Map();
  const rows = all(
    `SELECT i.id, i.name, i.skill, i.experience, i.honors, i.data_note
     FROM inheritor i
     WHERE i.id IN (${ids.map(() => '?').join(', ')})`,
    ids,
  );
  return new Map(rows.map((row) => [Number(row.id), row]));
}

function loadKnowledgeDetails(ids) {
  if (!ids.length) return new Map();
  const rows = all(
    `SELECT k.id, k.title, k.content, k.summary, k.tags
     FROM knowledge_entry k
     WHERE k.id IN (${ids.map(() => '?').join(', ')})`,
    ids,
  );
  return new Map(rows.map((row) => [Number(row.id), row]));
}

function fieldHit(text, terms) {
  if (!text) return 0;
  const value = String(text).toLowerCase();
  let hits = 0;
  for (const term of terms) {
    if (term.length >= 2 && value.includes(term)) hits += 1;
  }
  return hits;
}

function rerankCandidates(candidates, query, filters, limit) {
  const projectDetails = loadProjectDetails(
    candidates.filter((item) => item.type === 'project').map((item) => item.id),
  );
  const inheritorDetails = loadInheritorDetails(
    candidates.filter((item) => item.type === 'inheritor').map((item) => item.id),
  );
  const knowledgeDetails = loadKnowledgeDetails(
    candidates.filter((item) => item.type === 'knowledge').map((item) => item.id),
  );
  const specificTerms = unique([
    ...coreTokens(query),
    ...extractKeywords(query, { max: 18 }).filter((term) => term.length <= 8),
  ])
    .map((term) => term.toLowerCase())
    .filter((term) => term.length >= 2);
  const broadTerms = expansionTerms(query)
    .map((term) => term.toLowerCase())
    .filter((term) => term.length >= 2);
  const rawCompact = compact(query);

  const scored = candidates.map((hit) => {
    let score = 0;
    const title = String(hit.title || '');
    const titleCompact = compact(title);
    if (titleCompact && titleCompact === rawCompact) score += 30;
    else if (titleCompact.length >= 2 && rawCompact.includes(titleCompact)) score += 26;
    else if (rawCompact.length >= 2 && titleCompact.includes(rawCompact)) score += 16;

    if (hit.structured) score += 8;
    if (hit.originalMatchedBy === 'fts') score += Math.min(4, Math.abs(Number(hit.bm25 || 0)) * 0.25);
    if (hit.originalMatchedBy === 'like') score += 0.5;
    score += Math.min(2.5, (hit.queryHits?.size || 0) * 0.35);

    if (hit.type === 'project') {
      const row = projectDetails.get(Number(hit.id));
      if (row) {
        if (row.code && rawCompact.includes(compact(row.code))) score += 12;
        score += Math.min(8, fieldHit(row.name, specificTerms) * 2.6);
        score += Math.min(4, fieldHit(row.keywords, specificTerms) * 1.4);
        score += Math.min(2.5, fieldHit(row.summary, specificTerms) * 0.75);
        score += Math.min(1.8, fieldHit([row.history, row.feature, row.lineage].join(' '), specificTerms) * 0.4);
        score += Math.min(1.2, fieldHit(row.category_name, broadTerms) * 0.35);
        score += Math.min(1.0, fieldHit(row.region_text, [...specificTerms, ...broadTerms]) * 0.5);
        if (['官方名录', '人工定稿', 'official'].includes(row.content_source)) score += 0.4;
      }
    } else if (hit.type === 'inheritor') {
      const row = inheritorDetails.get(Number(hit.id));
      if (row) {
        score += Math.min(6, fieldHit(row.name, specificTerms) * 2.4);
        score += Math.min(2.2, fieldHit(row.skill, specificTerms) * 0.8);
        score += Math.min(1.5, fieldHit(row.experience, specificTerms) * 0.45);
        score += Math.min(0.8, fieldHit(row.honors, specificTerms) * 0.2);
      }
      if (/传承人|传人|艺人|师傅/.test(query)) score += 3;
    } else {
      const row = knowledgeDetails.get(Number(hit.id));
      if (row) {
        score += Math.min(5, fieldHit(row.title, specificTerms) * 2.2);
        score += Math.min(2.5, fieldHit(row.summary, specificTerms) * 0.7);
        score += Math.min(1.5, fieldHit([row.content, row.tags].join(' '), specificTerms) * 0.3);
      }
    }

    return {
      ...hit,
      score: Math.round(score * 100) / 100,
      matchedBy: 'rag',
      confidence: score >= 13 ? 'high' : score >= 5 ? 'medium' : 'low',
    };
  });

  scored.sort((a, b) => b.score - a.score || a.firstSeen - b.firstSeen);
  return scored.filter((item) => item.score >= 3.5).slice(0, limit);
}

function baselineSearch(query, { limit, types }) {
  const results = [];
  const seen = new Set();
  const merge = (hits) => {
    for (const hit of hits) {
      const key = `${hit.type}#${hit.id}`;
      if (seen.has(key)) continue;
      seen.add(key);
      results.push(hit);
      if (results.length >= limit) break;
    }
  };
  merge(searchAll(query, { limit, types }));
  for (const keyword of extractKeywords(query)) {
    if (results.length >= limit) break;
    merge(searchAll(keyword, { limit: limit - results.length, types }));
  }
  return results.slice(0, limit);
}

/**
 * 可切换的 RAG 检索入口。
 * strategy:
 *   baseline - 当前 FTS5/LIKE + 关键词补全，不重排
 *   expand   - 加入别名、地区与结构化候选扩展，不重排
 *   rerank   - 在扩展候选池上做统一特征重排（生产默认）
 */
export function ragSearch(
  query,
  { limit = 8, types = ['project', 'inheritor', 'knowledge'], strategy = 'rerank' } = {},
) {
  const keyword = String(query || '').trim();
  if (!keyword) return [];
  if (strategy === 'baseline') return baselineSearch(keyword, { limit, types });

  const filters = structuredFilters(keyword);
  const candidates = collectCandidates(keyword, { limit, types });
  if (strategy === 'expand') {
    return candidates.slice(0, limit).map((item) => ({
      ...item,
      matchedBy: 'expanded',
      confidence: 'unknown',
    }));
  }
  return rerankCandidates(candidates, keyword, filters, limit);
}

export function compareRag(query, options = {}) {
  return {
    baseline: ragSearch(query, { ...options, strategy: 'baseline' }),
    expand: ragSearch(query, { ...options, strategy: 'expand' }),
    rerank: ragSearch(query, { ...options, strategy: 'rerank' }),
  };
}
