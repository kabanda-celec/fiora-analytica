import unittest

from strata.simulation import run_monte_carlo


class MonteCarloTests(unittest.TestCase):
    def test_seed_makes_simulation_reproducible(self) -> None:
        first = run_monte_carlo(
            distribution="uniform",
            iterations=100,
            seed=7,
            mean=0,
            stddev=1,
            lower=2,
            upper=8,
            mode=4,
        )
        second = run_monte_carlo(
            distribution="uniform",
            iterations=100,
            seed=7,
            mean=0,
            stddev=1,
            lower=2,
            upper=8,
            mode=4,
        )

        self.assertEqual(first, second)
        self.assertEqual(sum(item["count"] for item in first["histogram"]), 100)

    def test_invalid_distribution_parameters_are_rejected(self) -> None:
        with self.assertRaisesRegex(ValueError, "lower must be less than upper"):
            run_monte_carlo(
                distribution="uniform",
                iterations=100,
                seed=None,
                mean=0,
                stddev=1,
                lower=4,
                upper=4,
                mode=4,
            )

    def test_iteration_count_is_bounded(self) -> None:
        with self.assertRaisesRegex(ValueError, "between 100 and 100000"):
            run_monte_carlo(
                distribution="normal",
                iterations=10,
                seed=None,
                mean=0,
                stddev=1,
                lower=0,
                upper=1,
                mode=0.5,
            )


if __name__ == "__main__":
    unittest.main()
