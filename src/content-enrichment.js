/**
 * 已核实项目内容补齐层。
 *
 * 本模块不修改数据库：仅对公开 API、首页推荐和 RAG 上下文补入已核对内容。
 * 2026-12-24 通过中国非物质文化遗产网项目详情页逐条核对以下 7 个项目。
 * 未取得项目级官方页面的条目不会进入本表，仍按“基础名录信息”展示。
 */

const VERIFIED_AT = '2026-12-24';

const PROJECT_ENRICHMENTS = new Map([
  [
    158,
    {
      name: '苏绣',
      officialUrl: 'https://www.ihchina.cn/project_details/13978.html',
      protectionUnit: '苏州刺绣研究所有限公司',
      keywords: '苏绣,苏州刺绣,传统美术,传统细绣,仿真绣,乱针绣',
      summary:
        '苏绣是苏州刺绣的简称，历史上广泛存在于苏州城乡，现主要集中于苏州市区及高新区东渚镇、镇湖街道一带，是苏州地区具有代表性的传统工艺美术。',
      history:
        '苏绣技艺的起源不详，现存宋代以来的实物反映其不同历史阶段的发展。元代苏绣残片已见多种针法；明代绣品多采用文人画稿，逐渐形成精细雅洁的风格；清代苏绣成为行业，苏州有“绣市”之称。道光年间丁佩完成《绣谱》，清末民初沈寿创“仿真绣”，20世纪30年代杨守玉创“乱针绣”，20世纪50年代苏州刺绣研究所建立，进一步整理和培养苏绣人才。',
      feature:
        '据官方项目页，苏绣以精细雅洁的书画品味和地方色彩见长，技艺体系具有较强适应性。自明代以来形成多种流派，代表性谱系包括传统细绣、沈寿所创“仿真绣”和杨守玉所创“乱针绣”。',
      lineage:
        '官方项目页明确记载，苏绣目前具有传承影响的主要谱系包括传统细绣、沈寿所创“仿真绣”和杨守玉所创“乱针绣”三大谱系。站内另关联国家级代表性传承人李娥瑛。',
      priority: 1,
    },
  ],
  [
    173,
    {
      name: '龙泉青瓷烧制技艺',
      officialUrl: 'https://www.ihchina.cn/project_details/14272.html',
      protectionUnit: '龙泉市非物质文化遗产保护中心',
      keywords: '龙泉青瓷,龙泉窑,传统技艺,青瓷,梅子青,粉青,施釉,烧成',
      summary:
        '龙泉青瓷烧制技艺分布于浙江省龙泉市，依托龙泉窑传统，形成从配料、成型、修坯、装饰到施釉、素烧、装窑和烧成的完整工艺体系，以梅子青、粉青等釉色和厚釉多次施烧见长。',
      history:
        '官方项目页记载，龙泉窑始于西晋，北宋时初具规模，南宋中晚期进入鼎盛阶段，宋元时期达到高峰并大量外销；明代生产规模不减但质量下降，清代逐渐衰落，晚清后曾一度停烧。中华人民共和国成立后，当地逐步恢复青瓷烧制工艺。',
      feature:
        '工艺流程由配料、成型、修坯、装饰、施釉和素烧、装匣、装窑、烧成八个环节组成。厚釉产品常反复施釉与素烧，素烧温度约800摄氏度，釉烧约1200摄氏度，通过逐步升温、控温和窑内气氛控制形成青翠滋润、莹澈剔透的“类玉”效果。',
      lineage:
        '官方项目详情页未列出完整代际谱系；站内关联国家级代表性传承人为徐朝兴。完整师承链条需结合保护单位档案与代表性传承人名录进一步核实。',
      priority: 2,
    },
  ],
  [
    169,
    {
      name: '景德镇手工制瓷技艺',
      officialUrl: 'https://www.ihchina.cn/project_details/14270.html',
      protectionUnit: '景德镇陶瓷文化传承创新中心',
      keywords: '景德镇,手工制瓷,传统技艺,拉坯,利坯,画坯,施釉,烧窑',
      summary:
        '景德镇手工制瓷技艺分布于江西省景德镇市，自五代开始生产瓷器，经宋元发展并在明清御厂时期形成分工细密的手工制瓷体系，工序涵盖拉坯、利坯、画坯、施釉和烧成等环节。',
      history:
        '考古发掘表明，景德镇自五代开始生产瓷器，宋元两代迅速发展，明清时在珠山设御厂并成为全国制瓷中心。宋代已初步建立重要成型工序，元代发明瓷石加高岭土的“二元配方法”及青花釉下彩绘技术，明清时期采矿、淘洗、练泥、拉坯、画坯、施釉、烧窑、选瓷等工序进一步专业化。',
      feature:
        '官方项目页以“共计一坯之力，过手七十二，方克成器”概括其细密分工。传统技艺综合拉坯、印坯、利坯、修足、蘸釉、荡釉、彩绘和不同装烧方法，不同环节由具备专门技能的工匠协作完成。',
      lineage:
        '官方项目详情页未展开完整代际谱系；站内关联国家级代表性传承人为陈圣发。具体师徒与家族传承链条需结合保护单位档案进一步核实。',
      priority: 3,
    },
  ],
  [
    162,
    {
      name: '寿山石雕',
      officialUrl: 'https://www.ihchina.cn/project_details/14012.html',
      protectionUnit: '海峡寿山石文化研究院',
      keywords: '寿山石雕,福州,传统美术,圆雕,薄意雕,印钮雕,相石',
      summary:
        '寿山石雕是流传于福建省福州市的传统民间雕刻艺术，以寿山石为材料，讲究依据石形、石色“相石”施艺，技法涵盖圆雕、印钮雕、薄意雕、镂空雕和浮雕等。',
      history:
        '官方项目页记载，具有独立造型的寿山石雕刻品至今已有1500年历史，南宋时寿山石矿已得到开采，经元、明、清三代发展形成独立产业。清代同治、光绪年间出现东门、西门两大流派；林清卿进一步发展薄意雕刻，提升了寿山石雕的文化品位。',
      feature:
        '寿山石雕融合中国画和多种民间工艺，技法包括圆雕、印钮雕、薄意雕、镂空雕、浅浮雕、高浮雕、镶嵌雕、链雕、篆刻和微雕等。创作重视“相石”，强调顺应石形石色、巧施技艺，以追求返璞归真和“天工合一”的效果。',
      lineage:
        '官方项目页记载，清代同治、光绪年间形成东门、西门两大流派；东门派擅长人物、山水、动物圆雕，西门派发展出具有中国画特色的薄意技法。官方页面列出的代表性传承人包括林文举、刘爱珠、江依霖、王洧华、郭功森、林元康、郭懋介、林炳生、林发述等，站内另关联国家级代表性传承人冯久和。',
      priority: 4,
    },
  ],
  [
    176,
    {
      name: '赫哲族鱼皮制作技艺',
      officialUrl: 'https://www.ihchina.cn/project_details/14425.html',
      protectionUnit: '同江市非物质文化遗产和文物保护中心',
      keywords: '赫哲族,鱼皮制作技艺,鱼皮衣,传统技艺,剥皮,熟软,拼剪缝合',
      summary:
        '赫哲族鱼皮制作技艺流传于黑龙江省同江市等地，以北方冷水鱼皮为原料，经剥皮、干燥、熟软、拼剪缝合和艺术修饰等工序制作服饰与生活用品，是赫哲族渔猎文化的代表性技艺。',
      history:
        '官方项目页记载，鱼皮文化分布于北纬45度以上区域，清代以来主要由黑龙江省同江市街津口乡的赫哲族传承。赫哲族长期以渔猎为生，历史上以“鱼皮部落”为人所知。20世纪中叶以后，鱼皮制品逐渐被其他用品取代，传统手艺一度走向失传，后通过博物馆复制、民俗作品和鱼皮画等形式在局部得到延续。',
      feature:
        '传统鱼皮技艺包括剥皮、干燥、熟软、拼剪缝合、艺术修饰等完整步骤。冷水鱼皮质较厚且耐磨，适合制作服饰和生产生活用品；当代传承中又发展出鱼皮剪贴和鱼皮画等表现形式。',
      lineage:
        '官方项目详情页未列出完整代际谱系，仅记载传统技艺过去多由赫哲族妇女掌握、近现代依靠老艺人和博物馆复制活动延续；站内关联国家级代表性传承人为尤文凤。完整传承链条仍需结合保护单位口述史和传承人名录核实。',
      priority: 5,
    },
  ],
  [
    164,
    {
      name: '东阳木雕',
      officialUrl: 'https://www.ihchina.cn/project_details/14026.html',
      protectionUnit: '东阳市非物质文化遗产保护中心',
      keywords: '东阳木雕,浙江东阳,传统美术,平面浮雕,白木雕,家族传承,师徒传承',
      summary:
        '东阳木雕因浙江东阳而得名，是以平面浮雕为主、保留原木天然纹理色泽的传统装饰性雕刻，题材与层次丰富，广泛用于建筑和家具装饰。',
      history:
        '官方项目页结合地方志和现存实物指出，唐代太和年间以前东阳木雕已有一定发展，宋代有善才童子与观音像等实物，明清时期广泛应用于建筑和家具装饰。20世纪初开始转向外销工艺品生产，1914年杭州开设“仁艺厂”，20世纪50年代以后在国内多地建厂生产。',
      feature:
        '传统东阳木雕以平面浮雕为主，包括薄浮雕、浅浮雕、深浮雕、高浮雕、多层叠雕、透空双面雕、锯空雕、满地雕、彩木镶嵌雕和圆木浮雕等类型；色泽清淡、不施深色漆，常保留原木纹理，被称为“白木雕”。用料多用椴木、白桃木、香樟木、银杏木等，注重图稿设计与“绘画性”。',
      lineage:
        '官方项目页记载，东阳木雕流派众多，以家族传承和师徒传承为主要方式，并明确列出陆光正等当代主要传承者；站内另关联国家级代表性传承人陆光正。',
      priority: 6,
    },
  ],
  [
    168,
    {
      name: '宜兴紫砂陶制作技艺',
      officialUrl: 'https://www.ihchina.cn/project_details/14261.html',
      protectionUnit: '宜兴市陶瓷行业协会',
      keywords: '宜兴紫砂,紫砂陶,传统技艺,紫砂泥,打泥片,拍身筒,陶刻',
      summary:
        '宜兴紫砂陶制作技艺分布于江苏省宜兴市丁蜀镇，以当地紫砂泥料为原料，经打泥片、拍打或镶接身筒、修光和陶刻等工序制作，成品以茗壶为代表，兼有实用与艺术鉴赏价值。',
      history:
        '官方项目页记载，宜兴手工紫砂陶技艺产生于宋元、成熟于明代，已有600年以上历史。随着中国茶文化发展，明代晚期以后紫砂艺人逐步发展出陶刻、镶嵌、泥绘、彩釉、浮雕、镂雕、绞泥、模印、贴饰等多种装饰技艺，其中陶刻最具代表性。',
      feature:
        '制作原料为具有特殊团粒结构和双重气孔结构的紫砂泥料，常见紫泥、朱泥、本山绿泥等；使用百种以上自制工具，经打泥片、拍打或镶接身筒、修光和陶刻装饰等步骤成器。器形主要有光器、筋纹器和花器，通常内外不施釉，以天然质地和肌理为美，透气性适合茶具使用。',
      lineage:
        '官方项目详情页未列出完整代际谱系；站内关联国家级代表性传承人为汪寅仙。具体家族、师徒和当代传承链条需结合保护单位档案与代表性传承人名录进一步核实。',
      priority: 7,
    },
  ],
]);

const CONTENT_FIELDS = [
  ['summary', '摘要'],
  ['history', '历史渊源'],
  ['feature', '技艺特征'],
  ['lineage', '传承谱系'],
  ['sourceUrl', '来源链接'],
];

function nonEmpty(value) {
  return Boolean(String(value || '').trim());
}

export function getProjectEnrichment(projectId) {
  return PROJECT_ENRICHMENTS.get(Number(projectId)) || null;
}

/**
 * 用已核实补充值填充项目字段，但不覆盖数据库中已有的非空字段。
 */
export function applyProjectEnrichment(row) {
  if (!row) return row;
  const entry = getProjectEnrichment(row.id);
  if (!entry) return row;
  return {
    ...row,
    summary: nonEmpty(row.summary) ? row.summary : entry.summary,
    history: nonEmpty(row.history) ? row.history : entry.history,
    feature: nonEmpty(row.feature) ? row.feature : entry.feature,
    lineage: nonEmpty(row.lineage) ? row.lineage : entry.lineage,
    keywords: nonEmpty(row.keywords) ? row.keywords : entry.keywords,
    protection_unit: nonEmpty(row.protection_unit)
      ? row.protection_unit
      : entry.protectionUnit,
    source_url: nonEmpty(row.source_url) ? row.source_url : entry.officialUrl,
    content_verified: 1,
    content_verified_at: VERIFIED_AT,
  };
}

export function assessProjectContent(project) {
  const missing = CONTENT_FIELDS.filter(([key]) => !nonEmpty(project?.[key])).map(
    ([key, label]) => ({ key, label }),
  );
  const hasSource = nonEmpty(project?.sourceUrl);
  const isVerified = Boolean(project?.contentVerified) && hasSource;

  if (!missing.length && hasSource) {
    return {
      code: 'complete',
      label: isVerified ? '官方来源已核验' : '来源完整',
      missingFields: [],
      notice: isVerified
        ? `核心字段与来源链接已核验（核验日期：${VERIFIED_AT}）。`
        : '核心字段与来源链接已补齐。',
    };
  }

  return {
    code: 'baseline',
    label: '基础名录信息',
    missingFields: missing.map((item) => item.key),
    notice: `当前展示为基础名录信息，${missing.map((item) => item.label).join('、')}仍待核验补齐。`,
  };
}

export function editorialPriority(projectId) {
  return getProjectEnrichment(projectId)?.priority ?? 100;
}

export const VERIFIED_PROJECT_CONTENT_DATE = VERIFIED_AT;
