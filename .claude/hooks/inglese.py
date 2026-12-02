#!/usr/bin/env python3
"""Git hooks helper (commit-msg, pre-commit): the English-only check of regole.py, for commits made outside Claude too.
  inglese.py msg <commit-msg-file>     (commit-msg hook)
  inglese.py staged                    (pre-commit hook: the staged README* files)
Exit 1 with the Italian words found on stderr, 0 otherwise. If regole.py is missing the import fails: exit 1, the commit stops."""
import fnmatch
import subprocess
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))  # python3 -I leaves the script folder out of sys.path
from regole import parole_italiane  # noqa: E402

def e_readme(percorso):
    return fnmatch.fnmatch(percorso.replace("\\", "/").rsplit("/", 1)[-1].upper(), "README*")


def _stop(parole, cosa):
    sys.stderr.write("%s must be in English (Italian words found: %s).\n" % (cosa, ", ".join(parole)))
    return 1


def main(argv):
    if argv[:1] == ["msg"] and len(argv) == 2:
        testo = "".join(r for r in open(argv[1], encoding="utf-8") if not r.startswith("#"))
        p = parole_italiane(testo)
        return _stop(p, "The commit message") if p else 0
    if argv == ["staged"]:
        files = subprocess.run(["git", "diff", "--cached", "--name-only", "--diff-filter=AM"], capture_output=True, text=True, check=True).stdout.splitlines()
        stato = 0
        for f in filter(e_readme, files):
            p = parole_italiane(subprocess.run(["git", "show", ":" + f], capture_output=True, text=True, check=True).stdout)
            stato |= _stop(p, f) if p else 0
        return stato
    sys.stderr.write(__doc__ + "\n")
    return 2


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
