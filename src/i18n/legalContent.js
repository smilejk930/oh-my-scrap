import { normalizeLanguage } from "./translations.js";

export const LEGAL_EFFECTIVE_DATE = "2026-12-19";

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
            "Oh My Scrap is NOT a media downloader, video file host, or content redistribution tool. Saved items are personal bookmarks linked to their original sources. Only Spaces you choose to share publicly can be seen by others through their link.",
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
            "Summaries, tags, content classifications, AI Insights, and AI answers are generated automatically using Google Gemini AI based on extracted page text, screenshots you add, your saved summaries and notes, official video metadata/descriptions, or video streams.",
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
            "You can delete your account at any time from your Profile settings inside the app. This deletes your scraps, Spaces, AI Insights, share links, profile, and sign-in account. A few records remain, such as that day's AI usage, which is kept briefly to prevent limits from being reset. See Section 4 of the Privacy Policy for details.",
            "If you hold an active subscription through Apple App Store or Google Play in the future, deleting your app account does not automatically cancel store billing; you must cancel recurring billing directly in your store subscription settings.",
          ],
        },
        {
          heading: "7. Age Requirement and Agreement",
          paragraphs: [
            "You must be at least 18 years old to use Oh My Scrap. Sign-up is completed only after you confirm your age and agree to these Terms.",
            "We record the version of these Terms you agreed to and when you agreed. If we make an important change to these Terms, we will ask for your agreement again.",
          ],
        },
        {
          heading: "8. Contact",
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
            "Account Information: When you sign in with Google, we receive your Firebase user ID (UID), email address, and default display name. So that the operator can look up users and manage plans, we keep your UID, email address, plan, and last active time in a user list on our server.",
            "Profile & Preferences: Display name, optional uploaded profile image (compressed and stored as a Data URL), interface language, and AI preference toggle.",
            "Agreement Record: The version of the Terms you agreed to, when you agreed, and your confirmation that you are 18 or older. We do not collect your date of birth.",
            "Archive Data: URLs you save, extracted titles/thumbnails, reduced-size images of screenshots you add, AI summaries, tags, personal notes, pin/read states, recipe checklist progress, Spaces, and saved AI Insights.",
            "Usage Data: We record the use of features such as opening the app, saving, searching, AI features, and sharing. Per-user records contain the date, feature, plan, and number of uses, and are stored under a value converted (hashed) from your UID. They do not include your search terms, saved content, or URLs.",
            "Request Records for Abuse Prevention: To limit excessive requests, we record request times for each user and for each value converted (hashed) from an IP address. The IP-based records also apply to people who view a public share page without signing in.",
          ],
        },
        {
          heading: "2. Third-Party AI Processing (Google Gemini API)",
          paragraphs: [
            "When you use AI features, the content needed for your request is sent through our Cloudflare Workers proxy (api.ohmyscrap.app) to the Google Gemini API to generate the result. Depending on the feature, this includes webpage text, text passed along when you share a link to the app, screenshot images you add, YouTube URLs or official video metadata/descriptions, titles, URLs, tags, and summaries of saved scraps, Space names and descriptions, and your questions, instructions, and recent conversation.",
            "Personal notes are also sent in these cases: when you save a screenshot with a note while AI analysis is on, ask your archive a question, chat with AI about a scrap, auto-organize unassigned scraps with AI, or create an AI Insight for a Space. All or part of the notes on the scraps involved may be sent.",
            "If you turn AI analysis OFF in the Add Scrap or Re-analyze dialog, that item is saved with basic information only and its content is not sent to Gemini. This switch does not apply to questions, chats, auto-organize, or AI Insights, which send content each time you run them.",
          ],
        },
        {
          heading: "3. Data Storage & Infrastructure",
          paragraphs: [
            "Authentication is managed by Firebase Authentication. Your user settings, scraps, Spaces, and AI Insights are stored in Google Cloud Firestore (asia-northeast3 region) with access rules that allow only you to read them through the app. Content you share publicly is the exception.",
            "Public Sharing: When you turn on sharing for a Space, anyone with the link can view it without signing in. The page shows a copy made when you shared or last refreshed it: the Space name and description, and each item's title, link, thumbnail, tags, and summary. It also shows the AI Insights you select, your personal notes if you choose to include them, and your display name unless you turn it off. AI Insights may contain information from your notes. Screenshot scraps are not included. When you stop sharing, the link stops working, but copies other users have already saved to their own archives remain.",
            "Fetched webpage HTML is processed in memory and discarded after your summary is generated. It is not stored permanently or placed in a shared public edge cache. Save requests, including links, notes, and screenshots, are held on our server only until processing finishes or an interrupted request is cleaned up. We also keep per-site robots.txt policies, short-lived block statuses, per-user daily AI usage counts, and the user list, usage data, and request records described in Section 1.",
          ],
        },
        {
          heading: "4. Data Retention & In-App Deletion",
          paragraphs: [
            "We keep your saved data, profile, and user list entry while your account is active. You can delete individual scraps at any time.",
            "Per-user daily usage data is kept for 90 days. Records of your first and most recent use, kept to measure return visits, are removed after 400 days without activity. Totals that contain no user identifier are kept without a time limit. Daily AI usage counts older than 7 days are removed the next time you use AI. IP-based request records older than one minute are removed when the next request arrives from the same IP address, so they may remain longer if there is no further request.",
            "When you run Profile → Delete Account and verify your identity, we delete your scraps, Spaces, AI Insights, public share links, user list entry, per-user usage data, profile, and sign-in account. If our server records cannot be removed, account deletion stops and you can try again in the app. Scraps and other data already deleted by then cannot be restored.",
            "The following remain after account deletion: (1) that day's AI usage counts and per-minute request records, kept to prevent limits from being reset by deleting an account and deleted automatically shortly after the next midnight UTC; (2) totals that contain no user identifier, including the number of deleted accounts by account age range, plan, and the optional reason you select; (3) IP-based request records that are not linked to an account; and (4) copies of your public shares that other users have already saved.",
          ],
        },
        {
          heading: "5. Service Providers and Overseas Processing",
          paragraphs: [
            "To provide the service, we entrust processing to the companies below. Your information may be transferred to and processed in countries outside your own over an encrypted connection when you use the relevant feature. This is necessary to provide the service you asked for.",
            "Google (Firebase Authentication): user ID, email address, and name for sign-in, processed only in the United States until you delete your account. After account deletion, it is removed from live and backup systems within 180 days, and logged sign-in IP addresses are kept for a few weeks. Google (Cloud Firestore): settings and archive data, stored in Seoul, South Korea until you delete them.",
            "Google (Gemini API, paid service): the content described in Section 2, sent each time you use an AI feature and processed in the United States and other countries where Google operates data centers. Under the paid service, Google does not use the content sent or the responses to improve its products, and retains prompts, context, and output for 55 days to detect and prevent policy violations and for safety and security.",
            "Cloudflare (Workers): requests, AI usage counts, the user list, and usage data described in Section 1. Workers run on Cloudflare's global network, so requests may be processed in the United States and other countries, such as at a data center near where the request arrives, and are kept for the periods in Section 4.",
            "If you do not want your content sent to Gemini, do not use the AI features. Sign-in, storage, and server processing are essential, so if you do not want them, you can stop using the service and delete your account.",
          ],
        },
        {
          heading: "6. Your Rights and Minors' Privacy",
          paragraphs: [
            "You can view and edit your data in the app and delete your account at any time. To request access, correction, deletion, or suspension of processing, contact us at the address below.",
            "The service is not for anyone under 18, and we do not knowingly collect their information. If we learn that someone under 18 has signed up, we will delete the account and its data.",
          ],
        },
        {
          heading: "7. Contact",
          paragraphs: [
            "The Oh My Scrap operator is responsible for privacy matters. If you have any questions about this Privacy Policy or data deletion requests, contact support@ohmyscrap.app.",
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
            "Saved items are kept in the requesting user's private account and link directly back to the original publisher page. If the user turns on public sharing, anyone with the link can view the title, link, thumbnail, tags, and summary, but not the source HTML.",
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
            "본 서비스는 영상·웹페이지 파일의 다운로드, 복제 또는 재배포 도구가 아닙니다. 저장된 항목은 원문 출처로 연결되는 개인 북마크이며, 이용자가 공개 공유를 켠 공간만 링크를 통해 다른 사람이 볼 수 있습니다.",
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
            "요약, 태그, 콘텐츠 유형 분류, AI 인사이트 및 AI 답변은 추출된 본문 텍스트, 이용자가 추가한 스크린샷, 저장된 요약과 메모, 공식 영상 메타데이터·설명 또는 영상 스트림을 바탕으로 Google Gemini AI가 자동 생성합니다.",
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
            "이용자는 앱 내 프로필 설정 화면에서 언제든지 직접 회원 탈퇴를 진행할 수 있습니다. 탈퇴하면 스크랩, 공간, AI 인사이트, 공유 링크, 프로필 정보와 로그인 계정이 삭제됩니다. 다만 한도 초기화를 막기 위해 잠시 보관하는 당일 AI 사용 기록 등 일부 기록은 남습니다. 자세한 내용은 개인정보처리방침 4항에서 확인할 수 있습니다.",
            "추후 Apple App Store 또는 Google Play 인앱 정기 구독을 이용하는 경우, 앱 내 계정 탈퇴만으로는 스토어 정기 결제가 자동 해지되지 않으므로 해당 스토어의 구독 관리 메뉴에서 직접 해지해야 합니다.",
          ],
        },
        {
          heading: "7. 이용 연령 및 약관 동의",
          paragraphs: [
            "만 18세 이상만 Oh My Scrap을 이용할 수 있습니다. 나이를 확인하고 이 약관에 동의해야 가입이 완료됩니다.",
            "동의한 약관의 버전과 동의한 시각을 기록합니다. 약관의 중요한 내용이 바뀌면 다시 동의를 받습니다.",
          ],
        },
        {
          heading: "8. 문의처",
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
            "계정 정보: Google 로그인 시 Firebase 사용자 식별자(UID), 이메일 주소, 기본 표시 이름을 수집합니다. 운영자가 사용자를 조회하고 플랜을 관리할 수 있도록 UID, 이메일 주소, 이용 플랜, 마지막 접속 시각을 서버의 사용자 목록에 보관합니다.",
            "프로필 및 설정 정보: 사용자가 설정한 표시 이름, 프로필 사진(브라우저에서 정사각형으로 압축된 Data URL), 앱 언어 설정 및 AI 사용 여부 설정.",
            "동의 기록: 동의한 이용약관의 버전, 동의한 시각, 만 18세 이상이라는 확인 여부. 생년월일은 수집하지 않습니다.",
            "보관함 데이터: 저장한 URL, 추출된 제목·썸네일, 직접 추가한 스크린샷의 축소 이미지, AI 요약 내용, 태그, 개인 메모, 핀/읽음 상태, 레시피 체크리스트 기록, 공간 및 저장한 AI 인사이트.",
            "이용 기록: 앱 열기, 저장, 검색, AI 기능, 공유 등 기능을 이용한 기록을 남깁니다. 사용자별 기록에는 날짜, 이용한 기능, 플랜, 이용 횟수가 포함되며, UID를 변환(해시)한 값으로 구분해 보관합니다. 검색어, 저장한 내용, URL은 포함하지 않습니다.",
            "남용 방지를 위한 요청 기록: 과도한 요청을 제한하기 위해 사용자별, 그리고 IP 주소를 변환(해시)한 값별로 요청 시각을 기록합니다. IP 기반 기록은 로그인하지 않고 공개 공유 페이지를 보는 사람에게도 적용됩니다.",
          ],
        },
        {
          heading: "2. 제3자 AI 처리(Google Gemini API) 안내",
          paragraphs: [
            "AI 기능을 사용하면 요청에 필요한 내용이 Cloudflare Workers 프록시(api.ohmyscrap.app)를 거쳐 Google Gemini API로 전송되어 결과를 만드는 데 사용됩니다. 기능에 따라 웹페이지 본문, 앱으로 링크를 공유할 때 함께 전달된 글, 직접 추가한 스크린샷 이미지, YouTube URL 또는 공식 영상 메타데이터·설명, 저장한 스크랩의 제목·URL·태그·요약, 공간 이름과 설명, 질문·지시 내용과 최근 대화가 포함됩니다.",
            "다음 경우에는 개인 메모도 전송됩니다: AI 분석을 켠 채 메모와 함께 스크린샷을 저장할 때, 보관함에 질문할 때, 스크랩에 대해 AI와 대화할 때, 미분류 스크랩을 AI로 자동 정리할 때, 공간의 AI 인사이트를 만들 때. 해당 스크랩에 적은 메모의 전부 또는 일부가 전송될 수 있습니다.",
            "스크랩 추가/재분석 창에서 AI 스위치를 OFF로 전환하면 해당 항목은 기본 정보만 저장되고 내용이 Gemini로 전송되지 않습니다. 이 스위치는 질문, 대화, 자동 정리, AI 인사이트에는 적용되지 않으며, 이 기능들은 실행할 때마다 내용을 전송합니다.",
          ],
        },
        {
          heading: "3. 보관 위치 및 보안 인프라",
          paragraphs: [
            "인증은 Firebase Authentication으로 처리됩니다. 사용자 설정, 스크랩, 공간, AI 인사이트는 앱에서 본인만 읽을 수 있도록 접근 규칙을 적용한 Cloud Firestore(asia-northeast3 서울 리전)에 저장됩니다. 단, 직접 공개 공유한 내용은 예외입니다.",
            "공개 공유: 공간의 공유를 켜면 링크를 아는 누구나 로그인 없이 볼 수 있습니다. 공유 페이지에는 공유하거나 마지막으로 최신화한 시점의 사본이 표시되며, 공간 이름과 설명, 각 항목의 제목·링크·썸네일·태그·요약이 포함됩니다. 선택한 AI 인사이트와 포함하기로 선택한 개인 메모도 공개되고, 표시 이름은 직접 끄지 않으면 공개됩니다. AI 인사이트에는 메모에서 가져온 내용이 들어 있을 수 있습니다. 스크린샷 스크랩은 포함되지 않습니다. 공유를 중지하면 링크는 더 이상 열리지 않지만, 다른 사용자가 이미 자기 보관함에 복제한 사본은 남습니다.",
            "수집한 웹페이지 원문 HTML은 메모리에서 처리하고 요약 생성 후 폐기하며, 영구 저장하거나 공용 엣지 캐시에 보관하지 않습니다. 링크, 메모, 스크린샷을 포함한 저장 요청은 처리가 끝나거나 중단된 요청이 정리될 때까지만 서버에 보관합니다. 이 밖에 사이트별 robots.txt 정책, 단기 차단 상태, 사용자별 일일 AI 사용 횟수와 1항에서 설명한 사용자 목록, 이용 기록, 요청 기록을 보관합니다.",
          ],
        },
        {
          heading: "4. 보유 기간 및 삭제(인앱 탈퇴)",
          paragraphs: [
            "저장한 데이터, 프로필, 사용자 목록 정보는 계정이 유지되는 동안 보관합니다. 개별 스크랩은 언제든 삭제할 수 있습니다.",
            "사용자별 일일 이용 기록은 90일 동안 보관합니다. 재방문을 측정하기 위한 첫 이용일과 최근 이용일 등의 기록은 400일 동안 이용이 없으면 삭제합니다. 사용자 식별자가 없는 집계는 기간 제한 없이 보관합니다. 7일이 지난 일일 AI 사용 횟수는 다음에 AI를 사용할 때 삭제됩니다. 1분이 지난 IP 기반 요청 기록은 같은 IP 주소에서 다음 요청이 올 때 삭제되므로, 추가 요청이 없으면 더 오래 남을 수 있습니다.",
            "앱 내 '프로필 수정 → 계정 삭제'를 실행하고 본인 확인을 마치면 스크랩, 공간, AI 인사이트, 공개 공유 링크, 사용자 목록 정보, 사용자별 이용 기록, 프로필과 로그인 계정을 삭제합니다. 서버 기록을 지우지 못하면 계정 삭제가 중단되며, 앱에서 다시 시도할 수 있습니다. 그때까지 이미 삭제된 스크랩 등의 데이터는 복구할 수 없습니다.",
            "계정을 삭제해도 다음 정보는 남습니다: (1) 계정 삭제로 한도를 초기화하는 것을 막기 위한 당일 AI 사용 횟수와 분당 요청 기록(다음 UTC 자정 직후 자동 삭제), (2) 사용자 식별자가 없는 집계(가입 기간 구간, 플랜, 선택한 탈퇴 사유별 탈퇴 수 포함), (3) 계정과 연결되지 않은 IP 기반 요청 기록, (4) 다른 사용자가 이미 복제한 공개 공유의 사본.",
          ],
        },
        {
          heading: "5. 처리위탁 및 국외 이전",
          paragraphs: [
            "서비스 제공을 위해 아래 회사에 개인정보 처리를 맡깁니다. 해당 기능을 이용할 때 암호화된 통신으로 정보가 국외로 전송되어 처리될 수 있으며, 이는 이용자가 요청한 서비스를 제공하는 데 필요합니다.",
            "Google(Firebase Authentication): 로그인에 필요한 사용자 식별자, 이메일 주소, 이름을 미국에서만 처리하며 계정을 삭제할 때까지 보관합니다. 계정 삭제 후에는 운영 시스템과 백업에서 180일 이내에 제거되며, 로그인 IP 기록은 몇 주간 보관됩니다. Google(Cloud Firestore): 설정과 보관함 데이터를 대한민국 서울에 저장하며 삭제할 때까지 보관합니다.",
            "Google(Gemini API, 유료 서비스): 2항에서 설명한 내용을 AI 기능을 이용할 때마다 전송하며, 미국 등 Google 데이터센터가 있는 국가에서 처리합니다. 유료 서비스에서는 전송한 내용과 응답을 Google 제품 개선에 사용하지 않으며, 정책 위반 탐지·방지와 안전·보안을 위해 프롬프트·맥락·출력을 55일간 보관합니다.",
            "Cloudflare(Workers): 요청 내용과 1항에서 설명한 AI 사용 횟수, 사용자 목록, 이용 기록을 처리합니다. Workers는 Cloudflare의 전 세계 네트워크에서 실행되므로 요청이 들어온 위치에 가까운 데이터센터 등 미국을 포함한 여러 국가에서 처리될 수 있으며, 4항의 기간 동안 보관합니다.",
            "내용이 Gemini로 전송되기를 원하지 않으면 AI 기능을 사용하지 않으면 됩니다. 로그인, 저장, 서버 처리는 서비스에 꼭 필요하므로 원하지 않으면 이용을 중단하고 계정을 삭제할 수 있습니다.",
          ],
        },
        {
          heading: "6. 이용자의 권리 및 미성년자의 개인정보",
          paragraphs: [
            "앱에서 언제든 자신의 정보를 보고 수정할 수 있으며 계정을 삭제할 수 있습니다. 개인정보의 열람, 정정, 삭제, 처리정지를 요청하려면 아래 문의처로 연락해 주세요.",
            "만 18세 미만은 서비스를 이용할 수 없으며, 만 18세 미만의 개인정보를 알면서 수집하지 않습니다. 만 18세 미만이 가입한 사실을 확인하면 계정과 데이터를 삭제합니다.",
          ],
        },
        {
          heading: "7. 개인정보 보호책임자 및 문의처",
          paragraphs: [
            "개인정보 보호책임자는 Oh My Scrap 운영자입니다. 개인정보 보호 및 계정 삭제 관련 문의는 support@ohmyscrap.app으로 연락해 주세요.",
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
            "저장된 항목은 요청한 사용자의 비공개 보관함에 보관되며, 원문 출처 페이지로의 직접 링크를 유지합니다. 사용자가 공개 공유를 켜면 링크를 아는 누구나 제목, 링크, 썸네일, 태그, 요약을 볼 수 있지만 원문 HTML은 공개되지 않습니다.",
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
            "本サービスは動画やウェブページのダウンロード、複製、再配布を行うツールではありません。保存された項目は元ページにリンクする個人のブックマークであり、ユーザーが公開共有をオンにしたスペースだけが、リンクを通じて他の人に公開されます。",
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
            "要約、タグ、コンテンツ種別判定、AI インサイト、および AI の回答は、抽出された本文、ユーザーが追加したスクリーンショット、保存済みの要約やメモ、公式動画メタデータや説明文、または動画ストリームをもとに Google Gemini AI によって自動生成されます。",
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
            "自動化スクリプトによる AI クォータの悪用、レート制限や認証チェックの回避、内部システムの探索、他のユーザーのデータへの不正アクセスの試みは禁止します。",
            "不正利用や自動収集が確認されたアカウントは、事前の通知なく利用を停止または削除する場合があります。",
          ],
        },
        {
          heading: "6. アカウント削除と解約",
          paragraphs: [
            "アプリ内のプロフィール設定から、いつでもアカウントを削除できます。削除すると、スクラップ、スペース、AI インサイト、共有リンク、プロフィール、ログインアカウントが削除されます。ただし、上限のリセットを防ぐために短期間保管する当日の AI 利用記録など、一部の記録は残ります。詳しくはプライバシーポリシーの第 4 項をご覧ください。",
            "今後 App Store または Google Play の定期購読を利用される場合、アプリ内でのアカウント削除のみではストア課金は自動解約されませんので、各ストアのサブスクリプション設定からお手続きください。",
          ],
        },
        {
          heading: "7. 利用年齢と規約への同意",
          paragraphs: [
            "Oh My Scrap を利用できるのは18歳以上の方です。年齢を確認し、本規約に同意すると登録が完了します。",
            "同意した規約のバージョンと同意日時を記録します。規約の重要な内容を変更する場合は、改めて同意をお願いします。",
          ],
        },
        {
          heading: "8. お問い合わせ",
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
            "アカウント情報: Google ログイン時に Firebase ユーザー ID (UID)、メールアドレス、表示名を取得します。運営者がユーザーを確認しプランを管理できるよう、UID、メールアドレス、利用プラン、最終アクセス日時をサーバーのユーザー一覧に保管します。",
            "プロフィール・設定情報: 表示名、任意のプロフィール画像（圧縮後の Data URL）、言語設定、AI 分析のオン/オフ設定。",
            "同意の記録：同意した利用規約のバージョン、同意日時、18歳以上であることの確認。生年月日は収集しません。",
            "アーカイブデータ: 保存した URL、タイトル・サムネイル、追加したスクリーンショットの縮小画像、AI 要約、タグ、個人メモ、ピン留め・既読状態、レシピチェックリスト、スペース、保存した AI インサイト。",
            "利用記録: アプリの起動、保存、検索、AI 機能、共有などの機能の利用を記録します。ユーザーごとの記録には日付、利用した機能、プラン、利用回数が含まれ、UID を変換（ハッシュ化）した値で区別して保管します。検索語、保存した内容、URL は含みません。",
            "不正利用防止のためのリクエスト記録: 過剰なリクエストを制限するため、ユーザーごと、および IP アドレスを変換（ハッシュ化）した値ごとにリクエスト時刻を記録します。IP ベースの記録は、ログインせずに公開共有ページを閲覧する人にも適用されます。",
          ],
        },
        {
          heading: "2. 第三者 AI 処理 (Google Gemini API) について",
          paragraphs: [
            "AI 機能を利用すると、リクエストに必要な内容が Cloudflare Workers プロキシ (api.ohmyscrap.app) を経由して Google Gemini API に送信され、結果の生成に使われます。機能に応じて、ウェブページ本文、アプリにリンクを共有したときに一緒に渡された文章、追加したスクリーンショット画像、YouTube URL または公式動画メタデータ・説明文、保存済みスクラップのタイトル・URL・タグ・要約、スペースの名前と説明、質問・指示の内容と直近の会話が含まれます。",
            "次の場合は個人メモも送信されます: AI 分析をオンにしてメモ付きでスクリーンショットを保存するとき、アーカイブに質問するとき、スクラップについて AI と会話するとき、未分類のスクラップを AI で自動整理するとき、スペースの AI インサイトを作成するとき。対象のスクラップに書いたメモの全部または一部が送信される場合があります。",
            "スクラップ追加・再分析ダイアログで AI を OFF にすると、その項目は基本情報のみで保存され、内容は Gemini に送信されません。このスイッチは質問、会話、自動整理、AI インサイトには適用されず、これらの機能は実行するたびに内容を送信します。",
          ],
        },
        {
          heading: "3. 保管場所とセキュリティ",
          paragraphs: [
            "認証は Firebase Authentication で行います。ユーザー設定、スクラップ、スペース、AI インサイトは、アプリで本人だけが読み取れるアクセスルールを適用した Cloud Firestore (asia-northeast3) に保存されます。ただし、ご自身で公開共有した内容は例外です。",
            "公開共有: スペースの共有をオンにすると、リンクを知っている人は誰でもログインせずに閲覧できます。共有ページには、共有した時点または最後に更新した時点のコピーが表示され、スペースの名前と説明、各項目のタイトル・リンク・サムネイル・タグ・要約が含まれます。選択した AI インサイトと、含めることを選んだ個人メモも公開され、表示名はオフにしない限り公開されます。AI インサイトにはメモの内容が含まれる場合があります。スクリーンショットのスクラップは含まれません。共有を停止するとリンクは開けなくなりますが、他のユーザーがすでに自分のアーカイブに複製したコピーは残ります。",
            "取得したウェブページ HTML はメモリ上で処理し、要約の生成後に破棄します。永続保存や共有エッジキャッシュへの保管は行いません。リンク、メモ、スクリーンショットを含む保存リクエストは、処理が終わるか、中断されたリクエストが整理されるまでの間だけサーバーに保管します。このほか、サイトごとの robots.txt ポリシー、短期ブロック状態、ユーザーごとの日次 AI 利用回数、および第 1 項で説明したユーザー一覧、利用記録、リクエスト記録を保管します。",
          ],
        },
        {
          heading: "4. 保持期間とアカウント削除",
          paragraphs: [
            "保存データ、プロフィール、ユーザー一覧の情報は、アカウントが有効な間保管します。個々のスクラップはいつでも削除できます。",
            "ユーザーごとの日次利用記録は 90 日間保管します。再訪を測定するための初回利用日や直近の利用日などの記録は、400 日間利用がなければ削除します。ユーザー識別子を含まない集計は期限を設けずに保管します。7 日を過ぎた日次 AI 利用回数は、次に AI を利用したときに削除されます。1 分を過ぎた IP ベースのリクエスト記録は、同じ IP アドレスから次のリクエストが届いたときに削除されるため、その後のリクエストがなければより長く残る場合があります。",
            "プロフィール画面の「アカウント削除」を実行して本人確認を終えると、スクラップ、スペース、AI インサイト、公開共有リンク、ユーザー一覧の情報、ユーザーごとの利用記録、プロフィール、ログインアカウントを削除します。サーバーの記録を削除できない場合はアカウント削除が中断され、アプリから再試行できます。それまでに削除されたスクラップなどのデータは復元できません。",
            "アカウントを削除しても、次の情報は残ります: (1) アカウント削除による上限のリセットを防ぐための当日の AI 利用回数と分単位のリクエスト記録（次の UTC 午前 0 時の直後に自動削除）、(2) ユーザー識別子を含まない集計（利用期間の区分、プラン、選択した削除理由ごとの削除件数を含む）、(3) アカウントに紐づかない IP ベースのリクエスト記録、(4) 他のユーザーがすでに複製した公開共有のコピー。",
          ],
        },
        {
          heading: "5. 業務委託と国外での処理",
          paragraphs: [
            "サービス提供のため、以下の会社に個人情報の処理を委託しています。該当する機能の利用時に、情報が暗号化された通信でお住まいの国の外に送信され、処理される場合があります。これはご要望のサービスを提供するために必要です。",
            "Google（Firebase Authentication）：ログインに必要なユーザー ID、メールアドレス、名前を米国内でのみ処理し、アカウント削除まで保管します。アカウント削除後は稼働中システムとバックアップから 180 日以内に削除され、ログイン IP の記録は数週間保管されます。Google（Cloud Firestore）：設定とアーカイブのデータを韓国・ソウルに保存し、削除されるまで保管します。",
            "Google（Gemini API、有料サービス）：第 2 項に記載の内容を AI 機能の利用ごとに送信し、米国など Google のデータセンターがある国で処理します。有料サービスでは、送信した内容と応答を Google の製品改善に使用せず、ポリシー違反の検出・防止と安全・セキュリティのため、プロンプト・文脈・出力を 55 日間保管します。",
            "Cloudflare（Workers）：リクエストの内容と、第 1 項に記載の AI 利用回数、ユーザー一覧、利用記録を処理します。Workers は Cloudflare のグローバルネットワーク上で実行されるため、リクエストが届いた場所に近いデータセンターなど、米国を含む複数の国で処理される場合があり、第 4 項の期間保管します。",
            "内容を Gemini に送信したくない場合は、AI 機能を使用しないでください。ログイン、保存、サーバー処理はサービスに不可欠なため、希望されない場合は利用を中止し、アカウントを削除できます。",
          ],
        },
        {
          heading: "6. ユーザーの権利と未成年者の個人情報",
          paragraphs: [
            "アプリでいつでも自分の情報を確認・編集し、アカウントを削除できます。個人情報の開示、訂正、削除、処理の停止を求める場合は、下記までご連絡ください。",
            "18歳未満の方は本サービスを利用できず、18歳未満と知りながら情報を収集することはありません。18歳未満の方の登録が判明した場合は、アカウントとデータを削除します。",
          ],
        },
        {
          heading: "7. お問い合わせ",
          paragraphs: [
            "個人情報の取り扱いは Oh My Scrap の運営者が責任を負います。プライバシーやデータ削除に関するお問い合わせは support@ohmyscrap.app までご連絡ください。",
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
            "保存された項目はリクエストしたユーザーの非公開アカウントに保管され、元記事への直接リンクを保持します。ユーザーが公開共有をオンにすると、リンクを知っている人は誰でもタイトル、リンク、サムネイル、タグ、要約を閲覧できますが、元の HTML は公開されません。",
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
            "本服务并非视频或网页文件下载、复制或再分发工具。收藏条目是指向原始来源的个人书签，只有您开启公开分享的空间才能被他人通过链接查看。",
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
            "摘要、标签、内容分类、AI 洞察及 AI 回答均由 Google Gemini AI 基于提取的网页正文、您添加的截图、已保存的摘要和笔记、官方视频元数据与简介或视频流自动生成。",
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
            "对于存在滥用或自动化抓取行为的账号，我们可能在不事先通知的情况下暂停或终止其使用。",
          ],
        },
        {
          heading: "6. 账号注销与数据删除",
          paragraphs: [
            "您可随时在应用内“个人资料”设置中删除账号。删除后，您的收藏、空间、AI 洞察、分享链接、个人资料和登录账号都会被删除。但为防止重置限额而短暂保留的当日 AI 用量等部分记录仍会保留。详情请参阅隐私政策第 4 条。",
            "如后续通过 Apple App Store 或 Google Play 开通自动续费订阅，仅删除应用账号不会自动取消商店扣费，您需在对应应用商店的订阅设置中手动取消。",
          ],
        },
        {
          heading: "7. 使用年龄与条款同意",
          paragraphs: [
            "年满 18 周岁方可使用 Oh My Scrap。确认年龄并同意本条款后，注册才会完成。",
            "我们会记录您同意的条款版本和同意时间。如条款的重要内容发生变更，我们会再次征求您的同意。",
          ],
        },
        {
          heading: "8. 联系方式",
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
            "账号信息：使用 Google 登录时，我们会获取您的 Firebase 用户 ID (UID)、电子邮箱及默认显示名称。为便于运营者查询用户和管理方案，我们会在服务器的用户列表中保存您的 UID、电子邮箱、使用方案和最近访问时间。",
            "个人资料与偏好：显示名称、可选上传的头像（裁剪压缩后的 Data URL）、界面语言及 AI 开关设置。",
            "同意记录：您同意的服务条款版本、同意时间，以及已年满 18 周岁的确认。我们不收集出生日期。",
            "收藏数据：您保存的 URL、抓取的标题与缩略图、您添加的截图的缩小图像、AI 摘要、标签、个人笔记、置顶/已读状态、食谱清单勾选状态、空间以及保存的 AI 洞察。",
            "使用记录：我们会记录打开应用、保存、搜索、AI 功能、分享等功能的使用情况。按用户保存的记录包含日期、所用功能、方案和使用次数，并以 UID 转换（哈希）后的值加以区分。其中不包含搜索词、收藏内容或 URL。",
            "用于防止滥用的请求记录：为限制过量请求，我们会按用户以及按 IP 地址转换（哈希）后的值记录请求时间。基于 IP 的记录也适用于未登录而查看公开分享页面的人。",
          ],
        },
        {
          heading: "2. 第三方 AI 处理说明 (Google Gemini API)",
          paragraphs: [
            "当您使用 AI 功能时，请求所需的内容会通过 Cloudflare Workers 代理 (api.ohmyscrap.app) 发送至 Google Gemini API，用于生成结果。根据功能不同，内容包括网页正文、向应用分享链接时一并传入的文字、您添加的截图图像、YouTube 链接或官方视频元数据与简介、已保存收藏的标题、URL、标签和摘要、空间名称与说明，以及您的提问、指示和最近的对话。",
            "在以下情况下，个人笔记也会被发送：开启 AI 分析并连同笔记保存截图时、向收藏提问时、就某条收藏与 AI 对话时、用 AI 自动整理未分类收藏时，以及为空间生成 AI 洞察时。相关收藏中的笔记可能会全部或部分发送。",
            "在添加或重新分析弹窗中关闭 AI 开关后，该条目仅保存基本信息，其内容不会发送至 Gemini。此开关不适用于提问、对话、自动整理和 AI 洞察，这些功能每次运行时都会发送内容。",
          ],
        },
        {
          heading: "3. 数据存储与安全",
          paragraphs: [
            "身份认证由 Firebase Authentication 提供。您的设置、收藏、空间和 AI 洞察保存在 Cloud Firestore（asia-northeast3 区域）中，访问规则仅允许您本人通过应用读取。您自行公开分享的内容除外。",
            "公开分享：开启空间分享后，任何知道链接的人无需登录即可查看。分享页面显示的是您分享时或最近一次更新时的副本，包括空间名称与说明，以及每个条目的标题、链接、缩略图、标签和摘要。您选择的 AI 洞察以及您选择包含的个人笔记也会公开；除非您关闭，否则显示名称也会公开。AI 洞察中可能含有来自笔记的内容。截图收藏不包含在内。停止分享后链接将无法打开，但其他用户已复制到自己收藏中的副本仍会保留。",
            "抓取的网页原文 HTML 在内存中处理，生成摘要后即销毁，不会永久存储或写入公共边缘缓存。包含链接、笔记和截图的保存请求仅在处理完成或中断的请求被清理之前保留在服务器上。此外，我们还会保留站点 robots.txt 策略、短期拦截状态、按用户统计的每日 AI 使用次数，以及第 1 条所述的用户列表、使用记录和请求记录。",
          ],
        },
        {
          heading: "4. 数据保留与账号删除",
          paragraphs: [
            "在您的账号有效期间，我们会保留您的收藏数据、个人资料和用户列表信息。您可随时删除单条收藏。",
            "按用户统计的每日使用记录保留 90 天。用于衡量回访情况的首次和最近使用日期等记录，在连续 400 天未使用后删除。不含用户标识的汇总数据不设保留期限。超过 7 天的每日 AI 使用次数会在您下次使用 AI 时删除。超过 1 分钟的基于 IP 的请求记录会在同一 IP 地址的下一次请求到达时删除，因此如果没有后续请求，可能会保留更长时间。",
            "在“编辑个人资料 → 删除账号”中完成身份验证后，我们会删除您的收藏、空间、AI 洞察、公开分享链接、用户列表信息、按用户保存的使用记录、个人资料和登录账号。如果无法清除服务器记录，账号删除将中止，您可以在应用中重试。此前已删除的收藏等数据无法恢复。",
            "删除账号后，以下信息仍会保留：(1) 为防止通过删除账号重置限额而保留的当日 AI 使用次数和每分钟请求记录（在下一个 UTC 零点后不久自动删除）；(2) 不含用户标识的汇总数据（包括按使用时长区间、方案和所选注销原因统计的注销数量）；(3) 未与账号关联的基于 IP 的请求记录；(4) 其他用户已复制的公开分享副本。",
          ],
        },
        {
          heading: "5. 委托处理与境外处理",
          paragraphs: [
            "为提供服务，我们委托以下公司处理个人信息。您使用相关功能时，信息可能通过加密连接传输到您所在国家或地区以外进行处理，这是提供您所请求的服务所必需的。",
            "Google（Firebase Authentication）：仅在美国处理登录所需的用户 ID、邮箱和姓名，保留至您注销账号。注销后，数据将在 180 天内从生产系统和备份中删除，登录 IP 记录会保留数周。Google（Cloud Firestore）：设置和收藏数据存储在韩国首尔，保留至被删除。",
            "Google（Gemini API，付费服务）：每次使用 AI 功能时发送第 2 条所述内容，并在美国等 Google 数据中心所在国家或地区处理。在付费服务下，Google 不会将发送的内容和响应内容用于改进其产品，并会为检测和防止违反政策以及保障安全而将提示、上下文和输出保留 55 天。",
            "Cloudflare（Workers）：处理请求内容，以及第 1 条所述的 AI 使用次数、用户列表和使用记录。Workers 运行在 Cloudflare 的全球网络上，因此请求可能在包括美国在内的多个国家或地区处理，例如在请求到达地点附近的数据中心，并按第 4 条的期限保留。",
            "如不希望内容发送至 Gemini，请不要使用 AI 功能。登录、存储和服务器处理是服务所必需的，如不希望进行这些处理，您可以停止使用并注销账号。",
          ],
        },
        {
          heading: "6. 您的权利与未成年人隐私",
          paragraphs: [
            "您可以随时在应用中查看和修改自己的信息，也可以注销账号。如需查阅、更正、删除个人信息或停止处理，请通过以下方式联系我们。",
            "未满 18 周岁者不得使用本服务，我们不会在知情的情况下收集其信息。如发现未满 18 周岁者注册，我们将删除其账号和数据。",
          ],
        },
        {
          heading: "7. 联系方式",
          paragraphs: [
            "Oh My Scrap 运营者负责个人信息保护事宜。如对本隐私政策或数据删除有任何疑问，请联系 support@ohmyscrap.app。",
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
            "收藏条目保存在请求用户的私密账号中，并保留直达原始页面的来源链接。如果用户开启公开分享，任何知道链接的人都可以查看标题、链接、缩略图、标签和摘要，但不会公开原文 HTML。",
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
