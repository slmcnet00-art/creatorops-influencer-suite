# CreatorOps 운영 시작 절차

처음 실제 운영을 시작할 때 한 번 하는 일입니다. 위에서부터 순서대로 진행합니다.

## 1. 데이터베이스

1. Supabase SQL Editor에서 `supabase/schema.sql` 전체를 실행합니다. 새 데이터베이스는 이 파일
   하나로 끝납니다. `supabase/migrations/`는 예전 데이터베이스를 올릴 때만 쓰며, 빈
   데이터베이스에 단독으로 실행하면 실패합니다.
2. 앱에서 Owner가 될 이메일로 가입하고 인증 메일을 확인합니다. 이 시점에는 "접근 권한이
   없습니다" 화면이 나오는 것이 정상입니다.
3. `supabase/bootstrap_first_owner.sql`의 이메일을 바꿔 실행합니다. 다시 로그인하면 Owner로
   들어갑니다.
4. 이후 팀원은 가입한 뒤 Owner가 관리자 화면(`/admin`)에서 역할과 담당 브랜드를 지정합니다.

## 2. API 서버 환경변수 (Render `creatorops-suite-api`)

| 변수 | 없으면 |
| --- | --- |
| `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` | 배포가 헬스체크에서 실패합니다. |
| `LLM_OPS_ENCRYPTION_KEY` | AI 기능 전부가 503을 반환합니다. `openssl rand -base64 32`로 한 번 만들고 따로 보관합니다. 잃어버리면 저장된 AI 기록을 읽을 수 없습니다. |
| `OPENAI_API_KEY` | 추천·멘트·전략·가이드 생성이 동작하지 않습니다. |
| `YOUTUBE_DATA_API_KEY` | YouTube 발굴과 지표 갱신이 동작하지 않습니다. |
| `GMAIL_CLIENT_ID`, `GMAIL_CLIENT_SECRET`, `GOOGLE_OAUTH_REDIRECT_URI` | 메일 발송이 동작하지 않습니다. |
| `CRON_SECRET` | 일일 자동 작업이 503을 반환합니다. GitHub 저장소 시크릿 `CREATOROPS_CRON_SECRET`과 같은 값이어야 합니다. |
| `BROWSERLESS_TOKEN` | Instagram 게시물 지표 수집이 서버 내 브라우저에 의존하게 되며, Render 기본 환경에서는 동작이 확인되지 않았습니다. |

설정 후 `https://<API 주소>/health`가 200을 반환하고 `readiness.integrations`의 `openai`, `data-room`이
`configured`인지 확인합니다.

## 3. 관리자 화면에서 할 일

- AI 정책 4종(추천, 섭외 메시지, 캠페인 전략, 콘텐츠 가이드)을 '활성'으로 설정합니다. 활성 정책이
  없으면 해당 AI 기능은 사용할 수 없다는 안내가 나옵니다.
- 팀원의 역할과 담당 브랜드를 지정합니다.

## 4. 첫 사용

새 워크스페이스는 비어 있습니다. 왼쪽 위 `+`로 브랜드를 만들고 캠페인을 추가한 뒤 시작합니다.
발굴한 크리에이터는 이메일이 비어 있으므로, 메일 발송 전에 연락처를 직접 입력해야 합니다.

## 5. 알아둘 제한

- API 서버는 인스턴스 1개로 운영합니다. 요청 제한과 발송 잠금이 서버 메모리에 있습니다.
- 배포·재시작 중 진행 중이던 메일 발송 작업은 15분 뒤 "수동 확인 필요"로 표시되며, 닫기 전까지
  새 발송이 막힙니다. 중복 발송은 일어나지 않습니다.
- Render 무료 플랜은 한동안 요청이 없으면 서버가 잠들어, 다음 첫 요청이 1분가량 걸릴 수 있습니다.

## 6. 자체 제작(ContentFlow) 연결

통합 화면의 자체 제작 메뉴는 ContentFlow 서버와 연결해 씁니다. 두 서비스를 모두 배포해야 합니다.

### 배포 순서

1. **ContentFlow를 먼저 배포합니다.** 서버가 시작될 때 필요한 컬럼(연결 권한 5개, 세션 범위 1개)과
   로그인 티켓 테이블을 스스로 추가합니다. 기존 연결과 로그인은 그대로 유지됩니다.
2. **CreatorOps를 배포합니다.** 이 순서가 바뀌면 통합 화면의 새 탭이 "연결을 확인해주세요" 오류를 냅니다.
3. **ContentFlow → 통합 워크스페이스 연결 페이지에서 연결 코드를 새로 발급합니다.** 필요한 항목만 체크합니다.

   | 체크박스 | 켜면 통합 화면에서 되는 일 |
   | --- | --- |
   | 댓글·DM 답장 허용 | 댓글 공개 답글, DM 답장, 완료 처리, 자동 응답 규칙 만들기·수정·켜기 |
   | 로그인 없이 열기 허용 | ContentFlow 화면 링크를 로그인 없이 열기 (해당 브랜드 범위만) |
   | 예약 만들기·변경·취소 허용 | Drive 파일로 새 예약 만들기, 예약 글의 문구·시간 수정, 예약 취소 |
   | 즉시 발행 허용 | 대기 중인 예약을 바로 실제 채널에 올리기 (되돌릴 수 없음) |
   | 초안 생성 허용 | 숏폼 대본·촬영 패키지, 이미지 기획, 글 초안 생성 (건마다 AI 사용료 발생) |

4. **CreatorOps → 자체 제작 → 연결 설정에 코드를 입력합니다.** Owner·Admin·Manager만 할 수 있습니다.
   이전에 연결한 코드는 체크박스가 모두 꺼진 읽기 전용 상태이므로, 새 기능을 쓰려면 다시 연결해야 합니다.

### 배포 후 직접 확인할 것

- 댓글 탭에서 답글 1건, DM 탭에서 답장 1건을 실제 계정으로 보내 본다.
- 예약·발행 탭에서 예약 글 시간을 바꾸고, ContentFlow 화면에서 같은 시간으로 보이는지 확인한다.
  (예약 시간은 ContentFlow 서버 시간 기준입니다. 화면에 서버의 현재 시각이 함께 표시됩니다.)
- 제작 보드의 기획 카드에서 초안을 1건 만들어 소요 시간을 확인한다. 대기 한도는 150초입니다.
- 자동 응답은 ContentFlow 환경변수 `CONTENTFLOW_MESSAGE_AUTOMATION_LIVE_ENABLED=true`일 때만 켤 수 있습니다.
  꺼져 있으면 규칙을 켤 때 "서비스 설정에서 잠겨 있습니다"라고 나옵니다.

### 배포 전 로컬 점검 (선택)

두 서비스의 실제 코드를 한 컴퓨터에서 연결해 38개 항목을 확인합니다. 임시 SQLite 파일만 쓰며,
운영 서버 주소는 받지 않습니다. AI 키가 없으므로 초안 생성은 "AI 키 필요" 오류가 전달되는지만 봅니다.

```bash
# ContentFlow 저장소에서
export DATABASE_URL=sqlite:////tmp/cf-check.db ADMIN_EMAIL=check@test.invalid ADMIN_PASSWORD='<임시 비밀번호>'
uvicorn app.main:app --port 8791 &
python scripts/seed_local_check.py
# 브라우저로 http://127.0.0.1:8791 에 위 계정으로 로그인 → 통합 워크스페이스 연결 → "즉시 발행 허용"만 빼고 체크박스를 모두 켜고 코드 발급

# CreatorOps 저장소에서
CONTENTFLOW_CODE='<발급한 코드>' node scripts/contentflow-local-check.mjs
```
