"""Build the BlockHue texture catalog from a Minecraft Java client JAR (Pillow required)."""
import argparse
import colorsys
from functools import lru_cache
import io
import json
from pathlib import Path
from zipfile import ZipFile

from PIL import Image


def resource(kind, location, extension):
    namespace, _, name = location.rpartition(':')
    return f'assets/{namespace or "minecraft"}/{kind}/{name}{extension}'


def model_ids(node):
    if isinstance(node, dict):
        if isinstance(node.get('model'), str):
            yield node['model']
        for value in node.values():
            yield from model_ids(value)
    elif isinstance(node, list):
        for value in node:
            yield from model_ids(value)


def build(jar, output):
    with ZipFile(jar) as archive:
        files = set(archive.namelist())

        @lru_cache(None)
        def read_json(path):
            return json.loads(archive.read(path)) if path in files else {}

        @lru_cache(None)
        def model_textures(model):
            spec = read_json(resource('models', model, '.json'))
            parent = spec.get('parent')
            slots = {k: v if isinstance(v, str) else v.get('sprite', '')
                     for k, v in spec.get('textures', {}).items()}
            return {**(model_textures(parent) if parent else {}), **slots}

        def textures_for(state):
            for model in dict.fromkeys(model_ids(state)):
                slots = model_textures(model)
                for slot in dict.fromkeys(('all', 'side', 'front', 'top', 'end', 'texture', 'cross', *slots)):
                    value = slots.get(slot, '')
                    seen = set()
                    while value.startswith('#') and value not in seen:
                        seen.add(value)
                        value = slots.get(value[1:], '')
                    if value and not value.startswith('#'):
                        yield resource('textures', value, '.png')

        @lru_cache(None)
        def sample(path):
            if path not in files:
                return None
            with Image.open(io.BytesIO(archive.read(path))) as image:
                rgba = image.convert('RGBA')
            animation = read_json(path + '.mcmeta').get('animation')
            if animation is not None:
                width, height = rgba.size
                if not (animation.get('width') or animation.get('height')):
                    width = height = min(width, height)
                rgba = rgba.crop((0, 0, animation.get('width', width), animation.get('height', height)))
            pixels = [p[:3] for p in (rgba.get_flattened_data() if hasattr(rgba, 'get_flattened_data') else rgba.getdata()) if p[3] > 127]
            if not pixels:
                return None
            rgb = [round(sum(channel) / len(pixels)) for channel in zip(*pixels)]
            h, s, v = colorsys.rgb_to_hsv(*(c / 255 for c in rgb))
            return rgba, round(h * 360, 1) % 360, round(s * 100, 1), round(v * 100, 1), ''.join(f'{c:02x}' for c in rgb)

        lang = read_json('assets/minecraft/lang/en_us.json')
        prefix = 'assets/minecraft/blockstates/'
        entries = []
        (output / 'blocks').mkdir(parents=True, exist_ok=True)
        for path in sorted(files):
            if not path.startswith(prefix) or not path.endswith('.json'):
                continue
            block = path[len(prefix):-5]
            direct = (resource('textures', f'block/{block}{suffix}', '.png') for suffix in ('', '_side', '_front', '_top'))
            for texture in dict.fromkeys((*direct, *textures_for(read_json(path)))):
                result = sample(texture)
                if result is None:
                    continue
                image, *color = result
                image.save(output / 'blocks' / f'{block}.png')
                name = lang.get(f'block.minecraft.{block}', block.replace('_', ' ').title())
                entries.append([block, name, *color])
                break
        (output / 'blocks.json').write_text(json.dumps(entries, separators=(',', ':')) + '\n', encoding='utf-8')
        print(f'Wrote {len(entries)} blocks to {output}')


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('jar', type=Path)
    parser.add_argument('--output', type=Path, default=Path(__file__).resolve().parents[1] / 'assets')
    args = parser.parse_args()
    build(args.jar, args.output)
