"""Check the static garden, its route samples, geometry and both optional videos."""
import argparse
import gzip
import hashlib
import json
import math
import struct
import subprocess
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1] / 'docs'
DATA = ROOT / 'data'
MODEL = ROOT / 'model'
MEDIA = ROOT / 'media'


def read(path):
    return json.loads(path.read_text(encoding='utf-8'))


def require(ok, text):
    if not ok:
        raise ValueError(text)


def check_movie(path, counts):
    result = subprocess.run([
        'ffprobe', '-v', 'error', '-count_frames', '-show_streams',
        '-of', 'json', str(path)
    ], capture_output=True, check=True)
    tracks = json.loads(result.stdout)['streams']
    track = tracks[0]
    require(len(tracks) == 1 and track['codec_name'] == 'h264', path)
    require(track['width'] == track['height'] * 2, path)
    require(int(track['nb_read_frames']) * 4 == counts, path)
    require(track['avg_frame_rate'] == '25/1', path)
    require(float(track['duration']) == counts / 100, path)
    print(path.name, track['nb_read_frames'], 'frames,', track['width'], 'by', track['height'])


def check_mesh():
    draw = read(MODEL / 'draw.json')
    raw = (MODEL / draw['raw']).read_bytes()
    coded = (MODEL / draw['buffer']).read_bytes()
    require(gzip.decompress(coded) == raw, 'Geometry copies differ')
    require(hashlib.sha256(raw).hexdigest() == draw['sha256'], 'Incorrect geometry hash')
    require(len(raw) == draw['length'], 'Incorrect geometry length')
    for item in draw['meshes']:
        count = item['count']
        for key, size in [('p', 6), ('n', 4), ('c', 4), ('ix', item['size'])]:
            require(0 <= item[key] <= len(raw) - size * count, item['tag'])
    require(sum(i['count'] for i in draw['meshes']) == draw['tris'] * 3, 'Triangle count')
    print(draw['tris'], 'triangles in', len(draw['meshes']), 'batches')


def walkable():
    layer = read(MODEL / 'nav.json')['layers'][0]
    tokens = iter(struct.iter_unpack('<H', (MODEL / 'nav.bin').read_bytes()))
    cells = bytearray()
    for word, in tokens:
        if word:
            cells.append(1)
        else:
            cells.extend(bytes(next(tokens)[0]))
    stride = layer['width']
    require(len(cells) == stride * layer['height'], 'Navigation grid length')
    x0, y0 = layer['origin']

    def ok(x, y):
        u = round((x - x0) / layer['step'])
        v = round((y0 - y) / layer['step'])
        return 0 <= u < stride and 0 <= v < layer['height'] and cells[u + v * stride]

    return ok


def paths(tour, ok):
    graph = read(MODEL / 'paths.json')
    buf = (MODEL / graph['buffer']).read_bytes()
    split = 20 * graph['vertices']
    nodes = list(struct.iter_unpack('<5i', buf[:split]))
    links = list(struct.iter_unpack('<4i', buf[split:]))
    require(len(links) == graph['edges'], 'Link count')
    adj = [[] for _ in nodes]
    for i, j, distance, kind in links:
        require(kind == 1 and distance > 0, 'Edge format')
        for u, v in ((i, j), (j, i)):
            adj[u].append(v)
            a, b = nodes[u][:2]
            c, d = nodes[v][:2]
            require(abs(math.hypot(a - c, b - d) * 10 - distance) <= 1, 'Link length')
            for n in range(25):
                x = (a + (c - a) * n / 24) / 100
                y = (b + (d - b) * n / 24) / 100
                require(ok(x, y), f'Unwalkable edge from {u} to {v}')
    stops = graph['stops']
    require(set(stops) == {s['id'] for s in tour['stations']}, 'Stop list')
    for station in tour['stations']:
        pos = nodes[stops[station['id']]]
        require([x / 100 for x in pos[:3]] == station['en'], station['id'])
    for start in stops.values():
        reached = {start}
        stack = [start]
        while stack:
            for node in adj[stack.pop()]:
                if node not in reached:
                    reached.add(node)
                    stack.append(node)
        require(all(v in reached for v in stops.values()), f'Disconnected stop at {start}')
    print(len(nodes), 'vertices,', len(links), 'links,', len(stops) * (len(stops) - 1), 'reachable journeys')


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--stills', action='store_true', help='Skip MP4 and ffprobe checks')
    opt = parser.parse_args()
    tour = read(DATA / 'tour.json')
    availability = read(DATA / 'ready.json')
    ok = walkable()
    check_mesh()
    paths(tour, ok)
    offset = total = 0
    for chapter in tour['chapters']:
        key = chapter['id']
        state = availability['chapters'][key]
        require(chapter['offset'] == offset, 'Unexpected chapter offset')
        offset += chapter['frames']
        shots = chapter['shots']
        require(state['shots'] == shots == sorted(set(shots)), 'Shot order')
        require(len(shots) == len(read(DATA / (key + '.meridians.json'))), 'Orientation count')
        for frame in shots:
            path = MEDIA / 'views' / key / f'{frame:06d}.jpg'
            pic = path.read_bytes()
            require(pic.startswith(b'\xff\xd8') and pic.endswith(b'\xff\xd9'), path)
        total += len(shots)
        raw = (DATA / (key + '.track')).read_bytes()
        rows = list(struct.iter_unpack('<5i', raw))
        require(len(rows) == 1 + chapter['frames'] // 20, 'Track count')
        for x, y, z, h, heading in rows:
            require(ok(x / 100, y / 100) and h > z, 'Camera leaves the walking grid')
        if not opt.stills:
            require(state['desktop'], 'Missing video')
            check_movie(MEDIA / 'desktop' / (key + '.mp4'), chapter['frames'])
    require(tour['frames'] == offset, 'Timeline length')
    for s in tour['stations']:
        require((MEDIA / 'thumbs' / (s['id'] + '.jpg')).is_file(), s['id'])
    print(total, 'panoramas,', len(tour['stations']), 'places,', offset / 100, 'seconds. OK')


if __name__ == '__main__':
    main()
