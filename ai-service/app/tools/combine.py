"""Combine flat tables without silently multiplying fact rows."""
import os
import pandas as pd
from .profiling_tools import load_dataset


def combine(paths, names, mode, key=None):
    if not 2 <= len(paths) <= 8 or len(names) != len(paths) or len(set(paths)) != len(paths):
        raise ValueError("Choose 2 to 8 different datasets.")
    if mode not in ("stack", "join"):
        raise ValueError("Choose stack or join.")
    demo = os.getenv("DATAPILOT_FREE") == "1"
    frames, matches, total = [], [], 0
    for path in paths:
        frame = load_dataset(path)
        total += frame.size
        if demo and total > 200_000:
            raise ValueError("Demo input limit is 200,000 cells combined.")
        if total > 5_000_000:
            raise ValueError("Input tables exceed 5 million cells.")
        frames.append(frame)
    base = frames[0]
    if mode == "stack":
        if any(set(f.columns) != set(base.columns) for f in frames):
            raise ValueError("Stack needs matching column names. Try joining by a shared column.")
        if "source_file" in base:
            raise ValueError("Rename the existing source_file column before stacking.")
        rows, cols = sum(len(f) for f in frames), len(base.columns) + 1
    else:
        if not key or any(key not in f for f in frames):
            raise ValueError("Select a shared join column.")
        rows, cols = len(base), 1 + sum(len(f.columns)-1 for f in frames)
    if demo and rows * cols > 100_000:
        raise ValueError("Demo results may contain at most 100,000 cells.")
    if cols > 250 or rows * cols > 5_000_000:
        raise ValueError("Result exceeds 250 columns or 5 million cells.")
    if mode == "stack":
        for i, (f, name) in enumerate(zip(frames, names), 1):
            f["source_file"] = f"{i}. {name}" if names.count(name) > 1 else name
        result = pd.concat(frames, ignore_index=True)
    else:
        result = base
        for i, lookup in enumerate(frames[1:], 2):
            if lookup[key].isna().any() or lookup[key].duplicated().any():
                raise ValueError(f"Table {i} needs unique, non-empty {key} values. Put repeated records first or aggregate them before joining.")
            count = int(base[key].isin(lookup[key]).sum())
            if not count:
                raise ValueError(f"No matching {key} values in table {i}. Check data types and values.")
            matches.append(count)
            rename = {}
            taken = set(result.columns) | set(lookup.columns)
            for col in lookup.columns:
                if col != key and col in result:
                    label = f"{col}_table{i}"
                    while label in taken:
                        label += "_"
                    rename[col] = label
                    taken.add(label)
            result = result.merge(lookup.rename(columns=rename), on=key, how="left", validate="many_to_one")
    data = result.to_csv(index=False).encode("utf-8")
    if demo and len(data) > 2 * 1024**2:
        raise ValueError("Demo result exceeds 2 MB.")
    if len(data) > 50 * 1024**2:
        raise ValueError("Combined CSV exceeds 50 MB.")
    return data, matches
