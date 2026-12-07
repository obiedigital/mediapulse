"""Extract ad creatives and their captions from the monthly PowerPoint reports.

Usage: python3 scripts/extract_ads.py
Reads data/Orange_MEDIA_REPORT_*.pptx, writes public/ads/*.jpg and src/data/ads.json.
Each picture on a "Print Overview" slide is one creative; the text box under it lists
the insertions (publication and date) as the report states them.
"""
import io, json, os, re
from pptx import Presentation
from PIL import Image

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DECKS = {
    '2026-07': 'Orange_MEDIA_REPORT_July_2026_1.pptx',
    '2026-08': 'Orange_MEDIA_REPORT_August_2026.pptx',
    '2026-09': 'Orange_MEDIA_REPORT_September_2026.pptx',
    '2026-10': 'Orange_MEDIA_REPORT_October_2026.pptx',
}
BRANDS = {'ORANGE': 'Orange', 'MASCOM': 'Mascom', 'BTC': 'BTC'}
MAX_W = 1100


def walk(shapes):
    for s in shapes:
        if s.shape_type == 6:
            yield from walk(s.shapes)
        else:
            yield s


def visual_box(sh):
    """Bounding box as drawn, allowing for 90 degree rotation."""
    rot = round(sh.rotation or 0) % 180
    cx, cy = sh.left + sh.width / 2, sh.top + sh.height / 2
    w, h = (sh.height, sh.width) if 45 < rot < 135 else (sh.width, sh.height)
    return cx - w / 2, cy - h / 2, cx + w / 2, cy + h / 2


def render(sh):
    img = Image.open(io.BytesIO(sh.image.blob))
    img = img.convert('RGB')
    W, H = img.size
    l, t, r, b = sh.crop_left, sh.crop_top, sh.crop_right, sh.crop_bottom
    img = img.crop((int(max(l, 0) * W), int(max(t, 0) * H), int(W - max(r, 0) * W), int(H - max(b, 0) * H)))
    rot = round(sh.rotation or 0) % 360
    if rot:
        img = img.rotate(-rot, expand=True, fillcolor='white')
    if img.width > MAX_W:
        img = img.resize((MAX_W, round(img.height * MAX_W / img.width)), Image.LANCZOS)
    return img


def lines(text):
    out = []
    for l in text.replace('\x0b', '\n').split('\n'):
        l = re.sub(r'\s+', ' ', l.replace('`', '')).strip()
        if l:
            out.append(l)
    return out


def main():
    out_dir = os.path.join(ROOT, 'public', 'ads')
    os.makedirs(out_dir, exist_ok=True)
    for f in os.listdir(out_dir):
        if f.endswith('.jpg'):
            os.remove(os.path.join(out_dir, f))
    ads = []
    for month, deck in DECKS.items():
        prs = Presentation(os.path.join(ROOT, 'data', deck))
        brand = None
        for n, slide in enumerate(prs.slides, 1):
            texts = [s.text_frame.text.strip() for s in slide.shapes if s.has_text_frame and s.text_frame.text.strip()]
            joined = ' '.join(texts).strip().upper()
            if joined in BRANDS:
                brand = BRANDS[joined]
                continue
            if not joined.startswith('PRINT OVERVIEW'):
                continue
            pics, caps = [], []
            for sh in walk(slide.shapes):
                if sh.shape_type == 13:
                    # skip the slide decoration that sits partly off the slide edge
                    if sh.name.startswith('Google Shape'):
                        continue
                    pics.append((sh, visual_box(sh)))
                elif sh.has_text_frame and lines(sh.text_frame.text) and 'Print Overview' not in sh.text_frame.text:
                    caps.append((sh, visual_box(sh)))
            # each caption belongs to the nearest picture above it that overlaps horizontally
            assigned = {id(p): [] for p, _ in pics}
            for c, (cl, ct, cr, cb) in caps:
                best = None
                for p, (pl, pt, pr, pb) in pics:
                    overlap = min(pr, cr) - max(pl, cl)
                    gap = ct - pb
                    if overlap <= 0 or gap < -400000:
                        continue
                    if best is None or abs(gap) < best[0]:
                        best = (abs(gap), p)
                if best:
                    assigned[id(best[1])].extend(lines(c.text_frame.text))
            for i, (p, box) in enumerate(sorted(pics, key=lambda x: (round(x[1][1] / 1e6), x[1][0])), 1):
                ad_id = f'{month}-{brand.lower()}-s{n}-{i}'
                img = render(p)
                img.save(os.path.join(out_dir, ad_id + '.jpg'), 'JPEG', quality=78, optimize=True, progressive=True)
                ads.append({
                    'id': ad_id, 'month': month, 'brand': brand, 'slide': n,
                    'source': f'{month} slide {n}', 'file': f'ads/{ad_id}.jpg',
                    'width': img.width, 'height': img.height,
                    'caption': assigned[id(p)],
                })
    with open(os.path.join(ROOT, 'src', 'data', 'ads.json'), 'w') as fh:
        json.dump(ads, fh, indent=1, ensure_ascii=False)
    print(len(ads), 'creatives')


if __name__ == '__main__':
    main()
