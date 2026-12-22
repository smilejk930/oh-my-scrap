import { normalizeLanguage } from "./translations.js";

export const LEGAL_EFFECTIVE_DATE = "2026-12-23";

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
            "If the monthly AI budget for the Free plan is used up, AI features may be paused for Free users until the next month. We will explain this in the app, and you can still save and view your scraps.",
            "Available plans, daily quota allowances, and pricing tiers may be updated with prior notice as the service evolves.",
          ],
        },
        {
          heading: "5. Prohibited Conduct",
          paragraphs: [
            "You may not use automated scripts to abuse AI quotas, circumvent rate limits or authentication checks, probe internal infrastructure, or attempt unauthorized access to another user's archive.",
            "You may not use shared spaces to distribute illegal content, sexual exploitation, hate or threats, scams or malware, or content that violates another person's copyright or privacy. Anyone can report a shared space from its page. If we confirm a violation, we may stop sharing that space.",
            "If we confirm abuse, we may restrict or delete the account after telling you the reason by email or in the app. If we must act quickly to prevent harm to the service or other users, we may restrict the account first and then tell you. If you disagree, you can appeal through the contact below, and we will review it and tell you the result.",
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
            "You must be at least 18 years old to use Oh My Scrap. Sign-up is completed only after you confirm your age and agree to these Terms and the Privacy Policy.",
            "We record the version of the documents you agreed to and when you agreed.",
          ],
        },
        {
          heading: "8. YouTube Terms of Service",
          paragraphs: [
            "Oh My Scrap uses YouTube API Services. By using Oh My Scrap, you agree to be bound by the YouTube Terms of Service (https://www.youtube.com/t/terms).",
          ],
        },
        {
          heading: "9. Changes to These Terms and Service Closure",
          paragraphs: [
            "Before we change these Terms, we will announce the changes and their effective date in the app or on the website. Changes that are unfavorable to you will be announced at least 30 days before they take effect. If an important part changes, we will ask for your agreement again. If you do not agree, you can stop using the service and delete your account.",
            "If we close the service, we will announce it in the app or on the website at least 30 days in advance so that you can review and move your saved content.",
          ],
        },
        {
          heading: "10. Liability and Governing Law",
          paragraphs: [
            "The operator is not liable for damage that occurs without the operator's intent or negligence, such as damage caused by natural disasters or outages of external services. These Terms do not limit liability for the operator's intent or negligence, or any rights you have by law.",
            "These Terms are governed by the laws of the Republic of Korea, and disputes are resolved by the court designated by applicable law. You keep any consumer rights guaranteed by the law of the country where you live.",
          ],
        },
        {
          heading: "11. Contact",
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
          heading: "Change History",
          paragraphs: [
            "2026-12-23: Added app error statistics (error type and code location only) and reports on public shared pages. After account deletion, same-day AI usage records are now deleted within 24 hours.",
            "2026-12-21: Added storage of AI Conversations about scraps. When a site blocks our server or sends no content, Google now reads the saved link and summarizes it.",
            "2026-12-20: Added checks that requests come from our official website or app (Firebase App Check). AI usage now carries over if you sign up again with the same Google account. Personal notes are no longer sent when you chat with AI about a scrap.",
          ],
        },
        {
          heading: "1. Information We Collect",
          paragraphs: [
            "Account Information: When you sign in with Google, we receive your Firebase user ID (UID), email address, and default display name. So that the operator can look up users and manage plans, we keep your UID, email address, plan, and last active time in a user list on our server.",
            "Profile & Preferences: Display name, optional uploaded profile image (compressed and stored as a Data URL), interface language, and AI preference toggle.",
            "Agreement Record: The version of the Terms and Privacy Policy you agreed to, when you agreed, and your confirmation that you are 18 or older. We do not collect your date of birth.",
            "Archive Data: URLs you save, extracted titles/thumbnails, reduced-size images of screenshots you add, AI summaries, tags, personal notes, pin/read states, recipe checklist progress, Spaces, and saved AI Insights.",
            "AI Conversations: Your questions to AI about individual scraps, the answers, and when they were created.",
            "Usage Data: We record the use of features such as opening the app, saving, searching, AI features, and sharing. Per-user records contain the date, feature, plan, and number of uses, and are stored under a value converted (hashed) from your UID. They do not include your search terms, saved content, or URLs. If a screen in the app fails, we record only the type of error and its location in our code, not the error text.",
            "Pro Launch Notice: If you ask to be notified when Pro launches, we keep the time of your request with your email address in the user list and use it only to send one launch email. We delete the request when you cancel it, delete your account, or after the email has been sent.",
            "AI Result Reports: When you report an AI result, we collect the reported result, the reason, and any note you add. We use them to review the problem and improve AI features. They are stored under a value converted (hashed) from your UID and deleted when the review is finished, when you delete your account, or after 90 days at the latest.",
            "Public Shared Page Reports: When someone reports a public shared page, we collect the address and title of the space, the reason, and any note. We use them to review the problem and do not store who sent the report. They are deleted when the review is finished, or after 90 days at the latest.",
            "Request Records for Abuse Prevention: To limit excessive requests, we record request times for each user and for each value converted (hashed) from an IP address. The IP-based records also apply to people who view a public share page without signing in.",
            "Access Logs: When you connect to the app or our server, the systems of our hosting providers, Google (Firebase Hosting) and Cloudflare, record information such as your IP address, the address requested, the time, and browser information. This also applies to visitors who are not signed in.",
            "How We Use It: Account information is used for sign-in, identity checks, user support, and plan management; profile and preferences for display and settings; the agreement record to confirm your agreement; and archive data for saving, searching, sharing, and the AI features you request. Usage data is used to understand usage and improve the service. Request records and access logs are used to prevent abuse, maintain security, and investigate errors.",
          ],
        },
        {
          heading: "2. Third-Party AI Processing (Google Gemini API)",
          paragraphs: [
            "When you use AI features, the content needed for your request is sent through our Cloudflare Workers proxy (api.ohmyscrap.app) to the Google Gemini API to generate the result. Depending on the feature, this includes webpage text, text passed along when you share a link to the app, screenshot images you add, YouTube URLs or official video metadata/descriptions, titles, URLs, tags, and summaries of saved scraps, Space names and descriptions, and your questions, instructions, and recent conversation.",
            "If a site blocks our server or returns no readable content, we send the link you saved to the Google Gemini API so that Google can read that public page directly and summarize it. In this case Google accesses the page, and we receive and store only the summary, not the page itself.",
            "Personal notes are also sent in these cases: when you save a screenshot with a note while AI analysis is on, ask your archive a question, auto-organize unassigned scraps with AI, or create an AI Insight for a Space. All or part of the notes on the scraps involved may be sent.",
            "If you turn AI analysis OFF in the Add Scrap or Re-analyze dialog, that item is saved with basic information only and its content is not sent to Gemini. This switch does not apply to questions, chats, auto-organize, or AI Insights, which send content each time you run them.",
          ],
        },
        {
          heading: "3. Data Storage & Infrastructure",
          paragraphs: [
            "Authentication is managed by Firebase Authentication. Your user settings, scraps, Spaces, and AI Insights are stored in Google Cloud Firestore (asia-northeast3 region) with access rules that allow only you to read them through the app. Content you share publicly is the exception. AI Conversations are stored on our Cloudflare server, only you can read them through the app, and they are never included in public shares or used to answer questions about your whole archive.",
            "Public Sharing: When you turn on sharing for a Space, anyone with the link can view it without signing in. The page shows a copy made when you shared or last refreshed it: the Space name and description, and each item's title, link, thumbnail, tags, and summary. It also shows the AI Insights you select, your personal notes if you choose to include them, and your display name unless you turn it off. AI Insights may contain information from your notes. Screenshot scraps are not included. When you stop sharing, the link stops working, but copies other users have already saved to their own archives remain.",
            "Fetched webpage HTML is processed in memory and discarded after your summary or answer is generated. When you chat with AI about a scrap, we fetch its page again to answer. It is not stored permanently or placed in a shared public edge cache. Save requests, including links, notes, and screenshots, are held on our server only until processing finishes or an interrupted request is cleaned up. We also keep per-site robots.txt policies, short-lived block statuses, per-user daily AI usage counts, and the user list, usage data, and request records described in Section 1.",
          ],
        },
        {
          heading: "4. Data Retention & In-App Deletion",
          paragraphs: [
            "We keep your saved data, profile, and user list entry while your account is active. You can delete individual scraps at any time. AI Conversations are kept until you delete them, and deleting a scrap also deletes its conversation.",
            "Per-user daily usage data is kept for 90 days. Records of your first and most recent use, kept to measure return visits, are removed after 400 days without activity. Totals that contain no user identifier are kept without a time limit. Daily AI usage counts older than 7 days are removed the next time you use AI. IP-based request records older than one minute are removed when the next request arrives from the same IP address, so they may remain longer if there is no further request.",
            "Access logs are deleted after up to 7 days at Cloudflare and after a few months at Firebase Hosting.",
            "When you run Profile → Delete Account and verify your identity, we delete your scraps, Spaces, AI Insights, AI Conversations, public share links, user list entry, per-user usage data, profile, and sign-in account. If our server records cannot be removed, account deletion stops and you can try again in the app. Scraps and other data already deleted by then cannot be restored.",
            "The following remain after account deletion: (1) that day's and that month's AI usage and cost records and per-minute request records, kept to prevent limits from being reset by deleting an account (daily and per-minute records are deleted automatically within 24 hours of account deletion, and monthly records at the start of the next month). To carry this usage over if you sign up again with the same Google account, we keep the daily and monthly usage and cost together with a one-way hash of your Google account ID, and delete them on the same schedule; (2) totals that contain no user identifier, including the number of deleted accounts by account age range, plan, and the optional reason you select; (3) IP-based request records that are not linked to an account; (4) copies of your public shares that other users have already saved; and (5) access logs whose retention period has not ended.",
            "How We Delete Data: When the retention period ends or you delete data, we delete the records from our database. Copies remaining in our service providers' backups are erased on their own deletion schedules. We do not keep paper records.",
          ],
        },
        {
          heading: "5. Service Providers and Overseas Processing",
          paragraphs: [
            "To provide the service, we entrust processing to the companies below. Your information may be transferred to and processed in countries outside your own over an encrypted connection when you use the relevant feature. This is necessary to provide the service you asked for.",
            "Google (Firebase Authentication): user ID, email address, and name for sign-in, processed only in the United States until you delete your account. After account deletion, it is removed from live and backup systems within 180 days, and logged sign-in IP addresses are kept for a few weeks. Google (Cloud Firestore): settings and archive data, stored in Seoul, South Korea until you delete them.",
            "Google (Firebase Hosting): processes the access logs described in Section 1 while delivering the app. This may take place in the United States and other countries where Google has facilities.",
            "Google (Firebase App Check): to confirm that requests come from our official website or app, reCAPTCHA Enterprise on the web and Play Integrity on Android process information such as your IP address, browser or device information, and app information after you sign in. This may take place in the United States and other countries where Google has facilities, and reCAPTCHA may use cookies. Our server keeps counts of the results without user identifiers. If your check fails, we also keep one record of the latest failure (time, web or app, cause, and app version) to help with support requests and prevent abuse, and delete it when a later check succeeds or you delete your account. The site is protected by reCAPTCHA, and the Google Privacy Policy (https://policies.google.com/privacy) and Terms of Service (https://policies.google.com/terms) apply.",
            "Google (Gemini API, paid service): the content described in Section 2, sent each time you use an AI feature and processed in the United States and other countries where Google operates data centers. Under the paid service, Google does not use the content sent or the responses to improve its products, and retains prompts, context, and output for 55 days to detect and prevent policy violations and for safety and security.",
            "Cloudflare (Workers): requests, AI Conversations, AI usage counts, the user list, and usage data described in Section 1. Workers run on Cloudflare's global network, so requests may be processed in the United States and other countries, such as at a data center near where the request arrives, and are kept for the periods in Section 4.",
            "Recipients and contacts: Google LLC (https://support.google.com/policies?p=privpol_privts) and Cloudflare, Inc. (privacyquestions@cloudflare.com). The legal basis for overseas transfer is Article 28-8(1)3 of Korea's Personal Information Protection Act (processing and storage needed to perform a contract).",
            "If you do not want your content sent to Gemini, do not use the AI features. Sign-in, storage, and server processing are essential, so if you do not want them, you can stop using the service and delete your account.",
          ],
        },
        {
          heading: "6. Your Rights and Minors' Privacy",
          paragraphs: [
            "You can view and edit your data in the app and delete your account at any time. To request access, correction, deletion, or suspension of processing, or to withdraw your agreement, contact us at the address below. A representative may also make a request for you. After confirming your identity or the representative's authority, we will tell you the result within 10 days of receiving the request.",
            "The service is not for anyone under 18, and we do not knowingly collect their information. If we learn that someone under 18 has signed up, we will delete the account and its data.",
          ],
        },
        {
          heading: "7. YouTube API and External Images",
          paragraphs: [
            "Oh My Scrap uses YouTube API Services. When you save a YouTube link, our server sends the video address or video ID to YouTube to look up video information. We do not send your account information or access your YouTube account. To learn how Google handles information, see the Google Privacy Policy (https://policies.google.com/privacy).",
            "Thumbnails and site icons are loaded directly to your device from external servers, such as the original site, YouTube, and GitHub. Those servers receive your IP address, browser information, and the app's web address, and may use cookies. This also applies to people who view a public share page.",
          ],
        },
        {
          heading: "8. Information Stored on Your Device and Cookies",
          paragraphs: [
            "So that the app opens quickly and works offline, your browser or app storage keeps a copy of your scraps and other archive data, your sign-in state, language and display settings, and content being shared to the app. Signing out or deleting your account removes the archive copy and sign-in state. Language and display settings may remain.",
            "We do not use cookies for advertising or visitor tracking. Google may use cookies when you sign in. You can block storage or clear stored information in your browser settings, but sign-in or some features may then stop working.",
          ],
        },
        {
          heading: "9. Security Measures",
          paragraphs: [
            "We use encrypted connections (HTTPS) to transfer information and restrict access so that only you can reach your own data. Only the operator can use administrative features. Usage data uses a value converted (hashed) from your user ID, IP-based request records use a value converted from the IP address, and secret keys used by our server are not included in the app.",
          ],
        },
        {
          heading: "10. Privacy Officer and Contact",
          paragraphs: [
            "Privacy officer: Kim Jinkwang (김진광), the individual who operates Oh My Scrap. If you have any questions about this Privacy Policy or data deletion requests, contact support@ohmyscrap.app.",
            "For advice or dispute resolution in Korea, you can contact the Personal Information Dispute Mediation Committee (1833-6972, https://www.kopico.go.kr) or the Personal Information Infringement Report Center (118, https://privacy.kisa.or.kr).",
            "Before we change this policy, we will announce the changes and their effective date in the app or on the website.",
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
            "It fetches a single publicly accessible URL only when a signed-in user asks to save or re-analyze that link, or asks AI a question about a page they saved. It does not follow links on the page or revisit it on a schedule.",
          ],
        },
        {
          heading: "2. Zero Source Retention & Attribution",
          paragraphs: [
            "Extracted webpage HTML is processed transiently in server memory solely to create a concise structured summary or to answer the user's question about a saved page, and is discarded immediately afterward. We do not archive, cache, or redistribute full source HTML.",
            "Saved items are kept in the requesting user's private account and link directly back to the original publisher page. If the user turns on public sharing, anyone with the link can view the title, link, thumbnail, tags, and summary, but not the source HTML.",
          ],
        },
        {
          heading: "3. How to Block or Opt Out",
          paragraphs: [
            "OhMyScrapBot honors robots.txt rules that name User-agent: OhMyScrapBot. Because each fetch is requested by a user, rules for User-agent: *, which are meant for automated crawlers, are not applied. To block OhMyScrapBot, add:",
            "We also honor HTTP X-Robots-Tag (noai, noimageai, nosnippet, none, max-snippet:0), W3C TDM-Reservation: 1, and HTML <meta name=\"robots\" content=\"noai\"> directives by skipping AI text processing.",
            "If a site refuses OhMyScrapBot or returns no readable content, we may send that single public URL saved by the user to the Google Gemini API so that Google reads it instead. We do not do this for sites whose robots.txt blocks OhMyScrapBot by name, where we detected one of the AI opt-out signals above, or for domains that asked us to stop.",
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
            "Free 플랜의 월 AI 예산을 모두 사용하면 다음 달까지 Free 사용자의 AI 기능이 멈출 수 있습니다. 이 경우 앱에서 이유를 알리며, 스크랩 저장과 열람은 계속할 수 있습니다.",
            "서비스 운영 정책에 따라 제공 플랜, 일일 한도 및 유료 전환 기준은 사전 안내 후 변경될 수 있습니다.",
          ],
        },
        {
          heading: "5. 금지 행위",
          paragraphs: [
            "자동화 스크립트를 통한 AI 쿼터 남용, 속도 제한 또는 인증·보안 경계 우회, 비정상적인 프록시 호출, 타인의 데이터에 대한 무단 접근 시도는 금지됩니다.",
            "불법 콘텐츠, 성착취물, 혐오·협박, 사기·악성코드, 타인의 저작권이나 개인정보를 침해하는 내용을 공유 공간으로 퍼뜨리는 행위는 금지됩니다. 공유 페이지에서 누구나 신고할 수 있으며, 위반이 확인되면 해당 공간의 공유를 중단할 수 있습니다.",
            "부정 이용이 확인되면 사유를 이메일이나 앱으로 알리고 이용을 제한하거나 계정을 삭제할 수 있습니다. 서비스나 다른 이용자의 피해를 급히 막아야 할 때는 먼저 이용을 제한한 뒤 알립니다. 조치에 동의하지 않으면 아래 문의처로 이의를 제기할 수 있으며, 확인 후 결과를 알려 드립니다.",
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
            "만 18세 이상만 Oh My Scrap을 이용할 수 있습니다. 나이를 확인하고 이 약관과 개인정보처리방침에 동의해야 가입이 완료됩니다.",
            "동의한 문서의 버전과 동의한 시각을 기록합니다.",
          ],
        },
        {
          heading: "8. YouTube 서비스 약관",
          paragraphs: [
            "이 서비스는 YouTube API 서비스를 사용합니다. Oh My Scrap을 이용하면 YouTube 서비스 약관(https://www.youtube.com/t/terms)에도 동의하는 것으로 봅니다.",
          ],
        },
        {
          heading: "9. 약관 변경 및 서비스 종료",
          paragraphs: [
            "약관을 바꿀 때는 적용 전에 바뀌는 내용과 시행일을 앱이나 웹사이트에서 알립니다. 이용자에게 불리한 변경은 시행 30일 전까지 알립니다. 중요한 내용이 바뀌면 다시 동의를 받으며, 동의하지 않으면 이용을 중단하고 계정을 삭제할 수 있습니다.",
            "서비스를 종료할 때는 저장한 내용을 확인하고 옮길 수 있도록 종료 30일 전까지 앱이나 웹사이트에서 알립니다.",
          ],
        },
        {
          heading: "10. 책임 범위 및 준거법",
          paragraphs: [
            "운영자는 천재지변, 외부 서비스의 장애 등 운영자의 고의나 과실 없이 생긴 손해에 대해서는 책임지지 않습니다. 이 약관은 운영자의 고의나 과실로 인한 책임이나 법령이 보장하는 이용자의 권리를 제한하지 않습니다.",
            "이 약관에는 대한민국 법을 적용하며, 분쟁이 생기면 관련 법령에서 정한 법원에서 해결합니다. 거주하는 국가의 법이 소비자에게 보장하는 권리는 그대로 유지됩니다.",
          ],
        },
        {
          heading: "11. 문의처",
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
          heading: "변경 내역",
          paragraphs: [
            "2026-12-23: 앱 오류 통계(오류 종류와 코드 위치만 기록)와 공개 공유 페이지 신고를 추가했습니다. 계정 삭제 후 남는 당일 AI 사용 기록은 24시간 이내에 삭제하도록 바꿨습니다.",
            "2026-12-21: 스크랩에 대한 AI 대화 저장을 추가했습니다. 사이트가 서버의 접속을 막거나 본문을 보내지 않으면, 저장한 링크를 Google이 대신 읽고 요약합니다.",
            "2026-12-20: 공식 웹사이트나 앱에서 보낸 요청인지 확인하는 절차(Firebase App Check)를 추가했습니다. 같은 Google 계정으로 다시 가입하면 AI 사용량을 이어받습니다. 스크랩에 대해 AI와 대화할 때 개인 메모는 더 이상 전송하지 않습니다.",
          ],
        },
        {
          heading: "1. 수집하는 정보",
          paragraphs: [
            "계정 정보: Google 로그인 시 Firebase 사용자 식별자(UID), 이메일 주소, 기본 표시 이름을 수집합니다. 운영자가 사용자를 조회하고 플랜을 관리할 수 있도록 UID, 이메일 주소, 이용 플랜, 마지막 접속 시각을 서버의 사용자 목록에 보관합니다.",
            "프로필 및 설정 정보: 사용자가 설정한 표시 이름, 프로필 사진(브라우저에서 정사각형으로 압축된 Data URL), 앱 언어 설정 및 AI 사용 여부 설정.",
            "동의 기록: 동의한 이용약관·개인정보처리방침의 버전, 동의한 시각, 만 18세 이상이라는 확인 여부. 생년월일은 수집하지 않습니다.",
            "보관함 데이터: 저장한 URL, 추출된 제목·썸네일, 직접 추가한 스크린샷의 축소 이미지, AI 요약 내용, 태그, 개인 메모, 핀/읽음 상태, 레시피 체크리스트 기록, 공간 및 저장한 AI 인사이트.",
            "AI 대화: 개별 스크랩에 대해 AI에게 한 질문과 답변, 작성 시각.",
            "이용 기록: 앱 열기, 저장, 검색, AI 기능, 공유 등 기능을 이용한 기록을 남깁니다. 사용자별 기록에는 날짜, 이용한 기능, 플랜, 이용 횟수가 포함되며, UID를 변환(해시)한 값으로 구분해 보관합니다. 검색어, 저장한 내용, URL은 포함하지 않습니다. 앱 화면에서 오류가 나면 오류 종류와 코드 위치만 함께 기록하며, 오류 문구는 수집하지 않습니다.",
            "Pro 출시 알림: 출시 알림을 신청하면 신청 시각을 이메일 주소와 함께 사용자 목록에 보관하고, 출시 안내 이메일을 한 번 보내는 데에만 이용합니다. 신청을 취소하거나 계정을 삭제하면, 또는 안내를 보낸 뒤에 신청 기록을 삭제합니다.",
            "AI 결과 신고: AI 결과를 신고하면 신고한 결과, 사유, 직접 작성한 내용을 수집해 문제 확인과 AI 기능 개선에 이용합니다. UID를 변환(해시)한 값으로 구분해 보관하며, 확인을 마치거나 계정을 삭제하면 삭제하고 늦어도 90일 뒤에는 삭제합니다.",
            "공개 공유 페이지 신고: 공개 공유 페이지를 신고하면 공간 주소와 제목, 사유, 직접 작성한 내용을 수집해 문제 확인에 이용합니다. 신고한 사람의 정보는 저장하지 않으며, 확인을 마치면 삭제하고 늦어도 90일 뒤에는 삭제합니다.",
            "남용 방지를 위한 요청 기록: 과도한 요청을 제한하기 위해 사용자별, 그리고 IP 주소를 변환(해시)한 값별로 요청 시각을 기록합니다. IP 기반 기록은 로그인하지 않고 공개 공유 페이지를 보는 사람에게도 적용됩니다.",
            "접속 기록: 앱과 서버에 접속하면 호스팅 회사인 Google(Firebase Hosting)과 Cloudflare의 시스템에 IP 주소, 요청한 주소, 접속 시각, 브라우저 정보 등이 기록됩니다. 로그인하지 않은 방문자에게도 적용됩니다.",
            "이용 목적: 계정 정보는 로그인, 본인 확인, 이용자 지원과 플랜 관리에, 프로필과 설정은 화면 표시와 기능 설정에, 동의 기록은 동의 사실 확인에, 보관함 데이터는 저장·검색·공유와 요청한 AI 기능 제공에 이용합니다. 이용 기록은 이용 현황 파악과 서비스 개선에, 요청 기록과 접속 기록은 남용 방지, 보안과 오류 확인에 이용합니다.",
          ],
        },
        {
          heading: "2. 제3자 AI 처리(Google Gemini API) 안내",
          paragraphs: [
            "AI 기능을 사용하면 요청에 필요한 내용이 Cloudflare Workers 프록시(api.ohmyscrap.app)를 거쳐 Google Gemini API로 전송되어 결과를 만드는 데 사용됩니다. 기능에 따라 웹페이지 본문, 앱으로 링크를 공유할 때 함께 전달된 글, 직접 추가한 스크린샷 이미지, YouTube URL 또는 공식 영상 메타데이터·설명, 저장한 스크랩의 제목·URL·태그·요약, 공간 이름과 설명, 질문·지시 내용과 최근 대화가 포함됩니다.",
            "사이트가 Oh My Scrap 서버의 접속을 막거나 본문을 보내지 않으면, 저장한 링크를 Google Gemini API로 보내 Google이 그 공개 페이지를 직접 읽고 요약하게 합니다. 이때 페이지에 접속하는 것은 Google이며, Oh My Scrap은 페이지 원문을 받지 않고 요약 결과만 저장합니다.",
            "다음 경우에는 개인 메모도 전송됩니다: AI 분석을 켠 채 메모와 함께 스크린샷을 저장할 때, 보관함에 질문할 때, 미분류 스크랩을 AI로 자동 정리할 때, 공간의 AI 인사이트를 만들 때. 해당 스크랩에 적은 메모의 전부 또는 일부가 전송될 수 있습니다.",
            "스크랩 추가/재분석 창에서 AI 스위치를 OFF로 전환하면 해당 항목은 기본 정보만 저장되고 내용이 Gemini로 전송되지 않습니다. 이 스위치는 질문, 대화, 자동 정리, AI 인사이트에는 적용되지 않으며, 이 기능들은 실행할 때마다 내용을 전송합니다.",
          ],
        },
        {
          heading: "3. 보관 위치 및 보안 인프라",
          paragraphs: [
            "인증은 Firebase Authentication으로 처리됩니다. 사용자 설정, 스크랩, 공간, AI 인사이트는 앱에서 본인만 읽을 수 있도록 접근 규칙을 적용한 Cloud Firestore(asia-northeast3 서울 리전)에 저장됩니다. 단, 직접 공개 공유한 내용은 예외입니다. AI 대화는 Cloudflare 서버에 저장되며 앱에서 본인만 볼 수 있고, 공개 공유에 포함되거나 보관함 전체에 대한 질문의 답변에 쓰이지 않습니다.",
            "공개 공유: 공간의 공유를 켜면 링크를 아는 누구나 로그인 없이 볼 수 있습니다. 공유 페이지에는 공유하거나 마지막으로 최신화한 시점의 사본이 표시되며, 공간 이름과 설명, 각 항목의 제목·링크·썸네일·태그·요약이 포함됩니다. 선택한 AI 인사이트와 포함하기로 선택한 개인 메모도 공개되고, 표시 이름은 직접 끄지 않으면 공개됩니다. AI 인사이트에는 메모에서 가져온 내용이 들어 있을 수 있습니다. 스크린샷 스크랩은 포함되지 않습니다. 공유를 중지하면 링크는 더 이상 열리지 않지만, 다른 사용자가 이미 자기 보관함에 복제한 사본은 남습니다.",
            "수집한 웹페이지 원문 HTML은 메모리에서 처리하고 요약이나 답변을 생성한 뒤 폐기하며, 영구 저장하거나 공용 엣지 캐시에 보관하지 않습니다. 스크랩에 대해 AI와 대화하면 답변을 위해 해당 웹페이지를 다시 가져옵니다. 링크, 메모, 스크린샷을 포함한 저장 요청은 처리가 끝나거나 중단된 요청이 정리될 때까지만 서버에 보관합니다. 이 밖에 사이트별 robots.txt 정책, 단기 차단 상태, 사용자별 일일 AI 사용 횟수와 1항에서 설명한 사용자 목록, 이용 기록, 요청 기록을 보관합니다.",
          ],
        },
        {
          heading: "4. 보유 기간 및 삭제(인앱 탈퇴)",
          paragraphs: [
            "저장한 데이터, 프로필, 사용자 목록 정보는 계정이 유지되는 동안 보관합니다. 개별 스크랩은 언제든 삭제할 수 있습니다. AI 대화는 직접 지울 때까지 보관하며, 스크랩을 삭제하면 그 대화도 함께 삭제합니다.",
            "사용자별 일일 이용 기록은 90일 동안 보관합니다. 재방문을 측정하기 위한 첫 이용일과 최근 이용일 등의 기록은 400일 동안 이용이 없으면 삭제합니다. 사용자 식별자가 없는 집계는 기간 제한 없이 보관합니다. 7일이 지난 일일 AI 사용 횟수는 다음에 AI를 사용할 때 삭제됩니다. 1분이 지난 IP 기반 요청 기록은 같은 IP 주소에서 다음 요청이 올 때 삭제되므로, 추가 요청이 없으면 더 오래 남을 수 있습니다.",
            "접속 기록은 Cloudflare에 최대 7일, Firebase Hosting에 몇 달간 보관된 뒤 삭제됩니다.",
            "앱 내 '프로필 수정 → 계정 삭제'를 실행하고 본인 확인을 마치면 스크랩, 공간, AI 인사이트, AI 대화, 공개 공유 링크, 사용자 목록 정보, 사용자별 이용 기록, 프로필과 로그인 계정을 삭제합니다. 서버 기록을 지우지 못하면 계정 삭제가 중단되며, 앱에서 다시 시도할 수 있습니다. 그때까지 이미 삭제된 스크랩 등의 데이터는 복구할 수 없습니다.",
            "계정을 삭제해도 다음 정보는 남습니다: (1) 계정 삭제로 한도를 초기화하는 것을 막기 위한 당일·당월 AI 사용량과 비용 기록, 분당 요청 기록(당일 기록과 분당 기록은 계정 삭제 후 24시간 이내, 당월 기록은 다음 달 초에 자동 삭제). 같은 Google 계정으로 다시 가입하면 사용량을 이어받도록 당일·당월 사용량과 비용을 Google 계정 ID의 일방향 해시와 함께 보관하며, 같은 시점에 삭제합니다. (2) 사용자 식별자가 없는 집계(가입 기간 구간, 플랜, 선택한 탈퇴 사유별 탈퇴 수 포함), (3) 계정과 연결되지 않은 IP 기반 요청 기록, (4) 다른 사용자가 이미 복제한 공개 공유의 사본, (5) 보관 기간이 지나지 않은 접속 기록.",
            "파기 절차와 방법: 보관 기간이 끝나거나 이용자가 삭제하면 데이터베이스에서 해당 기록을 삭제합니다. 처리를 맡은 회사의 백업에 남은 사본은 그 회사의 삭제 일정에 따라 지워집니다. 종이 문서로는 보관하지 않습니다.",
          ],
        },
        {
          heading: "5. 처리위탁 및 국외 이전",
          paragraphs: [
            "서비스 제공을 위해 아래 회사에 개인정보 처리를 맡깁니다. 해당 기능을 이용할 때 암호화된 통신으로 정보가 국외로 전송되어 처리될 수 있으며, 이는 이용자가 요청한 서비스를 제공하는 데 필요합니다.",
            "Google(Firebase Authentication): 로그인에 필요한 사용자 식별자, 이메일 주소, 이름을 미국에서만 처리하며 계정을 삭제할 때까지 보관합니다. 계정 삭제 후에는 운영 시스템과 백업에서 180일 이내에 제거되며, 로그인 IP 기록은 몇 주간 보관됩니다. Google(Cloud Firestore): 설정과 보관함 데이터를 대한민국 서울에 저장하며 삭제할 때까지 보관합니다.",
            "Google(Firebase Hosting): 앱 화면을 전송하면서 1항의 접속 기록을 처리합니다. 미국 등 Google 시설이 있는 국가에서 처리될 수 있습니다.",
            "Google(Firebase App Check): 공식 웹사이트나 앱에서 보낸 요청인지 확인하기 위해, 로그인한 뒤 웹에서는 reCAPTCHA Enterprise가, Android 앱에서는 Play Integrity가 IP 주소, 브라우저·기기 정보, 앱 정보 등을 처리합니다. 미국 등 Google 시설이 있는 국가에서 처리될 수 있으며, reCAPTCHA는 쿠키를 사용할 수 있습니다. 저희 서버에는 확인 결과의 횟수를 사용자 식별자 없이 저장합니다. 확인에 실패하면 문의 대응과 부정 이용 방지를 위해 사용자별로 마지막 실패 1건(시각, 웹·앱 구분, 원인, 앱 버전)도 보관하며, 이후 정상 확인되거나 계정을 삭제하면 지웁니다. 이 사이트는 reCAPTCHA로 보호되며 Google 개인정보처리방침(https://policies.google.com/privacy)과 서비스 약관(https://policies.google.com/terms)이 적용됩니다.",
            "Google(Gemini API, 유료 서비스): 2항에서 설명한 내용을 AI 기능을 이용할 때마다 전송하며, 미국 등 Google 데이터센터가 있는 국가에서 처리합니다. 유료 서비스에서는 전송한 내용과 응답을 Google 제품 개선에 사용하지 않으며, 정책 위반 탐지·방지와 안전·보안을 위해 프롬프트·맥락·출력을 55일간 보관합니다.",
            "Cloudflare(Workers): 요청 내용과 1항에서 설명한 AI 대화, AI 사용 횟수, 사용자 목록, 이용 기록을 처리합니다. Workers는 Cloudflare의 전 세계 네트워크에서 실행되므로 요청이 들어온 위치에 가까운 데이터센터 등 미국을 포함한 여러 국가에서 처리될 수 있으며, 4항의 기간 동안 보관합니다.",
            "이전받는 회사와 연락처: Google LLC(https://support.google.com/policies?p=privpol_privts), Cloudflare, Inc.(privacyquestions@cloudflare.com). 국외 이전의 근거는 개인정보 보호법 제28조의8 제1항 제3호(계약 이행에 필요한 처리위탁·보관)입니다.",
            "내용이 Gemini로 전송되기를 원하지 않으면 AI 기능을 사용하지 않으면 됩니다. 로그인, 저장, 서버 처리는 서비스에 꼭 필요하므로 원하지 않으면 이용을 중단하고 계정을 삭제할 수 있습니다.",
          ],
        },
        {
          heading: "6. 이용자의 권리 및 미성년자의 개인정보",
          paragraphs: [
            "앱에서 언제든 자신의 정보를 보고 수정할 수 있으며 계정을 삭제할 수 있습니다. 개인정보의 열람, 정정, 삭제, 처리정지를 요청하거나 동의를 철회하려면 아래 문의처로 연락해 주세요. 대리인을 통해서도 요청할 수 있습니다. 본인 또는 대리인인지 확인한 뒤 요청받은 날부터 10일 이내에 처리 결과를 알려 드립니다.",
            "만 18세 미만은 서비스를 이용할 수 없으며, 만 18세 미만의 개인정보를 알면서 수집하지 않습니다. 만 18세 미만이 가입한 사실을 확인하면 계정과 데이터를 삭제합니다.",
          ],
        },
        {
          heading: "7. YouTube API 및 외부 이미지",
          paragraphs: [
            "이 서비스는 YouTube API 서비스를 사용합니다. YouTube 링크를 저장하면 영상 정보를 확인하기 위해 서버에서 YouTube로 영상 주소나 영상 ID를 보냅니다. 이용자의 계정 정보는 보내지 않으며, 이용자의 YouTube 계정에도 접근하지 않습니다. Google의 정보 처리 방식은 Google 개인정보처리방침(https://policies.google.com/privacy)에서 확인할 수 있습니다.",
            "썸네일과 사이트 아이콘은 원문 사이트, YouTube, GitHub 등 외부 서버에서 이용자의 기기로 직접 불러옵니다. 이때 해당 서버에 IP 주소, 브라우저 정보와 앱의 웹 주소가 전달되며, 외부 서버가 쿠키를 사용할 수 있습니다. 공개 공유 페이지를 보는 사람에게도 적용됩니다.",
          ],
        },
        {
          heading: "8. 기기에 저장되는 정보와 쿠키",
          paragraphs: [
            "빠른 실행과 오프라인 이용을 위해 스크랩 등 보관함 데이터의 사본, 로그인 상태, 언어와 화면 설정, 처리 중인 공유 내용을 브라우저나 앱의 저장 공간에 보관합니다. 로그아웃하거나 계정을 삭제하면 보관함 사본과 로그인 상태를 지우며, 언어와 화면 설정은 남을 수 있습니다.",
            "광고나 방문 추적을 위한 쿠키는 사용하지 않습니다. 다만 로그인할 때 Google이 쿠키를 사용할 수 있습니다. 브라우저 설정에서 저장을 막거나 저장된 정보를 지울 수 있지만, 그러면 로그인이나 일부 기능을 이용하지 못할 수 있습니다.",
          ],
        },
        {
          heading: "9. 안전성 확보 조치",
          paragraphs: [
            "정보를 전송할 때 암호화된 통신(HTTPS)을 사용하고, 본인만 자신의 데이터에 접근하도록 제한합니다. 관리 기능은 운영자만 이용할 수 있습니다. 이용 기록에는 사용자 식별자를, IP 기반 요청 기록에는 IP 주소를 변환(해시)한 값을 사용하며, 서버에서 쓰는 비밀 키는 앱에 포함하지 않습니다.",
          ],
        },
        {
          heading: "10. 개인정보 보호책임자 및 문의처",
          paragraphs: [
            "개인정보 보호책임자: 김진광(Oh My Scrap 운영자, 개인). 개인정보 보호 및 계정 삭제 관련 문의는 support@ohmyscrap.app으로 연락해 주세요.",
            "개인정보 침해에 대한 상담이나 분쟁 해결이 필요하면 개인정보분쟁조정위원회(1833-6972, https://www.kopico.go.kr)나 개인정보침해신고센터(118, https://privacy.kisa.or.kr)에 신청할 수 있습니다.",
            "이 방침을 바꿀 때는 적용 전에 바뀌는 내용과 시행일을 앱이나 웹사이트에서 알립니다.",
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
            "로그인한 사용자가 특정 URL의 저장이나 재분석을 요청하거나, 저장한 페이지에 대해 AI에게 질문할 때만 해당 공개 URL을 조회합니다. 페이지 안의 링크를 따라가거나 주기적으로 다시 방문하지 않습니다.",
          ],
        },
        {
          heading: "2. 원문 미보관·미캐싱·출처 링크 원칙",
          paragraphs: [
            "추출한 웹페이지 HTML은 서버 메모리에서 간결한 요약을 만들거나 저장한 페이지에 대한 사용자의 질문에 답한 직후 즉시 폐기하며, 원문 HTML을 DB나 공용 엣지 캐시에 저장·재배포하지 않습니다.",
            "저장된 항목은 요청한 사용자의 비공개 보관함에 보관되며, 원문 출처 페이지로의 직접 링크를 유지합니다. 사용자가 공개 공유를 켜면 링크를 아는 누구나 제목, 링크, 썸네일, 태그, 요약을 볼 수 있지만 원문 HTML은 공개되지 않습니다.",
          ],
        },
        {
          heading: "3. 수집 거부(Opt-Out) 및 차단 방법",
          paragraphs: [
            "OhMyScrapBot은 robots.txt에서 User-agent: OhMyScrapBot을 지정한 규칙을 준수합니다. 모든 조회는 사용자의 요청으로 이루어지므로, 자동 크롤러를 대상으로 하는 User-agent: * 규칙은 적용하지 않습니다. OhMyScrapBot을 차단하려면 아래 규칙을 추가해 주세요.",
            "또한 HTTP X-Robots-Tag(noai, noimageai, nosnippet, none, max-snippet:0), W3C TDM-Reservation: 1, HTML <meta name=\"robots\" content=\"noai\"> 신호가 감지되면 본문 AI 요약을 수행하지 않습니다.",
            "사이트가 OhMyScrapBot의 접속을 거절하거나 본문을 보내지 않으면, 사용자가 저장한 해당 공개 URL 하나를 Google Gemini API로 보내 Google이 읽게 할 수 있습니다. robots.txt에서 OhMyScrapBot을 지정해 막았거나, 위 AI 거부 신호가 확인되었거나, 수집 중단을 요청한 도메인에는 이 방법을 쓰지 않습니다.",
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
            "Free プランの月間 AI 予算を使い切った場合、翌月まで Free ユーザーの AI 機能を停止することがあります。その際はアプリで理由をお知らせし、スクラップの保存と閲覧は引き続き利用できます。",
            "提供プランや日次上限は、事前の告知をもって変更される場合があります。",
          ],
        },
        {
          heading: "5. 禁止事項",
          paragraphs: [
            "自動化スクリプトによる AI クォータの悪用、レート制限や認証チェックの回避、内部システムの探索、他のユーザーのデータへの不正アクセスの試みは禁止します。",
            "違法な内容、性的搾取、憎悪・脅迫、詐欺・マルウェア、他人の著作権やプライバシーを侵害する内容を共有スペースで広めることは禁止します。共有ページから誰でも報告でき、違反が確認された場合はそのスペースの共有を停止することがあります。",
            "不正利用が確認された場合は、理由をメールまたはアプリでお知らせしたうえで、利用を制限するかアカウントを削除することがあります。サービスや他のユーザーへの被害を急いで防ぐ必要がある場合は、先に利用を制限してからお知らせします。措置に同意できない場合は下記の窓口に異議を申し立てることができ、確認後に結果をお知らせします。",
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
            "18歳以上の方のみ Oh My Scrap を利用できます。年齢を確認し、本規約とプライバシーポリシーに同意すると登録が完了します。",
            "同意した文書のバージョンと同意日時を記録します。",
          ],
        },
        {
          heading: "8. YouTube 利用規約",
          paragraphs: [
            "本サービスは YouTube API サービスを使用しています。Oh My Scrap を利用すると、YouTube 利用規約（https://www.youtube.com/t/terms）にも同意したものとみなされます。",
          ],
        },
        {
          heading: "9. 規約の変更とサービスの終了",
          paragraphs: [
            "規約を変更するときは、適用前に変更内容と発効日をアプリまたはウェブサイトでお知らせします。ユーザーに不利な変更は、発効の 30 日前までにお知らせします。重要な内容が変わる場合は、あらためて同意をいただきます。同意されない場合は、利用を中止してアカウントを削除できます。",
            "サービスを終了するときは、保存した内容を確認して移せるよう、終了の 30 日前までにアプリまたはウェブサイトでお知らせします。",
          ],
        },
        {
          heading: "10. 責任の範囲と準拠法",
          paragraphs: [
            "運営者は、天災や外部サービスの障害など、運営者の故意または過失によらずに生じた損害について責任を負いません。本規約は、運営者の故意または過失による責任や、法令が保障するユーザーの権利を制限するものではありません。",
            "本規約には大韓民国の法律を適用し、紛争は関係法令が定める裁判所で解決します。お住まいの国の法律が消費者に保障する権利は、そのまま維持されます。",
          ],
        },
        {
          heading: "11. お問い合わせ",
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
          heading: "変更履歴",
          paragraphs: [
            "2026-12-23：アプリのエラー統計（エラーの種類とコード上の位置のみ）と公開共有ページの報告を追加しました。アカウント削除後の当日の AI 利用記録は、24 時間以内に削除するよう変更しました。",
            "2026-12-21：スクラップについての AI との会話の保存を追加しました。サイトがサーバーからのアクセスを拒否するか本文を返さない場合は、保存したリンクを Google が代わりに読み取って要約します。",
            "2026-12-20：公式ウェブサイトまたはアプリからのリクエストかどうかの確認（Firebase App Check）を追加しました。同じ Google アカウントで再登録すると AI 利用量を引き継ぎます。スクラップについて AI と会話するとき、個人メモは送信しなくなりました。",
          ],
        },
        {
          heading: "1. 収集する情報",
          paragraphs: [
            "アカウント情報: Google ログイン時に Firebase ユーザー ID (UID)、メールアドレス、表示名を取得します。運営者がユーザーを確認しプランを管理できるよう、UID、メールアドレス、利用プラン、最終アクセス日時をサーバーのユーザー一覧に保管します。",
            "プロフィール・設定情報: 表示名、任意のプロフィール画像（圧縮後の Data URL）、言語設定、AI 分析のオン/オフ設定。",
            "同意の記録：同意した利用規約・プライバシーポリシーのバージョン、同意日時、18歳以上であることの確認。生年月日は収集しません。",
            "アーカイブデータ: 保存した URL、タイトル・サムネイル、追加したスクリーンショットの縮小画像、AI 要約、タグ、個人メモ、ピン留め・既読状態、レシピチェックリスト、スペース、保存した AI インサイト。",
            "AI との会話: 個々のスクラップについて AI にした質問と回答、作成日時。",
            "利用記録: アプリの起動、保存、検索、AI 機能、共有などの機能の利用を記録します。ユーザーごとの記録には日付、利用した機能、プラン、利用回数が含まれ、UID を変換（ハッシュ化）した値で区別して保管します。検索語、保存した内容、URL は含みません。アプリの画面でエラーが起きた場合は、エラーの種類とコードの位置だけを記録し、エラー本文は収集しません。",
            "Pro 提供開始のお知らせ: お知らせを申請すると、申請時刻をメールアドレスとともにユーザー一覧に保管し、提供開始のメールを1回送る目的にのみ利用します。申請を取り消したとき、アカウントを削除したとき、またはメールの送信後に申請記録を削除します。",
            "AI 結果の報告: AI の結果を報告すると、報告された結果、理由、入力した内容を収集し、問題の確認と AI 機能の改善に利用します。UID を変換（ハッシュ化）した値で区別して保管し、確認が終わったとき、アカウントを削除したとき、または遅くとも 90 日後に削除します。",
            "公開共有ページの報告：公開共有ページを報告すると、スペースのアドレスとタイトル、理由、入力した内容を収集し、問題の確認に利用します。報告した人の情報は保存せず、確認が終わったとき、または遅くとも 90 日後に削除します。",
            "不正利用防止のためのリクエスト記録: 過剰なリクエストを制限するため、ユーザーごと、および IP アドレスを変換（ハッシュ化）した値ごとにリクエスト時刻を記録します。IP ベースの記録は、ログインせずに公開共有ページを閲覧する人にも適用されます。",
            "アクセス記録: アプリやサーバーに接続すると、ホスティング会社である Google（Firebase Hosting）と Cloudflare のシステムに、IP アドレス、リクエスト先のアドレス、接続日時、ブラウザ情報などが記録されます。ログインしていない訪問者にも適用されます。",
            "利用目的: アカウント情報はログイン、本人確認、ユーザーサポート、プラン管理に、プロフィールと設定は画面表示と機能の設定に、同意の記録は同意の事実の確認に、アーカイブデータは保存・検索・共有とご要望の AI 機能の提供に利用します。利用記録は利用状況の把握とサービス改善に、リクエスト記録とアクセス記録は不正利用の防止、セキュリティ、エラーの確認に利用します。",
          ],
        },
        {
          heading: "2. 第三者 AI 処理 (Google Gemini API) について",
          paragraphs: [
            "AI 機能を利用すると、リクエストに必要な内容が Cloudflare Workers プロキシ (api.ohmyscrap.app) を経由して Google Gemini API に送信され、結果の生成に使われます。機能に応じて、ウェブページ本文、アプリにリンクを共有したときに一緒に渡された文章、追加したスクリーンショット画像、YouTube URL または公式動画メタデータ・説明文、保存済みスクラップのタイトル・URL・タグ・要約、スペースの名前と説明、質問・指示の内容と直近の会話が含まれます。",
            "サイトが Oh My Scrap のサーバーからのアクセスを拒否した場合や本文を返さない場合は、保存したリンクを Google Gemini API に送信し、Google がその公開ページを直接読み取って要約します。この場合、ページにアクセスするのは Google であり、Oh My Scrap はページの原文を受け取らず、要約結果のみを保存します。",
            "次の場合は個人メモも送信されます: AI 分析をオンにしてメモ付きでスクリーンショットを保存するとき、アーカイブに質問するとき、未分類のスクラップを AI で自動整理するとき、スペースの AI インサイトを作成するとき。対象のスクラップに書いたメモの全部または一部が送信される場合があります。",
            "スクラップ追加・再分析ダイアログで AI を OFF にすると、その項目は基本情報のみで保存され、内容は Gemini に送信されません。このスイッチは質問、会話、自動整理、AI インサイトには適用されず、これらの機能は実行するたびに内容を送信します。",
          ],
        },
        {
          heading: "3. 保管場所とセキュリティ",
          paragraphs: [
            "認証は Firebase Authentication で行います。ユーザー設定、スクラップ、スペース、AI インサイトは、アプリで本人だけが読み取れるアクセスルールを適用した Cloud Firestore (asia-northeast3) に保存されます。ただし、ご自身で公開共有した内容は例外です。AI との会話は Cloudflare のサーバーに保存され、アプリで本人だけが閲覧できます。公開共有に含まれたり、アーカイブ全体への質問の回答に使われたりすることはありません。",
            "公開共有: スペースの共有をオンにすると、リンクを知っている人は誰でもログインせずに閲覧できます。共有ページには、共有した時点または最後に更新した時点のコピーが表示され、スペースの名前と説明、各項目のタイトル・リンク・サムネイル・タグ・要約が含まれます。選択した AI インサイトと、含めることを選んだ個人メモも公開され、表示名はオフにしない限り公開されます。AI インサイトにはメモの内容が含まれる場合があります。スクリーンショットのスクラップは含まれません。共有を停止するとリンクは開けなくなりますが、他のユーザーがすでに自分のアーカイブに複製したコピーは残ります。",
            "取得したウェブページ HTML はメモリ上で処理し、要約または回答の生成後に破棄します。永続保存や共有エッジキャッシュへの保管は行いません。スクラップについて AI と会話すると、回答のためにそのウェブページを再取得します。リンク、メモ、スクリーンショットを含む保存リクエストは、処理が終わるか、中断されたリクエストが整理されるまでの間だけサーバーに保管します。このほか、サイトごとの robots.txt ポリシー、短期ブロック状態、ユーザーごとの日次 AI 利用回数、および第 1 項で説明したユーザー一覧、利用記録、リクエスト記録を保管します。",
          ],
        },
        {
          heading: "4. 保持期間とアカウント削除",
          paragraphs: [
            "保存データ、プロフィール、ユーザー一覧の情報は、アカウントが有効な間保管します。個々のスクラップはいつでも削除できます。AI との会話は削除するまで保管し、スクラップを削除するとその会話も削除します。",
            "ユーザーごとの日次利用記録は 90 日間保管します。再訪を測定するための初回利用日や直近の利用日などの記録は、400 日間利用がなければ削除します。ユーザー識別子を含まない集計は期限を設けずに保管します。7 日を過ぎた日次 AI 利用回数は、次に AI を利用したときに削除されます。1 分を過ぎた IP ベースのリクエスト記録は、同じ IP アドレスから次のリクエストが届いたときに削除されるため、その後のリクエストがなければより長く残る場合があります。",
            "アクセス記録は、Cloudflare で最大 7 日間、Firebase Hosting で数か月間保管された後に削除されます。",
            "プロフィール画面の「アカウント削除」を実行して本人確認を終えると、スクラップ、スペース、AI インサイト、AI との会話、公開共有リンク、ユーザー一覧の情報、ユーザーごとの利用記録、プロフィール、ログインアカウントを削除します。サーバーの記録を削除できない場合はアカウント削除が中断され、アプリから再試行できます。それまでに削除されたスクラップなどのデータは復元できません。",
            "アカウントを削除しても、次の情報は残ります: (1) アカウント削除による上限のリセットを防ぐための当日・当月の AI 利用量と費用の記録、分単位のリクエスト記録（当日と分単位の記録はアカウント削除後 24 時間以内、当月の記録は翌月初めに自動削除）。同じ Google アカウントで再登録した場合に利用量を引き継ぐため、当日・当月の利用量と費用を Google アカウント ID の一方向ハッシュとともに保管し、同じ時期に削除します。(2) ユーザー識別子を含まない集計（利用期間の区分、プラン、選択した削除理由ごとの削除件数を含む）、(3) アカウントに紐づかない IP ベースのリクエスト記録、(4) 他のユーザーがすでに複製した公開共有のコピー、(5) 保管期間が過ぎていないアクセス記録。",
            "削除の手順と方法: 保管期間が終わるか、ユーザーが削除すると、データベースから該当する記録を削除します。委託先のバックアップに残るコピーは、委託先の削除スケジュールに従って消去されます。紙の書類では保管しません。",
          ],
        },
        {
          heading: "5. 業務委託と国外での処理",
          paragraphs: [
            "サービス提供のため、以下の会社に個人情報の処理を委託しています。該当する機能の利用時に、情報が暗号化された通信でお住まいの国の外に送信され、処理される場合があります。これはご要望のサービスを提供するために必要です。",
            "Google（Firebase Authentication）：ログインに必要なユーザー ID、メールアドレス、名前を米国内でのみ処理し、アカウント削除まで保管します。アカウント削除後は稼働中システムとバックアップから 180 日以内に削除され、ログイン IP の記録は数週間保管されます。Google（Cloud Firestore）：設定とアーカイブのデータを韓国・ソウルに保存し、削除されるまで保管します。",
            "Google（Firebase Hosting）：アプリの画面を配信する際に、第 1 項のアクセス記録を処理します。米国など Google の施設がある国で処理される場合があります。",
            "Google（Firebase App Check）：公式ウェブサイトまたはアプリからのリクエストであることを確認するため、ログイン後に、ウェブでは reCAPTCHA Enterprise が、Android アプリでは Play Integrity が、IP アドレス、ブラウザ・端末情報、アプリ情報などを処理します。米国など Google の施設がある国で処理される場合があり、reCAPTCHA は Cookie を使用する場合があります。当サービスのサーバーには、確認結果の件数をユーザー識別子なしで保存します。確認に失敗した場合は、お問い合わせ対応と不正利用防止のため、ユーザーごとに直近の失敗 1 件（日時、ウェブ・アプリの区分、原因、アプリのバージョン）も保管し、その後正常に確認されるかアカウントを削除すると消去します。このサイトは reCAPTCHA によって保護されており、Google のプライバシーポリシー（https://policies.google.com/privacy）と利用規約（https://policies.google.com/terms）が適用されます。",
            "Google（Gemini API、有料サービス）：第 2 項に記載の内容を AI 機能の利用ごとに送信し、米国など Google のデータセンターがある国で処理します。有料サービスでは、送信した内容と応答を Google の製品改善に使用せず、ポリシー違反の検出・防止と安全・セキュリティのため、プロンプト・文脈・出力を 55 日間保管します。",
            "Cloudflare（Workers）：リクエストの内容と、第 1 項に記載の AI との会話、AI 利用回数、ユーザー一覧、利用記録を処理します。Workers は Cloudflare のグローバルネットワーク上で実行されるため、リクエストが届いた場所に近いデータセンターなど、米国を含む複数の国で処理される場合があり、第 4 項の期間保管します。",
            "移転先の会社と連絡先：Google LLC（https://support.google.com/policies?p=privpol_privts）、Cloudflare, Inc.（privacyquestions@cloudflare.com）。国外移転の根拠は、韓国の個人情報保護法第 28 条の 8 第 1 項第 3 号（契約の履行に必要な処理委託・保管）です。",
            "内容を Gemini に送信したくない場合は、AI 機能を使用しないでください。ログイン、保存、サーバー処理はサービスに不可欠なため、希望されない場合は利用を中止し、アカウントを削除できます。",
          ],
        },
        {
          heading: "6. ユーザーの権利と未成年者の個人情報",
          paragraphs: [
            "アプリでいつでも自分の情報を確認・編集し、アカウントを削除できます。個人情報の開示、訂正、削除、処理の停止を求める場合や、同意を撤回する場合は、下記までご連絡ください。代理人を通じて請求することもできます。ご本人または代理人であることを確認したうえで、請求を受けた日から 10 日以内に結果をお知らせします。",
            "18歳未満の方は本サービスを利用できず、18歳未満と知りながら情報を収集することはありません。18歳未満の方の登録が判明した場合は、アカウントとデータを削除します。",
          ],
        },
        {
          heading: "7. YouTube API と外部画像",
          paragraphs: [
            "本サービスは YouTube API サービスを使用しています。YouTube リンクを保存すると、動画情報を確認するため、サーバーから YouTube に動画の URL または動画 ID を送信します。ユーザーのアカウント情報は送信せず、ユーザーの YouTube アカウントにもアクセスしません。Google による情報の取り扱いは、Google プライバシーポリシー（https://policies.google.com/privacy）でご確認ください。",
            "サムネイルとサイトのアイコンは、元のサイト、YouTube、GitHub などの外部サーバーからお使いの端末に直接読み込まれます。その際、外部サーバーに IP アドレス、ブラウザ情報、アプリのウェブアドレスが伝わり、外部サーバーが Cookie を使用する場合があります。公開共有ページを閲覧する人にも適用されます。",
          ],
        },
        {
          heading: "8. 端末に保存される情報と Cookie",
          paragraphs: [
            "すばやい起動とオフライン利用のため、スクラップなどのアーカイブデータのコピー、ログイン状態、言語と画面の設定、処理中の共有内容を、ブラウザまたはアプリの保存領域に保管します。ログアウトするかアカウントを削除すると、アーカイブのコピーとログイン状態を消去します。言語と画面の設定は残る場合があります。",
            "広告や訪問者の追跡のための Cookie は使用しません。ただし、ログイン時に Google が Cookie を使用する場合があります。ブラウザの設定で保存を拒否したり、保存された情報を消去したりできますが、ログインや一部の機能を利用できなくなる場合があります。",
          ],
        },
        {
          heading: "9. 安全管理措置",
          paragraphs: [
            "情報の送信には暗号化された通信（HTTPS）を使用し、本人だけが自分のデータにアクセスできるよう制限しています。管理機能は運営者だけが利用できます。利用記録にはユーザー ID を、IP ベースのリクエスト記録には IP アドレスを変換（ハッシュ化）した値を使用し、サーバーで使う秘密鍵はアプリに含めません。",
          ],
        },
        {
          heading: "10. 個人情報保護責任者とお問い合わせ",
          paragraphs: [
            "個人情報保護責任者：Kim Jinkwang（김진광、Oh My Scrap を運営する個人）。プライバシーやデータ削除に関するお問い合わせは support@ohmyscrap.app までご連絡ください。",
            "韓国で個人情報の侵害に関する相談や紛争の解決が必要な場合は、個人情報紛争調停委員会（1833-6972、https://www.kopico.go.kr）または個人情報侵害申告センター（118、https://privacy.kisa.or.kr）に申請できます。",
            "本ポリシーを変更するときは、適用前に変更内容と発効日をアプリまたはウェブサイトでお知らせします。",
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
            "ログイン済みユーザーが特定の URL の保存や再分析を依頼したとき、または保存したページについて AI に質問したときのみ、その公開 URL を取得します。ページ内のリンクをたどったり、定期的に再訪問したりすることはありません。",
          ],
        },
        {
          heading: "2. 原文非保持・非キャッシュ・出典リンク原則",
          paragraphs: [
            "取得したウェブページの HTML はサーバーメモリ上で構造化要約を作成、または保存したページに関するユーザーの質問に回答した直後に破棄され、DB や共有エッジキャッシュに保存・再配布されることはありません。",
            "保存された項目はリクエストしたユーザーの非公開アカウントに保管され、元記事への直接リンクを保持します。ユーザーが公開共有をオンにすると、リンクを知っている人は誰でもタイトル、リンク、サムネイル、タグ、要約を閲覧できますが、元の HTML は公開されません。",
          ],
        },
        {
          heading: "3. 取得拒否 (Opt-Out) の設定方法",
          paragraphs: [
            "OhMyScrapBot は robots.txt で User-agent: OhMyScrapBot を指定したルールに従います。取得はすべてユーザーの依頼によるものであるため、自動クローラー向けの User-agent: * のルールは適用しません。OhMyScrapBot を拒否する場合は以下を追記してください。",
            "また、HTTP X-Robots-Tag（noai, noimageai, nosnippet, none, max-snippet:0）、W3C TDM-Reservation: 1、HTML <meta name=\"robots\" content=\"noai\"> を検知した場合も AI 本文処理を行いません。",
            "サイトが OhMyScrapBot のアクセスを拒否した場合や本文を返さない場合は、ユーザーが保存した該当の公開 URL 1 件だけを Google Gemini API に送信し、Google に読み取らせることがあります。robots.txt で OhMyScrapBot を指定して拒否しているサイト、上記の AI 拒否シグナルを確認したサイト、取得停止の申し出があったドメインには、この方法を使いません。",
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
            "如果 Free 方案的每月 AI 预算用完，Free 用户的 AI 功能可能会暂停至下个月。届时我们会在应用内说明原因，您仍可保存和查看收藏。",
            "平台可能根据运营情况在提前通知后调整方案规则及每日限额。",
          ],
        },
        {
          heading: "5. 禁止行为",
          paragraphs: [
            "禁止使用自动化脚本刷取 AI 配额、绕过速率限制或身份验证、探测后台基础设施或未经授权访问他人数据。",
            "禁止通过共享空间传播违法内容、性剥削内容、仇恨或威胁、诈骗或恶意软件，以及侵犯他人版权或隐私的内容。任何人都可以在共享页面进行举报；如确认违规，我们可能停止共享该空间。",
            "如确认存在滥用行为，我们会通过邮件或应用告知原因，并可能限制使用或删除账号。如需紧急防止服务或其他用户受到损害，我们可能先限制使用，再行通知。如对处理有异议，您可以通过下方联系方式提出申诉，我们会在核实后告知结果。",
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
            "年满 18 周岁方可使用 Oh My Scrap。确认年龄并同意本条款和隐私政策后，注册才会完成。",
            "我们会记录您同意的文件版本和同意时间。",
          ],
        },
        {
          heading: "8. YouTube 服务条款",
          paragraphs: [
            "本服务使用 YouTube API 服务。使用 Oh My Scrap 即表示您同意受 YouTube 服务条款（https://www.youtube.com/t/terms）的约束。",
          ],
        },
        {
          heading: "9. 条款变更与服务终止",
          paragraphs: [
            "变更条款时，我们会在生效前通过应用或网站公布变更内容和生效日期。对您不利的变更会在生效至少 30 天前公布。如重要内容发生变更，我们会再次征求您的同意。如不同意，您可以停止使用并删除账号。",
            "如终止服务，我们会在终止至少 30 天前通过应用或网站通知，以便您查看并转移已保存的内容。",
          ],
        },
        {
          heading: "10. 责任范围与适用法律",
          paragraphs: [
            "对于自然灾害、外部服务故障等并非因运营者故意或过失造成的损失，运营者不承担责任。本条款不限制运营者因故意或过失应承担的责任，也不限制法律保障的用户权利。",
            "本条款适用大韩民国法律，争议由相关法律规定的法院处理。您居住国家或地区的法律赋予消费者的权利不受影响。",
          ],
        },
        {
          heading: "11. 联系方式",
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
          heading: "变更记录",
          paragraphs: [
            "2026-12-23：新增应用错误统计（仅记录错误类型和代码位置）和公开共享页面举报。账号删除后保留的当日 AI 使用记录，改为在 24 小时内删除。",
            "2026-12-21：新增保存关于收藏的 AI 对话。当网站拒绝我们服务器的访问或未返回正文时，将由 Google 代为读取您保存的链接并生成摘要。",
            "2026-12-20：新增对请求是否来自官方网站或应用的验证（Firebase App Check）。使用同一 Google 账号重新注册时，将延续 AI 用量。就收藏与 AI 对话时，不再发送个人备注。",
          ],
        },
        {
          heading: "1. 我们收集的信息",
          paragraphs: [
            "账号信息：使用 Google 登录时，我们会获取您的 Firebase 用户 ID (UID)、电子邮箱及默认显示名称。为便于运营者查询用户和管理方案，我们会在服务器的用户列表中保存您的 UID、电子邮箱、使用方案和最近访问时间。",
            "个人资料与偏好：显示名称、可选上传的头像（裁剪压缩后的 Data URL）、界面语言及 AI 开关设置。",
            "同意记录：您同意的服务条款和隐私政策版本、同意时间，以及已年满 18 周岁的确认。我们不收集出生日期。",
            "收藏数据：您保存的 URL、抓取的标题与缩略图、您添加的截图的缩小图像、AI 摘要、标签、个人笔记、置顶/已读状态、食谱清单勾选状态、空间以及保存的 AI 洞察。",
            "AI 对话：您就单条收藏向 AI 提出的问题、回答及创建时间。",
            "使用记录：我们会记录打开应用、保存、搜索、AI 功能、分享等功能的使用情况。按用户保存的记录包含日期、所用功能、方案和使用次数，并以 UID 转换（哈希）后的值加以区分。其中不包含搜索词、收藏内容或 URL。应用界面出错时，我们只记录错误类型和代码位置，不收集错误文本。",
            "Pro 推出通知：您申请推出通知后，我们会将申请时间与您的邮箱地址一同保存在用户列表中，仅用于发送一封推出通知邮件。您取消申请、删除账号，或邮件发送完成后，我们会删除该申请记录。",
            "AI 结果举报：您举报 AI 结果时，我们会收集被举报的结果、原因和您填写的内容，用于核查问题和改进 AI 功能。这些信息以 UID 转换（哈希）后的值加以区分，并在核查完成或您删除账号时删除，最迟在 90 天后删除。",
            "公开共享页面举报：举报公开共享页面时，我们会收集空间的地址和标题、原因以及填写的内容，用于核查问题。我们不保存举报人的信息，并在核查完成时删除，最迟在 90 天后删除。",
            "用于防止滥用的请求记录：为限制过量请求，我们会按用户以及按 IP 地址转换（哈希）后的值记录请求时间。基于 IP 的记录也适用于未登录而查看公开分享页面的人。",
            "访问日志：当您连接应用或服务器时，托管服务商 Google（Firebase Hosting）和 Cloudflare 的系统会记录 IP 地址、请求的地址、访问时间和浏览器信息等。未登录的访问者也同样适用。",
            "使用目的：账号信息用于登录、身份验证、用户支持和方案管理；个人资料与偏好用于界面显示和功能设置；同意记录用于确认您已同意；收藏数据用于保存、搜索、分享以及提供您请求的 AI 功能。使用记录用于了解使用情况和改进服务；请求记录和访问日志用于防止滥用、保障安全和排查错误。",
          ],
        },
        {
          heading: "2. 第三方 AI 处理说明 (Google Gemini API)",
          paragraphs: [
            "当您使用 AI 功能时，请求所需的内容会通过 Cloudflare Workers 代理 (api.ohmyscrap.app) 发送至 Google Gemini API，用于生成结果。根据功能不同，内容包括网页正文、向应用分享链接时一并传入的文字、您添加的截图图像、YouTube 链接或官方视频元数据与简介、已保存收藏的标题、URL、标签和摘要、空间名称与说明，以及您的提问、指示和最近的对话。",
            "如果网站拒绝我们服务器的访问，或未返回可读取的正文，我们会将您保存的链接发送给 Google Gemini API，由 Google 直接读取该公开页面并生成摘要。此时访问该页面的是 Google，我们不会收到网页原文，只保存摘要结果。",
            "在以下情况下，个人笔记也会被发送：开启 AI 分析并连同笔记保存截图时、向收藏提问时、用 AI 自动整理未分类收藏时，以及为空间生成 AI 洞察时。相关收藏中的笔记可能会全部或部分发送。",
            "在添加或重新分析弹窗中关闭 AI 开关后，该条目仅保存基本信息，其内容不会发送至 Gemini。此开关不适用于提问、对话、自动整理和 AI 洞察，这些功能每次运行时都会发送内容。",
          ],
        },
        {
          heading: "3. 数据存储与安全",
          paragraphs: [
            "身份认证由 Firebase Authentication 提供。您的设置、收藏、空间和 AI 洞察保存在 Cloud Firestore（asia-northeast3 区域）中，访问规则仅允许您本人通过应用读取。您自行公开分享的内容除外。AI 对话保存在 Cloudflare 服务器上，仅您本人可通过应用查看，不会包含在公开分享中，也不会用于回答针对全部收藏的提问。",
            "公开分享：开启空间分享后，任何知道链接的人无需登录即可查看。分享页面显示的是您分享时或最近一次更新时的副本，包括空间名称与说明，以及每个条目的标题、链接、缩略图、标签和摘要。您选择的 AI 洞察以及您选择包含的个人笔记也会公开；除非您关闭，否则显示名称也会公开。AI 洞察中可能含有来自笔记的内容。截图收藏不包含在内。停止分享后链接将无法打开，但其他用户已复制到自己收藏中的副本仍会保留。",
            "抓取的网页原文 HTML 在内存中处理，生成摘要或回答后即销毁，不会永久存储或写入公共边缘缓存。就某条收藏与 AI 对话时，我们会重新抓取该网页以生成回答。包含链接、笔记和截图的保存请求仅在处理完成或中断的请求被清理之前保留在服务器上。此外，我们还会保留站点 robots.txt 策略、短期拦截状态、按用户统计的每日 AI 使用次数，以及第 1 条所述的用户列表、使用记录和请求记录。",
          ],
        },
        {
          heading: "4. 数据保留与账号删除",
          paragraphs: [
            "在您的账号有效期间，我们会保留您的收藏数据、个人资料和用户列表信息。您可随时删除单条收藏。AI 对话会保留至您删除为止，删除收藏时也会一并删除其对话。",
            "按用户统计的每日使用记录保留 90 天。用于衡量回访情况的首次和最近使用日期等记录，在连续 400 天未使用后删除。不含用户标识的汇总数据不设保留期限。超过 7 天的每日 AI 使用次数会在您下次使用 AI 时删除。超过 1 分钟的基于 IP 的请求记录会在同一 IP 地址的下一次请求到达时删除，因此如果没有后续请求，可能会保留更长时间。",
            "访问日志在 Cloudflare 最多保留 7 天，在 Firebase Hosting 保留数月，之后删除。",
            "在“编辑个人资料 → 删除账号”中完成身份验证后，我们会删除您的收藏、空间、AI 洞察、AI 对话、公开分享链接、用户列表信息、按用户保存的使用记录、个人资料和登录账号。如果无法清除服务器记录，账号删除将中止，您可以在应用中重试。此前已删除的收藏等数据无法恢复。",
            "删除账号后，以下信息仍会保留：(1) 为防止通过删除账号重置限额而保留的当日及当月 AI 用量与费用记录、每分钟请求记录（当日和每分钟记录在删除账号后 24 小时内自动删除，当月记录在次月初自动删除）。为便于您使用同一 Google 账号重新注册时延续用量，我们会将当日及当月用量与费用连同 Google 账号 ID 的单向哈希一并保留，并按相同时间删除；(2) 不含用户标识的汇总数据（包括按使用时长区间、方案和所选注销原因统计的注销数量）；(3) 未与账号关联的基于 IP 的请求记录；(4) 其他用户已复制的公开分享副本；(5) 保留期限尚未届满的访问日志。",
            "删除流程与方法：保留期限届满或您删除数据时，我们会从数据库中删除相应记录。受托公司备份中留存的副本会按其删除计划清除。我们不以纸质文件保存信息。",
          ],
        },
        {
          heading: "5. 委托处理与境外处理",
          paragraphs: [
            "为提供服务，我们委托以下公司处理个人信息。您使用相关功能时，信息可能通过加密连接传输到您所在国家或地区以外进行处理，这是提供您所请求的服务所必需的。",
            "Google（Firebase Authentication）：仅在美国处理登录所需的用户 ID、邮箱和姓名，保留至您注销账号。注销后，数据将在 180 天内从生产系统和备份中删除，登录 IP 记录会保留数周。Google（Cloud Firestore）：设置和收藏数据存储在韩国首尔，保留至被删除。",
            "Google（Firebase Hosting）：在传送应用页面时处理第 1 条所述的访问日志，可能在美国等 Google 设施所在国家或地区处理。",
            "Google（Firebase App Check）：为确认请求来自官方网站或应用，在您登录后，网页端的 reCAPTCHA Enterprise 和 Android 应用的 Play Integrity 会处理 IP 地址、浏览器或设备信息以及应用信息等。相关处理可能在美国等 Google 设施所在国家或地区进行，reCAPTCHA 可能使用 Cookie。我们的服务器保存不含用户标识的确认结果次数。如果检查失败，为处理咨询和防止滥用，我们还会为每位用户保留最近一次失败记录（时间、网页或应用、原因、应用版本），并在之后检查成功或您删除账号时删除。本网站受 reCAPTCHA 保护，并适用 Google 隐私权政策（https://policies.google.com/privacy）和服务条款（https://policies.google.com/terms）。",
            "Google（Gemini API，付费服务）：每次使用 AI 功能时发送第 2 条所述内容，并在美国等 Google 数据中心所在国家或地区处理。在付费服务下，Google 不会将发送的内容和响应内容用于改进其产品，并会为检测和防止违反政策以及保障安全而将提示、上下文和输出保留 55 天。",
            "Cloudflare（Workers）：处理请求内容，以及第 1 条所述的 AI 对话、AI 使用次数、用户列表和使用记录。Workers 运行在 Cloudflare 的全球网络上，因此请求可能在包括美国在内的多个国家或地区处理，例如在请求到达地点附近的数据中心，并按第 4 条的期限保留。",
            "接收方及联系方式：Google LLC（https://support.google.com/policies?p=privpol_privts）、Cloudflare, Inc.（privacyquestions@cloudflare.com）。向境外传输的依据是韩国《个人信息保护法》第 28 条之 8 第 1 款第 3 项（履行合同所需的委托处理和保存）。",
            "如不希望内容发送至 Gemini，请不要使用 AI 功能。登录、存储和服务器处理是服务所必需的，如不希望进行这些处理，您可以停止使用并注销账号。",
          ],
        },
        {
          heading: "6. 您的权利与未成年人隐私",
          paragraphs: [
            "您可以随时在应用中查看和修改自己的信息，也可以注销账号。如需查阅、更正、删除个人信息、停止处理或撤回同意，请通过以下方式联系我们。您也可以通过代理人提出请求。确认您本人或代理人的身份后，我们会在收到请求之日起 10 天内告知处理结果。",
            "未满 18 周岁者不得使用本服务，我们不会在知情的情况下收集其信息。如发现未满 18 周岁者注册，我们将删除其账号和数据。",
          ],
        },
        {
          heading: "7. YouTube API 与外部图片",
          paragraphs: [
            "本服务使用 YouTube API 服务。保存 YouTube 链接时，我们的服务器会向 YouTube 发送视频地址或视频 ID 以查询视频信息。我们不会发送您的账号信息，也不会访问您的 YouTube 账号。有关 Google 如何处理信息，请参阅 Google 隐私权政策（https://policies.google.com/privacy）。",
            "缩略图和网站图标会从原始网站、YouTube、GitHub 等外部服务器直接加载到您的设备。此时，外部服务器会收到您的 IP 地址、浏览器信息和应用的网址，并可能使用 Cookie。查看公开分享页面的人也同样适用。",
          ],
        },
        {
          heading: "8. 设备上存储的信息与 Cookie",
          paragraphs: [
            "为了快速打开和离线使用，浏览器或应用的存储空间会保存收藏等数据的副本、登录状态、语言和显示设置，以及正在处理的分享内容。退出登录或删除账号时，会清除收藏副本和登录状态，语言和显示设置可能会保留。",
            "我们不使用用于广告或访客跟踪的 Cookie，但您登录时 Google 可能会使用 Cookie。您可以在浏览器设置中阻止存储或清除已存储的信息，但这可能导致无法登录或部分功能无法使用。",
          ],
        },
        {
          heading: "9. 安全保障措施",
          paragraphs: [
            "我们使用加密连接（HTTPS）传输信息，并限制访问权限，使您的数据仅能由您本人访问。管理功能仅限运营者使用。使用记录采用由用户 ID 转换（哈希）后的值，基于 IP 的请求记录采用由 IP 地址转换后的值，服务器使用的密钥不会包含在应用中。",
          ],
        },
        {
          heading: "10. 个人信息保护负责人与联系方式",
          paragraphs: [
            "个人信息保护负责人：Kim Jinkwang（김진광，Oh My Scrap 的个人运营者）。如对本隐私政策或数据删除有任何疑问，请联系 support@ohmyscrap.app。",
            "如需在韩国就个人信息侵害进行咨询或解决纠纷，可联系个人信息纠纷调解委员会（1833-6972，https://www.kopico.go.kr）或个人信息侵害举报中心（118，https://privacy.kisa.or.kr）。",
            "变更本政策时，我们会在生效前通过应用或网站公布变更内容和生效日期。",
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
            "仅当已登录用户请求保存或重新分析某个链接，或就已保存的页面向 AI 提问时，才会访问该公开 URL。不会跟踪页面中的链接，也不会定期重复访问。",
          ],
        },
        {
          heading: "2. 原文不留存、不缓存与来源链接原则",
          paragraphs: [
            "提取的网页 HTML 仅在服务端内存中用于生成简洁的结构化摘要或回答用户对已保存页面的提问，随后立即销毁，绝不保存或写入公共边缘缓存，也不对外再分发。",
            "收藏条目保存在请求用户的私密账号中，并保留直达原始页面的来源链接。如果用户开启公开分享，任何知道链接的人都可以查看标题、链接、缩略图、标签和摘要，但不会公开原文 HTML。",
          ],
        },
        {
          heading: "3. 如何拒绝抓取 (Opt-Out)",
          paragraphs: [
            "OhMyScrapBot 遵守 robots.txt 中指定 User-agent: OhMyScrapBot 的规则。由于每次访问均由用户请求触发，面向自动爬虫的 User-agent: * 规则不适用。如需禁止 OhMyScrapBot，请添加：",
            "若页面包含 HTTP X-Robots-Tag（noai, noimageai, nosnippet, none, max-snippet:0）、W3C TDM-Reservation: 1 或 HTML <meta name=\"robots\" content=\"noai\"> 信号，系统也会跳过 AI 正文分析。",
            "如果网站拒绝 OhMyScrapBot 的访问或未返回正文，我们可能会将用户保存的该公开 URL（仅此一个）发送给 Google Gemini API，由 Google 代为读取。对于在 robots.txt 中点名禁止 OhMyScrapBot 的网站、已检测到上述 AI 拒绝信号的网站，以及要求停止抓取的域名，我们不会使用此方式。",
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
