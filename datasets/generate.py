"""Rebuild the synthetic subscription example with Python 3.12."""
import csv
from math import exp
from pathlib import Path
from random import Random

rng = Random(42)
with Path(__file__).with_name("subscriptions.csv").open("w", newline="") as f:
    writer = csv.writer(f)
    writer.writerow(["customer_id", "plan", "months_active", "tickets", "weekly_visits",
                     "monthly_fee", "satisfaction", "churn_risk"])
    for i in range(1200):
        plan = rng.choice(["Basic", "Standard", "Plus"])
        months = rng.randint(1, 60)
        tickets = rng.randint(0, 6)
        visits = rng.randint(0, 15)
        fee = round({"Basic": 199, "Standard": 399, "Plus": 599}[plan] * rng.uniform(.8, 1.1), 2)
        rating = rng.randint(1, 5)
        logit = .4 + .42*tickets - .18*visits - .47*rating - .018*months + .8*(visits < 3)
        churn = int(rng.random() < 1/(1+exp(-logit)))
        writer.writerow([f"C{i:04}", plan, months, tickets, visits, fee, rating if rng.random()>.06 else "", churn])
