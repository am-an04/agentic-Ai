"""Typed aggregation tool for questions that need row filters."""
from typing import Literal
import pandas as pd
from pydantic import BaseModel, ConfigDict, Field

from app.tools.profiling_tools import load_dataset


class Condition(BaseModel):
    model_config = ConfigDict(extra="forbid")
    column: str
    op: Literal["eq", "ne", "lt", "le", "gt", "ge", "contains"]
    value: str | float | bool


class Query(BaseModel):
    model_config = ConfigDict(extra="forbid")
    metric: str | None = None
    group: str | None = None
    operation: Literal["rows", "mean", "sum", "count", "min", "max", "median", "nunique", "missing"]
    filters: list[Condition] = Field(default_factory=list, max_length=6)
    ascending: bool = False
    limit: int = Field(default=10, ge=1, le=50)


def query_table(path, params):
    query = Query.model_validate(params)
    frame = load_dataset(path)
    for condition in query.filters:
        col = frame[condition.column]
        if condition.op == "contains":
            mask = col.astype("string").str.contains(str(condition.value), case=False, regex=False, na=False)
        else:
            if pd.api.types.is_numeric_dtype(col):
                value = float(condition.value)
            else:
                col = col.astype("string").str.casefold()
                value = str(condition.value).casefold()
            mask = col.notna() & getattr(col, condition.op)(value)
        frame = frame.loc[mask]
    op, metric = query.operation, query.metric
    if op != "rows" and metric not in frame:
        raise ValueError("Select an existing metric.")
    if op in {"mean", "median", "sum"} and not pd.api.types.is_numeric_dtype(frame[metric]):
        raise ValueError("This operation needs a numeric metric.")
    if frame.empty:
        return {"matched_rows": 0, "summary": "No rows matched the supplied conditions."}
    def aggregate(series):
        if op == "missing":
            return int(series.isna().sum())
        if op == "sum":
            return series.sum(min_count=1)
        return getattr(series, op)()

    label = f"{op}({metric})" if op != "rows" else "Row count"
    output = {"matched_rows": len(frame), "query": query.model_dump()}
    if query.group:
        grouped = frame.groupby(query.group, dropna=False)
        values = grouped.size() if op == "rows" else grouped[metric].agg(aggregate)
        ordered = values.dropna().sort_values(ascending=query.ascending, kind="stable").head(query.limit)
        output["groups"] = [{"group": str(k), "value": v} for k, v in ordered.items()]
        details = ", ".join(f"{k}: {v}" for k, v in ordered.head(5).items()) or "no non-null results"
        output["summary"] = f"{label} by {query.group} across {len(frame)} matching rows — {details}."
    else:
        value = len(frame) if op == "rows" else aggregate(frame[metric])
        output["value"] = None if pd.isna(value) else str(value) if isinstance(value, pd.Timestamp) else value
        output["summary"] = f"{label} across {len(frame)} matching rows = {output['value']}."
    return output
