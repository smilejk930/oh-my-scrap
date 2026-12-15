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
            "Summaries, tags, content classifications, and Ask AI answers are generated automatically using Google Gemini AI based on extracted page text, official video metadata/descriptions, or video streams.",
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
            "For support, legal inquiries, or copyright concerns, please contact support@ohmyscrap.app.",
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
            "When you enable AI analysis or use Ask AI, the extracted webpage text, YouTube URL or official video metadata/description, relevant archive excerpts, and your question are transmitted securely through our Cloudflare Workers proxy (api.ohmyscrap.app) to the Google Gemini API solely to generate your requested summary or answer.",
            "You may turn AI analysis OFF at any time in the Add Scrap or Re-analyze dialog to save links using basic metadata without sending page content to Gemini AI.",
          ],
        },
        {
          heading: "3. Data Storage & Infrastructure",
          paragraphs: [
            "Authentication is managed by Firebase Authentication. Your user settings and saved scraps are stored in Google Cloud Firestore (asia-northeast3 region) with strict owner-only access rules.",
            "Fetched webpage HTML is processed in memory and discarded immediately after generating your summary—it is not stored permanently or placed in a shared public edge cache (we only retain per-site robots.txt policies, short-lived block statuses, and per-UID daily AI usage counters).",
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
            "If you have any questions about this Privacy Policy or data deletion requests, contact support@ohmyscrap.app.",
          ],
        },
      ],
    },
    bot: {
      title: "Crawler & Bot Policy",
      subtitle: "How OhMyScrapBot operates and how publishers can opt out",
      updatedLabel: `Effective Date: ${LEGAL_EFFECTIVE_DATE}`,
      sections: [
        {
          heading: "1. User-Triggered Fetcher Identity",
          paragraphs: [
            "OhMyScrapBot/1.0 (+https://ohmyscrap.app/bot) is NOT an autonomous bulk web crawler, search indexer, or AI model training scraper.",
            "It fetches a single publicly accessible URL once—and only when a signed-in user explicitly requests to save and summarize that link in their private bookmark archive.",
          ],
        },
        {
          heading: "2. Zero Source Retention & Attribution",
          paragraphs: [
            "Extracted webpage HTML is processed transiently in server memory solely to create a concise structured summary and is discarded immediately afterward. We do not archive, cache, or redistribute full source HTML.",
            "Every saved item stays isolated in the requesting user's private account and links directly back to the original publisher page.",
          ],
        },
        {
          heading: "3. How to Block or Opt Out",
          paragraphs: [
            "OhMyScrapBot strictly honors robots.txt rules for both User-agent: OhMyScrapBot and User-agent: *. To disallow fetching via robots.txt, add:",
            "We also honor HTTP X-Robots-Tag (noai, noimageai, nosnippet, none, max-snippet:0), W3C TDM-Reservation: 1, and HTML <meta name=\"robots\" content=\"noai\"> directives by skipping AI text processing.",
            "Publishers or copyright holders may also request immediate domain-wide opt-out at any time by emailing support@ohmyscrap.app.",
          ],
          codeBlock: "User-agent: OhMyScrapBot\nDisallow: /",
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
            "요약, 태그, 콘텐츠 유형 분류 및 Ask AI 답변은 추출된 본문 텍스트, 공식 영상 메타데이터·설명 또는 영상 스트림을 바탕으로 Google Gemini AI가 자동 생성합니다.",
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
            "서비스 이용, 약관 및 저작권 관련 문의는 support@ohmyscrap.app으로 연락해 주세요.",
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
            "사용자가 AI 요약 분석 또는 Ask AI 기능을 사용할 때, 추출된 웹페이지 본문, YouTube URL 또는 공식 영상 메타데이터·설명, 보관함 요약 발췌문 및 질문 내용은 Cloudflare Workers 프록시(api.ohmyscrap.app)를 거쳐 Google Gemini API로 전송됩니다.",
            "전송된 데이터는 요청한 요약 및 답변 생성 목적으로만 처리되며, 스크랩 추가/재분석 창에서 AI 스위치를 OFF로 전환하면 Gemini AI로 본문을 전송하지 않고 기본 링크 정보만 저장할 수 있습니다.",
          ],
        },
        {
          heading: "3. 보관 위치 및 보안 인프라",
          paragraphs: [
            "인증은 Firebase Authentication으로 처리되며, 사용자 설정과 스크랩 데이터는 소유자 본인만 접근 가능한 보안 규칙이 적용된 Cloud Firestore(asia-northeast3 서울 리전)에 저장됩니다.",
            "수집한 웹페이지 원문 HTML은 요약 생성 직후 서버 메모리에서 즉시 파기하며 별도 저장하거나 공용 엣지 캐시에 보관하지 않습니다(단, 사이트별 robots.txt 정책과 단기 차단 상태, UID별 일일 AI 사용량 카운터만 유지합니다).",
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
            "개인정보 보호 및 계정 삭제 관련 문의는 support@ohmyscrap.app으로 연락해 주세요.",
          ],
        },
      ],
    },
    bot: {
      title: "수집 봇 운영 정책 (Bot Policy)",
      subtitle: "OhMyScrapBot의 동작 방식 및 사이트 운영자 수집 거부 안내",
      updatedLabel: `시행일: ${LEGAL_EFFECTIVE_DATE}`,
      sections: [
        {
          heading: "1. 사용자 요청 대행 페처(User-Triggered Fetcher)",
          paragraphs: [
            "OhMyScrapBot/1.0 (+https://ohmyscrap.app/bot)은 웹을 자동으로 대량 크롤링하거나 검색 색인·AI 학습 데이터를 수집하는 크롤러가 아닙니다.",
            "로그인한 사용자가 자신의 비공개 보관함에 특정 URL을 직접 저장·요약하도록 요청한 경우에만 해당 공개 URL을 1회 조회합니다.",
          ],
        },
        {
          heading: "2. 원문 미보관·미캐싱·출처 링크 원칙",
          paragraphs: [
            "추출한 웹페이지 HTML은 서버 메모리에서 간결한 요약을 생성한 직후 즉시 폐기하며, 원문 HTML을 DB나 공용 엣지 캐시에 저장·재배포하지 않습니다.",
            "저장된 모든 요약은 요청한 사용자 본인의 비공개 보관함에만 격리되며, 원문 출처 페이지로의 직접 링크를 유지합니다.",
          ],
        },
        {
          heading: "3. 수집 거부(Opt-Out) 및 차단 방법",
          paragraphs: [
            "OhMyScrapBot은 User-agent: OhMyScrapBot과 User-agent: *의 robots.txt Disallow 지침을 모두 준수합니다. robots.txt로 수집을 차단하려면 아래 규칙을 추가해 주세요.",
            "또한 HTTP X-Robots-Tag(noai, noimageai, nosnippet, none, max-snippet:0), W3C TDM-Reservation: 1, HTML <meta name=\"robots\" content=\"noai\"> 신호가 감지되면 본문 AI 요약을 수행하지 않습니다.",
            "언론사·블로거 등 권리자가 도메인 전체의 즉시 수집 중단을 원하시면 support@ohmyscrap.app으로 도메인을 알려주시기 바랍니다.",
          ],
          codeBlock: "User-agent: OhMyScrapBot\nDisallow: /",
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
            "要約、タグ、コンテンツ種別判定、および Ask AI の回答は、抽出された本文・公式動画メタデータや説明文・動画ストリームをもとに Google Gemini AI によって自動生成されます。",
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
            "本規約やサービスに関するお問い合わせは support@ohmyscrap.app までご連絡ください。",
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
            "AI 分析または Ask AI を利用する場合、抽出されたウェブページ本文、YouTube URL または公式動画メタデータ・説明文、関連スクラップの抜粋、および質問内容が Cloudflare Workers プロキシ (api.ohmyscrap.app) を経由して Google Gemini API へ送信されます。",
            "スクラップ追加・再分析ダイアログで AI を OFF にすると、Gemini API へ本文を送信せず基本情報のみを保存できます。",
          ],
        },
        {
          heading: "3. 保管場所とセキュリティ",
          paragraphs: [
            "認証は Firebase Authentication、データ保存は本人限定アクセスルールを備えた Cloud Firestore (asia-northeast3) を使用しています。",
            "取得したウェブページ HTML は要約生成後にサーバーメモリから即時破棄され、永続保存や共有エッジキャッシュへの保管は行いません（サイトごとの robots.txt ポリシー、短期ブロック状態、および UID 単位の日次 AI 利用回数のみ保持します）。",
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
            "プライバシーやデータ削除に関するお問い合わせは support@ohmyscrap.app までご連絡ください。",
          ],
        },
      ],
    },
    bot: {
      title: "クローラー・ボットポリシー",
      subtitle: "OhMyScrapBot の動作仕様とサイト運営者向けオプトアウト方法",
      updatedLabel: `発効日: ${LEGAL_EFFECTIVE_DATE}`,
      sections: [
        {
          heading: "1. ユーザー操作に基づく単発フェッチャー",
          paragraphs: [
            "OhMyScrapBot/1.0 (+https://ohmyscrap.app/bot) は、自動巡回や検索インデックス作成、AI 学習データ収集を行うクローラーではありません。",
            "ログイン済みユーザーが自身の非公開ブックマークに特定の URL を保存・要約するよう操作したときのみ、その公開 URL を 1 回だけ取得します。",
          ],
        },
        {
          heading: "2. 原文非保持・非キャッシュ・出典リンク原則",
          paragraphs: [
            "取得したウェブページの HTML はサーバーメモリ上で構造化要約を作成した直後に破棄され、DB や共有エッジキャッシュに保存・再配布されることはありません。",
            "生成された要約はユーザー本人の非公開アカウント内にのみ保存され、常に元記事への直接リンクを保持します。",
          ],
        },
        {
          heading: "3. 取得拒否 (Opt-Out) の設定方法",
          paragraphs: [
            "OhMyScrapBot は User-agent: OhMyScrapBot および User-agent: * の robots.txt Disallow 指定を尊重します。robots.txt で拒否する場合は以下を追記してください。",
            "また、HTTP X-Robots-Tag（noai, noimageai, nosnippet, none, max-snippet:0）、W3C TDM-Reservation: 1、HTML <meta name=\"robots\" content=\"noai\"> を検知した場合も AI 本文処理を行いません。",
            "権利者・サイト運営者からのドメイン単位の即時停止依頼は support@ohmyscrap.app までご連絡ください。",
          ],
          codeBlock: "User-agent: OhMyScrapBot\nDisallow: /",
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
            "摘要、标签、内容分类及 Ask AI 回答均由 Google Gemini AI 基于提取的网页正文、官方视频元数据与简介或视频流自动生成。",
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
            "如有服务、条款或版权相关问题，请联系 support@ohmyscrap.app。",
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
            "当您使用 AI 摘要分析或 Ask AI 功能时，提取的网页正文、YouTube 链接或官方视频元数据与简介、相关收藏摘要片段及您的提问将通过 Cloudflare Workers 代理 (api.ohmyscrap.app) 安全发送至 Google Gemini API，仅用于生成您请求的摘要或回答。",
            "您可随时在添加或重新分析弹窗中关闭 AI 开关，仅保存基础链接信息而不向 Gemini AI 发送内容。",
          ],
        },
        {
          heading: "3. 数据存储与安全",
          paragraphs: [
            "身份认证由 Firebase Authentication 提供，您的设置与收藏数据保存在受严格仅限本人访问规则保护的 Cloud Firestore（asia-northeast3 区域）中。",
            "抓取的网页原文 HTML 在内存中生成摘要后即刻销毁，不会持久存储或写入公共边缘缓存（系统仅保留站点 robots.txt 策略、短期拦截状态及按 UID 统计的每日 AI 用量计数）。",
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
            "如对本隐私政策或数据删除有任何疑问，请联系 support@ohmyscrap.app。",
          ],
        },
      ],
    },
    bot: {
      title: "爬虫与机器人政策",
      subtitle: "OhMyScrapBot 的工作原理及站点屏蔽方式说明",
      updatedLabel: `生效日期：${LEGAL_EFFECTIVE_DATE}`,
      sections: [
        {
          heading: "1. 由用户触发的单次抓取器",
          paragraphs: [
            "OhMyScrapBot/1.0 (+https://ohmyscrap.app/bot) 不是自动批量爬虫、搜索引擎索引器或 AI 模型训练采集器。",
            "仅当已登录用户主动将某个公开链接保存到其个人私密收藏夹并请求摘要时，才会单次访问该 URL。",
          ],
        },
        {
          heading: "2. 原文不留存、不缓存与来源链接原则",
          paragraphs: [
            "提取的网页 HTML 仅在服务端内存中用于生成简洁的结构化摘要，随后立即销毁，绝不保存或写入公共边缘缓存，也不对外再分发。",
            "每条收藏均严格隔离在请求用户本人账号内，并保留直达原始页面的来源链接。",
          ],
        },
        {
          heading: "3. 如何拒绝抓取 (Opt-Out)",
          paragraphs: [
            "OhMyScrapBot 严格遵守针对 User-agent: OhMyScrapBot 与 User-agent: * 的 robots.txt 禁止规则。如需禁止抓取，请在 robots.txt 中添加：",
            "若页面包含 HTTP X-Robots-Tag（noai, noimageai, nosnippet, none, max-snippet:0）、W3C TDM-Reservation: 1 或 HTML <meta name=\"robots\" content=\"noai\"> 信号，系统也会跳过 AI 正文分析。",
            "站点管理员或版权方如需立即全域名屏蔽，请随时发送邮件至 support@ohmyscrap.app。",
          ],
          codeBlock: "User-agent: OhMyScrapBot\nDisallow: /",
        },
      ],
    },
  },
};

export const getLegalDocument = (docType, language = "en") => {
  const normalizedLang = normalizeLanguage(language);
  const key = docType === "terms" ? "terms" : docType === "bot" ? "bot" : "privacy";
  const langDocs = LEGAL_DOCUMENTS[normalizedLang] || LEGAL_DOCUMENTS.en;
  return langDocs[key] || LEGAL_DOCUMENTS.en[key];
};
