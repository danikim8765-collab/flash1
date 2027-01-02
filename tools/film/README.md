# 로딩 영상 촬영소

레이스 직전 로딩 영상을 Blender(Cycles)로 미리 찍는 도구. 차는 게임의 정밀 모델(`src/render/car/hero`)과 도색(`livery.ts`)을 그대로 꺼내 쓴다.

한 편을 그대로 찍으면 1시간이 넘는다. 팀 10개 x 도색 13개는 빛을 한 번만 찍고 색을 갈아 끼운다. 도색은 빛에 비례해 답하므로 `그림 = 검은 차 + 색 x (흰 차 - 검은 차)`이고,
어느 점에 도색 그림의 어디가 보이는지는 지도(`--mode map`)에서 읽는다.

```sh
uv venv --python 3.13 bl && uv pip install --python bl/bin/python bpy==5.2.6 numpy opencv-python-headless OpenEXR
npx vite --port 5200 &
node tools/film/export.cjs <폴더> mirae:0,mirae:12,...                     # 팀:도색 번호 (COATS.paint 순서)
# 빛: 마감(유광, 무광, 메탈릭, 크롬)마다 두 편, 지도는 모두 합쳐 한 편. 이미 있는 프레임은 건너뛴다
bl/bin/python tools/film/film.py <폴더> mirae 12 <흰 차> --mode white
bl/bin/python tools/film/film.py <폴더> mirae 12 <검은 차> --mode black
bl/bin/python tools/film/film.py <폴더> mirae 12 <지도> --mode map --spp 8
# 소리: 게임 엔진음, 그 위의 나머지. --stars: 크롬이 번쩍일 때 나는 칼 소리
node tools/film/engine-sound.cjs <폴더>
bl/bin/python tools/film/sound.py <폴더> <소리.wav> [--stars]
# 한 편
bl/bin/python tools/film/dye.py <검은 차> <흰 차> <지도> <폴더>/paint-<팀>-<번호>.png <프레임 폴더>
bl/bin/python tools/film/develop.py <프레임 폴더> <영상.mp4>
```

`--mode` 없이 `film.py`를 부르면 그 차를 그대로 찍는다. 색을 입힌 것과 비교할 때 쓴다.

| 파일 | 하는 일 |
| --- | --- |
| `export.cjs` | 차 메시와 도색을 게임에서 꺼낸다 |
| `car.py` | 차의 재질. 도색 마감(유광, 무광, 메탈릭, 크롬)별로 다르다 |
| `studio.py` | 차고 세트와 조명 |
| `film.py` | 이야기: 장면, 카메라, 빛, 별이 뜨는 자리와 시각 |
| `dye.py` | 찍어 둔 빛에 도색을 입힌다 |
| `develop.py` | 번짐, 연기, 불꽃, 크롬의 별, 색 |
| `engine-sound.cjs`, `sound.py` | 소리 |

- 구도만 볼 때는 `--size 480x270 --spp 3 --frames 0:270:10`, `develop.py ... --still`.
- 휠 너트와 드라이버는 일부러 어둡게 둔다. 도색과 따로 사는 물건이라 영상과 내 차가 다를 수 있다.
- Cycles 설정을 바꾼 뒤에는 `frame_set`을 불러야 반영된다. 시간을 잴 때 주의.
