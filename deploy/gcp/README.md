# 통합본을 Google Cloud에 새로 구축하기

기존 사이트(Render)와 기존 DB는 건드리지 않고, 통합본을 별도 주소와 별도 DB로 올리는 절차입니다.
명령의 `<...>`만 바꿔 순서대로 실행합니다. 이 명령들은 아직 실제 프로젝트에서 실행해 보지
않았습니다. 같은 기반 이미지에서 의존성 설치, 서버 기동(`/health` 200), 내장 브라우저 실행까지만 확인했습니다.

구성: 화면과 API 모두 Cloud Run, DB·로그인은 Supabase 새 프로젝트, 일일 작업은 Cloud Scheduler.

## 0. 프로젝트

YouTube API 할당량 승인은 Google Cloud 프로젝트 단위입니다. 승인받은 기존 프로젝트를 그대로
쓰는 것을 권합니다. 새 프로젝트는 기본 할당량(하루 10,000)부터 시작합니다.

```bash
gcloud config set project <PROJECT_ID>
gcloud config set run/region asia-northeast3
gcloud services enable run.googleapis.com cloudbuild.googleapis.com artifactregistry.googleapis.com cloudscheduler.googleapis.com secretmanager.googleapis.com
gcloud artifacts repositories create creatorops --repository-format=docker --location=asia-northeast3
```

## 1. Supabase 새 프로젝트

1. 프로젝트를 만들고 SQL Editor에서 `supabase/schema.sql` 전체를 실행합니다.
2. Authentication → URL Configuration의 Site URL과 Redirect URLs에 4단계에서 받는 화면 주소를 넣습니다.
3. 첫 Owner 지정은 5단계에서 합니다.

## 2. 비밀값 등록

값은 터미널에 직접 입력합니다. 채팅이나 문서에 붙여 넣지 않습니다.

```bash
for name in SUPABASE_SERVICE_ROLE_KEY LLM_OPS_ENCRYPTION_KEY OPENAI_API_KEY YOUTUBE_DATA_API_KEY GMAIL_CLIENT_SECRET CRON_SECRET; do
  read -rsp "$name: " value && echo && printf '%s' "$value" | gcloud secrets create "$name" --data-file=- && unset value
done
```

- `LLM_OPS_ENCRYPTION_KEY`: `openssl rand -base64 32`로 새로 만들고 따로 보관합니다. 잃어버리면 저장된 AI 기록을 읽을 수 없습니다.
- `CRON_SECRET`: `openssl rand -hex 32`.
- 검색(Brave/Google), TikTok, Browserless 키를 쓰면 같은 방식으로 추가하고 3단계 `--set-secrets`에 덧붙입니다.

Cloud Run 실행 계정에 비밀값 읽기 권한을 줍니다.

```bash
PROJECT_NUMBER=$(gcloud projects describe <PROJECT_ID> --format='value(projectNumber)')
gcloud projects add-iam-policy-binding <PROJECT_ID> --member="serviceAccount:${PROJECT_NUMBER}-compute@developer.gserviceaccount.com" --role=roles/secretmanager.secretAccessor
```

## 3. API 서버

```bash
IMAGE=asia-northeast3-docker.pkg.dev/<PROJECT_ID>/creatorops
gcloud builds submit --config deploy/gcp/cloudbuild.api.yaml --substitutions=_IMAGE=$IMAGE/api .

gcloud run deploy creatorops-unified-api --image $IMAGE/api \
  --allow-unauthenticated --memory 2Gi --cpu 1 \
  --min-instances 1 --max-instances 1 --no-cpu-throttling --timeout 900 \
  --set-env-vars "WORKSPACE_ID=miping-main,SUPABASE_URL=<SUPABASE_URL>,GMAIL_CLIENT_ID=<GMAIL_CLIENT_ID>,OPENAI_MODEL=<MODEL>" \
  --set-secrets "SUPABASE_SERVICE_ROLE_KEY=SUPABASE_SERVICE_ROLE_KEY:latest,LLM_OPS_ENCRYPTION_KEY=LLM_OPS_ENCRYPTION_KEY:latest,OPENAI_API_KEY=OPENAI_API_KEY:latest,YOUTUBE_DATA_API_KEY=YOUTUBE_DATA_API_KEY:latest,GMAIL_CLIENT_SECRET=GMAIL_CLIENT_SECRET:latest,CRON_SECRET=CRON_SECRET:latest"
```

이 설정에는 이유가 있습니다.

- `--max-instances 1`: 요청 제한과 발송 잠금이 서버 메모리에 있어 인스턴스가 둘이면 어긋납니다.
- `--min-instances 1 --no-cpu-throttling`: 메일 발송이 응답을 돌려준 뒤에도 서버 안에서 이어집니다.
  기본 설정이면 중간에 멈춥니다. 요청이 없어도 과금되는 설정입니다.
- `--memory 2Gi`: Instagram 수집 때 서버 안에서 브라우저가 뜹니다.
- `--timeout 900`: 일일 작업이 한 요청 안에서 끝까지 돕니다.

배포가 끝나면 출력된 API 주소를 적어 둡니다. `<API_URL>/health`가 200이어야 합니다.

## 4. 화면

Supabase 주소와 anon 키는 브라우저에 공개되는 값이라 빌드 인자로 넣습니다.

```bash
gcloud builds submit --config deploy/gcp/cloudbuild.web.yaml \
  --substitutions=_IMAGE=$IMAGE/web,_SUPABASE_URL=<SUPABASE_URL>,_SUPABASE_ANON_KEY=<ANON_KEY>,_API_URL=<API_URL>,_APP_URL=<예상 화면 주소 또는 연결할 도메인> .

gcloud run deploy creatorops-unified-web --image $IMAGE/web --allow-unauthenticated --memory 256Mi --port 5173
```

화면 주소가 나오면 API가 그 주소를 허용하도록 갱신합니다.

```bash
gcloud run services update creatorops-unified-api \
  --update-env-vars "CORS_ORIGIN=<WEB_URL>,FRONTEND_URL=<WEB_URL>,GOOGLE_OAUTH_REDIRECT_URI=<API_URL>/oauth/google/callback"
```

- `_APP_URL`이 실제 화면 주소와 다르면 4단계 빌드를 그 주소로 한 번 다시 합니다.
- Google Cloud Console → API 및 서비스 → 사용자 인증 정보 → Gmail OAuth 클라이언트의 승인된 리디렉션
  URI에 `<API_URL>/oauth/google/callback`을 추가합니다. 기존 주소는 지우지 않습니다.
- Supabase의 Site URL / Redirect URLs에도 `<WEB_URL>`을 넣습니다.

### 제작 엔진(ContentFlow) 주소

제작 엔진을 옮기면(절차: contentflow 저장소 `deploy/gcp/README.md`) 두 곳에 새 주소를 넣습니다. 비워 두면 기존
Render 주소를 씁니다. https 주소만, 경로 없이 넣습니다.

- API: `gcloud run services update creatorops-unified-api --update-env-vars "CONTENTFLOW_ORIGIN=<ENGINE_URL>"`
- 화면: 빌드할 때 `VITE_CONTENTFLOW_ORIGIN=<ENGINE_URL>` (cloudbuild.web.yaml의 `_CONTENTFLOW_ORIGIN`)

## 5. 첫 Owner와 관리자 설정

`GO_LIVE.md`의 1-2 ~ 1-4, 3번 항목을 그대로 따릅니다. (가입 → `supabase/bootstrap_first_owner.sql` →
관리자 화면에서 AI 정책 4종 활성화)

## 6. 일일 자동 작업

```bash
gcloud scheduler jobs create http creatorops-daily --location asia-northeast3 \
  --schedule "5 0 * * *" --time-zone "Asia/Seoul" \
  --uri "<API_URL>/jobs/daily-operations" --http-method POST \
  --headers "Authorization=Bearer <CRON_SECRET 값>,Content-Type=application/json" \
  --attempt-deadline 900s
```

기존 GitHub Actions 일일 작업은 기존 Render API를 계속 호출합니다. 통합본과는 무관합니다.

## 7. 확인

- `<API_URL>/health` → 200, `readiness.integrations`의 `data-room`, `openai`가 `configured`
- 화면 주소 접속 → 로그인 → 빈 워크스페이스에서 브랜드 생성 → 새로고침 후에도 남아 있는지
- 다른 계정으로 로그인해 같은 브랜드가 보이는지
- 테스트 수신자 1명에게 메일 발송

## 되돌리기

통합본은 별도 서비스·별도 DB라서 `gcloud run services delete`로 지워도 기존 사이트에 영향이 없습니다.
