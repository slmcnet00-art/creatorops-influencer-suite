# 1분미만 편집 틀

`episodes/*.json` 한 파일이 한 편이다. 대사, 자막, 컷 순서가 들어 있다.

1. `python edit.py voice episodes/1-1.json <작업폴더>` 목소리 (Supertonic 설치 필요)
2. `python edit.py time episodes/1-1.json <작업폴더> A` 자막·컷 시간
3. 촬영본을 `<작업폴더>/clips/01.mp4`처럼 컷 번호로 넣는다. 없는 컷은 `sketch/01_a.png` 그림이 대신 나온다.
4. `python edit.py render episodes/1-1.json <작업폴더> A 완성.mp4`

글꼴과 음악은 `SHORTS_FONT`, `SHORTS_MUSIC`으로 지정한다. 마무리는 A(앱 이름 말하기)와 B(말하지 않기) 중 하나다.
