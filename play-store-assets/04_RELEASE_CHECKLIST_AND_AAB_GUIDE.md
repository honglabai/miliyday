# 슬기로운 병영생활 — Google Play 런칭 체크리스트 & Android App Bundle (`.aab`) 빌드 가이드

## 1. 사전 정비 완료 내역 (이번 작업 반영)
- **Android 패키지명(`applicationId`)**: `com.kobujang.mili` → **`com.honglabai.miliyday`**
- **Android 앱 표시명(`app_name`)**: `MiliConnect` → **`슬기로운 병영생활`**
- **운영 도메인(`SITE_URL`)**: `https://milyday.honglabai.com`
- **웹 정책 페이지 추가**:
  - `https://milyday.honglabai.com/privacy.html` (개인정보처리방침)
  - `https://milyday.honglabai.com/delete-account.html` (계정 및 데이터 삭제 안내)
- **Target / Compile SDK**: Android API 36 (`android/variables.gradle` 기준, Google Play 최신 요건 충족)

---

## 2. 배포 전 필수 확인 사항 (웹 + Supabase + Android)

1. **웹 배포 (`main` 푸시 → Vercel 자동 배포)**
   - `public/privacy.html`, `public/delete-account.html`이 `https://milyday.honglabai.com/privacy.html` 및 `/delete-account.html`로 정상 열리는지 브라우저에서 확인합니다.
2. **Supabase Auth 리다이렉트 URL & 보안 설정 (`nxcleinpamivgbpydzoq`)**
   - Supabase Dashboard → **Authentication → URL Configuration**:
     - **Site URL**: `https://milyday.honglabai.com`
     - **Redirect URLs**에 추가:
       - `https://milyday.honglabai.com/auth/callback`
       - `https://miliyday.vercel.app/auth/callback`
       - `com.honglabai.miliyday://auth/callback` *(네이티브 딥링크 전환 시)*
   - **Authentication → Providers → Email**: Leaked Password Protection 활성화 권장.
   - **Edge Function `delete-account`**: `ACCOUNT_DELETION_VERIFIED=true` 환경 변수 상태가 실제 탈퇴 동작과 일치하는지 최종 확인 (Play Console 계정 삭제 심사 시 테스트할 수 있음).
3. **Android 런처 아이콘 동기화**
   - `play-store-assets/01-app-icon-512x512.png`를 Android Studio → **Image Asset Studio** (`app/src/main/res` 우클릭 → New → Image Asset)에 넣어 `mipmap-*` 적응형 아이콘(Adaptive Icon)으로 반영하면 앱 설치 아이콘과 스토어 아이콘이 완벽히 통일됩니다.

---

## 3. 서명된 `.aab` (Android App Bundle) 빌드 절차

Google Play는 `.apk`가 아닌 서명된 **`.aab`** 파일만 허용합니다.

### ① 정적 웹 빌드 + Capacitor 동기화
```bash
cd /Users/kobujang/Desktop/cording/miliyday
# .env.local 에 NEXT_PUBLIC_SUPABASE_URL 과 NEXT_PUBLIC_SUPABASE_ANON_KEY 가 설정되어 있어야 합니다.
npm run build
npm run mobile:sync
```

### ② 업로드 키스토어 (자동 생성 완료 — 절대 Git 커밋 금지!)
- 위치: `/Users/kobujang/Desktop/cording/.miliyday-signing/upload.p12` (`upload.password`와 함께 권한 `600`으로 보관, Git 저장소 외부)
- 별칭(Alias): `miliyday-upload` (PKCS12 · RSA 2048 · 10,000일)
- 키스토어 파일과 비밀번호 파일은 안전한 외장 백업/패스워드 매니저에 별도 보관하세요.

### ③ Release `.aab` 재빌드 명령 (버전 업데이트 시)
1. `android/app/build.gradle`의 `versionCode`(+1)와 `versionName`(예: `"1.0.1"`)을 올립니다.
2. 아래 명령으로 웹 빌드 → Capacitor 동기화 → 서명된 `.aab` 생성을 한 번에 실행합니다:
```bash
cd /Users/kobujang/Desktop/cording/miliyday
npm run build -- --webpack && npx cap sync android
JAVA_HOME="/Applications/Android Studio.app/Contents/jbr/Contents/Home" \
ANDROID_HOME="$HOME/Library/Android/sdk" \
MILIYDAY_SIGN_DIR="/Users/kobujang/Desktop/cording/.miliyday-signing" \
./android/gradlew -p android bundleRelease --no-daemon
```
3. 생성 결과물: `android/app/build/outputs/bundle/release/app-release.aab`

---

## 4. Google Play Console 업로드 순서

1. **앱 만들기**: 앱 이름 `슬기로운 병영생활 - 전역일 계산기·곰신·월급·휴가`, 기본 언어 `한국어`, 앱 · 무료.
2. **정책 → 앱 콘텐츠**: `02_DATA_SAFETY_AND_CONTENT_RATING.md` 기준으로 개인정보처리방침 URL, 앱 액세스(심사용 테스트 계정), 광고 없음, IARC 콘텐츠 등급, 타겟층(만 16세 이상/13세 이상), 데이터 보안(`예` + 계정 삭제 URL) 모두 완료.
3. **성장 → 스토어 등록정보 → 기본 스토어 등록정보 (한국어)**:
   - 문구: `01_STORE_LISTING_KO.md`에서 앱 이름·간단한 설명·자세한 설명 복사
   - 앱 아이콘: `01-app-icon-512x512.png`
   - 그래픽 이미지: `02-feature-graphic-1024x500.png`
   - 휴대전화 스크린샷: `03` ~ `08` (6장 순서대로 업로드)
   - 10인치 태블릿 스크린샷: `09` ~ `10` (2장 업로드)
4. **테스트 트랙 배포**:
   - **내부 테스트(Internal Testing)**에 `app-release.aab` 업로드 후 실기기 설치·로그인·전역일·월급·휴가·커뮤니티·탈퇴 테스트
   - 2023년 11월 이후 생성된 개인 개발자 계정은 프로덕션 전 **비공개 테스트(Closed Testing · 테스터 12명 이상 · 14일 연속 옵트인)** 완료 필수
5. **프로덕션 출시 제출**: `01_STORE_LISTING_KO.md`의 출시 노트를 입력하고 심사 제출!
