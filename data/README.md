# 4.7 공개 자료 동기화 · 스키마 46

로컬 기본 자료와 최초 전환 기준은 저장소의 catalog.json이다. sourceType은 catalog이고 정확한 자료 변경 시각과 동기화 시각은 null이다. checked는 장소별 출처 확인일이다. 운영 연결은 Pages의 data/catalog.json에서 sourceType이 approved-drive인지 확인한다.

## 승인된 입력

4.7 전용으로 공개 승인을 받은 단일 JSON만 허용한다. 원본의 최상위 필드는 schemaVersion 46, sample false, approvedPublic true, modifiedAt(UTC 초 단위 ISO 8601), nodes, polygons다. 기존 시연 파일 ID는 사용하지 않는다. 파일은 512 KiB 이하이며 공개 전 사람이 이름과 내용의 개인정보·저작권·실측 근거를 검토해야 한다. 플래그 하나만으로 공개 권한이 생기지 않는다.

- 학교와 정류소는 catalog.json의 항목별 필드를 따른다. 확인된 출입 연결만 accessNode(OSM node ID 문자열)와 accessEvidence(공개 가능한 확인 근거)를 함께 넣는다. 가깝다는 이유만으로 지점을 지정하지 않는다.
- 장애물은 id, name, lat, lng, category(stairs, kerb, obstacle), edgeId, checked가 필요하다. 실제 구간 키와 위치를 대조한다.
- 구역은 id, name, paths로 구성한다. [경도, 위도] 순으로 닫는 점 중복 없이 3~250개를 입력한다. 구역과 장소의 양의 정수 ID는 겹치지 않아야 한다.
- 원본·개인 기록·사진·연락처·권한 정보·키는 허용하지 않는다. 허용하지 않은 필드, 검증 실패, 과거 시각, 같은 시각에 다른 내용이 들어오면 갱신을 중단한다.

## 동기화 절차

1. GitHub Actions 저장소 변수 `BFM_PUBLIC_47_ID`에는 공개 승인된 읽기 전용 JSON의 파일 ID만 사용한다. 기존 시연 ID나 개발 폴더 ID를 넣지 않는다. 최초 실행은 직전 Pages와 저장소, Drive의 장소·구역이 모두 동일해야 한다.
2. 이후 Drive에서 동일 파일의 새 버전을 저장할 때 modifiedAt을 이전보다 늦은 UTC 시각으로 갱신한다. 폴더 전체를 공유하거나 편집 권한을 공개하지 않는다. 개인 브라우저 핀은 자동으로 제출되지 않는다.
3. main 반영과 수동 실행은 코드를 포함해 다시 배포한다. 예약은 매시 17분이며 GitHub 사정에 따라 지연될 수 있다. 예약 실행에서 내용이 동일하면 패키징과 배포를 생략한다. checkedAt은 배포된 자료를 확인했던 시각이다. 가장 최근 조회 결과는 Actions 실행 로그에서 확인한다.
4. 다운로드 오류, 잘못된 입력, 과거 시각, 같은 시각의 충돌은 배포 전에 중단한다. 복구할 때는 직전 정상 내용을 바탕으로 수정하고 새 modifiedAt을 지정한다. 저장소의 초기 자료로 자동 복원하지 않는다. 동기화 방향은 Drive → Pages이며 저장소 파일과 Drive 원본에는 자동으로 쓰지 않는다.
