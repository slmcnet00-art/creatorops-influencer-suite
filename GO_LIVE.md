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
