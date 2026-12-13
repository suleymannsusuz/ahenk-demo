"""Ahenk'in gerçek kullanımını başsız Chrome'da kaydeder: ekran yayını kareleri + dokunuş ve sahne işaretleri.
Kullanım: python -I film_kayit.py <çıktı klasörü>   (yalnız standart kütüphane)"""
import base64, json, os, socket, struct, subprocess, sys, tempfile, time, urllib.request, pathlib, shutil

CHROME = r"C:\Program Files\Google\Chrome\Application\chrome.exe"
OUT = pathlib.Path(sys.argv[1])
if (OUT / "f").exists():
    shutil.rmtree(OUT / "f")
(OUT / "f").mkdir(parents=True)
PORT = 9334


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
        self.frames = []

    def _read(self, k):
        d = b""
        while len(d) < k:
            c = self.s.recv(k - len(d))
            if not c:
                raise EOFError
            d += c
        return d

    def _msg(self):
        data = b""
        while True:
            b1, b2 = self._read(2)
            ln = b2 & 127
            if ln == 126:
                ln = struct.unpack(">H", self._read(2))[0]
            elif ln == 127:
                ln = struct.unpack(">Q", self._read(8))[0]
            payload = self._read(ln)
            if b1 & 15 in (0, 1, 2):
                data += payload
                if b1 & 128:
                    return json.loads(data.decode())

    def send(self, method, params=None):
        self.n += 1
        msg = json.dumps({"id": self.n, "method": method, "params": params or {}}).encode()
        mask = os.urandom(4)
        n = len(msg)
        head = b"\x81" + (bytes([128 | n]) if n < 126 else b"\xfe" + struct.pack(">H", n) if n < 65536 else b"\xff" + struct.pack(">Q", n))
        self.s.sendall(head + mask + bytes(b ^ mask[i % 4] for i, b in enumerate(msg)))
        return self.n

    def _handle(self, m):
        if m.get("method") == "Page.screencastFrame":
            p = m["params"]
            i = len(self.frames)
            (OUT / "f" / f"{i:04d}.jpg").write_bytes(base64.b64decode(p["data"]))
            self.frames.append(round(p["metadata"]["timestamp"], 4))
            self.send("Page.screencastFrameAck", {"sessionId": p["sessionId"]})

    def call(self, method, params=None):
        want = self.send(method, params)
        self.s.settimeout(60)
        while True:
            m = self._msg()
            if m.get("id") == want:
                if "error" in m:
                    raise RuntimeError(m["error"])
                return m.get("result", {})
            self._handle(m)

    def pump(self, seconds):
        end = time.time() + seconds
        while (left := end - time.time()) > 0:
            self.s.settimeout(left)
            try:
                self._handle(self._msg())
            except (socket.timeout, TimeoutError):
                break


def js(ws, code):
    r = ws.call("Runtime.evaluate", {"expression": code, "awaitPromise": True, "returnByValue": True})
    return r.get("result", {}).get("value")


marks = {}
taps = []


def mark(name):
    marks[name] = round(time.time(), 4)


def tap(ws, finder, wait=1.2):
    """finder: öğeyi döndüren JS ifadesi. Önce dokunma halkasının zamanı ve yeri, sonra gerçek tıklama."""
    r = js(ws, f"(()=>{{const e={finder}; if(!e) return null; e.scrollIntoView({{block:'nearest'}}); const b=e.getBoundingClientRect(); window.__t=e; return [b.left+b.width/2, b.top+b.height/2];}})()")
    if not r:
        raise RuntimeError("bulunamadı: " + finder)
    taps.append({"t": round(time.time(), 4), "x": r[0], "y": r[1]})
    ws.pump(0.28)
    js(ws, "window.__t.click()")
    ws.pump(wait)


def btn(text):
    return f"[...document.querySelectorAll('button,a')].find(x=>x.textContent.trim().startsWith({text!r}))"


profile = tempfile.mkdtemp(prefix="ahenk-kayit-")
proc = subprocess.Popen([CHROME, "--headless=new", f"--remote-debugging-port={PORT}", f"--user-data-dir={profile}",
                         "--no-first-run", "--hide-scrollbars", "--disable-background-timer-throttling",
                         "--disable-renderer-backgrounding", "about:blank"],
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
    # Film "her sabah" diyor: kayıt hangi saatte alınırsa alınsın uygulama saati bugün 08:30 olsun (selamlama "Günaydın").
    ws.call("Page.addScriptToEvaluateOnNewDocument", {"source": "(()=>{const R=Date,N=R.now.bind(R),off=new R(N()).setHours(8,30,0,0)-N();class D extends R{constructor(...a){a.length?super(...a):super(N()+off)}static now(){return N()+off}}window.Date=D;})()"})
    ws.call("Emulation.setDeviceMetricsOverride", {"width": 390, "height": 844, "deviceScaleFactor": 2, "mobile": True})
    ws.call("Page.navigate", {"url": "http://localhost:5173/#bugun"})
    ws.pump(5)
    print("hava:", js(ws, "document.querySelector('main')?.innerText.split('\\n').slice(0,4).join(' | ')"))

    ws.call("Page.startScreencast", {"format": "jpeg", "quality": 88, "maxWidth": 780, "maxHeight": 1688, "everyNthFrame": 1})
    mark("bugun")
    ws.pump(2.4)
    tap(ws, btn("Başka öner"), 2.6)

    mark("gardirop")
    tap(ws, "document.querySelector('nav a[href=\"#gardirop\"]')", 1.6)

    # Kendi parçanı ekle: form açılır, örnek fotoğraf yüklenir, ad yazılır, kaydedilir.
    mark("ekle")
    tap(ws, btn("Fotoğraf çek veya seç"), 0.9)
    doc = ws.call("DOM.getDocument", {"depth": 0})
    node = ws.call("DOM.querySelector", {"nodeId": doc["root"]["nodeId"], "selector": "#photo"})
    foto = str((pathlib.Path(__file__).parent / "ornek" / "ceket.jpg").resolve())
    ws.call("DOM.setFileInputFiles", {"nodeId": node["nodeId"], "files": [foto]})
    ws.pump(1.4)
    tap(ws, "document.querySelector('#name')", 0.2)
    ad = "Kahverengi süet ceket"
    for i in range(1, len(ad) + 1):
        js(ws, f"(()=>{{const i=document.querySelector('#name'); i.value={ad[:i]!r}; i.dispatchEvent(new Event('input',{{bubbles:true}}));}})()")
        ws.pump(0.045)
    ws.pump(0.3)
    tap(ws, "[...document.querySelectorAll('#sheet label')].find(x=>x.textContent.trim()==='Sonbahar')", 0.5)
    tap(ws, "[...document.querySelectorAll('#sheet button[type=submit]')].find(x=>x.textContent.trim()==='Kaydet')", 2.2)
    mark("ekle_son")

    mark("kombin")
    js(ws, "window.scrollTo({top: 0})")
    ws.pump(0.4)
    tap(ws, "[...document.querySelectorAll('.segment')].find(x=>x.textContent.startsWith('Kombinler'))", 1.0)
    tap(ws, "[...document.querySelectorAll('button.outfit')].find(b=>b.textContent.includes('Kaban ve yün kazak'))", 2.8)
    mark("kombin_son")
    tap(ws, btn("Kapat"), 0.4)

    mark("asistan")
    tap(ws, "document.querySelector('nav a[href=\"#asistan\"]')", 0.8)
    tap(ws, "document.querySelector('#ask')", 0.3)
    soru = "Yarın yağmur var, ne giysem?"
    for i in range(1, len(soru) + 1):
        js(ws, f"(()=>{{const i=document.querySelector('#ask'); i.value={soru[:i]!r}; i.dispatchEvent(new Event('input',{{bubbles:true}}));}})()")
        ws.pump(0.055)
    ws.pump(0.4)
    tap(ws, "document.querySelector('form.ask button[type=submit]')", 0.6)
    mark("bekle")
    ok, txt = False, ""
    for _ in range(60):
        ws.pump(0.5)
        txt = js(ws, "document.querySelector('.chat')?.innerText || ''")
        if txt and "Düşünüyor" not in txt and len(txt) > 60:
            ok = True
            break
    mark("yanit")
    print("asistan yanıtı:", ok, (txt or "")[:200].replace("\n", " "))
    ws.pump(1.2)
    js(ws, "window.scrollTo({top: document.body.scrollHeight, behavior: 'smooth'})")
    ws.pump(3.0)
    mark("son")
    ws.call("Page.stopScreencast")
    (OUT / "kayit.json").write_text(json.dumps({"frames": ws.frames, "marks": marks, "taps": taps}, indent=1), encoding="utf-8")
    print("kare:", len(ws.frames), "süre:", round(marks["son"] - marks["bugun"], 1), "sn")
finally:
    proc.terminate()
