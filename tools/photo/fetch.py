"""Fetches the photographs the scenery is made from: Poly Haven (polyhaven.com), all CC0. usage: fetch.py <data dir>
Each line: what it is at Poly Haven, which of its pictures, at which size. Kept under <data dir>/<asset>-<map>.<ext>; what is there already is not fetched again."""
import concurrent.futures as cf, json, os, subprocess, sys

PHOTOS = """
fir_tree_01 twig_diff,twig_alpha 2k          | photographed fir twigs: every conifer, sugi, cypress
pine_tree_01 twig_diff,twig_alpha 2k         | pine twigs
shrub_01 Diffuse,Alpha 1k                    | toothed leaves: oak, beech and most other crowns
shrub_02 Diffuse,Alpha 1k                    | long leaves: willow, gum, bamboo
shrub_03 Diffuse,Alpha 1k                    | heart-shaped leaves: birch, plane
shrub_04 Diffuse,Alpha 1k                    | spoon-shaped leaves: olive, desert shrubs
searsia_lucida Diffuse,Alpha 1k              | oval leaves and bare twigs
jacaranda_tree leaves_diff,leaves_alpha 1k   | feathered leaves: ash, jacaranda
grass_bermuda_01 Diffuse,Alpha 2k            | blades: fronds of the palms
jolcham_oak_bark_01 Diffuse 1k | bark
pine_bark Diffuse 1k | bark
bark_platanus Diffuse 1k | bark
japanese_cedar_bark Diffuse 1k | bark
sakura_bark Diffuse 1k | bark
palm_tree_bark Diffuse 1k | bark
bark_bluegum Diffuse 1k | bark
bark_brown_02 Diffuse 1k | bark
tree_bark_03 Diffuse 1k | bark
leafy_grass Diffuse,Displacement 1k          | the lawn beside the road
gravel_floor_02 Diffuse,Displacement 1k      | gravel traps, bare stony ground
dense_sand Diffuse,Displacement 1k           | desert
concrete_wall_008 Diffuse,Displacement,Rough 1k   | concrete
corrugated_iron_02 Diffuse,Displacement,Rough 1k  | sheet metal
red_brick_03 Diffuse,Displacement,Rough 1k        | brick
kloofendal_48d_partly_cloudy_puresky hdri 4k | a few clouds, fair weather
sunflowers_puresky hdri 4k                   | broken clouds
"""

def get(url, to=None):
    r = subprocess.run(['curl', '-sSf', '-m', '180', url] + (['-o', to] if to else []), capture_output=True)
    if r.returncode: raise SystemExit(f'{url}: {r.stderr.decode()[:200]}')
    return r.stdout

def fetch(out, photos):
    os.makedirs(out, exist_ok=True)
    want = [q.split('|')[0].split() for q in photos.strip().splitlines()]
    def one(w):
        a, maps, res = w
        todo = [m for m in maps.split(',') if not any(os.path.exists(f'{out}/{a}-{m}.{e}') for e in ('jpg', 'png', 'hdr'))]
        if not todo: return
        d = json.loads(get(f'https://api.polyhaven.com/files/{a}'))
        for m in todo:
            q = d[m][res]; e = 'hdr' if m == 'hdri' else 'png' if 'lpha' in m else 'jpg'; get(q[e]['url'], f'{out}/{a}-{m}.{e}'); print(a, m, res)
    with cf.ThreadPoolExecutor(6) as ex: list(ex.map(one, want))

if __name__ == '__main__': fetch(sys.argv[1], PHOTOS)
