"""
Convert one country of the RDD2022 road damage dataset (Pascal VOC .xml) into the
YOLO format that Ultralytics trains on, and write the dataset .yaml.

Usage (from the repo root):
  python ml\\01_prepare_rdd2022.py --src datasets\\raw --out datasets\\rdd2022_india

--src is the folder you unzipped RDD2022_India.zip into. The script searches it for
every .xml and the .jpg with the same name, so the exact folder layout does not matter.
Images in the test split have no labels and are ignored.
"""
import argparse
import hashlib
import shutil
import sys
import xml.etree.ElementTree as ET
from collections import Counter
from pathlib import Path

from PIL import Image

# RDD2022 damage codes -> class id and a readable name.
CLASSES = ["D00", "D10", "D20", "D40"]
NAMES = {
    "D00": "longitudinal_crack",
    "D10": "transverse_crack",
    "D20": "alligator_crack",
    "D40": "pothole",
}
IMAGE_EXTS = {".jpg", ".jpeg", ".png"}


def is_val(stem: str, val_frac: float, seed: int) -> bool:
    """Stable split: the same file always lands in the same set, on every run."""
    h = int(hashlib.md5(f"{seed}:{stem}".encode()).hexdigest(), 16) % 10000
    return h / 10000 < val_frac


def read_xml(path: Path):
    """Returns (width, height, [(code, xmin, ymin, xmax, ymax), ...])."""
    root = ET.parse(path).getroot()
    size = root.find("size")
    width = int(float(size.findtext("width", "0"))) if size is not None else 0
    height = int(float(size.findtext("height", "0"))) if size is not None else 0
    boxes = []
    for obj in root.findall("object"):
        name = (obj.findtext("name") or "").strip()
        bb = obj.find("bndbox")
        if bb is None:
            continue
        coords = [float(bb.findtext(k, "nan")) for k in ("xmin", "ymin", "xmax", "ymax")]
        boxes.append((name, *coords))
    return width, height, boxes


def to_yolo(box, w, h, min_px):
    """Pascal VOC corners (pixels) -> YOLO centre/size (0..1), or None if unusable."""
    xmin, ymin, xmax, ymax = box
    if any(v != v for v in box):  # NaN
        return None
    xmin, xmax = max(0.0, min(xmin, w)), max(0.0, min(xmax, w))
    ymin, ymax = max(0.0, min(ymin, h)), max(0.0, min(ymax, h))
    if xmax - xmin < min_px or ymax - ymin < min_px:
        return None
    return ((xmin + xmax) / 2 / w, (ymin + ymax) / 2 / h, (xmax - xmin) / w, (ymax - ymin) / h)


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--src", required=True, type=Path, help="folder with the unzipped RDD2022 country data")
    ap.add_argument("--out", default=Path("datasets/rdd2022_india"), type=Path)
    ap.add_argument("--val-frac", default=0.15, type=float)
    ap.add_argument("--seed", default=0, type=int)
    ap.add_argument("--min-box", default=2.0, type=float, help="drop boxes smaller than this many pixels")
    ap.add_argument("--force", action="store_true", help="overwrite a non-empty --out folder")
    args = ap.parse_args()

    if not args.src.is_dir():
        print(f"ERROR: --src folder not found: {args.src}")
        return 1
    if args.out.exists() and any(args.out.iterdir()):
        if not args.force:
            print(f"ERROR: {args.out} is not empty. Use --force to rebuild it.")
            return 1
        shutil.rmtree(args.out)

    xmls = sorted(args.src.rglob("*.xml"))
    if not xmls:
        print(f"ERROR: no .xml files under {args.src}. Did the zip extract?")
        return 1

    images: dict[str, Path] = {}
    for p in args.src.rglob("*"):
        if p.suffix.lower() in IMAGE_EXTS and p.stem not in images:
            images[p.stem] = p

    per_class = {s: Counter() for s in ("train", "val")}
    n_images = Counter()
    n_empty = Counter()
    unknown = Counter()
    dropped = 0
    missing_image = 0

    for xml in xmls:
        img = images.get(xml.stem)
        if img is None:
            missing_image += 1
            continue
        try:
            w, h, boxes = read_xml(xml)
        except ET.ParseError:
            print(f"  skipped unreadable xml: {xml}")
            continue
        if w <= 0 or h <= 0:
            with Image.open(img) as im:
                w, h = im.size

        lines = []
        for name, *coords in boxes:
            if name not in CLASSES:
                unknown[name] += 1
                continue
            yolo = to_yolo(coords, w, h, args.min_box)
            if yolo is None:
                dropped += 1
                continue
            lines.append((CLASSES.index(name), yolo))

        split = "val" if is_val(xml.stem, args.val_frac, args.seed) else "train"
        (args.out / "images" / split).mkdir(parents=True, exist_ok=True)
        (args.out / "labels" / split).mkdir(parents=True, exist_ok=True)
        shutil.copy2(img, args.out / "images" / split / f"{xml.stem}{img.suffix.lower()}")
        text = "\n".join(f"{c} {x:.6f} {y:.6f} {bw:.6f} {bh:.6f}" for c, (x, y, bw, bh) in lines)
        (args.out / "labels" / split / f"{xml.stem}.txt").write_text(text + ("\n" if text else ""))

        n_images[split] += 1
        if not lines:
            n_empty[split] += 1
        for c, _ in lines:
            per_class[split][CLASSES[c]] += 1

    if sum(n_images.values()) == 0:
        print("ERROR: no image had a matching .xml label file.")
        return 1

    yaml_path = args.out / f"{args.out.name}.yaml"
    yaml_lines = [f"path: {args.out.resolve().as_posix()}", "train: images/train", "val: images/val", "names:"]
    yaml_lines += [f"  {i}: {NAMES[c]}" for i, c in enumerate(CLASSES)]
    yaml_path.write_text("\n".join(yaml_lines) + "\n")

    print("\nDone.")
    for split in ("train", "val"):
        print(f"  {split:5s}: {n_images[split]:5d} images ({n_empty[split]} with no damage)")
        for c in CLASSES:
            print(f"         {c} {NAMES[c]:20s} {per_class[split][c]:6d} boxes")
    if unknown:
        print(f"  ignored class names not in the 4-class set: {dict(unknown)}")
    if dropped:
        print(f"  dropped {dropped} boxes that were smaller than {args.min_box} px or invalid")
    if missing_image:
        print(f"  {missing_image} .xml files had no matching image and were skipped")
    print(f"\nDataset file: {yaml_path}")
    print("Note: the split is random per image. Photos taken seconds apart can land on both sides,")
    print("so validation scores will look better than they would on a new road.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
