"""Shared site capacities and classification of existing AI vehicle labels."""
import json
import re
from pathlib import Path

CAPACITIES = json.loads((Path(__file__).resolve().parent.parent / 'shared' / 'parking-capacity.json').read_text())
CAR_CAPACITY = CAPACITIES['cars']
MOTORCYCLE_CAPACITY = CAPACITIES['motorcycles']
assert sum(CAPACITIES['carZones'].values()) == CAR_CAPACITY
assert sum(CAPACITIES['p5Floors'].values()) == CAPACITIES['carZones']['P5']


VEHICLE_CATEGORIES = json.loads((Path(__file__).resolve().parent.parent / 'shared' / 'vehicle-categories.json').read_text())


def vehicle_category(value):
    value = re.sub(r'[\s_-]+', '', str(value or '').strip().lower())
    for category, labels in VEHICLE_CATEGORIES.items():
        if value in labels:
            return category
    return 'unclassified'
