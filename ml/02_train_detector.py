"""
Fine-tune a YOLO detector on a YOLO-format dataset (made by 01_prepare_rdd2022.py).

Usage (from the repo root, with the virtual environment active):
  python ml\\02_train_detector.py --data datasets\\rdd2022_hf\\rdd2022_india.yaml --name road_damage_v1

First run it with --epochs 3 to check the whole pipeline works, then run the full training.
Results go to ml\\runs\\<name>\\ and the best weights to ml\\runs\\<name>\\weights\\best.pt.
"""
import argparse
import json
import sys
from pathlib import Path

REPO = Path(__file__).resolve().parent.parent


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--data", required=True, type=Path, help="dataset .yaml")
    ap.add_argument("--model", default="yolov8n.pt", help="starting weights; yolov8n.pt fits a 4 GB GPU, yolov8s.pt needs more")
    ap.add_argument("--name", default="road_damage_v1")
    ap.add_argument("--epochs", default=50, type=int)
    ap.add_argument("--imgsz", default=640, type=int)
    ap.add_argument("--batch", default=8, type=int, help="lower to 4 if you run out of GPU memory; -1 picks it automatically")
    ap.add_argument("--workers", default=2, type=int, help="data loader processes; use 0 if Windows hangs")
    ap.add_argument("--patience", default=15, type=int, help="stop early after this many epochs without improvement")
    ap.add_argument("--allow-cpu", action="store_true", help="train on CPU (very slow)")
    args = ap.parse_args()

    import torch
    from ultralytics import YOLO

    if not args.data.is_file():
        print(f"ERROR: dataset file not found: {args.data}")
        return 1

    if torch.cuda.is_available():
        device = 0
        props = torch.cuda.get_device_properties(0)
        print(f"GPU: {props.name}, {props.total_memory / 1e9:.1f} GB")
    elif args.allow_cpu:
        device = "cpu"
        print("WARNING: training on CPU, this will take days for a full run.")
    else:
        print("ERROR: PyTorch cannot see a CUDA GPU. Install the CUDA build of PyTorch (see the instructions),")
        print("       or add --allow-cpu to train on the CPU anyway.")
        return 1

    project = REPO / "ml" / "runs"
    model = YOLO(args.model)
    try:
        model.train(
            data=str(args.data.resolve()),
            epochs=args.epochs,
            imgsz=args.imgsz,
            batch=args.batch,
            device=device,
            workers=args.workers,
            patience=args.patience,
            project=str(project),
            name=args.name,
            exist_ok=False,
            amp=True,
            plots=True,
        )
    except torch.cuda.OutOfMemoryError:
        print("\nOut of GPU memory. Run again with --batch 4, or --model yolov8n.pt, or --imgsz 512.")
        return 1

    save_dir = Path(model.trainer.save_dir)
    best = save_dir / "weights" / "best.pt"
    print(f"\nBest weights: {best}")

    # Score the best weights on the validation set and keep the numbers next to the weights.
    metrics = YOLO(str(best)).val(data=str(args.data.resolve()), imgsz=args.imgsz, batch=args.batch, device=device)
    summary = {
        "weights": str(best),
        "model": args.model,
        "epochs_requested": args.epochs,
        "imgsz": args.imgsz,
        "map50": float(metrics.box.map50),
        "map50_95": float(metrics.box.map),
        "precision": float(metrics.box.mp),
        "recall": float(metrics.box.mr),
    }
    try:
        names = metrics.names
        summary["per_class_ap50"] = {
            names[int(i)]: float(v) for i, v in zip(metrics.box.ap_class_index, metrics.box.ap50)
        }
    except Exception:  # per-class detail is a bonus, never fatal
        pass
    # The test split was never used for early stopping or picking the best epoch, so it is the fairer score.
    try:
        test = YOLO(str(best)).val(
            data=str(args.data.resolve()), split="test", imgsz=args.imgsz, batch=args.batch, device=device
        )
        summary["test_map50"] = float(test.box.map50)
        summary["test_map50_95"] = float(test.box.map)
    except Exception as e:  # the dataset may have no test split
        print(f"(no test-split score: {e})")
    (save_dir / "summary.json").write_text(json.dumps(summary, indent=2))
    print(json.dumps(summary, indent=2))
    print("\nThese scores come from a random split of the same photos, so treat them as optimistic.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
