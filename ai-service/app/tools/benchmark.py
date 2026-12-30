"""Reproducible out-of-fold evaluation for small tabular datasets."""
import numpy as np
import pandas as pd
from sklearn.dummy import DummyClassifier, DummyRegressor
from sklearn.ensemble import RandomForestClassifier, RandomForestRegressor
from sklearn.linear_model import LogisticRegression, Ridge
from sklearn.metrics import accuracy_score, f1_score, mean_absolute_error, mean_squared_error, r2_score
from sklearn.model_selection import KFold, StratifiedKFold, cross_val_predict
from sklearn.pipeline import make_pipeline

from app.tools.ml_tools import build_preprocessor
from app.tools.profiling_tools import load_dataset


def benchmark(path, target, task, exclude=()):
    df = load_dataset(path)
    if target not in df or task not in ("classification", "regression"):
        raise ValueError("Choose a valid target and task.")
    clean = df.dropna(subset=[target]).drop_duplicates()
    if not 15 <= len(clean) <= 20000 or clean.shape[1] > 60:
        raise ValueError("Use 15–20,000 distinct labeled rows and up to 60 columns.")
    y = clean[target]
    classification = task == "classification"
    if y.nunique() < 2:
        raise ValueError("The target needs at least two values.")
    if classification:
        if y.nunique() > 20 or y.value_counts().min() < 5:
            raise ValueError("Classification requires up to 20 classes with at least five rows each.")
        y = y.astype(str)
        splitter = StratifiedKFold(5, shuffle=True, random_state=42)
        models = {"Majority class": DummyClassifier(strategy="most_frequent"),
                  "Logistic regression": LogisticRegression(max_iter=1000),
                  "Random forest": RandomForestClassifier(n_estimators=60, random_state=42)}
    else:
        if not pd.api.types.is_numeric_dtype(y) or not np.isfinite(y).all():
            raise ValueError("Regression requires a finite numeric target.")
        splitter = KFold(5, shuffle=True, random_state=42)
        models = {"Median": DummyRegressor(strategy="median"), "Ridge": Ridge(),
                  "Random forest": RandomForestRegressor(n_estimators=60, random_state=42)}

    removed = {}
    for name, col in clean.drop(columns=target).items():
        if name in exclude:
            removed[name] = "Excluded by user"
        elif name.lower() == "id" or name.lower().endswith("_id"):
            removed[name] = "Identifier"
        elif col.nunique() < 2:
            removed[name] = "Constant or empty"
        elif col.eq(clean[target]).all():
            removed[name] = "Target copy"
        elif not pd.api.types.is_numeric_dtype(col) and col.nunique() > min(100, len(clean)*0.8):
            removed[name] = "High cardinality"

    X = clean.drop(columns=[target, *removed])
    if X.shape[1] == 0:
        raise ValueError("No usable predictors remain. Review your exclusions.")
    for name in X:
        if not pd.api.types.is_numeric_dtype(X[name]):
            X[name] = X[name].map(lambda v: str(v) if pd.notna(v) else np.nan)
        else:
            X[name] = X[name].astype(float).replace([np.inf, -np.inf], np.nan)
    preprocessor, _, _ = build_preprocessor(X, list(X))
    folds = list(splitter.split(X, y))
    rows = []
    for name, model in models.items():
        predictions = cross_val_predict(make_pipeline(preprocessor, model), X, y, cv=folds)
        if classification:
            metrics = {"Macro F1": f1_score(y, predictions, average="macro", zero_division=0),
                       "Accuracy": accuracy_score(y, predictions)}
        else:
            metrics = {"MAE": mean_absolute_error(y, predictions),
                       "RMSE": np.sqrt(mean_squared_error(y, predictions)),
                       "R²": r2_score(y, predictions)}
        rows.append({"name": name, "metrics": {key: round(float(v), 5) for key, v in metrics.items()}})
    return {"task": task, "target": target, "rows": len(X), "dropped": len(df)-len(X),
            "features": list(X), "removed": removed, "models": rows, "folds": 5, "seed": 42}
