"""Load the towns and work out how far apart they are."""

import csv
import math
from pathlib import Path

EARTH_RADIUS_KM = 6371
TOWNS_CSV = Path(__file__).resolve().parent.parent / "data" / "sa_towns.csv"


def load_towns(path=TOWNS_CSV):
    """Return a list of dicts with town, province, latitude and longitude."""
    with open(path, newline="", encoding="utf-8") as f:
        return [
            {
                "town": row["town"],
                "province": row["province"],
                "latitude": float(row["latitude"]),
                "longitude": float(row["longitude"]),
            }
            for row in csv.DictReader(f)
        ]


def haversine_km(lat1, lon1, lat2, lon2):
    """Great-circle distance between two points on the earth, in kilometres.

    The earth is round, so Pythagoras on raw latitude and longitude is wrong.
    The haversine formula measures along the surface of a sphere instead.
    """
    phi1, phi2 = math.radians(lat1), math.radians(lat2)
    half_dphi = math.radians(lat2 - lat1) / 2
    half_dlambda = math.radians(lon2 - lon1) / 2
    a = (
        math.sin(half_dphi) ** 2
        + math.cos(phi1) * math.cos(phi2) * math.sin(half_dlambda) ** 2
    )
    return 2 * EARTH_RADIUS_KM * math.asin(math.sqrt(a))


def distance_matrix(towns):
    """dist[i][j] is the distance in km from town i to town j."""
    return [
        [
            haversine_km(a["latitude"], a["longitude"], b["latitude"], b["longitude"])
            for b in towns
        ]
        for a in towns
    ]


def tour_length(tour, dist):
    """Length of a round trip: visit the towns in order, then return to the first."""
    return sum(dist[tour[k - 1]][tour[k]] for k in range(len(tour)))
