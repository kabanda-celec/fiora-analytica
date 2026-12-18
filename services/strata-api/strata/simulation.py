from __future__ import annotations

import random
from collections.abc import Callable


def _percentile(sorted_values: list[float], percentile: float) -> float:
    position = (len(sorted_values) - 1) * percentile
    lower = int(position)
    upper = min(lower + 1, len(sorted_values) - 1)
    fraction = position - lower
    return sorted_values[lower] * (1 - fraction) + sorted_values[upper] * fraction


def run_monte_carlo(
    *,
    distribution: str,
    iterations: int,
    seed: int | None,
    mean: float,
    stddev: float,
    lower: float,
    upper: float,
    mode: float,
) -> dict[str, object]:
    if not 100 <= iterations <= 100_000:
        raise ValueError("iterations must be between 100 and 100000")

    rng = random.Random(seed)
    generators: dict[str, Callable[[], float]] = {
        "normal": lambda: rng.gauss(mean, stddev),
        "uniform": lambda: rng.uniform(lower, upper),
        "triangular": lambda: rng.triangular(lower, upper, mode),
    }
    if distribution not in generators:
        raise ValueError("distribution must be normal, uniform, or triangular")
    if distribution == "normal" and stddev <= 0:
        raise ValueError("stddev must be greater than zero for a normal distribution")
    if distribution in {"uniform", "triangular"} and lower >= upper:
        raise ValueError("lower must be less than upper")
    if distribution == "triangular" and not lower <= mode <= upper:
        raise ValueError("mode must be between lower and upper")

    values = [generators[distribution]() for _ in range(iterations)]
    ordered = sorted(values)
    minimum, maximum = ordered[0], ordered[-1]
    histogram_bins = 20
    width = (maximum - minimum) / histogram_bins
    if width == 0:
        histogram = [
            {"start": minimum, "end": maximum, "count": iterations}
        ]
    else:
        counts = [0] * histogram_bins
        for value in values:
            index = min(int((value - minimum) / width), histogram_bins - 1)
            counts[index] += 1
        histogram = [
            {
                "start": minimum + index * width,
                "end": minimum + (index + 1) * width,
                "count": count,
            }
            for index, count in enumerate(counts)
        ]

    return {
        "distribution": distribution,
        "iterations": iterations,
        "mean": sum(values) / iterations,
        "p5": _percentile(ordered, 0.05),
        "p50": _percentile(ordered, 0.5),
        "p95": _percentile(ordered, 0.95),
        "min": minimum,
        "max": maximum,
        "histogram": histogram,
    }
