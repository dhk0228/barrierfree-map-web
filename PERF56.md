# BFM 5.6 비빌드 로컬 검증 · 2026-12-18

## Edge 드래그 비교

Microsoft Edge 159.0.4402.55 헤드리스, 1366×768 CSS px, DPR 1, 줌 18, 두산위브APT 1311 → 수월중학교 460m. 패널을 펼치고 같은 타원 경로로 마우스를 48회 이동했다. 두 버전을 ABBA ABBA 순으로 번갈아 4회씩 검사했다. 매번 새 페이지에서 같은 정적 진입점을 열고 시연 버튼을 처음 호출한 뒤 한 번 더 호출했다. 드래그 직전에 배경 타일 24장, 경로 SVG 4개를 확인했다.

| 항목 | 5.5 | 5.6 |
|---|---:|---:|
| 드래그 rAF 간격 p50 | 33.4 ms | 16.7 ms |
| p95 | 50.1 ms | 16.8 ms |
| 33 ms 초과 | 179/199 (89.9%) | 3/193 (1.6%) |
| 드래그 도중 경로 재계산·마커 추가 삭제 | 0 | 0 |
| 시작·종료 클래스 변경 횟수 / 회 | 0 | 2 |
| 종료 뒤 패널의 원래 backdrop-filter 복원 | 기존 유지 | 4회 중 4회 |
| 이동 전 문서 진입부터 장소 목록 준비 중앙값 | 310 ms | 362 ms |
| 시연 버튼 최초 동기 처리 중앙값 | 31.6 ms | 49.6 ms |
| 반복 동기 처리 중앙값 | 9.4 ms | 16.2 ms |

프레임은 버전별로 합친 최근접 순위다. 시간 중앙값은 4개 관측치 가운데 두 값의 평균이다. 목록 준비 시각은 셀렉트 옵션 생성 기준이며 배경 타일 로드 완료를 의미하지 않는다. 5.6은 핀과 도로망이 더 크므로 전체 변경의 비교다. 각 회의 입력 전달 간격은 브라우저 속도에 영향을 받는다. 실제 GPU 사용률, 하드웨어 가속 여부, 화면 출력 FPS와 스마트폰 성능은 측정하지 않았다. 정지 중에는 기존 CSS와 효과를 사용한다. 이동 중에만 패널·도구·핀·라벨의 굴절 샘플링을 생략한다.

| 순서 | 버전 | 준비 ms | 최초 / 반복 동기 ms | p50 / p95 ms | 느린 프레임 |
|---|---|---:|---|---|---|
| 1 | 5.5 | 685 | 29.3 / 10.0 | 50 / 50.1 | 47/49 |
| 2 | 5.6 | 409 | 49.2 / 15.8 | 16.7 / 16.8 | 1/49 |
| 3 | 5.6 | 368 | 45.6 / 16.9 | 16.7 / 16.8 | 1/48 |
| 4 | 5.5 | 273 | 26.0 / 9.0 | 33.3 / 50.1 | 45/50 |
| 5 | 5.5 | 343 | 35.0 / 9.4 | 33.4 / 50 | 45/48 |
| 6 | 5.6 | 355 | 49.9 / 15.0 | 16.7 / 16.8 | 1/48 |
| 7 | 5.6 | 332 | 53.0 / 16.5 | 16.7 / 17.2 | 0/48 |
| 8 | 5.5 | 277 | 33.8 / 9.4 | 33.3 / 50 | 42/52 |

## 검증

- tests/ui56.cjs에서 Edge 320×640, 390×844, 1366×768, 683×384 배율 2로 기본 지도, 행정동 검색 결과 104·40곳, 양끝 핀, 카드, 교환, 키보드, 위험 구역, 미지정 장애물 경고, 엄격 모드 실패와 수동 모드 변경을 검사했다. 가상 그래프는 임시 탭에서만 주입해 두 후보 전환 및 역방향 거절을 확인했다.
- tests/touch56.cjs에서 Edge 390px 터치 모사로 놓기, 취소, 창 포커스 이탈, 모션 감소와 강제 색상 복원을 확인했다. 화면 낭독기, 실기기, Safari는 미검증이다.
- tests/field56.cjs에서 승인·날짜·양쪽 턱·보도 측·진행 방향·층위·제약·공사 및 후보 경로를 검사했다. 실측값 0건. [현장 기록 계획](FIELD56.md).
- 기존 routes, sync, glass, legacy와 190쌍, 장애물 460→668→460m가 통과했다. 새 도로망의 기존 7,382개 구간 ID 누락은 0건이다. tests/geo56.cjs --all 실행에서 10,296쌍을 검사했다. [결과와 한계](data/GEO56.md). 전체 검사 시간 약 157초는 다른 비교 검사와 동시 실행한 값이다.

## 재현

저장소 루트에서 Node.js와 Python을 사용한다. 브라우저 검사는 Playwright와 Edge가 필요하다. perf56은 형제 폴더 Pages_5.5를 읽는다. 각 검사를 개별 실행한다.

~~~powershell
node tests/routes.cjs
node tests/sync.cjs
node tests/glass.cjs
node tests/legacy/test-walk.cjs
node tests/field56.cjs
node tests/geo56.cjs --all
$env:BFM_BROWSER="msedge"
node tests/ui56.cjs
node tests/touch56.cjs
node tests/perf56.cjs
~~~

## 자료 생성

[이용 조건](data/GEO56.md)을 따른다. Overpass 단일 요청에서 HTTP 502가 발생해 반복하지 않고 [Geofabrik 한국 PBF](https://download.geofabrik.de/asia/south-korea/south-korea-261217.osm.pbf)와 [SGIS 가공 경계](https://raw.githubusercontent.com/vuski/admdongkor/078ef4ac13b8bfeb215d2eabace49f4fdea71d5e/ver20261001/HangJeongDong_ver20261001.geojson)를 각 한 번 받았다. 외부 지오코딩은 하지 않았다.

- 재생성 입력은 로컬 .cache56/clip.json과 districts.json이다. 두 파일은 Git 및 Pages에서 제외한다. 캐시가 없을 때만 .cache56 디렉터리에 kr.pbf와 admin.json을 위 원본에서 받아 둔다. Python 3.14와 osmium 4.4.0으로 최초 추출했다. 고정 SHA-256은 scripts/geoje56.py에 있다. 원본 버전이 달라지면 ID·경계·퇴행 검사를 다시 한다.
- python -B -X utf8 scripts/geoje56.py로 data/geo56.json을 생성한다. 기본 20곳과 합치는 과정은 data-source.js에 있다. Drive 공개 입력 형식은 변경하지 않는다.
- 아래 Python으로 UTF-8 스트림을 변환하지 않고 후보 도로망을 만든 뒤 구간·차단 ID와 경로 회귀를 확인한다. 공개 서버로 자동 전송하는 과정은 없다.

~~~python
import subprocess, sys
with open(".cache56/clip.json","rb") as src, open(".cache56/wide.json","wb") as out:
    subprocess.run([sys.executable,"-B","scripts/osm-snapshot.py","2026-12-18","--geoje56"],stdin=src,stdout=out,check=True)
~~~
