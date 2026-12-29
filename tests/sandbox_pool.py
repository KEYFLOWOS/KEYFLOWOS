"""LC-D76 (test speed, no coverage change): reusable test sandboxes.

Several suites give every case a fresh copy of large parts of the branch (tests/test_orchestration.py: 105 MB per case,
~150 copies; tests/test_lc_d69.py Box: a copy plus a rewind and a replay, ~45 per run, and that suite also runs inside
each of tests/test_lc_d75.py's four stage copies). Pool builds the pristine sandbox ONCE (make(dir)), and every get()
hands out a directory whose files are byte for byte that pristine one: a new working copy the first time, afterwards a
used one restored by difference - every path the case added is removed, every path whose CONTENT (sha256), mode or
link target differs from the pristine template, or that the case removed, is copied back, and empty directories are
put back. Untouched files are not copied again. put() returns a directory to the pool; close() removes everything.
LC-D76 r3: "differs" is decided by content, never by a stat signature: it used to be (size, mtime_ns, mode), so a case
that rewrote a file with the same size and put its mtime back (os.utime, shutil.copy2 from a same-mtime file, tar)
left it changed for the next case. A changed stat still copies the file back at once (cheap and always safe); a file
whose stat looks untouched is hashed and compared with the template's sha256 (~0.2 s per 100 MB).
LC-D76 r4: directory modes are put back too (a case that chmods a directory leaves nothing behind). The pool lives
inside one test process only: it is built fresh from the branch by every run and caches no result, so a reuse can never
stand in for a check (only the copy is saved; every case still runs).

restore() is checked by tests/test_orchestration.py (t_sandbox_pool_restores_pristine): after arbitrary damage the
restored tree's digest equals a fresh copy's."""
import hashlib, os, shutil, stat, tempfile


def _scan(d):
    """{relpath: signature} of every file and symlink under d, plus {relpath} of every directory."""
    files, dirs = {}, set()
    for dp, dn, fn in os.walk(d):
        rel = os.path.relpath(dp, d)
        if rel != ".":
            dirs.add(rel)
        for n in dn:
            p = os.path.join(dp, n)
            if os.path.islink(p):   # a symlink to a directory: os.walk lists it as a directory but does not descend
                files[os.path.relpath(p, d)] = ("L", os.readlink(p))
        for n in fn:
            p = os.path.join(dp, n)
            st = os.lstat(p)
            files[os.path.relpath(p, d)] = ("L", os.readlink(p)) if stat.S_ISLNK(st.st_mode) else \
                ("F", st.st_size, st.st_mtime_ns, stat.S_IMODE(st.st_mode))
    dirs -= {r for r, s in files.items() if s[0] == "L"}
    return files, dirs


def _sha(p):
    h = hashlib.sha256()
    try:
        with open(p, "rb") as f:
            for chunk in iter(lambda: f.read(1 << 20), b""):
                h.update(chunk)
    except OSError:
        return None
    return h.hexdigest()


def tree_digest(d):
    """sha256 over every path and its content and mode (files), target (symlinks) or mode (directories) under d: equal
    trees, equal digests."""
    h = hashlib.sha256()
    files, dirs = _scan(d)
    for r in sorted(dirs | {"."}):
        h.update(f"D {r} {stat.S_IMODE(os.lstat(os.path.join(d, r)).st_mode):o}\n".encode())
    for r, s in sorted(files.items()):
        if s[0] == "L":
            h.update(f"L {r} {s[1]}\n".encode())
        else:
            with open(os.path.join(d, r), "rb") as f:
                h.update(f"F {r} {s[3]:o} ".encode() + hashlib.sha256(f.read()).digest() + b"\n")
    return h.hexdigest()


class Pool:
    def __init__(self, make, prefix="kf-pool-"):
        self.prefix = prefix
        self.template = tempfile.mkdtemp(prefix=prefix + "tpl-")
        make(self.template)
        self.files, self.dirs = _scan(self.template)
        self.sha = {r: _sha(os.path.join(self.template, r)) for r, s in self.files.items() if s[0] == "F"}
        self.dmodes = {r: stat.S_IMODE(os.lstat(os.path.join(self.template, r)).st_mode) for r in self.dirs | {"."}}
        self.free, self.all = [], []

    def _copy(self, rel, dst):
        src, out = os.path.join(self.template, rel), os.path.join(dst, rel)
        os.makedirs(os.path.dirname(out), exist_ok=True)
        if os.path.lexists(out):
            if os.path.isdir(out) and not os.path.islink(out):
                shutil.rmtree(out)
            else:
                os.remove(out)
        if os.path.islink(src):
            os.symlink(os.readlink(src), out)
        else:
            shutil.copy2(src, out)

    def restore(self, d):
        """Make d byte for byte the pristine template again (see the module doc)."""
        for dp, dn, _fn in os.walk(d, topdown=True):    # first make every directory readable and writable again
            os.chmod(dp, stat.S_IMODE(os.lstat(dp).st_mode) | 0o700)
            dn[:] = [n for n in dn if not os.path.islink(os.path.join(dp, n))]
        for dp, dn, fn in os.walk(d, topdown=True):
            rel = os.path.relpath(dp, d)
            for n in list(dn):
                r = os.path.normpath(os.path.join(rel, n))
                p = os.path.join(dp, n)
                if os.path.islink(p):
                    if self.files.get(r) != ("L", os.readlink(p)):
                        os.remove(p)
                    dn.remove(n)
                elif r not in self.dirs:
                    shutil.rmtree(p)
                    dn.remove(n)
            for n in fn:
                r = os.path.normpath(os.path.join(rel, n))
                if r not in self.files:
                    os.remove(os.path.join(dp, n))
        have, hdirs = _scan(d)
        for r, s in self.files.items():
            # a different stat: copy back; the same stat proves nothing (LC-D76 r3): compare the content
            if have.get(r) != s or (s[0] == "F" and _sha(os.path.join(d, r)) != self.sha[r]):
                self._copy(r, d)
        for r in self.dirs - hdirs:
            os.makedirs(os.path.join(d, r), exist_ok=True)
        for r, m in sorted(self.dmodes.items(), key=lambda x: -x[0].count(os.sep)):   # deepest first
            p = os.path.join(d, r)
            if stat.S_IMODE(os.lstat(p).st_mode) != m:
                os.chmod(p, m)
        return d

    def get(self):
        if self.free:
            return self.restore(self.free.pop())
        d = tempfile.mkdtemp(prefix=self.prefix)
        os.rmdir(d)
        shutil.copytree(self.template, d, symlinks=True)
        self.all.append(d)
        return d

    def put(self, d):
        if d in self.all and d not in self.free:
            self.free.append(d)

    def close(self):
        for d in self.all + [self.template]:
            shutil.rmtree(d, ignore_errors=True)
        self.free, self.all = [], []
