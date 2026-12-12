# 4.5 로컬 장소 검토판

2026-12-12에 자료를 대조했다. 핀은 학교 3곳과 정류소 17곳으로 구성된다. 모든 장소의 접근성과 위험 여부는 미확인이다. 현장 조사 결과, 출입구 위치, 무장애 경로로 해석할 수 없다.

## 자료와 대조 기준

- [한국교육시설안전원 전국초중등학교위치표준데이터](https://www.data.go.kr/data/15021148/standard.do) 2026-10-01 기준 운영 중인 본교의 학교 ID, 도로명, 지번의 법정동, 대표 좌표를 사용했다.
- [국토교통부 전국 버스정류장 위치정보](https://www.data.go.kr/data/15067528/fileData.do) station20261109.csv의 거제BIS 도시 코드 38090, 정류장번호 GJB, 모바일단축번호, 정류장명과 위경도를 이용했다. [거제 BIS 정류소 검색](https://bis.geoje.go.kr/main/busServiceInfo.do?action=busStopSearchBusStop)의 이름과 번호가 일치하는 승차 위치만 골랐다. 보도 위치 및 실제 승차 가능 여부는 조사 전이다.
- Google 지도는 수월초등학교와 수월중학교 주변 배치만 육안으로 대조했다. 정류소 자료에 법정동과 상세 주소가 없어 학교 세 곳 중 직선거리가 가장 짧은 학교의 동 이름을 괄호 안에 표시한다. 정류소 소속 동이 아니다. 직선거리는 위도 1도당 111.1km, 경도 1도당 91.3km를 적용해 10m 단위로 반올림했다. 정류소의 address는 시와 번호로 만든 식별 문구다.
- 제외한 후보는 BIS 검색에서 대조되지 않은 수월초등학교 1330, 현 청사의 대표 좌표를 확인하지 못한 수양동주민센터와 거제시종합사회복지관이다. 주민센터 주소는 [거제시 안내](https://geoje.go.kr/index.geoje?menuCd=DOM_000008911018001001)의 양정동 제산로5길 26을 우선하고 제산안길 12-3은 사용하지 않는다.

|명칭|주소 또는 정류소 번호|공공자료 ID|
|---|---|---|
|수월초등학교|거제시 수양로 420 (수월동)|B000007733|
|수월중학교|거제시 해명로 70 (수월동)|B000011123|
|제산초등학교|거제시 제산로 70 (양정동)|B000007735|
|두산위브APT|1311|GJB967|
|두산위브APT|1331|GJB992|
|수월삼거리|1310|GJB966|
|수월삼거리|1337|GJB998|
|수월초등학교|1312|GJB968|
|수월초등학교|1332|GJB993|
|수월초등학교|1353|GJB1671|
|수양입구|1333|GJB994|
|수양입구|1354|GJB1670|
|수월마을|1342|GJB468|
|제산초등학교|1304|GJB960|
|제산초등학교|1307|GJB963|
|제산|1329|GJB990|
|제산|1347|GJB486|
|수월|1313|GJB970|
|수월|1327|GJB988|
|수양마을|1345|GJB471|

## 데이터 분리와 임포트

- 기본 화면은 data/catalog.json을 읽는다. 이 파일 자체가 별도 검토용 임포트 자료다. schemaVersion 1, sample false, 양의 정수 id, 위경도 lat/lng, category school 또는 transport, ref 원본 번호, stop 정류소 번호, point 좌표 성격, source 및 registry 출처, referenceDate 기준일, checked 자료 확인일을 쓴다. verificationStatus는 not_reviewed, attributes는 빈 객체, polygons는 빈 배열이다. 출처 확인일을 접근성 검토일로 전환하지 않는다.
- 기존 data/places.json과 data/walk-demo.json은 변경하지 않았다. ?demo=1#tab-route 및 ?demo=1#tab-zone에서만 예제를 연다. 실제 장소와 예제의 ID를 연결하지 않는다. 시연 지도에서 ‘장소 지도’를 누르면 돌아간다.
- scripts/stage.py는 공개 파일 목록에 survey.js, survey.css, data/catalog.json을 추가한다. 기존 scripts/copy-demo-snapshot.py는 sample true인 시연 자료만 통과시키며 catalog.json을 거부해야 정상이다. 기존 Drive → Actions 동기화는 시연 화면에만 해당한다. 실자료 전환 전에는 출처 및 공개 허용 필드를 검사하는 별도 임포터와 권한 검토가 필요하다. Drive 시연 파일에 덮어쓰지 않는다.
- 장소 추가는 지도 클릭 또는 지도 이동 후 Enter 및 ‘이 위치 선택’으로 진행한다. 음수 ID의 기록은 이 브라우저의 localStorage에만 남는다. 메모에 개인정보를 넣지 않는다. 데이터 탭 JSON 내보내기는 개인 기록 백업용이며 자동 업로드나 재임포트 기능은 없다. 저장소를 지우면 기록이 사라진다.
- 저장소 루트에서 `node ../웹_미리보기/preview.mjs` 실행 후 http://127.0.0.1:4173/barrierfree-map-web/ 에서 확인한다. 로컬 배포 점검은 _site가 없는 상태에서 `python -B scripts/stage.py` 후 `node ../웹_미리보기/preview.mjs --staged`를 사용한다. 두 서버는 동시에 같은 포트를 쓸 수 없다. 경로 회귀 검사는 `node scripts/test-walk.cjs`로 진행한다.
