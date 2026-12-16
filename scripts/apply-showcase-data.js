#!/usr/bin/env node
/**
 * 国赛主展示数据补录：15 个国家级项目 + 5 家公开文旅机构。
 * 数据依据：国家非遗网项目详情、场馆官网及南京市文旅局公开页面。
 * 脚本可重复执行；不会删除或改名既有档案。
 */
import { get, insert, run, transaction } from '../src/db.js';
import { nowIso } from '../src/util.js';
import { writeAudit } from '../src/service.js';
import { rebuildSearchIndex } from '../src/search.js';

const PROJECT_UPDATES = {
  162: {
    summary: '寿山石雕是福建福州传统民间雕刻艺术，以福州北部寿山所产寿山石为材料，题材涵盖人物、动物、山水、花鸟等。作品讲究相石取材、因色施艺，融合圆雕、薄意、镂空、微雕等多种技法，兼具雕刻、篆刻与文人审美特色，是国家级非物质文化遗产代表性项目。',
    history: '寿山石雕有约1500年可考历史。南宋时寿山石矿已得到开采，经元、明、清三代发展，逐步形成独立产业。清代同治、光绪年间出现东门、西门两大流派：东门派擅长人物、山水、动物圆雕，西门派从印钮技法发展出具有中国画特色的薄意雕刻。',
    feature: '寿山石质、色、形、纹丰富，讲究细、结、润、腻、温、凝，硬度约2.5至2.7（原文称“摩尔”）。雕刻以“相石”为先，因石形石色施艺；技法包括圆雕、印钮雕、薄意雕、镂空雕、浅浮雕、高浮雕、镶嵌雕、链雕、篆刻和微雕等。',
    lineage: '国家非遗网记载，西门派代表性传承人包括林文举、刘爱珠、江依霖、王洧华等；东门派包括郭功森、林元康、郭懋介、林炳生、林发述等。',
    keywords: '寿山石雕、福州、传统美术、薄意雕、圆雕、相石、国家级非遗',
    protection_unit: '海峡寿山石文化研究院',
    source_url: 'https://www.ihchina.cn/project_details/14012.html',
  },
  164: {
    summary: '东阳木雕因产地浙江东阳得名，是主要用于建筑、家具和器物装饰的传统木雕艺术。技艺以平面浮雕为主，层次丰富，保留原木纹理色泽，素有“白木雕”之称，题材与构图具有鲜明绘画性。',
    history: '东阳木雕至迟在唐代已有较高水平，宋代留下善才童子、观音菩萨像等作品，明清时期广泛用于建筑和家具装饰，形成成熟技艺体系。20世纪初由建筑家具装饰扩展到外销工艺品生产，1914年杭州“仁艺厂”是最早厂家之一，20世纪50年代后各地陆续建厂。',
    feature: '传统东阳木雕以装饰性平面浮雕为主，包括薄浮雕、浅浮雕、深浮雕、高浮雕、多层叠雕、透空双面雕、锯空雕、满地雕、彩木镶嵌雕、圆木浮雕等。选料多用椴木、白桃木、香樟木、银杏木等，色泽清淡、不施深色漆，保留原木天然纹理；工艺兼有无画雕刻和图稿设计雕刻。',
    lineage: '国家非遗网记载，东阳木雕流派众多，以家族传承和师徒传承为主；页面所列主要传承者包括陆光正等。',
    keywords: '东阳木雕、浙江东阳、传统美术、白木雕、平面浮雕、木雕',
    protection_unit: '东阳市非物质文化遗产保护中心',
    source_url: 'https://www.ihchina.cn/project_details/14026.html',
  },
  168: {
    summary: '宜兴紫砂陶制作技艺分布于江苏宜兴丁蜀镇，以紫泥、朱泥、本山绿泥等本地泥料为原料，经打泥片、拍打或镶接身筒、修光、陶刻等工序制成茶具等器物。紫砂器多不施釉，兼具实用与艺术鉴赏价值。',
    history: '宜兴紫砂陶制作技艺产生于宋元，成熟于明代，已有600年以上历史。伴随中国茶文化发展，明代晚期以后，紫砂艺人发展出陶刻、镶嵌、泥绘、彩釉、浮雕、镂雕、绞泥等装饰技艺，紫砂器逐渐成为茶文化的重要组成部分。',
    feature: '紫砂泥料具有特殊团粒结构和双重气孔结构，主要泥料有紫泥、朱泥、本山绿泥等。制作需使用百种以上自制工具，经打泥片、拍打身筒（圆器）、镶接身筒（方器）、镶接与雕塑结合（花器）、表面修光和陶刻装饰等步骤完成。成品以茗壶为代表，有光器、筋纹器和花器等造型，多不施釉，以天然质地和肌理为美。',
    lineage: '',
    keywords: '宜兴紫砂、丁蜀镇、传统技艺、紫砂泥、茗壶、陶刻',
    protection_unit: '宜兴市陶瓷行业协会',
    source_url: 'https://www.ihchina.cn/project_details/14261.html',
  },
  169: {
    summary: '景德镇手工制瓷技艺以江西景德镇为核心，涵盖采矿、淘洗、练泥、拉坯、利坯、画坯、施釉、烧窑等完整工序。自五代烧瓷以来，景德镇逐渐形成分工细密、工艺精严的手工制瓷体系，并成为全国重要制瓷中心。',
    history: '考古资料显示，景德镇自五代开始生产瓷器，宋、元两代迅速发展，明、清时在珠山设御厂，成为全国制瓷中心。宋代已初步形成重要成型工序，元代发明瓷石加高岭土的“二元配方法”及青花釉下彩绘技术；明清时期制瓷技艺体系进一步完善。',
    feature: '景德镇制瓷分工细密，传统成型工序包括拉坯、印坯、利坯、修足、蘸釉、荡釉等，装烧使用匣钵仰烧、垫钵覆烧、支圈覆烧等技法。明清时采矿、淘洗、制不、练泥、陈腐、画坯、施釉、烧窑、画红、烧炉、选瓷、包装等环节环环相扣，有“过手七十二，方克成器”之说。',
    lineage: '',
    keywords: '景德镇、手工制瓷、传统技艺、青花、珠山御厂、七十二道工序',
    protection_unit: '景德镇陶瓷文化传承创新中心',
    source_url: 'https://www.ihchina.cn/project_details/14270.html',
  },
  176: {
    summary: '赫哲族鱼皮制作技艺是黑龙江赫哲族以北方冷水鱼皮为原料的传统技艺。鱼皮经剥皮、干燥、熟软、拼剪缝合和艺术修饰等步骤制成服饰及生活用品，体现渔猎文化和鱼皮文化的独特传统。',
    history: '鱼皮文化主要存在于北纬45度以上区域。历史上多个民族曾使用鱼皮，但清代以来主要见于黑龙江省同江市街津口乡赫哲族。20世纪中叶以后鱼皮制品逐渐被替代，技艺一度失传；后因博物馆收藏和研究需要，老艺人复制鱼皮服饰，局部传承得以延续。',
    feature: '鱼皮制品选用有一定厚度和韧性的北方冷水鱼皮，耐磨并适合生产生活使用。完整工序包括剥皮、干燥、熟软、拼剪缝合和艺术修饰等。传统应用包括鱼皮衣、鱼皮鞋帽等，现代传承者还将鱼皮剪贴技术用于鱼皮画和旅游、艺术创作。',
    lineage: '国家非遗网页面提到同江市街津口赫哲乡老一代赫哲人参与鱼皮服饰复制与技艺传承；页面未提供完整谱系，建议补充当代代表性传承人资料后再填写。',
    keywords: '赫哲族、鱼皮制作、传统技艺、同江、街津口、冷水鱼皮',
    protection_unit: '同江市非物质文化遗产和文物保护中心',
    source_url: 'https://www.ihchina.cn/project_details/14425.html',
  },
  98: {"summary": "苗族古歌是流传于贵州台江等苗族聚居区的诗体神话与古歌，以创世、洪水、迁徙、古代社会制度和生产生活为主要内容，多在鼓社祭、婚丧、节庆和酒席等场合演唱，被视为苗族古代社会的“百科全书”。", "history": "苗族古歌在黔东南清水江流域等苗族聚居区长期口耳相传，内容从宇宙与人类起源延伸到民族迁徙和日常生活。其演唱者多为中老年人、巫师和歌手，酒席是重要演唱场合。现代文化与市场经济冲击下，能完整演唱者日益减少，传承面临濒危风险。", "feature": "古歌以诗体神话和古歌古词形式讲述创世、洪水、迁徙、社会制度和生产生活，曲目体系庞大。演唱与鼓社祭、婚丧、亲友聚会和节日紧密结合，兼具音乐、口述传统和仪式功能，是苗族历史记忆与文化认同的重要载体。", "lineage": "", "keywords": "苗族古歌、贵州台江、民间文学、创世史诗、口传、鼓社祭", "protection_unit": "台江县非物质文化遗产保护中心", "source_url": "https://www.ihchina.cn/project_details/12178.html"},
  110: {"summary": "侗族大歌是侗族民间歌队集体演唱的古老多声部民歌，侗语称“嘎老”。主要流传于贵州黎平及周边侗族聚居区，以多声思维、集体合唱和丰富曲目见长，是侗族社会交往、文化传承和精神生活的重要组成部分。", "history": "侗族大歌历史久远，宋代文献已见侗人集体唱歌记载，明代《赤雅》亦记有“长歌闭目”的演唱情景。黎平侗族大歌主要流传于黎平“六洞”“九洞”等侗寨，并在村寨、氏族集体做客等场合演唱。随着市场经济和生活方式变化，传承面临失传风险。", "feature": "大歌由歌队集体演唱，形成多声部民间合唱；歌种和曲目丰富，代表性曲目包括《耶老歌》《嘎高胜》《嘎音也》《嘎戏》等。演唱与鼓楼、火塘、节庆和村寨交往空间相结合，兼具音乐审美、社会交往、人生哲理和生产生活知识传播功能。", "lineage": "", "keywords": "侗族大歌、贵州黎平、传统音乐、嘎老、多声部、民间合唱", "protection_unit": "黎平县文化馆", "source_url": "https://www.ihchina.cn/project_details/20089.html"},
  112: {"summary": "新疆维吾尔木卡姆艺术是集歌、舞、乐于一体的大型综合艺术，主要流传于新疆维吾尔族聚居区。十二木卡姆由十二套大型乐曲组成，每套包含“穹乃额曼”“达斯坦”“麦西热甫”等部分，完整演唱需二十多小时。", "history": "维吾尔木卡姆艺术肇始于民间文化，在发展过程中吸收绿洲城邦宫廷与民间音乐传统，形成十二木卡姆、吐鲁番木卡姆、哈密木卡姆和刀郎木卡姆等流派。十二木卡姆在喀什、和田、阿克苏、伊犁等地流传，各地在结构、旋律和乐器使用上各具特色。", "feature": "木卡姆艺术综合歌唱、器乐、舞蹈与叙事，唱词包括哲人箴言、民间故事、歌谣和文人诗作。十二木卡姆每套由“穹乃额曼”“达斯坦”“麦西热甫”三大部分构成，每套含二十至三十首乐曲，音乐形态多样、即兴性强，常在公众或家庭聚会中表演。", "lineage": "", "keywords": "新疆维吾尔木卡姆、十二木卡姆、传统音乐、歌舞乐、麦西热甫、达斯坦", "protection_unit": "新疆维吾尔自治区非物质文化遗产馆（新疆维吾尔自治区非物质文化遗产保护中心）", "source_url": "https://www.ihchina.cn/project_details/12595.html"},
  122: {"summary": "傣族孔雀舞是云南傣族代表性民间传统表演性舞蹈，以瑞丽孔雀舞“嘎洛勇”最具代表性。舞者模拟孔雀下山、窥看、漫步、抖翅、点水等姿态，以手形、跳转和“三道弯”舞姿表现孔雀的祥瑞形象。", "history": "孔雀舞广泛流布于云南德宏、西双版纳等傣族聚居区。相传一千多年前傣族领袖召麻栗杰数模仿孔雀姿态而学舞，后经历代民间艺人加工成型。孔雀被视为幸福吉祥的象征，舞蹈在泼水节、关门节、开门节和赶摆等节庆活动中演出。", "feature": "瑞丽孔雀舞以单人舞为主，也有双人舞，舞者以男性居多。表演强调手形、跳转以及四肢与躯干的重拍屈伸、全身颤动，形成“三道弯”舞姿；架子孔雀舞包含“飞跑下山”“林中窥看”“抖翅”“点水”等模拟孔雀神态的丰富语汇。", "lineage": "", "keywords": "傣族孔雀舞、云南瑞丽、传统舞蹈、嘎洛勇、三道弯、泼水节", "protection_unit": "瑞丽市文化馆", "source_url": "https://www.ihchina.cn/project_details/12970.html"},
  128: {"summary": "京剧又称平剧、京戏，是中国影响广泛的戏曲剧种。表演融合唱、念、做、打，唱腔以西皮、二簧为主，角色行当包括生、旦、净、丑等，舞台程式规范，是中国传统戏曲艺术的代表。", "history": "清代乾隆五十五年（1790年）起，三庆、四喜、春台、和春四大徽班陆续进入北京，与湖北汉调艺人合作，吸收昆曲、秦腔等剧种剧目与表演方法，并融合地方民间曲调，逐渐形成京剧。此后京剧流播全国，形成京派、海派等艺术传统。", "feature": "京剧在文学、表演、音乐和舞台美术方面形成规范程式。唱腔以二簧、西皮为主要声腔；伴奏分文场和武场，文场以胡琴为主奏，武场以鼓板为主；行当分生、旦、净、丑等，各行当均有唱念做打技艺。传统剧目约一千三百多个，常演剧目丰富。", "lineage": "国家非遗网列举不同时期代表人物，包括程长庚、谭鑫培、梅兰芳、程砚秋、荀慧生、尚小云、周信芳等；完整师承谱系需结合专业院团资料进一步核验。", "keywords": "京剧、北京、传统戏剧、国剧、西皮二簧、梅兰芳", "protection_unit": "北京京剧院", "source_url": "https://www.ihchina.cn/project_details/13201.html"},
  129: {"summary": "昆曲又称昆腔、昆山腔、昆剧，是发源于元末明初昆山一带的古老声腔剧种。其表演综合歌、舞、介、白，唱腔经魏良辅等改革形成委婉细腻的“水磨调”，对中国戏曲发展影响深远。", "history": "昆曲由元末明初南戏与昆山一带音乐、歌舞、语言结合而成。明代嘉靖年间，魏良辅等革新昆山腔，吸收北曲及海盐腔、弋阳腔之长，形成“水磨调”；梁辰鱼以《浣纱记》将昆曲搬上舞台，明代万历以后昆曲流播全国，清代以后逐渐衰落。", "feature": "昆曲是高度文人化的综合舞台艺术，代表剧目包括《牡丹亭》《长生殿》《琵琶记》《玉簪记》《十五贯》等，清代中叶后以折子戏演出为主。表演讲究歌、舞、介、白融合，行当分工细致，唱腔以赠板、字分头腹尾的吐字方式形成“婉丽妩媚，一唱三叹”的风格。", "lineage": "", "keywords": "昆曲、江苏、传统戏剧、昆山腔、水磨调、牡丹亭", "protection_unit": "江苏省演艺集团有限公司，江苏省苏州昆剧院", "source_url": "https://www.ihchina.cn/project_details/13136.html"},
  139: {"summary": "苏州评弹是苏州评话与苏州弹词的合称，以苏州方言表演，流行于江苏南部、浙江北部和上海等吴语地区。评话俗称“大书”，弹词俗称“小书”，以说、噱、弹、唱见长，具有鲜明江南文化特色。", "history": "苏州评话至迟在明末清初形成，清代中叶进入鼎盛，并成立行会组织光裕社；苏州弹词亦大约形成于明末清初。20世纪30年代后，随着广播兴起，苏州弹词进入流派纷呈的繁盛期；近现代以来也面临书场萎缩、听众减少等传承压力。", "feature": "苏州评话为徒口讲说，以第三人称“表”和第一人称“起角色”交替叙述，传统长篇节目丰富；苏州弹词说唱相间，多以三弦或琵琶伴奏，讲究“说噱弹唱”，形成单档、双档、三个档等表演形式，并发展出多种唱腔流派。", "lineage": "国家非遗网列举王周士、陈遇乾、俞秀山、马如飞、沈俭安、薛筱卿、蒋月泉等不同时期代表人物；项目当前保护单位为苏州市评弹团。", "keywords": "苏州评弹、苏州评话、苏州弹词、江苏苏州、曲艺、说噱弹唱", "protection_unit": "苏州市评弹团", "source_url": "https://www.ihchina.cn/project_details/13581.html"},
  148: {"summary": "吴桥杂技是河北吴桥及周边地区形成并流传的传统杂技艺术，涵盖肢体技巧、道具技巧、乔装仿生、驯兽、马术、传统魔术和滑稽等门类。吴桥素有“杂技之乡”之称，节目体系与行业文化丰富。", "history": "吴桥杂技伴随中国杂技发展而形成，主要流布于河北吴桥及山东宁津、陵县部分地区。宋代杂技走向民间，出现“勾栏”“瓦舍”等演出形式；清代和民国时期吴桥杂技达到鼎盛，形成独特的表演、道具、管理和传承规则。", "feature": "吴桥杂技传统节目主要有肢体技巧、道具技巧、乔装仿生、驯兽、马术、传统魔术、滑稽七大类，页面记载有四百多个单项。当地还形成行业神信仰、“春典”行话以及“说口”“锣歌”等口头文艺形式，构成完整的杂技行业文化体系。", "lineage": "", "keywords": "吴桥杂技、河北吴桥、传统体育游艺与杂技、杂技之乡、道具技巧、春典", "protection_unit": "吴桥县杂技团", "source_url": "https://www.ihchina.cn/project_details/13774.html"},
  178: {"summary": "同仁堂中医药文化是以北京同仁堂老字号为载体的传统医药文化，融合中药炮制、制药技艺、质量规范、品牌标识和经营理念。其“同修仁德，济世养生”的价值观与严格选料、传统炮制方法共同构成鲜明的中医药文化传统。", "history": "北京同仁堂始建于1669年，1723年起承办官药至1911年，长期按照皇家选材标准和宫廷制药方法形成严格质量监督制度，并与清宫太医院、御药房相互影响。同仁堂中医药文化列入第一批国家级非物质文化遗产名录。", "feature": "同仁堂中医药文化集中体现于“同修仁德，济世养生”的价值观、“炮炙虽繁必不敢省人工，品味虽贵必不敢减物力”的质量观，以及“讲信义，重人和”“童叟无欺，一视同仁”的经营理念。传统中药炮制技术、制药特色、品牌标记和传统配方文献共同构成其文化体系。", "lineage": "", "keywords": "同仁堂、中医药文化、传统医药、老字号、中药炮制、北京", "protection_unit": "中国北京同仁堂（集团）有限责任公司", "source_url": "https://www.ihchina.cn/project_details/14852.html"},
  188: {"summary": "端午节（屈原故里端午习俗）是湖北宜昌秭归等地传承的端午节俗，融合纪念屈原、龙舟竞渡、挂菖蒲艾叶、包粽子和诗社吟唱等内容，体现楚文化与端午礼俗的活态传承。", "history": "魏晋南北朝以后，端午节与纪念屈原结合。唐元和十五年，归州刺史王茂元在秭归屈原沱建屈原祠并写祭文，乡亲与龙舟汇集竞渡，逐渐形成屈原故里端午民俗。端午祭奠、龙舟竞渡和骚坛诗社等活动延续至今。", "feature": "屈原故里端午习俗一般“三次过端午”：五月初五小端午挂菖蒲、艾叶、饮雄黄酒；五月十五大端午龙舟竞渡；五月二十五末端午送瘟船、亲友团聚。祭奠屈原贯穿节庆，包括设坛祭拜、游江、龙舟竞渡、粽子寄情、乡里“闹晚”等环节。", "lineage": "自明代起，秭归农民自发组织“骚坛诗社”，于端午吟诵楚辞或作赋唱和；该习俗以社区、家族和民间社团方式延续。", "keywords": "端午节、屈原故里、湖北宜昌、秭归、民俗、龙舟竞渡", "protection_unit": "宜昌市群众艺术馆（宜昌市非物质文化遗产保护中心）", "source_url": "https://www.ihchina.cn/project_details/20212.html"},
};

const SHOWCASE_FEATURED_IDS = new Set([162, 164, 168, 169, 176, 110]);

const ORGANIZATIONS = [
  {
    code: 'JD-0013', name: '中国工艺美术馆 中国非物质文化遗产馆', org_type: '非遗展示馆', region_id: 22,
    address: '北京市朝阳区湖景东路16号', phone: '010-87991800', is_open: 1, featured: 1, founded_year: null,
    open_hours: '9:00-17:00（16:00停止入馆，17:00清场）；周一例行闭馆（法定节假日除外）；需提前实名预约',
    traffic: '地铁8号线奥林匹克公园站B口或15号线G口；公交豹房西站、洼里南口站',
    experience: '常设与专题非遗展览、非遗手工艺体验中心、公共教育活动',
    intro: '隶属于文化和旅游部的公益一类事业单位。2022年2月5日新馆正式对公众开放，并加挂“中国非物质文化遗产馆”馆名。馆舍建筑面积91126平方米，设7个展厅，以收藏展示中国工艺美术精品、展示非物质文化遗产代表性项目、开展研究和社会教育为主。',
    source_url: 'https://www.gmfyg.org.cn/service/navDetail?key=visitInfo',
    review_note: '根据官网我馆概况与参观须知核验；图片使用前需确认许可。',
  },
  {
    code: 'JD-0014', name: '南京市民俗博物馆（南京市非物质文化遗产馆）', org_type: '民俗博物馆', region_id: 3,
    address: '南京市秦淮区南捕厅15号', phone: '025-52217104', is_open: 1, featured: 1, founded_year: null,
    open_hours: '白天 9:00-17:30（17:00停止售票），周一闭馆，法定节假日正常开放；周五、周六夜场 17:30-21:00（20:30停止售票）',
    traffic: '公交35/38/100路升州路站；地铁1号线三山街站',
    experience: '甘熙宅第历史文化展、南京非物质文化遗产展、老南京民俗展',
    intro: '南京市博物总馆分支机构，全国首家民俗、非遗双博馆，馆址为全国重点文物保护单位甘熙宅第。基本陈列包括甘熙宅第历史文化展、南京非物质文化遗产展和老南京民俗展。',
    source_url: 'https://wlj.nanjing.gov.cn/whcg/bwg/njmsbwg/201807/t20180731_1078651.html',
    review_note: '根据南京市文旅局公开页面核验；票价与夜场区域以最新公告为准。',
  },
  {
    code: 'JD-0015', name: '苏州丝绸博物馆', org_type: '专题博物馆', region_id: 7,
    address: '苏州市姑苏区人民路2001号', phone: '0512-67535943', is_open: 1, featured: 1, founded_year: 1991,
    open_hours: '周二至周日 9:00-17:00（16:00停止入馆）；周一闭馆（国家法定节假日除外）；免费',
    traffic: '官方场馆页未列交通，建议以馆方最新公告或地图导航为准。',
    experience: '丝绸文物陈列、传统织机操作展示、桑蚕丝织科普与非遗主题展览',
    intro: '1991年落成开放，是我国第一座丝绸专业博物馆。设历史馆、现代馆、少儿科普馆、桑梓苑、丝织机械陈列室、钱小萍丝绸文化艺术馆六大展区，是“宋锦”和“漳缎”两项非遗传承保护单位。',
    source_url: 'https://visitsz.wglj.suzhou.com.cn/venue-detail.aspx?id=34',
    review_note: '根据苏州市文旅官方场馆页核验；图片使用前需确认许可。',
  },
  {
    code: 'JD-0016', name: '中国丝绸博物馆', org_type: '专题博物馆', region_id: 31,
    address: '杭州市西湖区玉皇山路73-1号', phone: '0571-87035223（讲解预约/咨询）；0571-87035150（信息咨询）', is_open: 1, featured: 0, founded_year: 1992,
    open_hours: '周二至周日 9:00-17:00（16:30停止入馆）；周一全天闭馆（国家法定节假日正常开放）；免费，无需提前预约',
    traffic: '12路/42路“丝绸博物馆站”下车；周末节假日西湖景区实行单双号限行',
    experience: '蚕桑丝织非遗展、丝绸与丝绸之路展览、纺织品修复展示、传习与研学活动',
    intro: '我国最大的纺织服装专题类国家一级博物馆、世界最大的丝绸专业博物馆。1992年2月26日建成开放，2004年1月1日起免费开放，承担丝绸和纺织品收藏、保护、研究、展示及蚕桑丝织类非遗保护传承等职责。',
    source_url: 'https://www.chinasilkmuseum.com/cgjyy/info_6.aspx?itemid=31249',
    review_note: '开放时间依据官网2023年调整公告；门牌号已由项目负责人确认。图片使用前需确认许可。',
  },
  {
    code: 'JD-0017', name: '中国茶叶博物馆', org_type: '专题博物馆', region_id: 31,
    address: '双峰馆区：杭州市西湖区龙井路88号；龙井馆区：杭州市西湖区翁家山268号', phone: '0571-87964221（办公室）；0571-87964232（宣教部）', is_open: 1, featured: 0, founded_year: 1991,
    open_hours: '09:00-16:30（闭馆日及预约方式以官方公告为准）',
    traffic: '官方页面未列交通，建议以馆方最新公告或地图导航为准。',
    experience: '茶文化专题陈列、茶非遗展、茶艺培训和公众科普活动',
    intro: '我国唯一以茶和茶文化为主题的国家一级博物馆，实行“一馆两区”，总面积12.2万平方米。通过茶专题陈列、学术研究、科普宣传、非遗保护、国际交流、培训体验开展公共服务。',
    source_url: 'https://www.teamuseum.cn/basicInfo/basicIntroduction.htm',
    review_note: '地址与开放时间已由项目负责人确认；闭馆日及预约方式以馆方最新公告为准。',
  },
];

function runSafely() {
  const now = nowIso();
  const admin = get("SELECT id, display_name FROM app_user WHERE username = 'admin'") || { id: 1, display_name: '系统管理员' };

  transaction(() => {
    if (!get("SELECT id FROM dict_item WHERE kind = 'org_type' AND name = '专题博物馆'")) {
      insert('dict_item', { kind: 'org_type', name: '专题博物馆', sort_order: 7 });
    }

    for (const [idText, data] of Object.entries(PROJECT_UPDATES)) {
      const id = Number(idText);
      const station = get('SELECT id FROM project WHERE id = ?', [id]);
      if (!station) {
        console.warn(`跳过不存在项目 #${id}`);
        continue;
      }
      run(
        `UPDATE project SET summary = ?, history = ?, feature = ?, lineage = ?, keywords = ?,
           protection_unit = ?, source_url = ?, content_source = '人工定稿', featured = ?,
           status = 'published', reviewed_by = ?, review_at = ?, review_note = ?, updated_at = ?
         WHERE id = ?`,
        [
          data.summary, data.history, data.feature, data.lineage, data.keywords,
          data.protection_unit, data.source_url, SHOWCASE_FEATURED_IDS.has(id) ? 1 : 0, admin.id, now,
          '依据国家非遗网公开正文整理；谱系空缺项留空待补。', now, id,
        ],
      );
    }

    const featuredIds = [...SHOWCASE_FEATURED_IDS];
    run(
      `UPDATE project SET featured = CASE WHEN id IN (${featuredIds.map(() => '?').join(', ')}) THEN 1 ELSE 0 END
       WHERE status = 'published'`,
      featuredIds,
    );

    for (const item of ORGANIZATIONS) {
      const existing = get('SELECT id FROM organization WHERE code = ?', [item.code]);
      const row = {
        code: item.code,
        name: item.name,
        org_type: item.org_type,
        region_id: item.region_id,
        address: item.address,
        manager: '',
        phone: item.phone,
        email: '',
        founded_year: item.founded_year,
        is_open: item.is_open,
        open_hours: item.open_hours,
        traffic: item.traffic,
        experience: item.experience,
        intro: item.intro,
        cover_path: '',
        featured: item.featured,
        status: 'published',
        verified: 1,
        verified_at: now,
        source_url: item.source_url,
        review_note: item.review_note,
        reviewed_by: admin.id,
        review_at: now,
        updated_at: now,
      };
      if (existing) {
        run(
          `UPDATE organization SET name = ?, org_type = ?, region_id = ?, address = ?, phone = ?,
             founded_year = ?, is_open = ?, open_hours = ?, traffic = ?, experience = ?, intro = ?,
             featured = ?, status = 'published', verified = 1, verified_at = ?, source_url = ?,
             review_note = ?, reviewed_by = ?, review_at = ?, updated_at = ? WHERE id = ?`,
          [
            row.name, row.org_type, row.region_id, row.address, row.phone, row.founded_year,
            row.is_open, row.open_hours, row.traffic, row.experience, row.intro, row.featured,
            now, row.source_url, row.review_note, admin.id, now, now, existing.id,
          ],
        );
      } else {
        insert('organization', {
          ...row,
          created_by: admin.id,
          created_at: now,
        });
      }
    }
  });

  rebuildSearchIndex();

  for (const [idText, data] of Object.entries(PROJECT_UPDATES)) {
    const project = get('SELECT id, name FROM project WHERE id = ?', [Number(idText)]);
    if (project) {
      writeAudit(admin, 'update', 'project', project.id, project.name, '国赛主展示项目补录：补齐长文、保护单位与官方来源', '');
    }
  }
  for (const item of ORGANIZATIONS) {
    const org = get('SELECT id, name FROM organization WHERE code = ?', [item.code]);
    if (org) {
      writeAudit(admin, 'update', 'organization', org.id, org.name, '国赛探访机构核验：公开信息入库并标记已核实', '');
    }
  }

  console.log(`已补录 ${Object.keys(PROJECT_UPDATES).length} 个项目，${ORGANIZATIONS.length} 家探访机构，并新增机构类型字典“专题博物馆”。首页精选已收敛为 ${SHOWCASE_FEATURED_IDS.size} 项。`);
}

runSafely();
