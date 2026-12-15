"""
Download part of the RDD2022 road damage dataset from Hugging Face (dronefreak/RDD2022).
That copy is already in YOLO format, with all six countries mixed together and the country
in each file name (India_000123.jpg), so this script fetches only the countries you ask for.

Step 1, see how big the download is (nothing is downloaded):
  python ml\\00_download_rdd2022.py --countries India --dry-run
Step 2, download it and write the dataset .yaml:
  python ml\\00_download_rdd2022.py --countries India

Output: datasets\\rdd2022_hf\\data\\...  and  datasets\\rdd2022_hf\\rdd2022_india.yaml
Safe to run again: files that are already there are skipped.
"""
import argparse
import sys
from collections import Counter
from pathlib import Path

REPO_ID = "dronefreak/RDD2022"
CLASS_NAMES = ["longitudinal_crack", "transverse_crack", "alligator_crack", "pothole"]
SPLITS = ("train", "valid", "test")
KNOWN = ["China_Drone", "China_MotorBike", "Czech", "India", "Japan", "Norway", "United_States"]


def patterns_for(countries):
    """Glob patterns for huggingface_hub. In them * also matches the shard sub-folders."""
    pats = []
    for c in countries:
        pats += [f"data/images/*{c}_*.jpg", f"data/labels/*{c}_*.txt"]
    return pats


def yaml_text(data_dir: Path) -> str:
    lines = [
        f"path: {data_dir.resolve().as_posix()}",
        "train: images/train",
        "val: images/valid",
        "test: images/test",
        "names:",
    ]
    lines += [f"  {i}: {n}" for i, n in enumerate(CLASS_NAMES)]
    return "\n".join(lines) + "\n"


def summarize(data_dir: Path) -> dict:
    """Counts images, label files and boxes per class for each split."""
    out = {}
    for split in SPLITS:
        img_dir = data_dir / "images" / split
        images = sorted(img_dir.rglob("*.jpg")) if img_dir.exists() else []
        boxes = Counter()
        missing = empty = 0
        for img in images:
            lab = data_dir / "labels" / img.relative_to(data_dir / "images").with_suffix(".txt")
            if not lab.exists():
                missing += 1
                continue
            text = lab.read_text().strip()
            if not text:
                empty += 1
                continue
            for line in text.splitlines():
                boxes[int(line.split()[0])] += 1
        out[split] = {"images": len(images), "missing_labels": missing, "empty": empty, "boxes": boxes}
    return out


def print_summary(s: dict) -> None:
    for split in SPLITS:
        d = s[split]
        print(f"  {split:5s}: {d['images']:6d} images, {d['empty']} with no damage, {d['missing_labels']} missing a label file")
        for i, n in enumerate(CLASS_NAMES):
            print(f"         {n:20s} {d['boxes'][i]:6d} boxes")


def dry_run(countries) -> int:
    from huggingface_hub import HfApi

    print("Listing the dataset files on Hugging Face (about a minute) ...")
    count, size = Counter(), Counter()
    for item in HfApi().list_repo_tree(REPO_ID, path_in_repo="data/images", repo_type="dataset", recursive=True):
        name = item.path.rsplit("/", 1)[-1]
        if not name.endswith(".jpg"):
            continue
        for c in countries:
            if name.startswith(c + "_"):
                split = item.path.split("/")[2]
                count[(c, split)] += 1
                size[(c, split)] += getattr(item, "size", 0) or 0
    if not count:
        print(f"ERROR: no images found for {countries}. Country names must be one of: {KNOWN}")
        return 1
    total_gb = sum(size.values()) / 1e9
    for c in countries:
        for split in SPLITS:
            print(f"  {c:16s} {split:5s} {count[(c, split)]:6d} images  {size[(c, split)] / 1e6:8.0f} MB")
    print(f"\nTotal image download: about {total_gb:.2f} GB (labels add very little).")
    print("Check that drive D has more free space than that, then run again without --dry-run.")
    return 0


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--countries", nargs="+", default=["India"], help=f"any of {KNOWN}")
    ap.add_argument("--out", type=Path, default=Path("datasets/rdd2022_hf"))
    ap.add_argument("--dry-run", action="store_true", help="only report the download size")
    ap.add_argument("--workers", type=int, default=8)
    args = ap.parse_args()

    if args.dry_run:
        return dry_run(args.countries)

    from huggingface_hub import snapshot_download

    args.out.mkdir(parents=True, exist_ok=True)
    print(f"Downloading {args.countries} into {args.out} ...")
    snapshot_download(
        repo_id=REPO_ID,
        repo_type="dataset",
        local_dir=str(args.out),
        allow_patterns=patterns_for(args.countries),
        max_workers=args.workers,
    )

    data_dir = args.out / "data"
    summary = summarize(data_dir)
    if sum(d["images"] for d in summary.values()) == 0:
        print("ERROR: nothing was downloaded. Check the internet connection and the country names.")
        return 1

    name = "rdd2022_" + "_".join(c.lower() for c in args.countries) + ".yaml"
    yaml_path = args.out / name
    yaml_path.write_text(yaml_text(data_dir))

    print("\nDone.")
    print_summary(summary)
    bad = sum(d["missing_labels"] for d in summary.values())
    if bad:
        print(f"\nWARNING: {bad} images have no label file. Run the script again to fetch what is missing.")
    print(f"\nDataset file: {yaml_path}")
    print("Note: the train, valid and test split was made at random across photos. Photos taken seconds")
    print("apart can land on both sides, so the scores will look better than on a brand new road.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
