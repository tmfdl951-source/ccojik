# 토스트 알바 에셋

게임이 실제로 읽는 것은 **`ing/`(128KB)와 `opt/`(53KB)뿐**입니다.
원본은 건드리지 않고 그대로 둡니다.

## 폴더

| 폴더 | 무엇 | 올라가나 |
|---|---|---|
| `toast-ingredients/` | 받은 원본 PNG 일곱 장, 1254px, 합계 7.1MB | **아니요** (`.gitignore`) |
| `ing/` | 위를 512px webp 로 줄이고 알파 가장자리를 정리한 것 | 예 |
| `opt/` | 저장소 뿌리 `../../assets/` 의 캐릭터 네 장을 360px webp 로 줄인 것 | 예 |

## 다시 만드는 법

원본을 고치거나 새 재료를 넣었을 때, 이 폴더에서:

```sh
for n in bread egg-cooked ham cheese cabbage sauce butter; do
  ffmpeg -y -i "toast-ingredients/$n.png" \
    -vf "scale=512:-1:flags=lanczos,format=rgba,\
geq=r='r(X,Y)':g='g(X,Y)':b='b(X,Y)':a='if(lt(alpha(X,Y),120),0,alpha(X,Y))'" \
    -c:v libwebp -quality 88 "ing/$n.webp"
done
```

`geq` 한 줄이 하는 일: 알파가 120 아래인 픽셀을 완전히 투명하게 만듭니다.
원본은 가장자리에 반투명한 빨강·노랑 점이 1~3.7% 섞여 있는데, 이대로
세워 놓으면 어두운 철판 위에서 색 먼지처럼 보입니다. 이 처리를 거치면
0.9% 아래로 떨어지고, 남는 것도 `alphaTest: 0.5` 에서 전부 걸러집니다.

캐릭터는 저장소 뿌리에서:

```sh
for n in ppaguli ppaguli_grin eunha eunha_happy; do
  ffmpeg -y -i "../../assets/$n.png" -vf "scale=360:-1:flags=lanczos" \
    -c:v libwebp -quality 82 "opt/$n.webp"
done
```

## 파일을 바꿔 끼우려면

`toast/config.js` 의 `ASSET_MAP` 한 곳만 고치면 됩니다.

```js
bread: { img: "assets/ing/bread.webp", size: 0.34 },
```

`img` 대신 `color` 만 적으면 단색 박스로 세웁니다.
3D 모델(glb)이 생기면 같은 자리에 `model: "assets/griddle.glb"` 를 적고
`world.js` 가 그것을 먼저 읽도록 한 줄 늘리면 됩니다. 지금은 3D 모델이
하나도 없어서 GLTFLoader 를 vendor 에 넣지 않았습니다.
