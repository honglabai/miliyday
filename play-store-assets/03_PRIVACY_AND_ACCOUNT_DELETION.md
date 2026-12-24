# 개인정보처리방침 및 계정 삭제 안내 (문서 원본)

이 문서는 Play Console 및 웹 호스팅용 정적 페이지와 내용이 동일합니다.
- **개인정보처리방침 라이브 URL**: `https://milyday.honglabai.com/privacy.html` ([public/privacy.html](file:///Users/kobujang/Desktop/cording/miliyday/public/privacy.html))
- **계정 및 데이터 삭제 안내 라이브 URL**: `https://milyday.honglabai.com/delete-account.html` ([public/delete-account.html](file:///Users/kobujang/Desktop/cording/miliyday/public/delete-account.html))

---

## 개인정보처리방침 요약
- **운영자 / 보호책임자**: honglabai (홍은선) · `honglabai@gmail.com`
- **수집 항목**:
  - 회원가입·로그인: 이메일, 비밀번호(암호화) 또는 Google OAuth 식별자
  - 프로필(가입 시 필수): 이름, 공개 닉네임, 회원 유형(현역병/여자친구/가족/친구), 군종·계급·입대일(현역병), 약관·개인정보 동의 이력
  - 서비스 이용(선택): 프로필 사진, 용사 연동 신청/승인 내역, 휴가 일정·일수·메모, 커뮤니티·생활공유 게시글·댓글·사진·좋아요·북마크, 초대코드·밀포인트 적립 내역
  - 비회원 체험(게스트): 기기 로컬 저장소(`localStorage`)에만 보관, 서버 미전송
- **인프라 및 보안**: Supabase(AWS 도쿄 리전)·Vercel 정적 호스팅, 전 구간 TLS 암호화, Postgres RLS(행 단위 보안) 적용
- **보유 기간**: 회원 탈퇴 시 지체 없이 파기 (법령상 보존 의무 제외)

---

## 계정 및 데이터 삭제 정책 요약
1. **앱/웹 즉시 삭제**: 로그인 → 우측 상단 프로필(마이페이지) → 하단 **회원 탈퇴** 버튼 → 확인 즉시 `delete-account` Edge Function을 통해 인증 계정(`auth.users`)과 모든 연관 DB 기록 영구 삭제
2. **이메일 삭제 요청**: 앱 접속 불가 시 가입 이메일에서 `honglabai@gmail.com`으로 요청 → 본인 확인 후 영업일 7일 이내 영구 삭제
3. **삭제 범위**: 인증 계정, 프로필, 게시글·댓글·첨부 사진, 휴가 일정/예산, 용사 연동 내역, 탈퇴자 포인트 원장·초대 기록, 기기 로컬 캐시
4. **익명화 보존 범위**: 초대 보상으로 이미 다른 회원에게 지급된 상대방 포인트 원장의 잔액 및 이력(탈퇴자 ID 참조 제거)
