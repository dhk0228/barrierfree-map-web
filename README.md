# BFM 4.1 · 컴에듀웹프로젝트

[거제 수월동 시연 지도 열기](https://dhk0228.github.io/barrierfree-map-web/) · [배포 기록](https://github.com/dhk0228/barrierfree-map-web/actions/workflows/pages.yml)

BFM은 장소별 휠체어 접근, 점자 블록, 장애인 화장실 정보를 지도에서 찾아보는 배리어 프리 맵입니다.

**이 버전은 실측 지도가 아닙니다.** [수월동 거제신현두산위브 공개 주소](https://findby.co.kr/details/53237-483103337066-st-652b058f8c641f9e388554f9) 주변을 배경으로 한 가상 장소 20곳과 가상 구역 1개입니다. 핀 위치, 검토 상태, 시설 정보, 위험 구역은 화면 동작을 설명하기 위한 예시입니다. 실제 시설 이용이나 보행 안전을 판단하는 근거로 사용할 수 없습니다.

## 지도 사용법

1. **지역 검색**에 수월동 또는 별빛, 도서관 같은 장소 이름을 입력하고 Enter를 누르세요. 전체 분류에서 경사로 등 원하는 종류만 고를 수 있습니다.
2. 지도 핀이나 목록의 장소를 선택하면 상세가 열립니다. 모바일에서는 아래 **목록 열기**로 목록을 펼칩니다. Esc로 상세에서 돌아옵니다.
3. 장소, 위험 구역, 데이터 탭은 같은 높이로 열립니다. 키보드로 탭에 초점을 두고 좌우 방향키로 전환할 수 있습니다.
4. **안내**에서 기호의 의미를 확인하세요. 미확인은 조사 기록이 없는 항목입니다. 이용 불가를 뜻하지 않습니다.

## 내 컴퓨터에서 열기

Python 3이 설치된 환경에서 저장소 최상위 폴더로 이동한 뒤 아래 명령을 실행하세요. 별도 패키지 설치는 필요 없습니다.

```sh
python -m http.server 4173 --bind 127.0.0.1
```

브라우저에서 [로컬 지도](http://127.0.0.1:4173/)를 여세요. 종료하려면 터미널에서 Ctrl+C를 누르세요. HTML 파일을 직접 더블클릭하면 브라우저가 JSON 읽기를 차단할 수 있습니다. 배경 지도는 인터넷 연결이 필요합니다.

## 파일 위치

| 경로 | 역할 |
| --- | --- |
| `index.html` | 실제 지도 화면과 안내 대화상자 |
| `barrier_free_map.html`, `web/*.html` | 예전 링크를 루트 화면으로 연결하는 호환 진입점 |
| `style.css`, `tokens.css` | 화면 크기별 배치와 공통 스타일 |
| `app.js`, `data-source.js` | 검색과 지도 동작, 공개 JSON 읽기 |
| `registration.js`, `bfm-api.js` | 기존 모듈 호환용 코드. 공개 시연에서는 운영자 쓰기 기능이 꺼져 있습니다. |
| `assets/icons/`, `vendor/leaflet/` | 아이콘, Leaflet과 라이선스 |
| `data/places.json` | 기본 공개 시연 데이터 |
| `scripts/`, `.github/workflows/pages.yml` | 데이터 검증, 공개 파일 선별, Pages 배포 |

## 데이터 수정과 Drive 선택

일반 main 푸시와 기본 수동 배포는 **저장소의 data/places.json**을 사용합니다. 화면은 배포된 상대 경로의 JSON만 읽습니다. 원본 조사 자료, 개인 주소, 비공개 링크, 인증 키를 저장소에 넣지 마세요.

- 시연 장소는 서로 다른 양의 정수 ID와 ‘시연 ’으로 시작하는 이름을 사용합니다. 좌표는 lat(위도), lng(경도)입니다. 구역 이름은 ‘가상 ’으로 시작하며 paths는 [경도, 위도] 순서입니다.
- 검토 상태는 verified, needs_update, not_reviewed로 구분합니다. attributes에서 알 수 없는 항목은 생략합니다.
- Drive의 별도 공개 승인된 시연 파일을 쓰려면 저장소 변수 BFM_DRIVE_DOWNLOAD_URL을 확인하고 Actions → Publish BFM Pages → Run workflow에서 **Drive 시연 데이터로 갱신**을 직접 선택하세요. 운영 원본은 연결하지 마세요.
- 선택한 경우에만 해당 배포의 사본을 교체합니다. Drive와 저장소에 다시 쓰지 않습니다. 예전 안동 파일처럼 수월동 범위와 장소 20개 조건에 맞지 않으면 배포가 중단됩니다. 다음 일반 푸시에서는 다시 저장소 샘플을 사용합니다.

## 검증하고 배포하기

1. 공개 가능한 내용인지 이름과 메모까지 직접 확인하세요. 자동 검증은 형식, 개수, 좌표 범위와 허용 필드를 검사합니다.
2. 저장소 루트에서 `python scripts/stage.py`를 실행하세요. 새 `_site/`에 명시된 공개 파일만 복사합니다. 기존 _site가 있으면 먼저 다른 위치로 옮기세요.
3. `python -m http.server 4174 --bind 127.0.0.1 --directory _site`로 배포본을 열고 [지도](http://127.0.0.1:4174/)와 [기존 링크](http://127.0.0.1:4174/barrier_free_map.html)를 확인하세요. PC와 모바일에서 20곳, 검색과 선택, 탭 높이, 키보드 초점, 안내, 출처 표시를 확인합니다.
4. 새 파일이 필요하면 scripts/stage.py의 목록에도 추가하세요. 프로젝트 하위 경로에서도 열리도록 자산 주소는 상대 경로를 사용합니다.
5. 검토한 변경을 main에 반영하면 Actions가 _site만 Pages에 게시합니다. 배포 기록과 [실제 공개 JSON](https://dhk0228.github.io/barrierfree-map-web/data/places.json)을 확인하고 지도를 새로 열어 보세요.

지도 데이터 © [OpenStreetMap 기여자](https://www.openstreetmap.org/copyright) · [Leaflet 라이선스](vendor/leaflet/LICENSE)
