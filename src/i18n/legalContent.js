import { normalizeLanguage } from "./translations";

export const LEGAL_EFFECTIVE_DATE = "2026-12-15";

const LEGAL_DOCUMENTS = {
  en: {
    terms: {
      title: "Terms of Service",
      subtitle: "Oh My Scrap — Personal Link & AI Summary Archive",
      updatedLabel: `Effective Date: ${LEGAL_EFFECTIVE_DATE}`,
      sections: [
        {
          heading: "1. Service Overview",
          paragraphs: [
            "Oh My Scrap is a personal web bookmarking and AI-assisted knowledge archive service. You can save web links and YouTube URLs, generate structured summaries, organize tags, add personal notes, and search your saved archive.",
            "Oh My Scrap is NOT a media downloader, video file host, or content redistribution tool. Saved items remain personal bookmarks linked to their original sources.",
          ],
        },
        {
          heading: "2. User Responsibilities & Copyright",
          paragraphs: [
            "You are solely responsible for the URLs, notes, and profile content you store in your account. Only save links and excerpts that you are lawfully permitted to access.",
            "All trademarks, articles, videos, and media referenced by saved URLs remain the property of their respective copyright holders.",
          ],
        },
        {
          heading: "3. AI-Generated Content Disclaimer",
          paragraphs: [
            "Summaries, tags, content classifications, and Ask AI answers are generated automatically using Google Gemini AI based on extracted page text, video transcripts, or video streams.",
            "AI outputs may contain inaccuracies, omissions, or misinterpretations. Always verify important details against the original source page before relying on them for critical decisions.",
          ],
        },
        {
          heading: "4. Daily Usage Limits & Service Plans",
          paragraphs: [
            "To ensure stable service and control AI processing costs, Oh My Scrap enforces per-user daily limits and per-minute rate limits on AI analysis, YouTube multimodal video analysis, and Ask AI queries.",
            "Available plans, daily quota allowances, and pricing tiers may be updated with prior notice as the service evolves.",
          ],
        },
        {
          heading: "5. Prohibited Conduct",
          paragraphs: [
            "You may not use automated scripts to abuse AI quotas, circumvent rate limits or authentication checks, probe internal infrastructure, or attempt unauthorized access to another user's archive.",
            "Accounts engaging in abusive or automated scraping behavior may be suspended or terminated without prior notice.",
          ],
        },
        {
          heading: "6. Account Termination & Deletion",
          paragraphs: [
            "You can permanently delete your account and all stored archive data at any time from your Profile settings inside the app. Once confirmed, your scraps, user profile, and quota records are deleted immediately.",
            "If you hold an active subscription through Apple App Store or Google Play in the future, deleting your app account does not automatically cancel store billing; you must cancel recurring billing directly in your store subscription settings.",
          ],
        },
        {
          heading: "7. Contact",
          paragraphs: [
            "For support, legal inquiries, or copyright concerns, please contact moarbit.dev@gmail.com.",
          ],
        },
      ],
    },
    privacy: {
      title: "Privacy Policy",
      subtitle: "How Oh My Scrap collects, uses, and deletes your data",
      updatedLabel: `Effective Date: ${LEGAL_EFFECTIVE_DATE}`,
      sections: [
        {
          heading: "1. Information We Collect",
          paragraphs: [
            "Account Information: When you sign in with Google, we receive your Firebase user ID (UID), email address, and default display name.",
            "Profile & Preferences: Display name, optional uploaded profile image (compressed and stored as a Data URL), interface language, and AI preference toggle.",
            "Archive Data: URLs you save, extracted titles/thumbnails, AI summaries, tags, personal notes, pin/read states, and recipe checklist progress.",
          ],
        },
        {
          heading: "2. Third-Party AI Processing (Google Gemini API)",
          paragraphs: [
            "When you enable AI analysis or use Ask AI, the extracted webpage text, YouTube URL or transcript, relevant archive excerpts, and your question are transmitted securely through our Cloudflare Workers proxy (api.ohmyscrap.app) to the Google Gemini API solely to generate your requested summary or answer.",
            "You may turn AI analysis OFF at any time in the Add Scrap or Re-analyze dialog to save links using basic metadata without sending page content to Gemini AI.",
          ],
        },
        {
          heading: "3. Data Storage & Infrastructure",
          paragraphs: [
            "Authentication is managed by Firebase Authentication. Your user settings and saved scraps are stored in Google Cloud Firestore (asia-northeast3 region) with strict owner-only access rules.",
            "Our Cloudflare Workers proxy temporarily caches publicly fetched webpage HTML/transcripts at the edge to improve speed and maintains minimal daily AI usage counters per user ID for quota enforcement.",
          ],
        },
        {
          heading: "4. Data Retention & In-App Deletion",
          paragraphs: [
            "We retain your saved scraps and profile data for as long as your account remains active.",
            "You can delete individual scraps at any time, or permanently delete your entire account (including all scraps, user profile document, AI quota counters, and Firebase Auth credentials) directly inside Profile → Delete Account.",
          ],
        },
        {
          heading: "5. Contact",
          paragraphs: [
            "If you have any questions about this Privacy Policy or data deletion requests, contact moarbit.dev@gmail.com.",
          ],
        },
      ],
    },
  },
  ko: {
    terms: {
      title: "이용약관",
      subtitle: "Oh My Scrap — 개인 링크 및 AI 요약 아카이브 서비스",
      updatedLabel: `시행일: ${LEGAL_EFFECTIVE_DATE}`,
      sections: [
        {
          heading: "1. 서비스 개요",
          paragraphs: [
            "Oh My Scrap은 웹페이지 및 YouTube 링크를 저장하고, AI 기반 구조화 요약·태그 정리·개인 메모·보관함 검색 기능을 제공하는 개인 지식 아카이브 서비스입니다.",
            "본 서비스는 영상·웹페이지 파일의 다운로드, 복제 또는 재배포 도구가 아니며, 저장된 항목은 원문 출처로 연결되는 개인 북마크로만 관리됩니다.",
          ],
        },
        {
          heading: "2. 이용자의 책임 및 저작권",
          paragraphs: [
            "이용자는 계정에 저장하는 URL, 메모, 프로필 정보에 대한 책임을 부담하며, 적법하게 열람 가능한 링크만 저장해야 합니다.",
            "저장된 링크가 가리키는 원문 기사, 영상, 이미지 및 상표에 대한 모든 권리는 각 원저작권자에게 귀속됩니다.",
          ],
        },
        {
          heading: "3. AI 생성 콘텐츠 면책",
          paragraphs: [
            "요약, 태그, 콘텐츠 유형 분류 및 Ask AI 답변은 추출된 본문 텍스트, 영상 자막 또는 영상 스트림을 바탕으로 Google Gemini AI가 자동 생성합니다.",
            "AI가 생성한 결과에는 부정확하거나 누락된 정보가 포함될 수 있으므로, 중요한 판단 전에는 반드시 원문 페이지를 직접 확인하시기 바랍니다.",
          ],
        },
        {
          heading: "4. 일일 AI 사용 한도 및 요금제",
          paragraphs: [
            "안정적인 서비스 운영과 AI 처리 비용 관리를 위해 AI 스크랩 분석, YouTube 영상 멀티모달 분석 및 Ask AI 질의응답에는 사용자별 일일 횟수 제한과 분당 요청 제한이 적용됩니다.",
            "서비스 운영 정책에 따라 제공 플랜, 일일 한도 및 유료 전환 기준은 사전 안내 후 변경될 수 있습니다.",
          ],
        },
        {
          heading: "5. 금지 행위",
          paragraphs: [
            "자동화 스크립트를 통한 AI 쿼터 남용, 속도 제한 또는 인증·보안 경계 우회, 비정상적인 프록시 호출, 타인의 데이터에 대한 무단 접근 시도는 금지됩니다.",
            "부정 이용이 확인된 계정은 사전 통지 없이 이용이 제한되거나 삭제될 수 있습니다.",
          ],
        },
        {
          heading: "6. 회원 탈퇴 및 계정 삭제",
          paragraphs: [
            "이용자는 앱 내 프로필 설정 화면에서 언제든지 직접 회원 탈퇴를 진행할 수 있으며, 확인 즉시 저장된 모든 스크랩, 프로필 정보 및 AI 사용량 기록이 영구 삭제됩니다.",
            "추후 Apple App Store 또는 Google Play 인앱 정기 구독을 이용하는 경우, 앱 내 계정 탈퇴만으로는 스토어 정기 결제가 자동 해지되지 않으므로 해당 스토어의 구독 관리 메뉴에서 직접 해지해야 합니다.",
          ],
        },
        {
          heading: "7. 문의처",
          paragraphs: [
            "서비스 이용, 약관 및 저작권 관련 문의는 moarbit.dev@gmail.com으로 연락해 주세요.",
          ],
        },
      ],
    },
    privacy: {
      title: "개인정보처리방침",
      subtitle: "Oh My Scrap의 개인정보 수집, 이용 및 파기 안내",
      updatedLabel: `시행일: ${LEGAL_EFFECTIVE_DATE}`,
      sections: [
        {
          heading: "1. 수집하는 정보",
          paragraphs: [
            "계정 정보: Google 로그인 시 Firebase 사용자 식별자(UID), 이메일 주소, 기본 표시 이름을 수집합니다.",
            "프로필 및 설정 정보: 사용자가 설정한 표시 이름, 프로필 사진(브라우저에서 정사각형으로 압축된 Data URL), 앱 언어 설정 및 AI 사용 여부 설정.",
            "보관함 데이터: 저장한 URL, 추출된 제목·썸네일, AI 요약 내용, 태그, 개인 메모, 핀/읽음 상태 및 레시피 체크리스트 기록.",
          ],
        },
        {
          heading: "2. 제3자 AI 처리(Google Gemini API) 안내",
          paragraphs: [
            "사용자가 AI 요약 분석 또는 Ask AI 기능을 사용할 때, 추출된 웹페이지 본문, YouTube URL 또는 자막, 보관함 요약 발췌문 및 질문 내용은 Cloudflare Workers 프록시(api.ohmyscrap.app)를 거쳐 Google Gemini API로 전송됩니다.",
            "전송된 데이터는 요청한 요약 및 답변 생성 목적으로만 처리되며, 스크랩 추가/재분석 창에서 AI 스위치를 OFF로 전환하면 Gemini AI로 본문을 전송하지 않고 기본 링크 정보만 저장할 수 있습니다.",
          ],
        },
        {
          heading: "3. 보관 위치 및 보안 인프라",
          paragraphs: [
            "인증은 Firebase Authentication으로 처리되며, 사용자 설정과 스크랩 데이터는 소유자 본인만 접근 가능한 보안 규칙이 적용된 Cloud Firestore(asia-northeast3 서울 리전)에 저장됩니다.",
            "Cloudflare Workers 프록시는 응답 속도 개선을 위해 공개 웹페이지 HTML/자막을 단기 엣지 캐시할 수 있으며, 일일 AI 한도 및 속도 제한 적용을 위해 사용자 UID 기준 사용량 카운터를 관리합니다.",
          ],
        },
        {
          heading: "4. 보유 기간 및 즉시 삭제(인앱 탈퇴)",
          paragraphs: [
            "수집된 정보는 계정이 유지되는 동안 보관되며, 개별 스크랩은 언제든 즉시 삭제할 수 있습니다.",
            "앱 내 '프로필 수정 → 계정 삭제'를 실행하면 본인 재인증 후 모든 스크랩 문서, 사용자 프로필 문서, AI 쿼터 카운터 및 Firebase 인증 계정이 지체 없이 영구 삭제됩니다.",
          ],
        },
        {
          heading: "5. 문의처",
          paragraphs: [
            "개인정보 보호 및 계정 삭제 관련 문의는 moarbit.dev@gmail.com으로 연락해 주세요.",
          ],
        },
      ],
    },
  },
  ja: {
    terms: {
      title: "利用規約",
      subtitle: "Oh My Scrap — 個人リンク・AI 要約アーカイブ",
      updatedLabel: `発効日: ${LEGAL_EFFECTIVE_DATE}`,
      sections: [
        {
          heading: "1. サービス概要",
          paragraphs: [
            "Oh My Scrap は、ウェブリンクや YouTube URL を保存し、AI による構造化要約・タグ整理・個人メモ・アーカイブ検索を提供する個人向け知識アーカイブサービスです。",
            "本サービスは動画やウェブページのダウンロード、複製、再配布を行うものではなく、保存された項目は元ページへの個人ブックマークとして管理されます。",
          ],
        },
        {
          heading: "2. ユーザーの責任と著作権",
          paragraphs: [
            "ユーザーは自身のアカウントに保存する URL、メモ、プロフィール情報について一切の責任を負い、適法に閲覧可能なリンクのみを保存するものとします。",
            "保存されたリンク先の記事、動画、画像、商標に関する権利は各権利者に帰属します。",
          ],
        },
        {
          heading: "3. AI 生成コンテンツに関する免責",
          paragraphs: [
            "要約、タグ、コンテンツ種別判定、および Ask AI の回答は、抽出された本文・字幕・動画ストリームをもとに Google Gemini AI によって自動生成されます。",
            "AI の出力には誤りや欠落が含まれる場合があるため、重要な判断の際は必ず元ページをご確認ください。",
          ],
        },
        {
          heading: "4. 1日あたりの利用上限とプラン",
          paragraphs: [
            "安定したサービス提供と AI コスト管理のため、AI 要約分析、YouTube 動画マルチモーダル分析、Ask AI 質問にはユーザーごとの日次上限および分単位のレート制限が適用されます。",
            "提供プランや日次上限は、事前の告知をもって変更される場合があります。",
          ],
        },
        {
          heading: "5. 禁止事項",
          paragraphs: [
            "自動化スクリプトによる AI クォータの悪用、レート制限や認証チェックの回避、不正アクセス試行などの行為は禁止します。",
          ],
        },
        {
          heading: "6. アカウント削除と解約",
          paragraphs: [
            "アプリ内のプロフィール設定からいつでもアカウントと保存データ一式を即時削除できます。",
            "今後 App Store または Google Play の定期購読を利用される場合、アプリ内でのアカウント削除のみではストア課金は自動解約されませんので、各ストアのサブスクリプション設定からお手続きください。",
          ],
        },
        {
          heading: "7. お問い合わせ",
          paragraphs: [
            "本規約やサービスに関するお問い合わせは moarbit.dev@gmail.com までご連絡ください。",
          ],
        },
      ],
    },
    privacy: {
      title: "プライバシーポリシー",
      subtitle: "Oh My Scrap における個人情報の取り扱いについて",
      updatedLabel: `発効日: ${LEGAL_EFFECTIVE_DATE}`,
      sections: [
        {
          heading: "1. 収集する情報",
          paragraphs: [
            "アカウント情報: Google ログイン時に Firebase ユーザー ID (UID)、メールアドレス、表示名を取得します。",
            "プロフィール・設定情報: 表示名、任意のプロフィール画像（圧縮後の Data URL）、言語設定、AI 分析のオン/オフ設定。",
            "アーカイブデータ: 保存した URL、タイトル・サムネイル、AI 要約、タグ、個人メモ、ピン留め・既読状態、レシピチェックリスト。",
          ],
        },
        {
          heading: "2. 第三者 AI 処理 (Google Gemini API) について",
          paragraphs: [
            "AI 分析または Ask AI を利用する場合、抽出されたウェブページ本文、YouTube URL または字幕、関連スクラップの抜粋、および質問内容が Cloudflare Workers プロキシ (api.ohmyscrap.app) を経由して Google Gemini API へ送信されます。",
            "スクラップ追加・再分析ダイアログで AI を OFF にすると、Gemini API へ本文を送信せず基本情報のみを保存できます。",
          ],
        },
        {
          heading: "3. 保管場所とセキュリティ",
          paragraphs: [
            "認証は Firebase Authentication、データ保存は本人限定アクセスルールを備えた Cloud Firestore (asia-northeast3) を使用しています。",
            "Cloudflare Workers は公開ページ HTML/字幕を短期エッジキャッシュし、日次クォータ管理のために UID 単位の利用回数を保持します。",
          ],
        },
        {
          heading: "4. 保持期間と即時削除",
          paragraphs: [
            "データはアカウントが有効な間保持されます。プロフィール画面の「アカウント削除」を実行すると、再認証後にすべてのスクラップ、ユーザー設定、クォータ記録および認証アカウントが即時に完全削除されます。",
          ],
        },
        {
          heading: "5. お問い合わせ",
          paragraphs: [
            "プライバシーやデータ削除に関するお問い合わせは moarbit.dev@gmail.com までご連絡ください。",
          ],
        },
      ],
    },
  },
  zh: {
    terms: {
      title: "服务条款",
      subtitle: "Oh My Scrap — 个人链接与 AI 摘要收藏夹",
      updatedLabel: `生效日期：${LEGAL_EFFECTIVE_DATE}`,
      sections: [
        {
          heading: "1. 服务说明",
          paragraphs: [
            "Oh My Scrap 是一款个人网页书签与 AI 知识归档应用，支持保存网页链接和 YouTube 视频链接、生成结构化摘要、管理标签、记录个人笔记以及检索收藏内容。",
            "本服务并非视频或网页文件下载、复制或再分发工具，所有收藏条目仅作为指向原始来源的个人书签保存。",
          ],
        },
        {
          heading: "2. 用户责任与版权",
          paragraphs: [
            "您应对自己账号下保存的 URL、笔记和个人资料负责，并仅保存您合法有权访问的内容。",
            "所保存链接指向的文章、视频、图片及商标的版权均归其各自权利人所有。",
          ],
        },
        {
          heading: "3. AI 生成内容免责声明",
          paragraphs: [
            "摘要、标签、内容分类及 Ask AI 回答均由 Google Gemini AI 基于提取的网页正文、视频字幕或视频流自动生成。",
            "AI 输出可能存在不准确或遗漏之处，在做出重要决策前请务必核对原始页面。",
          ],
        },
        {
          heading: "4. 每日使用限额与服务方案",
          paragraphs: [
            "为保障服务稳定性并控制 AI 算力成本，AI 摘要分析、YouTube 视频多模态分析及 Ask AI 问答均设有按用户计算的每日限额与每分钟速率限制。",
            "平台可能根据运营情况在提前通知后调整方案规则及每日限额。",
          ],
        },
        {
          heading: "5. 禁止行为",
          paragraphs: [
            "禁止使用自动化脚本刷取 AI 配额、绕过速率限制或身份验证、探测后台基础设施或未经授权访问他人数据。",
          ],
        },
        {
          heading: "6. 账号注销与数据删除",
          paragraphs: [
            "您可随时在应用内“个人资料”设置中执行账号注销，确认后系统将立即永久删除您的所有收藏、个人设置与配额记录。",
            "如后续通过 Apple App Store 或 Google Play 开通自动续费订阅，仅删除应用账号不会自动取消商店扣费，您需在对应应用商店的订阅设置中手动取消。",
          ],
        },
        {
          heading: "7. 联系方式",
          paragraphs: [
            "如有服务、条款或版权相关问题，请联系 moarbit.dev@gmail.com。",
          ],
        },
      ],
    },
    privacy: {
      title: "隐私政策",
      subtitle: "Oh My Scrap 数据收集、使用与删除说明",
      updatedLabel: `生效日期：${LEGAL_EFFECTIVE_DATE}`,
      sections: [
        {
          heading: "1. 我们收集的信息",
          paragraphs: [
            "账号信息：使用 Google 登录时，我们会获取您的 Firebase 用户 ID (UID)、电子邮箱及默认显示名称。",
            "个人资料与偏好：显示名称、可选上传的头像（裁剪压缩后的 Data URL）、界面语言及 AI 开关设置。",
            "收藏数据：您保存的 URL、抓取的标题与缩略图、AI 摘要、标签、个人笔记、置顶/已读状态以及食谱清单勾选状态。",
          ],
        },
        {
          heading: "2. 第三方 AI 处理说明 (Google Gemini API)",
          paragraphs: [
            "当您使用 AI 摘要分析或 Ask AI 功能时，提取的网页正文、YouTube 链接或字幕、相关收藏摘要片段及您的提问将通过 Cloudflare Workers 代理 (api.ohmyscrap.app) 安全发送至 Google Gemini API，仅用于生成您请求的摘要或回答。",
            "您可随时在添加或重新分析弹窗中关闭 AI 开关，仅保存基础链接信息而不向 Gemini AI 发送内容。",
          ],
        },
        {
          heading: "3. 数据存储与安全",
          paragraphs: [
            "身份认证由 Firebase Authentication 提供，您的设置与收藏数据保存在受严格仅限本人访问规则保护的 Cloud Firestore（asia-northeast3 区域）中。",
            "Cloudflare Workers 会在边缘短期缓存公开网页 HTML/字幕以提升速度，并按 UID 维护每日 AI 用量计数以执行限额控制。",
          ],
        },
        {
          heading: "4. 数据保留与即时删除",
          paragraphs: [
            "我们仅在您的账号有效期间保留相关数据。您可随时删除单条收藏，或在“编辑个人资料 → 删除账号”中完成重新验证后立即永久删除全部收藏、用户文档、配额计数及认证账号。",
          ],
        },
        {
          heading: "5. 联系方式",
          paragraphs: [
            "如对本隐私政策或数据删除有任何疑问，请联系 moarbit.dev@gmail.com。",
          ],
        },
      ],
    },
  },
};

export const getLegalDocument = (docType, language = "en") => {
  const normalizedLang = normalizeLanguage(language);
  const key = docType === "terms" ? "terms" : "privacy";
  const langDocs = LEGAL_DOCUMENTS[normalizedLang] || LEGAL_DOCUMENTS.en;
  return langDocs[key] || LEGAL_DOCUMENTS.en[key];
};
