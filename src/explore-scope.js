export const EXPLORE_SCOPES = ['official', 'curated', 'all'];

export function normalizeExploreScope(value) {
  return EXPLORE_SCOPES.includes(String(value || '')) ? String(value) : 'official';
}

export function projectScopeWhere(scope, alias = 'p') {
  if (scope === 'all') return '1 = 1';
  if (scope === 'curated') {
    return [
      `COALESCE(${alias}.source_code, '') <> ''`,
      `COALESCE(${alias}.source_url, '') <> ''`,
      `LENGTH(TRIM(COALESCE(${alias}.summary, ''))) >= 30`,
      `LENGTH(TRIM(COALESCE(${alias}.history, ''))) >= 30`,
      `LENGTH(TRIM(COALESCE(${alias}.feature, ''))) >= 30`,
    ].join(' AND ');
  }
  return `COALESCE(${alias}.source_code, '') <> ''`;
}

export function inheritorScopeWhere(scope, alias = 'i') {
  if (scope === 'all') return '1 = 1';
  if (scope === 'curated') {
    return [
      `COALESCE(${alias}.source_url, '') <> ''`,
      `EXISTS (
        SELECT 1 FROM project_inheritor scope_pi
        JOIN project scope_p ON scope_p.id = scope_pi.project_id
        WHERE scope_pi.inheritor_id = ${alias}.id
          AND scope_p.status = 'published'
          AND ${projectScopeWhere('curated', 'scope_p')}
      )`,
    ].join(' AND ');
  }
  return `COALESCE(${alias}.source_url, '') <> ''`;
}

export function exploreScopeMeta(scope) {
  const labels = {
    official: {
      label: '官方名录',
      description: '仅展示有官方编号的项目与有官方来源链接的传承人。',
    },
    curated: {
      label: '主展示精选',
      description: '仅展示已补齐长文、保护单位与官方来源的 15 个国家级项目。',
    },
    all: {
      label: '全站已发布（含示例）',
      description: '包含平台教学示例数据，示例关系会单独标识。',
    },
  };
  return labels[scope] || labels.official;
}
