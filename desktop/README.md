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
