# 꼬직 DESK Windows

웹 버전 `desk/widget.html`을 Electron으로 감싼 Windows 위젯 앱입니다.

## 로컬 실행

```bash
cd desktop
npm install
npm start
```

## Windows EXE 빌드

```bash
cd desktop
npm install
npm run dist
```

생성물은 `desktop/dist/`에 만들어집니다.

- NSIS 설치형 EXE
- Portable EXE

## 데스크톱 전용 기능

- 프레임 없는 위젯 창
- 헤더 드래그 이동
- 최소화 / 닫기
- 항상 위에 고정 토글
- 웹의 `접기` 상태와 실제 Windows 창 크기 연동
- 펼침: 기본 400×720
- 접힘: 270×340
- 웹 버전의 localStorage / IndexedDB 기능 유지

## 배포

`.github/workflows/build-desk-windows.yml`이 Windows에서 EXE를 빌드해 Actions artifact로 올립니다.

현재 코드는 서명되지 않은 빌드입니다. 외부 공개 배포 전에 Windows 코드 서명을 추가하는 것을 권장합니다.


## 자동 업데이트

Windows 설치형(NSIS) 앱은 GitHub Releases를 통해 자동 업데이트됩니다.

- 앱 실행 5초 후 업데이트 확인
- 이후 6시간마다 업데이트 재확인
- 새 버전 발견 시 자동 다운로드
- 다운로드 완료 후 "지금 재시작 / 나중에" 선택
- 나중에를 선택한 경우 앱 종료 시 다운로드된 업데이트 설치 가능
- localStorage / IndexedDB 사용자 데이터는 업데이트 대상이 아니므로 유지

### 새 버전 배포

1. `desktop/package.json`의 version을 올립니다. 예: `1.0.1 -> 1.0.2`
2. 변경 사항을 master에 반영합니다.
3. 같은 버전의 Git 태그를 만듭니다. 예: `v1.0.2`
4. GitHub Actions가 Windows NSIS/portable과 `latest.yml`, blockmap을 빌드하고 실제 설치 테스트를 통과한 뒤 하나의 GitHub Release에 게시합니다.
5. 기존 설치형 앱이 새 Release를 자동 감지합니다.

주의: portable EXE는 electron-updater의 자동 업데이트 대상이 아닙니다. 자동 업데이트를 원하는 사용자에게는 Setup(NSIS) 버전을 배포하세요.

## 폰꾸미기 정식판 1.1.0

테스트 브랜치: `desk-phone-home-test`. 이 브랜치의 Actions는 **EXE artifact만** 생성하며 정식 Release, 버전 태그 및 자동 업데이트 게시를 하지 않습니다.

- 신규 사용자는 제작자가 설정한 첫 실행 꾸미기 프리셋, 기존 사용자는 저장한 테마를 그대로 사용합니다. 꾸미기 앱에서 Retro 98 및 기존 색상 테마를 선택할 수 있습니다.
- 홈의 편집 버튼으로 아이콘/사진/배경/순서를 바꿉니다. 편집 중에는 드래그 또는 각 타일의 좌우 이동 버튼을 사용할 수 있습니다.
- 사진/아이콘/배경 파일은 PNG·JPG·WebP, 최대 5MB입니다. 기존 최애 사진과 독립된 홈 업로드는 기존 IndexedDB에 별도 레코드로 저장됩니다.
- 업무 현황·캘린더/연차·회사어·복붙·D-Day·꾸미기·설정 유지. 메모·할 일·타이머(실행 중 남은 시간 유지)·계산기 추가.
- 사용자 저장 키/DB 이름·버전/앱 ID/로컬 서버 origin 변경 없음. 스키마 v14는 기존 값에 홈/도구 값을 추가하며 기존 테마를 보존합니다.
- 테스트 설치형은 기존 설치형과 앱 ID가 같으므로 실사용 PC의 기존 앱을 대체할 수 있습니다. 테스트 전 사용자 데이터 백업을 권장합니다.

### 테스트

`npm test`: 기존 v2/v8/v13 저장값, 신규/재실행/초기화, 사용자 화상 ID 보존의 Node 단위 테스트.
`npm install --no-save playwright@1.56.1`, `npx playwright install chromium`, `node tests/browser-smoke.cjs`: 실제 Chromium 홈 및 앱 화면, 드래그, 사진 3종 업로드, 재실행 보존, 접기, 테마 테스트.
`node tests/electron-smoke.cjs`: Windows Electron에서 창 접기/복귀, 고정/최소화 기능 확인.
Windows Actions의 browser-regression과 build-windows가 결과를 제공합니다. 설치형의 실제 업데이트 수신은 정식 배포를 하지 않는 테스트판에서는 검증하지 않습니다.

정식판은 홈 화면 최애 이미지와 접기 화면 최애 이미지를 독립 저장합니다. 기존 홈에서 공유하던 사진은 마이그레이션으로 보존합니다.

### v1.1.3 글꼴 (테스트 브랜치)
기본 글꼴은 강원교육현옥샘이며, 꾸미기 → 글꼴에서 모두 Bold/Light, 새음, 튼튼, 기존 시스템 글꼴을 선택할 수 있다. Windows 설치형과 Mac 브라우저는 동일한 웹폰트 계열을 사용한다. Mac 전용 설치 프로그램은 이 Windows 빌드에 포함하지 않는다.

글꼴 출처: 강원특별자치도교육청 / 헤움디자인. 공식 사용 안내: https://www.gwe.go.kr/main/content.do?key=bTIzMDcyMTEyMDc3MTU%3D
폰트 원본 TTF/OTF는 공개 저장소에 커밋하지 않는다. 공개 웹폰트의 프로그램 임베딩을 이용하는 테스트 빌드는 `npm run fonts:prepare`로 WOFF를 준비한 후 `npm run dist`로 설치 파일을 생성한다. 웹에서는 설치된 글꼴 또는 공개 웹폰트를 사용하며 오프라인에서 로컬/캐시 글꼴이 없으면 시스템 글꼴로 대체한다. 별도 폰트 배포나 판매는 하지 않는다. 테스트 브랜치에서는 GitHub Release를 발행하지 않는다.
