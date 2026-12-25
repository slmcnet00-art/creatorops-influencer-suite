# Render → Google Cloud 이전 시나리오 (OS · 통합 솔루션)

목표: OS와 솔루션을 Google Cloud 한 프로젝트(서울, `asia-northeast3`)에서 운영합니다.

CreatorOps와 ContentFlow는 **통합 솔루션 하나**로 옮깁니다. 사용자가 보는 화면·주소·로그인은 CreatorOps 하나이고,
ContentFlow는 그 뒤에서 제작·발행·댓글/DM을 처리하는 내부 엔진으로만 남습니다(자체 화면과 로그인은 닫음).
엔진 코드가 Python이라 프로세스는 둘이지만, 배포·이전·되돌리기는 한 묶음으로 합니다.
이 문서는 순서와 판단 기준입니다. 서비스별 명령은 각 저장소의 `deploy/gcp/README.md`에 있습니다.

아래 명령은 실제 프로젝트에서 실행해 보지 않았습니다. 표의 수치는 2026-12-25에 Render API로 읽은 값입니다.

## 1. 지금 구조

| 서비스 | Render 서버 | 리전 | DB | DB 사용량 | 파일 |
| --- | --- | --- | --- | --- | --- |
| OS 웹 `miping-os-pilot` | Node, 자동 배포 | 싱가포르 | `miping-os-db` (PG 18) | 약 164MB | Cloudflare R2 |
| OS 작업자 `miping-os-agent-worker` | Node, 포트를 열지 않음 | 싱가포르 | 위와 같은 DB | | |
| ContentFlow `contentbot-ep3b` | Python, 수동 배포 | | `contentbot-db-ep3b` (PG 18, 오리건) | 약 282MB / 1GB | Google Drive |
| CreatorOps API·화면 | Node / 정적 | | Supabase (로그인 포함) | 미확인 | |
| AdFlow `adflow` + 일일 작업 | Docker | 싱가포르 | `adflow-db` (PG 18) | 약 166MB | 미확인 |

OS는 세 솔루션을 주소로 호출합니다(작업 지시, 결과·비용 수집, 원칙 전달). DB를 같이 쓰지 않습니다.

## 2. 이전 후 구조

- 서버: 모두 Cloud Run. OS 작업자만 포트를 열지 않으므로 Cloud Run 작업자 풀(worker pool)로 올립니다.
- Cloud SQL (PostgreSQL 18) 1대에 DB를 서비스별로 따로 둡니다: `os`, `contentflow`, (AdFlow를 옮길 때) `adflow`.
- CreatorOps DB는 Supabase 그대로. 로그인·권한이 Supabase에 묶여 있습니다.
- 파일 저장소(R2, Drive)는 그대로.

ContentFlow의 `DATABASE_SCHEMA` 설정과 `scripts/copy_database.py`는 한 DB 안에 여러 서비스를 넣어야 할 때 쓰는
대안입니다. Cloud SQL에서는 DB를 따로 만들면 되므로 `pg_dump`/`pg_restore`가 더 단순합니다.

## 3. 먼저 확인할 것

- Cloud SQL이 PostgreSQL 18을 지원하는지. Render DB가 18이라, 대상이 더 낮은 버전이면 덤프를 그대로 복원할 수 없습니다.
- Cloud Run 작업자 풀을 서울 리전에서 쓸 수 있는지. 안 되면 OS 작업자는 작은 VM(Compute Engine)에 올립니다.
- OS 코드가 읽는 Render 전용 값: `RENDER_EXTERNAL_URL`(자기 주소), `RENDER_GIT_COMMIT`(버전 표시), `RENDER=true`(환경 표시).
  Cloud Run에서는 같은 이름으로 직접 넣어 줍니다.
- OS의 DB 접속: Cloud SQL 유닉스 소켓을 쓰면 `DATABASE_SSL_MODE=disable` (OS `server/index.mjs` 주석 참고).
- **OS 코드에 솔루션 주소가 직접 적혀 있습니다.** `server/integrations/creatorops.mjs`, `contentflow.mjs` 등 15개 파일에
  `creatorops-suite-api.onrender.com`, `contentbot-ep3b.onrender.com`, `adflow-5ieh.onrender.com`, `miping-os-pilot.onrender.com`이
  상수로 들어 있습니다. 솔루션을 옮기기 전에 OS에서 이 주소들을 설정값으로 빼야 합니다(OS 저장소 작업).
  자체 도메인을 먼저 붙이면 주소를 한 번만 바꾸면 됩니다.
- 자체 도메인을 쓸지. 쓰면 아래 "주소 변경" 작업이 이번 한 번으로 끝납니다.

## 4. 단계

이전 전에 끝낼 일(통합 마무리): 운영에서 통합 화면 확인 → ContentFlow 자체 화면·로그인 닫기.
닫은 뒤에는 엔진에서 밖으로 열려 있어야 하는 주소가 채널 로그인 콜백, `/l/<코드>` 링크, 미디어 주소, OS 연동 주소뿐입니다.

| 단계 | 내용 | 운영 중단 | 되돌리기 |
| --- | --- | --- | --- |
| 0 준비 | 프로젝트·Artifact Registry·Cloud SQL·Secret Manager | 없음 | 삭제 |
| 1 리허설 | 각 DB 덤프를 Cloud SQL에 복원하고 서버를 띄워 확인. 발송·발행·작업자는 끈 채로 | 없음 | 삭제 |
| 2 OS | 작업자→웹 순서로 멈춤 → 덤프·복원 → 구글에서 웹·작업자 기동 → 주소 전환 | 덤프·복원 시간 | Render OS 재기동 |
| 3 통합 솔루션 | 엔진 멈춤 → 엔진 DB 덤프·복원 → 엔진·API·화면을 함께 기동 → 주소 전환. CreatorOps DB(Supabase)는 이동 없음 | 덤프·복원 시간 | 주소 원복, Render 재기동 |
| 4 정리 | 1~2주 관찰 후 Render 서비스·DB 종료. 종료 전 마지막 덤프 보관 | 없음 | 종료 전까지 |

DB가 모두 300MB 미만이라 덤프·복원은 몇 분 단위로 예상됩니다. 실제 시간은 1단계에서 잽니다.

### 리허설에서 꼭 끌 것

사본 DB로 띄운 서버가 실제 고객에게 발송·발행하지 않도록 합니다.

- OS: 작업자를 띄우지 않거나 `AGENT_WORKER_STANDBY=true`, `OS_AI_AUTOMATION_ENABLED=false`
- ContentFlow: `CONTENTFLOW_MESSAGE_AUTOMATION_LIVE_ENABLED`, `CONTENTFLOW_FOLLOW_GATE_LIVE_ENABLED`를 넣지 않음.
  예약 발행 스케줄러가 서버 안에서 돌기 때문에, 사본 DB의 예약 글은 미리 보류 상태로 바꾸거나 채널 토큰 키를 넣지 않습니다.
- CreatorOps: Gmail 값을 넣지 않음

### 한쪽만 켜야 하는 것

- OS 작업자: Render와 구글에서 동시에 돌면 같은 작업이 두 번 실행됩니다. 2단계에서 Render 작업자를 먼저 멈춥니다.
- ContentFlow: 예약 발행·댓글 수집이 서버 안 스케줄러라 같은 이유로 한쪽만 켭니다.
- CreatorOps 일일 작업: GitHub Actions가 Render API를 호출합니다. 3단계에서 Cloud Scheduler로 바꾸고 기존 것은 끕니다.

## 5. 주소가 바뀌면 다시 등록할 곳

| 무엇 | 어디에 |
| --- | --- |
| OS → 솔루션 호출 주소 | OS 설정 (연동 가이드 `docs/solution-integration-guide.md` 4장) |
| 솔루션 → OS 승인 확인 주소 | CreatorOps API `OS_ORIGIN`, ContentFlow `OS_ORIGIN` (비우면 기존 Render 주소) |
| 솔루션 → OS 웹훅 주소 | CreatorOps 관리자 화면의 OS 웹훅 설정 |
| CreatorOps → ContentFlow | API `CONTENTFLOW_ORIGIN`, 화면 빌드 `VITE_CONTENTFLOW_ORIGIN` |
| ContentFlow 자기 주소 | `PUBLIC_BASE_URL`, `LINK_TRACKING_BASE_URL` |
| 채널 로그인 콜백 | Meta·TikTok·Google·네이버 개발자 콘솔 (기존 주소는 지우지 않고 추가) |
| Gmail 발송 인증 콜백 | Google Cloud Console OAuth 클라이언트, CreatorOps `GOOGLE_OAUTH_REDIRECT_URI` |
| CreatorOps 화면 주소 | Supabase Site URL / Redirect URLs, API `CORS_ORIGIN`·`FRONTEND_URL` |

같은 값을 유지해야 하는 비밀값(바뀌면 저장된 데이터를 못 읽음):
OS `SESSION_SECRET`·`MEMBER_PASSWORD`·`MIPING_PAYROLL_ENCRYPTION_KEY`,
ContentFlow `TOKEN_ENCRYPTION_KEY`·`SECRET_KEY`·`MEDIA_URL_SECRET`,
CreatorOps `LLM_OPS_ENCRYPTION_KEY`, 그리고 서비스 사이의 연동 토큰 전부.

## 6. 단계별 완료 기준

- OS: `/api/health` 정상, 대표자 로그인, 기존 프로젝트·자료 열람, 작업자가 대기 작업 1건 처리, R2 파일 열기
- 통합 솔루션: API `/health` 200, 로그인, 브랜드·캠페인 유지, 자체 제작 탭이 이전과 같은 데이터로 열림,
  엔진 `/health`의 `status`·`database`·`scheduler.healthy`, OS 웹훅 전달 기록 정상
- OS ↔ 솔루션: OS에서 각 솔루션 조회 1건씩 성공(200), 잘못된 토큰은 401

## 7. 이 문서에 없는 것

- AdFlow: 저장소를 보지 않았습니다. OS 연동 대상이므로 같은 방식(덤프·복원 + Cloud Run)으로 옮기되 별도 확인이 필요합니다.
- DataFlow와 `miping-data-dashboard`(DB 약 2.9GB): 이번 범위 밖입니다.
- 비용 견적: Cloud Run 상시 인스턴스(작업자·스케줄러가 있는 서비스)와 Cloud SQL 최소 사양 기준으로 따로 계산해야 합니다.
