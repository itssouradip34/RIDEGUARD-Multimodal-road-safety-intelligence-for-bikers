"""
Export trained (or pretrained) YOLO weights to ONNX for the browser, check that the
.onnx file really runs, and write a small .json file that describes how to use it.

Road damage model, after training:
  python ml\\03_export_onnx.py --weights ml\\runs\\road_damage_v1\\weights\\best.pt --name road_damage

Vehicles and people, from the pretrained COCO model (no training needed):
  python ml\\03_export_onnx.py --weights yolov8n.pt --name traffic_coco --keep person bicycle car motorcycle bus truck

Add --image some_photo.jpg to print what the exported model detects in that photo.
Output goes to public\\models\\<name>.onnx and public\\models\\<name>.json
"""
import argparse
import json
import shutil
import sys
import time
from datetime import date
from pathlib import Path

REPO = Path(__file__).resolve().parent.parent


def letterbox(img, size=640, color=114):
    """Resize keeping the aspect ratio and pad to a square, as YOLO expects."""
    import cv2
    import numpy as np

    h, w = img.shape[:2]
    r = min(size / h, size / w)
    nh, nw = round(h * r), round(w * r)
    resized = cv2.resize(img, (nw, nh), interpolation=cv2.INTER_LINEAR)
    top, left = (size - nh) // 2, (size - nw) // 2
    canvas = np.full((size, size, 3), color, dtype=np.uint8)
    canvas[top : top + nh, left : left + nw] = resized
    return canvas, r, left, top


def decode_yolov8(out, conf, iou, r, left, top, orig_w, orig_h):
    """
    out: raw ONNX output, shape (1, 4 + classes, N). Each of the N columns is
    [cx, cy, w, h, score for class 0, score for class 1, ...] in the padded 640 px image.
    There is no objectness value, so the best class score is the confidence.
    Returns [(class_id, score, x1, y1, x2, y2)] in original image pixels, after NMS.
    """
    import cv2
    import numpy as np

    pred = np.asarray(out)[0].T  # (N, 4 + classes)
    scores = pred[:, 4:]
    cls = scores.argmax(axis=1)
    best = scores[np.arange(len(cls)), cls]
    keep = best >= conf
    pred, cls, best = pred[keep], cls[keep], best[keep]
    if len(best) == 0:
        return []

    cx, cy, w, h = pred[:, 0], pred[:, 1], pred[:, 2], pred[:, 3]
    x1 = np.clip((cx - w / 2 - left) / r, 0, orig_w)
    y1 = np.clip((cy - h / 2 - top) / r, 0, orig_h)
    x2 = np.clip((cx + w / 2 - left) / r, 0, orig_w)
    y2 = np.clip((cy + h / 2 - top) / r, 0, orig_h)

    boxes_xywh = [[float(a), float(b), float(c - a), float(d - b)] for a, b, c, d in zip(x1, y1, x2, y2)]
    idx = cv2.dnn.NMSBoxes(boxes_xywh, best.astype(float).tolist(), conf, iou)
    idx = np.array(idx).reshape(-1)
    return [(int(cls[i]), float(best[i]), float(x1[i]), float(y1[i]), float(x2[i]), float(y2[i])) for i in idx]


def check_onnx(onnx_path: Path, imgsz: int, image: Path | None, names: dict, conf: float):
    import cv2
    import numpy as np
    import onnxruntime as ort

    sess = ort.InferenceSession(str(onnx_path), providers=["CPUExecutionProvider"])
    inp = sess.get_inputs()[0]
    print(f"  input : {inp.name} {inp.shape} {inp.type}")
    dummy = np.random.rand(1, 3, imgsz, imgsz).astype(np.float32)
    sess.run(None, {inp.name: dummy})  # warm-up
    t0 = time.perf_counter()
    for _ in range(5):
        out = sess.run(None, {inp.name: dummy})
    ms = (time.perf_counter() - t0) / 5 * 1000
    shape = list(out[0].shape)
    print(f"  output: {sess.get_outputs()[0].name} {shape}")
    print(f"  CPU speed: {ms:.0f} ms per frame (a phone GPU in the browser is usually faster)")
    expected = 4 + len(names)
    if len(shape) != 3 or shape[1] != expected:
        print(f"  WARNING: expected output shape (1, {expected}, N). The browser code assumes that layout.")

    if image is not None:
        img = cv2.imread(str(image))
        if img is None:
            print(f"  could not read the image {image}")
            return shape
        boxed, r, left, top = letterbox(img, imgsz)
        x = cv2.cvtColor(boxed, cv2.COLOR_BGR2RGB).transpose(2, 0, 1)[None].astype(np.float32) / 255.0
        res = sess.run(None, {inp.name: x})[0]
        dets = decode_yolov8(res, conf, 0.45, r, left, top, img.shape[1], img.shape[0])
        print(f"  {image.name}: {len(dets)} detections at confidence >= {conf}")
        for c, s, x1, y1, x2, y2 in sorted(dets, key=lambda d: -d[1])[:10]:
            print(f"    {names.get(c, c):20s} {s:.2f}  box ({x1:.0f},{y1:.0f})-({x2:.0f},{y2:.0f})")
    return shape


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--weights", required=True, help="a .pt file, e.g. best.pt or yolov8n.pt")
    ap.add_argument("--name", required=True, help="output name, e.g. road_damage")
    ap.add_argument("--imgsz", default=640, type=int)
    ap.add_argument("--keep", nargs="*", default=None, help="class names the app should use, e.g. person car")
    ap.add_argument("--image", type=Path, default=None, help="optional photo to test the exported model on")
    ap.add_argument("--conf", default=0.25, type=float)
    args = ap.parse_args()

    import ultralytics
    from ultralytics import YOLO

    model = YOLO(args.weights)
    names = {int(k): v for k, v in model.names.items()}
    if args.keep:
        missing = [k for k in args.keep if k not in names.values()]
        if missing:
            print(f"ERROR: --keep names not in this model: {missing}")
            return 1

    print(f"Exporting {args.weights} to ONNX at {args.imgsz} px ...")
    try:
        exported = model.export(format="onnx", imgsz=args.imgsz, opset=12, simplify=True, dynamic=False)
    except Exception as e:  # simplify needs an extra package that may fail to install
        print(f"  export with simplify failed ({e}); retrying without it")
        exported = model.export(format="onnx", imgsz=args.imgsz, opset=12, simplify=False, dynamic=False)

    out_dir = REPO / "public" / "models"
    out_dir.mkdir(parents=True, exist_ok=True)
    onnx_path = out_dir / f"{args.name}.onnx"
    shutil.copy2(exported, onnx_path)

    print("Checking the exported file:")
    shape = check_onnx(onnx_path, args.imgsz, args.image, names, args.conf)

    meta = {
        "name": args.name,
        "file": f"{args.name}.onnx",
        "exported": date.today().isoformat(),
        "source_weights": Path(args.weights).name,
        "ultralytics_version": ultralytics.__version__,
        "input": {
            "width": args.imgsz,
            "height": args.imgsz,
            "layout": "NCHW",
            "color": "RGB",
            "scale": "pixel / 255",
            "resize": "letterbox, keep aspect ratio, pad with grey 114",
        },
        "output": {
            "shape": shape,
            "format": "YOLOv8: columns of [cx, cy, w, h, class scores]. No objectness value. Needs NMS.",
        },
        "classes": [names[i] for i in sorted(names)],
        "keep_classes": args.keep,
        "licence_note": (
            "Ultralytics YOLO code and weights are AGPL-3.0. Fine for research. Before shipping this "
            "app to users, either comply with the AGPL or retrain the same data with an Apache-licensed detector."
        ),
    }
    (out_dir / f"{args.name}.json").write_text(json.dumps(meta, indent=2))
    size_mb = onnx_path.stat().st_size / 1e6
    print(f"\nWrote {onnx_path} ({size_mb:.1f} MB)")
    print(f"Wrote {out_dir / (args.name + '.json')}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
