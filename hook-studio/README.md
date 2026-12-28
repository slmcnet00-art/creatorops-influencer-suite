# HOOK STUDIO 신청 페이지

- `site/`: 공개되는 정적 페이지. Render 정적 사이트가 이 폴더를 그대로 올린다.
- `Code.gs`: 신청을 받아 구글 시트 "HOOK STUDIO 신청 DB"에 저장하는 Apps Script. 시트의 확장 프로그램 → Apps Script에 붙여 넣어 쓴다.
- 신청서가 보내는 주소는 `site/index.html`의 `LEAD_URL`이다. `Code.gs`를 고치면 배포 관리에서 기존 배포를 새 버전으로 수정한다. 새 배포를 만들면 주소가 바뀐다.
- 할인 일정은 `site/index.html`과 `Code.gs`의 `EVENTS` 두 곳에 있다. 바꿀 때 함께 바꾼다.
- `site/font/`: 페이지에 쓰는 글자만 담은 Pretendard. 문구를 바꾸면 `tools/fonts.py`로 다시 만든다. 빠진 글자는 기본 글꼴로 보인다.
