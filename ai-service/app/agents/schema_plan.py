"""Offline exploration for unconfigured providers. Column choices come from this upload."""
import re
from app.core.dataset_rag import words
from app.models.schemas import AnalysisPlan, PlanStep
from app.agents.planner import sanitize_and_repair_plan


def schema_plan(question, profile, enable_ml=True):
    text = words(question)
    types = profile.get("distinct_counts", {})
    counts = profile.get("missing_counts", {})
    cols = [c for c in profile["columns"] if counts.get(c, 0) < profile.get("row_count", 1)]
    def mentioned(c):
        name = words(c)
        return bool(name and f" {name} " in f" {text} ")
    named = sorted([c for c in cols if mentioned(c)], key=lambda c: text.index(words(c)))
    terms = set(text.split()) - {"the", "of", "by", "in", "is", "a", "and", "for"}
    partial = [c for c in profile.get("retrieved_columns", cols) if c in cols and terms.intersection(words(c).split())]
    note_terms = " ".join(words(line) for line in profile.get("retrieved_notes", []))
    linked = [c for c in cols if f" {words(c)} " in f" {note_terms} "]
    preferred = list(dict.fromkeys(named + linked + partial))
    ordered = list(dict.fromkeys(preferred + cols))
    usable = [c for c in ordered if not words(c).endswith(" id") and words(c) != "id" or c in preferred]
    nums = [c for c in usable if c in profile["numerical_columns"]]
    cats = [c for c in usable if c in profile["categorical_columns"]]
    dates = [c for c in usable if c in profile["date_columns"]]
    metric = nums[0] if nums else None
    group = next((c for c in cats if c in preferred or types.get(c, 0) <= 40), None)
    op = next((v for k,v in (("average","mean"),("mean","mean"),("median","median"),
              ("total","sum"),("sum","sum"),("maximum","max"),("minimum","min"),
              ("unique","nunique"),("distinct","nunique"),("missing","missing"),
              ("count","rows"),("how many","rows")) if f" {k} " in f" {text} "), None)
    steps = []

    def add(tool, **params):
        label = tool.replace("_"," ").capitalize()
        steps.append(PlanStep(step_number=len(steps)+1, action=label, tool_needed=tool,
                              description=f"{label} · {params}", params=params))

    predict = bool(re.search(r"\b(predict|classify|regression|classification|forecast|drivers?)\b", text))
    trend = bool(re.search(r"\b(trends?|monthly|quarterly|daily|over time|yearly)\b", text))
    reason = "Offline schema exploration. Verify the selected fields. Complex questions require a model."
    if re.search(r"\b(where|excluding|greater than|less than|above|below|only when)\b|[<>=]", question.lower()):
        reason = "Offline mode cannot infer this filter. Connect a model or use a simpler question."
    elif predict and preferred:
        target = preferred[0]
        if target in nums and len(nums)>1:
            add("correlation_analysis", columns=nums[:20])
        else:
            add("distribution_analysis", column=target)
        if enable_ml and target not in dates and len(usable)>1:
            classify = target in cats or types.get(target, 99)<=2 or "classif" in text
            add("train_classification" if classify else "train_regression", target_col=target, model_type="random_forest")
        if 2 <= len(nums)<=30:
            add("heatmap")
    elif op and not trend:
        target = (preferred or usable or cols or profile["columns"])[0] if op in {"missing","nunique"} else metric
        if op == "rows":
            target = None
        if op == "rows" or target:
            grouping = group if group != target and group in preferred else None
            add("query_table", operation=op, metric=target, group=grouping)
            if grouping and op == "mean" and types.get(grouping,0)<=40:
                add("bar_chart", x_col=grouping, y_col=target)
    elif metric:
        if trend and dates:
            freq = "M" if "month" in text else "D" if "daily" in text else "Y" if "year" in text else "Q"
            add("trend_analysis", date_col=dates[0], value_col=metric, freq=freq)
            add("line_chart", x_col=dates[0], y_col=metric)
        else:
            add("distribution_analysis", column=metric)
        if group and (group in preferred or not preferred or trend) and types.get(group,0)<=100:
            add("group_by_analysis", group_col=group, target_col=metric, agg_funcs=["sum","mean","count"])
            if not trend and types.get(group,0)<=40:
                add("bar_chart", x_col=group, y_col=metric)
        if len(nums)>1:
            specified = [c for c in nums if c in preferred]
            add("correlation_analysis", columns=specified if len(specified)>=2 else nums[:20])
    elif usable or cols:
        add("distribution_analysis", column=(usable or cols)[0])
    if not steps:
        reason += " No supported calculation could be selected."
    raw = AnalysisPlan(goal=question, reasoning=reason, plan_steps=steps)
    return sanitize_and_repair_plan(raw, profile, enable_ml)
