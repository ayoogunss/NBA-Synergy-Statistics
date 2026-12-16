"""Sequential local HTTP benchmark with optional matched baseline requests."""
import argparse
import json
from math import ceil
from statistics import median
from time import perf_counter

import httpx


PATHS = [
    "/teams/1610612743/lineups/",
    "/teams/1610612743/lineups/?min_minutes=200&limit=100&sort_by=minutes",
    "/players/203999/chemistry",
    "/leaderboard/",
]


def measure(port=8000, baseline=None, samples=50):
    ports = [baseline, port] if baseline else [port]
    times = {path: {p: [] for p in ports} for path in PATHS}
    with httpx.Client(trust_env=False, timeout=15) as client:
        for i in range(samples + 5):
            for path in PATHS:
                expected = None
                # Alternate which server goes first to reduce ordering bias.
                for p in ports if i % 2 == 0 else ports[::-1]:
                    start = perf_counter()
                    response = client.get(f"http://127.0.0.1:{p}{path}")
                    elapsed = (perf_counter() - start) * 1000
                    data = response.raise_for_status().json()
                    if not data["count"]:
                        raise ValueError(f"No rows for {path}")
                    if expected is not None and data != expected:
                        raise ValueError(f"Response mismatch for {path} on iteration {i}")
                    expected = data
                    if i >= 5:
                        times[path][p].append(elapsed)
    for path, runs in times.items():
        for p, values in runs.items():
            p95 = sorted(values)[ceil(0.95 * samples) - 1]
            print(f"{p} {path} median={median(values):.2f} ms p95={p95:.2f} ms")
    return times


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--port", type=int, default=8000)
    parser.add_argument("--baseline", type=int, help="Port serving the previous version")
    parser.add_argument("--samples", type=int, default=50)
    parser.add_argument("--output", help="Save raw elapsed milliseconds as JSON")
    args = parser.parse_args()
    if args.samples < 1 or args.port == args.baseline:
        parser.error("Use positive samples and separate server ports")
    results = measure(args.port, args.baseline, args.samples)
    if args.output:
        with open(args.output, "w") as output:
            json.dump(results, output, indent=2)
