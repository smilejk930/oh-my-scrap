# Utilities (`src/utils`)

## Overview
클라이언트 측에서 공통으로 사용하는 유틸리티 함수를 제공합니다. 현재 프로필 이미지 검증 및 256×256 정사각형 압축 유틸리티(`profileImage.js`)를 포함합니다.

## Interface
- `[profileImage.js:PROFILE_IMAGE_SIZE]` — 압축된 프로필 아바타 한 변 크기(`256`px)입니다.
- `[profileImage.js:PROFILE_IMAGE_MAX_INPUT_BYTES]` — 업로드 허용 원본 이미지 최대 바이트(`10 * 1024 * 1024`, 10MB)입니다.
- `[profileImage.js:PROFILE_IMAGE_MAX_DATA_URL_LENGTH]` — Firestore `users/{uid}` 규칙과 동기화된 Data URL 최대 길이(`150000`자)입니다.
- `[profileImage.js:PROFILE_DISPLAY_NAME_MAX_LENGTH]` — Firestore `users/{uid}` 규칙과 동기화된 표시 이름 최대 길이(`50`자)입니다.
- `[profileImage.js:isValidProfilePhotoDataUrl]` — `(value) => boolean`: 허용된 래스터 이미지(`webp`/`jpeg`/`png`) base64 Data URL 형식과 길이(`24..150000`)를 검증합니다.
- `[profileImage.js:compressProfileImage]` — `(file) => Promise<string>`: 이미지 파일을 중앙 `1:1` 정사각형으로 크롭하고 `256×256` WebP(미지원·용량 초과 시 JPEG 폴백) Data URL로 압축합니다.

## Invariants
- `[profileImage.js:compressProfileImage]` — `image/svg+xml` 및 비이미지 MIME 타입과 10MB 초과 파일은 거부하며(`INVALID_TYPE` / `FILE_TOO_LARGE`), 압축 결과는 항상 `isValidProfilePhotoDataUrl`을 통과해야 반환됩니다(`COMPRESS_FAILED`).
- `[profileImage.js:isValidProfilePhotoDataUrl]` — 길이 상한(`150000`) 및 허용 포맷(`webp`, `jpeg`, `png`)은 `[firestore.rules:/users/{userId}]`의 `isValidUserFields`와 반드시 일치해야 합니다.

## Side Effects
- `[profileImage.js:compressProfileImage]` — `URL.createObjectURL` / `URL.revokeObjectURL`로 임시 Blob URL을 생성·해제하고, 오프스크린 `<canvas>` 및 `Image` 객체를 사용해 이미지를 디코딩·리사이즈합니다.

## Verification
- Run: `npm run lint`
