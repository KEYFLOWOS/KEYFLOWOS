"""CL-ONET-20261209-D102-r5: D102 under engine v2.4 (commit 73f67809f). Built on batch_d102r4.py; see changes below."""
import copy, sys, os
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from kwm_build import write_batch
import batch_d102r4 as r4

RN, PCA, NA, LPN = (copy.deepcopy(x) for x in (r4.RN, r4.PCA, r4.NA, r4.LPN))

if __name__ == "__main__":
    print(write_batch(sys.argv[1], "CL-ONET-20261209-D102-r5", [RN, PCA, NA, LPN], sys.argv[2], "2026-12-09T04:00:00Z"))
