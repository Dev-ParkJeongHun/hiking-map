# 나만의 등산지도

다녀온 산을 단풍색으로 칠하는 전국 등산 기록 지도입니다. 전국 산 3,622곳의 이름과 높이, 위치가 들어 있고, 그중 3,257곳은 입구별 등산 코스를 볼 수 있습니다.

## 기록은 어디에 저장되나요
- 기록은 지도를 연 브라우저 안에만 저장됩니다. 이 저장소나 서버로 보내지 않습니다.
- 그래서 휴대폰과 컴퓨터의 기록은 따로 저장되고, 브라우저의 방문 기록과 사이트 데이터를 지우면 함께 사라집니다.
- "다녀온 산"의 "기록 파일로 저장"으로 파일을 받아 두면, 다른 기기에서 "기록 불러오기"로 옮길 수 있습니다.

## 파일
| 파일 | 내용 |
| --- | --- |
| index.html, style.css, app.js | 화면 |
| mountains.json | 산 이름, 높이, 위치, 모양 |
| old.json | 공식 자료에서 확인되지 않아 목록에서 뺀 산 (예전 기록 표시용) |
| land.json, shade.webp | 시/도 경계, 산 음영 |
| r 폴더 | 산별 등산 코스 |

내 컴퓨터에서 열어 보려면 이 폴더에서 `python -m http.server`를 실행하고 http://localhost:8000 을 엽니다. index.html을 두 번 눌러서 열면 지도가 나오지 않습니다.

## 자료 출처
- 봉우리, 등산로, 행정 경계: © [OpenStreetMap 기여자](https://www.openstreetmap.org/copyright), [Overture Maps Foundation](https://docs.overturemaps.org/attribution/) (2026-12-16.0)
- 산 모양, 음영, 코스 고도: Mapzen Terrain Tiles ([원자료 출처](https://github.com/tilezen/joerd/blob/master/docs/attribution.md))
- 산 이름과 높이 확인: 산림청 산정보(2020년 7월), [산림청 산 정보 조회](https://www.data.go.kr/data/15158978/openapi.do)(2026년 12월 받음)
- 글꼴: IBM Plex Sans KR (SIL Open Font License)

mountains.json, old.json, land.json과 r 폴더는 OpenStreetMap 자료를 가공해 만든 것으로, [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/) 조건에 따라 쓸 수 있습니다.

## 주의
코스의 거리와 시간은 계산한 예상값입니다. 통제 구간이나 현장 상황은 들어 있지 않으니 출발 전에 국립공원공단이나 시·군·구 안내를 확인하세요.
