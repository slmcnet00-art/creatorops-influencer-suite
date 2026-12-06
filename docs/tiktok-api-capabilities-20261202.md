# TikTok 공식 API 연결 검토

확인일: 2026-12-02. API의 존재와 CreatorOps 앱의 실제 승인·계정 인증·구현 여부를 구분한다.

| 서비스 | 공식적으로 확인한 API 범위 | CreatorOps 용도 | 접근 전제 |
| --- | --- | --- | --- |
| Symphony Creative Studio | Symphony API 2.0: 비디오 생성, 작업 조회, Top Ads, 템플릿, 크레딧 조회 | 선택적 AI 소재 제작·광고 레퍼런스 | 해당 Symphony 권한과 TikTok One 계정 인증. 생성에는 이용 가능한 크레딧/토큰 필요 |
| TikTok One | Creator Marketplace 발굴, 공개 계정·영상 지표, 승인 기반 협업 기능 | 크리에이터 후보 발굴·영상 지표·캠페인 협업 | TikTok One 관련 앱 권한과 Creator Marketplace 계정에서 승인받은 액세스 토큰 |
| Content Suite | 승인된 파트너 대상 Content Suite API: 브랜드 관련 UGC 발굴, 광고 성과 예측, Spark Ads 사용 승인 | 브랜드 콘텐츠 발견·위닝 소재 검토·광고 활용 승인 | TikTok 담당자를 통한 파트너 접근 신청. 일반 개발자에게 자동 제공된다고 가정하지 않음 |
| Creative Center | Discovery API의 인기 해시태그·음악·연관 영상·검색어. Symphony API에도 Top Ads 조회 존재 | 트렌드·콘텐츠 레퍼런스 수집 | 해당 앱 권한·계정 인증. Creative Center 전체 화면과 동일한 API 범위를 보장하지 않음 |

## 확인한 엔드포인트

- `/v1.3/tto/tcm/category/label/`: 검색·랭킹 라벨. 공식 문서에서 `/tto/tcm/creator/discover/`를 크리에이터 발굴 경로로 명시한다.
- `/v1.3/tto/tcm/creator/public/video/list/`: Creator Marketplace 크리에이터의 공개 영상 정보. 조회수·좋아요·댓글·공유·썸네일 등의 응답 필드를 문서에서 확인했다.
- `/v1.3/discovery/trending/search/`: Discovery 계열 검색. 일반 TikTok 전체 계정 검색으로 해석하지 않는다.
- `/v2.0/symphony/video/task/create/`: 비디오 생성 작업. 읽기 검증에서 호출하지 않는다.
- `/v2.0/symphony/trend/top_ad/get/`: Top Ads 조회.

## 운영 서버 확인 결과

확인한 코드 기준: `8501242` 및 2026-12-02 읽기 전용 설정 점검.

- TikTok 앱 자격 증명은 설정돼 있지만, 저장된 OAuth 연결은 0건이다.
- 계정 권한 범위 설정은 비어 있으며 광고 보고 기능은 비활성화 상태다. 앱 승인 자체가 반려/승인됐는지는 이 설정만으로 단정하지 않는다.
- 현재 TikTok 코드는 광고주/계정 OAuth 준비와 광고 보고 연결이다. 위 TTO 발굴·Discovery·Content Suite·Symphony 엔드포인트 구현과 실제 호출 검증은 별도로 필요하다.
- Instagram은 공개 검색이 설정돼 있다. 확인한 운영 설정에는 공식 OAuth 연결이 없었다. 렌더링 대기 시간 등의 `INSTAGRAM_RENDER_*` 옵션을 공식 API 인증으로 취급하지 않는다.
- 이 점검으로 메시지 발송, 광고 생성, 유료 영상 생성 또는 운영 DB 쓰기를 수행하지 않았다.

## 적용 방향

CreatorOps의 발굴에는 TikTok One을 우선 검토하고, 레퍼런스에는 Discovery를 연결한다. 브랜드 UGC와 광고 활용 승인 자동화는 Content Suite 파트너 접근 확인 후 진행한다. Symphony는 AI 제작이 필요한 경우 별도로 연결한다.

Accounts API는 공식 문서가 허용하는 계정 관리 범위를 지킨다. 해당 API로 얻은 크리에이터 프로필·게시물 통계를 집약해 TikTok One을 대신하는 자체 발굴·랭킹 서비스를 만드는 용도는 공식 문서의 금지 항목에 있으므로, 발굴은 TTO의 승인된 경로를 사용한다.

## 공식 근거

- [Symphony API reference](https://business-api.tiktok.com/portal/docs/api-reference-symphony/v2.0)
- [v2.0 API·권한 대응표](https://business-api.tiktok.com/portal/docs/api-reference/v2.0)
- [TikTok One 검색·랭킹 라벨과 발굴 경로](https://business-api.tiktok.com/portal/docs/get-tto-creator-ranking-or-search-labels/v1.3)
- [TikTok One 공개 영상 지표](https://business-api.tiktok.com/portal/docs/get-tto-public-media-insights/v1.3)
- [Content Suite API 파트너 접근 안내](https://ads.tiktok.com/business/en/blog/how-tiktok-shopmy-turn-proven-creator-content-into-spark-ads)
- [Discovery API 공식 MCP 대응 엔드포인트](https://business-api.tiktok.com/portal/docs/available-tools-in-tiktok-social-mcp-server/v1.3)
- [Accounts API 허용·금지 용도](https://business-api.tiktok.com/portal/docs/accounts-api-overview/v1.3)
