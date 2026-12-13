# BFM 4.6 · 수월동 보행 지도

[BFM 4.6 지도 열기](https://dhk0228.github.io/barrierfree-map-web/) · [보행 경로 찾기](https://dhk0228.github.io/barrierfree-map-web/#tab-route)

기본 지도는 학교 3곳과 정류소 17곳을 표시합니다. 접근성은 전부 미확인입니다. 보행로의 현장 상태나 휠체어 통행을 보장하지 않습니다.

## 실행

이 저장소 루트에서 `python -B -m http.server 4619 --bind 127.0.0.1`을 실행한 뒤 [지도 열기](http://127.0.0.1:4619/)를 선택합니다. 종료는 Ctrl+C입니다. 웹 서버는 정적 파일만 제공합니다. 외부 길찾기 서비스, 결제 키, 런타임 설치 패키지가 필요하지 않습니다. 배경 지도는 인터넷과 [OSM 타일 정책](https://operations.osmfoundation.org/policies/tiles/)을 따릅니다.

## 사용법

- 검색창에 학교 이름, 도로명 또는 정류소 번호를 입력합니다. 핀이나 목록에서 상세를 엽니다.
- **경로 → 제산초 정류소 인근 보도 두 지점 선택**으로 실제 보도 76m를 확인할 수 있습니다. 두 점은 각각 1304·1307 정류소 인근의 보행 지점입니다. 정류소 자체까지의 경로는 출입 연결 조사 전입니다.
- **지도에서 출발**과 **지도에서 도착**을 각각 눌러 녹색 보행 지점을 고른 뒤 **우회 경로 찾기**를 누릅니다. 선택 상자에서도 고를 수 있습니다. 연결되지 않은 구간은 임의의 선으로 잇지 않습니다. 출입구가 조사되지 않은 장소는 보행 지점을 직접 지정해야 합니다.
- **+ 장소 추가**에서 지도를 클릭하거나 방향키 이동 후 Enter를 누릅니다. 터치 화면은 중앙 핀으로 선택합니다. 장애물·계단·높은 턱은 북쪽이 위인 도식에서 영향을 받는 구간을 확인하고 지정하세요. 구간 미지정 기록은 경로에 반영되지 않습니다.
- **위험 구역 → + 내 위험 구역**에서 이름과 세 점 이상을 지정하고 저장합니다. 잘못 그린 구역은 삭제 후 다시 등록합니다. 구역의 경계에 닿는 구간도 제외합니다.
- 기록한 핀은 상세에서 수정·위치 재선택·삭제할 수 있습니다. 브라우저와 사이트 주소별로 저장되며 공개 자료에 쓰지 않습니다. 데이터 탭에서 개인 핀과 구역을 JSON으로 내보낼 수 있습니다. 재가져오기는 지원하지 않습니다.

## 자료와 인계

[장소 목록 및 출처](data/CATALOG.md) · [보행망 출처와 추출 절차](data/WALKING.md) · [동기화 계약](data/README.md) · [4.6 검증 기록](REVIEW46.md)

`app.js`와 `style.css`는 지도와 패널, `survey.js`와 `survey.css`는 개인 조사 기록과 메뉴, `walking.js`는 경로 화면, `walk-engine.js`는 브라우저 A* 탐색을 담당합니다. `public-data.js`에서 공개 자료 형식을 검사합니다. 기존 서버용 API와 운영자 권한은 정적 지도에서 사용하지 않습니다.

main에 변경을 반영하거나 main에서 수동 배포를 실행하면 [GitHub Actions](https://github.com/dhk0228/barrierfree-map-web/actions/workflows/pages.yml)가 경로와 공개 자료를 검사하고 허용된 파일만 Pages에 게시합니다. 장소 원본은 저장소의 `data/catalog.json`입니다. 기존 시연용 Drive 예약 동기화는 중단했습니다. 실자료 Drive 연결은 별도 승인과 검증이 필요합니다.

지도 및 보행망 © [OpenStreetMap 기여자](https://www.openstreetmap.org/copyright) · [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/) · [Leaflet 라이선스](vendor/leaflet/LICENSE)
