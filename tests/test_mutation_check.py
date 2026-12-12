import unittest

from tools import mutation_check


class TestMutationCheck(unittest.TestCase):
    def test_all_ten_guard_mutants_are_killed(self):
        report = mutation_check.run_mutations()
        self.assertEqual(report["totalMutants"], 10)
        self.assertEqual(report["survived"], 0, f"Surviving mutants: {report['results']}")
        self.assertEqual(report["killed"], 10)
        self.assertEqual(report["killRatePct"], 100.0)


if __name__ == "__main__":
    unittest.main()
