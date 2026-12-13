"""tanitim/film.html'deki kodla() ile filmi kare kare kodlatır (WebCodecs: H.264 + AAC) ve standart MP4 yazar.
Kullanım: python -I film_kodla.py <çıkış.mp4>   (film sunucusu localhost:5174'te açık olmalı)"""
import base64, json, os, socket, struct, subprocess, sys, tempfile, time, urllib.request, pathlib

CHROME = r"C:\Program Files\Google\Chrome\Application\chrome.exe"
OUT = pathlib.Path(sys.argv[1])
PORT = 9336


class WS:
    def __init__(self, url):
        host, rest = url[5:].split("/", 1)
        h, p = host.split(":")
        self.s = socket.create_connection((h, int(p)))
        key = base64.b64encode(os.urandom(16)).decode()
        self.s.sendall((f"GET /{rest} HTTP/1.1\r\nHost: {host}\r\nUpgrade: websocket\r\nConnection: Upgrade\r\n"
                        f"Sec-WebSocket-Key: {key}\r\nSec-WebSocket-Version: 13\r\n\r\n").encode())
        buf = b""
        while b"\r\n\r\n" not in buf:
            buf += self.s.recv(1)
        self.n = 0

    def _read(self, k):
        chunks, got = [], 0
        while got < k:
            c = self.s.recv(min(k - got, 1 << 20))
            if not c:
                raise EOFError
            chunks.append(c); got += len(c)
        return b"".join(chunks)

    def _msg(self):
        data = []
        while True:
            b1, b2 = self._read(2)
            ln = b2 & 127
            if ln == 126:
                ln = struct.unpack(">H", self._read(2))[0]
            elif ln == 127:
                ln = struct.unpack(">Q", self._read(8))[0]
            payload = self._read(ln)
            if b1 & 15 in (0, 1, 2):
                data.append(payload)
                if b1 & 128:
                    return json.loads(b"".join(data).decode())

    def call(self, method, params=None, timeout=30):
        self.n += 1
        msg = json.dumps({"id": self.n, "method": method, "params": params or {}}).encode()
        mask = os.urandom(4)
        n = len(msg)
        head = b"\x81" + (bytes([128 | n]) if n < 126 else b"\xfe" + struct.pack(">H", n) if n < 65536 else b"\xff" + struct.pack(">Q", n))
        self.s.sendall(head + mask + bytes(b ^ mask[i % 4] for i, b in enumerate(msg)))
        self.s.settimeout(timeout)
        while True:
            m = self._msg()
            if m.get("id") == self.n:
                if "error" in m:
                    raise RuntimeError(m["error"])
                return m.get("result", {})


def js(ws, code, timeout=30):
    r = ws.call("Runtime.evaluate", {"expression": code, "awaitPromise": True, "returnByValue": True}, timeout)
    if "exceptionDetails" in r:
        raise RuntimeError(r["exceptionDetails"].get("exception", {}).get("description") or r["exceptionDetails"])
    return r.get("result", {}).get("value")


# ---------- MP4 yazıcı ----------
def box(typ, *parts):
    payload = b"".join(parts)
    return struct.pack(">I4s", 8 + len(payload), typ.encode()) + payload


def fbox(typ, version, flags, *parts):
    return box(typ, struct.pack(">I", (version << 24) | flags), *parts)


MATRIX = struct.pack(">9I", 0x10000, 0, 0, 0, 0x10000, 0, 0, 0, 0x40000000)


def descr(tag, payload):
    return bytes([tag, len(payload)]) + payload  # uzunluklar < 128


def write_mp4(r, data, path):
    TS_V, TS_A, MV = 30000, r["SR"], 1000
    us = lambda x, ts: round(x * ts / 1_000_000)
    off = 0
    tracks = []
    for kind, meta in (("vide", r["video"]), ("soun", r["audio"])):
        ts = TS_V if kind == "vide" else TS_A
        S = []
        for t, d, k, n in meta:
            S.append({"t": t, "d": d, "k": k, "n": n, "o": off}); off += n
        # S çözme sırasında kalır. Gösterim zamanları (pts) sıralanınca çözme zamanları (dts) olur.
        t0 = min(s["t"] for s in S)
        pts = [us(s["t"] - t0, ts) for s in S]
        srt = sorted(pts)
        assert len(set(srt)) == len(srt), "yinelenen zaman damgası"
        shift = max(0, max(srt[i] - pts[i] for i in range(len(S))))
        ctts = [pts[i] - srt[i] + shift for i in range(len(S))]
        last = us(max(S, key=lambda s: s["t"])["d"] or (1_000_000 // 30), ts)
        durs = [srt[i + 1] - srt[i] for i in range(len(S) - 1)] + [last]
        reordered = sum(1 for i in range(len(S) - 1) if pts[i + 1] < pts[i])
        tracks.append({"kind": kind, "ts": ts, "S": S, "durs": durs, "total": sum(durs), "t0": t0,
                       "ctts": ctts if any(ctts) else None, "shift": shift, "reordered": reordered})
    V, A = tracks
    assert V["t0"] == 0, f"görüntü 0'dan başlamıyor: {V['t0']}"
    print("görüntü: sıra dışı örnek", V["reordered"], "| kaydırma", V["shift"], "| ctts", bool(V["ctts"]))

    # Yaklaşık 1 sn'lik bloklar halinde dönüşümlü dizilim
    chunks = []  # (iz, [örnekler])
    vi = ai = 0
    sec = 0
    while vi < len(V["S"]) or ai < len(A["S"]):
        sec += 1
        lim = sec * 1_000_000
        vs = []
        while vi < len(V["S"]) and len(vs) < 30 and (sec - 1) * 30 <= vi: vs.append(vi); vi += 1
        as_ = []
        while ai < len(A["S"]) and A["S"][ai]["t"] < lim: as_.append(ai); ai += 1
        if vs: chunks.append((0, vs))
        if as_: chunks.append((1, as_))

    def stbl(tr, idx, offsets):
        T = tracks[idx]; S = T["S"]
        runs = []
        for d in T["durs"]:
            if runs and runs[-1][1] == d: runs[-1][0] += 1
            else: runs.append([1, d])
        stts = fbox("stts", 0, 0, struct.pack(">I", len(runs)), *[struct.pack(">II", c, d) for c, d in runs])
        stsz = fbox("stsz", 0, 0, struct.pack(">II", 0, len(S)), *[struct.pack(">I", s["n"]) for s in S])
        counts = [len(ix) for t, ix in chunks if t == idx]
        sc = []
        for i, c in enumerate(counts, 1):
            if not sc or sc[-1][1] != c: sc.append((i, c))
        stsc = fbox("stsc", 0, 0, struct.pack(">I", len(sc)), *[struct.pack(">III", i, c, 1) for i, c in sc])
        stco = fbox("stco", 0, 0, struct.pack(">I", len(offsets)), *[struct.pack(">I", o) for o in offsets])
        cttsb = b""
        if T["ctts"]:
            cr = []
            for c in T["ctts"]:
                if cr and cr[-1][1] == c: cr[-1][0] += 1
                else: cr.append([1, c])
            cttsb = fbox("ctts", 0, 0, struct.pack(">I", len(cr)), *[struct.pack(">II", c, d) for c, d in cr])
        if T["kind"] == "vide":
            avcc = bytes.fromhex(r["vdesc"])
            entry = box("avc1", b"\0" * 6, struct.pack(">H", 1), b"\0" * 16, struct.pack(">HH", r["W"], r["H"]),
                        struct.pack(">II", 0x480000, 0x480000), b"\0" * 4, struct.pack(">H", 1), b"\0" * 32,
                        struct.pack(">Hh", 0x18, -1), box("avcC", avcc), box("pasp", struct.pack(">II", 1, 1)))
            sync = [i + 1 for i, s in enumerate(S) if s["k"]]
            stss = fbox("stss", 0, 0, struct.pack(">I", len(sync)), *[struct.pack(">I", i) for i in sync])
        else:
            asc = bytes.fromhex(r["adesc"])
            dcd = descr(0x04, bytes([0x40, 0x15]) + b"\0\0\0" + struct.pack(">II", 192000, 192000) + descr(0x05, asc))
            esd = descr(0x03, struct.pack(">HB", 1, 0) + dcd + descr(0x06, b"\x02"))
            entry = box("mp4a", b"\0" * 6, struct.pack(">H", 1), b"\0" * 8, struct.pack(">HHHH", 2, 16, 0, 0),
                        struct.pack(">I", T["ts"] << 16), fbox("esds", 0, 0, esd))
            stss = b""
        stsd = fbox("stsd", 0, 0, struct.pack(">I", 1), entry)
        return box("stbl", stsd, stts, cttsb, stss, stsc, stsz, stco)

    def trak(idx, offsets):
        T = tracks[idx]; vid = T["kind"] == "vide"
        dur_mv = round(T["total"] * MV / T["ts"])
        tkhd = fbox("tkhd", 0, 3, struct.pack(">IIII", 0, 0, idx + 1, 0), struct.pack(">I", dur_mv), b"\0" * 8,
                    struct.pack(">hhhH", 0, 0, 0 if vid else 0x100, 0), MATRIX,
                    struct.pack(">II", (r["W"] << 16) if vid else 0, (r["H"] << 16) if vid else 0))
        mdhd = fbox("mdhd", 0, 0, struct.pack(">IIII", 0, 0, T["ts"], T["total"]), struct.pack(">HH", 0x55C4, 0))
        name = b"VideoHandler\0" if vid else b"SoundHandler\0"
        hdlr = fbox("hdlr", 0, 0, b"\0" * 4, T["kind"].encode(), b"\0" * 12, name)
        mhd = fbox("vmhd", 0, 1, b"\0" * 8) if vid else fbox("smhd", 0, 0, b"\0" * 4)
        dinf = box("dinf", fbox("dref", 0, 0, struct.pack(">I", 1), fbox("url ", 0, 1)))
        edts = b""
        if T["shift"]:
            edts = box("edts", fbox("elst", 0, 0, struct.pack(">I", 1), struct.pack(">IiHH", dur_mv, T["shift"], 1, 0)))
        return box("trak", tkhd, edts, box("mdia", mdhd, hdlr, box("minf", mhd, dinf, stbl(None, idx, offsets))))

    def moov(base):
        offs = [[], []]
        pos = base
        for t, ix in chunks:
            offs[t].append(pos)
            pos += sum(tracks[t]["S"][i]["n"] for i in ix)
        longest = max(round(T["total"] * MV / T["ts"]) for T in tracks)
        mvhd = fbox("mvhd", 0, 0, struct.pack(">IIII", 0, 0, MV, longest), struct.pack(">IH", 0x10000, 0x100), b"\0" * 10,
                    MATRIX, b"\0" * 24, struct.pack(">I", 3))
        return box("moov", mvhd, trak(0, offs[0]), trak(1, offs[1]))

    ftyp = box("ftyp", b"isom", struct.pack(">I", 512), b"isomiso2avc1mp41")
    mlen = len(moov(0))
    mv = moov(len(ftyp) + mlen + 8)
    assert len(mv) == mlen
    payload = b"".join(data[tracks[t]["S"][i]["o"]:tracks[t]["S"][i]["o"] + tracks[t]["S"][i]["n"]] for t, ix in chunks for i in ix)
    path.write_bytes(ftyp + mv + box("mdat", payload))
    return {k: (len(T["S"]), round(T["total"] / T["ts"], 3)) for k, T in zip(("görüntü", "ses"), tracks)}, \
           sum(1 for s in V["S"] if s["k"])


# ---------- çalıştır ----------
profile = tempfile.mkdtemp(prefix="ahenk-kodla-")
proc = subprocess.Popen([CHROME, "--headless=new", f"--remote-debugging-port={PORT}", f"--user-data-dir={profile}",
                         "--no-first-run", "--hide-scrollbars", "--window-size=1080,1920", "about:blank"],
                        stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
try:
    for _ in range(50):
        try:
            tabs = json.load(urllib.request.urlopen(f"http://127.0.0.1:{PORT}/json"))
            page = next(t for t in tabs if t["type"] == "page")
            break
        except Exception:
            time.sleep(0.3)
    ws = WS(page["webSocketDebuggerUrl"])
    ws.call("Page.enable")
    ws.call("Emulation.setDeviceMetricsOverride", {"width": 1080, "height": 1920, "deviceScaleFactor": 1, "mobile": False})
    ws.call("Page.navigate", {"url": "http://localhost:5174/film.html"})
    time.sleep(2)
    print("hazır:", js(ws, "window.hazir"))
    t = time.time()
    if len(sys.argv) > 2 and sys.argv[2] == "yokla":
        print("H.264 desteği:", js(ws, "window.yoklaH264()"))
        raise SystemExit
    opt = sys.argv[2] if len(sys.argv) > 2 else "{}"  # ör. "{bitrate: 10000000}" film.html'deki ayarları ezer
    r = js(ws, "window.kodla(30, " + opt + ")", timeout=600)
    print("kodlama:", round(time.time() - t, 1), "sn | hata:", r["verr"], r["aerr"], "| avcC:", r["vdesc"][:16], "| ASC:", r["adesc"])
    data = base64.b64decode(r["b64"])
    info, keys = write_mp4(r, data, OUT)
    print("yazıldı:", OUT.name, OUT.stat().st_size // 1024, "KB |", info, "| anahtar kare:", keys)
finally:
    proc.terminate()
