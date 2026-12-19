import { normalizeLanguage } from "./translations";

export const ONBOARDING_DOMAIN_ORDER = ["recipe", "tech", "video", "place", "product"];

const SAMPLES_BY_LANG = {
  en: {
    recipe: {
      domain: "recipe",
      domainLabelKey: "summary.typeRecipe",
      title: "15-Minute Garlic Butter Udon",
      sourceHost: "cooking-journal.example",
      tags: ["Recipe", "Noodles", "QuickMeal"],
      fullSummary: `[About]
Rich seared udon tossed with browned garlic butter, soy sauce, and a glossy egg yolk finish in 15 minutes.

[Ingredients]
- Frozen udon noodles: 1 pack
- Unsalted butter: 1.5 tbsp
- Minced garlic: 1 tbsp
- Soy sauce: 1 tbsp

[Instructions]
1. Simmer udon in hot water for 60 seconds and drain well.
2. Brown garlic gently in butter, toss noodles with soy sauce, and top with egg yolk.`,
    },
    tech: {
      domain: "tech",
      domainLabelKey: "summary.typeTech",
      title: "Zero-Wait Local Cache & Delta Sync",
      sourceHost: "engineering.example",
      tags: ["Architecture", "OfflineFirst", "Sync"],
      fullSummary: `[Core Problem]
Fetching an entire user archive on every launch slows startup and multiplies database read costs as collections grow.

[Solution & Architecture]
Seed UI instantly from IndexedDB persistent cache, then subscribe only to documents updated since the last sync watermark.

[Key Takeaways]
- Keep full-text search and duplicate URL checks functional offline
- Reconcile server document count in the background once per session

[Verdict]
Cold-start reads drop sharply while keeping instant local-first responsiveness.`,
    },
    video: {
      domain: "video",
      domainLabelKey: "summary.typeVideo",
      title: "Designing Calm Productivity Tools",
      sourceHost: "youtube.com",
      tags: ["YouTube", "Design", "UX"],
      fullSummary: `[Key Takeaways]
- Prioritize capture speed under one second before heavy processing
- Replace generic link previews with domain-tailored structured cards
- Keep editorial typography readable without visual clutter

[Timeline]
- [01:15] Why mobile share extensions fail when waiting on AI
- [04:30] Structuring recipes, tech docs, and product specs automatically
- [08:12] Reducing cognitive load with quiet surfaces and clear hierarchy

[Core Insight]
Great personal archives get out of the way during capture and stay scannable months later.`,
    },
    place: {
      domain: "place",
      domainLabelKey: "summary.typePlace",
      title: "Seongsu Pour-Over Roastery",
      sourceHost: "city-guide.example",
      tags: ["Cafe", "Coffee", "Seoul"],
      fullSummary: `[Overview]
Quiet sunlit roastery tucked down a brick alley, known for single-origin filter flights and calm reading tables.

[Location & Highlights]
- 6-minute walk from Exit 3, spacious counter seating with power outlets
- Weekday mornings are quietest for focused reading

[Recommendations & Tips]
- Washed Ethiopian pour-over paired with warm sesame financiers`,
    },
    product: {
      domain: "product",
      domainLabelKey: "summary.typeProduct",
      title: "Compact E-Ink Reader Field Review",
      sourceHost: "gear-review.example",
      tags: ["Hardware", "Reading", "Review"],
      fullSummary: `[Product Overview]
Pocket-sized 6-inch glare-free reader built for long-form articles, saved newsletters, and commute reading.

[Key Specs & Features]
- 300 PPI matte display with warm/cool frontlight adjustment
- 32 GB storage and multi-week battery life over USB-C

[Pros]
- Crisp serif typography in direct sunlight with zero eye strain

[Cons & Caveats]
- Not suited for color magazines or rapid video playback`,
    },
  },
  ko: {
    recipe: {
      domain: "recipe",
      domainLabelKey: "summary.typeRecipe",
      title: "15분 갈릭 버터 볶음 우동",
      sourceHost: "cooking-journal.example",
      tags: ["레시피", "면요리", "초간단"],
      fullSummary: `[요리 소개]
노릇하게 볶은 마늘 버터와 간장 감칠맛이 우동 면에 쏙 배어드는 15분 한 그릇 레시피입니다.

[재료]
- 냉동 우동 사리: 1개
- 무염 버터: 1.5큰술
- 다진 마늘: 1큰술
- 진간장: 1큰술

[만드는 법]
1. 끓는 물에 우동 면을 60초만 데쳐 물기를 빼 둡니다.
2. 약불에서 버터와 마늘 향을 낸 뒤 면과 간장을 넣어 볶고 노른자를 올립니다.`,
    },
    tech: {
      domain: "tech",
      domainLabelKey: "summary.typeTech",
      title: "로컬 캐시와 증분 동기화 아키텍처",
      sourceHost: "engineering.example",
      tags: ["아키텍처", "캐싱", "최적화"],
      fullSummary: `[핵심 문제]
앱을 열 때마다 전체 문서를 매번 새로 구독하면 초기 로딩이 느려지고 읽기 과금이 급증합니다.

[해결책·아키텍처]
IndexedDB 영속 캐시로 목록을 즉시 표시하고, 마지막 동기화 시각 이후 변경된 문서(updatedAt)만 증분 구독합니다.

[핵심 포인트]
- 중복 URL 검사·태그 집계·타임캡슐을 기존처럼 전체 기준으로 유지
- 백그라운드 카운트 대조로 다른 기기 삭제분까지 안전하게 보정

[한 줄 평]
체감 로딩은 즉시 수준으로 끌어올리면서 Firestore 읽기 비용을 크게 절감할 수 있습니다.`,
    },
    video: {
      domain: "video",
      domainLabelKey: "summary.typeVideo",
      title: "모바일 스크랩 UX를 가볍게 만드는 법",
      sourceHost: "youtube.com",
      tags: ["YouTube", "UX", "프로덕트"],
      fullSummary: `[3줄 핵심 요약]
- 공유 시트에서는 1초 내 저장 완료 후 바로 원래 앱으로 복귀시켜야 합니다
- 도메인 특성에 맞는 템플릿 요약이 일반 텍스트보다 재열람률이 높습니다
- 차분한 서체와 여백이 아카이브 가독성을 좌우합니다

[타임라인 요약]
- [01:15] 동기식 AI 대기 파이프라인이 모바일에서 실패하는 이유
- [04:30] 레시피·기술·영상·장소·제품 자동 구조화 기준
- [08:12] 타임스탬프와 체크리스트로 다시 쓰는 스크랩 경험

[핵심 인사이트]
저장 순간은 가장 빠르게, 다시 꺼내 볼 때는 한눈에 읽히도록 설계하는 것이 핵심입니다.`,
    },
    place: {
      domain: "place",
      domainLabelKey: "summary.typePlace",
      title: "성수 브릭 로스터리 카페",
      sourceHost: "city-guide.example",
      tags: ["카페", "핸드드립", "성수"],
      fullSummary: `[장소 소개]
붉은 벽돌 골목 안쪽에 자리한 채광 좋은 스페셜티 브루잉 바입니다.

[위치·특징]
- 성수역 3번 출구 도보 6분, 1인 독서 테이블과 콘센트 구비
- 평일 오전 방문 시 한적하게 작업하기 좋은 분위기

[추천 메뉴·팁]
- 워시드 에티오피아 필터 커피와 흑임자 휘낭시에 조합 추천`,
    },
    product: {
      domain: "product",
      domainLabelKey: "summary.typeProduct",
      title: "포켓 6인치 전자책 리더기 실사용기",
      sourceHost: "gear-review.example",
      tags: ["리뷰", "이북리더", "가젯"],
      fullSummary: `[제품 요약]
저장해 둔 긴 아티클과 뉴스레터를 눈 피로 없이 읽기 좋은 6인치 휴대용 E-Ink 리더기입니다.

[핵심 스펙·특징]
- 300 PPI 논글레어 패널 및 색온도 조절 프론트라이트
- 32GB 저장 공간, USB-C 충전으로 수 주간 사용 가능

[장점]
- 야외 직사광선 아래에서도 종이책처럼 선명한 가독성

[단점·주의점]
- 컬러 잡지나 빠른 영상 재생 용도로는 적합하지 않음`,
    },
  },
  ja: {
    recipe: {
      domain: "recipe",
      domainLabelKey: "summary.typeRecipe",
      title: "15分ガーリックバター醤油うどん",
      sourceHost: "cooking-journal.example",
      tags: ["レシピ", "うどん", "時短"],
      fullSummary: `[料理紹介]
香ばしいニンニクバターと醤油の旨みがもちもちのうどんに絡む、15分で作れる一皿です。

[材料]
- 冷凍うどん: 1玉
- 無塩バター: 大さじ1.5
- おろしニンニク: 大さじ1
- 醤油: 大さじ1

[作り方]
1. うどんは熱湯で60秒ほどさっと茹でて水気を切ります。
2. 弱火のバターでニンニクの香りを出し、うどんと醤油を絡めて卵黄をのせます。`,
    },
    tech: {
      domain: "tech",
      domainLabelKey: "summary.typeTech",
      title: "ローカルキャッシュと差分同期設計",
      sourceHost: "engineering.example",
      tags: ["設計", "オフライン", "同期"],
      fullSummary: `[核心課題]
起動のたびに全スクラップを取得すると初期表示が遅くなり、読み取りコストが増大します。

[解決策・アーキテクチャ]
IndexedDBの永続キャッシュから即座に描画し、最終同期時刻以降の更新分（updatedAt）だけを差分購読します。

[重要ポイント]
- 重複URL判定やタグ集計を全件ベースのまま高速維持
- セッションごとの件数照合で他端末での削除も安全に反映

[一言評価]
ローカルファーストの体感速度とFirestoreのコスト最適化を両立できます。`,
    },
    video: {
      domain: "video",
      domainLabelKey: "summary.typeVideo",
      title: "快適なモバイル保存体験の作り方",
      sourceHost: "youtube.com",
      tags: ["YouTube", "UX", "設計"],
      fullSummary: `[3行要点]
- 共有シートは1秒以内に保存を完了して元のアプリへ戻すべきです
- ドメイン別の構造化サマリーが後から見返す価値を高めます
- 落ち着いたタイポグラフィと余白が読みやすさを支えます

[タイムライン要約]
- [01:15] AI処理待ちがモバイル共有で破綻する理由
- [04:30] レシピ・技術・動画・スポット・製品の自動テンプレート化
- [08:12] タイムスタンプとチェックリストで再訪率を上げる工夫

[核心インサイト]
保存は一瞬で、見返すときは構造化して一目で把握できる設計が鍵です。`,
    },
    place: {
      domain: "place",
      domainLabelKey: "summary.typePlace",
      title: "清澄白河ロースタリーカフェ",
      sourceHost: "city-guide.example",
      tags: ["カフェ", "珈琲", "東京"],
      fullSummary: `[スポット紹介]
レンガ造りの路地に佇む、自然光が心地よいハンドドリップ専門のロースタリーです。

[場所・特徴]
- 清澄白河駅から徒歩6分、読書向けのカウンター席と電源あり
- 平日の午前中は静かで落ち着いて過ごせます

[おすすめ・ヒント]
- エチオピアの浅煎りドリップと胡麻フィナンシェのペアリング`,
    },
    product: {
      domain: "product",
      domainLabelKey: "summary.typeProduct",
      title: "6インチ小型E-Inkリーダー使用レビュー",
      sourceHost: "gear-review.example",
      tags: ["ガジェット", "読書", "レビュー"],
      fullSummary: `[製品概要]
保存した技術記事やニュースレターを目の疲れを抑えて読めるポケットサイズのE-Ink端末です。

[主なスペック・特徴]
- 300 PPI反射防止ディスプレイと色温度調整フロントライト
- 32GB容量、USB-C充電で数週間のバッテリー持ち

[メリット]
- 屋外の強い日差しの下でも紙のようにくっきり読める視認性

[デメリット・注意点]
- カラー雑誌や動画視聴などの用途には不向き`,
    },
  },
  zh: {
    recipe: {
      domain: "recipe",
      domainLabelKey: "summary.typeRecipe",
      title: "15分钟蒜香黄油乌冬面",
      sourceHost: "cooking-journal.example",
      tags: ["食谱", "面食", "快手菜"],
      fullSummary: `[菜品介绍]
焦香蒜末黄油搭配酱油提鲜，15分钟就能完成的浓郁弹滑乌冬面。

[食材]
- 冷冻乌冬面: 1份
- 无盐黄油: 1.5大勺
- 蒜末: 1大勺
- 生抽: 1大勺

[制作步骤]
1. 乌冬面沸水烫60秒捞出沥干备用。
2. 小火融化黄油炒香蒜末，放入面条和生抽拌匀，最后放上蛋黄。`,
    },
    tech: {
      domain: "tech",
      domainLabelKey: "summary.typeTech",
      title: "本地持久化缓存与增量同步架构",
      sourceHost: "engineering.example",
      tags: ["架构", "离线缓存", "优化"],
      fullSummary: `[核心问题]
每次打开应用都全量拉取全部收藏记录，会导致首屏变慢并成倍增加数据库读取费用。

[解决方案与架构]
先从 IndexedDB 持久化缓存秒开列表，再仅针对上次同步时间之后变更的文档（updatedAt）建立增量监听。

[核心要点]
- 在离线与增量模式下依然完整保留查重与标签统计
- 后台按会话对比文档总数，安全同步其他设备的删除操作

[一句话总结]
兼顾本地优先的秒开体验与极低的云端数据库读取开销。`,
    },
    video: {
      domain: "video",
      domainLabelKey: "summary.typeVideo",
      title: "如何打造零等待的移动端收藏体验",
      sourceHost: "youtube.com",
      tags: ["YouTube", "UX", "产品设计"],
      fullSummary: `[三点核心摘要]
- 系统分享面板必须在1秒内完成入库并让用户回到原应用
- 针对不同内容类型的结构化卡片比纯文本更便于回顾
- 克制的排版与留白能显著提升长文与笔记的阅读效率

[时间线摘要]
- [01:15] 为什么同步等待 AI 分析在移动端分享中容易中断
- [04:30] 自动识别菜谱、技术文档、视频、探店与好物规格
- [08:12] 用时间轴胶囊与食材清单激活收藏内容

[核心洞见]
收藏动作要做到无感极速，日后回顾则要结构清晰、一目了然。`,
    },
    place: {
      domain: "place",
      domainLabelKey: "summary.typePlace",
      title: "红砖巷手冲精品咖啡馆",
      sourceHost: "city-guide.example",
      tags: ["咖啡", "探店", "阅读空间"],
      fullSummary: `[地点介绍]
藏在安静红砖小巷里的自然采光烘焙咖啡馆，适合安静阅读与手冲品鉴。

[位置与特色]
- 地铁3号口步行6分钟可达，吧台与长桌配有电源插座
- 工作日上午人少安静，适合专注阅读与整理笔记

[推荐与贴士]
- 推荐水洗耶加雪菲手冲搭配现烤黑芝麻费南雪`,
    },
    product: {
      domain: "product",
      domainLabelKey: "summary.typeProduct",
      title: "6英寸便携墨水屏阅读器体验评测",
      sourceHost: "gear-review.example",
      tags: ["数码", "阅读器", "评测"],
      fullSummary: `[产品概述]
专为长文章、订阅简报与通勤阅读打造的轻量级 6 英寸护眼墨水屏设备。

[核心规格与特点]
- 300 PPI 防眩光屏幕，支持冷暖双色温前光调节
- 32GB 存储空间，USB-C 充电可持续使用数周

[优点]
- 户外强光下依然像纸质书一样清晰且不伤眼

[缺点与注意事项]
- 不适合彩色杂志排版或高频视频播放场景`,
    },
  },
};

const ASK_BY_LANG = {
  en: {
    question: "Did I save anything I can cook in 15 minutes?",
    answer:
      "Yes — your 15-Minute Garlic Butter Udon. You need frozen udon, unsalted butter, minced garlic, and soy sauce. Simmer the noodles for 60 seconds, brown the garlic in butter, then toss everything together.",
  },
  ko: {
    question: "저장한 것 중에 15분 안에 만들 수 있는 저녁 메뉴 있었어?",
    answer:
      "‘15분 갈릭 버터 볶음 우동’을 저장해 두셨습니다. 냉동 우동, 무염 버터, 다진 마늘, 진간장이 필요합니다. 면을 60초 데친 뒤, 버터에 마늘 향을 내고 간장과 함께 볶으면 됩니다.",
  },
  ja: {
    question: "保存した中に、15分で作れる夕食はあった？",
    answer:
      "「15分ガーリックバター醤油うどん」が保存されています。冷凍うどんをさっとゆで、バターでにんにくの香りを出してから、しょうゆと一緒に炒めれば完成です。",
  },
  zh: {
    question: "我收藏过 15 分钟就能做好的晚餐吗？",
    answer:
      "你收藏了“15分钟蒜香黄油乌冬面”。先把冷冻乌冬面快速焯水，再用黄油炒香蒜末，最后加入面和酱油翻炒即可。",
  },
};

export const getOnboardingSamples = (language) => {
  const normalized = normalizeLanguage(language);
  return SAMPLES_BY_LANG[normalized] || SAMPLES_BY_LANG.en;
};

/** 보관함 질문 예시. 답변의 출처는 같은 언어의 레시피 예시입니다. */
export const getOnboardingAskSample = (language) => {
  const normalized = normalizeLanguage(language);
  return {
    ...(ASK_BY_LANG[normalized] || ASK_BY_LANG.en),
    source: getOnboardingSamples(normalized).recipe,
  };
};
