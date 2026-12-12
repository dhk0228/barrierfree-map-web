# 수월동 공개 시연 JSON

실측 자료가 아닙니다. 초기 가상 장소는 20개, 가상 구역은 1개입니다. 운영 원본, 개인 주소, 연락처, 실제 접근성이나 위험을 단정하는 내용을 포함하지 마세요. Drive 파일 자체가 링크로 공개되므로 업로드 전에 이름과 메모를 직접 검토하세요.

- UTF-8 JSON, 최대 256 KiB, schemaVersion은 정수 1, sample은 true여야 합니다.
- nodes 배열에는 장소가 한 곳 이상 필요합니다. 추가·삭제할 수 있으며 중복 ID는 허용하지 않습니다.
- 장소마다 양의 정수 id, ‘시연 ’으로 시작하는 name, 숫자 lat와 lng, category, verificationStatus를 넣습니다.
- category는 building, stairs, ramp, elevator, transport, toilet, obstacle, other 중 하나입니다. 상태는 verified, needs_update, not_reviewed 중 하나입니다.
- 선택 항목은 verifiedAt(날짜 YYYY-MM-DD), sourceNote(공개용 메모 300자 이내), attributes입니다. attributes에는 wheelchair, braille, toilet만 true 또는 false로 기록합니다. 미확인은 해당 키를 생략합니다.
- polygons는 빈 배열도 가능합니다. 구역에는 고유 양의 정수 id, ‘가상 ’으로 시작하는 name, 세 점 이상의 paths를 넣습니다. 각 점은 [경도, 위도]입니다.
- 이름은 70자 이내이며 장소와 구역 모두 위도 34.887~34.895, 경도 128.636~128.647 범위에 있어야 합니다. 정의되지 않은 필드와 이전 안동 데이터는 거부합니다.

저장소 루트에서 `python scripts/stage.py 공개후보.json`으로 배포 전 검증할 수 있습니다. 기존 _site 폴더는 먼저 다른 위치로 옮기세요. [자동 반영 및 복구 방법](../README.md)을 참고하세요.
