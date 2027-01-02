# 로딩 영상 촬영소

레이스 직전 로딩 영상을 Blender(Cycles)로 미리 찍는 도구. 차는 게임의 정밀 모델(`src/render/car/hero`)과 도색(`livery.ts`)을 그대로 꺼내 쓴다.

```sh
uv venv --python 3.13 bl && uv pip install --python bl/bin/python bpy==5.2.6 numpy opencv-python-headless OpenEXR
npx vite --port 5200 &
node tools/film/export.cjs <폴더> mirae:0,mirae:11,mirae:12      # 팀:도색 번호 (COATS.paint 순서)
bl/bin/python tools/film/film.py <폴더> mirae 11 <프레임 폴더>    # 이미 있는 프레임은 건너뛴다
node tools/film/engine-sound.cjs <폴더>                          # 게임 엔진음
bl/bin/python tools/film/sound.py <폴더> <소리.wav> [--stars]    # --stars: 크롬 전용 반짝임 소리
bl/bin/python tools/film/develop.py <프레임 폴더> <영상.mp4>
```

| 파일 | 하는 일 |
| --- | --- |
| `export.cjs` | 차 메시와 도색을 게임에서 꺼낸다 |
| `car.py` | 차의 재질. 도색 마감(유광, 무광, 메탈릭, 크롬)별로 다르다 |
| `studio.py` | 차고 세트와 조명 |
| `film.py` | 이야기: 장면, 카메라, 빛, 별이 뜨는 자리와 시각 |
| `develop.py` | 번짐, 연기, 불꽃, 크롬의 별, 색 |
| `engine-sound.cjs`, `sound.py` | 소리 |

- 구도만 볼 때는 `--size 480x270 --spp 3 --frames 0:270:10`, `develop.py ... --still`.
- 휠 너트와 드라이버는 일부러 어둡게 둔다. 도색과 따로 사는 물건이라 영상과 내 차가 다를 수 있다.
- Cycles 설정을 바꾼 뒤에는 `frame_set`을 불러야 반영된다. 시간을 잴 때 주의.
