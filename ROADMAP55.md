# BFM 5.5 이후 현장 자료 설계

이 문서는 향후 입력 규격 제안이다. 5.5의 공개 JSON, 브라우저 저장 형식과 우회 계산에 현장 확인을 추가하지 않는다. 현재 확인된 경로는 없다.

## 수월중 시범 코스

| 항목 | 값 | 근거와 한계 |
|---|---|---|
| 출발 | 두산위브APT 1311 · GJB967 | [정류소 자료](data/CATALOG.md)의 대표점. 실제 내리는 쪽, 승차 방향, 보도 연결 모두 미확인 |
| 목적 | 수월중학교 45002 | 학교 대표점. 정문 위치와 통과 조건 미확인 |
| 계산 | 460 m · 11구간 | [OSM 참고망](data/WALKING.md) 기준. 보도 0.0 m, 횡단 0.0 m, 기타 보행로 214.5 m, 일반도로 245.3 m. 항목별 반올림. 0은 해당 분류가 경로에 없다는 뜻 |
| 양 끝 | 약 4 m / 72 m | 연결점과 핀 사이 직선 거리. 계산·표시 선에 넣지 않음 |
| 현장 근거 | 관찰 0건, 양방향 모두 미확인 | [현장 기록 양식](FIELD53.md)으로 별도 수집. 역방향 승차 정류소를 1331로 추정하지 않음 |

첫 수집은 1311 하차 위치에서 보도 진입부, 각 교차로 양편, 학교 쪽 보도 끝, 실제 정문 안쪽까지 순서대로 한다. 돌아오는 방향은 별도 조사한다. 공사나 접근 제한 때문에 관찰하지 못한 지점은 비운다.

## 제안 스키마

위경도는 WGS84 [경도, 위도], 날짜는 시간대 포함 ISO 8601이다. 관찰되지 않은 수치는 null로 두며 0과 구분한다. 한 관찰에서 방향이나 도로 반대편의 값을 복사하지 않는다.

| 단위 | 필수 키와 값 |
|---|---|
| 현장 근거 | observationId, observedAt, validUntil, evidenceRef(비식별 자료 번호), method(측정·관찰), reviewState(미검토·승인·반려). 확인일과 공개자료 갱신일 분리 |
| 보도 | segmentId, graphRevision, edgeIds, geometry, side(left/right, 기준선 정방향 기준), direction(forward/reverse), minClearWidthCm, longitudinalSlopePct(진행 방향 부호), crossSlopePct, surface, condition, observationId |
| 횡단 | crossingId, fromSidewalk, toSidewalk, direction, signal, refuge, nearCurb와 farCurb 각각 point, heightCm, rampSlopePct, clearWidthCm, tactile, observationId. 맞은편 턱이 누락되면 미완료 |
| 출입 연결 | linkId, placeId, kind(board/alight/gate), direction, actualPoint, sidewalkId, surveyedGeometry, gateHours, stopDirection, stepCm, clearWidthCm, observationId. 정류소는 탑승·하차와 실제 차량 방향을 따로 기록 |
| 공사·폐쇄 | restrictionId, affectedIds, geometry, direction, startsAt, endsAt, observedAt, observationId, status(active/cleared/recheck). 종료 예정일 경과 시 재확인, 해제 근거 없이 통행 가능 처리 금지 |

관찰은 대상별로 연결하고 수정 이력을 보존한다. 길이·폭·단차는 유한한 비음수, 경사는 유한한 값만 허용한다. 종료 시각은 시작보다 늦어야 한다. 끊긴 참조, 중복 ID, 그래프 개정으로 달라진 연결은 재검토한다. 사진·이름·개인 이동 이력을 공개 데이터에 넣지 않는다.

## 모드와 인수 조건

- 참고 모드는 기존 OSM 경로와 분류별 거리를 보여 준다. 차단 요청과 위험 구역을 계속 반영한다. 구간 미지정 장애물은 우회 여부를 판단할 수 없다고 표시한다.
- 엄격 모드는 양 끝의 실제 연결과 진행 방향별 보도·횡단 모두에 유효한 승인 근거가 있을 때만 후보로 쓴다. 거리 대신 통행 조건을 먼저 검사한다. 사용자가 지정한 폭·단차·경사 조건, 운영 시간과 공사 상태를 반영한다. 일반도로 중심선만 있는 구간, 누락·만료·충돌 자료는 제외한다. 위치 미지정 위험의 영향 범위를 배제할 수 없다면 경로 확인을 보류한다.
- 엄격 모드에서 연결이 끊기면 ‘확인된 경로 없음’을 반환한다. 자동으로 참고 모드 결과를 섞지 않는다. 근거가 있어도 안전을 보장하지 않는다.
- 최초 검증은 시범 코스 양방향을 따로 수행한다. 한쪽 턱 누락, 정문 폐쇄, 승하차 방향 불일치, 공사 예정일 경과, OSM 개정에 따른 참조 단절마다 엄격 결과가 사라지는지 확인한다. 현재 자료로는 양방향 모두 엄격 결과가 없어야 한다.
