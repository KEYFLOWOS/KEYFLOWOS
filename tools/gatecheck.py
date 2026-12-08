"""Legal-gate rule, single source of truth (shared by review_v2.py and evals/run_evals.py).
A gate labelled STATUTE / REGULATOR_RULE / INTL_CONVENTION must cite an official, binding instrument.
classify(basis, url, note) -> ("PASS" | "FLAG" | "HOLD", reason). Plain code, no model judgement."""
import re
from urllib.parse import urlparse
GOVRX = re.compile(r"(\.gov$|\.gov\.[a-z]{2}$|\.gc\.ca$|\.gob\.|\.gouv\.|europa\.eu$|\.govt\.|\.go\.[a-z]{2}$|\.mil$|\.int$|^gov\.uk$|legislation\.gov|parliament)")
REGULATORS = {"pharmacyregulation.org", "fca.org.uk", "sra.org.uk", "ofcom.org.uk", "pcaobus.org", "cqc.org.uk", "electoralcommission.org.uk", "cott.org.tt", "nmc.org.uk", "gmc-uk.org"}
INTERGOV = {"imo.org", "ilo.org", "who.int", "icao.int", "wcoomd.org", "un.org", "unodc.org", "fao.org", "iaea.org", "unhcr.org", "upu.int", "coe.int", "fatf-gafi.org", "cites.org", "woah.org", "ippc.int"}
GUIDANCE = re.compile(r"(framework|guidance|guideline|/guide|pocket|handbook|toolkit|best[-_ ]?practice|voluntary|code[-_ ]of[-_ ]practice|compendium|publications/i/item|/sp[-_]?800|special[-_ ]publication|ai[-_ ]?rmf|/ai[-_]?600|privacy-framework|cyberframework|/standards?/|recommendation|model[-_ ]course)", re.I)
BINDING_HINT = re.compile(r"(ecfr\.gov|federalregister|/cfr|law\.cornell\.edu|legislation\.gov|eur-lex|/laws?/|/act|/statute|/regulations?|/laws-regs|/rule|convention|treaty|directive|ordinance|gazette)", re.I)
LEGAL = {"STATUTE", "REGULATOR_RULE", "INTL_CONVENTION"}
CONTROLLED = {"exact", "broader", "narrower", "related", "unresolved"}
def host(u): return (urlparse(u or "").hostname or "").lower().removeprefix("www.")
def official(u):
    h = host(u); return bool(h) and (h in REGULATORS or h in INTERGOV or any(h.endswith("." + d) for d in INTERGOV) or bool(GOVRX.search(h)))

LEGAL |= {"LEGAL"}
# v2 (eval-driven, tuned on dev split only, 2026-12-08): agency publication series are guidance by nature.
PUBLICATION = re.compile(r"(nvlpubs\.nist\.gov|csrc\.nist\.gov/pubs|/nistpubs/|/publications/)", re.I)

def classify(basis, url, note=""):
    if basis not in LEGAL:
        return "PASS", "NOT_A_LEGAL_LABEL"
    if not official(url):
        return "HOLD", f"LEGAL_LABEL_NONOFFICIAL_SOURCE:{host(url)}"
    if GUIDANCE.search(url or "") or GUIDANCE.search(note or "") or PUBLICATION.search(url or ""):
        return "HOLD", f"LEGAL_LABEL_ON_GUIDANCE:{url}"
    if not BINDING_HINT.search(url or ""):
        return "FLAG", f"LEGAL_INSTRUMENT_NOT_NAMED_IN_URL:{url}"
    return "PASS", "BINDING_INSTRUMENT_CITED"
