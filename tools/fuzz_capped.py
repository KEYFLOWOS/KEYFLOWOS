"""Usage: python3 tools/fuzz_capped.py CACHE_CAP <fuzz_dossier args...>  (use CACHE_CAP 300 and --budget <=120 on a ~4 GB machine).
Run tools/fuzz_dossier.py unchanged except Explorer.cache_cap (expansion memo size; memory only, results unaffected)."""
import sys
import os
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import fuzz_dossier as F
CAP = int(sys.argv.pop(1))
_init = F.Explorer.__init__
def init(self, *a, **k):
    _init(self, *a, **k)
    self.cache_cap = CAP
F.Explorer.__init__ = init
sys.argv = ["fuzz_dossier.py"] + sys.argv[1:]
F.main()
