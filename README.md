# DailyTroopReport

[인원보고 열기](https://tkdwns8397-lab.github.io/Daily_Troop_Report/)

로그인 아이디는 본부 `hq`, 1소대 `1p`, 2소대 `2p`, 박격포반 `mortar`, 중대 `company`입니다. 각자 앱 전용 비밀번호를 사용합니다.

본부, 1소대, 2소대, 박격포반 담당자는 각자 오늘의 보고를 작성합니다. 중대 계정에서는 같은 날짜의 제출 현황과 합계를 실시간으로 볼 수 있습니다. 열외 상세내용은 한 명당 한 줄입니다. 카카오톡 공유는 휴대폰 공유 메뉴를 열고, 제출은 Firebase에 저장합니다.

## 처음 한 번, Firebase 활성화

[프로젝트의 Google Cloud Shell 열기](https://console.cloud.google.com/cloudshell?project=dailytroopreport). 이 프로젝트를 관리하는 Google 계정으로 로그인하고 다음을 실행하세요. 프로젝트에 기본 Firestore 데이터베이스가 있어야 합니다.

```bash
git clone https://github.com/tkdwns8397-lab/Daily_Troop_Report.git
cd Daily_Troop_Report
python3 tools/activate.py
```

이미 복제한 폴더라면 그 안에서 `git pull --ff-only`로 갱신한 뒤 마지막 줄을 실행하세요. 이 명령은 기본 Firestore 규칙을 게시하고 이메일 로그인을 활성화한 다음, 담당 계정 다섯 개를 만듭니다. 프로젝트에 사용자 정의 규칙이 있으면 덮어쓰기 전에 중단합니다. 이 경우 기존 규칙과 이 저장소의 규칙을 검토·병합한 뒤 `python3 tools/activate.py --members-only`로 계정을 설정하세요. 다른 경로의 포괄적 허용 규칙도 확인하세요.

담당자별 이메일 및 임의로 생성한 초기 비밀번호는 **관리자의 Cloud Shell**에만 기록됩니다. `cat ~/.config/dailytroopreport/accounts.json`으로 확인하세요. 파일은 공개 저장소에 올리지 마세요. 재실행할 때 같은 Cloud Shell에서 파일을 유지하면 기존 계정을 재사용합니다.

### 이미 만든 계정을 사용할 때

[Authentication 사용자 목록](https://console.firebase.google.com/project/dailytroopreport/authentication/users)에서 UID를 복사하고 Firestore에 `dtrMembers/{UID}` 문서를 만드세요. 프로젝트의 [Firestore 규칙](https://console.firebase.google.com/project/dailytroopreport/firestore/rules)에는 이 저장소의 `firestore.rules`를 반영하세요. 모든 필드의 유형은 문자열입니다.

| 담당 | role | unit |
|---|---|---|
| 본부 | unit | hq |
| 1소대 | unit | p1 |
| 2소대 | unit | p2 |
| 박격포반 | unit | mortar |
| 중대 | company | 필드 생략 |

## 휴대폰에서 사용

1. 사이트에 로그인하고 총원과 열외 상세내용을 입력하세요. 처음 여는 날은 가장 최근 제출본을 초안으로 가져옵니다. 이전 기기 저장 버전의 초안도 같은 브라우저에서 가져올 수 있습니다.
2. **제출**을 누르고 완료 안내를 확인하세요. 당일 수정 제출은 같은 보고 건을 갱신합니다. 다른 기기가 먼저 수정했다면 최신 보고를 다시 불러와 주세요.
3. 중대 계정은 네 단위가 모두 제출하면 종합보고를 복사하거나 공유할 수 있습니다. 상세내용은 선택 사항입니다. 이전 보고는 날짜를 바꿔 조회하세요. 보고일은 한국 시간 기준입니다.
4. 아이폰은 Safari의 공유 메뉴, 안드로이드는 Chrome 메뉴에서 홈 화면에 추가할 수 있습니다. 기기에서 공유 메뉴를 지원하지 않으면 보고문을 복사해 카카오톡에 붙여넣으세요.

로그인 화면의 **기존 기기 저장 보고 열기**에서는 예전처럼 인터넷 계정 없이 작성·복사할 수 있습니다. 이 화면의 보고는 해당 기기에만 저장됩니다.

## 개발 및 GitHub Pages

Node.js 22.12 이상과 Java 21을 사용합니다. 저장소 루트의 정적 파일을 기존 GitHub Pages 게시 방식으로 제공합니다. 공개 코드에는 Firebase 웹 앱 설정만 포함됩니다. 계정 비밀번호, 서비스 계정 키, 제출 데이터는 저장소에 넣지 않습니다.

```bash
npm ci
npm test
npm run test:rules
npm run build
```

프런트엔드를 수정한 뒤 생성된 `assets/app.js` 및 `sw.js`도 함께 커밋하세요. 별도 빌드 서버가 필요하지 않습니다. `python3 -m http.server 8000`으로 화면을 열 수 있습니다. 로컬 에뮬레이터는 `npx firebase emulators:start --only auth,firestore --project demo-dtr`로 시작하고 `http://localhost:8000/?emulator`로 접속하세요.

권한 문서는 `dtrMembers/{UID}`, 보고는 `dtrUnits/{unit}/reports/{YYYY-MM-DD}`에 저장합니다. 수정 제출은 트랜잭션 안에서 버전을 검사합니다.
