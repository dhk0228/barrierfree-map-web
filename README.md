# 배리어 프리 맵 4.0 공개 시연

[지도 열기](https://dhk0228.github.io/barrierfree-map-web/)

안동을 중심으로 가상 장소의 접근성 정보와 가상 위험 구역을 보여 줍니다. 실제 접근성 조사나 보행 경로 안내에 사용할 수 없습니다.

정적 지도 파일은 `web/`에 있습니다. Drive 연결 설정이 있으면 `main`의 새 커밋을 배포할 때도 Drive 시연 데이터를 가져옵니다. Drive 파일만 바꾼 뒤에는 Actions의 **Publish BFM Pages → Run workflow**에서 **Drive 시연 데이터로 갱신**을 선택한 상태로 실행합니다. 새 배포에서 Drive 사본을 검증해 같은 주소에 게시합니다.

Drive를 연결할 때에는 `BFM_DRIVE_DOWNLOAD_URL` 저장소 변수에 공개 시연 전용 JSON 파일의 다운로드 주소를 지정합니다. 원본 조사 자료와 비공개 파일의 주소는 이 설정에 사용하지 않습니다.
